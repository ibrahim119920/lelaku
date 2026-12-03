"use client";

import { useState } from "react";

import { ErrorNotice } from "@/components/ui/error-notice";
import { apiFetch, jsonBody, toApiError, type ApiError } from "@/lib/api/client";
import type { Rating, TripMember } from "@/lib/api/types";

type Props = { tripId: string; members: TripMember[] };

const LABEL: Record<number, string> = { 1: "Buruk", 2: "Kurang", 3: "Cukup", 4: "Baik", 5: "Sangat baik" };

/**
 * Rating dua arah (FR-15). Frontend belum punya user_id sendiri, jadi role_context
 * diturunkan dari peran penerima; server yang memvalidasi apakah pasangan ini sah
 * (mis. merating diri sendiri ditolak 400).
 */
export function RatingPanel({ tripId, members }: Props) {
  return (
    <section className="rt">
      <h2>Beri rating</h2>
      <p className="rt-lead">Perjalanan sudah selesai. Nilai anggota yang ikut bersamamu.</p>
      {members.map((member) => (
        <RatingRow key={member.user_id} tripId={tripId} member={member} />
      ))}
    </section>
  );
}

function RatingRow({ tripId, member }: { tripId: string; member: TripMember }) {
  const [score, setScore] = useState(5);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch<Rating>(
        `/trips/${tripId}/ratings`,
        jsonBody({
          rated_user_id: member.user_id,
          role_context: member.role === "driver" ? "passenger_to_driver" : "driver_to_passenger",
          score,
        }),
      );
      setDone(true);
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rt-card">
      <div className="rt-who">
        <strong>{member.name}</strong>
        <small>{member.role === "driver" ? "Driver" : "Penumpang"}</small>
      </div>

      {done ? (
        <p className="rt-done">✓ Rating terkirim. Terima kasih!</p>
      ) : (
        <>
          <p className="rt-q">Bagaimana perjalananmu?</p>
          <div className="rt-stars" role="radiogroup" aria-label={`Skor untuk ${member.name}`}>
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={score === value}
                aria-label={`${value} bintang`}
                className={value <= score ? "on" : ""}
                onClick={() => setScore(value)}
              >
                ★
              </button>
            ))}
          </div>
          <p className="rt-score">{score}/5 • {LABEL[score]}</p>
          <button className="rt-submit" type="button" disabled={busy} onClick={submit}>
            {busy ? "Mengirim…" : "Kirim rating"}
          </button>
          <small className="rt-foot">Ratingmu membantu perjalanan jadi lebih baik.</small>
        </>
      )}
      {error ? <ErrorNotice error={error} /> : null}
    </div>
  );
}