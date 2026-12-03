"""Pencarian koordinat dari nama tempat.

Jika `GOOGLE_GEOCODING_API_KEY` di-set, Google selalu dicoba lebih dulu; Nominatim
menjadi fallback kalau Google tidak menemukan hasil/error. Tanpa key, hanya
Nominatim yang dipakai. Key tidak pernah dikirim ke frontend.
"""

import logging
import math

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
GOOGLE_GEOCODING_URL = "https://maps.googleapis.com/maps/api/geocode/json"
USER_AGENT = "Lelaku/1.0 (+https://github.com/ibrahim119920/lelaku)"
TIMEOUT_SECONDS = 6.0


def _valid(lat: float, lng: float) -> bool:
    return math.isfinite(lat) and math.isfinite(lng) and -90 <= lat <= 90 and -180 <= lng <= 180


def _clean_label(value: object, fallback: str) -> str:
    if not isinstance(value, str):
        return fallback
    label = value.strip()
    return label[:500] if label else fallback


async def _nominatim_lookup(query: str) -> dict | None:
    params = {
        "format": "jsonv2",
        "limit": "1",
        "countrycodes": "id",
        "accept-language": "id",
        "addressdetails": "1",
        "q": query,
    }
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as client:
            response = await client.get(NOMINATIM_URL, params=params, headers={"User-Agent": USER_AGENT})
        response.raise_for_status()
        results = response.json()
    except (httpx.HTTPError, ValueError) as error:
        logger.warning("Nominatim gagal untuk %r: %s", query, error)
        return None

    if not isinstance(results, list) or not results:
        return None
    first = results[0]
    try:
        lat, lng = float(first["lat"]), float(first["lon"])
    except (KeyError, TypeError, ValueError):
        return None
    if not _valid(lat, lng):
        return None
    label = _clean_label(first.get("display_name"), query)
    parts = _nominatim_parts(first)
    name = first.get("name") if isinstance(first.get("name"), str) else ""
    return {
        "lat": lat,
        "lng": lng,
        "label": label,
        "title": name.strip() or _first_segment(label),
        "subtitle": _nominatim_subtitle(parts),
        "city": _nominatim_city(parts),
    }


def _google_parts(result: dict) -> dict[str, str]:
    """Petakan address_components Google berdasarkan tipenya."""
    by_type: dict[str, str] = {}
    for component in result.get("address_components") or []:
        if not isinstance(component, dict):
            continue
        name = str(component.get("long_name") or "").strip()
        if not name:
            continue
        for kind in component.get("types") or []:
            by_type.setdefault(kind, name)
    return by_type


def _google_subtitle(by_type: dict[str, str]) -> str | None:
    """Kelurahan/desa, kecamatan, kabupaten/kota, provinsi — tanpa jalan, kode pos, negara."""
    parts = [
        by_type.get("administrative_area_level_4"),
        by_type.get("administrative_area_level_3"),
        by_type.get("administrative_area_level_2"),
        by_type.get("administrative_area_level_1"),
    ]
    text = ", ".join(part for part in parts if part)
    return text or None


def _google_city(by_type: dict[str, str]) -> str | None:
    for kind in ("administrative_area_level_2", "locality", "administrative_area_level_1"):
        if by_type.get(kind):
            return by_type[kind]
    return None


def _nominatim_parts(result: dict) -> dict[str, str]:
    address = result.get("address") or {}
    if not isinstance(address, dict):
        return {}
    return {k: v.strip() for k, v in address.items() if isinstance(v, str) and v.strip()}


def _nominatim_subtitle(parts: dict[str, str]) -> str | None:
    """Desa/kelurahan, kecamatan, kabupaten/kota, provinsi."""
    pieces = [
        parts.get("village") or parts.get("hamlet"),
        parts.get("district") or parts.get("city_district"),
        parts.get("county") or parts.get("city") or parts.get("town"),
        parts.get("state"),
    ]
    text = ", ".join(piece for piece in pieces if piece)
    return text or None


def _nominatim_city(parts: dict[str, str]) -> str | None:
    for key in ("county", "city", "town", "village", "state"):
        if parts.get(key):
            return parts[key]
    return None


def _first_segment(text: str) -> str:
    return text.split(",", 1)[0].strip()


