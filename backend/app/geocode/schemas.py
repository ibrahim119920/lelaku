from pydantic import BaseModel


class CoordinatesOut(BaseModel):
    lat: float
    lng: float
    label: str
    title: str
    subtitle: str | None = None
    city: str | None = None


class ReverseOut(BaseModel):
    lat: float
    lng: float
    label: str
    title: str
    subtitle: str | None = None
    city: str | None = None
