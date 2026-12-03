"""Titik jemput dari koordinat, data peta trip, dan saran titik jemput."""

import uuid

import pytest

from app.trip import geometry
from app.trip.geometry import Point
from tests.conftest import auth, make_trip, make_user, make_vehicle

# Rute lurus di khatulistiwa sepanjang ~11,1 km (0,1 derajat bujur) supaya jarak mudah dihitung.
ORIGIN = Point(0.0, 0.0)
DESTINATION = Point(0.0, 0.1)
KM_PER_DEG = 111.195


# ---------- Geometri murni ----------


def test_nearest_on_route_projects_onto_segment():
    pos = geometry.nearest_on_route(ORIGIN, DESTINATION, Point(0.01, 0.05))
    assert pos.fraction == pytest.approx(0.5, abs=1e-3)
    assert pos.point.lat == pytest.approx(0.0, abs=1e-6)
    assert pos.distance_km == pytest.approx(0.01 * KM_PER_DEG, rel=0.01)


def test_nearest_on_route_clamps_beyond_ends():
    before = geometry.nearest_on_route(ORIGIN, DESTINATION, Point(0.0, -0.05))
    after = geometry.nearest_on_route(ORIGIN, DESTINATION, Point(0.0, 0.2))
    assert before.fraction == 0.0 and before.point == ORIGIN
    assert after.fraction == 1.0
    assert after.point.lng == pytest.approx(0.1, abs=1e-6)


def test_degenerate_route_does_not_crash():
    pos = geometry.nearest_on_route(ORIGIN, ORIGIN, Point(0.001, 0.001))
    assert pos.fraction == 0.0
    plan = geometry.plan_pickup(ORIGIN, ORIGIN, Point(0.001, 0.001))
    assert plan.route_distance_km == 0.0


def test_close_passenger_walks_to_route_and_driver_does_not_detour():
    # ~0,22 km dari rute: masih dalam batas jalan kaki.
    plan = geometry.plan_pickup(ORIGIN, DESTINATION, Point(0.002, 0.05))
    rec = plan.recommended
    assert rec.kind == "balanced"
    assert rec.location.lat == pytest.approx(0.0, abs=1e-6)
    assert rec.walk_km == pytest.approx(plan.distance_to_route_km, abs=0.002)
    assert rec.driver_detour_km == pytest.approx(0.0, abs=0.002)
    assert rec.acceptable
    # Alternatif "di titik rute" sama dengan rekomendasi sehingga tidak diulang.
    assert [a.kind for a in plan.alternatives] == ["at_location"]
    door = plan.alternatives[0]
    assert door.walk_km == 0.0
    assert door.driver_detour_km == pytest.approx(2 * plan.distance_to_route_km, abs=0.002)


def test_far_passenger_splits_distance_between_walking_and_driver():
    # ~1,11 km dari rute: berjalan maksimal MAX_WALK_KM, sisanya driver.
    plan = geometry.plan_pickup(ORIGIN, DESTINATION, Point(0.01, 0.05))
    w = plan.distance_to_route_km
    rec = plan.recommended
    assert rec.walk_km == pytest.approx(geometry.MAX_WALK_KM, abs=0.002)
    assert rec.driver_detour_km == pytest.approx(2 * (w - geometry.MAX_WALK_KM), abs=0.005)
    assert rec.acceptable
    assert {a.kind for a in plan.alternatives} == {"at_location", "on_route"}
    on_route = next(a for a in plan.alternatives if a.kind == "on_route")
    assert on_route.walk_km == pytest.approx(w, abs=0.002)
    assert on_route.driver_detour_km == pytest.approx(0.0, abs=0.002)


def test_very_far_passenger_is_flagged_not_acceptable():
    plan = geometry.plan_pickup(ORIGIN, DESTINATION, Point(0.05, 0.05))  # ~5,5 km dari rute
    assert not plan.recommended.acceptable
    assert plan.recommended.driver_detour_km > geometry.MAX_DRIVER_DETOUR_KM


def test_along_route_position_increases_with_progress():
    near_start = geometry.plan_pickup(ORIGIN, DESTINATION, Point(0.001, 0.01)).recommended
    near_end = geometry.plan_pickup(ORIGIN, DESTINATION, Point(0.001, 0.09)).recommended
    assert near_start.along_route_km < near_end.along_route_km <= geometry.route_length_km(ORIGIN, DESTINATION)


