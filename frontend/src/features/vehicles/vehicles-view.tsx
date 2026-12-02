"use client";

import { type FormEvent, useState } from "react";

import { ErrorNotice } from "@/components/ui/error-notice";
import { ApiError, apiFetch, jsonBody, toApiError } from "@/lib/api/client";
import type { Vehicle, VehicleType } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { MAX_CAPACITY, VEHICLE_TYPE_LABEL, normalizePlate } from "@/lib/vehicles";

type VehicleInput = Omit<Vehicle, "vehicle_id" | "driver_id">;

function readForm(form: HTMLFormElement): VehicleInput | string {
  const data = new FormData(form);
  const plate = normalizePlate(String(data.get("plate_number") ?? ""));
  if (!plate) return "Nomor polisi tidak valid, contoh: AB 1234 CD.";
  return {
    type: String(data.get("type")) as VehicleType,
    brand: String(data.get("brand") ?? "").trim(),
    model: String(data.get("model") ?? "").trim(),
    plate_number: plate,
    capacity: Number(data.get("capacity")),
  };
}

export default function VehiclesView() {
  const vehicles = useApi<Vehicle[]>("/vehicles");
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <main className="page-shell stack">
      <section className="card stack">
        <div>
          <h1>Kendaraan saya</h1>
          <p className="muted">
            Daftarkan kendaraan yang kamu pakai untuk memublikasikan perjalanan. Kapasitas adalah
            jumlah kursi penumpang, tanpa driver.
          </p>
        </div>
        <VehicleForm
          submitLabel="Tambah kendaraan"
          onSubmit={async (input) => {
            await apiFetch<Vehicle>("/vehicles", jsonBody(input));
            vehicles.reload();
          }}
          resetOnSuccess
        />
      </section>

      <section className="stack">
        {vehicles.loading && !vehicles.data ? <p className="muted">Memuat kendaraan…</p> : null}
        {vehicles.error ? <ErrorNotice error={vehicles.error} /> : null}
        {vehicles.data && vehicles.data.length === 0 ? (
          <div className="card">
            <h2>Belum ada kendaraan</h2>
            <p className="muted">Tambahkan kendaraan pertamamu lewat formulir di atas.</p>
          </div>
        ) : null}
        {vehicles.data?.map((vehicle) =>
          editingId === vehicle.vehicle_id ? (
            <section key={vehicle.vehicle_id} className="card stack">
              <h2>Ubah kendaraan</h2>
              <VehicleForm
                initial={vehicle}
                submitLabel="Simpan perubahan"
                onCancel={() => setEditingId(null)}
                onSubmit={async (input) => {
                  await apiFetch<Vehicle>(`/vehicles/${vehicle.vehicle_id}`, {
                    method: "PATCH",
                    body: JSON.stringify(input),
                  });
                  setEditingId(null);
                  vehicles.reload();
                }}
              />
            </section>
          ) : (
            <VehicleCard
              key={vehicle.vehicle_id}
              vehicle={vehicle}
              onEdit={() => setEditingId(vehicle.vehicle_id)}
              onDeleted={vehicles.reload}
            />
          ),
        )}
      </section>
    </main>
  );
}

function VehicleCard({
  vehicle,
  onEdit,
  onDeleted,
}: {
  vehicle: Vehicle;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/vehicles/${vehicle.vehicle_id}`, { method: "DELETE" });
      onDeleted();
    } catch (err) {
      setError(toApiError(err));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card stack tight">
      <h2>
        {vehicle.brand} {vehicle.model}
      </h2>
      <p className="muted">
        {VEHICLE_TYPE_LABEL[vehicle.type]} · {vehicle.plate_number} · {vehicle.capacity} kursi penumpang
      </p>
      <div className="actions inline">
        <button className="button secondary" type="button" onClick={onEdit} disabled={busy}>
          Ubah
        </button>
        {confirming ? (
          <>
            <button className="button" type="button" onClick={remove} disabled={busy}>
              {busy ? "Menghapus…" : "Ya, hapus"}
            </button>
            <button className="button secondary" type="button" onClick={() => setConfirming(false)} disabled={busy}>
              Batal
            </button>
          </>
        ) : (
          <button className="button secondary" type="button" onClick={() => setConfirming(true)}>
            Hapus
          </button>
        )}
      </div>
      {error ? <ErrorNotice error={error} /> : null}
    </article>
  );
}

function VehicleForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  resetOnSuccess = false,
}: {
  initial?: Vehicle;
  submitLabel: string;
  onSubmit: (input: VehicleInput) => Promise<void>;
  onCancel?: () => void;
  resetOnSuccess?: boolean;
}) {
  const [type, setType] = useState<VehicleType>(initial?.type ?? "car");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | string | null>(null);
  const [saved, setSaved] = useState(false);
  const prefix = initial ? `edit-${initial.vehicle_id}` : "new";
  const maxCapacity = MAX_CAPACITY[type];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = readForm(form);
    setSaved(false);
    if (typeof input === "string") {
      setError(input);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(input);
      if (resetOnSuccess) {
        form.reset();
        setType("car");
        setSaved(true);
      }
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form-grid" onSubmit={submit}>
      <div className="field">
        <label htmlFor={`${prefix}-type`}>Jenis</label>
        <select
          id={`${prefix}-type`}
          name="type"
          value={type}
          onChange={(event) => setType(event.target.value as VehicleType)}
        >
          <option value="car">{VEHICLE_TYPE_LABEL.car}</option>
          <option value="motorcycle">{VEHICLE_TYPE_LABEL.motorcycle}</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${prefix}-brand`}>Merek</label>
        <input id={`${prefix}-brand`} name="brand" defaultValue={initial?.brand} maxLength={64} required />
      </div>
      <div className="field">
        <label htmlFor={`${prefix}-model`}>Model</label>
        <input id={`${prefix}-model`} name="model" defaultValue={initial?.model} maxLength={64} required />
      </div>
      <div className="field">
        <label htmlFor={`${prefix}-plate`}>Nomor polisi</label>
        <input
          id={`${prefix}-plate`}
          name="plate_number"
          defaultValue={initial?.plate_number}
          placeholder="AB 1234 CD"
          maxLength={32}
          required
        />
      </div>
      <div className="field">
        <label htmlFor={`${prefix}-capacity`}>Kursi penumpang (maks. {maxCapacity})</label>
        <input
          // key memaksa nilai default ikut berubah saat jenis kendaraan diganti.
          key={type}
          id={`${prefix}-capacity`}
          name="capacity"
          type="number"
          min={1}
          max={maxCapacity}
          defaultValue={Math.min(initial?.capacity ?? (type === "car" ? 4 : 1), maxCapacity)}
          required
        />
      </div>
      {error ? <ErrorNotice error={error} /> : null}
      {saved ? <p className="form-status success">Kendaraan ditambahkan.</p> : null}
      <div className="actions inline">
        <button className="button" type="submit" disabled={busy}>
          {busy ? "Menyimpan…" : submitLabel}
        </button>
        {onCancel ? (
          <button className="button secondary" type="button" onClick={onCancel} disabled={busy}>
            Batal
          </button>
        ) : null}
      </div>
    </form>
  );
}
