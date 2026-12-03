"""Memuat artefak model risiko (joblib) dan menghasilkan prediksi + faktor penjelas.

Dipakai oleh endpoint `GET /trips/{trip_id}/risk` dan oleh pipeline training di `ml/`
(untuk mengecek artefak yang baru disimpan).
"""

from dataclasses import dataclass
from pathlib import Path

import joblib
import numpy as np

from app.risk.features import FACTOR_MESSAGES, RISK_FEATURES, RISK_LEVELS, ROAD_FEATURES, TripContext

ARTIFACT_PATH = Path(__file__).resolve().parent / "artifacts" / "lelaku-risk.joblib"

# Bobot skor 0..1 dari probabilitas kelas: low = 0, medium = 0.5, high = 1.
LEVEL_WEIGHTS = np.array([0.0, 0.5, 1.0])
# Kekuatan risiko untuk penjelasan = skor mentah kelas high − skor mentah kelas low.
RAW_WEIGHTS = np.array([-1.0, 0.0, 1.0])
# Faktor dengan dampak di bawah ini dianggap tidak berarti dan tidak ditampilkan.
MIN_FACTOR_IMPACT = 0.25
MAX_FACTORS = 3
# Cadangan bila model tidak punya decision_function: log-odds risk_score dengan peredam.
_EPS = 1e-3


@dataclass(frozen=True)
class RiskFactor:
    feature: str
    message: str
    # Penurunan skor mentah risiko (high − low) bila fitur ini diganti nilai pembanding "aman".
    # Dipakai skor mentah (bukan risk_score) supaya tetap peka saat probabilitas sudah mendekati 0/1.
    impact: float


@dataclass(frozen=True)
class RiskPrediction:
    risk_level: str
    risk_score: float
    probabilities: dict[str, float]
    road_ksi_prob: float
    top_factors: list[RiskFactor]
    model_version: str


class RiskPredictor:
    def __init__(self, artifact: dict):
        if tuple(artifact["road_features"]) != ROAD_FEATURES or tuple(artifact["risk_features"]) != RISK_FEATURES:
            raise ValueError("Fitur artefak model tidak cocok dengan app/risk/features.py; latih ulang model.")
        self.road_model = artifact["road_model"]
        self.risk_model = artifact["risk_model"]
        self.reference: dict[str, float] = artifact["reference"]
        self.model_version: str = artifact["model_version"]

    @classmethod
    def load(cls, path: Path = ARTIFACT_PATH) -> "RiskPredictor":
        return cls(joblib.load(path))

    def road_ksi_prob(self, context: TripContext) -> float:
        return float(self.road_model.predict_proba(np.array([context.road_row()]))[0, 1])

    def _scores(self, rows: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        proba = self.risk_model.predict_proba(rows)
        score = proba @ LEVEL_WEIGHTS
        if hasattr(self.risk_model, "decision_function"):
            # Skor mentah (high − low) tidak jenuh, jadi tetap membedakan faktor walau probabilitas ~100%.
            strength = self.risk_model.decision_function(rows) @ RAW_WEIGHTS
        else:
            strength = np.log(score + _EPS) - np.log(1 - score + _EPS)
        return proba, score, strength

    def predict(self, context: TripContext) -> RiskPrediction:
        road_prob = self.road_ksi_prob(context)
        row = np.array(context.risk_row(road_prob))

        # Baris 0 = trip asli; baris berikutnya = trip yang satu fiturnya diganti nilai pembanding.
        perturbed = [row]
        for index, name in enumerate(RISK_FEATURES):
            variant = row.copy()
            variant[index] = self.reference[name]
            perturbed.append(variant)
        proba, scores, logits = self._scores(np.vstack(perturbed))

        base_score = float(scores[0])
        factors = sorted(
            (
                RiskFactor(feature=name, message=FACTOR_MESSAGES[name], impact=round(float(logits[0] - logit), 3))
                for name, logit in zip(RISK_FEATURES, logits[1:])
            ),
            key=lambda factor: factor.impact,
            reverse=True,
        )
        risk_level = RISK_LEVELS[int(np.argmax(proba[0]))]
        if risk_level == "low":
            factors = []  # trip berisiko rendah tidak perlu "penyebab"; menghindari faktor dari noise kecil
        return RiskPrediction(
            risk_level=risk_level,
            risk_score=round(base_score, 3),
            probabilities={level: round(float(p), 3) for level, p in zip(RISK_LEVELS, proba[0])},
            road_ksi_prob=round(road_prob, 4),
            top_factors=[f for f in factors if f.impact >= MIN_FACTOR_IMPACT][:MAX_FACTORS],
            model_version=self.model_version,
        )
