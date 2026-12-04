"""Verifikasi driver sementara: unggah dokumen langsung menandai driver terverifikasi.

CATATAN KEAMANAN: alur ini sengaja dibuat untuk demo/early deployment. Tidak ada
review admin, jadi siapa pun yang bisa login dapat mengunggah dokumen apa pun dan
langsung menjadi driver terverifikasi. Ganti dengan alur review admin sebelum
dipakai untuk pengguna umum.
"""

import uuid
from pathlib import Path

from fastapi import UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import DriverProfile, User
from app.core.config import get_settings
from app.core.exceptions import BadRequestError
from app.verification.schemas import DriverVerificationOut, IdentityVerificationOut

ALLOWED_SIGNATURES = (
    (b"\xff\xd8\xff", ".jpg"),
    (b"\x89PNG\r\n\x1a\n", ".png"),
    (b"%PDF", ".pdf"),
)
CHUNK_SIZE = 1024 * 1024


def _detect_suffix(head: bytes) -> str | None:
    for signature, suffix in ALLOWED_SIGNATURES:
        if head.startswith(signature):
            return suffix
    return None


def _upload_root() -> Path:
    return Path(get_settings().upload_dir).resolve()


async def _save_upload(subdir: str, user_id: uuid.UUID, document: UploadFile) -> str:
    head = await document.read(8)
    suffix = _detect_suffix(head)
    if suffix is None:
        raise BadRequestError("Dokumen harus berupa JPG, PNG, atau PDF.")

    settings = get_settings()
    folder = _upload_root() / subdir / str(user_id)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{uuid.uuid4().hex}{suffix}"

    size = 0
    try:
        with path.open("wb") as output:
            output.write(head)
            size = len(head)
            while chunk := await document.read(CHUNK_SIZE):
                size += len(chunk)
                if size > settings.max_upload_bytes:
                    raise BadRequestError("Ukuran dokumen maksimal 5 MB.")
                output.write(chunk)
    except Exception:
        path.unlink(missing_ok=True)
        raise

    if size == 0:
        path.unlink(missing_ok=True)
        raise BadRequestError("Dokumen kosong.")

    return path.relative_to(_upload_root()).as_posix()


async def get_status(session: AsyncSession, user: User) -> DriverVerificationOut:
    profile = await session.get(DriverProfile, user.user_id)
    return DriverVerificationOut(
        status=profile.verification_status if profile else user.identity_status,
        document_url=profile.document_url if profile else None,
    )


async def submit_document(
    session: AsyncSession, user: User, document: UploadFile
) -> DriverVerificationOut:
    relative = await _save_upload("driver", user.user_id, document)

    profile = await session.get(DriverProfile, user.user_id)
    if profile is None:
        profile = DriverProfile(user_id=user.user_id, verification_status="verified")
        session.add(profile)
    else:
        profile.verification_status = "verified"
    profile.document_url = relative
    # Verifikasi driver juga memverifikasi identitas akun (KTP).
    user.identity_status = "verified"
    await session.commit()

    return DriverVerificationOut(status="verified", document_url=relative)


async def get_identity_status(session: AsyncSession, user: User) -> IdentityVerificationOut:
    return IdentityVerificationOut(status=user.identity_status)


async def submit_identity_document(
    session: AsyncSession, user: User, document: UploadFile | None
) -> IdentityVerificationOut:
    """Verifikasi identitas penumpang sementara: unggah = langsung verified.

    Dokumen opsional (formulir penumpang membolehkan tanpa berkas); tanpa
    dokumen pun status langsung menjadi verified, sama seperti alur driver.
    """
    relative: str | None = None
    if document is not None and document.filename:
        relative = await _save_upload("identity", user.user_id, document)
    user.identity_status = "verified"
    await session.commit()

    return IdentityVerificationOut(status="verified", document_url=relative)
