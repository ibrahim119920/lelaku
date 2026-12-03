import uuid
from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import Vehicle
from app.core.config import get_settings
from app.core.exceptions import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from app.trip import matching
from app.trip import repository as repo
from app.trip.models import (
    Rating,
    RatingRoleContext,
    RideRequest,
    RideRequestStatus,
    Trip,
    TripMember,
    TripMemberStatus,
    TripStatus,
)
from app.trip.schemas import (
    DriverInfo,
    JoinedTripOut,
    MyRideRequestOut,
    RatingCreate,
    RatingOut,
    ReceivedRatingOut,
    RecommendedTripOut,
    RequesterInfo,
    RideRequestCreate,
    RideRequestOut,
    RideRequestWithRequesterOut,
    SearchTripOut,
    TripCreate,
    TripDetailOut,
    TripMemberOut,
    TripOut,
    TripUpdate,
    VehicleInfo,
)

# ---------- Trip ----------

# Transisi manual oleh driver; tidak bisa lompat atau mundur.
ALLOWED_STATUS_TRANSITIONS: dict[TripStatus, set[TripStatus]] = {
    TripStatus.published: {TripStatus.ongoing, TripStatus.cancelled},
    TripStatus.ongoing: {TripStatus.completed, TripStatus.cancelled},
    TripStatus.completed: set(),
    TripStatus.cancelled: set(),
}


async def get_trip_or_404(session: AsyncSession, trip_id: uuid.UUID, *, for_update: bool = False) -> Trip:
    trip = await repo.get_trip(session, trip_id, for_update=for_update)
    if trip is None:
        raise NotFoundError("Trip tidak ditemukan.")
    return trip


async def _get_own_vehicle(session: AsyncSession, user_id: uuid.UUID, vehicle_id: uuid.UUID) -> Vehicle:
    vehicle = await repo.get_vehicle(session, vehicle_id, for_update=True)
    if vehicle is None:
        raise NotFoundError("Kendaraan tidak ditemukan.")
    if vehicle.driver_id != user_id:
        raise ForbiddenError("Kendaraan ini bukan milikmu.")
    return vehicle


async def create_trip(session: AsyncSession, user_id: uuid.UUID, data: TripCreate) -> TripOut:
    profile = await repo.get_driver_profile(session, user_id)
    if profile is None or profile.verification_status != "verified":
        raise ForbiddenError("Hanya driver terverifikasi yang bisa mempublikasikan trip.")

    vehicle = await _get_own_vehicle(session, user_id, data.vehicle_id)
    if data.available_seats > vehicle.capacity:
        raise BadRequestError(f"available_seats melebihi kapasitas kendaraan ({vehicle.capacity}).")
    if data.departure_time <= datetime.now(UTC):
        raise BadRequestError("departure_time harus di masa depan.")

    trip = Trip(
        driver_id=user_id,
        vehicle_id=vehicle.vehicle_id,
        origin_lat=data.origin.lat,
        origin_lng=data.origin.lng,
        origin_label=data.origin_label,
        origin_subtitle=data.origin_subtitle,
        destination_lat=data.destination.lat,
        destination_lng=data.destination.lng,
        destination_label=data.destination_label,
        destination_subtitle=data.destination_subtitle,
        departure_time=data.departure_time,
        available_seats=data.available_seats,
        status=TripStatus.published,
        cost_per_seat=data.cost_per_seat,
        estimated_total_cost=data.cost_per_seat * data.available_seats,
    )
    repo.add_trip(session, trip)
    await session.commit()
    return TripOut.from_model(trip)


def _search_window(on_date: date | None, at_time: time | None) -> tuple[datetime | None, datetime | None]:
    if at_time is not None and on_date is None:
        raise BadRequestError("Parameter time harus disertai date.")
    if on_date is None:
        return None, None
    tz = get_settings().tz
    if at_time is None:
        start = datetime.combine(on_date, time.min, tzinfo=tz)
        return start, start + timedelta(days=1) - timedelta(microseconds=1)
    return matching.time_window(datetime.combine(on_date, at_time, tzinfo=tz))


