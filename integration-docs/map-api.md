# Peta & Titik Jemput API

Konvensi umum (autentikasi, format error) ada di [README.md](README.md). Semua endpoint butuh sesi login.

Dua endpoint ini menyediakan data untuk tampilan peta (Leaflet + tile OpenStreetMap) dan untuk fitur "jemput di lokasi saya". Backend **tidak menggambar peta dan tidak memakai layanan routing**: rute dimodelkan sebagai garis lurus origin → destination.

Pembagian kerja:

| Tugas | Siapa |
| --- | --- |
| Mengambil lokasi pengguna (`navigator.geolocation`) | Frontend |
| Mengubah koordinat menjadi alamat (reverse geocoding Nominatim) | Frontend |
| Menggambar peta, marker, dan garis rute | Frontend |
| Menyimpan koordinat jemput di request join | Backend, lewat `pickup_location` di [riderequest-api.md](riderequest-api.md) |
| Data rute dan titik jemput untuk peta | Backend, `GET /trips/{trip_id}/map` |
| Menghitung titik jemput yang disarankan | Backend, `GET /trips/{trip_id}/pickup-suggestion` |
| Posisi live driver + peserta | Backend, `POST` + `GET /trips/{trip_id}/locations` |

---

## POST /trips/{trip_id}/locations & GET /trips/{trip_id}/locations

Berbagi dan membaca posisi live selama trip `ongoing`. Driver maupun penumpang
yang diterima boleh POST posisinya (satu baris per pasangan trip–user, update
diduplikat bila < 3 detik); GET mengembalikan posisi driver beserta daftar
posisi peserta lain. Hanya untuk partisipan trip; data dihapus saat trip
selesai/dibatalkan.

**Response 200 GET:**

```json
{
  "trip_id": "5f0c2a8e-6f7b-4c1e-9d55-0b6a4b1d2c3e",
  "status": "ongoing",
  "driver": { "lat": -7.772, "lng": 110.378, "accuracy_m": 12, "recorded_at": "2026-12-04T10:00:00Z" },
  "participants": [
    { "user_id": "a1b2c3d4-0000-4000-8000-000000000002", "lat": -7.775, "lng": 110.38, "accuracy_m": 20, "recorded_at": "2026-12-04T10:00:02Z" }
  ]
}
```

**Error (POST maupun GET):**

| Status | Kapan |
| --- | --- |
| 401 | Belum login |
| 403 | Bukan driver/peserta yang diterima di trip ini |
| 404 | Trip tidak ditemukan |
| 409 | Trip tidak berstatus `ongoing` |
| 422 | `lat`/`lng` di luar rentang, `trip_id` bukan UUID |

---

## GET /trips/{trip_id}/map

Data untuk menggambar satu trip di peta.

**Response 200:**

```json
{
  "trip_id": "5f0c2a8e-6f7b-4c1e-9d55-0b6a4b1d2c3e",
  "status": "published",
  "origin": { "lat": -7.7713, "lng": 110.3776 },
  "destination": { "lat": -7.7925, "lng": 110.3658 },
  "route_distance_km": 2.692,
  "route_geometry": "straight_line",
  "bounds": { "min_lat": -7.7925, "max_lat": -7.7713, "min_lng": 110.3658, "max_lng": 110.39 },
  "pickups": [
    {
      "request_id": "9d3e1c7a-2b4f-4a8e-8c1d-5e6f7a8b9c0d",
      "requester_id": "a1b2c3d4-0000-4000-8000-000000000002",
      "requester_name": "Alice",
      "status": "pending",
      "pickup": "Jl. Kaliurang km 5",
      "location": { "lat": -7.78, "lng": 110.39 },
      "is_mine": false
    }
  ]
}
```

| Field | Keterangan |
| --- | --- |
| `route_distance_km` | Jarak garis lurus origin → destination, bukan jarak jalan |
| `route_geometry` | Selalu `"straight_line"`. Garis rute di peta digambar frontend dari `origin` dan `destination`; kalau butuh rute jalan, minta ke layanan routing dari frontend (mis. OSRM) |
| `bounds` | Kotak yang memuat rute dan semua titik jemput yang terlihat. Cocok untuk `map.fitBounds([[min_lat, min_lng], [max_lat, max_lng]])` |
| `pickups[].status` | `pending` atau `accepted`. Request `rejected` dan `cancelled` tidak ditampilkan |
| `pickups[].location` | `null` bila request hanya berisi teks. Jangan gambar marker untuk entri ini, tampilkan `pickup` sebagai teks |
| `pickups[].is_mine` | `true` bila request milik pemanggil |

**Siapa melihat apa (privasi):**

| Pemanggil | `pickups` berisi |
| --- | --- |
| Driver trip | Semua request `pending` dan `accepted` |
| Pengguna lain | Hanya request miliknya sendiri; kosong bila tidak punya |

Titik jemput penumpang lain tidak pernah dibagikan ke penumpang (aturan ini
khusus titik jemput di endpoint ini; posisi live diatur di bagian
`POST/GET /trips/{trip_id}/locations` di bawah).

**Error:**

| Status | Kapan |
| --- | --- |
| 401 | Belum login |
| 404 | Trip tidak ditemukan |
| 422 | `trip_id` bukan UUID |

---

## GET /trips/{trip_id}/pickup-suggestion

