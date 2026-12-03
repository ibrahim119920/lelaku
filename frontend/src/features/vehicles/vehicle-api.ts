import { apiFetch } from "@/lib/api/client";

export type VehicleKind = "car" | "motorcycle";
export const MOTOR_VALUE: VehicleKind = "motorcycle";

const UPDATE_METHOD: "PATCH" | "PUT" = "PATCH";

export type Vehicle = {
  vehicle_id: string;
  driver_id: string;
  type: string;
  brand: string;
  model: string;
  plate_number: string;
  capacity: number;
};

export type VehicleInput = {
  type: VehicleKind;
  brand: string;
  model: string;
  plate_number: string;
  capacity: number;
};

export function isMotor(type: string): boolean {
  return /motor/i.test(type);
}

// "b1234abc" -> "B 1234 ABC". String kosong = tidak valid.
export function formatPlate(raw: string): string {
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const match = compact.match(/^([A-Z]{1,2})(\d{1,4})([A-Z]{0,3})$/);
  if (!match) return "";
  const [, area, digits, suffix] = match;
  return suffix ? `${area} ${digits} ${suffix}` : `${area} ${digits}`;
}

export function createVehicle(input: VehicleInput) {
  return apiFetch<Vehicle>("/vehicles", { method: "POST", body: JSON.stringify(input) });
}

export function updateVehicle(vehicleId: string, input: VehicleInput) {
  return apiFetch<Vehicle>(`/vehicles/${vehicleId}`, {
    method: UPDATE_METHOD,
    body: JSON.stringify(input),
  });
}

export function deleteVehicle(vehicleId: string) {
  return apiFetch<void>(`/vehicles/${vehicleId}`, { method: "DELETE" });
}