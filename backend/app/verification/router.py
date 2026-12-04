from fastapi import APIRouter, File, UploadFile, status

from app.auth.deps import CurrentUser
from app.core.deps import DbSession
from app.verification import service
from app.verification.schemas import DriverVerificationOut, IdentityVerificationOut

verification_router = APIRouter(prefix="/verification", tags=["verification"])


@verification_router.get("/driver/me", response_model=DriverVerificationOut)
async def get_driver_verification(user: CurrentUser, session: DbSession):
    return await service.get_status(session, user)


@verification_router.post(
    "/driver", response_model=DriverVerificationOut, status_code=status.HTTP_201_CREATED
)
async def submit_driver_verification(
    user: CurrentUser,
    session: DbSession,
    document: UploadFile = File(...),
):
    return await service.submit_document(session, user, document)


@verification_router.get("/identity/me", response_model=IdentityVerificationOut)
async def get_identity_verification(user: CurrentUser, session: DbSession):
    return await service.get_identity_status(session, user)


@verification_router.post(
    "/identity", response_model=IdentityVerificationOut, status_code=status.HTTP_201_CREATED
)
async def submit_identity_verification(
    user: CurrentUser,
    session: DbSession,
    document: UploadFile | None = File(None),
):
    return await service.submit_identity_document(session, user, document)
