"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { ErrorNotice } from "@/components/ui/error-notice";
import { ApiError, apiFetch, jsonBody, toApiError } from "@/lib/api/client";
import { geocode } from "@/lib/api/geocode";
import type { Trip, Vehicle } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { vehicleLabel } from "@/lib/vehicles";

export default function NewTripView() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | string | null>(null);
  const vehicles = useApi<Vehicle[]>("/vehicles");
  const [vehicleId, setVehicleId] = useState("");
  // Default ke kendaraan pertama sampai user memilih yang lain.
  const selected =
    vehicles.data?.find((vehicle) => vehicle.vehicle_id === vehicleId) ?? vehicles.data?.[0];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSubmitting(true);
    setError(null);

    try {
      // Sengaja berurutan: Nominatim membatasi 1 request/detik.
      const origin = await geocode(String(form.get("origin")).trim());
      const destination = await geocode(String(form.get("destination")).trim());

      const trip = await apiFetch<Trip>(
        "/trips",
        jsonBody({
          vehicle_id: String(form.get("vehicle_id")),
          origin: { lat: origin.lat, lng: origin.lng },
          destination: { lat: destination.lat, lng: destination.lng },
          origin_label: origin.title,
          origin_subtitle: origin.subtitle,
          destination_label: destination.title,
          destination_subtitle: destination.subtitle,
          // datetime-local tanpa zona; new Date() menafsirkannya di zona browser,
          // toISOString() menghasilkan offset "Z" yang diwajibkan backend.
          departure_time: new Date(String(form.get("departure"))).toISOString(),
          available_seats: Number(form.get("available_seats")),
          cost_per_seat: Number(form.get("cost_per_seat")),
        }),
      );
      router.push(`/trips/${trip.trip_id}`);
    } catch (err) {
      // ApiError dari backend, atau Error biasa dari geocoding (pesan sudah ramah pengguna).
      setError(err instanceof ApiError ? err : err instanceof Error ? err.message : toApiError(err));
      setSubmitting(false);
    }
  }
  return (
    <main className="np">
        <header className="np-top">
        <Link className="np-back" href="/trips" aria-label="Kembali">←</Link>
        <h1>Buat Perjalanan</h1>
        <span />
        </header>

      <form className="np-sheet" onSubmit={handleSubmit}>
        <p className="np-lead">
          Bagikan rencana perjalananmu. Hanya driver terverifikasi yang bisa mempublikasikan perjalanan.
        </p>

        <div className="np-route">
          <div className="np-point">
            <span className="np-dot" aria-hidden="true">●</span>
            <div className="np-field">
              <label htmlFor="origin">Titik Keberangkatan</label>
              <input id="origin" name="origin" type="text" placeholder="Contoh: Sleman, Yogyakarta" required />
            </div>
          </div>
          <div className="np-point">
            <span className="np-dot" aria-hidden="true">↓</span>
            <div className="np-field">
              <label htmlFor="destination">Tujuan</label>
              <input id="destination" name="destination" type="text" placeholder="Contoh: UGM kampus" required />
            </div>
          </div>
        </div>

        <div className="np-box">
          <label htmlFor="departure">Waktu keberangkatan</label>
          <input id="departure" name="departure" type="datetime-local" required />
        </div>

        <div className="np-box">
          <label htmlFor="vehicle_id">Kendaraan</label>
          {vehicles.data && vehicles.data.length > 0 ? (
            <select
              id="vehicle_id"
              name="vehicle_id"
              value={selected?.vehicle_id ?? ""}
              onChange={(event) => setVehicleId(event.target.value)}
              required
            >
              {vehicles.data.map((vehicle) => (
                <option key={vehicle.vehicle_id} value={vehicle.vehicle_id}>
                  {vehicleLabel(vehicle)}
                </option>
              ))}
            </select>
          ) : (
            <p className="np-muted">
              {vehicles.loading ? "Memuat kendaraan…" : "Kamu belum punya kendaraan. "}
              {!vehicles.loading ? (
                <Link className="text-link" href="/vehicles/new">
                  Tambah kendaraan dulu
                </Link>
              ) : null}
            </p>
          )}
          {vehicles.error ? <ErrorNotice error={vehicles.error} /> : null}
        </div>

        <div className="np-two">
          <div className="np-box">
            <label htmlFor="available_seats">
              Kursi{selected ? ` (maks. ${selected.capacity})` : ""}
            </label>
            <input
              id="available_seats"
              name="available_seats"
              type="number"
              min={1}
              max={selected?.capacity}
              defaultValue={Math.min(3, selected?.capacity ?? 3)}
              key={selected?.vehicle_id}
              required
            />
          </div>
          <div className="np-box">
            <label htmlFor="cost_per_seat">Biaya / kursi (Rp)</label>
            <input id="cost_per_seat" name="cost_per_seat" type="number" min={0} step={1000} defaultValue={0} required />
          </div>
        </div>

        {error ? <ErrorNotice error={error} /> : null}

        <button className="np-submit" type="submit" disabled={submitting || !selected}>
          {submitting ? "Memproses…" : "Publikasikan perjalanan →"}
        </button>
      </form>
    </main>
  );
}