async def _google_lookup(query: str, api_key: str) -> dict | None:
    params = {
        "address": query,
        "key": api_key,
        "language": "id",
        "region": "id",
        "components": "country:ID",
    }
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as client:
            response = await client.get(GOOGLE_GEOCODING_URL, params=params)
        response.raise_for_status()
        payload = response.json()
    except (httpx.HTTPError, ValueError) as error:
        logger.warning("Google Geocoding gagal untuk %r: %s", query, error)
        return None

    status = payload.get("status")
    if status == "ZERO_RESULTS":
        return None
    if status != "OK":
        # Jangan bocorkan detail key/quota ke pengguna; cukup catat di log.
        logger.warning("Google Geocoding status %s untuk %r: %s", status, query, payload.get("error_message"))
        return None

    results = payload.get("results") or []
    if not results:
        return None
    first = results[0]
    try:
        location = first["geometry"]["location"]
        lat, lng = float(location["lat"]), float(location["lng"])
    except (KeyError, TypeError, ValueError):
        return None
    if not _valid(lat, lng):
        return None
    by_type = _google_parts(first)
    return {
        "lat": lat,
        "lng": lng,
        "label": _clean_label(first.get("formatted_address"), query),
        "title": query.strip(),
        "subtitle": _google_subtitle(by_type),
        "city": _google_city(by_type),
    }


async def geocode(query: str) -> dict | None:
    api_key = get_settings().google_geocoding_api_key.strip()
    if api_key:
        # Selalu coba Google dulu saat key tersedia.
        found = await _google_lookup(query, api_key)
        if found is not None:
            return found
        # Google gagal/kosong: tetap coba Nominatim agar pencarian tidak mati.
    return await _nominatim_lookup(query)


async def _google_reverse(lat: float, lng: float, api_key: str) -> dict | None:
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as client:
            response = await client.get(
                GOOGLE_GEOCODING_URL,
                params={"latlng": f"{lat},{lng}", "key": api_key, "language": "id", "region": "id"},
            )
        response.raise_for_status()
        payload = response.json()
    except (httpx.HTTPError, ValueError) as error:
        logger.warning("Google reverse gagal untuk %r,%r: %s", lat, lng, error)
        return None
    if payload.get("status") != "OK" or not payload.get("results"):
        return None
    first = payload["results"][0]
    by_type = _google_parts(first)
    label = _clean_label(first.get("formatted_address"), f"{lat},{lng}")
    return {
        "lat": lat,
        "lng": lng,
        "label": label,
        "title": by_type.get("locality") or by_type.get("administrative_area_level_4") or _first_segment(label),
        "subtitle": _google_subtitle(by_type),
        "city": _google_city(by_type),
    }


async def _nominatim_reverse(lat: float, lng: float) -> dict | None:
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as client:
            response = await client.get(
                "https://nominatim.openstreetmap.org/reverse",
                params={"format": "jsonv2", "lat": str(lat), "lon": str(lng), "accept-language": "id"},
                headers={"User-Agent": USER_AGENT},
            )
        response.raise_for_status()
        result = response.json()
    except (httpx.HTTPError, ValueError) as error:
        logger.warning("Nominatim reverse gagal untuk %r,%r: %s", lat, lng, error)
        return None
    if not isinstance(result, dict) or result.get("error"):
        return None
    try:
        rlat, rlng = float(result["lat"]), float(result["lon"])
    except (KeyError, TypeError, ValueError):
        return None
    if not _valid(rlat, rlng):
        return None
    label = _clean_label(result.get("display_name"), f"{lat},{lng}")
    parts = _nominatim_parts(result)
    name = result.get("name") if isinstance(result.get("name"), str) else ""
    return {
        "lat": rlat,
        "lng": rlng,
        "label": label,
        "title": name.strip() or _first_segment(label),
        "subtitle": _nominatim_subtitle(parts),
        "city": _nominatim_city(parts),
    }


async def reverse(lat: float, lng: float) -> dict | None:
    """Koordinat -> lat, lng, label, title, subtitle, kota/kabupaten. Google dulu, Nominatim fallback."""
    if not _valid(lat, lng):
        return None
    api_key = get_settings().google_geocoding_api_key.strip()
    if api_key:
        coords = await _google_reverse(lat, lng, api_key)
        if coords is not None:
            return coords
    return await _nominatim_reverse(lat, lng)
