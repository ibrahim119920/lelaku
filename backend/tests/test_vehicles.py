import uuid

from tests.conftest import auth, make_trip, make_trip_with_passenger, make_user, make_vehicle

CAR = {"type": "car", "brand": "Toyota", "model": "Avanza", "plate_number": "ab 1234 cd", "capacity": 4}


async def create(client, user_id, **overrides):
    return await client.post("/vehicles", json={**CAR, **overrides}, headers=auth(user_id))


async def test_vehicle_crud_flow(client):
    owner = await make_user()

    resp = await create(client, owner)
    assert resp.status_code == 201, resp.text
    vehicle = resp.json()
    assert vehicle["driver_id"] == str(owner)
    assert vehicle["plate_number"] == "AB 1234 CD"  # dinormalisasi

    listed = await client.get("/vehicles", headers=auth(owner))
    assert [v["vehicle_id"] for v in listed.json()] == [vehicle["vehicle_id"]]

    vid = vehicle["vehicle_id"]
    detail = await client.get(f"/vehicles/{vid}", headers=auth(owner))
    assert detail.status_code == 200 and detail.json()["model"] == "Avanza"

    updated = await client.patch(f"/vehicles/{vid}", json={"model": " Innova ", "capacity": 6}, headers=auth(owner))
    assert updated.status_code == 200, updated.text
    assert updated.json()["model"] == "Innova"
    assert updated.json()["capacity"] == 6
    assert updated.json()["plate_number"] == "AB 1234 CD"  # field yang tidak dikirim tetap

    assert (await client.delete(f"/vehicles/{vid}", headers=auth(owner))).status_code == 204
    assert (await client.get(f"/vehicles/{vid}", headers=auth(owner))).status_code == 404


async def test_vehicle_requires_auth(client):
    assert (await client.get("/vehicles")).status_code == 401
    assert (await client.post("/vehicles", json=CAR)).status_code == 401


async def test_vehicle_list_only_own(client):
    a, b = await make_user("A"), await make_user("B")
    await create(client, a)
    await create(client, b, plate_number="B 99 XY")
    assert len((await client.get("/vehicles", headers=auth(a))).json()) == 1


async def test_vehicle_ownership_guard(client):
    owner, other = await make_user(), await make_user()
    vid = (await create(client, owner)).json()["vehicle_id"]

    assert (await client.get(f"/vehicles/{vid}", headers=auth(other))).status_code == 403
    assert (await client.patch(f"/vehicles/{vid}", json={"brand": "X"}, headers=auth(other))).status_code == 403
    assert (await client.delete(f"/vehicles/{vid}", headers=auth(other))).status_code == 403
    assert (await client.get(f"/vehicles/{uuid.uuid4()}", headers=auth(owner))).status_code == 404


async def test_vehicle_validation(client):
    user = await make_user()
    assert (await create(client, user, plate_number="bukan pelat!")).status_code == 422
    assert (await create(client, user, type="truck")).status_code == 422
    assert (await create(client, user, capacity=0)).status_code == 422
    assert (await create(client, user, capacity=8)).status_code == 422
    assert (await create(client, user, brand="   ")).status_code == 422
    # Motor hanya boleh 1 kursi penumpang.
    assert (await create(client, user, type="motorcycle", capacity=2)).status_code == 400
    assert (await create(client, user, type="motorcycle", capacity=1)).status_code == 201


async def test_vehicle_plate_unique_case_and_space_insensitive(client):
    a, b = await make_user(), await make_user()
    assert (await create(client, a, plate_number="AB 1234 CD")).status_code == 201
    dup = await create(client, b, plate_number="ab1234cd")
    assert dup.status_code == 409

    other = (await create(client, a, plate_number="AB 1 A")).json()["vehicle_id"]
    resp = await client.patch(f"/vehicles/{other}", json={"plate_number": "AB 1234 CD"}, headers=auth(a))
    assert resp.status_code == 409
    # Mengirim ulang pelat sendiri bukan konflik.
    same = await client.patch(f"/vehicles/{other}", json={"plate_number": "ab 1 a"}, headers=auth(a))
    assert same.status_code == 200


async def test_vehicle_update_rules(client):
    user = await make_user()
    vid = (await create(client, user)).json()["vehicle_id"]
    assert (await client.patch(f"/vehicles/{vid}", json={}, headers=auth(user))).status_code == 400
    # Ganti tipe ke motor dengan kapasitas lama 4 melanggar batas motor.
    assert (await client.patch(f"/vehicles/{vid}", json={"type": "motorcycle"}, headers=auth(user))).status_code == 400
    ok = await client.patch(f"/vehicles/{vid}", json={"type": "motorcycle", "capacity": 1}, headers=auth(user))
    assert ok.status_code == 200


async def test_vehicle_capacity_cannot_drop_below_active_trip(client):
    driver, _, trip = await make_trip_with_passenger(client, seats=3)
    vid = trip["vehicle_id"]
    # Trip memakai 3 kursi: 2 sisa + 1 penumpang diterima.
    resp = await client.patch(f"/vehicles/{vid}", json={"capacity": 2}, headers=auth(driver))
    assert resp.status_code == 409
    assert (await client.patch(f"/vehicles/{vid}", json={"capacity": 3}, headers=auth(driver))).status_code == 200

    # Setelah trip dibatalkan, kapasitas bebas diturunkan.
    await client.patch(f"/trips/{trip['trip_id']}/status", json={"status": "cancelled"}, headers=auth(driver))
    assert (await client.patch(f"/vehicles/{vid}", json={"capacity": 1}, headers=auth(driver))).status_code == 200


async def test_vehicle_used_by_trip_cannot_be_deleted(client):
    driver = await make_user(driver_status="verified")
    vid = await make_vehicle(driver)
    await make_trip(client, driver, vid)
    resp = await client.delete(f"/vehicles/{vid}", headers=auth(driver))
    assert resp.status_code == 409


async def test_created_vehicle_can_publish_trip(client):
    driver = await make_user(driver_status="verified")
    vid = (await create(client, driver)).json()["vehicle_id"]
    trip = await make_trip(client, driver, uuid.UUID(vid), seats=4)
    assert trip["vehicle_id"] == vid
