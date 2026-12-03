# Frontend Changelog

Semua perubahan penting pada frontend (Next.js) dicatat di file ini.

## [2026-12-04] Peta live driver di detail trip + rating tanpa diri sendiri

**Jenis:** Fitur baru + perbaikan
**Deskripsi:** Section "Peta live" di detail trip, tampil saat `ongoing` untuk peserta: Leaflet + tile OSM, marker asal/tujuan/tiap titik jemput, marker driver mengikuti posisi (polling lokasi 500 ms, status 2 dtk). Driver berbagi via GPS (`watchPosition`, throttle 3 dtk); penumpang hanya melihat. Teks UI minimal. Rating: daftar target mengecualikan diri sendiri (driver menilai penumpang, penumpang menilai driver) dan status selesai dipertahankan saat halaman dibuka ulang (cek riwayat + 409 dianggap selesai). Type-check dan unit test lulus (26 test).
**File yang terdampak:** frontend/src/features/trips/trip-map.tsx, frontend/src/lib/api/map.ts, frontend/src/lib/api/types.ts, frontend/src/lib/ratings.ts, frontend/src/features/ratings/rating-panel.tsx, frontend/src/features/trips/trip-detail-view.tsx, frontend/tests/unit/ratings-targets.test.ts, frontend/package.json (leaflet)

## [2026-12-03] Geocoding lewat backend dengan fallback Google

**Jenis:** Perbaikan
**Deskripsi:** `lib/api/geocode.ts` kini memanggil `GET /geocode?q=` di backend, bukan Nominatim langsung. Dengan begitu API key Google Geocoding tetap di server; backend memakai Google lebih dulu saat key tersedia dan Nominatim sebagai fallback. Pesan 404/401/422 diterjemahkan ke pesan yang ramah di form pencarian dan form buat trip. Type-check, lint, unit test, dan production build lulus.
**File yang terdampak:** frontend/src/lib/api/geocode.ts

## [2026-12-03] Verifikasi driver sementara: halaman upload dokumen

**Jenis:** Fitur sementara
**Deskripsi:** Halaman baru `/verification` untuk mengunggah KTP/SIM (JPG/PNG/PDF, maks 5 MB). Setelah unggah, status langsung menjadi terverifikasi dan halaman menautkan ke `/trips/new`. Tautan verifikasi ditambahkan di halaman profil dan form buat perjalanan. `apiFetch` tidak lagi memaksa `Content-Type: application/json` untuk `FormData`. Lint, type-check, 22 unit test, dan production build lulus.
**File yang terdampak:** frontend/src/app/(main)/verification/page.tsx, frontend/src/features/verification/verification-view.tsx, frontend/src/app/(main)/profile/page.tsx, frontend/src/features/trips/new-trip-view.tsx, frontend/src/lib/api/client.ts

## [2026-12-03] Trip location labels: tampilkan nama asal dan tujuan

**Jenis:** Fitur baru
**Deskripsi:** Hasil geocoding kini membawa `label` (nama tempat) selain koordinat. Form buat trip dan form ubah trip mengirim `origin_label`/`destination_label` bersama koordinat, sehingga nama tempat tersimpan dan ditampilkan di kartu trip, detail trip, serta daftar permintaan. Trip lama yang belum punya label tetap menampilkan fallback "Asal"/"Tujuan" beserta koordinat. Ditambahkan unit test untuk pengiriman label saat rute berubah; 23 unit test, lint, type-check, dan production build lulus.
**File yang terdampak:** frontend/src/lib/api/types.ts, frontend/src/lib/api/geocode.ts, frontend/src/lib/trips.ts, frontend/src/features/trips/new-trip-view.tsx, frontend/src/features/trips/trip-detail-view.tsx, frontend/src/features/trips/trip-card.tsx, frontend/src/features/join-requests/requests-view.tsx, frontend/tests/unit/vehicles-trips.test.ts

## [2026-12-03] Integration Testing LL-15: ESLint, Vitest terpisah, dan Playwright E2E

**Jenis:** Test + tooling
**Deskripsi:** Menambahkan ESLint (`next/core-web-vitals`) dan script `lint`; seluruh kode lulus dengan satu warning `<img>`. Vitest dibatasi ke `tests/unit` lewat `vitest.config.ts` agar file Playwright tidak ikut dijalankan. Menambahkan Playwright Chromium untuk TC-07 (halaman terlindungi), TC-13 (pencarian tanpa hasil), dan TC-17 (panel risiko di detail trip), lengkap dengan konfigurasi webServer backend/frontend dan database E2E terpisah. 22 unit test, lint, type-check, dan production build lulus; 3 test E2E lulus.
**File yang terdampak:** frontend/.eslintrc.json, frontend/vitest.config.ts, frontend/playwright.config.ts, frontend/tests/e2e/journeys.spec.ts, frontend/tests/e2e/README.md, frontend/package.json, frontend/package-lock.json

