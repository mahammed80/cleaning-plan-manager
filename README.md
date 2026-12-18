# Cleaning Plan Manager

QR-verified cleaning operations: an Expo React Native app for cleaning staff, a Fastify REST API, and Supabase (PostgreSQL, Auth, private Storage) as the backend platform.

This repository is **step 1** of the technical task: the **mobile app, backend API and database** (plus printable room QR cards so the app can be used before the dashboard exists). The admin web dashboard is deliberately left for the next step — every admin endpoint it needs (rooms, schedules, proof trail, overdue report, PDF/CSV export, audit verification) is already implemented and tested here.

```
┌──────────────────────┐        HTTPS / JSON        ┌──────────────────────┐
│  mobile/             │  ───────────────────────▶  │  backend/            │
│  Expo Go · React     │  ◀───────────────────────  │  Fastify · TypeScript│
│  Native · TypeScript │   access token (JWT)       │  Zod on every route  │
│  NativeWind (Tailwind)│                           └──────────┬───────────┘
└──────────────────────┘                                      │ service role + verified user JWTs
                                                              ▼
                                                   ┌──────────────────────┐
                                                   │  Supabase            │
                                                   │  Postgres · RLS      │
                                                   │  Auth (JWT hook)     │
                                                   │  Storage (private)   │
                                                   └──────────────────────┘
```

## Repository layout

| Path | What it is |
| --- | --- |
| [`mobile/`](mobile/README.md) | Expo SDK 58 app (Expo Router, TypeScript, NativeWind) — auth, today's rooms, QR scanning, offline buffer, history, profile |
| [`backend/`](backend/README.md) | Fastify 5 + TypeScript API — auth, rooms, schedules, scans, offline sync, proof photos, overdue & proof reports, audit chain verification, seed + QR card generator |
| [`supabase/`](supabase/README.md) | SQL migrations (schema, RLS, storage bucket, JWT claim hook, RPCs) and Supabase CLI config |
| `backend/qr-codes/` | Generated printable QR cards for the 12 seeded rooms (`qr-cards.pdf` + one PNG per room) |

Each sub-project has its own `README.md`, `package.json` and `.env.example`.

## Test credentials (created by the seed)

| Role | Email | Password |
| --- | --- | --- |
| Cleaning staff | `staff@cleaning.test` | `Staff123!` |
| Cleaning staff | `omar@cleaning.test` | `Staff123!` |
| Admin | `admin@cleaning.test` | `Admin123!` |

