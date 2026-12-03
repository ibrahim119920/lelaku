# E2E Playwright

Test ini menjalankan frontend dan backend sungguhan dengan database khusus E2E.

## Prasyarat

- PostgreSQL berjalan.
- Database `lelaku_e2e` sudah dibuat.
- Dependency frontend dan backend sudah terpasang.
- Browser Chromium Playwright sudah terpasang.

```bash
cd frontend
npx playwright install chromium
```

Jika database memakai port/kredensial lain:

```bash
export E2E_DATABASE_URL="postgresql+asyncpg://postgres:postgres@localhost:5432/lelaku_e2e"
```

Di Windows PowerShell:

```powershell
$env:E2E_DATABASE_URL = "postgresql+asyncpg://postgres:postgres@localhost:5432/lelaku_e2e"
```

## Menjalankan

```bash
cd frontend
npm run test:e2e
```

Konfigurasi `playwright.config.ts` menjalankan:

- `python -m scripts.run_e2e_server` dari folder `backend/`;
- `npm run dev` dari folder `frontend/`.

Kedua server memakai database E2E. Script seed akan menghapus dan membuat ulang
tabel di database tersebut.

Jika Python virtual environment tidak otomatis terdeteksi, set:

```bash
export E2E_PYTHON="../.venv/Scripts/python.exe"
```
