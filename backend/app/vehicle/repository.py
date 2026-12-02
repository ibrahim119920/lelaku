import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import Vehicle
from app.trip.models import Trip, TripMember, TripMemberStatus, TripStatus

ACTIVE_TRIP_STATUSES = (TripStatus.published, TripStatus.ongoing)


async def get_vehicle(session: AsyncSession, vehicle_id: uuid.UUID, *, for_update: bool = False) -> Vehicle | None:
    stmt = select(Vehicle).where(Vehicle.vehicle_id == vehicle_id)
    if for_update:
        stmt = stmt.with_for_update()
    return (await session.execute(stmt)).scalar_one_or_none()


async def list_vehicles_by_driver(session: AsyncSession, driver_id: uuid.UUID) -> list[Vehicle]:
    stmt = select(Vehicle).where(Vehicle.driver_id == driver_id).order_by(Vehicle.brand, Vehicle.model)
    return list((await session.execute(stmt)).scalars())


async def plate_taken(session: AsyncSession, plate_number: str, *, exclude_id: uuid.UUID | None = None) -> bool:
    stmt = select(Vehicle.vehicle_id).where(Vehicle.plate_number == plate_number)
    if exclude_id is not None:
        stmt = stmt.where(Vehicle.vehicle_id != exclude_id)
    return (await session.execute(stmt)).first() is not None


async def max_committed_seats(session: AsyncSession, vehicle_id: uuid.UUID) -> int:
    """Kursi terbesar yang sedang dipakai trip aktif kendaraan ini (sisa kursi + penumpang aktif)."""
    members = (
        select(func.count(TripMember.trip_member_id))
        .where(TripMember.trip_id == Trip.trip_id, TripMember.status == TripMemberStatus.active.value)
        .scalar_subquery()
    )
    stmt = select(func.coalesce(func.max(Trip.available_seats + members), 0)).where(
        Trip.vehicle_id == vehicle_id, Trip.status.in_(ACTIVE_TRIP_STATUSES)
    )
    return int((await session.execute(stmt)).scalar_one())


async def has_active_trips(session: AsyncSession, vehicle_id: uuid.UUID) -> bool:
    stmt = select(Trip.trip_id).where(Trip.vehicle_id == vehicle_id, Trip.status.in_(ACTIVE_TRIP_STATUSES))
    return (await session.execute(stmt)).first() is not None


async def has_any_trip(session: AsyncSession, vehicle_id: uuid.UUID) -> bool:
    stmt = select(Trip.trip_id).where(Trip.vehicle_id == vehicle_id)
    return (await session.execute(stmt)).first() is not None
