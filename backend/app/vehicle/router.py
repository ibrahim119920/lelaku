import uuid

from fastapi import APIRouter, Response, status

from app.core.deps import CurrentUserId, DbSession
from app.vehicle import service
from app.vehicle.schemas import VehicleCreate, VehicleOut, VehicleUpdate

vehicles_router = APIRouter(prefix="/vehicles", tags=["vehicles"])


@vehicles_router.post("", response_model=VehicleOut, status_code=status.HTTP_201_CREATED)
async def create_vehicle(data: VehicleCreate, session: DbSession, user_id: CurrentUserId):
    return await service.create_vehicle(session, user_id, data)


@vehicles_router.get("", response_model=list[VehicleOut])
async def list_my_vehicles(session: DbSession, user_id: CurrentUserId):
    return await service.list_my_vehicles(session, user_id)


@vehicles_router.get("/{vehicle_id}", response_model=VehicleOut)
async def get_vehicle(vehicle_id: uuid.UUID, session: DbSession, user_id: CurrentUserId):
    return await service.get_my_vehicle(session, user_id, vehicle_id)


@vehicles_router.patch("/{vehicle_id}", response_model=VehicleOut)
async def update_vehicle(vehicle_id: uuid.UUID, data: VehicleUpdate, session: DbSession, user_id: CurrentUserId):
    return await service.update_vehicle(session, user_id, vehicle_id, data)


@vehicles_router.delete("/{vehicle_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_vehicle(vehicle_id: uuid.UUID, session: DbSession, user_id: CurrentUserId):
    await service.delete_vehicle(session, user_id, vehicle_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
