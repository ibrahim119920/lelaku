"""Seed database khusus E2E untuk Playwright.

JANGAN arahkan ke database development/Supabase. Script ini menghapus seluruh tabel
di database yang dituju.
"""

import asyncio
import os
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import text

import app.models  # noqa: F401  (daftarkan semua tabel)
from app.auth.models import DriverProfile, User, Vehicle
from app.core.database import Base, SessionLocal, engine
from app.core.security import hash_password
from app.trip.models import Trip, TripStatus

PASSWORD = "lelaku123"
DRIVER_EMAIL = "driver@e2e.lelaku.example.com"
PASSENGER_EMAIL = "passenger@e2e.lelaku.example.com"

UGM = (-7.7713, 110.3776)
MALIOBORO = (-7.7925, 110.3658)


async def reset_and_seed() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.execute(text("DROP TYPE IF EXISTS trip_status"))
        await conn.run_sync(Base.metadata.create_all)

    password_hash = await hash_password(PASSWORD)
    async with SessionLocal() as session:
        driver = User(
            name="Driver E2E",
            email=DRIVER_EMAIL,
            phone="081200000001",
            password_hash=password_hash,
            identity_status="verified",
        )
        passenger = User(
            name="Passenger E2E",
            email=PASSENGER_EMAIL,
            phone="081200000002",
            password_hash=password_hash,
            identity_status="verified",
        )
        session.add_all([driver, passenger])
        await session.flush()

        session.add(
            DriverProfile(
                user_id=driver.user_id,
                verification_status="verified",
                avg_rating_driver=4.8,
                total_ratings_driver=20,
                total_trips_as_driver=30,
            )
        )
        vehicle = Vehicle(
            driver_id=driver.user_id,
            type="car",
            brand="Toyota",
            model="Avanza",
            plate_number="AB 1234 E2E",
            capacity=4,
        )
        session.add(vehicle)
        await session.flush()

        local_departure = (datetime.now(ZoneInfo("Asia/Jakarta")) + timedelta(days=1)).replace(
            hour=10, minute=0, second=0, microsecond=0
        )
        trip = Trip(
            driver_id=driver.user_id,
            vehicle_id=vehicle.vehicle_id,
            origin_lat=UGM[0],
            origin_lng=UGM[1],
            destination_lat=MALIOBORO[0],
            destination_lng=MALIOBORO[1],
            departure_time=local_departure.astimezone(UTC),
            available_seats=3,
            status=TripStatus.published,
            cost_per_seat=10000,
            estimated_total_cost=30000,
        )
        session.add(trip)
        await session.commit()

    await engine.dispose()


if __name__ == "__main__":
    if os.environ.get("APP_ENV") != "development":
        raise SystemExit("Set APP_ENV=development sebelum menjalankan seed E2E.")
    asyncio.run(reset_and_seed())
