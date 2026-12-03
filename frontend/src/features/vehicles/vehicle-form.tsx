"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { ErrorNotice } from "@/components/ui/error-notice";
import {
  createVehicle,
  deleteVehicle,
  formatPlate,
  isMotor,
  MOTOR_VALUE,
  updateVehicle,
  type Vehicle,
  type VehicleInput,
  type VehicleKind,
} from "@/features/vehicles/vehicle-api";
import VehicleShell from "@/features/vehicles/vehicle-shell";
import { toApiError, type ApiError } from "@/lib/api/client";

type FieldName = "brand" | "model" | "plate" | "capacity";

const CAR_BRANDS = ["Toyota", "Daihatsu", "Honda", "Suzuki", "Mitsubishi", "Nissan", "Wuling", "Hyundai"];
const MOTOR_BRANDS = ["Honda", "Yamaha", "Suzuki", "Kawasaki", "Vespa"];
const CAR_SEATS = [1, 2, 3, 4, 5, 6, 7, 8];

export default function VehicleForm({ vehicle }: { vehicle?: Vehicle }) {
  const router = useRouter();

  const [kind, setKind] = useState<VehicleKind>(
    vehicle && isMotor(vehicle.type) ? MOTOR_VALUE : "car",
  );
  const [brand, setBrand] = useState(vehicle?.brand ?? "");
  const [model, setModel] = useState(vehicle?.model ?? "");
  const [plate, setPlate] = useState(
    vehicle ? formatPlate(vehicle.plate_number) || vehicle.plate_number : "",
  );
  const [capacity, setCapacity] = useState(vehicle ? String(vehicle.capacity) : "");
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [error, setError] = useState<ApiError | string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const motor = kind === MOTOR_VALUE;
  const brands = motor ? MOTOR_BRANDS : CAR_BRANDS;
  const seatOptions = motor ? [1] : CAR_SEATS;

  function clear(field: FieldName) {
    setErrors((current) => ({ ...current, [field]: undefined }));
    setError(null);
  }

  function changeKind(next: VehicleKind) {
    setKind(next);
    if (next === MOTOR_VALUE) setCapacity("1");
  }

  function validate(): Partial<Record<FieldName, string>> {
    const found: Partial<Record<FieldName, string>> = {};
    if (!brand.trim()) found.brand = "Merek wajib diisi.";
    if (!model.trim()) found.model = "Model wajib diisi.";
    if (!formatPlate(plate)) found.plate = "Nomor polisi tidak valid. Contoh: B 1234 ABC.";
    if (!capacity) found.capacity = "Pilih jumlah kursi.";
    return found;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const input: VehicleInput = {
      type: kind,
      brand: brand.trim(),
      model: model.trim(),
      plate_number: formatPlate(plate),
      capacity: Number(capacity),
    };

    setBusy(true);
    try {
      if (vehicle) await updateVehicle(vehicle.vehicle_id, input);
      else await createVehicle(input);
      router.push("/vehicles");
    } catch (err) {
      setError(toApiError(err));
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!vehicle) return;
    setBusy(true);
    setError(null);
    try {
      await deleteVehicle(vehicle.vehicle_id);
      router.push("/vehicles");
    } catch (err) {
      setError(toApiError(err));
      setConfirming(false);
      setBusy(false);
    }
  }

  return (
    <VehicleShell title={vehicle ? "Edit Kendaraan" : "Tambah Kendaraan"} backHref="/vehicles">
      <p className="vehicle-overline">{vehicle ? "Data kendaraan" : "Daftarkan kendaraan"}</p>
      <p className="vehicle-intro">
        {vehicle ? "Perbarui informasi kendaraanmu." : "Lengkapi data kendaraan sesuai STNK."}
      </p>

      <form className="vehicle-form" onSubmit={handleSubmit} noValidate>
        <div className="vehicle-panel">
          <fieldset className="vehicle-kind">
            <legend>Jenis kendaraan *</legend>
            <label className={motor ? "chip" : "chip active"}>
              <input
                type="radio"
                name="kind"
                value="car"
                checked={!motor}
                onChange={() => changeKind("car")}
              />
              Mobil
            </label>
            <label className={motor ? "chip active" : "chip"}>
              <input
                type="radio"
                name="kind"
                value={MOTOR_VALUE}
                checked={motor}
                onChange={() => changeKind(MOTOR_VALUE)}
              />
              Motor
            </label>
          </fieldset>

          <div className="vehicle-row">
            <div className="field">
              <label htmlFor="brand">Merek *</label>
              <input
                id="brand"
                name="brand"
                type="text"
                list="brand-options"
                placeholder="Pilih merek"
                autoComplete="off"
                value={brand}
                onChange={(event) => {
                  setBrand(event.target.value);
                  clear("brand");
                }}
                aria-invalid={Boolean(errors.brand)}
                aria-describedby={errors.brand ? "vehicle-brand-error" : undefined}
              />
              <datalist id="brand-options">
                {brands.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
              {errors.brand ? (
                <p className="field-error" id="vehicle-brand-error">
                  {errors.brand}
                </p>
              ) : null}
            </div>

            <div className="field">
              <label htmlFor="model">Model *</label>
              <input
                id="model"
                name="model"
                type="text"
                placeholder="Nama model"
                autoComplete="off"
                value={model}
                onChange={(event) => {
                  setModel(event.target.value);
                  clear("model");
                }}
                aria-invalid={Boolean(errors.model)}
                aria-describedby={errors.model ? "vehicle-model-error" : undefined}
              />
              {errors.model ? (
                <p className="field-error" id="vehicle-model-error">
                  {errors.model}
                </p>
              ) : null}
            </div>
          </div>

          <div className="field">
            <label htmlFor="plate">Nomor polisi *</label>
            <input
              id="plate"
              name="plate"
              type="text"
              placeholder="Contoh: B 1234 ABC"
              autoComplete="off"
              autoCapitalize="characters"
              value={plate}
              onChange={(event) => {
                setPlate(event.target.value.toUpperCase());
                clear("plate");
              }}
              aria-invalid={Boolean(errors.plate)}
              aria-describedby={errors.plate ? "vehicle-plate-error" : undefined}
            />
            {errors.plate ? (
              <p className="field-error" id="vehicle-plate-error">
                {errors.plate}
              </p>
            ) : null}
          </div>

          <div className="field">
            <label htmlFor="capacity">Kursi penumpang *</label>
            <select
              id="capacity"
              name="capacity"
              value={capacity}
              onChange={(event) => {
                setCapacity(event.target.value);
                clear("capacity");
              }}
              aria-invalid={Boolean(errors.capacity)}
              aria-describedby={errors.capacity ? "vehicle-capacity-error" : undefined}
            >
              <option value="">Pilih jumlah</option>
              {seatOptions.map((seat) => (
                <option key={seat} value={seat}>
                  {seat} kursi
                </option>
              ))}
            </select>
            {errors.capacity ? (
              <p className="field-error" id="vehicle-capacity-error">
                {errors.capacity}
              </p>
            ) : null}
          </div>

          <p className="vehicle-hint">Jumlah kursi tidak termasuk pengemudi.</p>
        </div>

        <p className="vehicle-hint">* Wajib diisi</p>
        {error ? <ErrorNotice error={error} /> : null}

        <div className="vehicle-actions">
          <button className="button" type="submit" disabled={busy} aria-busy={busy}>
            {busy ? "Menyimpan…" : vehicle ? "Simpan Perubahan" : "Tambahkan Kendaraan"}
          </button>
          <Link className="vehicle-link-button" href="/vehicles">
            Batal
          </Link>

          {vehicle ? (
            confirming ? (
              <div className="vehicle-confirm" role="group" aria-label="Konfirmasi hapus kendaraan">
                <p>Hapus kendaraan ini? Tindakan ini tidak bisa dibatalkan.</p>
                <div className="vehicle-confirm-actions">
                  <button
                    type="button"
                    className="vehicle-link-button vehicle-danger"
                    onClick={handleDelete}
                    disabled={busy}
                  >
                    Ya, hapus
                  </button>
                  <button
                    type="button"
                    className="vehicle-link-button"
                    onClick={() => setConfirming(false)}
                    disabled={busy}
                  >
                    Tidak
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="vehicle-link-button vehicle-danger"
                onClick={() => setConfirming(true)}
                disabled={busy}
              >
                Hapus kendaraan
              </button>
            )
          ) : null}
        </div>
      </form>
    </VehicleShell>
  );
}