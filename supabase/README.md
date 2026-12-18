# Cleaning Plan · Supabase (database, auth, storage)

SQL migrations, RLS policies and local CLI configuration for the Cleaning Plan Manager.

```
supabase/
├── config.jsonc               Supabase CLI config (local stack + custom access token hook)
├── migrations/
│   ├── 20261217000001_schema.sql   tables, enums, triggers, RPCs, JWT hook function
│   ├── 20261217000002_rls.sql      helper functions, RLS policies, grants
│   └── 20261217000003_storage.sql  private scan-photos bucket + read policy
└── seed.sql                   placeholder — demo data is created by backend/src/scripts/seed.ts
```

## Applying migrations

### Hosted project (recommended)

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

Then in the dashboard:

1. **Authentication → Hooks → Custom Access Token**: enable it, choose schema `public`, function `custom_access_token_hook`, save. This injects `user_role` (`staff` or `admin`) into every access token.
2. **Authentication → URL Configuration → Redirect URLs**: add the URL used by `PASSWORD_RESET_REDIRECT_URL` (for example `http://localhost:8080/reset-password`).
3. Copy the project URL, anon/publishable key and service-role/secret key into `backend/.env`.

`supabase/config.jsonc` already enables the same hook for local development.

### Local stack (optional, used for development of this repository)

```bash
npx supabase start
# API: http://127.0.0.1:54321 · DB: postgresql://postgres:postgres@127.0.0.1:54322/postgres
npx supabase db reset     # re-applies migrations from scratch
```

The local keys printed by `supabase start` (or `supabase status`) go into `backend/.env`.

## Data model

| Table | Purpose | Key columns / rules |
| --- | --- | --- |
| `profiles` | App profile for each `auth.users` row | `id` (PK → `auth.users`), `name`, `email`, `role` (`staff` \| `admin`, default `staff`) |
| `rooms` | Cleanable rooms | `id`, `name`, `floor`, `qr_token` (unique, 32-hex random), `is_active` |
| `cleaning_schedules` | Who cleans a room, when and in which window | `room_id`, `assigned_to`, `frequency` (`daily` \| `weekly`), `days_of_week smallint[]` (0 = Sun … 6 = Sat), `window_start`, `window_end`, `is_active`. Partial unique index: **one active schedule per room**. |
| `scans` | Confirmed cleanings | `id` = client `scan_id` (PK), `room_id`, `schedule_id`, `user_id`, `scanned_at`, `service_date` (local date), `synced_at`, `checklist jsonb`, `photo_url` (object path). Unique `(room_id, schedule_id, service_date)` → one cleaning per occurrence per day. |
| `audit_log` | Append-only proof trail | `id`, `scan_id` (unique), `actor_id`, `action`, `created_at`, `prev_hash`, `hash` |
| `audit_chain_head` | Anchor for the tip of the chain | single row (`id = 1`): `last_audit_id`, `last_hash` |

### Triggers

- `on_auth_user_created` → `handle_new_user()` inserts a `profiles` row with role `staff` from `raw_user_meta_data.name`. Role is **never** taken from user metadata.
- `set_updated_at` on `profiles`, `rooms`, `cleaning_schedules`.
- `audit_log_guard_rows` / `audit_log_guard_truncate` raise on any `UPDATE`, `DELETE` or `TRUNCATE` of `audit_log` (except the explicit `app.allow_audit_purge` flag used by `reset_demo_data()`).

### RPCs (all `SECURITY DEFINER`, executable by `service_role` only)

| Function | What it does |
| --- | --- |
| `confirm_scan(p_scan_id, p_room_id, p_schedule_id, p_user_id, p_scanned_at, p_service_date, p_checklist)` | Atomically inserts the scan, computes the next audit hash under `pg_advisory_xact_lock`, appends `audit_log` and updates `audit_chain_head`. Returns `{ status: 'created' \| 'duplicate_id' \| 'already_cleaned', scan, audit_id?, audit_hash? }`. |
| `set_room_schedule(...)` | Deactivates the room's current active schedule and inserts a new one in one transaction. Daily schedules are stored with all 7 days. |
| `update_room_schedule(p_schedule_id, ...)` | Partial update; when activating, deactivates sibling schedules of the same room. Raises `schedule_not_found` for unknown ids. |
| `reset_demo_data()` | Purges `audit_log`, `audit_chain_head`, `scans`, `cleaning_schedules`, `rooms` (demo reseed only). |
| `custom_access_token_hook(event jsonb)` | Adds `user_role` to JWT claims (executable by `supabase_auth_admin`). Also: `is_admin()`, `is_assigned_to_room(uuid)` RLS helpers. |

## Row Level Security

RLS is enabled on every table; the API roles (`anon`, `authenticated`) only receive the privileges listed below.

| Table | `authenticated` (staff / admin) |
| --- | --- |
| `profiles` | Select own row or any row if `is_admin()`. `supabase_auth_admin` may select all rows for the token hook. No client writes. |
| `rooms` | Select when `is_admin()` or `is_assigned_to_room(id)` (has an active assignment or has scanned the room). |
| `cleaning_schedules` | Select own assignments or all if admin. |
| `scans` | Select own scans or all if admin; insert only with `user_id = auth.uid()`. Updates (photo path) happen through the backend. |
| `audit_log` | Select only for admins. Entries are written exclusively by `confirm_scan()`. |
| `audit_chain_head` | No policies → service role only. |

`anon` has no table privileges. `is_admin()` reads the signed `user_role` claim (`auth.jwt() ->> 'user_role'`), which is populated by the custom access token hook.

## Storage

- Bucket `scan-photos`: **private**, 5 MiB limit, MIME types `image/jpeg`, `image/png`, `image/webp`.
- Object path: `scans/<user_id>/<scan_id>.<ext>`.
- Uploads are performed by the backend with the service role; clients receive short-lived signed URLs.
- `storage.objects` policy `scan_photos_select_own_or_admin` lets staff read only objects in their own folder and admins read everything (defence in depth alongside signed URLs).

## Seeding

`seed.sql` is intentionally only a pointer: creating auth users, scans through `confirm_scan()` and printable QR cards needs Node. Run:

```bash
cd backend
pnpm seed
```

The seeder deletes previous demo accounts (`@cleaning.test`), calls `reset_demo_data()`, recreates accounts, rooms, schedules (backdated two weeks so historical reports are meaningful), one week of scans plus today's completed windows, renders `backend/qr-codes/` and verifies the audit chain.
