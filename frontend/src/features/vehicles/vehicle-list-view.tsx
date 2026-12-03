"use client";

import Link from "next/link";

import Icon from "@/components/ui/icon";
import SkeletonList from "@/components/ui/skeleton-list";
import StateMessage from "@/components/ui/state-message";
import { isMotor, type Vehicle } from "@/features/vehicles/vehicle-api";
import VehicleShell from "@/features/vehicles/vehicle-shell";
import { useApi } from "@/lib/api/use-api";

export default function VehicleListView() {
  const { data, error, loading, reload } = useApi<Vehicle[]>("/vehicles");

  function renderContent() {
    if (loading && !data) {
      return (
        <div role="status" aria-label="Memuat kendaraan">
          <SkeletonList rows={2} />
        </div>
      );
    }

    if (error || !data) {
      return (
        <StateMessage
          tone="error"
          icon="alert"
          title="Kendaraan belum bisa dimuat"
          description="Daftar kendaraanmu gagal dimuat. Periksa koneksi internetmu, lalu coba lagi."
          action={
            <button type="button" className="button" onClick={() => reload()}>
              Coba lagi
            </button>
          }
        />
      );
    }

    if (data.length === 0) {
      return (
        <StateMessage
          icon="car"
          title="Belum ada kendaraan"
          description="Tambahkan kendaraanmu untuk mulai mempublikasikan perjalanan."
          action={
            <Link className="button" href="/vehicles/new">
              Tambah Kendaraan
            </Link>
          }
        />
      );
    }

    return (
      <>
        <div className="vehicle-count">
          <strong>{data.length} kendaraan terdaftar</strong>
          <span>Pilih Edit untuk memperbarui data.</span>
        </div>

        <ul className="vehicle-list">
          {data.map((vehicle) => (
            <li key={vehicle.vehicle_id} className="vehicle-card">
              <div className="vehicle-card-head">
                <span className="vehicle-card-icon">
                  <Icon name="car" size={32} />
                </span>
                <span className="vehicle-card-title">
                  <strong>
                    {vehicle.brand} {vehicle.model}
                  </strong>
                  <span>{vehicle.plate_number}</span>
                </span>
              </div>
              <span className="vehicle-badge">Terdaftar</span>
              <div className="vehicle-card-foot">
                <span>
                  {isMotor(vehicle.type) ? "Motor" : "Mobil"} • {vehicle.capacity} kursi
                </span>
                <Link className="vehicle-edit" href={`/vehicles/${vehicle.vehicle_id}/edit`}>
                  <Icon name="edit" size={18} />
                  Edit
                </Link>
              </div>
            </li>
          ))}
        </ul>

        <div className="vehicle-cta">
          <Link className="button" href="/vehicles/new">
            <Icon name="add" size={20} />
            Tambah Kendaraan
          </Link>
          <p>Pastikan data kendaraan selalu sesuai STNK.</p>
        </div>
      </>
    );
  }

  return (
    <VehicleShell title="Kendaraanku" backHref="/profile">
      <p className="vehicle-overline">Kendaraan driver</p>
      <p className="vehicle-intro">Kelola kendaraan untuk perjalananmu.</p>
      {renderContent()}
    </VehicleShell>
  );
}