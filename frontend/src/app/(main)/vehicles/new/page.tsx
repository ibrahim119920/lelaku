import VehicleForm from "@/features/vehicles/vehicle-form";
import { requireCurrentUser } from "@/lib/server/auth";

export default async function NewVehiclePage() {
  await requireCurrentUser();
  return <VehicleForm />;
}