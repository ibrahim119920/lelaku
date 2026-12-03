"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { ErrorNotice } from "@/components/ui/error-notice";
import Icon from "@/components/ui/icon";
import SkeletonList from "@/components/ui/skeleton-list";
import StateMessage from "@/components/ui/state-message";
import { TripCard } from "@/features/trips/trip-card";
import { geocode } from "@/lib/api/geocode";
import type { SearchedTrip } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { loadHomeLocation } from "@/lib/home-location";

const DEFAULT_PATH = "/trips?limit=50";
const RECENT_KEY = "lelaku_recent_destinations";
const RECENT_MAX = 5;
const HINT = "Cari nama tempat, gedung, atau alamat tujuan.";

// DUGAAN: pesan error geocode untuk "tidak ketemu" memuat salah satu frasa ini.
// Kalau pesan di geocode.ts berbeda, sesuaikan regex ini.
const NOT_FOUND = /tidak ditemukan|belum ditemukan|tidak ada hasil|not found/i;

type RecentStatus = "loading" | "ready" | "error";
type Failure = {
  stage: "origin" | "destination";
  kind: "notfound" | "network";
  query: string;
};

// null = penyimpanan browser tidak bisa diakses
function readRecent(): string[] | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(RECENT_KEY);
  } catch {
    return null;
  }
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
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
  const { data, error, loading, reload } = useApi<SearchedTrip[]>(path);

  const formRef = useRef<HTMLFormElement>(null);
  const destRef = useRef<HTMLInputElement>(null);

  const [destination, setDestination] = useState("");
  const [originDefault] = useState(() =>
    typeof window === "undefined" ? "" : (loadHomeLocation()?.city ?? ""),
  );
  const [recent, setRecent] = useState<string[]>([]);
  const [recentStatus, setRecentStatus] = useState<RecentStatus>("loading");

  const [searched, setSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [formError, setFormError] = useState("");
  const [failure, setFailure] = useState<Failure | null>(null);

  const loadRecent = useCallback(() => {
    const items = readRecent();
    if (items === null) {
      setRecentStatus("error");
      return;
    }
    setRecent(items);
    setRecentStatus("ready");
  }, []);

  useEffect(() => {
    loadRecent();
  }, [loadRecent]);

  function rememberDestination(query: string) {
    const next = [query, ...recent.filter((item) => item.toLowerCase() !== query.toLowerCase())].slice(
      0,
      RECENT_MAX,
    );
    setRecent(next);
    writeRecent(next);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const origin = String(form.get("origin") ?? "").trim();
    const destinationText = String(form.get("destination") ?? "").trim();
    const date = String(form.get("date") ?? "");
    const time = String(form.get("time") ?? "");

    if (time && !date) {
      setFormError("Isi tanggal kalau ingin memfilter jam.");
      return;
    }

    setFormError("");
    setFailure(null);
    setSubmittedQuery(destinationText);
    setSearched(true);
    setSearching(true);
    // Ingat titik asal sebagai isian awal titik jemput saat mengajukan request.
    if (origin) {
      try {
        sessionStorage.setItem("lelaku-last-origin", origin);
      } catch {
        /* abaikan */
      }
    }

    let stage: Failure["stage"] = "origin";
    let query = origin;
    try {
      const params = new URLSearchParams({ limit: "50" });
      // Geocoding berurutan (bukan paralel) agar patuh batas 1 request/detik Nominatim.
      if (origin) {
        const point = await geocode(origin);
        params.set("origin_lat", String(point.lat));
        params.set("origin_lng", String(point.lng));
      }
      if (destinationText) {
        stage = "destination";
        query = destinationText;
        const point = await geocode(destinationText);
        params.set("destination_lat", String(point.lat));
        params.set("destination_lng", String(point.lng));
        rememberDestination(destinationText);
      }
      if (date) params.set("date", date);
      if (date && time) params.set("time", time);
      setPath(`/trips?${params}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      setFailure({ stage, kind: NOT_FOUND.test(message) ? "notfound" : "network", query });
    } finally {
      setSearching(false);
    }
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

  function leaveResults() {
    setSearched(false);
    setFailure(null);
    setFormError("");
    setSubmittedQuery("");
    setDestination("");
    setPath(DEFAULT_PATH);
  }

  function changeKeyword() {
    destRef.current?.focus();
    destRef.current?.select();
  }

  function retrySearch() {
    if (failure) formRef.current?.requestSubmit(); // gagal saat mencari lokasi
    else reload(); // gagal saat memuat perjalanan
  }

  const label = submittedQuery ? `“${submittedQuery}”` : "perjalanan";

  function renderRecent() {
    if (recentStatus === "loading") {
      return (
        <>
          <div className="list-head">
            <h2>Pencarian terakhir</h2>
          </div>
          <div role="status" aria-label="Memuat riwayat pencarian">
            <SkeletonList rows={3} />
          </div>
        </>
      );
    }

    if (recentStatus === "error") {
      return (
        <StateMessage
          tone="error"
          icon="alert"
          title="Lokasi belum bisa dimuat"
          description="Riwayat pencarian gagal dimuat karena penyimpanan browser tidak bisa diakses. Coba lagi."
          action={
            <button type="button" className="button" onClick={loadRecent}>
              Coba lagi
            </button>
          }
          note="Kamu tetap bisa mencari tujuan di atas."
        />
      );
    }

    if (recent.length === 0) {
      return (
        <StateMessage
          icon="map"
          title="Perjalananmu dimulai di sini"
          description="Belum ada lokasi tersimpan atau riwayat pencarian. Cari tujuan pertamamu di atas, atau tentukan titik lewat peta."
          action={
            <button type="button" className="button" disabled>
              Pilih lewat peta
            </button>
          }
          note="Fitur peta segera hadir."
        />
      );
    }

    return (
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
    );
  }

  function renderResults() {
    if (searching || (loading && !failure)) {
      return (
        <>
          <div className="results-head">
            <h2>Mencari {label}…</h2>
            <p>Tunggu sebentar, hasil pencarian sedang dimuat.</p>
          </div>
          <div role="status" aria-label="Memuat hasil pencarian">
            <SkeletonList rows={5} />
          </div>
        </>
      );
    }

    if (failure?.kind === "notfound") {
      const what = failure.stage === "destination" ? "Tujuan" : "Asal";
      return (
        <>
          <div className="results-head">
            <h2>Hasil pencarian</h2>
            <p>0 lokasi ditemukan</p>
          </div>
          <StateMessage
            icon="search"
            title={`${what} belum ditemukan`}
            description={
              <>
                Tidak ada hasil untuk “{failure.query}”.
                <br />
                Coba nama tempat atau alamat lain.
              </>
            }
            action={
              <button type="button" className="button" onClick={changeKeyword}>
                Ubah kata kunci
              </button>
            }
          />
        </>
      );
    }

    if (failure || error) {
      return (
        <>
          <div className="results-head">
            <h2>Hasil pencarian</h2>
            <p>Pencarian untuk {label}</p>
          </div>
          <StateMessage
            tone="error"
            icon="alert"
            title="Pencarian terputus"
            description={
              <>
                Hasil untuk {label} belum bisa dimuat.
                <br />
                Periksa koneksi internetmu,
                <br />
                lalu coba cari kembali.
              </>
            }
            action={
              <button type="button" className="button" onClick={retrySearch}>
                Coba lagi
              </button>
            }
            note="Kata kuncimu tetap tersimpan di atas."
          />
        </>
      );
    }

    if (data && data.length === 0) {
      return (
        <>
          <div className="results-head">
            <h2>Hasil pencarian</h2>
            <p>0 perjalanan ditemukan</p>
          </div>
          <StateMessage
            icon="search"
            title="Belum ada perjalanan"
            description={<>Tidak ada perjalanan yang cocok dengan pencarianmu. Coba ubah tujuan atau waktu.</>}
            action={
              <button type="button" className="button" onClick={changeKeyword}>
                Ubah kata kunci
              </button>
            }
          />
        </>
      );
    }

    if (!data || data.length === 0) return null;
    return (
      <>
        <div className="results-head">
          <h2>Perjalanan serupa</h2>
          <p>{data.length} perjalanan ditemukan</p>
        </div>
        {data.map((trip) => (
          <TripCard
            key={trip.trip_id}
            trip={trip}
            compact
            extra={
              trip.score === null || trip.score === undefined || trip.time_diff_minutes === null ||
                trip.time_diff_minutes === undefined ? undefined : (
                <p className="muted">
                  Kecocokan {Math.round(trip.score * 100)}% · selisih waktu {Math.round(trip.time_diff_minutes)} menit
                </p>
              )
            }
          />
        ))}
      </>
    );
  }

  return (
    <main className="search-page">
      <section className="search-top">
        <div className="search-heading">
          {searched ? (
            <button
              type="button"
              className="icon-button"
              onClick={leaveResults}
              aria-label="Kembali ke pencarian"
            >
              <Icon name="back" />
            </button>
          ) : (
            <Link className="icon-button" href="/" aria-label="Kembali ke beranda">
              <Icon name="back" />
            </Link>
          )}
          <h1>{searched ? "Hasil Pencarian" : "Cari Tujuan"}</h1>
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
              defaultValue={originDefault}
            />
          </label>

          <div className="dest-field">
            <Icon name="search" />
            <input
              ref={destRef}
              name="destination"
              type="text"
              placeholder="Mau pergi ke mana?"
              autoComplete="off"
              enterKeyHint="search"
              aria-label="Tujuan"
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
            />
            {destination ? (
              <button
                type="button"
                className="clear-button"
                aria-label="Hapus kata kunci"
                onClick={() => {
                  setDestination("");
                  destRef.current?.focus();
                }}
              >
                <Icon name="close" size={20} />
              </button>
            ) : null}
          </div>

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

          {formError ? <ErrorNotice error={formError} /> : null}

          <button className="button" type="submit" disabled={searching} aria-busy={searching}>
            {searching ? "Mencari lokasi…" : "Cari perjalanan"}
          </button>
        </form>
      </section>

      <section className="search-body">
        {searched ? (
          renderResults()
        ) : (
          <>
            {renderRecent()}
          </>
        )}
        <p className="search-hint">{HINT}</p>
      </section>
    </main>
  );
}