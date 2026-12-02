"use client";

import { ErrorNotice, StatusBadge } from "@/components/ui/error-notice";
import type { RiskLevel, TripRisk } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";

export const RISK_LABEL: Record<RiskLevel, string> = {
  low: "Risiko rendah",
  medium: "Risiko sedang",
  high: "Risiko tinggi",
};

const RISK_HINT: Record<RiskLevel, string> = {
  low: "Tidak ada faktor risiko yang menonjol pada perjalanan ini.",
  medium: "Ada beberapa faktor yang perlu kamu perhatikan sebelum bergabung.",
  high: "Pertimbangkan baik-baik sebelum bergabung. Bagikan detail perjalanan ke orang terdekat.",
};

/** Hasil model risiko LL-09 (GET /trips/{id}/risk). */
export function RiskPanel({ tripId }: { tripId: string }) {
  const risk = useApi<TripRisk>(`/trips/${tripId}/risk`);

  return (
    <section className="card stack tight" aria-labelledby="risk-heading">
      <div className="row">
        <h2 id="risk-heading">Perkiraan risiko</h2>
        {risk.data ? (
          <StatusBadge label={RISK_LABEL[risk.data.risk_level]} tone={`risk-${risk.data.risk_level}`} />
        ) : null}
      </div>
      {risk.loading && !risk.data ? <p className="muted">Menghitung risiko…</p> : null}
      {risk.error ? <ErrorNotice error={risk.error} /> : null}
      {risk.data ? (
        <>
          <p>{RISK_HINT[risk.data.risk_level]}</p>
          {risk.data.top_factors.length > 0 ? (
            <ul className="risk-factors">
              {risk.data.top_factors.map((factor) => (
                <li key={factor.feature}>{factor.message}</li>
              ))}
            </ul>
          ) : null}
          <p className="muted">
            Skor {Math.round(risk.data.risk_score * 100)}/100 · perkiraan model machine learning (
            {risk.data.model_version}), bukan jaminan keselamatan.
          </p>
        </>
      ) : null}
    </section>
  );
}
