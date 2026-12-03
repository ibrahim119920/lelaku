import type { GeocodedLocation } from "./types";

import { ApiError, apiFetch } from "./client";

// Backend memakai Google lebih dulu saat GOOGLE_GEOCODING_API_KEY tersedia,
// lalu Nominatim sebagai fallback. Key tidak pernah ada di browser.
export async function geocode(query: string): Promise<GeocodedLocation> {
  try {
    return await apiFetch<GeocodedLocation>(`/geocode?q=${encodeURIComponent(query)}`);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 404) {
        throw new Error(`Lokasi "${query}" tidak ditemukan.`);
      }
      if (error.status === 401) {
        throw new Error("Sesi berakhir. Silakan masuk kembali.");
      }
      if (error.status === 422) {
        throw new Error("Tulis nama lokasi yang lebih lengkap.");
      }
    }
    throw new Error("Gagal mencari lokasi. Coba lagi sebentar lagi.");
  }
}
