"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { type CSSProperties, type FormEvent, useCallback, useEffect, useRef, useState } from "react";

import { ErrorNotice, StatusBadge } from "@/components/ui/error-notice";
import { RatingPanel } from "@/features/ratings/rating-panel";
import { LocationLink } from "@/features/trips/trip-card";
import TripMap from "@/features/trips/trip-map";
import { ApiError, apiFetch, jsonBody, toApiError } from "@/lib/api/client";
import { geocode } from "@/lib/api/geocode";
import type {
  Message,
  RideRequestWithRequester,
  RiskLevel,
  Trip,
  TripDetail,
  TripMember,
  TripRisk,
  TripStatus,
  Vehicle,
} from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { getChatReadAt, isChatParticipant } from "@/lib/chat";
import { REQUEST_STATUS_LABEL, TRIP_STATUS_LABEL, formatDateTime, formatRupiah } from "@/lib/format";
import { formatDistance, haversineKm } from "@/lib/geo";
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

const RISK_LABEL: Record<RiskLevel, string> = {
  low: "Risiko rendah",
  medium: "Risiko sedang",
  high: "Risiko tinggi",
};

const RISK_HINT: Record<RiskLevel, string> = {
  low: "Tidak ada faktor risiko yang menonjol pada perjalanan ini.",
  medium: "Ada beberapa faktor yang perlu kamu perhatikan sebelum bergabung.",
  high: "Pertimbangkan baik-baik sebelum bergabung. Bagikan detail perjalanan ke orang terdekat.",
};

const RISK_BAR_COLOR: Record<RiskLevel, string> = {
  low: "#728156",
  medium: "#d97706",
  high: "#c2410c",
};

const HEADLINE: Record<TripStatus, [string, string]> = {
  published: ["Perjalanan dipublikasikan", "Menunggu penumpang bergabung."],
  ongoing: ["Perjalanan berlangsung", "Tetap hati-hati dan gunakan sabuk atau helm."],
  completed: ["Perjalanan selesai", "Terima kasih sudah menggunakan Lelaku."],
  cancelled: ["Perjalanan dibatalkan", "Perjalanan ini tidak dilanjutkan."],
};

