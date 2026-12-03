# Deteksi Risiko Perjalanan Berbasis Machine Learning (LL-09)

Dokumen ini menjelaskan model AI di Lelaku: tujuan, sumber data, pelabelan, data sintetis, pelatihan, evaluasi, penerapan di aplikasi, dan batasannya. Angka hasil training terbaru ada di [`ml/reports/training-report.md`](../ml/reports/training-report.md) (dibuat otomatis), dan grafiknya di `ml/reports/figures/`.

## 1. Tujuan

Sebelum bergabung ke sebuah perjalanan, penumpang perlu tahu seberapa berisiko perjalanan itu. Model mengklasifikasikan setiap trip menjadi **low**, **medium**, atau **high**, lalu menampilkan **faktor penyebab** dalam bahasa yang mudah dipahami. Contohnya: "Driver cukup sering membatalkan perjalanan" atau "Perjalanan berangkat saat hari gelap".

Hasil model ini adalah perkiraan untuk membantu pengambilan keputusan, bukan jaminan keselamatan.

## 2. Pencarian model dan data

Sebelum membangun model sendiri, kami mencari model pretrained dan dataset yang sudah ada:

| Yang dicari | Hasil | Keputusan |
| --- | --- | --- |
| Model pretrained risiko perjalanan ride-sharing (Hugging Face, internet) | Tidak ada model publik. Model sejenis milik perusahaan ride-hailing bersifat tertutup (hanya tercatat sebagai paten). | Melatih model sendiri |
| Dataset ride-hailing Indonesia berlabel keselamatan | Tidak ada yang publik | Memakai data sintetis untuk fitur khas Lelaku |
| Data kecelakaan lalu lintas berlabel per kejadian | UK STATS19 (resmi, lengkap, lisensi terbuka), Addis Ababa RTA, US Accidents | **UK STATS19** dipilih |
| Data kecelakaan Indonesia | Hanya angka agregat per bulan atau per wilayah (BPS, portal data daerah) | Tidak bisa dipakai untuk melatih model |

Alasan memilih STATS19:

- Data resmi pemerintah UK dan tercatat per kendaraan per kecelakaan.
- Mencatat jenis kendaraan, termasuk motor ≤125cc yang mirip motor harian di Indonesia.
- Mencatat jam, hari, kondisi cahaya, dan tingkat keparahan.
- Berlisensi **Open Government Licence v3.0**, jadi bebas dipakai dengan menyebut sumber.

**Atribusi wajib:** *Contains public sector information licensed under the Open Government Licence v3.0.* Sumber: Department for Transport, "Road Safety Data", <https://www.data.gov.uk/dataset/road-accidents-safety-data>.

## 3. Arsitektur model (dua tahap)

```text
              DATA NYATA (UK STATS19)                         DATA SINTETIS LELAKU
 jam, akhir pekan, gelap, motor, luar kota                driver & trip simulasi + label
                  │                                                   │
                  ▼                                                   ▼
     ┌──────────────────────────┐   road_ksi_prob    ┌─────────────────────────────────┐
     │ Tahap 1: Road model       │ ─────────────────► │ Tahap 2: Risk model             │
     │ P(kecelakaan berat/fatal) │                    │ low / medium / high             │
     │ HistGradientBoosting      │                    │ HistGradientBoosting (terpilih) │
     └──────────────────────────┘                    └─────────────────────────────────┘
                                                                   │
                     + gelap, motor, jarak, pengalaman driver,     ▼
                       rating, rasio batal, jumlah laporan    risk_level, risk_score,
                                                              top_factors, model_version
```

- **Tahap 1** belajar dari data kecelakaan nyata. Pertanyaannya: *kalau terjadi kecelakaan, seberapa besar peluangnya berakibat berat atau fatal (KSI, killed or seriously injured)?* Keluarannya `road_ksi_prob`.
- **Tahap 2** menggabungkan `road_ksi_prob` dengan fitur khas Lelaku yang tidak ada di data kecelakaan mana pun, yaitu perilaku dan pengalaman driver. Hasilnya tingkat risiko trip.

