# Deployment Satu VM (Backend + Frontend + PostgreSQL)

Cakupan: menjalankan Lelaku di satu VM untuk demo dan acceptance testing
(LL-16/LL-17). Tidak ada Docker Compose di repo; langkah di bawah memakai
proses sistem langsung (systemd/tmux) dengan database PostgreSQL di VM yang
sama atau managed database.

## 1. Prasyarat

- Ubuntu 22.04+, Python 3.11+, Node.js 20+, PostgreSQL 15/16.
- Port terbuka: `80/443` (web), `8000` hanya internal bila ada reverse proxy.
- File rahasia disiapkan di server, tidak masuk Git.

## 2. Variabel environment

Backend (`backend/.env`):

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `DATABASE_URL` | ya | Connection string PostgreSQL production. |
| `TEST_DATABASE_URL` | tidak di server | Hanya untuk CI/lokal; jangan samakan dengan production. |
| `APP_ENV` | ya | `production` agar cookie `Secure` aktif (butuh HTTPS). |
| `CORS_ORIGINS` | ya | Origin frontend production, dipisah koma. |
| `GOOGLE_GEOCODING_API_KEY` | opsional | Tanpa key, geocoding memakai Nominatim. Batasi key per IP server. |
| `UPLOAD_DIR` | opsional | Default `uploads/` di folder backend. Backup bersama VM. |
| `SESSION_TTL_SECONDS` | opsional | Default 7 hari. |

Frontend (`frontend/.env.local` saat build):

| Variabel | Keterangan |
| --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | URL publik backend (mis. `https://api.example.com`). |
| `BACKEND_API_URL` | URL backend untuk render server-side (biasanya sama). |
| `NEXT_PUBLIC_ENABLE_SW` | Set `true` bila ingin service worker aktif di non-production. |

## 3. Urutan deploy backend

```bash
cd backend
python -m venv .venv && .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # isi sesuai tabel di atas
alembic upgrade head
alembic current        # harus 0009 (head)
alembic check          # harus bersih
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Verifikasi: `GET /health`, `GET /health/db` → `{"status":"ok"}`.

## 4. Build dan jalan frontend

```bash
cd frontend
npm ci
npm run lint && npm run typecheck && npm test
npm run build
npm run start -- --port 3000
```

PWA aktif otomatis di production build (`manifest.ts`, `/sw.js`,
`/offline`). Halaman `/offline` tampil saat navigasi gagal karena jaringan.

## 5. Smoke test pasca-deploy

1. Register → login → buka profil.
2. Upload dokumen di `/verification` → status driver `verified`.
3. Tambah kendaraan di `/vehicles`.
4. Publish trip, cari dari akun penumpang, ajukan join request.
5. Terima request sebagai driver, cek `GET /trips/{id}/risk` dan chat.
6. Selesaikan trip (`published → ongoing → completed`), beri rating dua arah.

## 6. Batasan yang masih berlaku

- Verifikasi driver langsung `verified` tanpa review admin.
- Risk detection bersifat advisory; tidak memblokir join/publish.
- `driver_report_count` selalu `0` (fitur lapor belum ada).
- Dokumen verifikasi di disk lokal; pindah VM harus migrasi folder `UPLOAD_DIR`.
- Belum ada rate limiting login dan pembersihan sesi kedaluwarsa otomatis.
