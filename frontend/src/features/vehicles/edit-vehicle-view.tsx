"use client";

import { useParams } from "next/navigation";

import SkeletonList from "@/components/ui/skeleton-list";
import StateMessage from "@/components/ui/state-message";
import type { Vehicle } from "@/features/vehicles/vehicle-api";
import VehicleForm from "@/features/vehicles/vehicle-form";
import VehicleShell from "@/features/vehicles/vehicle-shell";
import { useApi } from "@/lib/api/use-api";

export default function EditVehicleView() {
  const { vehicleId } = useParams<{ vehicleId: string }>();
  const { data, error, loading, reload } = useApi<Vehicle[]>("/vehicles");
  const vehicle = data?.find((item) => item.vehicle_id === vehicleId);

  if (loading && !data) {
    return (
      <VehicleShell title="Edit Kendaraan" backHref="/vehicles">
        <div role="status" aria-label="Memuat kendaraan">
          <SkeletonList rows={4} />
        </div>
      </VehicleShell>
    );
  }

  if (error || !vehicle) {
    return (
      <VehicleShell title="Edit Kendaraan" backHref="/vehicles">
        <StateMessage
          tone="error"
          icon="alert"
          title="Kendaraan belum bisa dimuat"
          description="Data kendaraan gagal dimuat atau kendaraan tidak ditemukan."
          action={
            <button type="button" className="button" onClick={() => reload()}>
              Coba lagi
            </button>
          }
        />
      </VehicleShell>
    );
  }

  return <VehicleForm key={vehicle.vehicle_id} vehicle={vehicle} />;
}