Kedua tahap disimpan dalam satu artefak `backend/app/risk/artifacts/lelaku-risk.joblib` (sekitar 576 KB).

## 4. Tahap 1: road model (data nyata)

### 4.1 Data dan preprocessing

- **Berkas:** STATS19 collision dan vehicle edisi "last 5 years" (2021–2025), digabung lewat `collision_index`.
- **Satu baris** = satu kendaraan dalam satu kecelakaan.
- **Filter kendaraan:** mobil (kode 9), taksi/private hire (8), dan motor ≤125cc (kode 2, 3). Motor besar sengaja dikeluarkan karena tidak mewakili motor harian di Indonesia.
- **Baris yang dibuang:** jam tidak valid, kondisi cahaya tidak tercatat, dan wilayah urban/rural tidak diketahui.
- **Hasil:** 702.713 baris, dengan 21,2% di antaranya kecelakaan KSI.

| Fitur | Asal di STATS19 | Cara dihitung di Lelaku |
| --- | --- | --- |
| `hour` | jam dari kolom `time` | jam keberangkatan dalam WIB |
| `is_weekend` | `day_of_week` = Sabtu/Minggu | hari keberangkatan Sabtu/Minggu |
| `is_dark` | `light_conditions` 4–7 (gelap) | jam 18.00–05.59 (siang dan malam di Yogyakarta relatif tetap sepanjang tahun) |
| `is_motorcycle` | `vehicle_type` 2, 3 | jenis kendaraan `motorcycle` |
| `is_rural` | `urban_or_rural_area` = rural | jarak trip ≥ 20 km (diasumsikan lewat jalan antarkota) |
| **label** `ksi` | `collision_severity` fatal/serious = 1, slight = 0 | — |

### 4.2 Validasi dan hasil

Validasi bersifat **temporal**: data 2021–2024 untuk latih (567.221 baris) dan 2025 untuk uji (135.492 baris). Cara ini meniru pemakaian sebenarnya, yaitu model memprediksi kejadian di masa depan.

| Model | ROC-AUC | Brier | Log loss |
| --- | --- | --- | --- |
| Baseline (selalu menebak rata-rata) | 0,500 | 0,1798 | 0,5458 |
| Logistic Regression | 0,558 | 0,1782 | 0,5416 |
| **HistGradientBoosting (terpilih)** | **0,565** | **0,1777** | **0,5403** |

ROC-AUC 0,565 tergolong lemah, dan itu wajar karena model hanya melihat 5 fitur kasar. Faktor yang paling menentukan keparahan, seperti kecepatan, sabuk pengaman, dan helm, tidak tersedia saat trip dibuat. Meski begitu, model ini jelas lebih baik dari baseline dan menangkap pola yang konsisten:

| Kendaraan | Cahaya | Proporsi KSI aktual |
| --- | --- | --- |
| mobil | terang | 19,9% |
| mobil | gelap | 23,6% |
| motor | terang | 23,1% |
| motor | gelap | 26,5% |

Grafik `figures/stats19-ksi-per-jam.png` menunjukkan risiko tertinggi pada dini hari (00.00–06.00), terutama untuk motor (sekitar 30–37%).

## 5. Tahap 2: dataset sintetis dan pelabelan

### 5.1 Kenapa sintetis

Lelaku belum punya pengguna nyata, dan tidak ada data publik tentang perilaku driver ride-sharing yang berlabel risiko. Issue LL-09 mengizinkan dataset sintetis **asal proses pembuatan dan pelabelannya terdokumentasi**. Bagian ini adalah dokumentasi tersebut. Kode lengkapnya ada di `ml/lelaku_ml/synthetic.py`, dan hasilnya tersimpan di `ml/data/synthetic/lelaku_trips_synthetic.csv`.

### 5.2 Langkah pembuatan

Pembuatan memakai seed acak 42, sehingga hasilnya selalu sama setiap kali dijalankan ulang.

