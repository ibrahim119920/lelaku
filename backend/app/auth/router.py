from fastapi import APIRouter, Request, Response, status

from app.auth import service
from app.auth.deps import CurrentUser
from app.auth.schemas import (
    LoginRequest,
    ProfileUpdateRequest,
    PublicUser,
    RegisterRequest,
    UserDataEnvelope,
)
from app.core.config import get_settings
from app.core.deps import DbSession

auth_router = APIRouter(prefix="/auth", tags=["auth"])
profile_router = APIRouter(prefix="/profile", tags=["profile"])


def _no_store(response: Response) -> None:
    # Response berisi data akun/sesi; jangan biarkan di-cache browser atau proxy.
    response.headers["Cache-Control"] = "no-store"


def _envelope(user) -> UserDataEnvelope:
    return UserDataEnvelope(data=PublicUser.model_validate(user))


def _set_session_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    # Produksi memakai subdomain terpisah (app.* vs api.*) dalam satu domain
    # induk: cookie diikat ke COOKIE_DOMAIN agar dibaca keduanya (first-party
    # di kedua sisi, SameSite=Lax cukup). Dev/localhost: host-only + Lax.
    cookie_domain = settings.cookie_domain.strip() or None
    response.set_cookie(
        key=settings.session_cookie_name,
        value=token,
        max_age=settings.session_ttl_seconds,
        httponly=True,
        secure=settings.secure_cookie,
        samesite="lax",
        domain=cookie_domain,
        path="/",
    )


@auth_router.post("/register", response_model=UserDataEnvelope, status_code=status.HTTP_201_CREATED)
async def register(data: RegisterRequest, response: Response, session: DbSession):
    _no_store(response)
    user, token, _expires_at = await service.register(session, data)
    _set_session_cookie(response, token)
    return _envelope(user)


@auth_router.post("/login", response_model=UserDataEnvelope)
async def login(data: LoginRequest, response: Response, session: DbSession):
    _no_store(response)
    user, token, _expires_at = await service.login(session, data)
    _set_session_cookie(response, token)
    return _envelope(user)


@auth_router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(request: Request, session: DbSession) -> Response:
    settings = get_settings()
    await service.logout(session, request.cookies.get(settings.session_cookie_name))
    response = Response(status_code=status.HTTP_204_NO_CONTENT, headers={"Cache-Control": "no-store"})
    cookie_domain = settings.cookie_domain.strip() or None
    # Hapus varian domain-shared dan varian host-only (cookie lama SameSite=None).
    for domain in (cookie_domain, None) if cookie_domain else (None,):
        response.delete_cookie(
            key=settings.session_cookie_name,
            path="/",
            httponly=True,
            secure=settings.secure_cookie,
            samesite="lax",
            domain=domain,
        )
    return response


@auth_router.get("/me", response_model=UserDataEnvelope)
async def me(user: CurrentUser, response: Response):
    _no_store(response)
    return _envelope(user)


@profile_router.get("", response_model=UserDataEnvelope)
async def get_profile(user: CurrentUser, response: Response):
    _no_store(response)
    return _envelope(user)


@profile_router.patch("", response_model=UserDataEnvelope)
async def update_profile(
    data: ProfileUpdateRequest, user: CurrentUser, response: Response, session: DbSession
):
    _no_store(response)
    return _envelope(await service.update_profile(session, user, data))
