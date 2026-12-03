import type { Vehicle, VehicleType } from "@/lib/api/types";

export const VEHICLE_TYPE_LABEL: Record<VehicleType, string> = {
  car: "Mobil",
  motorcycle: "Motor",
};

// Cermin MAX_CAPACITY di backend/app/vehicle/schemas.py (kursi penumpang, tanpa driver).
export const MAX_CAPACITY: Record<VehicleType, number> = {
  car: 7,
  motorcycle: 1,
};

/**
 * Normalisasi pelat seperti backend: "ab1234cd" -> "AB 1234 CD".
 * Mengembalikan null bila format tidak dikenali (backend akan menolak dengan 422).
 */
export function normalizePlate(value: string): string | null {
  const compact = value.replace(/\s+/g, "").toUpperCase();
  const match = /^([A-Z]{1,2})(\d{1,4})([A-Z]{0,3})$/.exec(compact);
  if (!match) return null;
  const [, region, number, suffix] = match;
  return suffix ? `${region} ${number} ${suffix}` : `${region} ${number}`;
}

export function vehicleLabel(vehicle: Pick<Vehicle, "brand" | "model" | "plate_number" | "capacity">): string {
  return `${vehicle.brand} ${vehicle.model} · ${vehicle.plate_number} · ${vehicle.capacity} kursi`;
}
