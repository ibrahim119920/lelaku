"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { type FormEvent, useCallback, useState } from "react";

import { ErrorNotice, StatusBadge } from "@/components/ui/error-notice";
import { RequestList } from "@/features/join-requests/request-list";
import { RatingPanel } from "@/features/ratings/rating-panel";
import { RiskPanel } from "@/features/trips/risk-panel";
import TripMap from "@/features/trips/trip-map";
import { LocationLink, TripCard } from "@/features/trips/trip-card";
import { ApiError, apiFetch, jsonBody, toApiError } from "@/lib/api/client";
import { geocode } from "@/lib/api/geocode";
import type { RecommendedTrip, TripDetail, TripMember, TripStatus, Vehicle } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { isChatParticipant } from "@/lib/chat";
import { TRIP_STATUS_LABEL, formatDateTime, formatRupiah } from "@/lib/format";
import { buildTripChanges, toDateTimeLocal } from "@/lib/trips";
import { vehicleLabel } from "@/lib/vehicles";

// Cermin ALLOWED_STATUS_TRANSITIONS di backend/app/trip/service.py.
const NEXT_STATUSES: Record<TripStatus, { status: "ongoing" | "completed" | "cancelled"; label: string }[]> = {
  published: [
    { status: "ongoing", label: "Mulai perjalanan" },
    { status: "cancelled", label: "Batalkan" },
  ],
  ongoing: [
    { status: "completed", label: "Selesaikan" },
    { status: "cancelled", label: "Batalkan" },
  ],
  completed: [],
  cancelled: [],
};

