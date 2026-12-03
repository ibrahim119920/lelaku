# Rencana Verifikasi Driver untuk Deployment Satu VM

Status: **draft perencanaan** — 2026-12-03

> **Implementasi sementara (2026-12-03):** karena keterbatasan waktu, versi yang
> sudah masuk repo hanya `POST /verification/driver`: unggah dokumen langsung
> menandai driver `verified` tanpa review admin. Lihat
> [`integration-docs/verification-api.md`](../integration-docs/verification-api.md).
> Bagian review admin di dokumen ini adalah target berikutnya.

Dokumen ini merancang alur verifikasi driver yang aman, murah, dan cocok untuk
deployment satu VM (Docker Compose, API + web + Caddy, database PostgreSQL).
Fokusnya menutup celah P0: saat ini user baru tidak punya cara menjadi driver
terverifikasi, sehingga `POST /trips` selalu 403 kecuali memakai data seed.

## 1. Tujuan dan batasan

Tujuan:

- Memberi alur resmi bagi user untuk mengajukan verifikasi driver.
- Menyimpan dokumen identitas dengan aman di VM tanpa layanan object storage.
- Menyediakan antrean review admin: setujui atau tolak dengan alasan.
- Menjadikan status `verified` sebagai syarat publikasi trip.
- Tetap sederhana untuk dioperasikan satu orang.

Tidak termasuk fase ini:

- OCR, e-KYC pihak ketiga, atau verifikasi otomatis dokumen.
- Verifikasi dokumen kendaraan (STNK) — bisa jadi fase berikutnya.
- RBAC granular; cukup satu flag admin.
- Multi-VM / horizontal scaling; arsitektur file lokal sengaja dipilih untuk
  satu VM.
- Notifikasi email/WhatsApp otomatis.

## 2. Kondisi saat ini

| Hal | Kondisi |
| --- | --- |
| `users.identity_status` | Ada, nilai `verified`/`unverified`, default `unverified` |
| `driver_profiles.verification_status` | Ada, default `pending`; dicek di `POST /trips` |
| Endpoint verifikasi | Belum ada |
| Upload dokumen | Belum ada; `document_url` hanya kolom |
| Admin | Belum ada konsep admin/role |
| Pembuatan driver terverifikasi | Hanya lewat seed/SQL manual |
| Deployment | Belum ada Docker Compose; CI sudah ada, CD belum |

## 3. Keputusan arsitektur

| Keputusan | Pilihan | Alasan |
| --- | --- | --- |
| Penyimpanan file | **Disk lokal VM** di volume Docker `uploads_data` | Tanpa biaya tambahan; cukup untuk satu VM |
| Metadata | Tabel `driver_verification_requests` di PostgreSQL | Audit, status, alasan penolakan, riwayat |
| Akses file | Lewat endpoint API ber-sesi, bukan URL publik | Dokumen identitas sensitif |
| Admin | Kolom `users.is_admin` + dependency `CurrentAdmin` | Paling sederhana, tanpa tabel role |
| Format file | JPG, PNG, PDF; maks 5 MB per file | Umum dipakai KTP/SIM |
| Validasi tipe | `content_type` + magic bytes (`filetype`) | `content_type` dari client bisa dipalsukan |
| Nama file | UUID acak + ekstensi dari tipe terdeteksi | Mencegah path traversal dan tabrakan |
| Request aktif | Maksimal satu `pending` per user (partial unique index) | Antrean admin tidak dobel |
| Sumber kebenaran status | `driver_profiles.verification_status` | Gate trip yang sudah ada tidak perlu diubah |
| Sinkronisasi identitas | Approve juga set `users.identity_status='verified'` | Satu alur untuk KTP + SIM |

Alternatif yang ditolak untuk fase ini:

- **Base64 di database**: membengkak dan memperlambat backup.
- **`bytea` di PostgreSQL**: lebih baik dari base64, tetapi file besar membuat
  dump dan pemulihan berat.
- **Supabase Storage/S3**: bisa ditambahkan nanti; tidak diperlukan untuk satu VM.
- **ClamAV**: boros RAM untuk VM 4 GB; mitigasi diganti validasi tipe dan
  penyajian sebagai attachment.

## 4. Alur pengguna dan admin