**Langkah 1: bangkitkan 3.000 driver.**

| Atribut | Distribusi | Alasan |
| --- | --- | --- |
| Tipe driver | 12% "bermasalah", 88% normal | Minoritas driver menyumbang sebagian besar masalah |
| Driver baru | 25% punya 0–3 trip selesai | Aplikasi baru akan punya banyak driver baru |
| Trip selesai (driver lama) | Binomial negatif, rata-rata 40, minimal 4 | Ekor panjang: sedikit driver sangat aktif |
| Jenis kendaraan | 55% motor, 45% mobil | Ojek/nebeng motor dominan di Indonesia |
| Jumlah rating | Binomial(trip selesai, 0,65) | Tidak semua penumpang memberi rating |
| Rata-rata rating | Normal: driver normal N(4,6; 0,25), bermasalah N(3,6; 0,6), dibatasi 1–5. Bernilai 0 bila belum ada rating | Rating aplikasi transportasi umumnya tinggi |
| Rasio batal | Beta(1, 30) untuk normal (±3%), Beta(3, 8) untuk bermasalah (±27%) | Driver bermasalah sering membatalkan |
| Jumlah laporan | Poisson(0,1) untuk normal, Poisson(1,5) untuk bermasalah, maksimal 10 | Laporan jarang, kecuali untuk driver bermasalah |

**Langkah 2: bangkitkan 30.000 trip.** Setiap trip memilih satu driver secara acak.

| Atribut | Distribusi |
| --- | --- |
| Jam berangkat | Campuran: 35% sekitar pukul 07.00 (sd 1,2 jam), 30% sekitar 17.00 (sd 1,5), 35% merata 00–23 |
| Hari | Merata Senin–Minggu |
| Jarak | Log-normal dengan median 8 km, dibatasi 1–150 km |

**Langkah 3: hitung `road_ksi_prob`** memakai road model Tahap 1 (data nyata).

**Langkah 4: pelabelan.** Untuk setiap trip dihitung skor risiko laten:

```text
skor = 0,8 × z(road_ksi_prob)                 # risiko keparahan jalan, dari data nyata
     + 0,6 × gelap                            # keamanan personal saat gelap
     + 0,3 × motor                            # paparan langsung penumpang motor
     + 0,5 × min(jarak, 100) / 50             # makin jauh, makin lama terpapar
     + 1,0 × exp(−trip_selesai / 8)           # kurang pengalaman (1 = baru, ~0 = berpengalaman)
     + 0,8 × max(0, 4,5 − rating)             # hanya bila rating ≥ 3 ulasan
     + 4,0 × rasio_batal                      # 27% → 1,08
     + 0,7 × min(laporan, 5)
     + noise ~ Normal(0; 0,45)                # ketidakpastian, seperti dunia nyata
```

`z(road_ksi_prob)` adalah nilai `road_ksi_prob` yang distandarkan (dikurangi rata-rata, dibagi simpangan baku).

Skor lalu dipotong per kuantil:

- 60% terbawah menjadi **low** (skor < 1,310).
- 28% berikutnya menjadi **medium** (1,310 ≤ skor < 3,140).
- 12% teratas menjadi **high** (skor ≥ 3,140).

Komposisi ini dipilih karena sebagian besar perjalanan memang aman.

**Alasan bobot.**

- Komponen jalan memakai hasil model data nyata.
- Bobot komponen perilaku adalah **asumsi tim** yang mencerminkan prinsip berikut: laporan penumpang dan kebiasaan membatalkan adalah sinyal terkuat (seperti sistem keselamatan perusahaan ride-hailing yang memakai umpan balik penumpang), pengalaman dan rating menjadi sinyal menengah, dan waktu serta jarak menjadi sinyal pelengkap.
- Noise ditambahkan supaya label tidak bisa ditebak sempurna dari fitur, sehingga model harus mempelajari pola, bukan menyalin rumus.

