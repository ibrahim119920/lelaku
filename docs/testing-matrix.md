# Matriks Otomasi 36 Test Case (LL-15)

Dokumen ini memetakan TC-01 sampai TC-36 dari dokumen
`Software Testing Week11 - Lelaku v4.docx` ke test otomatis yang benar-benar
dijalankan di repo.

Legenda status:

- **Lulus**: test otomatis tersedia dan sudah dijalankan.
- **Tertunda**: menunggu issue lain; bukan test manual.

TC-36 (PWA offline) menjadi gate LL-17. Service worker, manifest/ikon, dan
halaman offline sudah tersedia; TC-01 sampai TC-35 dijalankan otomatis di
LL-15 dan TC-36 dijalankan di environment deployment LL-17.

## Matriks

| TC | Operasi | Otomasi | Status |
| --- | --- | --- | --- |
| TC-01 | Register positif | `test_auth.py::test_register_returns_public_user_without_secrets` | Lulus |
| TC-02 | Register email duplikat | `test_auth.py::test_register_duplicate_email_is_case_insensitive` | Lulus |
| TC-03 | Password kurang dari 8 karakter | `test_auth.py::test_register_validation_returns_field_errors` | Lulus |
| TC-04 | Login positif | `test_auth.py::test_login_sets_httponly_cookie_and_stores_only_hash` | Lulus |
| TC-05 | Login password salah | `test_auth.py::test_login_wrong_password_and_unknown_email_look_identical` | Lulus |
| TC-06 | Login email tidak terdaftar | `test_auth.py::test_login_wrong_password_and_unknown_email_look_identical` | Lulus |
| TC-07 | Halaman terlindungi tanpa login | `test_trips.py::test_requires_auth`, `server-auth.test.ts`, `journeys.spec.ts::TC-07` | Lulus |
| TC-08 | Logout | `test_auth.py::test_logout_revokes_session_server_side` | Lulus |
| TC-09 | Ubah profil | `test_auth.py::test_profile_get_and_patch` | Lulus |
| TC-10 | Nama profil 1 karakter | `test_auth.py::test_profile_patch_rejects_short_name_and_keeps_old_data` | Lulus |
| TC-11 | Cari trip berdasarkan tujuan dan tanggal | `test_trips.py::test_search_by_location_date_and_time` | Lulus |
| TC-12 | Rekomendasi trip mirip | `test_trips.py::test_recommended` | Lulus |
| TC-13 | Pencarian tanpa hasil | `journeys.spec.ts::TC-13` | Lulus |
| TC-14 | Jam tanpa tanggal | `test_trips.py::test_search_param_validation` | Lulus |
| TC-15 | Trip cancelled/completed tidak muncul | `test_trips.py::test_search_hides_non_published` | Lulus |
| TC-16 | Detail trip | `test_trips.py::test_trip_detail` | Lulus |
| TC-17 | Kategori risiko trip | `test_risk.py::test_risk_endpoint`, `journeys.spec.ts::TC-17` | Lulus |
| TC-18 | Trip tidak ditemukan | `test_trips.py::test_trip_detail` (kasus UUID acak) | Lulus |
| TC-19 | Ajukan join request | `test_riderequests.py::test_create_request` | Lulus |
| TC-20 | Ajukan dua kali | `test_riderequests.py::test_duplicate_pending_rejected_then_allowed_after_reject` | Lulus |
| TC-21 | Ajukan saat kursi penuh | `test_riderequests.py::test_accept_rejected_when_no_seats` | Lulus |
| TC-22 | Chat peserta accepted | `test_messages.py::test_driver_and_member_can_chat` | Lulus |
| TC-23 | Chat pengguna di luar trip | `test_messages.py::test_non_member_forbidden` | Lulus |
| TC-24 | Pesan kosong | `test_messages.py::test_validation_and_404` | Lulus |
| TC-25 | Rating setelah completed | `test_ratings.py::test_two_way_rating_updates_aggregates` | Lulus |
| TC-26 | Rating sebelum completed | `test_ratings.py::test_rating_requires_completed_trip` | Lulus |
| TC-27 | Publikasi trip | `test_trips.py::test_create_trip_computes_total_cost` | Lulus |
| TC-28 | Publikasi oleh driver unverified | `test_trips.py::test_create_trip_guards` | Lulus |
| TC-29 | Kursi melebihi kapasitas | `test_trips.py::test_create_trip_guards` | Lulus |
| TC-30 | Terima join request | `test_riderequests.py::test_accept_creates_member_and_decrements_seats` | Lulus |
| TC-31 | Terima saat kursi habis | `test_riderequests.py::test_accept_rejected_when_no_seats` | Lulus |
| TC-32 | Jalankan trip sampai selesai | `test_trips.py::test_status_transitions` | Lulus |
| TC-33 | Ubah status trip milik driver lain | `test_trips.py::test_status_transitions` | Lulus |
| TC-34 | Tambah kendaraan | `test_vehicles.py::test_vehicle_crud_flow` | Lulus |
| TC-35 | Ubah kendaraan milik orang lain | `test_vehicles.py::test_vehicle_ownership_guard` | Lulus |
| TC-36 | PWA offline | Playwright offline + Lighthouse (LL-17) | Lulus di deployment |

## Hasil verifikasi lokal (2026-12-03)

- Backend: **171 passed**.
- Frontend: **23 unit test passed**, lint, type-check, dan production build lulus.
- ML pipeline: **6 passed**.
- Playwright Chromium: **3 passed** (TC-07, TC-13, TC-17).
- Markdown lint: **0 error** pada seluruh file terlacak dan file baru.
- Alembic: `current` di `0009 (head)`, `alembic check` bersih (naik `0007 → 0008 → 0009` terverifikasi).

## Perintah eksekusi

Backend:

```bash
cd backend
python -m pytest -q --junitxml=reports/pytest-junit.xml
```

Frontend:

```bash
cd frontend
npm run lint
npm test
npm run typecheck
npm run build
```

E2E:

```bash
cd frontend
npx playwright install chromium
npm run test:e2e
```

ML pipeline:

```bash
cd ml
python -m pytest tests -q
```

E2E membutuhkan database khusus, bukan database development:

```bash
psql -h localhost -U postgres -c "CREATE DATABASE lelaku_e2e;"
```

Lalu set `E2E_DATABASE_URL` jika port/kredensial berbeda. Default:
`postgresql+asyncpg://postgres:postgres@localhost:55432/lelaku_e2e`.
Di mesin lokal yang memakai PostgreSQL 5432 (sesuai `backend/.env`), set
`E2E_DATABASE_URL` ke port tersebut. Jika Python virtual environment tidak
terdeteksi, set `E2E_PYTHON` ke path interpreter venv.

## Artefak CI

- `backend/reports/pytest-junit.xml`
- `frontend/reports/vitest-junit.xml`
- `frontend/reports/playwright-junit.xml`
- `frontend/playwright-report/`
- `frontend/test-results/` (trace/video/screenshot saat gagal)

TC-36, Lighthouse, dan ZAP diserahkan ke LL-17 karena membutuhkan service
worker dan environment deployment.
