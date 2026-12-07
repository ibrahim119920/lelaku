"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";

import { apiFetch, toApiError } from "@/lib/api/client";
import { getLiveLocations, getTripMap, postLiveLocation } from "@/lib/api/map";
import type { LatLng, ParticipantLocation, Trip } from "@/lib/api/types";
import { formatDistance, haversineKm } from "@/lib/geo";

const LOC_MS = 500;
const STATUS_MS = 2000;
const POST_MS = 3000;

type Props = {
  tripId: string;
  origin: LatLng;
  originLabel: string | null;
  destination: LatLng;
  destinationLabel: string | null;
  isDriver: boolean;
  currentUserId: string;
  onEnded: () => void;
};

function pin(color: string, label: string): string {
  return (
    `<div style="display:flex;flex-direction:column;align-items:center">` +
    `<span style="display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#fff;box-shadow:0 4px 16px rgba(52,67,43,.25)">` +
    `<svg width="20" height="20" viewBox="0 0 24 24" fill="${color}"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 0 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>` +
    `</span><span style="margin-top:4px;background:#fff;border-radius:8px;padding:4px 10px;font-size:12px;font-weight:600;color:#34432b;box-shadow:0 4px 16px rgba(52,67,43,.15);white-space:nowrap;max-width:160px;overflow:hidden;text-overflow:ellipsis">${label}</span></div>`
  );
}

const CAR =
  `<span style="display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:#fff;border:2.5px solid #34432b;font-size:17px;line-height:1">🚗</span>`;

const RECENTER =
  `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#4b5c36" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.6" fill="#4b5c36"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>`;

