"""Tahap 1: data kecelakaan UK STATS19 -> road model P(kecelakaan berat/fatal).

Sumber: Department for Transport (UK), "Road Safety Data", berkas collision & vehicle
"last 5 years" (edisi saat ini: 2021–2025). Lisensi Open Government Licence v3.0 (boleh
dipakai bebas dengan menyebut sumber).

Satu baris data latih = satu kendaraan yang terlibat kecelakaan. Label `ksi` = 1 bila
kecelakaannya berakibat korban meninggal atau luka berat (killed or seriously injured).
"""

import urllib.request

import numpy as np
import pandas as pd

from lelaku_ml import paths
from app.risk.features import ROAD_FEATURES

# Kode vehicle_type STATS19 yang relevan dengan kendaraan Lelaku.
CAR_CODES = {8: "taxi/private hire car", 9: "car"}
# Motor ≤125cc mewakili motor harian di Indonesia; motor besar (>125cc) sengaja dikeluarkan.
MOTORCYCLE_CODES = {2: "motorcycle 50cc and under", 3: "motorcycle 125cc and under"}

# light_conditions: 1 = siang; 4–7 = gelap (dengan/tanpa lampu jalan); -1 = tidak tercatat.
DARK_LIGHT_CODES = {4, 5, 6, 7}
# collision_severity: 1 = fatal, 2 = serious, 3 = slight.
KSI_SEVERITIES = {1, 2}
# day_of_week STATS19: 1 = Minggu ... 7 = Sabtu.
WEEKEND_DAYS = {1, 7}
# urban_or_rural_area: 1 = urban, 2 = rural, 3/-1 = tidak diketahui.
RURAL_CODE = 2


def download_if_missing() -> None:
    paths.RAW_DIR.mkdir(parents=True, exist_ok=True)
    for target, url in paths.STATS19_DOWNLOADS.items():
        if not target.exists():
            print(f"Mengunduh {url} ...")
            urllib.request.urlretrieve(url, target)


def load_road_dataset() -> pd.DataFrame:
    """Gabungkan collision + vehicle, filter kendaraan relevan, dan bentuk fitur ROAD_FEATURES."""
    download_if_missing()
    collisions = pd.read_csv(
        paths.STATS19_COLLISION_CSV,
        usecols=["collision_index", "collision_year", "collision_severity", "day_of_week", "time",
                 "light_conditions", "urban_or_rural_area"],
        low_memory=False,
    )
    vehicles = pd.read_csv(
        paths.STATS19_VEHICLE_CSV, usecols=["collision_index", "vehicle_type"], low_memory=False
    )
    vehicles = vehicles[vehicles["vehicle_type"].isin(CAR_CODES.keys() | MOTORCYCLE_CODES.keys())]
    data = vehicles.merge(collisions, on="collision_index", how="inner")

    hour = pd.to_numeric(data["time"].astype(str).str.slice(0, 2), errors="coerce")
    valid = (
        hour.between(0, 23)
        & data["light_conditions"].isin({1} | DARK_LIGHT_CODES)
        & data["urban_or_rural_area"].isin({1, 2})
        & data["collision_severity"].isin({1, 2, 3})
    )
    data, hour = data[valid], hour[valid]

    road = pd.DataFrame(
        {
            "hour": hour.astype(int),
            "is_weekend": data["day_of_week"].isin(WEEKEND_DAYS).astype(int),
            "is_dark": data["light_conditions"].isin(DARK_LIGHT_CODES).astype(int),
            "is_motorcycle": data["vehicle_type"].isin(MOTORCYCLE_CODES.keys()).astype(int),
            "is_rural": (data["urban_or_rural_area"] == RURAL_CODE).astype(int),
            "ksi": data["collision_severity"].isin(KSI_SEVERITIES).astype(int),
            "year": data["collision_year"].astype(int),
        }
    ).reset_index(drop=True)
    assert tuple(road.columns[: len(ROAD_FEATURES)]) == ROAD_FEATURES
    return road


def split_by_year(road: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Validasi temporal: tahun terakhir jadi data uji, sisanya data latih (meniru pemakaian ke depan)."""
    test_year = int(road["year"].max())
    return road[road["year"] < test_year], road[road["year"] == test_year]


def year_range(road: pd.DataFrame) -> str:
    return f"{int(road['year'].min())}–{int(road['year'].max())}"


def summarize(road: pd.DataFrame) -> dict:
    by_group = (
        road.groupby(["is_motorcycle", "is_dark"])["ksi"].agg(["mean", "size"]).reset_index()
    )
    return {
        "years": year_range(road),
        "rows": int(len(road)),
        "ksi_rate": round(float(road["ksi"].mean()), 4),
        "rows_per_year": {int(k): int(v) for k, v in road["year"].value_counts().sort_index().items()},
        "motorcycle_share": round(float(road["is_motorcycle"].mean()), 4),
        "ksi_rate_by_vehicle_and_light": [
            {
                "vehicle": "motor" if row.is_motorcycle else "mobil",
                "light": "gelap" if row.is_dark else "terang",
                "ksi_rate": round(float(row.mean), 4),
                "rows": int(row.size),
            }
            for row in by_group.itertuples()
        ],
    }


def features_and_label(frame: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    return frame[list(ROAD_FEATURES)].to_numpy(dtype=float), frame["ksi"].to_numpy()