```text
User baru
  register/login
      |
      v
  tambah kendaraan (/vehicles)
      |
      v
  buka /verification
      upload KTP + SIM
      |
      v
  status pending  ------------------------------+
      |                                         |
      v                                         |
  Admin membuka /admin/verifications            |
      |                                         |
      +--> approve --> verified --> bisa publish |
      |                                         |
      +--> reject (alasan) --> rejected --------+
                                   |
                                   v
                             perbaiki & kirim ulang
```

Aturan status:

| Status request | `driver_profiles.verification_status` | Dampak |
| --- | --- | --- |
| `pending` | `pending` | Belum bisa publish |
| `approved` | `verified` | Bisa publish trip |
| `rejected` | `rejected` | Belum bisa publish; boleh kirim ulang |
| `cancelled` (opsional) | `pending`/`rejected` | User membatalkan pengajuan |

## 5. Perubahan database (migration `0008`)

### 5.1 Kolom admin

```text
users.is_admin BOOLEAN NOT NULL DEFAULT FALSE
```

Index parsial opsional untuk pencarian admin:

```text
CREATE INDEX ix_users_is_admin_true ON users (user_id) WHERE is_admin;
```

### 5.2 Tabel pengajuan

```text
driver_verification_requests
  request_id              UUID PK
  user_id                 UUID FK users(user_id) ON DELETE CASCADE
  status                  VARCHAR(16) NOT NULL DEFAULT 'pending'
  id_document_path        VARCHAR(512) NOT NULL
  license_document_path   VARCHAR(512) NOT NULL
  note                    VARCHAR(500) NULL
  rejection_reason        VARCHAR(500) NULL
  reviewed_by             UUID FK users(user_id) NULL
  submitted_at            TIMESTAMPTZ NOT NULL DEFAULT now()
  reviewed_at             TIMESTAMPTZ NULL
```

Constraint dan index:

- `CHECK status IN ('pending','approved','rejected','cancelled')`.
- `CHECK (status <> 'rejected' OR rejection_reason IS NOT NULL)`.
- Partial unique index: satu `pending` per user.
  `CREATE UNIQUE INDEX uq_driver_verification_pending_per_user ON driver_verification_requests (user_id) WHERE status = 'pending';`
- Index antrean: `(status, submitted_at)`.

Catatan:

- `driver_profiles` tetap dipakai sebagai gate trip. Saat submit, buat/ubah
  baris `driver_profiles` dengan status `pending`; saat approve menjadi
  `verified`; saat reject menjadi `rejected`.
- `users.identity_status` diubah menjadi `verified` saat approve karena
  verifikasi driver mencakup KTP.
- Migration harus bisa `upgrade` lalu `downgrade` tanpa kehilangan data lama.
  Jalankan `alembic check` setelahnya.

## 6. Kontrak API

Modul baru: `backend/app/verification/` (router, schemas, service, repository).
Upload helper: `backend/app/core/uploads.py`.
Dokumentasi kontrak: `integration-docs/verification-api.md`.

### 6.1 Endpoint user

| Method | Path | Auth | Fungsi |
| --- | --- | --- | --- |
| `POST` | `/verification/driver` | login | Kirim pengajuan (multipart) |
| `GET` | `/verification/driver/me` | login | Status pengajuan terakhir |
| `DELETE` | `/verification/driver/me` | login | Batalkan pengajuan `pending` (opsional) |
| `GET` | `/verification/driver/me/documents/{kind}` | pemilik | Unduh dokumen sendiri (`id`/`license`) |

Contoh request:

```http
POST /verification/driver
Content-Type: multipart/form-data

id_document=<file KTP>
license_document=<file SIM>
note=Sim A aktif
```

Response `201`:

```json
{
  "request_id": "uuid",
  "status": "pending",
  "submitted_at": "2026-12-03T10:00:00+07:00",
  "rejection_reason": null
}
```

Error:

| Status | Kapan |
| --- | --- |
| 400 | Tipe file tidak didukung, ukuran > 5 MB, atau file rusak |
| 401 | Belum login |
| 409 | Masih ada pengajuan `pending`, atau sudah `verified` |
| 422 | Field multipart kurang |

### 6.2 Endpoint admin

| Method | Path | Auth | Fungsi |
| --- | --- | --- | --- |
| `GET` | `/admin/verifications?status=pending&limit=20&offset=0` | admin | Antrean pengajuan |
| `GET` | `/admin/verifications/{request_id}` | admin | Detail + metadata dokumen |
| `GET` | `/admin/verifications/{request_id}/documents/{kind}` | admin | Unduh dokumen |
| `PATCH` | `/admin/verifications/{request_id}` | admin | Approve/reject |

