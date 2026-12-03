from pydantic import BaseModel


class CoordinatesOut(BaseModel):
    lat: float
    lng: float
    label: str
