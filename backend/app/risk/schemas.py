import uuid
from typing import Literal

from pydantic import BaseModel, Field


class RiskFactorOut(BaseModel):
    feature: str
    message: str
    impact: float = Field(description="Penurunan skor mentah risiko bila faktor ini dihilangkan; makin besar makin berpengaruh")


class RiskProbabilities(BaseModel):
    low: float
    medium: float
    high: float


class TripRiskOut(BaseModel):
    trip_id: uuid.UUID
    risk_level: Literal["low", "medium", "high"]
    risk_score: float = Field(ge=0, le=1, description="0 = sangat aman, 1 = sangat berisiko")
    probabilities: RiskProbabilities
    road_ksi_prob: float = Field(description="Peluang kecelakaan berakibat berat/fatal menurut road model (STATS19)")
    top_factors: list[RiskFactorOut]
    model_version: str
