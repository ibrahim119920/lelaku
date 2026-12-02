import uuid

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import Vehicle
from app.core.exceptions import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from app.vehicle import repository as repo
from app.vehicle.schemas import MAX_CAPACITY, VehicleCreate, VehicleOut, VehicleUpdate

PLATE_TAKEN = "Nomor polisi sudah terdaftar."


def _check_capacity(vehicle_type: str, capacity: int) -> None:
    limit = MAX_CAPACITY[vehicle_type]
    if capacity > limit:
        label = "Mobil" if vehicle_type == "car" else "Motor"
        raise BadRequestError(f"{label} maksimal {limit} kursi penumpang.")


async def _get_own_vehicle(
    session: AsyncSession, user_id: uuid.UUID, vehicle_id: uuid.UUID, *, for_update: bool = False
) -> Vehicle:
    vehicle = await repo.get_vehicle(session, vehicle_id, for_update=for_update)
    if vehicle is None:
        raise NotFoundError("Kendaraan tidak ditemukan.")
    if vehicle.driver_id != user_id:
        raise ForbiddenError("Kendaraan ini bukan milikmu.")
    return vehicle


async def _commit_unique_plate(session: AsyncSession) -> None:
    try:
        await session.commit()
    except IntegrityError:
        # Dua request bersamaan dengan pelat sama: ditangkap unique constraint plate_number.
        await session.rollback()
        raise ConflictError(PLATE_TAKEN)


async def create_vehicle(session: AsyncSession, user_id: uuid.UUID, data: VehicleCreate) -> VehicleOut:
    _check_capacity(data.type, data.capacity)
    if await repo.plate_taken(session, data.plate_number):
        raise ConflictError(PLATE_TAKEN)

    vehicle = Vehicle(driver_id=user_id, **data.model_dump())
    session.add(vehicle)
    await _commit_unique_plate(session)
    return VehicleOut.model_validate(vehicle)


async def list_my_vehicles(session: AsyncSession, user_id: uuid.UUID) -> list[VehicleOut]:
    return [VehicleOut.model_validate(v) for v in await repo.list_vehicles_by_driver(session, user_id)]


async def get_my_vehicle(session: AsyncSession, user_id: uuid.UUID, vehicle_id: uuid.UUID) -> VehicleOut:
    return VehicleOut.model_validate(await _get_own_vehicle(session, user_id, vehicle_id))


async def update_vehicle(
    session: AsyncSession, user_id: uuid.UUID, vehicle_id: uuid.UUID, data: VehicleUpdate
) -> VehicleOut:
    changes = data.model_dump(exclude_none=True)
    if not changes:
        raise BadRequestError("Tidak ada data yang diubah.")

    # Kunci kendaraan supaya perubahan kapasitas tidak balapan dengan pembuatan trip baru.
    vehicle = await _get_own_vehicle(session, user_id, vehicle_id, for_update=True)
    new_type = changes.get("type", vehicle.type)
    new_capacity = changes.get("capacity", vehicle.capacity)
    _check_capacity(new_type, new_capacity)

    if "plate_number" in changes and await repo.plate_taken(
        session, changes["plate_number"], exclude_id=vehicle.vehicle_id
    ):
        raise ConflictError(PLATE_TAKEN)
    if new_capacity < vehicle.capacity:
        committed = await repo.max_committed_seats(session, vehicle.vehicle_id)
        if new_capacity < committed:
            raise ConflictError(
                f"Kapasitas tidak bisa kurang dari {committed} kursi yang dipakai trip aktif kendaraan ini."
            )

    for field, value in changes.items():
        setattr(vehicle, field, value)
    await _commit_unique_plate(session)
    return VehicleOut.model_validate(vehicle)


async def delete_vehicle(session: AsyncSession, user_id: uuid.UUID, vehicle_id: uuid.UUID) -> None:
    vehicle = await _get_own_vehicle(session, user_id, vehicle_id, for_update=True)
    # trips.vehicle_id memakai ON DELETE RESTRICT: riwayat trip tetap butuh data kendaraannya.
    if await repo.has_any_trip(session, vehicle.vehicle_id):
        raise ConflictError("Kendaraan sudah dipakai di perjalanan sehingga tidak bisa dihapus.")
    await session.delete(vehicle)
    await session.commit()