def _point_pair(lat: float | None, lng: float | None, name: str) -> tuple[float, float] | None:
    if (lat is None) != (lng is None):
        raise BadRequestError(f"{name}_lat dan {name}_lng harus diisi bersamaan.")
    return None if lat is None else (lat, lng)


async def search_trips(
    session: AsyncSession,
    *,
    origin_lat: float | None,
    origin_lng: float | None,
    destination_lat: float | None,
    destination_lng: float | None,
    on_date: date | None,
    at_time: time | None,
    limit: int,
    offset: int,
) -> list[SearchTripOut]:
    origin = _point_pair(origin_lat, origin_lng, "origin")
    destination = _point_pair(destination_lat, destination_lng, "destination")
    departure_from, departure_to = _search_window(on_date, at_time)
    radius = matching.MATCH_DISTANCE_THRESHOLD_KM

    # Waktu acuan kueri untuk skor: hanya bila tanggal DAN jam diisi.
    query_time: datetime | None = None
    if on_date is not None and at_time is not None:
        query_time = datetime.combine(on_date, at_time, tzinfo=get_settings().tz)

    candidates = await repo.find_trip_candidates(
        session,
        status=TripStatus.published,
        departure_from=departure_from,
        departure_to=departure_to,
        origin_box=matching.bounding_box(*origin, radius) if origin else None,
        destination_box=matching.bounding_box(*destination, radius) if destination else None,
    )
    scored: list[SearchTripOut] = []
    for trip in candidates:
        origin_km = matching.haversine_km(*origin, trip.origin_lat, trip.origin_lng) if origin else None
        destination_km = (
            matching.haversine_km(*destination, trip.destination_lat, trip.destination_lng)
            if destination
            else None
        )
        if origin_km is not None and origin_km > radius:
            continue
        if destination_km is not None and destination_km > radius:
            continue
        diff = trip.departure_time - query_time if query_time is not None else None
        scored.append(
            SearchTripOut(
                **TripOut.from_model(trip).model_dump(),
                origin_distance_km=round(origin_km, 3) if origin_km is not None else None,
                destination_distance_km=round(destination_km, 3) if destination_km is not None else None,
                time_diff_minutes=round(abs(diff).total_seconds() / 60, 1) if diff is not None else None,
                score=matching.match_query(origin_km, destination_km, diff),
            )
        )
    # Kecocokan tertinggi dulu; tanpa skor (tanpa filter) ikut di belakang.
    scored.sort(key=lambda r: (r.score is None, -(r.score or 0)))
    return scored[offset : offset + limit]


async def recommend_trips(
    session: AsyncSession, user_id: uuid.UUID, trip_id: uuid.UUID
) -> list[RecommendedTripOut]:
    ref = await get_trip_or_404(session, trip_id)
    radius = matching.MATCH_DISTANCE_THRESHOLD_KM
    departure_from, departure_to = matching.time_window(ref.departure_time)

    candidates = await repo.find_trip_candidates(
        session,
        status=TripStatus.published,
        departure_from=departure_from,
        departure_to=departure_to,
        origin_box=matching.bounding_box(ref.origin_lat, ref.origin_lng, radius),
        destination_box=matching.bounding_box(ref.destination_lat, ref.destination_lng, radius),
        exclude_trip_id=ref.trip_id,
        exclude_driver_id=user_id,
    )

    recommendations: list[RecommendedTripOut] = []
    for trip in candidates:
        origin_km = matching.haversine_km(ref.origin_lat, ref.origin_lng, trip.origin_lat, trip.origin_lng)
        destination_km = matching.haversine_km(
            ref.destination_lat, ref.destination_lng, trip.destination_lat, trip.destination_lng
        )
        if origin_km > radius or destination_km > radius:
            continue
        time_diff = trip.departure_time - ref.departure_time
        recommendations.append(
            RecommendedTripOut(
                trip=TripOut.from_model(trip),
                origin_distance_km=round(origin_km, 3),
                destination_distance_km=round(destination_km, 3),
                time_diff_minutes=round(abs(time_diff).total_seconds() / 60, 1),
                score=matching.match_score(origin_km, destination_km, time_diff),
            )
        )
    recommendations.sort(key=lambda r: r.score, reverse=True)
    return recommendations


