# Cleaning Plan · Backend API

Fastify 5 + TypeScript REST API for the Cleaning Plan Manager. Validates every route with Zod, returns one consistent error envelope, enforces role-based access from Supabase JWT claims, and stores proof photos in a private Supabase Storage bucket.

## Setup

```bash
pnpm install
cp .env.example .env    # fill in your Supabase project URL and keys
pnpm seed               # demo accounts, rooms, schedules, one week of scans, QR cards
pnpm dev                # http://0.0.0.0:3000
```

Requirements: Node.js 20+ and pnpm. The Supabase project must have `supabase/migrations` applied (see [`../supabase/README.md`](../supabase/README.md)).

### Environment (`backend/.env`)

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `SUPABASE_URL` | yes | — | Project URL (`https://<ref>.supabase.co`) |
| `SUPABASE_ANON_KEY` | yes | — | Anon / publishable key (sign-in, password reset emails) |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | — | Secret / service_role key — server only, never ship to the app |
| `PORT` | no | `3000` | API port (change it if 3000 is busy on your machine) |
| `HOST` | no | `0.0.0.0` | Listen address; `0.0.0.0` lets your phone reach it over Wi-Fi |
| `APP_TIMEZONE` | no | `Africa/Cairo` | Timezone for "today", windows and overdue math |
| `CORS_ORIGIN` | no | `*` | Comma-separated allowed origins (`*` in development) |
| `PASSWORD_RESET_REDIRECT_URL` | no | `http://localhost:8080/reset-password` | Redirect used in Supabase reset emails |
| `SIGNED_URL_TTL_SECONDS` | no | `3600` | Lifetime of signed photo URLs |
| `MAX_PHOTO_BYTES` | no | `5242880` | Max proof photo size (5 MB) |
| `MAX_OFFLINE_SCAN_AGE_DAYS` | no | `7` | Offline scans older than this are rejected |

