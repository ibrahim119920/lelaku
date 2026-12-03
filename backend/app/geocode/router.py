from fastapi import APIRouter, Query, status

from app.core.deps import CurrentUserId
from app.core.exceptions import AppError
from app.geocode import service
from app.geocode.schemas import CoordinatesOut

geocode_router = APIRouter(tags=["geocode"])


class LocationNotFoundError(AppError):
    status_code = status.HTTP_404_NOT_FOUND


@geocode_router.get("/geocode", response_model=CoordinatesOut)
async def geocode(user_id: CurrentUserId, query: str = Query(alias="q", min_length=2, max_length=200)):
    text = query.strip()
    if len(text) < 2:
        raise LocationNotFoundError("Nama lokasi terlalu pendek.")

    coords = await service.geocode(text)
    if coords is None:
        raise LocationNotFoundError(f'Lokasi "{text}" tidak ditemukan.')
    return CoordinatesOut(lat=coords[0], lng=coords[1], label=coords[2])
