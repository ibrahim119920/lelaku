"use client";

import Link from "next/link";
import { useState } from "react";

import { ErrorNotice, StatusBadge } from "@/components/ui/error-notice";
import { RequestList } from "@/features/join-requests/request-list";
import { LocationLink } from "@/features/trips/trip-card";
import { apiFetch, toApiError, type ApiError } from "@/lib/api/client";
import type { MyRideRequest, JoinedTrip, Trip } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { REQUEST_STATUS_LABEL, TRIP_STATUS_LABEL, formatDateTime } from "@/lib/format";

type Tab = "active" | "upcoming" | "done";
type Role = "passenger" | "driver";
type Item = { trip: Trip; role: Role; cancelled: boolean };

const TABS: { id: Tab; label: string }[] = [
  { id: "active", label: "Aktif" },
  { id: "upcoming", label: "Mendatang" },
  { id: "done", label: "Selesai" },
];

function tabOf(item: Item): Tab {
  const s = item.trip.status;
  if (item.cancelled || s === "completed" || s === "cancelled") return "done";
  return s === "ongoing" ? "active" : "upcoming";
}

function rupiah(n: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);
}

export default function RequestsView() {
  const published = useApi<Trip[]>("/trips/me/published");
  const joined = useApi<JoinedTrip[]>("/trips/me/joined");
  const mine = useApi<MyRideRequest[]>("/trips/me/requests");
  const [cancelBusyId, setCancelBusyId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<ApiError | null>(null);
  const [tab, setTab] = useState<Tab>("active");

  // Request hanya relevan di trip yang masih bisa menerima anggota.
  const openTrips = published.data?.filter((trip) => trip.status === "published") ?? [];

  const items: Item[] = [
    ...(joined.data ?? []).map((t) => ({ trip: t, role: "passenger" as Role, cancelled: t.member_status === "cancelled" })),
    ...(published.data ?? []).map((t) => ({ trip: t, role: "driver" as Role, cancelled: false })),
  ];
  const inTab = items
    .filter((i) => tabOf(i) === tab)
    .sort((a, b) => {
      const d = new Date(a.trip.departure_time).getTime() - new Date(b.trip.departure_time).getTime();
      return tab === "done" ? -d : d;
    });
  const activeCount = items.filter((i) => tabOf(i) === "active").length;

  async function cancelRequest(request: MyRideRequest) {
    setCancelBusyId(request.request_id);
    setCancelError(null);
    try {
      await apiFetch(`/trips/${request.trip_id}/requests/${request.request_id}`, {
        method: "DELETE",
      });
      mine.reload();
    } catch (err) {
      setCancelError(toApiError(err));
    } finally {
      setCancelBusyId(null);
    }
  }

  const empty = (text: string, href: string, label: string) => (
    <div className="rq-empty">
      <strong>Belum ada</strong>
      <p>{text}</p>
      <Link className="rq-btn primary" href={href}>{label}</Link>
    </div>
  );

  const emptyText: Record<Tab, string> = {
    active: "Tidak ada perjalanan yang sedang berlangsung.",
    upcoming: "Belum ada perjalanan mendatang.",
    done: "Belum ada perjalanan yang selesai.",
  };

  // Permintaan yang dibatalkan pindah ke Selesai; permintaan pada trip yang
  // sudah selesai/dibatalkan tidak tampil di Mendatang.
  const isLiveTrip = (status: string) => status === "published" || status === "ongoing";
  const activeMine = mine.data?.filter((r) => r.status !== "cancelled" && isLiveTrip(r.trip.status)) ?? [];
  const doneMine = mine.data?.filter((r) => r.status === "cancelled" || !isLiveTrip(r.trip.status)) ?? [];

  return (
    <main className="rq">
      <header className="rq-top">
        <h1>Perjalananku</h1>
      </header>

      <div className="rq-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "active" ? (
        <div className="rq-banner">
          <small>{activeCount > 0 ? "DALAM PERJALANAN" : "TIDAK ADA PERJALANAN"}</small>
          <strong>{activeCount > 0 ? "Perjalananmu sedang berlangsung" : "Belum ada yang berlangsung"}</strong>
          <p>{activeCount > 0 ? "Tetap hati-hati dan gunakan sabuk atau helm." : "Cari atau publikasikan perjalanan untuk mulai."}</p>
        </div>
      ) : null}
      {tab === "upcoming" ? (
        <div className="rq-note">
          <strong>Perjalananmu sudah terjadwal</strong>
          <p>Siap di titik jemput 5 menit sebelum berangkat.</p>
        </div>
      ) : null}

      <section className="rq-sec">
        <div className="rq-sec-head">
          <h2>{tab === "active" ? "Sedang berlangsung" : tab === "upcoming" ? "Jadwal berikutnya" : "Riwayat"}</h2>
          <small>{inTab.length} perjalanan</small>
        </div>
        {joined.loading || published.loading ? <p className="rq-load">Memuat…</p> : null}
        {joined.error ? <ErrorNotice error={joined.error} /> : null}
        {published.error ? <ErrorNotice error={published.error} /> : null}
        {joined.data && published.data && inTab.length === 0 ? empty(emptyText[tab], "/trips", "Cari perjalanan") : null}
        {inTab.map(({ trip, role, cancelled }) => (
          <article className="rq-card" key={`${role}-${trip.trip_id}`}>
            <div className="rq-row">
              <span className="rq-when">
                {formatDateTime(trip.departure_time)} • {cancelled ? "Dibatalkan" : TRIP_STATUS_LABEL[trip.status]}
              </span>
              <strong>{rupiah(trip.cost_per_seat)}</strong>
            </div>
            <LocationLink label="Titik Tujuan" name={trip.destination_label} sub={trip.destination_subtitle} point={trip.destination} />
            <div className="rq-row">
              <span className="rq-role">{role === "driver" ? "Pengemudi" : "Penumpang"}</span>
              <div className="rq-actions">
                {role === "passenger" && !cancelled && tab !== "done" ? (
                  <Link className="rq-btn" href={`/chat/${trip.trip_id}`}>Chat</Link>
                ) : null}
                <Link className="rq-btn primary" href={`/trips/${trip.trip_id}`}>Detail</Link>
              </div>
            </div>
          </article>
        ))}
      </section>

      {tab === "upcoming" ? (
        <>
          <section className="rq-sec">
            <div className="rq-sec-head"><h2>Permintaan saya</h2></div>
            {mine.loading ? <p className="rq-load">Memuat…</p> : null}
            {mine.error ? <ErrorNotice error={mine.error} /> : null}
            {cancelError ? <ErrorNotice error={cancelError} /> : null}
            {mine.data && activeMine.length === 0
              ? empty("Kamu belum pernah mengajukan permintaan bergabung.", "/trips", "Cari perjalanan")
              : null}
            {activeMine.map((request) => (
              <article className="rq-card" key={request.request_id}>
                <div className="rq-row">
                  <strong>{formatDateTime(request.trip.departure_time)}</strong>
                  <StatusBadge label={REQUEST_STATUS_LABEL[request.status]} tone={request.status} />
                </div>
                <LocationLink label="Titik Tujuan" name={request.trip.destination_label} sub={request.trip.destination_subtitle} point={request.trip.destination} />
                <p className="rq-sub">Jemput: {request.pickup} · Diajukan {formatDateTime(request.created_at)}</p>
                <div className="rq-actions">
                  <Link className="rq-btn" href={`/trips/${request.trip_id}`}>Detail</Link>
                  {request.status === "pending" ? (
                    <button className="rq-btn" type="button" disabled={cancelBusyId === request.request_id} onClick={() => cancelRequest(request)}>
                      {cancelBusyId === request.request_id ? "Membatalkan…" : "Batalkan"}
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </section>

          <section className="rq-sec">
            <div className="rq-sec-head"><h2>Permintaan masuk (driver)</h2></div>
            {published.data && openTrips.length === 0
              ? empty("Belum ada perjalanan terbuka yang kamu publikasikan.", "/trips/new", "Buat perjalanan")
              : null}
            {openTrips.map((trip) => (
              <article className="rq-card" key={trip.trip_id}>
                <div className="rq-row">
                  <strong>{formatDateTime(trip.departure_time)}</strong>
                  <Link className="text-link" href={`/trips/${trip.trip_id}`}>Lihat trip</Link>
                </div>
                <LocationLink label="Titik Tujuan" name={trip.destination_label} sub={trip.destination_subtitle} point={trip.destination} />
                <RequestList tripId={trip.trip_id} status="pending" />
              </article>
            ))}
          </section>
        </>
      ) : null}

      {tab === "done" && doneMine.length > 0 ? (
        <section className="rq-sec">
          <div className="rq-sec-head"><h2>Riwayat permintaan</h2></div>
          {doneMine.map((request) => (
            <article className="rq-card" key={request.request_id}>
              <div className="rq-row">
                <strong>{formatDateTime(request.trip.departure_time)}</strong>
                <StatusBadge label={REQUEST_STATUS_LABEL[request.status]} tone={request.status} />
              </div>
              <LocationLink label="Titik Tujuan" name={request.trip.destination_label} sub={request.trip.destination_subtitle} point={request.trip.destination} />
              <p className="rq-sub">Jemput: {request.pickup}</p>
              <div className="rq-actions">
                <Link className="rq-btn" href={`/trips/${request.trip_id}`}>Detail</Link>
              </div>
            </article>
          ))}
        </section>
      ) : null}

      <p className="rq-foot">Jadwal ditampilkan dalam waktu perangkatmu.</p>
    </main>
  );
}
