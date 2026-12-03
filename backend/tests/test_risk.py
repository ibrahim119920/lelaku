import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import update

from app.auth.models import DriverProfile, Vehicle
from app.core.database import SessionLocal
from app.risk.features import RISK_FEATURES, ROAD_FEATURES, TripContext, is_dark_hour
from app.risk.predictor import ARTIFACT_PATH, RiskPredictor
from app.risk.service import build_context
from app.trip.models import Trip, TripStatus
from tests.conftest import MALIOBORO, PRAMBANAN, UGM, auth, make_trip, make_user, make_vehicle, tomorrow_wib

SAFE = TripContext(
    local_hour=10, local_weekday=2, is_motorcycle=False, distance_km=5.0, driver_completed_trips=80,
    driver_avg_rating=4.9, driver_total_ratings=60, driver_cancel_rate=0.0, driver_report_count=0,
)
RISKY = TripContext(
    local_hour=2, local_weekday=6, is_motorcycle=True, distance_km=70.0, driver_completed_trips=1,
    driver_avg_rating=3.0, driver_total_ratings=5, driver_cancel_rate=0.4, driver_report_count=4,
)


@pytest.fixture(scope="module")
def predictor() -> RiskPredictor:
    return RiskPredictor.load()


# ---------- Model & fitur ----------


def test_artifact_loads_with_matching_features(predictor):
    assert ARTIFACT_PATH.exists()
    assert predictor.model_version.startswith("risk-v1-")
    assert len(SAFE.road_row()) == len(ROAD_FEATURES)
    assert len(SAFE.risk_row(0.2)) == len(RISK_FEATURES)


def test_artifact_rejects_feature_mismatch():
    artifact = {"road_features": ("hour",), "risk_features": RISK_FEATURES}
    with pytest.raises(ValueError):
        RiskPredictor(artifact)


def test_dark_hours_follow_jogja_daylight():
    assert [h for h in range(24) if is_dark_hour(h)] == [0, 1, 2, 3, 4, 5, 18, 19, 20, 21, 22, 23]


def test_prediction_shape_and_ordering(predictor):
    safe, risky = predictor.predict(SAFE), predictor.predict(RISKY)
    for result in (safe, risky):
        assert result.risk_level in {"low", "medium", "high"}
        assert 0 <= result.risk_score <= 1
        assert abs(sum(result.probabilities.values()) - 1) < 0.01
        assert 0 < result.road_ksi_prob < 1
    assert safe.risk_level == "low" and safe.top_factors == []
    assert risky.risk_level == "high"
    assert risky.risk_score > safe.risk_score
    assert 1 <= len(risky.top_factors) <= 3
    impacts = [f.impact for f in risky.top_factors]
    assert impacts == sorted(impacts, reverse=True)


def test_behavior_features_raise_risk(predictor):
    """Driver yang sering batal dan dilaporkan harus lebih berisiko dari driver yang sama tanpa riwayat itu."""
    base = dict(vars(SAFE)) | {"driver_completed_trips": 20, "driver_total_ratings": 10, "driver_avg_rating": 4.6}
    clean = predictor.predict(TripContext(**base))
    troubled = predictor.predict(TripContext(**base | {"driver_cancel_rate": 0.35, "driver_report_count": 3}))
    assert troubled.risk_score > clean.risk_score
    assert {f.feature for f in troubled.top_factors} & {"driver_cancel_rate", "driver_report_count"}


def test_motorcycle_at_night_has_higher_road_risk(predictor):
    day_car = predictor.road_ksi_prob(SAFE)
    night_motor = predictor.road_ksi_prob(TripContext(**vars(SAFE) | {"local_hour": 2, "is_motorcycle": True}))
    assert night_motor > day_car


# ---------- Konteks dari database ----------


