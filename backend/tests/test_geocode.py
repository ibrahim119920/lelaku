"""Test endpoint geocode: Google primary saat key ada, Nominatim fallback."""

from app.core.config import get_settings
from app.geocode import service
from tests.conftest import auth, make_user


async def test_geocode_requires_login(client):
    resp = await client.get("/geocode", params={"q": "UGM"})
    assert resp.status_code == 401


async def test_geocode_uses_google_first_when_key_is_set(client, monkeypatch):
    user_id = await make_user()
    monkeypatch.setattr(get_settings(), "google_geocoding_api_key", "test-key")

    called: dict[str, str] = {}

    async def fake_google(query: str, api_key: str):
        called["query"] = query
        called["key"] = api_key
        return (-7.7925, 110.3658, "Stasiun Tugu Yogyakarta")

    async def should_not_call_nominatim(query: str):
        raise AssertionError("Nominatim tidak boleh dipanggil jika Google berhasil")

    monkeypatch.setattr(service, "_google_lookup", fake_google)
    monkeypatch.setattr(service, "_nominatim_lookup", should_not_call_nominatim)

    resp = await client.get("/geocode", params={"q": "Stasiun Tugu"}, headers=auth(user_id))
    assert resp.status_code == 200
    assert resp.json() == {"lat": -7.7925, "lng": 110.3658, "label": "Stasiun Tugu Yogyakarta"}
    assert called == {"query": "Stasiun Tugu", "key": "test-key"}


async def test_geocode_falls_back_to_nominatim_when_google_fails(client, monkeypatch):
    user_id = await make_user()
    monkeypatch.setattr(get_settings(), "google_geocoding_api_key", "test-key")

    async def fake_google(query: str, api_key: str):
        return None

    async def fake_nominatim(query: str):
        return (-7.7713, 110.3776, "Universitas Gadjah Mada")

    monkeypatch.setattr(service, "_google_lookup", fake_google)
    monkeypatch.setattr(service, "_nominatim_lookup", fake_nominatim)

    resp = await client.get("/geocode", params={"q": "UGM"}, headers=auth(user_id))
    assert resp.status_code == 200
    assert resp.json() == {"lat": -7.7713, "lng": 110.3776, "label": "Universitas Gadjah Mada"}


async def test_geocode_uses_nominatim_when_key_is_empty(client, monkeypatch):
    user_id = await make_user()
    monkeypatch.setattr(get_settings(), "google_geocoding_api_key", "")

    async def fake_nominatim(query: str):
        return (-7.7713, 110.3776, "Universitas Gadjah Mada")

    async def should_not_call_google(query: str, api_key: str):
        raise AssertionError("Google tidak boleh dipanggil tanpa key")

    monkeypatch.setattr(service, "_nominatim_lookup", fake_nominatim)
    monkeypatch.setattr(service, "_google_lookup", should_not_call_google)

    resp = await client.get("/geocode", params={"q": "UGM"}, headers=auth(user_id))
    assert resp.status_code == 200
    assert resp.json() == {"lat": -7.7713, "lng": 110.3776, "label": "Universitas Gadjah Mada"}


async def test_geocode_without_key_and_no_nominatim_result_returns_404(client, monkeypatch):
    user_id = await make_user()
    monkeypatch.setattr(get_settings(), "google_geocoding_api_key", "")

    async def fake_nominatim(query: str):
        return None

    monkeypatch.setattr(service, "_nominatim_lookup", fake_nominatim)

    resp = await client.get("/geocode", params={"q": "Tempat Tidak Ada"}, headers=auth(user_id))
    assert resp.status_code == 404
    assert "tidak ditemukan" in resp.json()["detail"]


async def test_geocode_rejects_too_short_query(client):
    user_id = await make_user()
    resp = await client.get("/geocode", params={"q": "a"}, headers=auth(user_id))
    assert resp.status_code == 422