# ---------- Koordinat pada request join ----------


async def _setup(client):
    driver = await make_user("Driver", driver_status="verified")
    vehicle = await make_vehicle(driver)
    trip = await make_trip(client, driver, vehicle, seats=3)
    return driver, trip


async def _join(client, trip_id: str, user_id: uuid.UUID, body: dict):
    return await client.post(f"/trips/{trip_id}/requests", json=body, headers=auth(user_id))


async def test_join_with_coordinates_only_fills_pickup_text(client):
    driver, trip = await _setup(client)
    passenger = await make_user("Passenger")
    resp = await _join(client, trip["trip_id"], passenger, {"pickup_location": {"lat": -7.77, "lng": 110.37}})
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["pickup"] == "-7.77000,110.37000"
    assert body["pickup_location"] == {"lat": -7.77, "lng": 110.37}

    listed = await client.get(f"/trips/{trip['trip_id']}/requests", headers=auth(driver))
    assert listed.json()[0]["pickup_location"] == {"lat": -7.77, "lng": 110.37}


async def test_join_with_text_and_coordinates_keeps_both(client):
    _, trip = await _setup(client)
    passenger = await make_user("Passenger")
    resp = await _join(
        client,
        trip["trip_id"],
        passenger,
        {"pickup": "Jl. Kaliurang km 5", "pickup_location": {"lat": -7.75, "lng": 110.4}},
    )
    assert resp.status_code == 201
    assert resp.json()["pickup"] == "Jl. Kaliurang km 5"
    assert resp.json()["pickup_location"] == {"lat": -7.75, "lng": 110.4}

    mine = await client.get("/trips/me/requests", headers=auth(passenger))
    assert mine.json()[0]["pickup_location"] == {"lat": -7.75, "lng": 110.4}


async def test_join_text_only_still_works_without_location(client):
    _, trip = await _setup(client)
    passenger = await make_user("Passenger")
    resp = await _join(client, trip["trip_id"], passenger, {"pickup": "Gerbang UGM"})
    assert resp.status_code == 201
    assert resp.json()["pickup_location"] is None


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"pickup": None},
        {"pickup": ""},
        {"pickup_location": {"lat": 91, "lng": 110}},
        {"pickup_location": {"lat": -7, "lng": 181}},
        {"pickup_location": {"lat": -7}},
    ],
)
async def test_join_rejects_invalid_pickup(client, body):
    _, trip = await _setup(client)
    passenger = await make_user("Passenger")
    assert (await _join(client, trip["trip_id"], passenger, body)).status_code == 422


# ---------- GET /trips/{id}/map ----------


async def _two_passengers(client):
    driver, trip = await _setup(client)
    alice = await make_user("Alice")
    bob = await make_user("Bob")
    alice_req = (
        await _join(client, trip["trip_id"], alice, {"pickup": "A", "pickup_location": {"lat": -7.78, "lng": 110.38}})
    ).json()
    bob_req = (await _join(client, trip["trip_id"], bob, {"pickup": "B"})).json()
    return driver, trip, alice, bob, alice_req, bob_req


async def test_map_driver_sees_all_active_pickups(client):
    driver, trip, alice, _, alice_req, bob_req = await _two_passengers(client)
    await client.patch(
        f"/trips/{trip['trip_id']}/requests/{alice_req['request_id']}",
        json={"status": "accepted"},
        headers=auth(driver),
    )
    resp = await client.get(f"/trips/{trip['trip_id']}/map", headers=auth(driver))
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["route_geometry"] == "straight_line"
    assert body["route_distance_km"] > 0
    assert body["origin"] == trip["origin"] and body["destination"] == trip["destination"]

    by_name = {p["requester_name"]: p for p in body["pickups"]}
    assert set(by_name) == {"Alice", "Bob"}
    assert by_name["Alice"]["status"] == "accepted"
    assert by_name["Alice"]["location"] == {"lat": -7.78, "lng": 110.38}
    assert by_name["Bob"]["status"] == "pending"
    assert by_name["Bob"]["location"] is None  # request teks saja tidak punya titik di peta
    assert not any(p["is_mine"] for p in body["pickups"])


async def test_map_passenger_sees_only_own_pickup(client):
    driver, trip, alice, bob, alice_req, _ = await _two_passengers(client)
    body = (await client.get(f"/trips/{trip['trip_id']}/map", headers=auth(alice))).json()
    assert [p["requester_name"] for p in body["pickups"]] == ["Alice"]
    assert body["pickups"][0]["is_mine"] is True

    stranger = await make_user("Stranger")
    assert (await client.get(f"/trips/{trip['trip_id']}/map", headers=auth(stranger))).json()["pickups"] == []


