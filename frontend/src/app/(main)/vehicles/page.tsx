import VehiclesView from "@/features/vehicles/vehicles-view";
import { requireCurrentUser } from "@/lib/server/auth";

// Guard dijalankan di server pada setiap render halaman. Tanpa sesi valid -> redirect ke /login.
export default async function VehiclesPage() {
  await requireCurrentUser();
  return <VehiclesView />;
}
