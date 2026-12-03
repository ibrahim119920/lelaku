import uuid
from functools import lru_cache

from fastapi import status
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import DriverProfile, Vehicle
from app.core.config import get_settings
from app.core.exceptions import AppError, NotFoundError
from app.risk.features import TripContext
from app.risk.predictor import ARTIFACT_PATH, RiskPredictor
from app.risk.schemas import RiskFactorOut, RiskProbabilities, TripRiskOut
from app.trip.matching import haversine_km
from app.trip.models import Trip, TripStatus

# Belum ada fitur laporan penumpang; nilai ini diganti hitungan laporan valid setelah fitur itu dibuat.
DRIVER_REPORT_COUNT_PLACEHOLDER = 0


class ModelUnavailableError(AppError):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE


@lru_cache(maxsize=1)
def get_predictor() -> RiskPredictor:
    if not ARTIFACT_PATH.exists():
        raise ModelUnavailableError("Model risiko belum tersedia. Jalankan training di folder ml/.")
    return RiskPredictor.load(ARTIFACT_PATH)


async def _driver_trip_stats(session: AsyncSession, driver_id: uuid.UUID) -> tuple[int, float]:
    """(jumlah trip selesai, rasio trip dibatalkan) dari trip driver yang sudah berakhir."""
    completed = func.sum(case((Trip.status == TripStatus.completed, 1), else_=0))
    cancelled = func.sum(case((Trip.status == TripStatus.cancelled, 1), else_=0))
    row = (
        await session.execute(select(completed, cancelled).where(Trip.driver_id == driver_id))
    ).one()
    done, dropped = int(row[0] or 0), int(row[1] or 0)
    finished = done + dropped
    return done, (dropped / finished if finished else 0.0)


async def build_context(session: AsyncSession, trip: Trip) -> TripContext:
    vehicle = await session.get(Vehicle, trip.vehicle_id)
    profile = await session.get(DriverProfile, trip.driver_id)
    completed, cancel_rate = await _driver_trip_stats(session, trip.driver_id)
    local = trip.departure_time.astimezone(get_settings().tz)
    total_ratings = profile.total_ratings_driver if profile else 0
    return TripContext(
        local_hour=local.hour,
        local_weekday=local.weekday(),
        is_motorcycle=vehicle is not None and vehicle.type == "motorcycle",
        distance_km=haversine_km(trip.origin_lat, trip.origin_lng, trip.destination_lat, trip.destination_lng),
        driver_completed_trips=completed,
        driver_avg_rating=float(profile.avg_rating_driver or 0) if total_ratings else 0.0,
        driver_total_ratings=total_ratings,
        driver_cancel_rate=cancel_rate,
        driver_report_count=DRIVER_REPORT_COUNT_PLACEHOLDER,
    )


async def get_trip_risk(session: AsyncSession, trip_id: uuid.UUID) -> TripRiskOut:
    trip = await session.get(Trip, trip_id)
    if trip is None:
        raise NotFoundError("Trip tidak ditemukan.")
    predictor = get_predictor()
    result = predictor.predict(await build_context(session, trip))
    return TripRiskOut(
        trip_id=trip.trip_id,
        risk_level=result.risk_level,
        risk_score=result.risk_score,
        probabilities=RiskProbabilities(**result.probabilities),
        road_ksi_prob=result.road_ksi_prob,
        top_factors=[RiskFactorOut(**vars(f)) for f in result.top_factors],
        model_version=result.model_version,
    )
