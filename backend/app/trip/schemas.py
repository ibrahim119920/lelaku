import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator, model_validator

from app.trip.models import Trip, TripStatus

LABEL_MAX_LENGTH = 500


def _normalize_label(value: object) -> object:
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value


class LatLng(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


# ---------- Trip ----------


class TripCreate(BaseModel):
    vehicle_id: uuid.UUID
    origin: LatLng
    destination: LatLng
    origin_label: str | None = Field(default=None, max_length=LABEL_MAX_LENGTH)
    origin_subtitle: str | None = Field(default=None, max_length=LABEL_MAX_LENGTH)
    destination_label: str | None = Field(default=None, max_length=LABEL_MAX_LENGTH)
    destination_subtitle: str | None = Field(default=None, max_length=LABEL_MAX_LENGTH)
    departure_time: AwareDatetime = Field(description="ISO 8601 dengan offset, mis. 2026-10-01T07:30:00+07:00")
    available_seats: int = Field(ge=1)
    cost_per_seat: float = Field(ge=0)

    @field_validator("origin_label", "origin_subtitle", "destination_label", "destination_subtitle", mode="before")
    @classmethod
    def normalize_labels(cls, value: object) -> object:
        return _normalize_label(value)


class TripUpdate(BaseModel):
    """Semua field opsional; field yang tidak dikirim (atau null) tidak diubah.

    `available_seats` adalah sisa kursi yang masih bisa dipesan (penumpang yang sudah diterima tidak dihitung).
    """

    vehicle_id: uuid.UUID | None = None
    origin: LatLng | None = None
    destination: LatLng | None = None
    origin_label: str | None = Field(default=None, max_length=LABEL_MAX_LENGTH)
    origin_subtitle: str | None = Field(default=None, max_length=LABEL_MAX_LENGTH)
    destination_label: str | None = Field(default=None, max_length=LABEL_MAX_LENGTH)
    destination_subtitle: str | None = Field(default=None, max_length=LABEL_MAX_LENGTH)
    departure_time: AwareDatetime | None = None
    available_seats: int | None = Field(None, ge=0)
    cost_per_seat: float | None = Field(None, ge=0)

    @field_validator("origin_label", "origin_subtitle", "destination_label", "destination_subtitle", mode="before")
    @classmethod
    def normalize_labels(cls, value: object) -> object:
        return _normalize_label(value)


class TripStatusUpdate(BaseModel):
    status: Literal["ongoing", "completed", "cancelled"]


class TripOut(BaseModel):
    trip_id: uuid.UUID
    driver_id: uuid.UUID
    vehicle_id: uuid.UUID
    origin: LatLng
    destination: LatLng
    origin_label: str | None
    origin_subtitle: str | None
    destination_label: str | None
    destination_subtitle: str | None
    departure_time: datetime
    available_seats: int
    status: TripStatus
    estimated_total_cost: float
    cost_per_seat: float

    @classmethod
    def from_model(cls, trip: Trip) -> "TripOut":
        return cls(
            trip_id=trip.trip_id,
            driver_id=trip.driver_id,
            vehicle_id=trip.vehicle_id,
            origin=LatLng(lat=trip.origin_lat, lng=trip.origin_lng),
            destination=LatLng(lat=trip.destination_lat, lng=trip.destination_lng),
            origin_label=trip.origin_label,
            origin_subtitle=trip.origin_subtitle,
            destination_label=trip.destination_label,
            destination_subtitle=trip.destination_subtitle,
            departure_time=trip.departure_time,
            available_seats=trip.available_seats,
            status=trip.status,
            estimated_total_cost=trip.estimated_total_cost,
            cost_per_seat=trip.cost_per_seat,
        )


class DriverInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: uuid.UUID
    name: str
    profile_photo: str | None
    avg_rating_driver: float
    total_ratings_driver: int


class VehicleInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    vehicle_id: uuid.UUID
    type: str
    brand: str
    model: str
    plate_number: str
    capacity: int


class TripDetailOut(TripOut):
    driver: DriverInfo
    vehicle: VehicleInfo


class RecommendedTripOut(BaseModel):
    trip: TripOut
    origin_distance_km: float
    destination_distance_km: float
    time_diff_minutes: float
    score: float


class SearchTripOut(TripOut):
    """Hasil pencarian beserta kecocokannya terhadap kueri (titik/jam yang diketik user)."""

    origin_distance_km: float | None = None
    destination_distance_km: float | None = None
    time_diff_minutes: float | None = None
    score: float | None = None


class JoinedTripOut(TripOut):
    member_status: str


# ---------- Riderequest ----------


class RideRequestCreate(BaseModel):
    """Titik jemput berupa teks, koordinat, atau keduanya (minimal salah satu).

    Jika hanya `pickup_location` yang dikirim, `pickup` diisi otomatis dengan "lat,lng".
    Untuk tampilan yang ramah, kirim keduanya: alamat hasil reverse geocoding di `pickup`
    dan koordinatnya di `pickup_location`.
    """

    pickup: str | None = Field(None, min_length=1, max_length=255, description="Alamat atau nama titik jemput")
    pickup_location: LatLng | None = Field(None, description="Koordinat titik jemput (GPS atau pin di peta)")

    @model_validator(mode="after")
    def _require_pickup(self) -> "RideRequestCreate":
        if self.pickup is None and self.pickup_location is None:
            raise ValueError("Isi `pickup` (teks) atau `pickup_location` (koordinat).")
        return self


class RideRequestDecision(BaseModel):
    status: Literal["accepted", "rejected"]


class RideRequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    request_id: uuid.UUID
    trip_id: uuid.UUID
    requester_id: uuid.UUID
    pickup: str
    pickup_location: LatLng | None = None
    status: str
    created_at: datetime

    @model_validator(mode="before")
    @classmethod
    def _collect_pickup_location(cls, data: Any) -> Any:
        # Model ORM menyimpan koordinat di dua kolom; keluarannya satu objek {lat, lng}.
        if isinstance(data, dict) or not hasattr(data, "pickup_lat"):
            return data
        location = (
            None
            if data.pickup_lat is None or data.pickup_lng is None
            else {"lat": data.pickup_lat, "lng": data.pickup_lng}
        )
        return {
            "request_id": data.request_id,
            "trip_id": data.trip_id,
            "requester_id": data.requester_id,
            "pickup": data.pickup,
            "pickup_location": location,
            "status": data.status,
            "created_at": data.created_at,
        }


class RequesterInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: uuid.UUID
    name: str
    profile_photo: str | None
    avg_rating: float
    total_ratings: int


class RideRequestWithRequesterOut(RideRequestOut):
    requester: RequesterInfo


class MyRideRequestOut(RideRequestOut):
    trip: TripOut


# ---------- Tripmember ----------


class TripMemberOut(BaseModel):
    user_id: uuid.UUID
    name: str
    profile_photo: str | None
    role: Literal["driver", "passenger"]
    trip_member_id: uuid.UUID | None = Field(description="null untuk driver (anggota implisit)")
    status: str


# ---------- Rating ----------


class RatingCreate(BaseModel):
    rated_user_id: uuid.UUID
    role_context: Literal["driver_to_passenger", "passenger_to_driver"]
    score: int = Field(ge=1, le=5, strict=True)


class RatingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    rating_id: uuid.UUID
    trip_id: uuid.UUID
    rater_id: uuid.UUID
    rated_user_id: uuid.UUID
    role_context: str
    score: int


class ReceivedRatingOut(RatingOut):
    rater_name: str
    trip_departure_time: datetime


# ---------- Peta & titik jemput ----------


class MapBounds(BaseModel):
    min_lat: float
    max_lat: float
    min_lng: float
    max_lng: float


class MapPickupOut(BaseModel):
    request_id: uuid.UUID
    requester_id: uuid.UUID
    requester_name: str
    status: Literal["pending", "accepted"]
    pickup: str
    location: LatLng | None = Field(description="null bila request hanya berisi teks")
    is_mine: bool


class TripMapOut(BaseModel):
    trip_id: uuid.UUID
    status: TripStatus
    origin: LatLng
    destination: LatLng
    route_distance_km: float = Field(description="Jarak garis lurus origin -> destination, bukan jarak jalan")
    route_geometry: Literal["straight_line"] = "straight_line"
    bounds: MapBounds = Field(description="Kotak yang memuat rute dan semua titik jemput yang terlihat")
    pickups: list[MapPickupOut]


class PickupOptionOut(BaseModel):
    kind: Literal["balanced", "at_location", "on_route"]
    location: LatLng
    walk_km: float = Field(description="Jarak jalan kaki penumpang dari lokasinya ke titik jemput")
    driver_detour_km: float = Field(description="Perkiraan tambahan jarak driver (pergi-pulang di luar rute)")
    along_route_km: float = Field(description="Posisi titik jemput di sepanjang rute dari origin")
    acceptable: bool = Field(description="false bila detour driver melebihi batas wajar")


class PickupSuggestionOut(BaseModel):
    trip_id: uuid.UUID
    passenger_location: LatLng
    route_distance_km: float
    distance_to_route_km: float
    max_walk_km: float
    max_driver_detour_km: float
    recommended: PickupOptionOut
    alternatives: list[PickupOptionOut]
    method: Literal["straight_line_heuristic"] = "straight_line_heuristic"


# ---------- Lokasi live ----------


class LocationUpdate(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    accuracy_m: float | None = Field(default=None, ge=0, description="Akurasi GPS dalam meter, bila tersedia")


class DriverLocationOut(BaseModel):
    lat: float
    lng: float
    accuracy_m: float | None = None
    recorded_at: datetime


class ParticipantLocationOut(BaseModel):
    user_id: uuid.UUID
    lat: float
    lng: float
    accuracy_m: float | None = None
    recorded_at: datetime


class LiveLocationsOut(BaseModel):
    trip_id: uuid.UUID
    status: TripStatus
    driver: DriverLocationOut | None = Field(description="null bila driver belum membagikan lokasi")
    participants: list[ParticipantLocationOut] = Field(
        default_factory=list, description="Lokasi live peserta (di luar driver) yang sedang berbagi"
    )
