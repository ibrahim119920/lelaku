import uuid

from fastapi import APIRouter

from app.core.deps import CurrentUserId, DbSession
from app.risk import service
from app.risk.schemas import TripRiskOut

risk_router = APIRouter(prefix="/trips", tags=["risk"])


@risk_router.get("/{trip_id}/risk", response_model=TripRiskOut)
async def get_trip_risk(trip_id: uuid.UUID, session: DbSession, _: CurrentUserId):
    return await service.get_trip_risk(session, trip_id)
