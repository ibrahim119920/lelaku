# Lelaku Frontend

Next.js 15 + React 19. Kontrak API kanonik: [`../integration-docs/`](../integration-docs/README.md).

## Perintah

```bash
cd frontend
npm ci
npm run dev        # http://localhost:3000
npm run lint       # next lint (src + tests)
npm test           # vitest run (hanya tests/unit)
npm run typecheck  # tsc --noEmit
npm run build      # production build (PWA aktif)
npm run start      # jalankan hasil build
npm run test:e2e   # playwright (butuh backend + DB E2E)
```

## Environment

Salin `.env.example` menjadi `.env.local`:

| Variabel | Keterangan |
| --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | URL backend untuk request browser. |
| `BACKEND_API_URL` | URL backend untuk render server-side. |
| `NEXT_PUBLIC_ENABLE_SW` | `true` untuk mengaktifkan service worker di dev. |

## Struktur

```text
src/app/            # routes: (auth)/login, (auth)/register, (main)/, trips, vehicles, chat, verification, offline
src/features/       # auth, trips, vehicles, join-requests, chat, ratings, verification
src/lib/api/        # client fetch, types, geocode, use-api hook
src/components/     # ui (icon, skeleton, state-message, error-notice), layout (bottom-nav)
tests/unit/         # vitest (auth-types, chat, server-auth, vehicles-trips)
tests/e2e/          # playwright journeys.spec.ts (TC-07, TC-13, TC-17)
```

E2E memakai database khusus (`E2E_DATABASE_URL`), bukan database development.
Detail skenario: `tests/e2e/README.md`.
