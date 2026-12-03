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
{
  "lat": -7.7587,
  "lng": 110.3992,
  "label": "Jl. Ring Road Utara, Kaliwaru, Condongcatur, Kec. Depok, Kabupaten Sleman, DIY 55281, Indonesia",
  "title": "Pakuwon Mall Jogja",
  "subtitle": "Condongcatur, Kec. Depok, Kabupaten Sleman, Daerah Istimewa Yogyakarta",
  "city": "Kabupaten Sleman"
}
```

- `label`: `formatted_address` Google atau `display_name` Nominatim (trim, maks 500).
- `title`: query asli (Google) atau `name` Nominatim — dipakai sebagai judul.
- `subtitle`: kecamatan/kab/kota/provinsi — dipakai sebagai subjudul.
- `city`: kabupaten/kota (`level_2` Google / `county` Nominatim), `null` bila tak ada.

## GET /geocode/reverse?lat=&lng=

Koordinat menjadi nama tempat + kota/kabupaten, format respons sama seperti di atas.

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