async def test_build_context_from_database(client):
    driver = await make_user("Driver", driver_status="verified")
    async with SessionLocal() as session:
        motor = Vehicle(driver_id=driver, type="motorcycle", brand="Honda", model="Beat",
                        plate_number=f"AB {uuid.uuid4().int % 9999} ZZ", capacity=1)
        session.add(motor)
        await session.commit()
        motor_id = motor.vehicle_id
    departure = tomorrow_wib(21)
    trip = await make_trip(client, driver, motor_id, origin=UGM, destination=PRAMBANAN, departure=departure, seats=1)
    # Riwayat: 3 trip selesai dan 1 dibatalkan -> rasio batal 25%.
    for status in (TripStatus.completed, TripStatus.completed, TripStatus.completed, TripStatus.cancelled):
        other = await make_trip(client, driver, motor_id, seats=1)
        async with SessionLocal() as session:
            await session.execute(update(Trip).where(Trip.trip_id == uuid.UUID(other["trip_id"])).values(status=status))
            await session.commit()
    async with SessionLocal() as session:
        await session.execute(
            update(DriverProfile).where(DriverProfile.user_id == driver).values(avg_rating_driver=4.2, total_ratings_driver=3)
        )
        await session.commit()
        context = await build_context(session, await session.get(Trip, uuid.UUID(trip["trip_id"])))

    assert context.local_hour == 21 and context.is_dark
    assert context.local_weekday == departure.weekday()
    assert context.is_motorcycle
    assert 10 < context.distance_km < 15  # UGM -> Prambanan ±12 km
    assert context.driver_completed_trips == 3
    assert context.driver_cancel_rate == pytest.approx(0.25)
    assert context.driver_avg_rating == pytest.approx(4.2)
    assert context.driver_total_ratings == 3
    assert context.driver_report_count == 0


async def test_unrated_driver_uses_zero_rating(client):
    driver = await make_user(driver_status="verified")
    trip = await make_trip(client, driver, await make_vehicle(driver))
    async with SessionLocal() as session:
        context = await build_context(session, await session.get(Trip, uuid.UUID(trip["trip_id"])))
    assert context.driver_total_ratings == 0 and context.driver_avg_rating == 0
    assert context.driver_completed_trips == 0 and context.driver_cancel_rate == 0
    assert not context.is_motorcycle


# ---------- Endpoint ----------


async def test_risk_endpoint(client):
    driver = await make_user(driver_status="verified")
    trip = await make_trip(client, driver, await make_vehicle(driver), origin=UGM, destination=MALIOBORO)
    passenger = await make_user()

    resp = await client.get(f"/trips/{trip['trip_id']}/risk", headers=auth(passenger))
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["trip_id"] == trip["trip_id"]
    assert body["risk_level"] in {"low", "medium", "high"}
    assert set(body["probabilities"]) == {"low", "medium", "high"}
    assert body["model_version"].startswith("risk-v1-")
    for factor in body["top_factors"]:
        assert factor["feature"] in RISK_FEATURES and factor["message"]


async def test_risk_endpoint_guards(client):
    user = await make_user()
    assert (await client.get(f"/trips/{uuid.uuid4()}/risk")).status_code == 401
    assert (await client.get(f"/trips/{uuid.uuid4()}/risk", headers=auth(user))).status_code == 404
    assert (await client.get("/trips/bukan-uuid/risk", headers=auth(user))).status_code == 422


async def test_risk_endpoint_departure_in_utc_is_converted_to_wib(client):
    """departure 15.00 UTC = 22.00 WIB, jadi harus dianggap gelap."""
    driver = await make_user(driver_status="verified")
    departure = (datetime.now(UTC) + timedelta(days=2)).replace(hour=15, minute=0, second=0, microsecond=0)
    trip = await make_trip(client, driver, await make_vehicle(driver), departure=departure)
    async with SessionLocal() as session:
        context = await build_context(session, await session.get(Trip, uuid.UUID(trip["trip_id"])))
    assert context.local_hour == 22 and context.is_dark
