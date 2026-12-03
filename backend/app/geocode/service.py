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


async def _nominatim_lookup(query: str) -> tuple[float, float, str] | None:
    params = {
        "format": "jsonv2",
        "limit": "1",
        "countrycodes": "id",
        "accept-language": "id",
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
    try:
        lat, lng = float(results[0]["lat"]), float(results[0]["lon"])
    except (KeyError, TypeError, ValueError):
        return None
    if not _valid(lat, lng):
        return None
    return (lat, lng, _clean_label(results[0].get("display_name"), query))


async def _google_lookup(query: str, api_key: str) -> tuple[float, float, str] | None:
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
    try:
        location = results[0]["geometry"]["location"]
        lat, lng = float(location["lat"]), float(location["lng"])
    except (KeyError, TypeError, ValueError):
        return None
    if not _valid(lat, lng):
        return None
    return (lat, lng, _clean_label(results[0].get("formatted_address"), query))


async def geocode(query: str) -> tuple[float, float, str] | None:
    api_key = get_settings().google_geocoding_api_key.strip()
    if api_key:
        # Selalu coba Google dulu saat key tersedia.
        coords = await _google_lookup(query, api_key)
        if coords is not None:
            return coords
        # Google gagal/kosong: tetap coba Nominatim agar pencarian tidak mati.
    return await _nominatim_lookup(query)