The config is validated with Zod at boot; the server fails fast with a readable message when something is missing.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start with hot reload (`tsx watch`) |
| `pnpm build` / `pnpm start` | Compile to `dist/` and run the compiled server |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm seed` | Wipe demo data and recreate accounts, 12 rooms on 2 floors, schedules, one week of scans (incl. one missed cleaning), QR cards and verify the audit chain |
| `pnpm qr` | Regenerate QR cards for the rooms currently in the database |
| `pnpm test` | Unit + integration tests (reseed the configured project first!) |

## Error format

Every error response — validation, auth, 404, rate limit, upload size, internal — uses:

```json
{ "statusCode": 400, "error": "Bad Request", "message": "body.email: Enter a valid email address." }
```

- Zod issues are summarised as `path: message` (up to three).
- Unknown routes return the same envelope with `404`.
- 5xx errors hide internals and log the real error server-side.
- Auth routes are rate limited to 30 requests/minute per IP.

## Routes

Protected routes require `Authorization: Bearer <access_token>` from `POST /auth/login` or `/auth/register`. Admin routes additionally require the verified JWT claim `user_role: "admin"` (injected by the Supabase custom access token hook).

### Auth

| Method & route | Access | Notes |
| --- | --- | --- |
| `POST /auth/register` | public | `{ name, email, password }` → `201 { user, session }`. Creates a confirmed Supabase user; a DB trigger creates the `profiles` row with role `staff`. |
| `POST /auth/login` | public | `{ email, password }` → `{ user, session }`; `session` has `access_token`, `refresh_token`, `expires_at` (unix seconds), `expires_in`, `token_type`. |
| `POST /auth/forgot-password` | public | `{ email }` → always `200 { message }` (no account enumeration); triggers the Supabase reset email. |
| `GET /auth/me` | user | `{ user: { id, name, email, role } }` from the database. |

### Rooms & schedules

| Method & route | Access | Notes |
| --- | --- | --- |
| `GET /rooms/my` | user | Today's rooms assigned to the caller: `{ date, timezone, generated_at, rooms: [{ room: { id, name, floor }, schedule: { id, frequency, window_start, window_end }, status: "due" \| "done" \| "overdue", scan }] }`. Only schedules expected today are included; `qr_token` is never exposed here. |
| `GET /rooms` | admin | `{ data: Room[] }` — every room with `qr_token`, `is_active` and `active_schedule` (with assignee). |
| `GET /staff` | admin | `{ data: User[] }` — cleaning-staff profiles (`id`, `name`, `email`, `role`), ordered by name, for the dashboard's schedule assignment picker. |
| `POST /rooms` | admin | `{ name, floor }` → `201 { room }` with a random 32-hex `qr_token`. |
| `PATCH /rooms/:id` | admin | `{ name?, floor?, is_active?, regenerate_qr? }` → `{ room }`. `regenerate_qr: true` issues a new token. |
| `POST /rooms/:id/schedules` | admin | `{ assigned_to, frequency: "daily" \| "weekly", days_of_week?, window_start, window_end }` → `201 { schedule }`. Replaces the room's active schedule atomically (one active schedule per room). Daily schedules always run all 7 days. |
| `PATCH /schedules/:id` | admin | Any of `{ assigned_to, frequency, days_of_week, window_start, window_end, is_active }` → `{ schedule }`. Reactivating a schedule deactivates the room's other active schedule. |

`days_of_week` uses Postgres conventions: `0` = Sunday … `6` = Saturday. Times are 24-hour `HH:MM`.

Status rules (evaluated in `APP_TIMEZONE`):

- **done** — a scan exists for today's schedule occurrence.
- **overdue** — no scan and the current local time is past `window_end`.
- **due** — no scan and the window has not ended yet.

### Scans

| Method & route | Access | Notes |
| --- | --- | --- |
| `POST /scans` | user | `{ scan_id (uuid), qr_token, scanned_at (ISO-8601), checklist?: [{ item, done }] }` → `201 { scan, duplicate: false }`. Repeating the same `scan_id` returns `200 { scan, duplicate: true }`. |
| `POST /scans/sync` | user | `{ scans: [...] }` (1–50 items) → `200 { results, summary }`. Each result is `synced`, `duplicate` or `failed` (with `{ statusCode, error, message }`); one bad item never fails the batch. |
| `POST /scans/:id/photo` | owner (or admin) | `multipart/form-data`, field `photo` (JPEG/PNG/WebP, ≤ 5 MB) → `{ scan_id, photo_url, photo_signed_url, expires_in }`. Stored at `scans/<user_id>/<scan_id>.<ext>` in the private bucket. |
| `GET /scans/my` | user | `?page=1&limit=20` (max 50) → `{ data: Scan[], pagination }`, newest first, with room info and signed photo URLs. |

Scan confirmation rules:

1. `scanned_at` cannot be in the future (+5 min skew) or older than `MAX_OFFLINE_SCAN_AGE_DAYS`.
2. `qr_token` must match an active room (`404` otherwise).
3. The room's active schedule must be assigned to the caller (`403` if it belongs to someone else) and run on the scan's local weekday (`403` otherwise).
4. One confirmed cleaning per room + schedule + service date. A second scan for the same day returns `409` with the time of the existing cleaning (`already cleaned today at 09:20`); duplicates by `scan_id` return the original scan instead.
5. `scan_id` reuse by another user or for another room returns `409`.
6. `confirm_scan()` stores the scan and appends the audit-row entry in the same transaction.

### Proof trail, reports & audit

| Method & route | Access | Notes |
| --- | --- | --- |
| `GET /scans` | admin | Filters: `room_id`, `staff_id`, `from`, `to` (`YYYY-MM-DD`, interpreted in `APP_TIMEZONE`), `page`, `limit`. Returns room, staff, photo signed URL and `audit_hash`. |
| `GET /reports/overdue` | admin | `?from&to&room_id&staff_id&only_overdue=true`. Defaults to today. Range ≤ 62 days. Returns expected/done/overdue/pending summary plus one item per schedule occurrence with `minutes_overdue`. |
| `GET /reports/proof` | admin | `?format=pdf\|csv&room_id&staff_id&from&to`. Defaults to the last 7 days; range ≤ 366 days. CSV has `status` (`completed`/`missed`), timestamps, checklist, signed photo URL and audit hash; PDF is a print-ready report with summary band, completed table and missed list. |
| `GET /audit/verify` | admin | Recomputes the full SHA-256 hash chain from canonical payloads and compares the tip with `audit_chain_head`. Returns `{ valid, entries_checked, head, broken_at_id, reason, verified_at }`. |

## Audit chain

Every confirmed scan appends one `audit_log` row:

```
payload = v1|prev_hash|scan_id|actor_id|action|created_at|room_id|scanned_at
hash    = sha256_hex(payload)
```

- `prev_hash` is `GENESIS` for the first row, otherwise the previous row's `hash`.
- Timestamps are UTC with millisecond precision so Postgres (`to_char(... 'MS')`) and Node (`Date#toISOString`) produce identical payloads.
- Writers are serialised with `pg_advisory_xact_lock`, so concurrent scans cannot fork the chain.
- `audit_log` rejects `UPDATE`, `DELETE` and `TRUNCATE` with a trigger, even for the service role. Only the service-role RPC `reset_demo_data()` (used by the seeder) can purge it.
- `audit_chain_head` stores the latest audit row id/hash, so removing entries from the tail is detected.

