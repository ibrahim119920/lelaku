"""Jalankan backend dengan database E2E yang sudah di-seed.

Dipakai oleh `playwright.config.ts`:
    python -m scripts.run_e2e_server

Database tujuan wajib mengandung "e2e" atau "test" karena script akan
menghapus dan membuat ulang seluruh tabel.
"""

import asyncio
import os
from urllib.parse import urlsplit

DEFAULT_DATABASE_URL = "postgresql+asyncpg://postgres:postgres@localhost:55432/lelaku_e2e"


def configure_environment() -> None:
    database_url = os.environ.get("E2E_DATABASE_URL", DEFAULT_DATABASE_URL)
    database_name = urlsplit(database_url).path.lstrip("/").lower()
    if "e2e" not in database_name and "test" not in database_name:
        raise SystemExit(
            "E2E_DATABASE_URL harus menunjuk ke database khusus E2E/test, "
            f"bukan '{database_name}'. Script ini menghapus seluruh tabel."
        )

    os.environ["DATABASE_URL"] = database_url
    os.environ.setdefault("APP_ENV", "development")
    os.environ.setdefault("CORS_ORIGINS", "http://localhost:3000")


def main() -> None:
    configure_environment()

    # Import setelah env diatur agar engine memakai database E2E.
    from scripts.seed_e2e import reset_and_seed

    asyncio.run(reset_and_seed())

    import uvicorn

    uvicorn.run(
        "app.main:app",
        host="127.0.0.1",
        port=int(os.environ.get("E2E_API_PORT", "8000")),
        log_level="warning",
    )


if __name__ == "__main__":
    main()