export default function TripDetailView({ currentUserId }: { currentUserId: string }) {
  const { tripId } = useParams<{ tripId: string }>();
  const trip = useApi<TripDetail>(`/trips/${tripId}`);
  const members = useApi<TripMember[]>(`/trips/${tripId}/members`);
  const recommended = useApi<RecommendedTrip[]>(`/trips/recommended?trip_id=${tripId}`);

  // null = belum diketahui. Backend tidak punya endpoint "siapa saya", jadi peran driver
  // disimpulkan dari GET /requests: berhasil = driver, 403 = bukan driver.
  const [isDriver, setIsDriver] = useState<boolean | null>(null);
  const markDriver = useCallback(() => setIsDriver(true), []);
  const markNotDriver = useCallback(() => setIsDriver(false), []);

  const [actionError, setActionError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  const refreshTrip = useCallback(() => {
    trip.reload();
    members.reload();
  }, [trip, members]);

  async function changeStatus(status: string) {
    setBusy(true);
    setActionError(null);
    try {
      await apiFetch(`/trips/${tripId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      refreshTrip();
    } catch (err) {
      setActionError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  if (trip.loading && !trip.data) {
    return (
      <main className="page-shell">
        <p className="muted">Memuat perjalanan…</p>
      </main>
    );
  }
  if (trip.error || !trip.data) {
    return (
      <main className="page-shell stack">
        <p>
          <Link className="text-link" href="/trips">
            ← Kembali ke perjalanan
          </Link>
        </p>
        {trip.error ? <ErrorNotice error={trip.error} /> : null}
      </main>
    );
  }

  const detail = trip.data;
  const canChat = isChatParticipant(currentUserId, detail.driver.user_id, members.data);
  
    const nexts = isDriver ? NEXT_STATUSES[detail.status] : [];
  const mainActions = nexts.filter((next) => next.status !== "cancelled");
  const cancelAction = nexts.find((next) => next.status === "cancelled");
  const headline: Record<TripStatus, [string, string]> = {
    published: ["Perjalanan dipublikasikan", "Menunggu penumpang bergabung."],
    ongoing: ["Perjalanan berlangsung", "Tetap hati-hati dan gunakan sabuk atau helm."],
    completed: ["Perjalanan selesai", "Terima kasih sudah menggunakan Lelaku."],
    cancelled: ["Perjalanan dibatalkan", "Perjalanan ini tidak dilanjutkan."],
  };

  return (
    <main className="td">
      <header className="td-top">
        <Link className="td-back" href="/requests" aria-label="Kembali">←</Link>
        <h1>Detail Perjalanan</h1>
        <span />
      </header>

      <section className="td-hero">
        <div>
          <h2>{headline[detail.status][0]}</h2>
          <p>{headline[detail.status][1]}</p>
        </div>
        <StatusBadge label={TRIP_STATUS_LABEL[detail.status]} tone={detail.status} />
      </section>

      <section className="td-driver">
        <span className="td-avatar" aria-hidden="true">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4.2" /><path d="M3.5 21c0-4.4 3.8-7 8.5-7s8.5 2.6 8.5 7z" /></svg>
        </span>
        <div>
          <small>Drivermu</small>
          <strong>{detail.driver.name}</strong>
          <small>
            Rating {detail.driver.avg_rating_driver.toFixed(1)} ({detail.driver.total_ratings_driver})
          </small>
        </div>
      </section>

      <section className="td-stats">
        <div><small>Nomor Polisi</small><strong>{detail.vehicle.plate_number}</strong></div>
        <div><small>Kursi</small><strong>{detail.available_seats} kursi</strong></div>
        <div><small>Per kursi</small><strong>{formatRupiah(detail.cost_per_seat)}</strong></div>
      </section>
      <p className="td-sub">
        {detail.vehicle.brand} {detail.vehicle.model} ({detail.vehicle.type}) · kapasitas {detail.vehicle.capacity}
      </p>

      <div className="td-actions">
        {canChat ? (
          <Link className="td-btn primary" href={`/chat/${tripId}`}>
            {detail.driver.user_id === currentUserId ? "Chat penumpang" : "Chat driver"}
          </Link>
        ) : null}
        {mainActions.map((next) => (
          <button key={next.status} className="td-btn primary" type="button" disabled={busy} onClick={() => changeStatus(next.status)}>
            {next.label}
          </button>
        ))}
      </div>
      {actionError ? <ErrorNotice error={actionError} /> : null}
      {!canChat && !members.loading ? (
        <p className="td-sub">Chat hanya tersedia untuk driver dan peserta yang sudah diterima.</p>
      ) : null}

      <section className="td-route">
        <LocationLink label="Titik jemput" name={detail.origin_label} sub={detail.origin_subtitle} point={detail.origin} />
        <LocationLink label="Tujuan" name={detail.destination_label} sub={detail.destination_subtitle} point={detail.destination} />
        <p className="td-sub">Berangkat: {formatDateTime(detail.departure_time)}</p>
      </section>

      {detail.status === "ongoing" && canChat ? (
        <TripMap
          tripId={tripId}
          origin={detail.origin}
          originLabel={detail.origin_label}
          destination={detail.destination}
          destinationLabel={detail.destination_label}
          isDriver={detail.driver.user_id === currentUserId}
          onEnded={refreshTrip}
        />
      ) : null}

      {detail.driver.user_id !== currentUserId ? (
        <>
          <h2 className="td-h">Informasi risiko</h2>
          <RiskPanel tripId={tripId} />
        </>
      ) : null}

      <div className="td-tip">
        Gunakan sabuk pengaman atau helm. Cocokkan nama driver dan pelat nomor sebelum naik.
      </div>

      {cancelAction ? (
        <button className="td-cancel" type="button" disabled={busy} onClick={() => changeStatus(cancelAction.status)}>
          <span>✕ Batalkan Perjalanan</span><span>›</span>
        </button>
      ) : null}

      {detail.driver.user_id === currentUserId && detail.status === "published" ? (
        <EditTripForm
          trip={detail}
          hasPassengers={
            members.data?.some((member) => member.role === "passenger" && member.status === "active") ?? true
          }
          onSaved={refreshTrip}
        />
      ) : null}

      {isDriver === false && detail.status === "published" ? (
        <JoinForm tripId={tripId} />
      ) : null}

      <section className="card">
        <RequestList
          tripId={tripId}
          onDriverConfirmed={markDriver}
          onForbidden={markNotDriver}
          onDecided={refreshTrip}
        />
        {isDriver === false ? <p className="muted">Hanya driver yang bisa melihat permintaan masuk.</p> : null}
      </section>

      <section className="card stack">
        <h2>Anggota perjalanan</h2>
        {members.error ? <ErrorNotice error={members.error} /> : null}
        {members.data?.map((member) => (
          <p key={member.user_id}>
            {member.name} <span className="muted">({member.role})</span>
          </p>
        ))}
      </section>

      {detail.status === "completed" && members.data ? (
        <section className="card">
          <RatingPanel tripId={tripId} members={members.data} meId={currentUserId} />
        </section>
      ) : null}

      {recommended.data && recommended.data.length > 0 ? (
        <section className="stack">
          <h2 className="td-h">Perjalanan serupa</h2>
          {recommended.data.map((item) => (
            <TripCard
              key={item.trip.trip_id}
              trip={item.trip}
              extra={
                <p className="muted">
                  Kecocokan {Math.round(item.score * 100)}% · selisih waktu{" "}
                  {Math.round(item.time_diff_minutes)} menit
                </p>
              }
            />
          ))}
        </section>
      ) : null}
    </main>
  );
}
function EditTripForm({
  trip,
  hasPassengers,
  onSaved,
}: {
  trip: TripDetail;
  /** Setelah ada penumpang diterima, backend hanya mengizinkan perubahan sisa kursi. */
  hasPassengers: boolean;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | string | null>(null);
  const [saved, setSaved] = useState(false);
  const vehicles = useApi<Vehicle[]>(open && !hasPassengers ? "/vehicles" : null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      // Lokasi hanya di-geocode bila diisi; kosong = tetap. Berurutan karena batas Nominatim.
      const origin = text("origin") ? await geocode(text("origin")) : null;
      const destination = text("destination") ? await geocode(text("destination")) : null;
      const changes = buildTripChanges(trip, {
        vehicle_id: text("vehicle_id") || undefined,
        origin: origin ? { lat: origin.lat, lng: origin.lng } : null,
        destination: destination ? { lat: destination.lat, lng: destination.lng } : null,
        origin_label: origin?.title,
        origin_subtitle: origin?.subtitle,
        destination_label: destination?.title,
        destination_subtitle: destination?.subtitle,
        departure: text("departure") || undefined,
        available_seats: Number(form.get("available_seats")),
        cost_per_seat: form.has("cost_per_seat") ? Number(form.get("cost_per_seat")) : undefined,
      });
      if (Object.keys(changes).length === 0) {
        setError("Tidak ada perubahan.");
        return;
      }
      await apiFetch(`/trips/${trip.trip_id}`, { method: "PATCH", body: JSON.stringify(changes) });
      setSaved(true);
      setOpen(false);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err : err instanceof Error ? err.message : toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <section className="card stack tight">
        <div className="row">
          <h2>Kelola perjalanan</h2>
          <button className="button secondary" type="button" onClick={() => setOpen(true)}>
            Ubah perjalanan
          </button>
        </div>
        {saved ? <p className="form-status success">Perubahan disimpan.</p> : null}
      </section>
    );
  }

  return (
    <section className="card stack">
      <h2>Ubah perjalanan</h2>
      {hasPassengers ? (
        <p className="muted">
          Sudah ada penumpang yang diterima, jadi rute, waktu, kendaraan, dan biaya dikunci. Kamu
          masih bisa mengubah sisa kursi atau membatalkan perjalanan.
        </p>
      ) : null}
      <form className="form-grid" onSubmit={submit}>
        {!hasPassengers ? (
          <>
            <div className="field">
              <label htmlFor="edit-origin">Titik keberangkatan baru (kosongkan bila tetap)</label>
              <input id="edit-origin" name="origin" type="text" />
            </div>
            <div className="field">
              <label htmlFor="edit-destination">Tujuan baru (kosongkan bila tetap)</label>
              <input id="edit-destination" name="destination" type="text" />
            </div>
            <div className="field">
              <label htmlFor="edit-departure">Waktu keberangkatan</label>
              <input
                id="edit-departure"
                name="departure"
                type="datetime-local"
                defaultValue={toDateTimeLocal(trip.departure_time)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="edit-vehicle">Kendaraan</label>
              {/* key: pasang ulang setelah daftar kendaraan dimuat agar defaultValue tetap kendaraan trip. */}
              <select
                key={vehicles.data ? "loaded" : "loading"}
                id="edit-vehicle"
                name="vehicle_id"
                defaultValue={trip.vehicle_id}
              >
                {vehicles.data?.map((vehicle) => (
                  <option key={vehicle.vehicle_id} value={vehicle.vehicle_id}>
                    {vehicleLabel(vehicle)}
                  </option>
                )) ?? <option value={trip.vehicle_id}>{vehicleLabel(trip.vehicle)}</option>}
              </select>
            </div>
            <div className="field">
              <label htmlFor="edit-cost">Biaya per kursi (Rp)</label>
              <input
                id="edit-cost"
                name="cost_per_seat"
                type="number"
                min={0}
                step={1000}
                defaultValue={trip.cost_per_seat}
                required
              />
            </div>
          </>
        ) : null}
        <div className="field">
          <label htmlFor="edit-seats">Sisa kursi</label>
          <input
            id="edit-seats"
            name="available_seats"
            type="number"
            min={hasPassengers ? 0 : 1}
            defaultValue={trip.available_seats}
            required
          />
        </div>
        {error ? <ErrorNotice error={error} /> : null}
        <div className="actions inline">
          <button className="button" type="submit" disabled={busy}>
            {busy ? "Menyimpan…" : "Simpan perubahan"}
          </button>
          <button className="button secondary" type="button" onClick={() => setOpen(false)} disabled={busy}>
            Batal
          </button>
        </div>
      </form>
    </section>
  );
}

function JoinForm({ tripId }: { tripId: string }) {
  const [pickup, setPickup] = useState(() => {
    // Isi awal dari titik asal yang terakhir dicari (jika ada).
    try {
      return sessionStorage.getItem("lelaku-last-origin") ?? "";
    } catch {
      return "";
    }
  });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/trips/${tripId}/requests`, jsonBody({ pickup: pickup.trim() }));
      setSent(true);
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>Ajukan untuk bergabung</h2>
      {sent ? (
        <p className="form-status success">
          Permintaan terkirim. Lihat status atau batalkan di{" "}
          <Link className="text-link" href="/requests">
            Permintaan saya
          </Link>
          .
        </p>
      ) : (
        <form className="form-grid" onSubmit={submit}>
          <div className="field">
            <label htmlFor="pickup">Titik jemput</label>
            <input
              id="pickup"
              value={pickup}
              onChange={(event) => setPickup(event.target.value)}
              maxLength={255}
              required
            />
          </div>
          {error ? <ErrorNotice error={error} /> : null}
          <button className="button" type="submit" disabled={busy}>
            {busy ? "Mengirim…" : "Kirim permintaan"}
          </button>
        </form>
      )}
    </section>
  );
}