The seed creates **12 rooms on 2 floors** (10 daily, 1 weekly, 1 room that intentionally misses yesterday's cleaning), schedules, **one week of scans (90 records)** with a valid audit hash chain, and fresh QR cards in `backend/qr-codes/`.

## Quick start

### 1. Supabase project

Create a project at [supabase.com](https://supabase.com) (or use an existing one), then apply the migrations:

```bash
cd supabase
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

In the Supabase dashboard, enable the JWT claim hook that injects `user_role` into every access token:

**Authentication → Hooks → Custom Access Token → Enable** → schema `public`, function `custom_access_token_hook` → Save.
(With the Supabase CLI locally, `supabase/config.jsonc` already enables it.)

Also add your redirect URL (e.g. `http://localhost:8080/reset-password`) under **Authentication → URL Configuration → Redirect URLs** for password reset emails.

Copy the project's URL, anon/publishable key and service-role/secret key from **Project Settings → API Keys** into `backend/.env`:

```bash
cp backend/.env.example backend/.env
# fill SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
```

> The migrations create the tables, RLS policies, the `public.custom_access_token_hook` function, the transactional RPCs and the private `scan-photos` storage bucket.

### 2. Backend + seed

```bash
cd backend
pnpm install
pnpm seed          # accounts, 12 rooms, schedules, 90 scans, QR cards, audit chain check
pnpm dev           # http://0.0.0.0:3000
```

`pnpm seed` also regenerates `backend/qr-codes/qr-cards.pdf` (2 A4 pages, 6 cards per page) and one PNG per room. Print the PDF or open it on screen to scan with the app.

### 3. Mobile app (Expo Go on a physical phone)

```bash
cd mobile
pnpm install
cp .env.example .env
# set EXPO_PUBLIC_API_URL to your computer's LAN IP + backend port, e.g. http://192.168.1.20:3000
pnpm start
```

Open **Expo Go** (SDK 58) on the phone, join the same Wi-Fi network and scan the QR code in the terminal. Sign in with `staff@cleaning.test / Staff123!`.

To try the offline flow: enable airplane mode, open **Scan**, scan a due room's QR card from `backend/qr-codes/` (on your laptop screen or printed), confirm the checklist/photo → the scan is saved on the device with a **Pending sync** badge. Disable airplane mode → the app syncs automatically and the cleaning appears in **History**.

### 4. Run the backend test suite

```bash
cd backend
pnpm test
```

The suite reseeds the configured project and runs 53 unit + integration tests (auth & JWT claims, role checks, rooms/schedules, idempotent scans, batch sync, photo upload, overdue math, CSV/PDF exports, audit chain verification and append-only enforcement, direct PostgREST RLS checks). **Only point `backend/.env` at a development/test project when running tests.**

## What is implemented

### Mobile (`mobile/`)

- **Auth**: login, registration, forgot password (Supabase reset email), session in `expo-secure-store`, automatic logout when the JWT expires (timer + foreground check + global 401 handler).
- **Today's rooms**: name, floor, time window, due/done/overdue status, summary progress, search, floor chips, status tabs with counts, pull-to-refresh, loading skeletons, empty and error states, offline snapshot fallback.
- **QR scan**: `expo-camera` QR scanner with framed viewfinder, torch and haptics. A cleaning starts only after scanning a valid room QR; the app rejects unknown codes, rooms not assigned today, and rooms already cleaned/queued.
- **After scan**: optional checklist + optional proof photo (camera or library), then a confirmation screen with live sync state.
- **Offline buffer**: scans are queued locally with a client UUID (`scan_id`) and timestamp, the photo is copied to permanent app storage, and a **Pending sync** badge appears on the room card, history list and tab badge. Auto-sync runs on reconnect, on app foreground, after sign-in, on pull-to-refresh and from "Sync now". Retries are idempotent and produce no duplicates.
- **History**: pending/failed local scans plus paginated server history grouped by day, with checklist summary and signed-URL photo thumbnails; failed items show the server's reason with Retry/Discard.
- **Profile**: identity and role, sync status (waiting, needs attention, last synced), manual sync, app/server info, sign out.
- **Design**: warm paper canvas, paper-white surfaces, deep pine accent, status colours reserved for meaning, Hanken Grotesk type scale, consistent spacing/radii, Feather icons only. No gradients, glass, emoji or nested cards.

### Backend (`backend/`)

All routes from the brief, with Zod validation on params, query and body and a single error envelope `{ statusCode, error, message }`:

| Area | Routes |
| --- | --- |
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/forgot-password`, `GET /auth/me` |
| Rooms & schedules | `GET /rooms/my`, `GET /rooms` (admin), `POST /rooms` (admin), `PATCH /rooms/:id` (admin, incl. `regenerate_qr`), `POST /rooms/:id/schedules` (admin), `PATCH /schedules/:id` (admin) |
| Scans | `POST /scans` (idempotent on `scan_id`), `POST /scans/sync` (per-item results), `POST /scans/:id/photo` (multipart → private bucket, returns signed URL), `GET /scans/my` (paginated) |
| Proof trail | `GET /scans` (admin filters: room, staff, period), `GET /reports/overdue`, `GET /reports/proof?format=pdf\|csv`, `GET /audit/verify` |
| Ops | `GET /health` |

See [`backend/README.md`](backend/README.md) for request/response examples and the full route reference.

### Database (`supabase/`)

`profiles`, `rooms`, `cleaning_schedules`, `scans`, `audit_log`, `audit_chain_head`; enums `app_role`, `schedule_frequency`; RLS on every table; private `scan-photos` bucket; transactional RPCs (`confirm_scan`, `set_room_schedule`, `update_room_schedule`, `reset_demo_data`). Details in [`supabase/README.md`](supabase/README.md).

## Technical decisions worth knowing

1. **Idempotency is a primary key, not a workaround.** `scans.id` *is* the client-generated `scan_id`. A retried offline item can never create a second cleaning: `confirm_scan()` returns the existing row (`duplicate_id`), and the same room/schedule/day is protected by `unique (room_id, schedule_id, service_date)`.
2. **Atomic scan + audit entry with a hash chain.** `confirm_scan()` inserts the scan and appends to `audit_log` in one transaction under a Postgres advisory lock, hashing `v1|prev_hash|scan_id|actor_id|action|created_at|room_id|scanned_at` with SHA-256 (millisecond UTC timestamps so SQL and Node recompute identical payloads). `audit_chain_head` anchors the tip so tail deletion is detectable; triggers reject UPDATE/DELETE/TRUNCATE on `audit_log`.
3. **Role checks come from a signed JWT claim.** A Supabase custom access token hook adds `user_role` (`staff`/`admin`) from `profiles` to access tokens. The backend verifies the token with Supabase and checks the claim; RLS policies use `auth.jwt() ->> 'user_role'`. Registration always creates `staff` — metadata cannot escalate privileges.
4. **Offline-first scanning without leaking QR secrets.** The QR payload is `ok:room:v1:<room_id>:<qr_token>`. The room id (not secret) lets the app resolve the room offline from its cached schedule; the `qr_token` stays secret, is never returned by `/rooms/my`, and is what the server validates. Scanning the physical card is therefore still required.
5. **Timezone-explicit business rules.** "Today", time windows and overdue calculations are evaluated in `APP_TIMEZONE` (default `Africa/Cairo`, DST-safe), independent of where the phone or server runs.
6. **Private proof photos.** Photos are uploaded through the backend (service role) to the private `scan-photos` bucket; clients only ever receive short-lived signed URLs. Storage RLS allows staff to read only their own folder.
7. **Mobile styling with NativeWind on top of a small token set.** `mobile/tailwind.config.js` is the single source of truth for colour, type and radius tokens. NativeWind adds Tailwind utility classes to React Native; no runtime CSS-in-JS library or native UI kit is needed, so everything runs in Expo Go.

## Next step (not in this repository)

- `dashboard/` — React (Vite) + TypeScript + Tailwind admin: login (admins only), KPI dashboard, rooms & schedules with QR print, proof trail with filters and PDF/CSV export, overdue view, audit verification, all against the existing backend routes.
- Optional bonuses: Supabase Realtime live scan feed, Expo push notifications for overdue rooms, dark/light theme.

## Known limitations of this step

- Password reset emails are sent by Supabase; the redirect URL must point to a page you control (the dashboard's `/reset-password` route in the next step). Until then the mobile app only shows the "check your email" state.
- `POST /auth/login` returns a refresh token, but the app intentionally does **not** refresh silently — the brief asks for auto-logout on expiry, so an expired session signs out and asks for credentials again.
- Overdue reports cover currently active schedules; deactivated schedules are kept for history but are not evaluated for new misses.
- Windows are wall-clock ranges and the demo assumes each room is cleaned at most once per day per schedule occurrence.
