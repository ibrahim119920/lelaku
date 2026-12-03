"""Data untuk peta trip dan saran titik jemput (dipakai frontend untuk Leaflet/OSM)."""

import uuid
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, ForbiddenError
from app.trip import geometry
from app.trip import repository as repo
from app.trip.models import RideRequestStatus, TripLocation, TripStatus
from app.trip.schemas import (
    DriverLocationOut,
    LatLng,
    LiveLocationsOut,
    LocationUpdate,
    MapBounds,
    MapPickupOut,
    ParticipantLocationOut,
    PickupOptionOut,
    PickupSuggestionOut,
    TripMapOut,
)
from app.trip.service import get_trip_or_404, is_trip_participant

# Update lebih cepat dari ini dianggap duplikat GPS dan tidak ditulis ulang.
MIN_UPDATE_INTERVAL_SECONDS = 3

_VISIBLE_STATUSES = {RideRequestStatus.pending.value, RideRequestStatus.accepted.value}


def _option(candidate: geometry.PickupCandidate) -> PickupOptionOut:
    return PickupOptionOut(
        kind=candidate.kind,
        # 6 desimal (~0,1 m) cukup untuk peta dan menjaga respons tetap rapi.
        location=LatLng(lat=round(candidate.location.lat, 6), lng=round(candidate.location.lng, 6)),
        walk_km=candidate.walk_km,
        driver_detour_km=candidate.driver_detour_km,
        along_route_km=candidate.along_route_km,
        acceptable=candidate.acceptable,
    )


async def get_trip_map(session: AsyncSession, viewer_id: uuid.UUID, trip_id: uuid.UUID) -> TripMapOut:
    """Rute trip plus titik jemput yang boleh dilihat pemanggil.

    Driver melihat titik jemput semua request aktif (pending/accepted). Pengguna lain hanya melihat
    titik jemput miliknya sendiri; lokasi penumpang lain tidak dibagikan.
    """
    trip = await get_trip_or_404(session, trip_id)
    is_driver = trip.driver_id == viewer_id

    pickups = [
        MapPickupOut(
            request_id=ride_request.request_id,
            requester_id=ride_request.requester_id,
            requester_name=requester.name,
            status=ride_request.status,
            pickup=ride_request.pickup,
            location=(
                None
                if ride_request.pickup_lat is None or ride_request.pickup_lng is None
                else LatLng(lat=ride_request.pickup_lat, lng=ride_request.pickup_lng)
            ),
            is_mine=ride_request.requester_id == viewer_id,
        )
        for ride_request, requester in await repo.list_requests_for_trip(session, trip_id)
        if ride_request.status in _VISIBLE_STATUSES and (is_driver or ride_request.requester_id == viewer_id)
    ]

    lats = [trip.origin_lat, trip.destination_lat] + [p.location.lat for p in pickups if p.location]
    lngs = [trip.origin_lng, trip.destination_lng] + [p.location.lng for p in pickups if p.location]
    origin = geometry.Point(trip.origin_lat, trip.origin_lng)
    destination = geometry.Point(trip.destination_lat, trip.destination_lng)

    return TripMapOut(
        trip_id=trip.trip_id,
        status=trip.status,
        origin=LatLng(lat=origin.lat, lng=origin.lng),
        destination=LatLng(lat=destination.lat, lng=destination.lng),
        route_distance_km=round(geometry.route_length_km(origin, destination), 3),
        bounds=MapBounds(min_lat=min(lats), max_lat=max(lats), min_lng=min(lngs), max_lng=max(lngs)),
        pickups=pickups,
    )


