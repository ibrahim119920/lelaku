"""Lokasi live driver: satu titik bergerak, hanya saat ongoing, hanya untuk peserta."""

import uuid

from tests.conftest import auth, make_trip_with_passenger, make_user


async def _ongoing_trip(client):
    driver, passenger, trip = await make_trip_with_passenger(client)
    resp = await client.patch(
        f"/trips/{trip['trip_id']}/status", json={"status": "ongoing"}, headers=auth(driver)
    )
    assert resp.status_code == 200, resp.text
    return driver, passenger, trip


async def test_driver_shares_and_passenger_reads(client):
    driver, passenger, trip = await _ongoing_trip(client)
    tid = trip["trip_id"]

    put = await client.post(
        f"/trips/{tid}/locations",
        json={"lat": -7.771, "lng": 110.378, "accuracy_m": 12.5},
        headers=auth(driver),
    )
    assert put.status_code == 200, put.text
    assert put.json()["lat"] == -7.771
    assert put.json()["accuracy_m"] == 12.5
    assert put.json()["recorded_at"]

    got = await client.get(f"/trips/{tid}/locations", headers=auth(passenger))
    assert got.status_code == 200, got.text
    body = got.json()
    assert body["trip_id"] == tid and body["status"] == "ongoing"
    assert body["driver"]["lat"] == -7.771
    assert body["driver"]["lng"] == 110.378


async def test_driver_sees_own_share(client):
    driver, _, trip = await _ongoing_trip(client)
    await client.post(
        f"/trips/{trip['trip_id']}/locations", json={"lat": -7.77, "lng": 110.37}, headers=auth(driver)
    )
    body = (await client.get(f"/trips/{trip['trip_id']}/locations", headers=auth(driver))).json()
    assert body["driver"]["lat"] == -7.77


async def test_empty_before_first_share(client):
    _, passenger, trip = await _ongoing_trip(client)
    body = (await client.get(f"/trips/{trip['trip_id']}/locations", headers=auth(passenger))).json()
    assert body["driver"] is None


async def test_passenger_can_share_and_appears_in_participants(client):
    driver, passenger, trip = await _ongoing_trip(client)
    tid = trip["trip_id"]
    put = await client.post(
        f"/trips/{tid}/locations", json={"lat": -7.775, "lng": 110.38}, headers=auth(passenger)
    )
    assert put.status_code == 200, put.text
    await client.post(
        f"/trips/{tid}/locations", json={"lat": -7.771, "lng": 110.378}, headers=auth(driver)
    )
    body = (await client.get(f"/trips/{tid}/locations", headers=auth(passenger))).json()
    assert body["driver"]["lat"] == -7.771
    assert len(body["participants"]) == 1
    assert body["participants"][0]["lat"] == -7.775
    assert body["participants"][0]["user_id"]


async def test_stranger_cannot_share(client):
    _, _, trip = await _ongoing_trip(client)
    stranger = await make_user("Stranger2")
    resp = await client.post(
        f"/trips/{trip['trip_id']}/locations", json={"lat": -7.77, "lng": 110.37}, headers=auth(stranger)
    )
    assert resp.status_code == 403, resp.text


async def test_stranger_cannot_read(client):
    _, _, trip = await _ongoing_trip(client)
    stranger = await make_user("Stranger")
    resp = await client.get(f"/trips/{trip['trip_id']}/locations", headers=auth(stranger))
    assert resp.status_code == 403, resp.text


async def test_only_ongoing(client):
    driver, passenger, trip = await make_trip_with_passenger(client)
    tid = trip["trip_id"]
    put = await client.post(
        f"/trips/{tid}/locations", json={"lat": -7.77, "lng": 110.37}, headers=auth(driver)
    )
    assert put.status_code == 409, put.text
    get = await client.get(f"/trips/{tid}/locations", headers=auth(passenger))
    assert get.status_code == 409, get.text


async def test_rapid_update_is_deduplicated(client):
    driver, _, trip = await _ongoing_trip(client)
    tid = trip["trip_id"]
    first = (
        await client.post(f"/trips/{tid}/locations", json={"lat": -7.77, "lng": 110.37}, headers=auth(driver))
    ).json()
    second = (
        await client.post(f"/trips/{tid}/locations", json={"lat": -7.78, "lng": 110.38}, headers=auth(driver))
    ).json()
    assert second["recorded_at"] == first["recorded_at"]
    assert second["lat"] == first["lat"]


async def test_invalid_coordinates_rejected(client):
    driver, _, trip = await _ongoing_trip(client)
    resp = await client.post(
        f"/trips/{trip['trip_id']}/locations", json={"lat": -95.0, "lng": 110.37}, headers=auth(driver)
    )
    assert resp.status_code == 422, resp.text


async def test_requires_login(client):
    _, _, trip = await _ongoing_trip(client)
    assert (await client.get(f"/trips/{trip['trip_id']}/locations")).status_code == 401


async def test_locations_cleared_on_complete(client):
    driver, passenger, trip = await _ongoing_trip(client)
    tid = trip["trip_id"]
    await client.post(f"/trips/{tid}/locations", json={"lat": -7.77, "lng": 110.37}, headers=auth(driver))
    resp = await client.patch(f"/trips/{tid}/status", json={"status": "completed"}, headers=auth(driver))
    assert resp.status_code == 200, resp.text
    get = await client.get(f"/trips/{tid}/locations", headers=auth(passenger))
    assert get.status_code == 409, get.text


async def test_uuid_param_rejected(client):
    driver, _, _ = await _ongoing_trip(client)
    resp = await client.get("/trips/bukan-uuid/locations", headers=auth(driver))
    assert resp.status_code == 422, resp.text
    assert (await client.get(f"/trips/{uuid.uuid4()}/locations", headers=auth(driver))).status_code == 404