async def get_trip_detail(session: AsyncSession, trip_id: uuid.UUID) -> TripDetailOut:
    row = await repo.get_trip_detail(session, trip_id)
    if row is None:
        raise NotFoundError("Trip tidak ditemukan.")
    trip, driver, profile, vehicle = row
    return TripDetailOut(
        **TripOut.from_model(trip).model_dump(),
        driver=DriverInfo(
            user_id=driver.user_id,
            name=driver.name,
            profile_photo=driver.profile_photo,
            avg_rating_driver=(
                profile.avg_rating_driver
                if profile is not None and profile.avg_rating_driver is not None
                else 0
            ),
            total_ratings_driver=profile.total_ratings_driver if profile else 0,
        ),
        vehicle=VehicleInfo.model_validate(vehicle),
    )


async def list_my_published_trips(session: AsyncSession, user_id: uuid.UUID) -> list[TripOut]:
    return [TripOut.from_model(trip) for trip in await repo.list_trips_by_driver(session, user_id)]


async def list_my_joined_trips(session: AsyncSession, user_id: uuid.UUID) -> list[JoinedTripOut]:
    return [
        JoinedTripOut(**TripOut.from_model(trip).model_dump(), member_status=member_status)
        for trip, member_status in await repo.list_joined_trips(session, user_id)
    ]


# Field yang menyangkut kesepakatan dengan penumpang; dikunci setelah ada penumpang diterima.
_LOCKED_AFTER_ACCEPT = {
    "vehicle_id",
    "origin",
    "destination",
    "origin_label",
    "origin_subtitle",
    "destination_label",
    "destination_subtitle",
    "departure_time",
    "cost_per_seat",
}


async def update_trip(session: AsyncSession, user_id: uuid.UUID, trip_id: uuid.UUID, data: TripUpdate) -> TripOut:
    changes = data.model_dump(exclude_none=True)
    if not changes:
        raise BadRequestError("Tidak ada data yang diubah.")

    # Kunci trip supaya edit kursi tidak balapan dengan accept request.
    trip = await get_trip_or_404(session, trip_id, for_update=True)
    if trip.driver_id != user_id:
        raise ForbiddenError("Hanya driver pemilik trip yang bisa mengubah trip.")
    if trip.status != TripStatus.published:
        raise ConflictError("Trip hanya bisa diubah selama berstatus published.")

    members = await repo.count_active_members(session, trip.trip_id)
    if members > 0 and _LOCKED_AFTER_ACCEPT & changes.keys():
        raise ConflictError(
            "Sudah ada penumpang yang diterima: rute, waktu, kendaraan, dan biaya tidak bisa diubah. "
            "Kamu masih bisa mengubah jumlah kursi atau membatalkan perjalanan."
        )
    if data.departure_time is not None and data.departure_time <= datetime.now(UTC):
        raise BadRequestError("departure_time harus di masa depan.")

    vehicle = await _get_own_vehicle(session, user_id, data.vehicle_id or trip.vehicle_id)
    seats = trip.available_seats if data.available_seats is None else data.available_seats
    if seats + members > vehicle.capacity:
        raise BadRequestError(
            f"Jumlah kursi ({seats} tersisa + {members} penumpang) melebihi kapasitas kendaraan ({vehicle.capacity})."
        )
    if seats + members == 0:
        raise BadRequestError("available_seats minimal 1 selama belum ada penumpang.")

    if data.vehicle_id is not None:
        trip.vehicle_id = vehicle.vehicle_id
    if data.origin is not None:
        trip.origin_lat, trip.origin_lng = data.origin.lat, data.origin.lng
        # Label ikut diganti: label lama bisa menunjuk lokasi yang sudah tidak berlaku.
        trip.origin_label = data.origin_label
        trip.origin_subtitle = data.origin_subtitle
    elif data.origin_label is not None or data.origin_subtitle is not None:
        trip.origin_label = data.origin_label
        trip.origin_subtitle = data.origin_subtitle
    if data.destination is not None:
        trip.destination_lat, trip.destination_lng = data.destination.lat, data.destination.lng
        trip.destination_label = data.destination_label
        trip.destination_subtitle = data.destination_subtitle
    elif data.destination_label is not None or data.destination_subtitle is not None:
        trip.destination_label = data.destination_label
        trip.destination_subtitle = data.destination_subtitle
    if data.departure_time is not None:
        trip.departure_time = data.departure_time
    if data.cost_per_seat is not None:
        trip.cost_per_seat = data.cost_per_seat
    trip.available_seats = seats
    # Total dihitung dari seluruh kursi trip (sisa + yang sudah terisi); saat publish sama dengan cost × seats.
    trip.estimated_total_cost = trip.cost_per_seat * (seats + members)

    await session.commit()
    return TripOut.from_model(trip)


