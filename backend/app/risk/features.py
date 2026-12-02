"""Definisi fitur model risiko trip (LL-09).

Modul ini sengaja tanpa dependency (tidak mengimpor config/database/sklearn) supaya bisa
dipakai bersama oleh pipeline training di `ml/` dan oleh endpoint inference di backend.
Dengan begitu fitur saat training dan saat prediksi dijamin dihitung dengan cara yang sama.

Ada dua tahap model:

1. Road model (data nyata UK STATS19): peluang kecelakaan berakibat berat/fatal (KSI)
   berdasarkan jam, akhir pekan, gelap/terang, jenis kendaraan, dan jalan luar kota.
2. Risk model (dataset trip sintetis Lelaku): tingkat risiko trip low/medium/high dari
   keluaran road model ditambah fitur perjalanan dan perilaku driver.
"""

from dataclasses import dataclass

# ---------- Tahap 1: road model ----------

ROAD_FEATURES = ("hour", "is_weekend", "is_dark", "is_motorcycle", "is_rural")

# Di Yogyakarta matahari terbenam sekitar 17.30–18.00 dan terbit 05.30–06.00 sepanjang tahun,
# jadi "gelap" cukup didekati dari jam lokal. Di STATS19 kolom light_conditions dipakai langsung.
DARK_START_HOUR = 18
DARK_END_HOUR = 6

# Trip sejauh ini diasumsikan melewati jalan antarkota (STATS19: urban_or_rural_area = rural).
RURAL_DISTANCE_KM = 20.0


def is_dark_hour(hour: int) -> bool:
    return hour >= DARK_START_HOUR or hour < DARK_END_HOUR


def road_feature_row(*, hour: int, is_weekend: bool, is_dark: bool, is_motorcycle: bool, is_rural: bool) -> list[float]:
    return [float(hour), float(is_weekend), float(is_dark), float(is_motorcycle), float(is_rural)]


# ---------- Tahap 2: risk model ----------

RISK_FEATURES = (
    "road_ksi_prob",
    "is_dark",
    "is_motorcycle",
    "distance_km",
    "driver_completed_trips",
    "driver_avg_rating",
    "driver_total_ratings",
    "driver_cancel_rate",
    "driver_report_count",
)

RISK_LEVELS = ("low", "medium", "high")


@dataclass(frozen=True)
class TripContext:
    """Data mentah satu trip yang dibutuhkan untuk menghitung fitur (dari database atau generator)."""

    local_hour: int  # jam keberangkatan di zona waktu lokal (Asia/Jakarta)
    local_weekday: int  # 0 = Senin ... 6 = Minggu (datetime.weekday())
    is_motorcycle: bool
    distance_km: float
    driver_completed_trips: int
    driver_avg_rating: float  # 0 bila belum ada rating
    driver_total_ratings: int
    driver_cancel_rate: float  # trip dibatalkan driver / seluruh trip driver yang sudah berakhir
    driver_report_count: int  # laporan valid terhadap driver (0 sampai fitur laporan tersedia)

    @property
    def is_weekend(self) -> bool:
        return self.local_weekday >= 5

    @property
    def is_dark(self) -> bool:
        return is_dark_hour(self.local_hour)

    @property
    def is_rural(self) -> bool:
        return self.distance_km >= RURAL_DISTANCE_KM

    def road_row(self) -> list[float]:
        return road_feature_row(
            hour=self.local_hour,
            is_weekend=self.is_weekend,
            is_dark=self.is_dark,
            is_motorcycle=self.is_motorcycle,
            is_rural=self.is_rural,
        )

    def risk_row(self, road_ksi_prob: float) -> list[float]:
        return [
            float(road_ksi_prob),
            float(self.is_dark),
            float(self.is_motorcycle),
            float(self.distance_km),
            float(self.driver_completed_trips),
            float(self.driver_avg_rating),
            float(self.driver_total_ratings),
            float(self.driver_cancel_rate),
            float(self.driver_report_count),
        ]


# ---------- Penjelasan (top_factors) ----------

# Nilai "aman" pembanding: faktor dihitung dari seberapa turun skor risiko bila fitur itu
# diganti nilai pembandingnya. road_ksi_prob & distance_km diisi dari median data latih.
SAFE_REFERENCE: dict[str, float] = {
    "is_dark": 0.0,
    "is_motorcycle": 0.0,
    "driver_completed_trips": 30.0,
    "driver_avg_rating": 4.8,
    "driver_total_ratings": 20.0,
    "driver_cancel_rate": 0.0,
    "driver_report_count": 0.0,
}

FACTOR_MESSAGES: dict[str, str] = {
    "road_ksi_prob": "Kombinasi waktu, hari, dan kendaraan ini punya peluang kecelakaan berat lebih tinggi (data kecelakaan STATS19).",
    "is_dark": "Perjalanan berangkat saat hari gelap (18.00–06.00).",
    "is_motorcycle": "Kendaraan berupa motor, lebih rentan saat terjadi kecelakaan.",
    "distance_km": "Jarak perjalanan cukup jauh.",
    "driver_completed_trips": "Driver baru menyelesaikan sedikit perjalanan.",
    "driver_avg_rating": "Rating driver tergolong rendah.",
    "driver_total_ratings": "Driver belum banyak menerima rating.",
    "driver_cancel_rate": "Driver cukup sering membatalkan perjalanan.",
    "driver_report_count": "Driver pernah dilaporkan oleh penumpang.",
}