Body review:

```json
{ "action": "approve" }
```

```json
{ "action": "reject", "rejection_reason": "Foto SIM buram, mohon unggah ulang." }
```

Aturan:

- Hanya request `pending` yang bisa direview (selain itu 409).
- Approve: lock baris request + `driver_profiles`, set `approved`/`verified`,
  set `users.identity_status='verified'`, isi `reviewed_by`/`reviewed_at`.
- Reject: alasan wajib 10–500 karakter, set `rejected`, alasan disimpan.
- Admin tidak boleh menilai pengajuannya sendiri (400/403).
- Semua unduhan dokumen dicatat di log (user, admin, request, waktu).

### 6.3 Perubahan respons `/auth/me`

Tambahkan field publik yang aman:

```json
{
  "is_admin": false,
  "driver_verification_status": "pending"
}
```

Tujuannya agar frontend bisa menampilkan CTA verifikasi dan menyembunyikan menu
admin tanpa memanggil endpoint tambahan.

## 7. Penyimpanan file di VM

### 7.1 Lokasi dan permission

```text
Host       : /srv/lelaku/uploads        (atau named volume uploads_data)
Container  : /app/uploads
Env API    : UPLOAD_DIR=/app/uploads
             MAX_UPLOAD_BYTES=5242880
```

- Proses API berjalan sebagai user non-root, mis. UID `10001`.
- Host directory dimiliki `10001:10001`, mode `750`.
- File disimpan dengan pola:

```text
/app/uploads/driver/<user_id>/<request_id>/id_<uuid>.jpg
/app/uploads/driver/<user_id>/<request_id>/license_<uuid>.pdf
```

- **Jangan** mount `uploads/` ke `StaticFiles` dan jangan expose `/uploads`
  lewat Caddy. Satu-satunya akses adalah endpoint ber-sesi.

### 7.2 Batas upload

- Ukuran per file: 5 MB; total request: 12 MB (multipart overhead).
- Caddy:

```text
request_body {
    max_size 12MB
}
```

- API membaca file per chunk 1 MB dan berhenti saat melewati batas.
- Simpan sebagai attachment:

```http
Content-Disposition: attachment; filename="ktp.jpg"
X-Content-Type-Options: nosniff
Cache-Control: no-store
```

### 7.3 Docker Compose (potongan)

```yaml
services:
  api:
    volumes:
      - uploads_data:/app/uploads
    environment:
      UPLOAD_DIR: /app/uploads
      MAX_UPLOAD_BYTES: "5242880"

volumes:
  uploads_data:
```

Jika memakai bind mount, pastikan permission host benar dan folder tidak ikut
tertimpa saat deploy.

### 7.4 Backup dan retensi

Backup wajib mencakup **database dan file** secara konsisten:

- Harian: `pg_dump` + arsip `uploads/` (nama file UUID memetakan baris DB).
- Simpan salinan **di luar VM** (mesin lain, Azure Blob, atau storage kampus).
  Satu VM berarti disk rusak = aplikasi dan dokumen hilang.
- Retensi:
  - `rejected`: file dihapus 30 hari setelah penolakan.
  - `approved`: disimpan selama akun aktif; dihapus 30 hari setelah akun dihapus.
  - `cancelled`: file dihapus segera.
- Script `backend/scripts/cleanup_uploads.py` dijalankan cron/systemd timer
  harian. Script hanya menghapus file yang tidak lagi dirujuk baris aktif.
- Uji restore minimal sekali sebelum demo: pulihkan DB + folder uploads ke
  VM/direktori lain, lalu buka satu dokumen lewat endpoint admin.

## 8. Frontend

Halaman baru:

| Route | Komponen | Keterangan |
| --- | --- | --- |
| `/verification` | `features/verification/verification-view.tsx` | Status + form upload |
| `/admin/verifications` | `features/verification/admin-verifications-view.tsx` | Antrean admin |

State yang ditampilkan di `/verification`:

- Belum pernah mengajukan: form upload KTP + SIM.
- `pending`: tanggal kirim, estimasi review, tombol batalkan (opsional).
- `rejected`: alasan penolakan + form kirim ulang.
- `verified`: status sukses dan tautan ke `/trips/new`.
- `is_admin`: tautan ke antrean admin (disembunyikan untuk user biasa).