**Yang dilihat model.** Model Tahap 2 **hanya** melihat 9 fitur: `road_ksi_prob`, `is_dark`, `is_motorcycle`, `distance_km`, `driver_completed_trips`, `driver_avg_rating`, `driver_total_ratings`, `driver_cancel_rate`, dan `driver_report_count`. Skor laten, noise, dan tipe driver tidak pernah diperlihatkan ke model.

### 5.3 Ringkasan dataset

| | Nilai |
| --- | --- |
| Jumlah trip / driver | 30.000 / 3.000 |
| Label | low 18.000 (60%), medium 8.400 (28%), high 3.600 (12%) |
| Motor / gelap / driver baru | 55% / 32,5% / 25,8% |
| Median jarak | 8 km |
| Median trip selesai driver | 20 |
| Risiko high pada driver normal vs bermasalah | 6,5% vs 51,7% |

## 6. Tahap 2: pelatihan dan evaluasi

### 6.1 Skema validasi

- **Split per driver** (GroupShuffleSplit 80/20): 24.041 trip latih dan 5.959 trip uji. Trip dari driver yang sama tidak pernah muncul di data latih dan data uji sekaligus. Tanpa ini, model bisa terlihat bagus hanya karena "hafal" driver tertentu.
- **Pemilihan model:** macro F1 tertinggi pada 5-fold GroupKFold di data latih.
- **Penanganan kelas tidak seimbang:** `class_weight="balanced"`. Metrik utamanya **macro F1**, supaya kelas high yang jarang tetap dinilai setara.

### 6.2 Perbandingan model

| Model | CV macro F1 | Uji macro F1 | Uji accuracy |
| --- | --- | --- | --- |
| Logistic Regression | 0,805 ± 0,010 | 0,802 | 0,827 |
| Random Forest | 0,821 ± 0,010 | 0,819 | 0,838 |
| **HistGradientBoosting (terpilih)** | **0,824 ± 0,010** | **0,822** | **0,839** |

### 6.3 Hasil per kelas (data uji)

| Kelas | Precision | Recall | F1 |
| --- | --- | --- | --- |
| low | 0,929 | 0,863 | 0,895 |
| medium | 0,697 | 0,771 | 0,732 |
| high | 0,797 | 0,885 | 0,839 |

Confusion matrix (baris = label sebenarnya, kolom = prediksi):

| | low | medium | high |
| --- | --- | --- | --- |
| **low** | 3.100 | 492 | 0 |
| **medium** | 237 | 1.306 | 152 |
| **high** | 0 | 77 | 595 |

Tidak ada trip low yang diprediksi high, dan sebaliknya. Semua kesalahan terjadi di kelas yang bersebelahan. Recall kelas high cukup tinggi (88,5%), jadi trip berisiko tinggi jarang terlewat. Untuk fitur keselamatan, ini lebih penting daripada sesekali memberi peringatan berlebih.

### 6.4 Fitur paling berpengaruh

Diukur dengan permutation importance, yaitu penurunan macro F1 bila nilai satu fitur diacak:

1. `road_ksi_prob` (0,258)
2. `driver_report_count` (0,116)
3. `driver_cancel_rate` (0,095)
4. `driver_completed_trips` (0,048)
5. `driver_avg_rating` (0,028)
6. `is_dark` (0,024)

`is_motorcycle` hampir tidak berpengaruh sendiri karena efeknya sudah terwakili di `road_ksi_prob`.

## 7. Penerapan di aplikasi

### 7.1 Alur

1. Penumpang membuka detail trip, dan frontend memanggil `GET /trips/{trip_id}/risk` (lihat [integration-docs/risk-api.md](../integration-docs/risk-api.md)).
2. Backend (`backend/app/risk/service.py`) menghitung fitur dari database:
   - jam dan hari dalam WIB dari `departure_time`;
   - jenis kendaraan;
   - jarak Haversine asal–tujuan;
   - jumlah trip `completed` milik driver;
   - rasio batal, yaitu trip `cancelled` dibagi trip yang sudah berakhir;
   - rating driver dari `driver_profiles`.