async def test_map_hides_cancelled_and_rejected_requests(client):
    driver, trip, alice, bob, alice_req, bob_req = await _two_passengers(client)
    await client.delete(f"/trips/{trip['trip_id']}/requests/{alice_req['request_id']}", headers=auth(alice))
    await client.patch(
        f"/trips/{trip['trip_id']}/requests/{bob_req['request_id']}",
        json={"status": "rejected"},
        headers=auth(driver),
    )
    body = (await client.get(f"/trips/{trip['trip_id']}/map", headers=auth(driver))).json()
    assert body["pickups"] == []


async def test_map_bounds_cover_route_and_pickups(client):
    driver, trip, alice, *_ = await _two_passengers(client)
    # Titik jemput di luar kotak rute (jauh ke utara) harus ikut masuk bounds.
    far = await make_user("Far")
    await _join(client, trip["trip_id"], far, {"pickup_location": {"lat": -7.70, "lng": 110.30}})
    bounds = (await client.get(f"/trips/{trip['trip_id']}/map", headers=auth(driver))).json()["bounds"]
    assert bounds["max_lat"] >= -7.70 and bounds["min_lng"] <= 110.30
    assert bounds["min_lat"] <= trip["destination"]["lat"] and bounds["max_lng"] >= trip["origin"]["lng"]


async def test_map_guards(client):
    _, trip = await _setup(client)
    user = await make_user()
    assert (await client.get(f"/trips/{trip['trip_id']}/map")).status_code == 401
    assert (await client.get(f"/trips/{uuid.uuid4()}/map", headers=auth(user))).status_code == 404
    assert (await client.get("/trips/not-a-uuid/map", headers=auth(user))).status_code == 422


# ---------- GET /trips/{id}/pickup-suggestion ----------


async def test_pickup_suggestion_for_passenger(client):
    _, trip = await _setup(client)
    passenger = await make_user()
    # Sekitar 1 km di timur-laut garis UGM -> Malioboro.
    resp = await client.get(
        f"/trips/{trip['trip_id']}/pickup-suggestion",
        params={"lat": -7.7800, "lng": 110.3900},
        headers=auth(passenger),
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["method"] == "straight_line_heuristic"
    assert body["passenger_location"] == {"lat": -7.78, "lng": 110.39}
    assert body["max_walk_km"] == geometry.MAX_WALK_KM
    assert body["recommended"]["walk_km"] <= geometry.MAX_WALK_KM + 0.001
    assert body["recommended"]["driver_detour_km"] >= 0
    assert body["distance_to_route_km"] > 0
    assert isinstance(body["alternatives"], list)


async def test_pickup_suggestion_on_route_needs_no_walk_or_detour(client):
    _, trip = await _setup(client)
    passenger = await make_user()
    resp = await client.get(
        f"/trips/{trip['trip_id']}/pickup-suggestion",
        params={"lat": trip["origin"]["lat"], "lng": trip["origin"]["lng"]},
        headers=auth(passenger),
    )
    rec = resp.json()["recommended"]
    assert rec["walk_km"] == 0 and rec["driver_detour_km"] == 0 and rec["acceptable"] is True
    assert resp.json()["alternatives"] == []


async def test_pickup_suggestion_guards(client):
    driver, trip = await _setup(client)
    passenger = await make_user()
    url = f"/trips/{trip['trip_id']}/pickup-suggestion"
    ok = {"lat": -7.78, "lng": 110.38}

    assert (await client.get(url, params=ok)).status_code == 401
    assert (await client.get(url, params=ok, headers=auth(driver))).status_code == 403
    assert (await client.get(url, params={"lat": 95, "lng": 110}, headers=auth(passenger))).status_code == 422
    assert (await client.get(url, params={"lat": -7.7}, headers=auth(passenger))).status_code == 422
    assert (
        await client.get(f"/trips/{uuid.uuid4()}/pickup-suggestion", params=ok, headers=auth(passenger))
    ).status_code == 404

    await client.patch(f"/trips/{trip['trip_id']}/status", json={"status": "ongoing"}, headers=auth(driver))
    assert (await client.get(url, params=ok, headers=auth(passenger))).status_code == 409
