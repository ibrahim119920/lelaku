import { apiFetch, jsonBody } from "@/lib/api/client";
import type { DriverLocation, LiveLocations, TripMapData } from "@/lib/api/types";

/** Titik rute + jemput (statis, diambil sekali). */
export function getTripMap(tripId: string) {
  return apiFetch<TripMapData>(`/trips/${tripId}/map`);
}

/** Posisi live driver (polling). */
export function getLiveLocations(tripId: string) {
  return apiFetch<LiveLocations>(`/trips/${tripId}/locations`);
}

/** Berbagi posisi live (driver maupun penumpang yang diterima, hanya saat ongoing). */
export function postLiveLocation(tripId: string, lat: number, lng: number, accuracy_m?: number) {
  return apiFetch<DriverLocation>(
    `/trips/${tripId}/locations`,
    jsonBody({ lat, lng, accuracy_m: accuracy_m ?? null }),
  );
}
