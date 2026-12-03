from fastapi import APIRouter, Query, status

from app.core.deps import CurrentUserId
from app.core.exceptions import AppError
from app.geocode import service
from app.geocode.schemas import CoordinatesOut, ReverseOut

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
    return CoordinatesOut(
        lat=coords["lat"],
        lng=coords["lng"],
        label=coords["label"],
        title=coords["title"],
        subtitle=coords["subtitle"],
        city=coords["city"],
    )


@geocode_router.get("/geocode/reverse", response_model=ReverseOut)
async def reverse_geocode(
    user_id: CurrentUserId,
    lat: float = Query(ge=-90, le=90),
    lng: float = Query(ge=-180, le=180),
):
    coords = await service.reverse(lat, lng)
    if coords is None:
        raise LocationNotFoundError("Lokasi tidak ditemukan.")
    return ReverseOut(
        lat=coords["lat"],
        lng=coords["lng"],
        label=coords["label"],
        title=coords["title"],
        subtitle=coords["subtitle"],
        city=coords["city"],
    )
