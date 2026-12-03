# ml/: Model Risiko Trip (LL-09)

Pipeline training untuk model klasifikasi risiko perjalanan (`low` / `medium` / `high`) yang dipakai endpoint `GET /trips/{trip_id}/risk`. Penjelasan lengkap metode, data, pelabelan, dan batasan ada di [docs/ml-risk-detection.md](../docs/ml-risk-detection.md).

## Struktur

| Path | Isi |
| --- | --- |
| `lelaku_ml/stats19.py` | Tahap 1: unduh dan olah data kecelakaan UK STATS19 |
| `lelaku_ml/synthetic.py` | Tahap 2: dataset trip sintetis dan aturan pelabelan |
| `lelaku_ml/train.py` | Latih dan bandingkan model, evaluasi, simpan artefak, tulis laporan |
| `lelaku_ml/paths.py` | Lokasi berkas; menambahkan `backend/` ke `sys.path` |
| `data/raw/` | CSV STATS19 hasil unduhan (sekitar 200 MB, **tidak** di-commit) |
| `data/synthetic/lelaku_trips_synthetic.csv` | Dataset sintetis 30.000 trip |
| `reports/training-report.md` | Laporan hasil training (dibuat otomatis) |
| `reports/metrics.json` | Semua metrik dalam format JSON |
| `reports/figures/*.png` | Grafik untuk laporan |
| `tests/` | Test pipeline (tanpa perlu mengunduh STATS19) |

Definisi fitur **tidak** ada di folder ini, melainkan di `backend/app/risk/features.py`, supaya training dan backend memakai kode yang sama. Artefak model disimpan ke `backend/app/risk/artifacts/lelaku-risk.joblib`.

## Menjalankan

Tidak perlu GPU atau Google Colab. Training memakan sekitar 1 menit di CPU laptop.

```bash
cd ml
python -m venv .venv && .venv/Scripts/activate      # Windows (Linux/macOS: source .venv/bin/activate)
pip install -r requirements.txt
python -m lelaku_ml.train
python -m pytest tests
```

Pada eksekusi pertama, `train` mengunduh dua CSV STATS19 (sekitar 200 MB) ke `data/raw/`. Semua langkah memakai seed 42, jadi hasilnya bisa diulang.

Setelah training:

1. Jalankan test backend (`cd backend && python -m pytest`), karena test risiko memuat artefak baru.
2. Versi scikit-learn di `requirements.txt` harus sama dengan di `backend/requirements.txt`.

## Sumber data

Contains public sector information licensed under the Open Government Licence v3.0. Sumber: Department for Transport, *Road Safety Data* (STATS19), <https://www.data.gov.uk/dataset/road-accidents-safety-data>.
