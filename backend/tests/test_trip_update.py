from tests.conftest import (
    MALIOBORO,
    NEAR_UGM,
    PRAMBANAN,
    auth,
    future,
    make_trip,
    make_trip_with_passenger,
    make_user,
    make_vehicle,
)


async def setup_trip(client, *, capacity=4, seats=3):
    driver = await make_user("Driver", driver_status="verified")
    vehicle = await make_vehicle(driver, capacity=capacity)
    trip = await make_trip(client, driver, vehicle, seats=seats, cost=10000)
    return driver, trip


async def test_update_trip_fields(client):
    driver, trip = await setup_trip(client)
    departure = future(48)
    resp = await client.patch(
        f"/trips/{trip['trip_id']}",
        json={
            "origin": NEAR_UGM,
            "destination": PRAMBANAN,
            "departure_time": departure.isoformat(),
            "available_seats": 4,
            "cost_per_seat": 12000,
        },
        headers=auth(driver),
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["origin"] == NEAR_UGM
    assert body["destination"] == PRAMBANAN
    assert body["available_seats"] == 4
    assert body["estimated_total_cost"] == 48000
    assert body["status"] == "published"

    # Field yang tidak dikirim tidak berubah.
    partial = await client.patch(f"/trips/{trip['trip_id']}", json={"cost_per_seat": 5000}, headers=auth(driver))
    assert partial.json()["destination"] == PRAMBANAN
    assert partial.json()["estimated_total_cost"] == 20000


async def test_update_trip_location_labels(client):
    driver, trip = await setup_trip(client)
    url = f"/trips/{trip['trip_id']}"

    resp = await client.patch(
        url,
        json={
            "origin": NEAR_UGM,
            "origin_label": "Gerbang UGM",
            "origin_subtitle": "Sleman, DIY",
            "destination": PRAMBANAN,
            "destination_label": "Candi Prambanan",
            "destination_subtitle": "Klaten, Jateng",
        },
        headers=auth(driver),
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["origin_label"] == "Gerbang UGM"
    assert resp.json()["origin_subtitle"] == "Sleman, DIY"
    assert resp.json()["destination_label"] == "Candi Prambanan"
    assert resp.json()["destination_subtitle"] == "Klaten, Jateng"

    # Label bisa diubah tanpa mengubah koordinat.
    label_only = await client.patch(url, json={"destination_label": "Candi Prambanan, Klaten"}, headers=auth(driver))
    assert label_only.status_code == 200, label_only.text
    assert label_only.json()["destination_label"] == "Candi Prambanan, Klaten"

    # Kalau koordinat diganti tanpa label baru, label lama tidak boleh tertinggal.
    cleared = await client.patch(url, json={"origin": MALIOBORO}, headers=auth(driver))
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["origin_label"] is None
    assert cleared.json()["origin_subtitle"] is None

    too_long = await client.patch(url, json={"origin_label": "x" * 501}, headers=auth(driver))
    assert too_long.status_code == 422


async def test_update_trip_guards(client):
    driver, trip = await setup_trip(client, capacity=4)
    other = await make_user(driver_status="verified")
    url = f"/trips/{trip['trip_id']}"

    assert (await client.patch(url, json={"cost_per_seat": 1})).status_code == 401
    assert (await client.patch(url, json={"cost_per_seat": 1}, headers=auth(other))).status_code == 403
    assert (await client.patch(url, json={}, headers=auth(driver))).status_code == 400
    assert (await client.patch(url, json={"available_seats": 5}, headers=auth(driver))).status_code == 400
    assert (await client.patch(url, json={"available_seats": 0}, headers=auth(driver))).status_code == 400
    past = {"departure_time": future(-1).isoformat()}
    assert (await client.patch(url, json=past, headers=auth(driver))).status_code == 400
    naive = {"departure_time": "2030-01-01T07:00:00"}
    assert (await client.patch(url, json=naive, headers=auth(driver))).status_code == 422


async def test_update_trip_vehicle_must_be_owned_and_fit(client):
    driver, trip = await setup_trip(client, capacity=4, seats=3)
    other = await make_user(driver_status="verified")
    foreign = await make_vehicle(other)
    small = await make_vehicle(driver, capacity=2)
    url = f"/trips/{trip['trip_id']}"

    assert (await client.patch(url, json={"vehicle_id": str(foreign)}, headers=auth(driver))).status_code == 403
    # Kendaraan baru 2 kursi tidak cukup untuk 3 kursi trip.
    assert (await client.patch(url, json={"vehicle_id": str(small)}, headers=auth(driver))).status_code == 400
    ok = await client.patch(url, json={"vehicle_id": str(small), "available_seats": 2}, headers=auth(driver))
    assert ok.status_code == 200
    assert ok.json()["vehicle_id"] == str(small)


async def test_update_trip_only_when_published(client):
    driver, trip = await setup_trip(client)
    url = f"/trips/{trip['trip_id']}"
    await client.patch(f"{url}/status", json={"status": "ongoing"}, headers=auth(driver))
    assert (await client.patch(url, json={"cost_per_seat": 1}, headers=auth(driver))).status_code == 409


async def test_update_trip_with_passenger_only_seats(client):
    # Trip 3 kursi di kendaraan kapasitas 4: setelah 1 penumpang diterima, sisa 2.
    driver, _, trip = await make_trip_with_passenger(client, seats=3)
    url = f"/trips/{trip['trip_id']}"

    for change in (
        {"destination": MALIOBORO},
        {"departure_time": future(30).isoformat()},
        {"cost_per_seat": 1},
    ):
        assert (await client.patch(url, json=change, headers=auth(driver))).status_code == 409, change

    # Sisa kursi boleh diubah selama total (sisa + penumpang) ≤ kapasitas 4.
    assert (await client.patch(url, json={"available_seats": 4}, headers=auth(driver))).status_code == 400
    ok = await client.patch(url, json={"available_seats": 3}, headers=auth(driver))
    assert ok.status_code == 200
    assert ok.json()["estimated_total_cost"] == 40000  # 10000 × (3 sisa + 1 penumpang)
    # Menutup pemesanan (0 sisa kursi) boleh karena sudah ada penumpang.
    assert (await client.patch(url, json={"available_seats": 0}, headers=auth(driver))).status_code == 200