Integrasi lain:

- Halaman `/trips/new` mengecek `driver_verification_status`; jika belum
  `verified`, tampilkan CTA ke `/verification` alih-alih pesan 403 mentah.
- Profil menampilkan badge status driver dan tautan verifikasi.
- Admin membuka dokumen lewat `fetch` + `credentials: "include"`, lalu
  `URL.createObjectURL`, supaya cookie sesi tetap terkirim dan file tidak
  dirender inline.
- Upload memakai `FormData`; jangan set `Content-Type` manual.
- Tampilkan batas 5 MB dan format yang diterima di UI.

## 9. Keamanan dan privasi

- Hanya pemilik dan admin yang bisa mengunduh dokumen.
- Tolak path traversal: gabungkan path dengan `Path.resolve()` lalu pastikan
  masih di dalam `UPLOAD_DIR`.
- Validasi magic bytes; jangan percaya ekstensi/nama file dari client.
- Jangan pernah mengeksekusi atau merender PDF/gambar inline.
- Log akses dokumen (siapa, kapan, request mana) tanpa mencatat isi file.
- Rate limit endpoint upload dan login (juga menutup celah brute force).
- Enkripsi disk VM (Azure SSE/disk encryption) dan backup terenkripsi.
- Minimalisasi data: hanya KTP + SIM; jangan minta data yang tidak perlu.
- Cantumkan persetujuan singkat saat upload: dokumen dipakai hanya untuk
  verifikasi dan disimpan sesuai kebijakan retensi.
- Hapus file saat akun dihapus atau pengajuan dibatalkan.
- Jangan menaruh `UPLOAD_DIR` di image Docker; volume harus persisten.
- Batasi akses SSH ke VM dan jalankan container sebagai non-root.

## 10. Pengujian

Backend (`backend/tests/test_verification.py`):

- Upload valid → 201, status `pending`, file ada di direktori uji.
- Tanpa login → 401.
- Tipe tidak didukung / spoof `content_type` → 400.
- Ukuran lebih dari 5 MB → 400 dan file tidak tersisa.
- Pengajuan kedua saat `pending` → 409.
- Approve oleh non-admin → 403.
- Approve → `driver_profiles.verification_status='verified'` dan
  `POST /trips` berhasil.
- Reject tanpa alasan → 422; dengan alasan → status `rejected` dan alasan
  terlihat di `GET /verification/driver/me`.
- Unduh dokumen oleh user lain → 403.
- Path traversal (`../`) → 400/404.
- Request yang sudah direview tidak bisa direview ulang → 409.

Frontend:

- Unit test pemetaan status dan validasi file.
- E2E: daftar → tambah kendaraan → unggah dokumen → admin approve → publish
  trip. Gunakan admin hasil seed E2E.
- TC baru di `docs/testing-matrix.md`.

CI:

- Test upload memakai `tmp_path`/direktori sementara, bukan folder produksi.
- Job E2E menyiapkan direktori upload sementara dan membersihkannya.
- `alembic upgrade head --sql` dan `alembic check` tetap lulus.

## 11. Tahapan implementasi dan estimasi

Asumsi 1 developer backend + 1 frontend, bisa paralel sebagian.

| Tahap | Pekerjaan | Estimasi | Usulan owner |
| --- | --- | --- | --- |
| 0 | Sepakati keputusan di bagian 15, buat issue | 0,5 hari | Ibrahim |
| 1 | Migration `0008`, model, `is_admin`, storage helper | 1 hari | Ibrahim/Bayu |
| 2 | API user: upload, status, unduh, validasi file | 1,5 hari | Ibrahim/Bayu |
| 3 | API admin: antrean, approve/reject, bootstrap admin | 1 hari | Ibrahim/Bayu |
| 4 | UI user `/verification` + guard publish | 1,5 hari | Sukmawati |
| 5 | UI admin `/admin/verifications` | 1 hari | Sukmawati |
| 6 | Test backend/frontend/E2E + dokumentasi kontrak | 1,5 hari | Semua |
| 7 | Docker Compose, volume, Caddy, backup, runbook | 1 hari | Sukmawati/Bayu |

Total sekitar **8–9 hari-orang**; dengan paralelisasi realistis **5–6 hari
kalender**. Untuk versi paling minimal (tanpa UI admin, review lewat SQL),
tahap 3 dan 5 bisa dipangkas, tetapi tidak disarankan untuk demo karena rawan
salah operasi.