Saran titik jemput dari lokasi penumpang saat ini (mis. hasil GPS atau pin yang digeser di peta).

| Query | Wajib | Keterangan |
| --- | --- | --- |
| `lat` | ya | −90..90 |
| `lng` | ya | −180..180 |

**Contoh:** `GET /trips/{trip_id}/pickup-suggestion?lat=-7.78&lng=110.39`

**Response 200:**

```json
{
  "trip_id": "5f0c2a8e-6f7b-4c1e-9d55-0b6a4b1d2c3e",
  "passenger_location": { "lat": -7.78, "lng": 110.39 },
  "route_distance_km": 2.692,
  "distance_to_route_km": 1.663,
  "max_walk_km": 0.4,
  "max_driver_detour_km": 3.0,
  "recommended": {
    "kind": "balanced",
    "location": { "lat": -7.778263, "lng": 110.386821 },
    "walk_km": 0.4,
    "driver_detour_km": 2.527,
    "along_route_km": 0.187,
    "acceptable": true
  },
  "alternatives": [
    {
      "kind": "at_location",
      "location": { "lat": -7.78, "lng": 110.39 },
      "walk_km": 0.0,
      "driver_detour_km": 3.327,
      "along_route_km": 0.187,
      "acceptable": false
    },
    {
      "kind": "on_route",
      "location": { "lat": -7.772776, "lng": 110.376779 },
      "walk_km": 1.663,
      "driver_detour_km": 0.0,
      "along_route_km": 0.187,
      "acceptable": true
    }
  ],
  "method": "straight_line_heuristic"
}
```

Contoh ini adalah output nyata untuk trip UGM → Malioboro dengan penumpang sekitar 1,7 km di luar rute. Perhatikan `at_location` bernilai `acceptable: false` (detour 3,3 km), sedangkan rekomendasi `balanced` masih dalam batas.

**Cara membaca hasil:**

| `kind` | Arti |
| --- | --- |
| `balanced` | **Rekomendasi.** Penumpang berjalan paling jauh `max_walk_km` menuju rute; sisanya ditempuh driver |
| `at_location` | Dijemput tepat di lokasi penumpang (jalan kaki 0, detour driver terbesar) |
| `on_route` | Titik di rute yang paling dekat (detour driver 0, jalan kaki terjauh) |

- `alternatives` tidak memuat opsi yang titiknya sama dengan rekomendasi (selisih di bawah 1 m). Bila penumpang sudah di dekat rute, daftar ini bisa berisi satu opsi atau kosong.
- `walk_km`: jalan kaki penumpang. `driver_detour_km`: perkiraan tambahan jarak driver, dihitung pergi-pulang (2 × jarak titik jemput ke rute).
- `acceptable: false` berarti detour driver melebihi `max_driver_detour_km`. Frontend sebaiknya menampilkan peringatan (mis. "Titik ini jauh dari rute driver"), bukan memblokir.
- Ini heuristik garis lurus, bukan jarak tempuh jalan raya. Tampilkan angkanya sebagai perkiraan.

**Alur yang disarankan di frontend:**

1. Penumpang menekan "Gunakan lokasi saya" → `navigator.geolocation.getCurrentPosition` (hanya jalan di HTTPS atau `localhost`, dan butuh izin pengguna).
2. Panggil `GET /trips/{trip_id}/pickup-suggestion?lat=..&lng=..`.
3. Tampilkan `recommended` dan `alternatives` di peta; penumpang boleh memilih atau menggeser pin.
4. Reverse geocoding titik yang dipilih (Nominatim) untuk mendapat alamat.
5. Kirim `POST /trips/{trip_id}/requests` dengan `pickup` (alamat) dan `pickup_location` (koordinat).
6. Bila izin lokasi ditolak, jatuhkan ke input teks `pickup` seperti biasa.

**Error:**

| Status | Kapan |
| --- | --- |
| 401 | Belum login |
| 403 | Pemanggil adalah driver trip ini |
| 404 | Trip tidak ditemukan |
| 409 | Trip tidak berstatus `published` |
| 422 | `lat`/`lng` kosong atau di luar rentang |

---

## Tipe TypeScript

```ts
type LatLng = { lat: number; lng: number };

type MapPickup = {
  request_id: string;
  requester_id: string;
  requester_name: string;
  status: "pending" | "accepted";
  pickup: string;
  location: LatLng | null;
  is_mine: boolean;
};

type TripMap = {
  trip_id: string;
  status: "published" | "ongoing" | "completed" | "cancelled";
  origin: LatLng;
  destination: LatLng;
  route_distance_km: number;
  route_geometry: "straight_line";
  bounds: { min_lat: number; max_lat: number; min_lng: number; max_lng: number };
  pickups: MapPickup[];
};

type PickupOption = {
  kind: "balanced" | "at_location" | "on_route";
  location: LatLng;
  walk_km: number;
  driver_detour_km: number;
  along_route_km: number;
  acceptable: boolean;
};

type PickupSuggestion = {
  trip_id: string;
  passenger_location: LatLng;
  route_distance_km: number;
  distance_to_route_km: number;
  max_walk_km: number;
  max_driver_detour_km: number;
  recommended: PickupOption;
  alternatives: PickupOption[];
  method: "straight_line_heuristic";
};
```