3. Model menghasilkan `risk_level`, `risk_score` (0–1), probabilitas per kelas, `road_ksi_prob`, dan maksimal 3 `top_factors`.
4. Halaman detail trip menampilkan lencana "Risiko rendah/sedang/tinggi" beserta daftar faktornya.

Fitur dihitung oleh **satu modul yang sama** (`backend/app/risk/features.py`), baik saat training maupun saat prediksi, sehingga tidak ada perbedaan definisi fitur.

### 7.2 Penjelasan faktor (`top_factors`)

Setiap fitur diganti satu per satu dengan nilai pembanding "aman", misalnya rasio batal 0, laporan 0, siang hari, atau driver dengan 30 trip. Skor mentah model (selisih skor kelas high dan low) lalu dibandingkan sebelum dan sesudah penggantian. Fitur yang paling menurunkan skor dianggap penyebab utama.

Skor mentah dipakai, bukan probabilitas, karena probabilitas bisa sudah 100% sehingga menghapus satu faktor tidak lagi mengubah angkanya. Trip dengan risiko low tidak menampilkan faktor.

### 7.3 Contoh hasil

| Trip | Hasil | Faktor teratas |
| --- | --- | --- |
| Mobil pukul 10.00, driver 60 trip, rating 4,8 | **low** | (tidak ada) |
| Motor pukul 22.00, driver baru 1 trip | **medium** | waktu/kendaraan berisiko (STATS19), driver baru, kendaraan motor |
| Mobil antarkota pukul 19.00, rasio batal 30%, 3 laporan, rating 3,4 | **high** | sering membatalkan, pernah dilaporkan, rating rendah |

## 8. Batasan

1. **Label Tahap 2 bersifat sintetis.** Skor 0,82 menunjukkan model mampu mempelajari konsep risiko yang kami definisikan. Angka ini **belum** membuktikan akurasi di dunia nyata. Validasi sebenarnya membutuhkan data perjalanan dan laporan dari pengguna Lelaku.
2. **Data jalan berasal dari UK**, bukan Indonesia. Kondisi jalan, kepadatan, dan budaya berkendara berbeda. Yang dipakai hanya pola relatif (malam lebih berbahaya, motor lebih rentan) yang secara umum juga berlaku di Indonesia.
3. **Road model lemah** (ROC-AUC 0,565) karena fitur yang tersedia sebelum perjalanan terbatas.
4. **Fitur laporan belum ada di aplikasi.** `driver_report_count` saat ini selalu 0 di produksi, jadi faktor "pernah dilaporkan" baru aktif setelah fitur laporan penumpang dibuat.
5. **"Gelap" dan "luar kota" didekati** dari jam dan jarak, bukan dari data cahaya atau peta jalan sebenarnya.
6. **Probabilitas cenderung terlalu yakin** (sering 0% atau 100%) karena label sintetis cukup terpisah. Karena itu lencana level lebih bisa diandalkan daripada angka probabilitas persisnya.
7. **Risiko bias:** driver baru otomatis mendapat risiko sedikit lebih tinggi. Hal ini dimitigasi dengan menampilkan alasannya secara transparan ("Driver baru menyelesaikan sedikit perjalanan"), sehingga penumpang bisa menilai sendiri.

## 9. Melatih ulang

Lihat [`ml/README.md`](../ml/README.md). Ringkasnya:

```bash
cd ml
pip install -r requirements.txt
python -m lelaku_ml.train        # unduh STATS19 bila belum ada, latih, simpan artefak & laporan
python -m pytest tests            # test pipeline
```

Latih ulang bila:

- definisi fitur di `backend/app/risk/features.py` berubah (artefak lama akan ditolak saat dimuat);
- versi scikit-learn di backend dinaikkan;
- data nyata Lelaku sudah tersedia. Pada tahap ini, label sintetis diganti label dari laporan penumpang dan insiden nyata.

Versi model tercatat di field `model_version` pada setiap respons API.
