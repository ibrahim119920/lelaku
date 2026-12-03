"use client";

import { useCallback, useEffect, useState } from "react";

import Icon from "@/components/ui/icon";
import { loadHomeLocation, reverseGeocode, saveHomeLocation } from "@/lib/home-location";

type State = { status: "loading" | "denied" | "ready"; city: string | null };

/** Lokasi sekarang: wajib izin GPS, tampilkan kota/kabupaten, simpan jadi asal default. */
export default function HomeLocation() {
  const [state, setState] = useState<State>(() => {
    const saved = typeof window === "undefined" ? null : loadHomeLocation();
    return saved ? { status: "ready", city: saved.city } : { status: "loading", city: null };
  });

  const locate = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setState({ status: "denied", city: null });
      return;
    }
    setState({ status: "loading", city: null });
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        try {
          const place = await reverseGeocode(lat, lng);
          saveHomeLocation({ lat, lng, city: place.city });
          setState({ status: "ready", city: place.city });
        } catch {
          saveHomeLocation({ lat, lng, city: null });
          setState({ status: "ready", city: null });
        }
      },
      () => setState({ status: "denied", city: null }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }, []);

  useEffect(() => {
    if (state.status === "loading" && state.city === null && !loadHomeLocation()) locate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <p className="home-location">
      <span className="home-location-icon">
        <Icon name="pin" size={20} />
      </span>
      <span>
        <small>Lokasi sekarang</small>
        {state.status === "loading" ? (
          <strong>Mencari lokasimu…</strong>
        ) : state.status === "denied" ? (
          <strong>
            Aktifkan izin lokasi.{" "}
            <button type="button" className="text-link" onClick={locate}>
              Coba lagi
            </button>
          </strong>
        ) : (
          <strong>
            {state.city ?? "Lokasimu"} <Icon name="chevronDown" size={18} />
          </strong>
        )}
      </span>
    </p>
  );
}