async def update_trip_status(
    session: AsyncSession, user_id: uuid.UUID, trip_id: uuid.UUID, new_status: TripStatus
) -> TripOut:
    trip = await get_trip_or_404(session, trip_id, for_update=True)
    if trip.driver_id != user_id:
        raise ForbiddenError("Hanya driver pemilik trip yang bisa mengubah status.")
    if new_status not in ALLOWED_STATUS_TRANSITIONS[trip.status]:
        raise ConflictError(f"Transisi status dari '{trip.status.value}' ke '{new_status.value}' tidak diizinkan.")

    trip.status = new_status
    if new_status in {TripStatus.ongoing, TripStatus.cancelled}:
        # Request pending tidak bisa diproses lagi setelah trip berjalan atau batal.
        await repo.cancel_pending_requests(session, trip.trip_id)
    if new_status == TripStatus.cancelled:
        await repo.cancel_trip_members(session, trip.trip_id)
    if new_status in {TripStatus.completed, TripStatus.cancelled}:
        # Lokasi live tidak disimpan sebagai riwayat; hapus saat trip berakhir.
        await repo.delete_trip_locations(session, trip.trip_id)
    await session.commit()
    return TripOut.from_model(trip)


# ---------- Riderequest ----------


async def create_ride_request(
    session: AsyncSession, user_id: uuid.UUID, trip_id: uuid.UUID, data: RideRequestCreate
) -> RideRequestOut:
    # Kunci trip agar request tidak masuk bersamaan dengan trip dimulai/dibatalkan.
    trip = await get_trip_or_404(session, trip_id, for_update=True)
    if trip.driver_id == user_id:
        raise ForbiddenError("Driver tidak bisa mengajukan request ke trip miliknya sendiri.")
    if trip.status != TripStatus.published:
        raise ConflictError("Trip sudah tidak menerima permintaan bergabung.")
    if trip.available_seats <= 0:
        raise ConflictError("Kursi trip sudah penuh.")
    if await repo.get_active_request(session, trip_id, user_id) is not None:
        raise ConflictError("Kamu sudah punya request yang masih pending atau sudah diterima di trip ini.")

    location = data.pickup_location
    # Tanpa teks, pakai koordinat sebagai teks supaya kolom pickup tetap terisi dan bisa dibaca driver.
    pickup_text = data.pickup if data.pickup is not None else f"{location.lat:.5f},{location.lng:.5f}"
    ride_request = RideRequest(
        trip_id=trip_id,
        requester_id=user_id,
        pickup=pickup_text,
        pickup_lat=location.lat if location else None,
        pickup_lng=location.lng if location else None,
    )
    repo.add(session, ride_request)
    try:
        await session.commit()
    except IntegrityError:
        # Dua request bersamaan dari user yang sama: ditangkap partial unique index.
        await session.rollback()
        raise ConflictError("Kamu sudah punya request yang masih pending atau sudah diterima di trip ini.")
    await session.refresh(ride_request)
    return RideRequestOut.model_validate(ride_request)


