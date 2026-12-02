"""Tahap 2: dataset trip sintetis Lelaku beserta pelabelan risiko low/medium/high.

Kenapa sintetis: Lelaku belum punya pengguna nyata, dan tidak ada dataset publik berlabel
risiko perjalanan ride-sharing di Indonesia. Issue LL-09 mengizinkan dataset sintetis selama
proses pembuatan dan pelabelannya terdokumentasi. Seluruh angka di modul ini dijelaskan di
docs/ml-risk-detection.md bagian "Dataset sintetis".

Proses:
1. Bangkitkan populasi driver (sebagian kecil "bermasalah": sering batal, rating rendah, dilaporkan).
2. Bangkitkan trip: jam, hari, jarak, jenis kendaraan driver.
3. Hitung `road_ksi_prob` memakai road model hasil Tahap 1 (data nyata STATS19).
4. Hitung skor risiko laten dari rumus berbobot + noise acak, lalu potong per kuantil menjadi
   low (60%), medium (28%), high (12%).

Model di Tahap 2 hanya melihat fitur (bukan rumus/noise), sehingga harus mempelajari sendiri
hubungan fitur -> label. Noise membuat label tidak bisa ditebak sempurna, seperti data nyata.
"""

import numpy as np
import pandas as pd

from app.risk.features import RISK_FEATURES, RISK_LEVELS, TripContext

SEED = 42
N_DRIVERS = 3000
N_TRIPS = 30000

# ---------- Populasi driver ----------
PROBLEM_DRIVER_SHARE = 0.12  # proporsi driver "bermasalah"
NEW_DRIVER_SHARE = 0.25  # driver baru: 0–3 trip selesai
MOTORCYCLE_SHARE = 0.55  # proporsi driver bermotor (ojek/nebeng motor dominan di Indonesia)
EXPERIENCED_TRIPS_MEAN = 40  # rata-rata trip selesai driver lama (binomial negatif)
RATED_TRIP_SHARE = 0.65  # proporsi trip selesai yang diberi rating oleh penumpang
RATING_GOOD = (4.6, 0.25)  # (mean, sd) rating driver normal
RATING_PROBLEM = (3.6, 0.6)  # (mean, sd) rating driver bermasalah
CANCEL_BETA_GOOD = (1, 30)  # rata-rata ±3% trip dibatalkan
CANCEL_BETA_PROBLEM = (3, 8)  # rata-rata ±27% trip dibatalkan
REPORT_POISSON_GOOD = 0.1
REPORT_POISSON_PROBLEM = 1.5

# ---------- Trip ----------
HOUR_MIXTURE = (  # (bobot, mean, sd); None = seragam 0–23
    (0.35, 7.0, 1.2),  # puncak pagi (berangkat kerja/kuliah)
    (0.30, 17.0, 1.5),  # puncak sore
    (0.35, None, None),  # sisanya tersebar sepanjang hari
)
DISTANCE_LOGNORMAL = (np.log(8.0), 0.8)  # median 8 km
DISTANCE_RANGE_KM = (1.0, 150.0)

# ---------- Pelabelan ----------
# Skor laten = jumlah komponen di bawah + noise N(0, LABEL_NOISE_SD). Lihat docs untuk alasan bobot.
LABEL_WEIGHTS = {
    "road_ksi_z": 0.8,  # per 1 simpangan baku road_ksi_prob (data nyata STATS19)
    "is_dark": 0.6,  # keamanan personal saat gelap, di luar faktor kecelakaan
    "is_motorcycle": 0.3,  # paparan langsung penumpang motor
    "distance_per_50km": 0.5,  # jarak dibatasi 100 km
    "inexperience": 1.0,  # × exp(-trip_selesai / 8): 1 untuk driver baru, ~0 untuk driver lama
    "rating_deficit": 0.8,  # × max(0, 4.5 − rating), hanya bila rating ≥ 3 ulasan
    "cancel_rate": 4.0,  # × rasio batal (27% → 1.08)
    "reports": 0.7,  # × jumlah laporan, maksimal 5
}
LABEL_NOISE_SD = 0.45
LABEL_QUANTILES = (0.60, 0.88)  # batas low|medium dan medium|high


def _drivers(rng: np.random.Generator) -> pd.DataFrame:
    problem = rng.random(N_DRIVERS) < PROBLEM_DRIVER_SHARE
    new = rng.random(N_DRIVERS) < NEW_DRIVER_SHARE
    # Binomial negatif (n=1.5) memberi ekor panjang: sebagian kecil driver sangat aktif.
    n = 1.5
    experienced = rng.negative_binomial(n, n / (n + EXPERIENCED_TRIPS_MEAN), N_DRIVERS)
    completed = np.where(new, rng.integers(0, 4, N_DRIVERS), np.maximum(experienced, 4))
    total_ratings = rng.binomial(completed, RATED_TRIP_SHARE)

    rating_mean = np.where(problem, RATING_PROBLEM[0], RATING_GOOD[0])
    rating_sd = np.where(problem, RATING_PROBLEM[1], RATING_GOOD[1])
    rating = np.clip(rng.normal(rating_mean, rating_sd), 1.0, 5.0).round(1)
    avg_rating = np.where(total_ratings > 0, rating, 0.0)

    cancel_rate = np.where(
        problem, rng.beta(*CANCEL_BETA_PROBLEM, N_DRIVERS), rng.beta(*CANCEL_BETA_GOOD, N_DRIVERS)
    ).round(3)
    reports = np.minimum(
        np.where(problem, rng.poisson(REPORT_POISSON_PROBLEM, N_DRIVERS), rng.poisson(REPORT_POISSON_GOOD, N_DRIVERS)),
        10,
    )
    return pd.DataFrame(
        {
            "driver_id": np.arange(N_DRIVERS),
            "driver_is_problem": problem.astype(int),
            "is_motorcycle": (rng.random(N_DRIVERS) < MOTORCYCLE_SHARE).astype(int),
            "driver_completed_trips": completed,
            "driver_avg_rating": avg_rating,
            "driver_total_ratings": total_ratings,
            "driver_cancel_rate": cancel_rate,
            "driver_report_count": reports,
        }
    )


