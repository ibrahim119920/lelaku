# Vehicle API

Konvensi umum (autentikasi, format error) ada di [README.md](README.md).

Kendaraan dipakai saat driver memublikasikan trip (`POST /trips`). Semua endpoint hanya mengelola kendaraan milik user yang sedang login. Siapa pun yang login boleh mendaftarkan kendaraan, tetapi publikasi trip tetap hanya untuk driver terverifikasi.

Objek **Vehicle**:

```json
{
  "vehicle_id": "a1b2c3d4-0000-4000-8000-0000000000v1",
  "driver_id": "a1b2c3d4-0000-4000-8000-000000000001",
  "type": "car",
  "brand": "Toyota",
  "model": "Avanza",
  "plate_number": "AB 1234 CD",
  "capacity": 4
}
```

| Field | Aturan |
| --- | --- |
| `type` | `car` atau `motorcycle` |
| `brand`, `model` | 1–64 karakter, spasi di awal/akhir dipangkas, tidak boleh kosong |
| `plate_number` | Format pelat Indonesia, dinormalisasi server: `ab1234cd` → `AB 1234 CD`. Unik di seluruh sistem tanpa membedakan huruf besar/kecil dan spasi. |
| `capacity` | Jumlah kursi **penumpang** (tanpa driver). Mobil 1–7, motor tepat 1. Menjadi batas `available_seats` trip. |

---

## POST /vehicles

Mendaftarkan kendaraan baru. Body: semua field di atas kecuali `vehicle_id` dan `driver_id`.

**Response 201:** objek Vehicle.

**Error:**

| Status | Kapan |
| --- | --- |
| 400 | Kapasitas melebihi batas jenis kendaraan (mis. motor 2 kursi) |
| 409 | Nomor polisi sudah terdaftar |
| 422 | Field kurang, `type` tidak dikenal, format pelat salah, kapasitas di luar 1–7 |

---

## GET /vehicles

Daftar kendaraan milik user yang login, urut merek lalu model.

**Response 200:** array Vehicle (bisa kosong).

---

## GET /vehicles/{vehicle_id}

**Response 200:** objek Vehicle.

**Error:** 403 kalau kendaraan milik user lain, 404 kalau tidak ditemukan.

---

## PATCH /vehicles/{vehicle_id}

Mengubah sebagian field. Field yang tidak dikirim atau bernilai `null` tidak diubah.

```json
{ "model": "Innova", "capacity": 6 }
```

- Kombinasi `type` dan `capacity` akhir tetap harus valid (mis. mengganti ke `motorcycle` sekaligus mengirim `capacity: 1`).
- Kapasitas tidak boleh diturunkan di bawah kursi yang dipakai trip aktif (`published`/`ongoing`) kendaraan ini, yaitu sisa kursi + penumpang aktif.

**Response 200:** objek Vehicle yang sudah diperbarui.

**Error:**

| Status | Kapan |
| --- | --- |
| 400 | Body kosong, atau kapasitas melebihi batas jenis kendaraan |
| 403 | Kendaraan milik user lain |
| 404 | Kendaraan tidak ditemukan |
| 409 | Nomor polisi dipakai kendaraan lain, atau kapasitas lebih kecil dari kursi trip aktif |
| 422 | Tipe/format field salah |

---

## DELETE /vehicles/{vehicle_id}

Menghapus kendaraan yang belum pernah dipakai di trip mana pun.

**Response 204:** tanpa body.

**Error:**

| Status | Kapan |
| --- | --- |
| 403 | Kendaraan milik user lain |
| 404 | Kendaraan tidak ditemukan |
| 409 | Kendaraan sudah dipakai di trip (riwayat trip tetap membutuhkan data kendaraannya) |
