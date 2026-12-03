"use client";

import Link from "next/link";
import { useState } from "react";

import { ErrorNotice } from "@/components/ui/error-notice";
import { useApi } from "@/lib/api/use-api";
import { formatDateTime } from "@/lib/format";

type Received = {
  rating_id: string;
  trip_id: string;
  rater_name: string;
  score: number;
  role_context: string;
  trip_departure_time: string;
};

type Mode = "driver" | "passenger";

const CONTEXT: Record<Mode, string> = {
  driver: "passenger_to_driver",
  passenger: "driver_to_passenger",
};

function Stars({ n }: { n: number }) {
  return <span className="rs-stars" aria-label={`${n} dari 5`}>{"★".repeat(n)}<i>{"★".repeat(5 - n)}</i></span>;
}

export default function RatingSummary({ userId, name }: { userId: string; name: string }) {
  const [mode, setMode] = useState<Mode>("driver");
  const ratings = useApi<Received[]>(`/users/${userId}/ratings?role_context=${CONTEXT[mode]}`);

  const list = ratings.data ?? [];
  const total = list.length;
  const avg = total ? list.reduce((sum, r) => sum + r.score, 0) / total : 0;
  const dist = [5, 4, 3, 2, 1].map((s) => ({ s, n: list.filter((r) => r.score === s).length }));
  const recent = [...list]
    .sort((a, b) => new Date(b.trip_departure_time).getTime() - new Date(a.trip_departure_time).getTime())
    .slice(0, 5);

  return (
    <main className="rs">
      <header className="td-top">
        <Link className="td-back" href="/profile" aria-label="Kembali">←</Link>
        <h1>{mode === "driver" ? "Rating driver" : "Rating penumpang"}</h1>
        <span />
      </header>

      <div className="rq-tabs two" role="tablist">
        <button type="button" role="tab" aria-selected={mode === "driver"} className={mode === "driver" ? "on" : ""} onClick={() => setMode("driver")}>Sebagai driver</button>
        <button type="button" role="tab" aria-selected={mode === "passenger"} className={mode === "passenger" ? "on" : ""} onClick={() => setMode("passenger")}>Sebagai penumpang</button>
      </div>

      <p className="rs-cap">RATING YANG DITERIMA</p>
      <h2 className="rs-name">{name}</h2>

      {ratings.loading && !ratings.data ? <p className="rq-load">Memuat rating…</p> : null}
      {ratings.error ? <ErrorNotice error={ratings.error} /> : null}

      {ratings.data && total === 0 ? (
        <div className="rq-empty">
          <strong>Belum ada rating</strong>
          <p>Rating muncul setelah perjalanan selesai dan dinilai.</p>
        </div>
      ) : null}

      {total > 0 ? (
        <>
          <section className="rs-card">
            <div className="rs-top">
              <strong className="rs-avg">{avg.toFixed(1).replace(".", ",")}</strong>
              <div>
                <Stars n={Math.round(avg)} />
                <small>dari {total} penilaian</small>
              </div>
            </div>
            {dist.map(({ s, n }) => (
              <div className="rs-bar" key={s}>
                <span>{s} ★</span>
                <div><b style={{ width: `${(n / total) * 100}%` }} /></div>
                <span>{n}</span>
              </div>
            ))}
          </section>

          <div className="rs-head"><h2>Rating terbaru</h2><small>{recent.length} terbaru</small></div>
          {recent.map((r) => (
            <article className="rs-item" key={r.rating_id}>
              <div className="rq-row">
                <strong>{r.rater_name}</strong>
                <small>{formatDateTime(r.trip_departure_time)}</small>
              </div>
              <Stars n={r.score} />
            </article>
          ))}
        </>
      ) : null}

      <Link className="td-btn primary" href="/profile">Kembali ke profil</Link>
      <small className="rs-foot">Rating diperbarui setelah perjalanan selesai.</small>
    </main>
  );
}