def _hours(rng: np.random.Generator, size: int) -> np.ndarray:
    weights = np.array([w for w, _, _ in HOUR_MIXTURE])
    component = rng.choice(len(HOUR_MIXTURE), size=size, p=weights / weights.sum())
    hours = rng.integers(0, 24, size).astype(float)
    for index, (_, mean, sd) in enumerate(HOUR_MIXTURE):
        if mean is not None:
            mask = component == index
            hours[mask] = rng.normal(mean, sd, mask.sum())
    return np.round(hours).astype(int) % 24


def latent_score(frame: pd.DataFrame, road_mean: float, road_sd: float) -> np.ndarray:
    """Skor risiko laten tanpa noise (dipakai juga di test untuk cek arah tiap komponen)."""
    w = LABEL_WEIGHTS
    rated = frame["driver_total_ratings"] >= 3
    return (
        w["road_ksi_z"] * (frame["road_ksi_prob"] - road_mean) / road_sd
        + w["is_dark"] * frame["is_dark"]
        + w["is_motorcycle"] * frame["is_motorcycle"]
        + w["distance_per_50km"] * np.minimum(frame["distance_km"], 100) / 50
        + w["inexperience"] * np.exp(-frame["driver_completed_trips"] / 8)
        + w["rating_deficit"] * np.where(rated, np.maximum(0, 4.5 - frame["driver_avg_rating"]), 0)
        + w["cancel_rate"] * frame["driver_cancel_rate"]
        + w["reports"] * np.minimum(frame["driver_report_count"], 5)
    ).to_numpy()


def generate(road_model, *, n_trips: int = N_TRIPS, seed: int = SEED) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    drivers = _drivers(rng)
    trips = drivers.iloc[rng.integers(0, N_DRIVERS, n_trips)].reset_index(drop=True)
    trips.insert(0, "trip_id", np.arange(n_trips))
    trips["local_hour"] = _hours(rng, n_trips)
    trips["local_weekday"] = rng.integers(0, 7, n_trips)
    low, high = DISTANCE_RANGE_KM
    trips["distance_km"] = np.clip(rng.lognormal(*DISTANCE_LOGNORMAL, n_trips), low, high).round(1)

    contexts = [
        TripContext(
            local_hour=int(r.local_hour),
            local_weekday=int(r.local_weekday),
            is_motorcycle=bool(r.is_motorcycle),
            distance_km=float(r.distance_km),
            driver_completed_trips=int(r.driver_completed_trips),
            driver_avg_rating=float(r.driver_avg_rating),
            driver_total_ratings=int(r.driver_total_ratings),
            driver_cancel_rate=float(r.driver_cancel_rate),
            driver_report_count=int(r.driver_report_count),
        )
        for r in trips.itertuples()
    ]
    trips["is_weekend"] = [int(c.is_weekend) for c in contexts]
    trips["is_dark"] = [int(c.is_dark) for c in contexts]
    trips["is_rural"] = [int(c.is_rural) for c in contexts]
    trips["road_ksi_prob"] = road_model.predict_proba(np.array([c.road_row() for c in contexts]))[:, 1].round(4)

    road_mean, road_sd = float(trips["road_ksi_prob"].mean()), float(trips["road_ksi_prob"].std())
    score = latent_score(trips, road_mean, road_sd) + rng.normal(0, LABEL_NOISE_SD, n_trips)
    cut_low, cut_high = np.quantile(score, LABEL_QUANTILES)
    trips["latent_score"] = score.round(4)
    trips["risk_label"] = np.select([score >= cut_high, score >= cut_low], [2, 1], default=0)
    trips["risk_level"] = [RISK_LEVELS[i] for i in trips["risk_label"]]
    trips.attrs["label_cutoffs"] = (float(cut_low), float(cut_high))
    trips.attrs["road_mean_sd"] = (road_mean, road_sd)
    return trips


def features_and_label(trips: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    return trips[list(RISK_FEATURES)].to_numpy(dtype=float), trips["risk_label"].to_numpy()


def describe_constants() -> dict:
    return {
        "seed": SEED,
        "n_drivers": N_DRIVERS,
        "n_trips": N_TRIPS,
        "problem_driver_share": PROBLEM_DRIVER_SHARE,
        "new_driver_share": NEW_DRIVER_SHARE,
        "motorcycle_share": MOTORCYCLE_SHARE,
        "label_weights": LABEL_WEIGHTS,
        "label_noise_sd": LABEL_NOISE_SD,
        "label_quantiles": LABEL_QUANTILES,
    }
