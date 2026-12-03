"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { ErrorNotice } from "@/components/ui/error-notice";
import Icon, { type IconName } from "@/components/ui/icon";
import { TripCard } from "@/features/trips/trip-card";
import { geocode } from "@/lib/api/geocode";
import type { Trip } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";

const DEFAULT_PATH = "/trips?limit=50";
const RECENT_KEY = "lelaku_recent_destinations";
const RECENT_MAX = 5;

// STATIS: belum ada fitur "lokasi tersimpan". Ini hanya pintasan contoh;
// diketuk -> mengisi tujuan lalu mencari lewat geocoding yang sama.
const SHORTCUTS: { icon: IconName; title: string; subtitle: string; query: string }[] = [
  { icon: "home", title: "Home", subtitle: "Mlati, Sleman", query: "Mlati, Sleman" },
  {
    icon: "school",
    title: "Campus",
    subtitle: "UGM, Bulaksumur",
    query: "Universitas Gadjah Mada, Bulaksumur, Yogyakarta",
  },
  {
    icon: "pin",
    title: "Plaza Ambarrukmo",
    subtitle: "Jl. Laksda Adisucipto",
    query: "Plaza Ambarrukmo, Yogyakarta",
  },
];

function readRecent(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string").slice(0, RECENT_MAX)
      : [];
  } catch {
    return [];
  }
}

function writeRecent(items: string[]) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(items));
  } catch {
    // penyimpanan penuh atau diblokir: abaikan
  }
}

export default function TripsView() {
  const [path, setPath] = useState(DEFAULT_PATH);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const { data, error, loading } = useApi<Trip[]>(path);

  // State khusus tampilan (tidak mengubah logika pencarian)
  const formRef = useRef<HTMLFormElement>(null);
  const [destination, setDestination] = useState("");
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    setRecent(readRecent());
  }, []);

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const origin = String(form.get("origin") ?? "").trim();
    const destination = String(form.get("destination") ?? "").trim();
    const date = String(form.get("date") ?? "");
    const time = String(form.get("time") ?? "");

    if (time && !date) {
      setSearchError("Isi tanggal kalau ingin memfilter jam.");
      return;
    }

    setSearching(true);
    setSearchError("");
    try {
      const params = new URLSearchParams({ limit: "50" });
      // Geocoding berurutan (bukan paralel) agar patuh batas 1 request/detik Nominatim.
      if (origin) {
        const point = await geocode(origin);
        params.set("origin_lat", String(point.lat));
        params.set("origin_lng", String(point.lng));
      }
      if (destination) {
        const point = await geocode(destination);
        params.set("destination_lat", String(point.lat));
        params.set("destination_lng", String(point.lng));
      }
      if (date) params.set("date", date);
      if (date && time) params.set("time", time);
      setPath(`/trips?${params}`);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "Pencarian gagal.");
    } finally {
      setSearching(false);
    }
  }

  function rememberDestination(query: string) {
    const next = [query, ...recent.filter((item) => item.toLowerCase() !== query.toLowerCase())].slice(
      0,
      RECENT_MAX,
    );
    setRecent(next);
    writeRecent(next);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const query = String(new FormData(event.currentTarget).get("destination") ?? "").trim();
    if (query) rememberDestination(query);
    return handleSearch(event);
  }

  function searchFor(query: string) {
    // flushSync: pastikan input sudah berisi query sebelum form dikirim.
    flushSync(() => setDestination(query));
    formRef.current?.requestSubmit();
  }

  function clearRecent() {
    setRecent([]);
    writeRecent([]);
  }

  return (
    <main className="search-page">
      <section className="search-top">
        <div className="search-heading">
          <Link className="icon-button" href="/" aria-label="Kembali ke beranda">
            <Icon name="back" />
          </Link>
          <h1>Cari Tujuan</h1>
        </div>

        <form ref={formRef} className="search-form-v2" onSubmit={handleSubmit}>
          <label className="origin-row">
            <span className="route-marker origin" aria-hidden="true" />
            <span>Dari</span>
            <input
              name="origin"
              type="text"
              placeholder="titik asal (opsional)"
              autoComplete="off"
              aria-label="Asal, opsional"
            />
          </label>

          <label className="dest-field">
            <Icon name="search" />
            <input
              name="destination"
              type="text"
              placeholder="Mau pergi ke mana?"
              autoComplete="off"
              enterKeyHint="search"
              aria-label="Tujuan"
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
            />
          </label>

          {/* STATIS: belum ada fitur pilih lewat peta */}
          <p className="map-pick">
            <Icon name="map" />
            <span>Pilih lokasi lewat peta</span>
            <span className="soon-tag">Segera hadir</span>
          </p>

          <details className="time-filter">
            <summary>Atur tanggal &amp; jam (opsional)</summary>
            <div className="time-filter-fields">
              <div className="field">
                <label htmlFor="date">Tanggal</label>
                <input id="date" name="date" type="date" />
              </div>
              <div className="field">
                <label htmlFor="time">Jam (±2 jam)</label>
                <input id="time" name="time" type="time" />
              </div>
            </div>
          </details>

          {searchError ? <ErrorNotice error={searchError} /> : null}

          <button className="button" type="submit" disabled={searching} aria-busy={searching}>
            {searching ? "Mencari lokasi…" : "Cari perjalanan"}
          </button>
        </form>
      </section>

      <section className="search-body">
        <div className="list-head">
          <h2>Lokasi tersimpan</h2>
          <span className="soon-tag">Contoh</span>
        </div>
        <ul className="place-card">
          {SHORTCUTS.map((place) => (
            <li key={place.title}>
              <button
                type="button"
                className="place-row"
                onClick={() => searchFor(place.query)}
                disabled={searching}
              >
                <span className="place-icon">
                  <Icon name={place.icon} />
                </span>
                <span className="place-text">
                  <strong>{place.title}</strong>
                  <small>{place.subtitle}</small>
                </span>
                <Icon name="chevronRight" />
              </button>
            </li>
          ))}
        </ul>

        {recent.length > 0 ? (
          <>
            <div className="list-head">
              <h2>Pencarian terakhir</h2>
              <button type="button" className="text-button" onClick={clearRecent}>
                Hapus
              </button>
            </div>
            <ul className="place-card">
              {recent.map((item) => (
                <li key={item}>
                  <button
                    type="button"
                    className="place-row"
                    onClick={() => searchFor(item)}
                    disabled={searching}
                  >
                    <span className="place-icon">
                      <Icon name="history" />
                    </span>
                    <span className="place-text">
                      <strong>{item}</strong>
                    </span>
                    <Icon name="chevronRight" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : null}

        <p className="search-hint">Cari nama tempat, gedung, atau alamat tujuan.</p>

        <h2 className="results-title">
          {path === DEFAULT_PATH ? "Perjalanan tersedia" : "Hasil pencarian"}
        </h2>
        {loading ? (
          <p className="muted" role="status">
            Memuat perjalanan…
          </p>
        ) : null}
        {error ? <ErrorNotice error={error} /> : null}
        {data && data.length === 0 ? (
          <div className="result-empty">
            <h3>Belum ada perjalanan</h3>
            <p>Tidak ada perjalanan yang cocok dengan pencarianmu.</p>
          </div>
        ) : null}
        {data?.map((trip) => <TripCard key={trip.trip_id} trip={trip} />)}
      </section>
    </main>
  );
}