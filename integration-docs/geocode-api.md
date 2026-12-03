# Geocode API

Mengubah nama tempat menjadi koordinat untuk pencarian trip dan pembuatan trip.
Endpoint ini **butuh sesi login** dan memakai key Google hanya di sisi server.

## GET /geocode?q=<nama tempat>

Alur:

1. Jika `GOOGLE_GEOCODING_API_KEY` di-set, coba **Google Geocoding** lebih dulu.
2. Jika Google tidak menemukan hasil/error, coba **Nominatim/OpenStreetMap**
   (`countrycodes=id`, bahasa Indonesia).
3. Tanpa key Google, langsung pakai Nominatim.
4. Jika keduanya gagal, kembalikan `404`.

Response `200`:

```json
{ "lat": -7.7713, "lng": 110.3776, "label": "Universitas Gadjah Mada, Sleman" }
```

`label` diambil dari `formatted_address` Google atau `display_name` Nominatim,
di-trim dan dipotong maksimal 500 karakter.

Error:

| Status | Kapan |
| --- | --- |
| 401 | Belum login |
| 404 | Lokasi tidak ditemukan di Nominatim maupun Google |
| 422 | `q` kurang dari 2 karakter |

Catatan:

- Saat key Google tersedia, Google **selalu** dicoba lebih dulu. Nominatim hanya
  dipakai kalau Google gagal/kosong, supaya pencarian tetap berjalan saat kuota
  habis atau key bermasalah.
- Isi `GOOGLE_GEOCODING_API_KEY` di environment backend, jangan di
  `NEXT_PUBLIC_*`.
- Batasi key Google berdasarkan IP server dan set quota/budget alert.
- Nominatim publik dibatasi 1 request/detik; tambahkan cache jika trafik naik.