## [2026-12-02] Risk Detection LL-09: panel perkiraan risiko di detail trip

**Jenis:** Fitur baru
**Deskripsi:** Detail trip menampilkan kartu "Perkiraan risiko" dari `GET /trips/{trip_id}/risk`: lencana Risiko rendah/sedang/tinggi, saran singkat, daftar faktor penyebab dari model, skor 0â€“100, versi model, dan catatan bahwa hasilnya perkiraan, bukan jaminan keselamatan. Tipe `TripRisk`/`RiskLevel` dan gaya lencana `risk-*` ditambahkan. Type-check, 22 unit test, dan production build lulus.
**File yang terdampak:** frontend/src/features/trips/risk-panel.tsx, frontend/src/features/trips/trip-detail-view.tsx, frontend/src/lib/api/types.ts, frontend/src/app/globals.css

## [2026-12-02] Vehicle & Trip Management LL-07: halaman kendaraan dan ubah trip

**Jenis:** Fitur baru + test
**Deskripsi:** Halaman baru `/vehicles` (menu â€œKendaraanâ€) untuk menambah, mengubah, dan menghapus kendaraan, dengan konfirmasi sebelum hapus dan state kosong. Form â€œBuat perjalananâ€ kini memilih kendaraan dari daftar milik user (bukan mengetik UUID), membatasi jumlah kursi sesuai kapasitas, dan mengarahkan ke `/vehicles` bila belum punya kendaraan. Detail trip menampilkan â€œUbah perjalananâ€ untuk driver pemilik selama trip `published`; hanya field yang berubah yang dikirim ke `PATCH /trips/{trip_id}`, dan bila sudah ada penumpang hanya sisa kursi yang bisa diubah. Helper `lib/vehicles.ts` (normalisasi pelat sama dengan backend) dan `lib/trips.ts` (`buildTripChanges`, `toDateTimeLocal`) diuji dengan 7 unit test baru; seluruh 22 test, type-check, dan production build lulus.
**File yang terdampak:** frontend/src/app/(main)/vehicles/page.tsx, frontend/src/app/(main)/layout.tsx, frontend/src/features/vehicles/vehicles-view.tsx, frontend/src/features/trips/new-trip-view.tsx, frontend/src/features/trips/trip-detail-view.tsx, frontend/src/lib/api/types.ts, frontend/src/lib/vehicles.ts, frontend/src/lib/trips.ts, frontend/tests/unit/vehicles-trips.test.ts

## [2026-11-28] Join Request LL-11: daftar dan pembatalan request passenger

**Jenis:** Fitur baru
**Deskripsi:** Halaman `/requests` kini menampilkan bagian â€œPermintaan sayaâ€ dari `GET /trips/me/requests`, lengkap dengan status `pending`/`accepted`/`rejected`/`cancelled` dan tombol Batalkan untuk request yang masih `pending`. Setelah request dikirim dari detail trip, pengguna diarahkan ke halaman ini untuk melihat status atau membatalkan. Tipe `RideRequestStatus` dan label status diperluas dengan `cancelled`. Frontend test, type-check, dan production build lulus.
**File yang terdampak:** frontend/src/lib/api/types.ts, frontend/src/lib/format.ts, frontend/src/features/join-requests/requests-view.tsx, frontend/src/features/trips/trip-detail-view.tsx

## [2026-11-23] Chat LL-13: tombol chat hanya untuk peserta

**Jenis:** Perbaikan + test
**Deskripsi:** Halaman detail trip sekarang menerima `currentUserId` dari server component, sehingga tombol "Buka chat" hanya tampil untuk driver atau passenger dengan status anggota `active`. Pengguna lain melihat keterangan bahwa chat hanya tersedia untuk peserta yang sudah diterima. Logika penggabungan pesan polling dipindahkan ke `lib/chat.ts` dan dipakai `ChatView`; ditambahkan unit test untuk dedup pesan, urutan, dan aturan akses peserta. Direct URL chat tetap dijaga backend (`403`).
**File yang terdampak:** frontend/src/lib/chat.ts, frontend/src/features/chat/chat-view.tsx, frontend/src/features/trips/trip-detail-view.tsx, frontend/src/app/(main)/trips/[tripId]/page.tsx, frontend/tests/unit/chat.test.ts

## [2026-11-18] Integrasi halaman (main) dengan API trip, request, chat, dan rating