async def _get_own_trip(session: AsyncSession, user_id: uuid.UUID, trip_id: uuid.UUID, *, for_update: bool = False) -> Trip:
    trip = await get_trip_or_404(session, trip_id, for_update=for_update)
    if trip.driver_id != user_id:
        raise ForbiddenError("Hanya driver pemilik trip yang bisa mengakses request trip ini.")
    return trip


async def list_ride_requests(
    session: AsyncSession, user_id: uuid.UUID, trip_id: uuid.UUID, status: RideRequestStatus | None
) -> list[RideRequestWithRequesterOut]:
    await _get_own_trip(session, user_id, trip_id)
    return [
        RideRequestWithRequesterOut(
            **RideRequestOut.model_validate(ride_request).model_dump(),
            requester=RequesterInfo(
                user_id=requester.user_id,
                name=requester.name,
                profile_photo=requester.profile_photo,
                avg_rating=requester.avg_rating if requester.avg_rating is not None else 0,
                total_ratings=requester.total_ratings,
            ),
        )
        for ride_request, requester in await repo.list_requests_for_trip(session, trip_id, status)
    ]


async def list_my_ride_requests(
    session: AsyncSession, user_id: uuid.UUID, status: RideRequestStatus | None
) -> list[MyRideRequestOut]:
    return [
        MyRideRequestOut(
            **RideRequestOut.model_validate(ride_request).model_dump(),
            trip=TripOut.from_model(trip),
        )
        for ride_request, trip in await repo.list_requests_by_requester(session, user_id, status)
    ]


async def cancel_ride_request(
    session: AsyncSession, user_id: uuid.UUID, trip_id: uuid.UUID, request_id: uuid.UUID
) -> RideRequestOut:
    # Kunci trip lebih dulu agar urutan lock sama dengan accept/reject.
    await get_trip_or_404(session, trip_id, for_update=True)
    ride_request = await repo.get_request(session, trip_id, request_id, for_update=True)
    if ride_request is None:
        raise NotFoundError("Request tidak ditemukan di trip ini.")
    if ride_request.requester_id != user_id:
        raise ForbiddenError("Hanya pemilik request yang bisa membatalkan request.")
    if ride_request.status != RideRequestStatus.pending.value:
        raise ConflictError(f"Request tidak bisa dibatalkan (status: {ride_request.status}).")

    ride_request.status = RideRequestStatus.cancelled.value
    await session.commit()
    return RideRequestOut.model_validate(ride_request)


async def decide_ride_request(
    session: AsyncSession,
    user_id: uuid.UUID,
    trip_id: uuid.UUID,
    request_id: uuid.UUID,
    decision: RideRequestStatus,
) -> RideRequestOut:
    # Kunci baris trip supaya dua accept bersamaan tidak membuat available_seats negatif.
    trip = await _get_own_trip(session, user_id, trip_id, for_update=True)
    ride_request = await repo.get_request(session, trip_id, request_id, for_update=True)
    if ride_request is None:
        raise NotFoundError("Request tidak ditemukan di trip ini.")
    if ride_request.status != RideRequestStatus.pending.value:
        raise ConflictError(f"Request sudah diproses (status: {ride_request.status}).")

    if decision == RideRequestStatus.accepted:
        if trip.status != TripStatus.published:
            raise ConflictError("Request hanya bisa diterima selama trip berstatus published.")
        if trip.available_seats <= 0:
            raise ConflictError("Kursi trip sudah habis, request tidak bisa diterima.")
        trip.available_seats -= 1
        repo.add(
            session,
            TripMember(
                trip_id=trip_id,
                user_id=ride_request.requester_id,
                ride_request_id=ride_request.request_id,
                status=TripMemberStatus.active.value,
            ),
        )

    ride_request.status = decision.value
    await session.commit()
    return RideRequestOut.model_validate(ride_request)


