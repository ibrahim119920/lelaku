# Integrasi Backend ↔ Frontend

Dokumentasi kontrak API backend (FastAPI) untuk tim frontend. Satu file per domain:

- [auth-api.md](auth-api.md): register, login, logout, sesi, dan profil
- [vehicle-api.md](vehicle-api.md): tambah, lihat, ubah, dan hapus kendaraan milik driver
- [trip-api.md](trip-api.md): publish, search, rekomendasi, detail, ubah trip, status trip, anggota trip
- [risk-api.md](risk-api.md): perkiraan risiko trip dari model machine learning (LL-09)
- [verification-api.md](verification-api.md): verifikasi driver sementara (unggah dokumen langsung verified)
- [geocode-api.md](geocode-api.md): pencarian koordinat (Google Geocoding + fallback Nominatim)
- [riderequest-api.md](riderequest-api.md): permintaan bergabung ke trip, termasuk koordinat titik jemput
- [map-api.md](map-api.md): data peta trip dan saran titik jemput dari lokasi saat ini
- [message-api.md](message-api.md): chat dalam trip
- [rating-api.md](rating-api.md): rating setelah trip selesai

## Konvensi Umum

- **Base URL (dev):** `http://localhost:8000`. Swagger UI tersedia di `/docs`.
- **Autentikasi:** semua endpoint (kecuali register/login) butuh sesi login. Backend mengirim cookie httpOnly `lelaku_session` saat `POST /auth/login`; request dari browser wajib memakai `credentials: "include"` (fetch) atau `withCredentials: true` (axios). Detail di [auth-api.md](auth-api.md). _(Sebelumnya dokumen ini menyebut JWT cookie `access_token` dan header Bearer; itu sudah diganti sesi server-side.)_
- **Format waktu:** ISO 8601 dengan offset zona waktu, mis. `2026-10-01T07:30:00+07:00`. Response dikembalikan dalam UTC (`...Z` / `+00:00`); konversi ke waktu lokal di frontend.
- **Format lokasi:** objek `{ "lat": number, "lng": number }` (hasil `GET /geocode`: Google Geocoding primer, Nominatim fallback) plus `label` nama tempat.
- **ID:** semua ID berupa UUID string.
- **Format error:** `{ "detail": "Pesan error dalam bahasa Indonesia." }`. Error validasi (422) memakai format bawaan FastAPI: `{ "detail": [ { "loc": [...], "msg": "...", "type": "..." } ] }`.
- **Format error modul auth** dan semua `401`: `{ "error": { "code": "...", "message": "...", "fields"?: {...} } }`. Frontend sebaiknya menangani kedua bentuk (`detail` dan `error.message`); lihat [auth-api.md](auth-api.md#format-error).

| Status | Arti umum |
| --- | --- |
| 400 | Request valid secara format tapi melanggar aturan bisnis (mis. waktu di masa lalu) |
| 401 | Belum login / token tidak valid atau kedaluwarsa |
| 403 | Login, tapi tidak berhak melakukan aksi ini |
| 404 | Resource tidak ditemukan |
| 409 | Konflik dengan state saat ini (mis. transisi status tidak valid, kursi habis, duplikat) |
| 422 | Body/query tidak sesuai skema (tipe salah, field wajib kosong, di luar rentang) |
