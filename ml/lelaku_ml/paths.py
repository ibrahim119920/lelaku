"""Lokasi file dan akses ke modul fitur milik backend (satu sumber definisi fitur)."""

import sys
from pathlib import Path

ML_DIR = Path(__file__).resolve().parents[1]
REPO_DIR = ML_DIR.parent
BACKEND_DIR = REPO_DIR / "backend"

RAW_DIR = ML_DIR / "data" / "raw"
SYNTHETIC_DIR = ML_DIR / "data" / "synthetic"
REPORTS_DIR = ML_DIR / "reports"
FIGURES_DIR = REPORTS_DIR / "figures"

# Berkas "last 5 years" DfT; edisi yang dipakai saat ini berisi 2021–2025.
STATS19_COLLISION_CSV = RAW_DIR / "dft-collision-last-5-years.csv"
STATS19_VEHICLE_CSV = RAW_DIR / "dft-vehicle-last-5-years.csv"
STATS19_BASE_URL = "https://data.dft.gov.uk/road-accidents-safety-data"
STATS19_DOWNLOADS = {
    STATS19_COLLISION_CSV: f"{STATS19_BASE_URL}/dft-road-casualty-statistics-collision-last-5-years.csv",
    STATS19_VEHICLE_CSV: f"{STATS19_BASE_URL}/dft-road-casualty-statistics-vehicle-last-5-years.csv",
}

ARTIFACT_PATH = BACKEND_DIR / "app" / "risk" / "artifacts" / "lelaku-risk.joblib"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))