**Jenis:** Fitur baru
**Deskripsi:** Menghubungkan halaman `(main)` ke backend FastAPI lewat API client baru (`apiFetch`, `credentials: "include"` untuk cookie httpOnly, base URL dari `NEXT_PUBLIC_API_BASE_URL`). `/trips`: daftar trip + pencarian asal/tujuan/tanggal/jam (lokasi di-geocode via Nominatim lalu dikirim sebagai lat/lng). `/trips/new`: publish trip (`POST /trips`, `departure_time` dikonversi ke ISO dengan offset). `/trips/[tripId]`: detail, anggota, trip serupa (`/trips/recommended`), form ajukan join, panel driver (terima/tolak request, ubah status trip), dan rating setelah trip `completed`. `/requests`: permintaan masuk untuk trip yang dipublikasikan + trip yang diikuti. `/chat/[tripId]`: chat dengan polling 4 detik memakai `?after=`. Karena backend belum punya endpoint "siapa saya", peran driver disimpulkan dari `GET /trips/{id}/requests` (sukses = driver, 403 = bukan). Field "deskripsi" di form buat trip dihapus karena tidak ada di kontrak API; field "ID kendaraan" ditambahkan karena `POST /trips` mewajibkan `vehicle_id`. Keterbatasan yang diketahui: halaman login/register/profil belum terhubung (auth ada di branch lain), belum ada endpoint daftar kendaraan, dan request `pending` milik passenger belum bisa ditampilkan.
**File yang terdampak:** frontend/src/lib/api/client.ts, frontend/src/lib/api/types.ts, frontend/src/lib/api/use-api.ts, frontend/src/lib/api/geocode.ts, frontend/src/lib/format.ts, frontend/src/components/ui/error-notice.tsx, frontend/src/features/trips/trip-card.tsx, frontend/src/features/join-requests/request-list.tsx, frontend/src/features/ratings/rating-panel.tsx, frontend/src/app/(main)/trips/page.tsx, frontend/src/app/(main)/trips/new/page.tsx, frontend/src/app/(main)/trips/[tripId]/page.tsx, frontend/src/app/(main)/requests/page.tsx, frontend/src/app/(main)/chat/[tripId]/page.tsx, frontend/src/app/globals.css, frontend/.env.example

## [2026-11-19] Autentikasi frontend dari develop + guard server per halaman

**Jenis:** Fitur baru
**Deskripsi:** Membawa implementasi auth dari `develop` ke working directory: halaman login/register/profil, form (`features/auth/*`), klien auth (`lib/auth/*`), helper server `lib/server/auth.ts` (`requireCurrentUser` membaca cookie `lelaku_session` dan memanggil `/auth/me`), `(main)/error.tsx`, unit test vitest, `package.json`/`package-lock.json`, dan `globals.css` dari develop. Halaman `(main)` hasil integrasi API sebelumnya dipecah: `page.tsx` kini server component yang memanggil `requireCurrentUser()` di setiap render lalu merender view client (`features/trips/*-view.tsx`, `features/join-requests/requests-view.tsx`, `features/chat/chat-view.tsx`). Ditambah tombol "Keluar" di header (`features/auth/logout-button.tsx`) yang memanggil `POST /auth/logout`. CSS integrasi API ditambahkan kembali setelah `globals.css` diganti versi develop. Catatan: `package.json` develop mengunci `next@15.2.0`, yang ditandai npm punya celah keamanan (CVE-2025-66478); sebaiknya dinaikkan ke versi patch.
**File yang terdampak:** frontend/src/lib/auth/client.ts, frontend/src/lib/auth/types.ts, frontend/src/lib/server/auth.ts, frontend/src/features/auth/login-form.tsx, frontend/src/features/auth/register-form.tsx, frontend/src/features/auth/profile-form.tsx, frontend/src/features/auth/logout-button.tsx, frontend/src/features/trips/trips-view.tsx, frontend/src/features/trips/new-trip-view.tsx, frontend/src/features/trips/trip-detail-view.tsx, frontend/src/features/join-requests/requests-view.tsx, frontend/src/features/chat/chat-view.tsx, frontend/src/app/(main)/layout.tsx, frontend/src/app/(main)/page.tsx, frontend/src/app/(main)/trips/page.tsx, frontend/src/app/(main)/trips/new/page.tsx, frontend/src/app/(main)/trips/[tripId]/page.tsx, frontend/src/app/(main)/requests/page.tsx, frontend/src/app/(main)/chat/[tripId]/page.tsx, frontend/src/app/(main)/profile/page.tsx, frontend/src/app/(main)/error.tsx, frontend/src/app/(auth)/login/page.tsx, frontend/src/app/(auth)/register/page.tsx, frontend/src/app/globals.css, frontend/package.json, frontend/package-lock.json, frontend/.env.example, frontend/tests/unit/auth-types.test.ts, frontend/tests/unit/server-auth.test.ts
