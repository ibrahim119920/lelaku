import type { LatLng, Trip } from "@/lib/api/types";

/** Body PATCH /trips/{id}; hanya field yang berubah yang dikirim. */
export type TripChanges = Partial<{
  vehicle_id: string;
  origin: LatLng;
  destination: LatLng;
  departure_time: string;
  available_seats: number;
  cost_per_seat: number;
}>;

export type TripEditValues = {
  vehicle_id?: string;
  origin?: LatLng | null;
  destination?: LatLng | null;
  /** Nilai input datetime-local (waktu lokal browser, tanpa zona). */
  departure?: string;
  available_seats?: number;
  cost_per_seat?: number;
};

/** ISO dari server -> nilai `datetime-local` di zona browser (YYYY-MM-DDTHH:mm). */
export function toDateTimeLocal(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

function samePoint(a: LatLng, b: LatLng): boolean {
  return a.lat === b.lat && a.lng === b.lng;
}

export function buildTripChanges(trip: Trip, values: TripEditValues): TripChanges {
  const changes: TripChanges = {};
  if (values.vehicle_id && values.vehicle_id !== trip.vehicle_id) changes.vehicle_id = values.vehicle_id;
  if (values.origin && !samePoint(values.origin, trip.origin)) changes.origin = values.origin;
  if (values.destination && !samePoint(values.destination, trip.destination)) {
    changes.destination = values.destination;
  }
  if (values.departure && values.departure !== toDateTimeLocal(trip.departure_time)) {
    changes.departure_time = new Date(values.departure).toISOString();
  }
  if (values.available_seats !== undefined && values.available_seats !== trip.available_seats) {
    changes.available_seats = values.available_seats;
  }
  if (values.cost_per_seat !== undefined && values.cost_per_seat !== trip.cost_per_seat) {
    changes.cost_per_seat = values.cost_per_seat;
  }
  return changes;
}