## Architecture

```
src/
  server.ts              entry point (loads config, listens, graceful shutdown)
  app.ts                 buildApp(): plugins, error handlers, routes (injectable for tests)
  config.ts              Zod-validated environment
  types.ts               DB row types + API DTOs
  plugins/
    auth.ts              requireAuth / requireAdmin (JWT signature via Supabase + claim check)
    error-handler.ts     AppError / ZodError / Fastify errors → { statusCode, error, message }
  routes/                auth, rooms (includes schedules), scans, reports (includes audit), staff
  services/              auth, rooms, schedules, scans, reports, audit + mappers
  lib/
    context.ts           Supabase service-role + anon clients
    schemas.ts           all Zod schemas
    validation.ts        parseInput helper
    errors.ts            AppError + envelope
    time.ts              timezone-safe date/time helpers
    audit.ts             canonical payload + hash (shared contract with SQL)
    pdf.ts               PDFKit proof report renderer
  scripts/
    seed.ts              deterministic demo seeder + QR cards + audit verification
    generate-qr.ts       QR payload format + PNG/PDF card generator
  tests/
    global-setup.ts      reseeds the configured project before the suite
    unit.test.ts         time helpers, hash chain logic (valid, tampered, broken link, truncated tail)
    api.test.ts          45 HTTP integration tests against real Auth, Postgres, RLS and Storage
```

### QR payload

```
ok:room:v1:<room_id>:<qr_token>
```

The app resolves `<room_id>` from its cached schedule to show the room name offline; `<qr_token>` is validated by the server. QR cards are generated with `qrcode` + `pdfkit` (`qr-codes/qr-cards.pdf`, 2 columns × 3 rows per A4 page) plus one PNG per room.

## Tests

```bash
pnpm test
```

`vitest` runs `globalSetup` (the seeder) and then:

- **unit** — timezone/DST conversion, calendar math, audit chain verification edge cases.
- **api** — real HTTP requests (via `fetch` against an ephemeral port) covering health & error envelope, registration/login/JWT claims, privilege-escalation attempt, role checks on every admin route, room/schedule CRUD & invariants, today's rooms, scan confirmation, idempotent retries, same-day conflict, unknown/foreign/unscheduled scans, time bounds, batch sync with mixed results and safe retries, pagination, photo upload (signed URL works, unsigned URL refused, ownership, MIME, field name, empty file, 413), admin proof-trail filters, overdue report with the seeded missed cleaning, CSV/PDF exports, audit verification and append-only enforcement, and direct PostgREST calls with staff JWTs proving RLS isolation.

> Running the tests wipes and reseeds demo data in the project configured in `backend/.env`. Use a dev/test project.

## Design notes

- **Layered but pragmatic**: routes stay thin (parse → service → reply); services own queries and rules; mappers convert DB rows to DTOs.
- **No `any` at the boundaries**: request input is parsed with Zod; DB rows are typed and mapped.
- **Reports compute occurrences in TypeScript** from active schedules and stored scans, using the same timezone helpers as `/rooms/my`, so "overdue" means the same thing everywhere.
- **Export endpoints are streamed as attachments** with descriptive filenames (`cleaning-proof-<scope>-<from>_<to>.pdf`).
