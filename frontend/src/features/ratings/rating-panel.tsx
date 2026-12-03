"use client";

import { useEffect, useState } from "react";

import { ErrorNotice } from "@/components/ui/error-notice";
import { apiFetch, jsonBody, toApiError, type ApiError } from "@/lib/api/client";
import type { Rating, TripMember } from "@/lib/api/types";
import { ratingTargets } from "@/lib/ratings";

type Props = { tripId: string; members: TripMember[]; meId: string };

const LABEL: Record<number, string> = { 1: "Buruk", 2: "Kurang", 3: "Cukup", 4: "Baik", 5: "Sangat baik" };

/** Driver menilai penumpang; penumpang menilai driver. Diri sendiri tidak ditampilkan. */
export function RatingPanel({ tripId, members, meId }: Props) {
  const targets = ratingTargets(members, meId);
  return (
    <section className="rt">
      <h2>Beri rating</h2>
      <p className="rt-lead">Perjalanan sudah selesai. Nilai anggota yang ikut bersamamu.</p>
      {targets.length === 0 ? <p className="rt-lead">Tidak ada yang bisa dinilai.</p> : null}
      {targets.map((member) => (
        <RatingRow key={member.user_id} tripId={tripId} member={member} meId={meId} />
      ))}
    </section>
  );
}

function RatingRow({ tripId, member, meId }: { tripId: string; member: TripMember; meId: string }) {
  const [score, setScore] = useState(5);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  // Buka ulang halaman: yang sudah pernah dinilai langsung tampil selesai.
  useEffect(() => {
    let cancelled = false;
    apiFetch<Rating[]>(`/users/${member.user_id}/ratings`)
      .then((list) => {
        if (!cancelled && list.some((r) => r.trip_id === tripId && r.rater_id === meId)) setDone(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [tripId, member.user_id, meId]);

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
      const apiErr = toApiError(err);
      // Balapan / data basi: server menolak duplikat → anggap sudah selesai.
      if (apiErr.status === 409) setDone(true);
      else setError(apiErr);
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