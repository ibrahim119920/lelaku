# Lelaku Backend

FastAPI + SQLAlchemy (async, asyncpg) + Alembic. Kontrak API untuk frontend ada di [`../integration-docs/`](../integration-docs/README.md).

## Struktur

```text
app/
├── main.py          # FastAPI app, CORS, error handler, registrasi router
├── models.py        # import semua model (dipakai Alembic autogenerate)
├── core/            # config, database session, security (Argon2 + hash token sesi), deps, exceptions
├── auth/            # register/login/logout, profil, sesi cookie (router → service → repository → schemas → models)
├── vehicle/         # CRUD kendaraan milik driver (router → service → repository → schemas → models)
├── trip/            # Trip, RideRequest, TripMember, Rating, matching, peta & titik jemput
├── chat/            # Message dalam trip
├── risk/            # inference risiko trip + artefak model (router → service → predictor → features)
├── geocode/         # pencarian koordinat via backend (Google primer, Nominatim fallback)
└── verification/    # upload dokumen verifikasi driver (router → service → schemas)
alembic/versions/    # migration 0001–0009, satu per domain
tests/               # test integrasi terhadap Postgres
```

## Menjalankan

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate            # Windows (Git Bash: source .venv/Scripts/activate)
pip install -r requirements-dev.txt
cp .env.example .env              # isi DATABASE_URL dan TEST_DATABASE_URL
alembic upgrade head
alembic check
uvicorn app.main:app --reload     # http://localhost:8000/docs
```

Semua perintah dijalankan dari folder `backend/` karena import memakai `app.*`
dan `Settings` membaca `.env` relatif terhadap working directory.

## Test

Test butuh database Postgres **kosong khusus test** (semua tabel di-drop dan
dibuat ulang). Isi `TEST_DATABASE_URL` di environment atau `backend/.env`:

```bash
pytest
```

Contoh database test lokal dengan Docker:

```bash
docker run -d --name lelaku-pg-test -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=lelaku_test -p 55432:5432 postgres:16-alpine
TEST_DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:55432/lelaku_test pytest
```

Test tidak pernah memakai `DATABASE_URL` aplikasi dan menolak host
`supabase.co` kecuali `ALLOW_SUPABASE_TEST_DB=1` diset.

## Catatan Modul Auth

Auth memakai **sesi server-side**: login mengirim cookie `lelaku_session` (HttpOnly) berisi token opaque, dan database hanya menyimpan hash SHA-256-nya (`user_sessions`). Password di-hash Argon2 di threadpool. Kontrak endpoint: [`../integration-docs/auth-api.md`](../integration-docs/auth-api.md).

- `app/auth/deps.py::get_current_user` adalah satu-satunya tempat sesi divalidasi; modul trip/chat memakai `CurrentUserId` (`app/core/deps.py`).
- Set `APP_ENV=development` di `.env` untuk dev lokal. Selain itu cookie memakai flag `Secure` dan butuh HTTPS.
- Jalankan `alembic upgrade head` (sampai `0009_trip_location_labels`). Test memakai `create_all`, jadi migration perlu dicoba terpisah di database kosong.
- Rate limiting login, pembersihan sesi kedaluwarsa, dan review admin dokumen identitas belum diimplementasikan; verifikasi driver saat ini langsung `verified` setelah upload (lihat `integration-docs/verification-api.md`).
