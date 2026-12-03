# Risk API

Konvensi umum (autentikasi, format error) ada di [README.md](README.md). Penjelasan model ada di [docs/ml-risk-detection.md](../docs/ml-risk-detection.md).

## GET /trips/{trip_id}/risk

Perkiraan tingkat risiko sebuah trip dari model machine learning (LL-09). Endpoint ini bisa dipanggil oleh semua user yang login, karena tujuannya membantu calon penumpang sebelum bergabung. Hasilnya dihitung ulang setiap kali dipanggil, sehingga mengikuti data trip dan riwayat driver terbaru.

**Response 200:**

```json
{
  "trip_id": "5f0c2a8e-6f7b-4c1e-9d55-0b6a4b1d2c3e",
  "risk_level": "medium",
  "risk_score": 0.498,
  "probabilities": { "low": 0.03, "medium": 0.95, "high": 0.02 },
  "road_ksi_prob": 0.269,
  "top_factors": [
    {
      "feature": "road_ksi_prob",
      "message": "Kombinasi waktu, hari, dan kendaraan ini punya peluang kecelakaan berat lebih tinggi (data kecelakaan STATS19).",
      "impact": 3.98
    },
    {
      "feature": "driver_completed_trips",
      "message": "Driver baru menyelesaikan sedikit perjalanan.",
      "impact": 1.49
    }
  ],
  "model_version": "risk-v1-2026-12-02"
}
```

| Field | Arti |
| --- | --- |
| `risk_level` | `low`, `medium`, atau `high`, yaitu kelas dengan probabilitas tertinggi |
| `risk_score` | 0–1, dihitung dari 0 × P(low) + 0,5 × P(medium) + 1 × P(high) |
| `probabilities` | Probabilitas tiap kelas (jumlahnya ≈ 1) |
| `road_ksi_prob` | Peluang kecelakaan berakibat berat/fatal menurut road model (data STATS19) |
| `top_factors` | Maksimal 3 faktor penyebab, urut dari yang paling berpengaruh. Selalu kosong untuk `low`. Tampilkan `message` ke pengguna. |
| `model_version` | Versi artefak model yang dipakai |

Nilai `feature` yang mungkin muncul: `road_ksi_prob`, `is_dark`, `is_motorcycle`, `distance_km`, `driver_completed_trips`, `driver_avg_rating`, `driver_total_ratings`, `driver_cancel_rate`, `driver_report_count`.

**Error:**

| Status | Kapan |
| --- | --- |
| 401 | Belum login |
| 404 | Trip tidak ditemukan |
| 422 | `trip_id` bukan UUID |
| 503 | Artefak model belum ada di server (jalankan training di `ml/`) |
