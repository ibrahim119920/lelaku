import { apiFetch } from "@/lib/api/client";
import type { GeocodedLocation } from "@/lib/api/types";

/** Koordinat -> nama + kota/kabupaten (butuh login). */
export function reverseGeocode(lat: number, lng: number) {
  return apiFetch<GeocodedLocation>(`/geocode/reverse?lat=${lat}&lng=${lng}`);
}

export type HomeLocation = { lat: number; lng: number; city: string | null };

const KEY = "lelaku-home-location";

export function loadHomeLocation(): HomeLocation | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<HomeLocation>;
    if (typeof parsed.lat !== "number" || typeof parsed.lng !== "number") return null;
    return { lat: parsed.lat, lng: parsed.lng, city: typeof parsed.city === "string" ? parsed.city : null };
  } catch {
    return null;
  }
}

export function saveHomeLocation(value: HomeLocation) {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    /* abaikan */
  }
}
