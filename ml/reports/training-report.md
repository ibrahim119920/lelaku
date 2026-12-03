# Laporan Training Model Risiko Trip (LL-09)

Dihasilkan otomatis oleh `python -m lelaku_ml.train` pada 2026-12-02.
Versi model: `risk-v1-2026-12-02` · scikit-learn 1.9.1.
Penjelasan metode, asumsi, dan batasan ada di `docs/ml-risk-detection.md`.

## Tahap 1 — Road model (data nyata UK STATS19)

- Baris data: 702,713 kendaraan (mobil/taksi dan motor ≤125cc) dalam kecelakaan 2021–2025.
- Proporsi kecelakaan berat/fatal (KSI): 21.2%.
- Validasi temporal: latih 2021–2024 (567,221 baris), uji 2025 (135,492 baris).
- Model terpilih: `hist_gradient_boosting` (ROC-AUC tertinggi).

| Model | ROC-AUC | Brier | Log loss |
| --- | --- | --- | --- |
| logistic_regression | 0.5577 | 0.1782 | 0.5416 |
| hist_gradient_boosting | 0.5651 | 0.1777 | 0.5403 |
| baseline_constant | 0.5000 | 0.1798 | 0.5458 |

Proporsi KSI aktual per jenis kendaraan dan kondisi cahaya:

| Kendaraan | Cahaya | Proporsi KSI | Jumlah baris |
| --- | --- | --- | --- |
| mobil | terang | 19.9% | 460,789 |
| mobil | gelap | 23.6% | 192,129 |
| motor | terang | 23.1% | 34,465 |
| motor | gelap | 26.5% | 15,330 |

Prediksi road model untuk beberapa kombinasi (jalan dalam kota):

| Kendaraan | Jam | Akhir pekan | Gelap | P(KSI) |
| --- | --- | --- | --- | --- |
| mobil | 08.00 | tidak | tidak | 15.5% |
| mobil | 08.00 | ya | tidak | 19.1% |
| mobil | 13.00 | tidak | tidak | 17.3% |
| mobil | 13.00 | ya | tidak | 18.0% |
| mobil | 20.00 | tidak | ya | 18.9% |
| mobil | 20.00 | ya | ya | 21.4% |
| mobil | 02.00 | tidak | ya | 24.8% |
| mobil | 02.00 | ya | ya | 27.0% |
| motor | 08.00 | tidak | tidak | 22.2% |
| motor | 08.00 | ya | tidak | 23.2% |
| motor | 13.00 | tidak | tidak | 16.5% |
| motor | 13.00 | ya | tidak | 18.9% |
| motor | 20.00 | tidak | ya | 21.1% |
| motor | 20.00 | ya | ya | 20.4% |
| motor | 02.00 | tidak | ya | 37.2% |
| motor | 02.00 | ya | ya | 33.6% |

![KSI per jam](figures/stats19-ksi-per-jam.png)

## Tahap 2 — Dataset sintetis

- 30,000 trip dari 3,000 driver sintetis (seed 42).
- Distribusi label: rendah 18,000 (60%), sedang 8,400 (28%), tinggi 3,600 (12%).
- Batas skor laten: low < 1.310 ≤ medium < 3.140 ≤ high.
- Berkas: `ml/data/synthetic/lelaku_trips_synthetic.csv`.

![Distribusi label](figures/distribusi-label.png)

## Tahap 2 — Risk model

Split per driver (GroupShuffleSplit 80/20): latih 24,041 trip, uji 5,959 trip. Pemilihan model: macro F1 tertinggi pada 5-fold GroupKFold (per driver) di data latih.

| Model | CV macro F1 (mean ± sd) | Uji macro F1 | Uji accuracy |
| --- | --- | --- | --- |
| logistic_regression | 0.8046 ± 0.0101 | 0.8019 | 0.8273 |
| random_forest | 0.8205 ± 0.0104 | 0.8185 | 0.8379 |
| hist_gradient_boosting **(terpilih)** | 0.8242 ± 0.0103 | 0.8217 | 0.8392 |

Model terpilih pada data uji: accuracy **0.8392**, macro F1 **0.8217**.

| Kelas | Precision | Recall | F1 | Support |
| --- | --- | --- | --- | --- |
| rendah | 0.9290 | 0.8630 | 0.8948 | 3592 |
| sedang | 0.6965 | 0.7705 | 0.7317 | 1695 |
| tinggi | 0.7965 | 0.8854 | 0.8386 | 672 |

Confusion matrix (baris = label sebenarnya, kolom = prediksi):

| | rendah | sedang | tinggi |
| --- | --- | --- | --- |
| **rendah** | 3100 | 492 | 0 |
| **sedang** | 237 | 1306 | 152 |
| **tinggi** | 0 | 77 | 595 |

![Confusion matrix](figures/confusion-matrix.png)

Permutation importance (penurunan macro F1 bila fitur diacak):

| Fitur | Rata-rata | Simpangan baku |
| --- | --- | --- |
| `road_ksi_prob` | 0.2575 | 0.0027 |
| `driver_report_count` | 0.1158 | 0.0029 |
| `driver_cancel_rate` | 0.0954 | 0.0010 |
| `driver_completed_trips` | 0.0482 | 0.0030 |
| `driver_avg_rating` | 0.0283 | 0.0021 |
| `is_dark` | 0.0243 | 0.0019 |
| `driver_total_ratings` | 0.0078 | 0.0013 |
| `distance_km` | 0.0037 | 0.0008 |
| `is_motorcycle` | -0.0014 | 0.0023 |

![Feature importance](figures/feature-importance.png)

![Perbandingan model](figures/perbandingan-model.png)

## Contoh inferensi

**Mobil siang, driver berpengalaman** → `low` (skor 0.00, P(KSI jalan) 17.4%)

- Probabilitas: rendah 100%, sedang 0%, tinggi 0%
- Faktor teratas: tidak ada faktor menonjol

**Motor malam, driver baru** → `medium` (skor 0.50, P(KSI jalan) 26.9%)

- Probabilitas: rendah 3%, sedang 95%, tinggi 2%
- Faktor teratas: Kombinasi waktu, hari, dan kendaraan ini punya peluang kecelakaan berat lebih tinggi (data kecelakaan STATS19). (dampak 3.98); Driver baru menyelesaikan sedikit perjalanan. (dampak 1.49); Kendaraan berupa motor, lebih rentan saat terjadi kecelakaan. (dampak 0.86)

**Mobil antarkota, driver sering batal dan dilaporkan** → `high` (skor 1.00, P(KSI jalan) 29.0%)

- Probabilitas: rendah 0%, sedang 0%, tinggi 100%
- Faktor teratas: Driver cukup sering membatalkan perjalanan. (dampak 4.33); Driver pernah dilaporkan oleh penumpang. (dampak 3.34); Rating driver tergolong rendah. (dampak 2.45)
