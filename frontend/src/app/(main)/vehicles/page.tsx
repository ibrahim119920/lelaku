import VehicleListView from "@/features/vehicles/vehicle-list-view";
import { requireCurrentUser } from "@/lib/server/auth";

export default async function VehiclesPage() {
  await requireCurrentUser();
  return <VehicleListView />;
}