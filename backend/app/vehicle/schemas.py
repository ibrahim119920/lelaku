import re
import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

VehicleType = Literal["car", "motorcycle"]

# Kapasitas = jumlah kursi penumpang (tanpa driver); dipakai sebagai batas available_seats trip.
MAX_CAPACITY: dict[str, int] = {"car": 7, "motorcycle": 1}


def normalize_plate(value: str) -> str:
    """'ab1234cd' / 'AB  1234 cd' -> 'AB 1234 CD' supaya cek unik tidak bisa diakali spasi/huruf kecil.

    Format pelat Indonesia: kode wilayah (1–2 huruf), nomor (1–4 digit), akhiran opsional (1–3 huruf).
    """
    compact = re.sub(r"\s+", "", value).upper()
    match = re.fullmatch(r"([A-Z]{1,2})(\d{1,4})([A-Z]{0,3})", compact)
    if match is None:
        raise ValueError("Nomor polisi tidak valid, contoh: AB 1234 CD.")
    region, number, suffix = match.groups()
    return f"{region} {number}" + (f" {suffix}" if suffix else "")


class _VehicleFields(BaseModel):
    @field_validator("plate_number", check_fields=False)
    @classmethod
    def _plate(cls, value: str | None) -> str | None:
        return None if value is None else normalize_plate(value)

    @field_validator("brand", "model", check_fields=False)
    @classmethod
    def _strip(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("Tidak boleh kosong.")
        return value


class VehicleCreate(_VehicleFields):
    type: VehicleType
    brand: str = Field(min_length=1, max_length=64)
    model: str = Field(min_length=1, max_length=64)
    plate_number: str = Field(min_length=3, max_length=32)
    capacity: int = Field(ge=1, le=7, strict=True)


class VehicleUpdate(_VehicleFields):
    """Semua field opsional; field yang tidak dikirim (atau null) tidak diubah."""

    type: VehicleType | None = None
    brand: str | None = Field(None, min_length=1, max_length=64)
    model: str | None = Field(None, min_length=1, max_length=64)
    plate_number: str | None = Field(None, min_length=3, max_length=32)
    capacity: int | None = Field(None, ge=1, le=7, strict=True)


class VehicleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    vehicle_id: uuid.UUID
    driver_id: uuid.UUID
    type: str
    brand: str
    model: str
    plate_number: str
    capacity: int