async def suggest_pickup(
    session: AsyncSession, user_id: uuid.UUID, trip_id: uuid.UUID, lat: float, lng: float
) -> PickupSuggestionOut:
    """Saran titik jemput dari lokasi penumpang saat ini (heuristik garis lurus, lihat geometry.py)."""
    trip = await get_trip_or_404(session, trip_id)
    if trip.driver_id == user_id:
        raise ForbiddenError("Driver tidak bisa meminta saran titik jemput untuk trip miliknya sendiri.")
    if trip.status != TripStatus.published:
        raise ConflictError("Trip sudah tidak menerima permintaan bergabung.")

    plan = geometry.plan_pickup(
        geometry.Point(trip.origin_lat, trip.origin_lng),
        geometry.Point(trip.destination_lat, trip.destination_lng),
        geometry.Point(lat, lng),
    )
    return PickupSuggestionOut(
        trip_id=trip.trip_id,
        passenger_location=LatLng(lat=lat, lng=lng),
        route_distance_km=plan.route_distance_km,
        distance_to_route_km=plan.distance_to_route_km,
        max_walk_km=geometry.MAX_WALK_KM,
        max_driver_detour_km=geometry.MAX_DRIVER_DETOUR_KM,
        recommended=_option(plan.recommended),
        alternatives=[_option(option) for option in plan.alternatives],
    )


def _tz_aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


async def share_live_location(
    session: AsyncSession, user_id: uuid.UUID, trip_id: uuid.UUID, data: LocationUpdate
) -> DriverLocationOut:
    """Simpan posisi live peserta (driver maupun penumpang yang diterima). Hanya saat trip ongoing."""
    trip = await get_trip_or_404(session, trip_id)
    if not await is_trip_participant(session, trip, user_id):
        raise ForbiddenError("Lokasi live hanya untuk driver dan peserta yang sudah diterima di trip ini.")
    if trip.status != TripStatus.ongoing:
        raise ConflictError("Lokasi live hanya dibagikan selama trip berlangsung.")
    now = datetime.now(timezone.utc)
    existing = await repo.get_live_location(session, trip_id, user_id)
    if existing is not None:
        recorded = _tz_aware(existing.recorded_at)
        if (now - recorded).total_seconds() < MIN_UPDATE_INTERVAL_SECONDS:
            return DriverLocationOut(
                lat=existing.lat, lng=existing.lng, accuracy_m=existing.accuracy_m, recorded_at=recorded
            )
        existing.lat = data.lat
        existing.lng = data.lng
        existing.accuracy_m = data.accuracy_m
        existing.recorded_at = now
        await session.commit()
        return DriverLocationOut(lat=data.lat, lng=data.lng, accuracy_m=data.accuracy_m, recorded_at=now)
    location = TripLocation(
        trip_id=trip_id, user_id=user_id, lat=data.lat, lng=data.lng, accuracy_m=data.accuracy_m, recorded_at=now
    )
    session.add(location)
    await session.commit()
    return DriverLocationOut(lat=data.lat, lng=data.lng, accuracy_m=data.accuracy_m, recorded_at=now)


async def get_live_locations(session: AsyncSession, viewer_id: uuid.UUID, trip_id: uuid.UUID) -> LiveLocationsOut:
    """Posisi live driver + peserta lain untuk peserta trip. Hanya selama ongoing."""
    trip = await get_trip_or_404(session, trip_id)
    if not await is_trip_participant(session, trip, viewer_id):
        raise ForbiddenError("Lokasi live hanya untuk driver dan peserta yang sudah diterima di trip ini.")
    if trip.status != TripStatus.ongoing:
        raise ConflictError("Lokasi live hanya tersedia selama trip berlangsung.")
    rows = await repo.list_live_locations(session, trip_id)
    driver = None
    participants: list[ParticipantLocationOut] = []
    for row in rows:
        recorded = _tz_aware(row.recorded_at)
        if row.user_id == trip.driver_id:
            driver = DriverLocationOut(lat=row.lat, lng=row.lng, accuracy_m=row.accuracy_m, recorded_at=recorded)
        else:
            participants.append(
                ParticipantLocationOut(
                    user_id=row.user_id,
                    lat=row.lat,
                    lng=row.lng,
                    accuracy_m=row.accuracy_m,
                    recorded_at=recorded,
                )
            )
    return LiveLocationsOut(trip_id=trip.trip_id, status=trip.status, driver=driver, participants=participants)
