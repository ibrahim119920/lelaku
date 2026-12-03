from pydantic import BaseModel


class DriverVerificationOut(BaseModel):
    status: str
    document_url: str | None = None