# ---------- Tripmember ----------


async def list_trip_members(session: AsyncSession, trip_id: uuid.UUID) -> list[TripMemberOut]:
    trip = await get_trip_or_404(session, trip_id)
    driver = await repo.get_user(session, trip.driver_id)
    members = [
        TripMemberOut(
            user_id=driver.user_id,
            name=driver.name,
            profile_photo=driver.profile_photo,
            role="driver",
            trip_member_id=None,
            status=TripMemberStatus.active.value,
        )
    ]
    members += [
        TripMemberOut(
            user_id=user.user_id,
            name=user.name,
            profile_photo=user.profile_photo,
            role="passenger",
            trip_member_id=member.trip_member_id,
            status=member.status,
        )
        for member, user in await repo.list_trip_members(session, trip_id)
    ]
    return members


async def is_trip_participant(session: AsyncSession, trip: Trip, user_id: uuid.UUID) -> bool:
    """Driver pemilik trip atau passenger yang Tripmember-nya masih active."""
    return trip.driver_id == user_id or await repo.is_active_member(session, trip.trip_id, user_id)


# ---------- Rating ----------


async def create_rating(
    session: AsyncSession, user_id: uuid.UUID, trip_id: uuid.UUID, data: RatingCreate
) -> RatingOut:
    trip = await get_trip_or_404(session, trip_id)
    if trip.status != TripStatus.completed:
        raise ConflictError("Rating hanya bisa diberikan setelah trip berstatus completed.")
    if not await is_trip_participant(session, trip, user_id):
        raise ForbiddenError("Hanya anggota trip yang bisa memberi rating.")
    if data.rated_user_id == user_id:
        raise BadRequestError("Tidak bisa memberi rating ke diri sendiri.")

    role_context = RatingRoleContext(data.role_context)
    if role_context == RatingRoleContext.driver_to_passenger:
        if trip.driver_id != user_id or not await repo.is_active_member(session, trip_id, data.rated_user_id):
            raise BadRequestError(
                "driver_to_passenger: pemberi harus driver trip dan penerima harus passenger trip ini."
            )
    elif trip.driver_id != data.rated_user_id:
        raise BadRequestError("passenger_to_driver: penerima harus driver trip ini.")

    # Kunci baris user penerima supaya rating bersamaan tidak saling menimpa agregat.
    rated_user = await repo.get_user_for_update(session, data.rated_user_id)
    if rated_user is None:
        raise NotFoundError("User yang dirating tidak ditemukan.")
    if await repo.rating_exists(session, trip_id, user_id, data.rated_user_id):
        raise ConflictError("Kamu sudah memberi rating ke user ini untuk trip ini.")

    rating = Rating(
        trip_id=trip_id,
        rater_id=user_id,
        rated_user_id=data.rated_user_id,
        role_context=role_context.value,
        score=data.score,
    )
    repo.add(session, rating)
    await session.flush()

    # Agregat dipisah per peran: sebagai passenger di users, sebagai driver di driver_profiles.
    avg, count = await repo.rating_aggregate(session, data.rated_user_id, role_context)
    if role_context == RatingRoleContext.driver_to_passenger:
        rated_user.avg_rating, rated_user.total_ratings = avg, count
    else:
        profile = await repo.get_driver_profile(session, data.rated_user_id)
        if profile is not None:
            profile.avg_rating_driver, profile.total_ratings_driver = avg, count

    await session.commit()
    return RatingOut.model_validate(rating)


async def list_ratings_received(
    session: AsyncSession, user_id: uuid.UUID, role_context: RatingRoleContext | None
) -> list[ReceivedRatingOut]:
    if await repo.get_user(session, user_id) is None:
        raise NotFoundError("User tidak ditemukan.")
    return [
        ReceivedRatingOut(
            **RatingOut.model_validate(rating).model_dump(),
            rater_name=rater_name,
            trip_departure_time=departure_time,
        )
        for rating, rater_name, departure_time in await repo.list_ratings_received(session, user_id, role_context)
    ]