## 12. Runbook deployment satu VM

1. Buat VM, DNS `app.<domain>` dan `api.<domain>`, lalu pasang Docker.
2. Siapkan folder upload: `mkdir -p /srv/lelaku/uploads`, owner UID container,
   mode `750`.
3. Siapkan `.env` produksi:
   - `APP_ENV=production`
   - `DATABASE_URL=...`
   - `CORS_ORIGINS=https://app.<domain>`
   - `UPLOAD_DIR=/app/uploads`
   - `MAX_UPLOAD_BYTES=5242880`
4. Jalankan migration: `alembic upgrade head`.
5. Buat admin pertama:
   `python -m scripts.promote_admin admin@example.com`.
6. Jalankan `docker compose up -d`; pastikan volume `uploads_data` terpasang.
7. Cek `/health`, `/health/db`, login, upload satu file uji, lalu approve.
8. Pastikan `GET https://api.<domain>/uploads/...` mengembalikan 404.
9. Restart container API; pastikan dokumen uji masih bisa diunduh.
10. Aktifkan backup harian DB + uploads ke luar VM dan alert disk > 80%.
11. Uji restore ke direktori sementara sebelum presentasi.

## 13. Monitoring dan operasi

- Metrik: jumlah `pending`, umur pengajuan tertua, jumlah approve/reject per
  minggu, error upload 4xx/5xx, penggunaan disk `uploads/`.
- Alert: disk > 80%, pengajuan pending > 3 hari, endpoint upload 5xx.
- Audit review: `reviewed_by`, `reviewed_at`, alasan penolakan tersimpan.
- Dashboard admin sederhana cukup menampilkan jumlah antrean.
- Rotasi/backup log akses dokumen.

## 14. Risiko dan mitigasi

| Risiko | Dampak | Mitigasi |
| --- | --- | --- |
| Disk VM rusak | Dokumen hilang | Backup harian ke luar VM + uji restore |
| Container recreate tanpa volume | File hilang | Named volume `uploads_data`, verifikasi saat deploy |
| Disk penuh | API/DB gagal | Alert 80%, retensi, cleanup script |
| File berbahaya | Malware/XSS | Whitelist tipe, magic bytes, attachment, nosniff |
| Dokumen bocor | Privasi | Endpoint ber-sesi, tanpa static, audit akses |
| Admin salah tolak/setujui | User dirugikan | Alasan wajib, audit, bisa ajukan ulang |
| Pindah ke multi-VM | File tidak shared | Rencana migrasi ke object storage saat scaling |
| Tidak ada admin aktif | Antrean macet | Bootstrap script + minimal dua admin |

## 15. Acceptance criteria

- [ ] User baru bisa mengajukan verifikasi dengan KTP + SIM.
- [ ] Pengajuan masuk antrean admin dan tidak bisa dobel saat `pending`.
- [ ] Admin bisa approve/reject; reject wajib beralasan.
- [ ] Approve membuat user bisa `POST /trips`; reject menampilkan alasan dan
      mengizinkan kirim ulang.
- [ ] Dokumen tidak bisa diakses tanpa sesi yang berhak.
- [ ] File tetap ada setelah container restart dan redeploy.
- [ ] Backup DB + uploads terbukti bisa direstore.
- [ ] Test backend, frontend, dan E2E lulus di CI.
- [ ] `integration-docs/verification-api.md` dan matriks test diperbarui.
- [ ] Runbook deployment dan retensi dokumen tersedia.

## 16. Keputusan yang perlu disepakati

1. **Dokumen wajib:** KTP + SIM. Apakah perlu selfie? Rekomendasi: tidak untuk
   MVP.
2. **Admin:** siapa yang memegang akun admin? Rekomendasi: dua orang (Ibrahim
   dan Bayu) agar antrean tidak macet.
3. **SLA review:** rekomendasi 1×24 jam.
4. **Retensi:** rekomendasi rejected 30 hari, approved selama akun aktif.
5. **Verifikasi kendaraan (STNK):** rekomendasi ditunda; kendaraan sudah
   dibatasi CRUD dan kapasitas.
6. **Batas ukuran:** rekomendasi 5 MB per file.
7. **Backup off-VM:** tentukan tujuan (mesin lain, Azure Blob, atau storage
   kampus) sebelum deploy.
