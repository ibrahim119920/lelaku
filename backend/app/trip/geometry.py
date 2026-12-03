"""Geometri rute dan saran titik jemput, tanpa database dan tanpa layanan routing eksternal.

Rute trip dimodelkan sebagai garis lurus origin -> destination. Ini perkiraan: jalan nyata
tidak lurus, jadi angka jarak dan detour berlaku sebagai ukuran relatif, bukan jarak tempuh.

Aturan saran titik jemput (sengaja sederhana agar bisa dijelaskan):
- Penumpang bersedia berjalan sampai MAX_WALK_KM ke rute.
- Selebihnya driver yang menyimpang. Driver harus keluar dari rute lalu kembali, jadi
  detour dihitung 2 x jarak titik jemput ke rute.
"""

import math
from dataclasses import dataclass
from typing import Literal

from app.trip.matching import EARTH_RADIUS_KM, haversine_km

# Angka awal, silakan diubah sesuai hasil evaluasi.
MAX_WALK_KM = 0.4  # kira-kira 5 menit berjalan kaki
MAX_DRIVER_DETOUR_KM = 3.0  # total pergi-pulang di luar rute

_KM_PER_DEGREE = math.pi / 180 * EARTH_RADIUS_KM
# Dua titik yang selisihnya di bawah ini (1 m) dianggap sama.
_SAME_POINT_KM = 0.001

PickupKind = Literal["balanced", "at_location", "on_route"]


@dataclass(frozen=True)
class Point:
    lat: float
    lng: float


@dataclass(frozen=True)
class RoutePosition:
    """Titik di rute yang paling dekat dengan sebuah titik lain."""

    point: Point
    fraction: float  # 0 = origin, 1 = destination
    distance_km: float  # jarak titik asal ke titik di rute


@dataclass(frozen=True)
class PickupCandidate:
    kind: PickupKind
    location: Point
    walk_km: float
    driver_detour_km: float
    along_route_km: float
    acceptable: bool


@dataclass(frozen=True)
class PickupPlan:
    route_distance_km: float
    distance_to_route_km: float
    recommended: PickupCandidate
    alternatives: list[PickupCandidate]


def _to_xy(ref: Point, p: Point) -> tuple[float, float]:
    cos_lat = max(math.cos(math.radians(ref.lat)), 1e-6)
    return (p.lng - ref.lng) * cos_lat * _KM_PER_DEGREE, (p.lat - ref.lat) * _KM_PER_DEGREE


def _from_xy(ref: Point, x: float, y: float) -> Point:
    cos_lat = max(math.cos(math.radians(ref.lat)), 1e-6)
    return Point(lat=ref.lat + y / _KM_PER_DEGREE, lng=ref.lng + x / (cos_lat * _KM_PER_DEGREE))


def route_length_km(origin: Point, destination: Point) -> float:
    return haversine_km(origin.lat, origin.lng, destination.lat, destination.lng)


def nearest_on_route(origin: Point, destination: Point, p: Point) -> RoutePosition:
    """Proyeksi p ke ruas origin -> destination (dijepit di kedua ujung)."""
    dx, dy = _to_xy(origin, destination)
    px, py = _to_xy(origin, p)
    seg_len_sq = dx * dx + dy * dy
    fraction = 0.0 if seg_len_sq == 0 else max(0.0, min(1.0, (px * dx + py * dy) / seg_len_sq))
    point = _from_xy(origin, fraction * dx, fraction * dy)
    return RoutePosition(
        point=point,
        fraction=fraction,
        distance_km=haversine_km(p.lat, p.lng, point.lat, point.lng),
    )


def _candidate(kind: PickupKind, location: Point, passenger: Point, on_route: RoutePosition, route_km: float) -> PickupCandidate:
    walk_km = haversine_km(passenger.lat, passenger.lng, location.lat, location.lng)
    off_route_km = haversine_km(location.lat, location.lng, on_route.point.lat, on_route.point.lng)
    detour_km = 2 * off_route_km
    return PickupCandidate(
        kind=kind,
        location=location,
        walk_km=round(walk_km, 3),
        driver_detour_km=round(detour_km, 3),
        along_route_km=round(on_route.fraction * route_km, 3),
        acceptable=detour_km <= MAX_DRIVER_DETOUR_KM,
    )


def plan_pickup(origin: Point, destination: Point, passenger: Point) -> PickupPlan:
    route_km = route_length_km(origin, destination)
    on_route = nearest_on_route(origin, destination, passenger)
    w = on_route.distance_km

    if w <= MAX_WALK_KM:
        balanced_at = on_route.point
    else:
        # Penumpang berjalan MAX_WALK_KM ke arah rute; sisanya ditempuh driver.
        share = MAX_WALK_KM / w
        balanced_at = Point(
            lat=passenger.lat + share * (on_route.point.lat - passenger.lat),
            lng=passenger.lng + share * (on_route.point.lng - passenger.lng),
        )

    recommended = _candidate("balanced", balanced_at, passenger, on_route, route_km)
    options = [
        _candidate("at_location", passenger, passenger, on_route, route_km),
        _candidate("on_route", on_route.point, passenger, on_route, route_km),
    ]
    alternatives = [
        option
        for option in options
        if haversine_km(option.location.lat, option.location.lng, recommended.location.lat, recommended.location.lng)
        > _SAME_POINT_KM
    ]
    return PickupPlan(
        route_distance_km=round(route_km, 3),
        distance_to_route_km=round(w, 3),
        recommended=recommended,
        alternatives=alternatives,
    )
