import EditVehicleView from "@/features/vehicles/edit-vehicle-view";
import { requireCurrentUser } from "@/lib/server/auth";

export default async function EditVehiclePage() {
  await requireCurrentUser();
  return <EditVehicleView />;
}