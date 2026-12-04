"""Test alur verifikasi driver sementara (unggah = langsung verified)."""

from app.auth.models import DriverProfile, User
from app.core.config import get_settings
from app.core.database import SessionLocal
from tests.conftest import MALIOBORO, UGM, auth, future, make_user, make_vehicle

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 64


async def test_upload_marks_driver_verified(client, tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    user_id = await make_user()

    resp = await client.post(
        "/verification/driver",
        files={"document": ("ktp.jpg", JPEG, "image/jpeg")},
        headers=auth(user_id),
    )

    assert resp.status_code == 201, resp.text
    assert resp.json()["status"] == "verified"

    async with SessionLocal() as session:
        profile = await session.get(DriverProfile, user_id)
        user = await session.get(User, user_id)
    assert profile is not None
    assert profile.verification_status == "verified"
    assert profile.document_url is not None
    assert (tmp_path / profile.document_url).is_file()
    assert user.identity_status == "verified"

    status = await client.get("/verification/driver/me", headers=auth(user_id))
    assert status.status_code == 200
    assert status.json()["status"] == "verified"


async def test_upload_requires_login(client, tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    resp = await client.post(
        "/verification/driver",
        files={"document": ("ktp.jpg", JPEG, "image/jpeg")},
    )
    assert resp.status_code == 401


async def test_upload_rejects_wrong_type(client, tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    user_id = await make_user()
    resp = await client.post(
        "/verification/driver",
        files={"document": ("ktp.txt", b"bukan gambar", "text/plain")},
        headers=auth(user_id),
    )
    assert resp.status_code == 400
    assert "JPG" in resp.json()["detail"]


async def test_upload_rejects_oversized_file(client, tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    monkeypatch.setattr(get_settings(), "max_upload_bytes", 100)
    user_id = await make_user()
    resp = await client.post(
        "/verification/driver",
        files={"document": ("ktp.jpg", JPEG + b"0" * 200, "image/jpeg")},
        headers=auth(user_id),
    )
    assert resp.status_code == 400
    leftover = (
        [path for path in (tmp_path / "driver").rglob("*") if path.is_file()]
        if (tmp_path / "driver").exists()
        else []
    )
    assert leftover == []


async def test_verified_driver_can_publish_trip(client, tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    user_id = await make_user()
    vehicle_id = await make_vehicle(user_id)

    await client.post(
        "/verification/driver",
        files={"document": ("ktp.jpg", JPEG, "image/jpeg")},
        headers=auth(user_id),
    )
    resp = await client.post(
        "/trips",
        json={
            "vehicle_id": str(vehicle_id),
            "origin": UGM,
            "destination": MALIOBORO,
            "departure_time": future().isoformat(),
            "available_seats": 2,
            "cost_per_seat": 10000,
        },
        headers=auth(user_id),
    )
    assert resp.status_code == 201, resp.text


async def test_identity_upload_marks_passenger_verified(client, tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    user_id = await make_user()

    resp = await client.post(
        "/verification/identity",
        files={"document": ("ktp.jpg", JPEG, "image/jpeg")},
        headers=auth(user_id),
    )
    assert resp.status_code == 201, resp.text
    assert resp.json()["status"] == "verified"

    async with SessionLocal() as session:
        user = await session.get(User, user_id)
        profile = await session.get(DriverProfile, user_id)
    assert user.identity_status == "verified"
    # Verifikasi penumpang tidak membuat profil driver.
    assert profile is None


async def test_identity_without_document_still_verified(client):
    user_id = await make_user()
    resp = await client.post("/verification/identity", headers=auth(user_id))
    assert resp.status_code == 201, resp.text
    assert resp.json()["status"] == "verified"

    async with SessionLocal() as session:
        user = await session.get(User, user_id)
    assert user.identity_status == "verified"