// Gaya terpusat agar seluruh seksi detail seragam tanpa menyentuh globals.css.
const S = {
  card: {
    display: "grid",
    gap: 12,
  } satisfies CSSProperties,
  secTitle: {
    margin: 0,
    fontSize: 17,
    fontWeight: 700,
    color: "#34432b",
    lineHeight: 1.3,
  } satisfies CSSProperties,
  secSub: {
    margin: "2px 0 0",
    fontSize: 13,
    color: "#66735d",
    lineHeight: 1.4,
  } satisfies CSSProperties,
  innerBox: {
    background: "#ffffff",
    border: "1px solid #dce8cc",
    borderRadius: 16,
    padding: "12px 14px",
  } satisfies CSSProperties,
  emptyBox: {
    background: "#f7fbf2",
    border: "1px dashed #cfe1b9",
    borderRadius: 14,
    padding: "16px 14px",
    textAlign: "center",
    fontSize: 13,
    color: "#66735d",
    margin: 0,
  } satisfies CSSProperties,
  label: {
    fontSize: 13,
    fontWeight: 600,
    color: "#34432b",
  } satisfies CSSProperties,
  input: {
    width: "100%",
    minHeight: 44,
    padding: "10px 13px",
    borderRadius: 12,
    border: "1px solid #cfe1b9",
    background: "#ffffff",
    color: "#34432b",
    fontSize: 14,
  } satisfies CSSProperties,
  btnCompact: {
    flex: "none",
    padding: "9px 16px",
    borderRadius: 12,
    fontSize: 14,
    fontWeight: 600,
    border: 0,
    background: "#cfe1b9",
    color: "#34432b",
  } satisfies CSSProperties,
  btnPrimary: {
    flex: 1,
    padding: "12px 16px",
    borderRadius: 14,
    fontSize: 14,
    fontWeight: 600,
    border: 0,
    background: "#728156",
    color: "#ffffff",
    textAlign: "center",
  } satisfies CSSProperties,
  btnSecondary: {
    flex: 1,
    padding: "12px 16px",
    borderRadius: 14,
    fontSize: 14,
    fontWeight: 600,
    border: "1px solid #cfe1b9",
    background: "#ffffff",
    color: "#34432b",
    textAlign: "center",
  } satisfies CSSProperties,
  avatarSmall: (highlight: boolean): CSSProperties => ({
    width: 34,
    height: 34,
    borderRadius: "50%",
    background: highlight ? "#728156" : "#e7f0dc",
    color: highlight ? "#ffffff" : "#34432b",
    display: "grid",
    placeItems: "center",
    fontSize: 13,
    fontWeight: 700,
    flex: "none",
  }),
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function TripDetailView({ currentUserId }: { currentUserId: string }) {
  const { tripId } = useParams<{ tripId: string }>();
  const trip = useApi<TripDetail>(`/trips/${tripId}`);
  const members = useApi<TripMember[]>(`/trips/${tripId}/members`);

  const [actionError, setActionError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);
  const prevUnread = useRef(0);
  const firstTick = useRef(true);

  const refreshTrip = useCallback(() => {
    trip.reload();
    members.reload();
  }, [trip, members]);
  // Stabil untuk interval: refreshTrip berubah tiap render karena useApi
  // mengembalikan objek baru, dan itu yang dulu me-reset badge tiap refresh.
  const refreshRef = useRef(refreshTrip);
  refreshRef.current = refreshTrip;

  // Cermin nilai terbaru untuk interval 3 detik (hook harus di atas early return).
  const liveRef = useRef({ status: null as TripStatus | null, canChat: false, known: false });
  liveRef.current = trip.data
    ? {
        status: trip.data.status,
        canChat: isChatParticipant(currentUserId, trip.data.driver.user_id, members.data),
        known: true,
      }
    : { status: null, canChat: false, known: false };

  // Auto-refresh ringan tiap 3 detik: cek status saja, muat ulang penuh hanya bila berubah.
  // Badge (!) menetap sampai chat dibuka; refresh data tidak pernah menghapusnya.
  useEffect(() => {
    const id = window.setInterval(async () => {
      const s = liveRef.current;
      if (!s.known) return;
      try {
        const t = await apiFetch<Trip>(`/trips/${tripId}`);
        if (s.status !== null && t.status !== s.status) {
          refreshRef.current();
          return;
        }
      } catch {
        /* abaikan, polling chat tetap jalan */
      }
      if (!s.canChat) {
        return;
      }
      try {
        const marker = getChatReadAt(tripId);
        const q = marker ? `?after=${encodeURIComponent(marker)}` : "";
        const incoming = await apiFetch<Message[]>(`/trips/${tripId}/messages${q}`);
        const fresh = incoming.filter(
          (m) => m.sender_id !== currentUserId && (!marker || m.sent_at > marker),
        );
        setHasUnread(fresh.length > 0);
        if (fresh.length > prevUnread.current && !firstTick.current) {
          const last = fresh[fresh.length - 1];
          if ("Notification" in window) {
            if (Notification.permission === "default") {
              try {
                await Notification.requestPermission();
              } catch {
                /* abaikan */
              }
            }
            if (Notification.permission === "granted") {
              try {
                new Notification(`Pesan baru dari ${last.sender_name}`, {
                  body: last.content,
                  tag: `chat-${tripId}`,
                });
              } catch {
                /* abaikan */
              }
            }
          }
        }
        prevUnread.current = fresh.length;
      } catch {
        /* abaikan, coba lagi 3 detik */
      }
      firstTick.current = false;
    }, 3000);
    return () => window.clearInterval(id);
  }, [tripId, currentUserId]);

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
  const isDriver = detail.driver.user_id === currentUserId;
  const isMember =
    members.data?.some(
      (member) => member.user_id === currentUserId && member.role === "passenger" && member.status === "active",
    ) ?? false;
  const canChat = isChatParticipant(currentUserId, detail.driver.user_id, members.data);
  const nexts = isDriver ? NEXT_STATUSES[detail.status] : [];
  const mainActions = nexts.filter((next) => next.status !== "cancelled");
  const cancelAction = nexts.find((next) => next.status === "cancelled");

  return (
    <main className="td">
      <header className="td-top">
        <Link className="td-back" href="/requests" aria-label="Kembali">
          ←
        </Link>
        <h1>Detail Perjalanan</h1>
        <a
          className="td-back"
          href={isDriver ? "#anggota" : "#risiko"}
          aria-label="SOS"
          title="SOS"
          style={{ fontSize: 15, fontWeight: 700 }}
        >
          SOS
        </a>
      </header>

      {isDriver ? (
        <section className="td-hero">
          <div>
            <h2>{HEADLINE[detail.status][0]}</h2>
            <p>{HEADLINE[detail.status][1]}</p>
          </div>
          <StatusBadge label={TRIP_STATUS_LABEL[detail.status]} tone={detail.status} />
        </section>
      ) : null}

      {detail.status === "ongoing" && canChat ? (
        <TripMap
          tripId={tripId}
          origin={detail.origin}
          originLabel={detail.origin_label}
          destination={detail.destination}
          destinationLabel={detail.destination_label}
          isDriver={isDriver}
          currentUserId={currentUserId}
          onEnded={refreshTrip}
        />
      ) : null}

      <section className="td-driver">
        <span className="td-avatar" aria-hidden="true">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="12" cy="8" r="4.2" />
            <path d="M3.5 21c0-4.4 3.8-7 8.5-7s8.5 2.6 8.5 7z" />
          </svg>
        </span>
        <div>
          <small>{isDriver ? "Driver" : "Drivermu"}</small>
          <strong>{detail.driver.name}</strong>
          <small>
            ★ {detail.driver.avg_rating_driver.toFixed(1)} ({detail.driver.total_ratings_driver})
          </small>
        </div>
      </section>

      <section className="td-stats">
        <div>
          <small>Jarak</small>
          <strong>{formatDistance(haversineKm(detail.origin, detail.destination))}</strong>
        </div>
        <div>
          <small>Nomor Polisi</small>
          <strong>{detail.vehicle.plate_number}</strong>
        </div>
        <div>
          <small>Kursi</small>
          <strong>{detail.available_seats} kursi</strong>
        </div>
      </section>

      {canChat || mainActions.length > 0 ? (
        <div className="td-actions">
          {canChat ? (
            <Link className="td-btn primary" href={`/chat/${tripId}`}>
              {isDriver ? "Chat penumpang" : "Chat driver"}
              {hasUnread ? " (!)" : ""}
            </Link>
          ) : null}
          {mainActions.map((next) => (
            <button
              key={next.status}
              className="td-btn primary"
              type="button"
              disabled={busy}
              onClick={() => changeStatus(next.status)}
            >
              {next.label}
            </button>
          ))}
        </div>
      ) : null}
      {actionError ? <ErrorNotice error={actionError} /> : null}
      {!canChat && !members.loading ? (
        <p className="td-sub">Chat tersedia setelah permintaan bergabung diterima.</p>
      ) : null}

      {/* Rute: Titik Awal - Titik Tujuan + jadwal & biaya */}
      <section className="td-route" aria-label="Rute perjalanan" style={{ padding: "16px", gap: 0 }}>
        <div style={{ display: "grid", gridTemplateColumns: "20px 1fr", columnGap: 12 }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 5 }}>
            <span
              aria-hidden="true"
              style={{
                width: 12,
                height: 12,
                borderRadius: "50%",
                background: "#728156",
                boxShadow: "0 0 0 4px #e7f0dc",
                flex: "none",
              }}
            />
            <span
              aria-hidden="true"
              style={{
                width: 2,
                flex: 1,
                minHeight: 28,
                margin: "6px 0",
                borderLeft: "2px dashed #cfe1b9",
              }}
            />
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              paddingBottom: 12,
              borderBottom: "1px solid #edf4e4",
              minWidth: 0,
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <LocationLink
                label="Titik Awal"
                name={detail.origin_label}
                sub={detail.origin_subtitle}
                point={detail.origin}
              />
            </div>
            <span aria-hidden="true" style={{ color: "#9aad82", fontSize: 15, flex: "none" }}>
              ↗
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 15 }}>
            <span
              aria-hidden="true"
              style={{
                width: 12,
                height: 12,
                borderRadius: "50%",
                background: "#a63a1f",
                boxShadow: "0 0 0 4px #f9e6e0",
                flex: "none",
              }}
            />
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              paddingTop: 12,
              minWidth: 0,
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <LocationLink
                label="Titik Tujuan"
                name={detail.destination_label}
                sub={detail.destination_subtitle}
                point={detail.destination}
              />
            </div>
            <span aria-hidden="true" style={{ color: "#9aad82", fontSize: 15, flex: "none" }}>
              ↗
            </span>
          </div>
        </div>

        <div
          style={{
            marginTop: 14,
            paddingTop: 12,
            borderTop: "1px solid #e3efd6",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 13,
              color: "#4b5c36",
              fontWeight: 500,
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" strokeLinecap="round" />
            </svg>
            <span>Berangkat: {formatDateTime(detail.departure_time)}</span>
          </span>
          <span
            style={{
              background: "#e7f0dc",
              color: "#34432b",
              borderRadius: 999,
              padding: "3px 10px",
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            {formatRupiah(detail.cost_per_seat)} / kursi
          </span>
        </div>
      </section>

      {/* Perkiraan risiko (hanya untuk penumpang) */}
      {!isDriver ? <TripRiskSection tripId={tripId} /> : null}

      {/* Ajukan untuk bergabung (penumpang yang belum diterima, saat published) */}
      {!isDriver && !isMember && detail.status === "published" ? <JoinForm tripId={tripId} /> : null}

      {/* Kelola perjalanan (driver, saat published) */}
      {isDriver && detail.status === "published" ? (
        <EditTripForm
          trip={detail}
          hasPassengers={
            members.data?.some((member) => member.role === "passenger" && member.status === "active") ?? true
          }
          onSaved={refreshTrip}
        />
      ) : null}

      {/* Permintaan bergabung (khusus driver) */}
      {isDriver ? <JoinRequestsSection tripId={tripId} onDecided={refreshTrip} /> : null}

      {/* Anggota perjalanan */}
      <section className="card" id="anggota" style={S.card}>
        <div className="td-sec-head">
          <h2 style={S.secTitle}>Anggota perjalanan</h2>
          {members.data ? <span className="td-count">{members.data.length} orang</span> : null}
        </div>
        {members.loading && !members.data ? <p style={S.secSub}>Memuat anggota…</p> : null}
        {members.error ? <ErrorNotice error={members.error} /> : null}
        {members.data && members.data.length === 0 ? (
          <p style={S.emptyBox}>Belum ada anggota perjalanan.</p>
        ) : null}
        {members.data && members.data.length > 0 ? (
          <ul className="td-list" style={{ gap: 8 }}>
            {members.data.map((member) => {
              const memberIsDriver = member.role === "driver";
              const isMe = member.user_id === currentUserId;
              return (
                <li
                  key={member.user_id}
                  style={{
                    background: "#ffffff",
                    border: "1px solid #dce8cc",
                    borderRadius: 14,
                    padding: "10px 12px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <span style={S.avatarSmall(memberIsDriver)} aria-hidden="true">
                      {initials(member.name)}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <span
                        style={{
                          display: "block",
                          fontSize: 14,
                          fontWeight: 600,
                          color: "#34432b",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {member.name}
                        {isMe ? (
                          <span style={{ fontWeight: 400, color: "#66735d", marginLeft: 5 }}>(Kamu)</span>
                        ) : null}
                      </span>
                    </div>
                  </div>
                  <span
                    className="td-role"
                    style={
                      memberIsDriver
                        ? { background: "#728156", color: "#ffffff", padding: "3px 10px" }
                        : { background: "#e7f0dc", color: "#34432b", padding: "3px 10px" }
                    }
                  >
                    {memberIsDriver ? "Driver" : "Penumpang"}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>

      {cancelAction ? (
        <button
          className="td-cancel"
          type="button"
          disabled={busy}
          onClick={() => changeStatus(cancelAction.status)}
          style={{
            color: "#a63a1f",
            borderColor: "#e6c6bc",
            background: "#fffaf8",
            fontSize: 15,
            fontWeight: 600,
            padding: "15px 18px",
          }}
        >
          <span>✕ Batalkan Perjalanan</span>
          <span aria-hidden="true">›</span>
        </button>
      ) : null}

      {detail.status === "completed" && members.data ? (
        <section className="card">
          <RatingPanel tripId={tripId} members={members.data} meId={currentUserId} />
        </section>
      ) : null}
    </main>
  );
}

function TripRiskSection({ tripId }: { tripId: string }) {
  const risk = useApi<TripRisk>(`/trips/${tripId}/risk`);
  const score = risk.data ? Math.round(risk.data.risk_score * 100) : null;

  return (
    <section className="card" id="risiko" aria-labelledby="risk-heading" style={S.card}>
      <div className="td-sec-head">
        <h2 id="risk-heading" style={S.secTitle}>
          Perkiraan risiko
        </h2>
        {risk.data ? (
          <StatusBadge label={RISK_LABEL[risk.data.risk_level]} tone={`risk-${risk.data.risk_level}`} />
        ) : null}
      </div>

      {risk.loading && !risk.data ? <p style={S.secSub}>Menghitung risiko…</p> : null}
      {risk.error ? <ErrorNotice error={risk.error} /> : null}

      {risk.data && score !== null ? (
        <>
          <div style={{ ...S.innerBox, display: "grid", gap: 10 }}>
            <p style={{ margin: 0, fontSize: 14, color: "#34432b", lineHeight: 1.45 }}>
              {RISK_HINT[risk.data.risk_level]}
            </p>
            <div style={{ display: "grid", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                <span style={{ color: "#66735d", fontWeight: 500 }}>Indeks risiko</span>
                <strong style={{ color: "#34432b" }}>Skor {score}/100</strong>
              </div>
              <div
                aria-hidden="true"
                style={{
                  height: 8,
                  borderRadius: 999,
                  background: "#e7f0dc",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${Math.max(4, Math.min(100, score))}%`,
                    height: "100%",
                    borderRadius: 999,
                    background: RISK_BAR_COLOR[risk.data.risk_level],
                  }}
                />
              </div>
            </div>
          </div>

          {risk.data.top_factors.length > 0 ? (
            <ul
              style={{
                listStyle: "none",
                margin: 0,
                padding: 0,
                display: "grid",
                gap: 6,
              }}
            >
              {risk.data.top_factors.map((factor) => (
                <li
                  key={factor.feature}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 8,
                    background: "#ffffff",
                    border: "1px solid #e3efd6",
                    borderRadius: 12,
                    padding: "9px 12px",
                    fontSize: 13,
                    color: "#34432b",
                    lineHeight: 1.4,
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: "50%",
                      background: RISK_BAR_COLOR[risk.data!.risk_level],
                      marginTop: 6,
                      flex: "none",
                    }}
                  />
                  <span>{factor.message}</span>
                </li>
              ))}
            </ul>
          ) : null}

          <p style={{ margin: 0, fontSize: 12, color: "#66735d", lineHeight: 1.4 }}>
            Perkiraan model machine learning ({risk.data.model_version}), bukan jaminan keselamatan.
          </p>
        </>
      ) : null}
    </section>
  );
}

function JoinRequestsSection({ tripId, onDecided }: { tripId: string; onDecided: () => void }) {
  const { data, error, loading, reload } = useApi<RideRequestWithRequester[]>(`/trips/${tripId}/requests`);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ApiError | null>(null);

  async function decide(requestId: string, decision: "accepted" | "rejected") {
    setBusyId(requestId);
    setActionError(null);
    try {
      await apiFetch(`/trips/${tripId}/requests/${requestId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: decision }),
      });
      reload();
      onDecided();
    } catch (err) {
      setActionError(toApiError(err));
    } finally {
      setBusyId(null);
    }
  }

  if (error?.status === 403) return null;

  const pendingCount = data?.filter((request) => request.status === "pending").length ?? 0;

  return (
    <section className="card" style={S.card}>
      <div className="td-sec-head">
        <div>
          <h2 style={S.secTitle}>Permintaan bergabung</h2>
          {data && data.length > 0 ? (
            <p style={S.secSub}>{data.length} total permintaan masuk</p>
          ) : null}
        </div>
        {data && data.length > 0 ? <span className="td-count">{pendingCount} menunggu</span> : null}
      </div>

      {loading && !data ? <p style={S.secSub}>Memuat permintaan…</p> : null}
      {error ? <ErrorNotice error={error} /> : null}
      {actionError ? <ErrorNotice error={actionError} /> : null}
      {data && data.length === 0 ? <p style={S.emptyBox}>Belum ada permintaan bergabung.</p> : null}

      {data && data.length > 0 ? (
        <div style={{ display: "grid", gap: 10 }}>
          {data.map((request) => (
            <article
              key={request.request_id}
              style={{
                ...S.innerBox,
                display: "grid",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                  <span style={S.avatarSmall(false)} aria-hidden="true">
                    {initials(request.requester.name)}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <strong
                      style={{
                        display: "block",
                        fontSize: 15,
                        color: "#34432b",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {request.requester.name}
                    </strong>
                    <small style={{ fontSize: 12, color: "#66735d" }}>
                      ★ {request.requester.avg_rating.toFixed(1)} ({request.requester.total_ratings})
                    </small>
                  </div>
                </div>
                <StatusBadge label={REQUEST_STATUS_LABEL[request.status]} tone={request.status} />
              </div>

              <div
                style={{
                  background: "#f7fbf2",
                  borderRadius: 10,
                  padding: "8px 10px",
                  display: "grid",
                  gap: 2,
                }}
              >
                <span style={{ fontSize: 13, color: "#34432b", fontWeight: 500 }}>
                  Jemput: {request.pickup}
                </span>
                <span style={{ fontSize: 12, color: "#66735d" }}>{formatDateTime(request.created_at)}</span>
              </div>

              {request.status === "pending" ? (
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    style={S.btnPrimary}
                    disabled={busyId === request.request_id}
                    onClick={() => decide(request.request_id, "accepted")}
                  >
                    {busyId === request.request_id ? "Memproses…" : "Terima"}
                  </button>
                  <button
                    type="button"
                    style={S.btnSecondary}
                    disabled={busyId === request.request_id}
                    onClick={() => decide(request.request_id, "rejected")}
                  >
                    Tolak
                  </button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}
    </section>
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
      <section className="card" style={S.card}>
        <div className="td-sec-head">
          <div style={{ minWidth: 0 }}>
            <h2 style={S.secTitle}>Kelola perjalanan</h2>
            <p style={S.secSub}>
              {hasPassengers ? "Ubah sisa kursi perjalanan." : "Ubah rute, jadwal, biaya, atau sisa kursi."}
            </p>
          </div>
          <button style={S.btnCompact} type="button" onClick={() => setOpen(true)}>
            Ubah
          </button>
        </div>
        {saved ? <p className="form-status success">Perubahan disimpan.</p> : null}
      </section>
    );
  }

  return (
    <section className="card" style={S.card}>
      <div className="td-sec-head">
        <div>
          <h2 style={S.secTitle}>Kelola perjalanan</h2>
          <p style={S.secSub}>Perbarui detail perjalananmu di bawah ini.</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          disabled={busy}
          style={{
            background: "none",
            border: 0,
            color: "#66735d",
            fontSize: 13,
            fontWeight: 600,
            padding: "6px 8px",
          }}
        >
          Tutup
        </button>
      </div>

      {hasPassengers ? (
        <p
          style={{
            margin: 0,
            background: "#e7f0dc",
            color: "#34432b",
            borderRadius: 12,
            padding: "10px 12px",
            fontSize: 13,
            lineHeight: 1.45,
          }}
        >
          Sudah ada penumpang yang diterima, sehingga rute, jadwal, kendaraan, dan biaya dikunci. Kamu masih bisa
          mengubah sisa kursi.
        </p>
      ) : null}

      <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
        {!hasPassengers ? (
          <>
            <div style={{ display: "grid", gap: 5 }}>
              <label htmlFor="edit-origin" style={S.label}>
                Titik keberangkatan baru
              </label>
              <input
                id="edit-origin"
                name="origin"
                type="text"
                placeholder="Kosongkan bila tetap"
                style={S.input}
              />
            </div>
            <div style={{ display: "grid", gap: 5 }}>
              <label htmlFor="edit-destination" style={S.label}>
                Tujuan baru
              </label>
              <input
                id="edit-destination"
                name="destination"
                type="text"
                placeholder="Kosongkan bila tetap"
                style={S.input}
              />
            </div>
            <div style={{ display: "grid", gap: 5 }}>
              <label htmlFor="edit-departure" style={S.label}>
                Waktu keberangkatan
              </label>
              <input
                id="edit-departure"
                name="departure"
                type="datetime-local"
                defaultValue={toDateTimeLocal(trip.departure_time)}
                required
                style={S.input}
              />
            </div>
            <div style={{ display: "grid", gap: 5 }}>
              <label htmlFor="edit-vehicle" style={S.label}>
                Kendaraan
              </label>
              {/* key: pasang ulang setelah daftar kendaraan dimuat agar defaultValue tetap kendaraan trip. */}
              <select
                key={vehicles.data ? "loaded" : "loading"}
                id="edit-vehicle"
                name="vehicle_id"
                defaultValue={trip.vehicle_id}
                style={S.input}
              >
                {vehicles.data?.map((vehicle) => (
                  <option key={vehicle.vehicle_id} value={vehicle.vehicle_id}>
                    {vehicleLabel(vehicle)}
                  </option>
                )) ?? <option value={trip.vehicle_id}>{vehicleLabel(trip.vehicle)}</option>}
              </select>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div style={{ display: "grid", gap: 5 }}>
                <label htmlFor="edit-cost" style={S.label}>
                  Biaya / kursi (Rp)
                </label>
                <input
                  id="edit-cost"
                  name="cost_per_seat"
                  type="number"
                  min={0}
                  step={1000}
                  defaultValue={trip.cost_per_seat}
                  required
                  style={S.input}
                />
              </div>
              <div style={{ display: "grid", gap: 5 }}>
                <label htmlFor="edit-seats" style={S.label}>
                  Sisa kursi
                </label>
                <input
                  id="edit-seats"
                  name="available_seats"
                  type="number"
                  min={1}
                  defaultValue={trip.available_seats}
                  required
                  style={S.input}
                />
              </div>
            </div>
          </>
        ) : (
          <div style={{ display: "grid", gap: 5 }}>
            <label htmlFor="edit-seats" style={S.label}>
              Sisa kursi
            </label>
            <input
              id="edit-seats"
              name="available_seats"
              type="number"
              min={0}
              defaultValue={trip.available_seats}
              required
              style={S.input}
            />
          </div>
        )}

        {error ? <ErrorNotice error={error} /> : null}

        <div style={{ display: "flex", gap: 8, marginTop: 2 }}>
          <button style={S.btnPrimary} type="submit" disabled={busy}>
            {busy ? "Menyimpan…" : "Simpan perubahan"}
          </button>
          <button style={S.btnSecondary} type="button" onClick={() => setOpen(false)} disabled={busy}>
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
    <section className="card" style={S.card}>
      <div>
        <h2 style={S.secTitle}>Ajukan untuk bergabung</h2>
        <p style={S.secSub}>Tentukan titik jemputmu agar driver bisa meninjau permintaan.</p>
      </div>

      {sent ? (
        <p className="form-status success" style={{ borderRadius: 12, fontSize: 14 }}>
          Permintaan terkirim. Pantau status atau batalkan di{" "}
          <Link className="text-link" href="/requests">
            Permintaan saya
          </Link>
          .
        </p>
      ) : (
        <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
          <div style={{ display: "grid", gap: 5 }}>
            <label htmlFor="pickup" style={S.label}>
              Titik jemput
            </label>
            <input
              id="pickup"
              value={pickup}
              onChange={(event) => setPickup(event.target.value)}
              placeholder="Contoh: Gerbang Selatan UGM"
              maxLength={255}
              required
              style={S.input}
            />
          </div>
          {error ? <ErrorNotice error={error} /> : null}
          <button style={{ ...S.btnPrimary, width: "100%", padding: "13px 16px" }} type="submit" disabled={busy}>
            {busy ? "Mengirim…" : "Kirim permintaan"}
          </button>
        </form>
      )}
    </section>
  );
}