export default function TripMap({ tripId, origin, originLabel, destination, destinationLabel, isDriver, currentUserId, onEnded }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const driverRef = useRef<import("leaflet").Marker | null>(null);
  const othersRef = useRef<Map<string, import("leaflet").Marker>>(new Map());
  const watchRef = useRef<number | null>(null);
  const lastPostRef = useRef(0);
  const endedRef = useRef(false);
  const [driver, setDriver] = useState<{ lat: number; lng: number; accuracy_m: number | null; recorded_at: string } | null>(null);
  const [others, setOthers] = useState<ParticipantLocation[]>([]);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Peta + titik statis (sekali).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !boxRef.current || mapRef.current) return;
      const map = L.map(boxRef.current, { zoomControl: false, attributionControl: false }).setView(
        [origin.lat, origin.lng],
        13,
      );
      mapRef.current = map;
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(map);
      const pts: [number, number][] = [
        [origin.lat, origin.lng],
        [destination.lat, destination.lng],
      ];
      const add = (p: LatLng, color: string, label: string) => {
        L.marker([p.lat, p.lng], {
          icon: L.divIcon({ html: pin(color, label), className: "", iconSize: [30, 62], iconAnchor: [15, 30] }),
          interactive: false,
        }).addTo(map);
        pts.push([p.lat, p.lng]);
      };
      try {
        const data = await getTripMap(tripId);
        if (cancelled) return;
        add(data.origin, "#4b5c36", originLabel ?? "Asal");
        add(data.destination, "#a63a1f", destinationLabel ?? "Tujuan");
        for (const p of data.pickups) {
          if (p.location) add(p.location, "#2b6cb0", p.requester_name);
        }
      } catch {
        if (cancelled) return;
        add(origin, "#4b5c36", originLabel ?? "Asal");
        add(destination, "#a63a1f", destinationLabel ?? "Tujuan");
      }
      map.fitBounds(L.latLngBounds(pts).pad(0.2));
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId]);

  // Posisi live (500 ms): driver + semua peserta yang berbagi.
  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    let locTimer: number | null = null;
    const scheduleNext = () => {
      if (!cancelled) locTimer = window.setTimeout(pollLoc, LOC_MS);
    };
    const pollLoc = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const live = await getLiveLocations(tripId);
        if (!cancelled) {
          setDriver(live.driver);
          setOthers((live.participants ?? []).filter((p) => p.user_id !== currentUserId));
          setErr(null);
        }
      } catch (e) {
        if (!cancelled) {
          const err = toApiError(e);
          if ([403, 404, 409].includes(err.status) && !endedRef.current) {
            endedRef.current = true;
            onEnded();
          } else {
            setErr("Peta belum bisa dimuat.");
          }
        }
      } finally {
        inFlight = false;
        scheduleNext();
      }
    };
    scheduleNext();
    const st = window.setInterval(async () => {
      try {
        const t = await apiFetch<Trip>(`/trips/${tripId}`);
        if (t.status !== "ongoing" && !endedRef.current) {
          endedRef.current = true;
          onEnded();
        }
      } catch {
        /* abaikan; interval lokasi yang menentukan */
      }
    }, STATUS_MS);
    return () => {
      cancelled = true;
      if (locTimer !== null) window.clearTimeout(locTimer);
      window.clearInterval(st);
    };
  }, [tripId, currentUserId, onEnded]);

  // Berbagi lokasi (driver maupun penumpang, otomatis selama ongoing).
  useEffect(() => {
    if (!("geolocation" in navigator)) {
      setErr("Perangkat tidak mendukung GPS.");
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        const now = Date.now();
        if (now - lastPostRef.current < POST_MS) return;
        lastPostRef.current = now;
        postLiveLocation(tripId, pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy ?? undefined).catch(() => {
          setErr("Gagal mengirim lokasi.");
        });
      },
      (e) => {
        if (e.code === 1) setErr("Izin lokasi ditolak.");
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 },
    );
    watchRef.current = id;
    return () => {
      navigator.geolocation.clearWatch(id);
      watchRef.current = null;
    };
  }, [tripId]);

  // Marker driver + ikuti.
  useEffect(() => {
    (async () => {
      if (!driver || !mapRef.current) return;
      const L = (await import("leaflet")).default;
      if (driverRef.current) {
        driverRef.current.setLatLng([driver.lat, driver.lng]);
      } else {
        driverRef.current = L.marker([driver.lat, driver.lng], {
          icon: L.divIcon({ html: CAR, className: "", iconSize: [34, 34], iconAnchor: [17, 17] }),
        }).addTo(mapRef.current);
      }
      mapRef.current.panTo([driver.lat, driver.lng], { animate: true });
    })();
  }, [driver]);

  useEffect(() => () => {
    if (watchRef.current !== null && "geolocation" in navigator) navigator.geolocation.clearWatch(watchRef.current);
    mapRef.current?.remove();
    mapRef.current = null;
  }, []);

  const recenter = async () => {
    const L = (await import("leaflet")).default;
    if (!mapRef.current) return;
    if (driver) mapRef.current.flyTo([driver.lat, driver.lng], 16, { duration: 0.8 });
    else mapRef.current.flyTo([origin.lat, origin.lng], 14, { duration: 0.8 });
  };

  // Marker peserta lain + posisi sendiri.
  useEffect(() => {
    (async () => {
      if (!mapRef.current) return;
      const L = (await import("leaflet")).default;
      const seen = new Set<string>();
      for (const p of others) {
        seen.add(p.user_id);
        const html =
          `<span style="display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#2b6cb0;color:#fff;font-weight:700;font-size:14px;border:2.5px solid #fff;box-shadow:0 4px 16px rgba(52,67,43,.25)">` +
          `&#128100;</span>`;
        const m = othersRef.current.get(p.user_id);
        if (m) m.setLatLng([p.lat, p.lng]);
        else {
          othersRef.current.set(
            p.user_id,
            L.marker([p.lat, p.lng], {
              icon: L.divIcon({ html, className: "", iconSize: [30, 30], iconAnchor: [15, 15] }),
            }).addTo(mapRef.current!),
          );
        }
      }
      for (const [id, m] of othersRef.current) {
        if (!seen.has(id)) {
          m.remove();
          othersRef.current.delete(id);
        }
      }
    })();
  }, [others]);

  const distKm = driver && me && !isDriver ? haversineKm(me, driver) : null;
  const nearestKm =
    driver && isDriver && others.length > 0
      ? Math.min(...others.map((p) => haversineKm({ lat: driver.lat, lng: driver.lng }, p)))
      : null;

  const ago = (recorded_at: string) => {
    const s = Math.max(0, Math.round((Date.now() - new Date(recorded_at).getTime()) / 1000));
    return s < 2 ? "live" : `${s} dtk lalu`;
  };

  return (
    <section aria-label="Peta live" style={{ display: "grid", gap: 16 }}>
      <div style={{ position: "relative", height: 272, borderRadius: 24, overflow: "hidden", background: "#e6ecdd" }}>
        <div ref={boxRef} style={{ height: "100%" }} />
        <button
          type="button"
          onClick={recenter}
          aria-label="Pusatkan peta"
          style={{
            position: "absolute",
            right: 12,
            bottom: 12,
            width: 44,
            height: 44,
            borderRadius: 14,
            background: "#f7fbf2",
            border: "1px solid #d1dfc2",
            display: "grid",
            placeItems: "center",
            cursor: "pointer",
            boxShadow: "0 4px 16px rgba(52,67,43,.15)",
          }}
          dangerouslySetInnerHTML={{ __html: RECENTER }}
        />
        <p
          style={{
            position: "absolute",
            left: 12,
            bottom: 12,
            margin: 0,
            background: "#f7fbf2",
            borderRadius: 6,
            padding: "5px 8px",
            fontSize: 12,
            color: "#728156",
          }}
        >
          {driver ? `Peta live • ${ago(driver.recorded_at)}` : "Menunggu driver…"}
        </p>
      </div>

      <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
        <div style={{ flex: 1 }}>
          <p style={{ margin: 0, fontSize: 23, fontWeight: 700, color: "#34432b" }}>
            {isDriver ? "Bagikan lokasimu" : "Mobil akan datang"}
          </p>
          <p style={{ margin: "6px 0 0", fontSize: 13, color: "#66735d" }}>
            {isDriver ? "Tetap buka halaman ini selama perjalanan." : "Temui drivermu di titik jemput."}
          </p>
        </div>
        <div
          style={{
            background: "#e7f0dc",
            borderRadius: 14,
            minWidth: 94,
            height: 64,
            padding: "0 12px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            flex: "none",
          }}
        >
          <p style={{ margin: 0, fontSize: 21, fontWeight: 700, color: "#34432b", whiteSpace: "nowrap" }}>
            {!driver
              ? "–"
              : isDriver
                ? nearestKm === null
                  ? "–"
                  : formatDistance(nearestKm)
                : distKm === null
                  ? "–"
                  : formatDistance(distKm)}
          </p>
          <p style={{ margin: 0, fontSize: 11, color: "#728156" }}>
            {!driver
              ? "menunggu"
              : isDriver
                ? others.length > 0
                  ? `dari ${others.length} pnp`
                  : "penumpang?"
                : me
                  ? "darimu"
                  : "GPS-mu?"}
          </p>
        </div>
      </div>

      {err ? <p className="form-status error">{err}</p> : null}
    </section>
  );
}
