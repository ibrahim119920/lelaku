"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";

import { apiFetch, toApiError } from "@/lib/api/client";
import { getLiveLocations, getTripMap, postDriverLocation } from "@/lib/api/map";
import type { LatLng, Trip } from "@/lib/api/types";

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
  onEnded: () => void;
};

function pin(color: string, label: string): string {
  return (
    `<svg width="28" height="38" viewBox="0 0 28 38" aria-hidden="true">` +
    `<path d="M14 0C6.3 0 0 6.3 0 14c0 10.5 14 24 14 24s14-13.5 14-24C28 6.3 21.7 0 14 0z" fill="${color}"/>` +
    `<circle cx="14" cy="14" r="5.5" fill="#fff"/></svg>` +
    `<span style="display:block;text-align:center;font-size:11px;font-weight:700;color:#34432b;white-space:nowrap">${label}</span>`
  );
}

const CAR =
  `<svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">` +
  `<circle cx="17" cy="17" r="15" fill="#fff" stroke="#34432b" stroke-width="2.5"/>` +
  `<text x="17" y="23" text-anchor="middle" font-size="15">🚗</text></svg>`;

function ago(recorded_at: string): string {
  const s = Math.max(0, Math.round((Date.now() - new Date(recorded_at).getTime()) / 1000));
  return s < 2 ? "live" : `${s} dtk lalu`;
}

export default function TripMap({ tripId, origin, originLabel, destination, destinationLabel, isDriver, onEnded }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const driverRef = useRef<import("leaflet").Marker | null>(null);
  const watchRef = useRef<number | null>(null);
  const lastPostRef = useRef(0);
  const endedRef = useRef(false);
  const [sharing, setSharing] = useState(false);
  const [follow, setFollow] = useState(true);
  const [driver, setDriver] = useState<{ lat: number; lng: number; accuracy_m: number | null; recorded_at: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Inisialisasi peta + titik statis (sekali).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !boxRef.current || mapRef.current) return;
      const map = L.map(boxRef.current, { zoomControl: true }).setView([origin.lat, origin.lng], 13);
      mapRef.current = map;
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap",
      }).addTo(map);
      try {
        const data = await getTripMap(tripId);
        if (cancelled) return;
        const pts: [number, number][] = [];
        const add = (p: LatLng, color: string, label: string) => {
          L.marker([p.lat, p.lng], { icon: L.divIcon({ html: pin(color, label), className: "", iconSize: [28, 52], iconAnchor: [14, 38] }) }).addTo(map);
          pts.push([p.lat, p.lng]);
        };
        add(data.origin, "#4b5c36", originLabel ?? "Asal");
        add(data.destination, "#a63a1f", destinationLabel ?? "Tujuan");
        for (const p of data.pickups) {
          if (p.location) add(p.location, "#2b6cb0", p.requester_name);
        }
        if (pts.length > 1) map.fitBounds(L.latLngBounds(pts).pad(0.2));
      } catch {
        if (cancelled) return;
        L.marker([origin.lat, origin.lng]).addTo(map);
        L.marker([destination.lat, destination.lng]).addTo(map);
        map.fitBounds(L.latLngBounds([[origin.lat, origin.lng], [destination.lat, destination.lng]]).pad(0.2));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tripId, origin.lat, origin.lng, originLabel, destination.lat, destination.lng, destinationLabel]);

  // Posisi live driver (500 ms) + status trip (2 dtk).
  useEffect(() => {
    const loc = window.setInterval(async () => {
      try {
        const live = await getLiveLocations(tripId);
        setDriver(live.driver);
        setErr(null);
        if (live.driver && follow && mapRef.current) {
          mapRef.current.panTo([live.driver.lat, live.driver.lng], { animate: true });
        }
      } catch (e) {
        const err = toApiError(e);
        if (err.status === 409 || err.status === 403 || err.status === 404) {
          if (!endedRef.current) {
            endedRef.current = true;
            onEnded();
          }
        } else {
          setErr("Peta belum bisa dimuat.");
        }
      }
    }, LOC_MS);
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
      window.clearInterval(loc);
      window.clearInterval(st);
    };
  }, [tripId, follow, onEnded]);

  // Berbagi lokasi (driver saja).
  useEffect(() => {
    if (!sharing || !("geolocation" in navigator)) {
      if (!sharing) setErr(null);
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastPostRef.current < POST_MS) return;
        lastPostRef.current = now;
        postDriverLocation(tripId, pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy ?? undefined).catch(() => {
          setErr("Gagal mengirim lokasi.");
        });
      },
      () => setErr("Izin lokasi ditolak."),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 },
    );
    watchRef.current = id;
    return () => {
      navigator.geolocation.clearWatch(id);
      watchRef.current = null;
    };
  }, [sharing, tripId]);

  // Marker driver.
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
    })();
  }, [driver]);

  useEffect(() => () => {
    if (watchRef.current !== null && "geolocation" in navigator) navigator.geolocation.clearWatch(watchRef.current);
    mapRef.current?.remove();
    mapRef.current = null;
  }, []);

  return (
    <section className="card stack" aria-label="Peta live">
      <h2>Peta live</h2>
      <div ref={boxRef} style={{ height: 280, borderRadius: "1rem", overflow: "hidden" }} />
      <p className="muted">
        {isDriver
          ? sharing
            ? "Berbagi lokasi."
            : "Ketuk untuk berbagi lokasimu."
          : driver
            ? `Driver • ${ago(driver.recorded_at)}`
            : "Menunggu driver…"}
      </p>
      <div className="actions inline">
        {isDriver ? (
          <button className="button secondary" type="button" onClick={() => setSharing((v) => !v)}>
            {sharing ? "Berhenti" : "Bagikan lokasiku"}
          </button>
        ) : null}
        <label className="muted">
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Ikuti driver
        </label>
      </div>
      {err ? <p className="form-status error">{err}</p> : null}
    </section>
  );
}
