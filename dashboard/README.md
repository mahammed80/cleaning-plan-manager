# Cleaning Plan · Admin dashboard

React (Vite) + TypeScript + Tailwind CSS v4 dashboard for administrators. It signs admins in through the backend (Supabase Auth under the hood), manages rooms, schedules and printable QR cards, and exposes the proof trail: scan history with proof photos and audit hashes, the overdue report, PDF/CSV exports and audit chain verification.

## Setup

```bash
pnpm install
cp .env.example .env
# VITE_API_URL=http://localhost:3000   (or your backend PORT, e.g. http://localhost:3100)
pnpm dev                               # http://localhost:8080
```

Start the backend first (`cd backend && pnpm dev`) with the database migrated and seeded (see the root README). Sign in with the seeded admin account `admin@cleaning.test / Admin123!` — the login screen has a **Fill in demo credentials** shortcut. Cleaning-staff accounts are rejected: the dashboard only accepts the `admin` role.

The dev server runs on port **8080**, matching `PASSWORD_RESET_REDIRECT_URL=http://localhost:8080/reset-password` in `backend/.env.example`, so Supabase password-reset emails open the `/reset-password` page.

### Environment (`dashboard/.env`)

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `VITE_API_URL` | yes | `http://localhost:3000` | Base URL of the Fastify backend |
| `VITE_SUPABASE_URL` | optional | — | Supabase project URL (same as backend) — enables `/reset-password` |
| `VITE_SUPABASE_ANON_KEY` | optional | — | Supabase anon/publishable key — enables `/reset-password` (never the service-role key) |

### Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start Vite on http://localhost:8080 |
| `pnpm build` | Typecheck and build the production bundle to `dist/` |
| `pnpm preview` | Serve the production build on port 8080 |
| `pnpm typecheck` | `tsc --noEmit` |

## Pages

### Login (`/login`)

- Email + password against `POST /auth/login` (Supabase Auth via the backend). Only accounts whose profile role is `admin` are kept signed in; a staff account gets a clear "administrators only" message and no session is stored.
- Session (access token, expiry, profile) lives in `localStorage`. The admin is signed out exactly at JWT expiry, on any `401` from the API (with a "Your session expired" notice), and a restored session is re-validated against `GET /auth/me` on load.
- Inline validation, error banner from the API `{ statusCode, error, message }` envelope, password visibility toggle, seeded demo credentials shortcut.

### Overview (`/`)

- KPI cards from today's schedule occurrences (`GET /reports/overdue` with no date params): **Cleanings today** (done of expected, progress bar, pending context), **Overdue or missed today** (count with link to the overdue report), **Staff on duty today** (distinct assignees vs. staff accounts from `GET /staff`).
- **Needs attention**: today's overdue rooms with staff, window and minutes overdue.
- **Latest cleanings today**: the five newest confirmed scans (`GET /scans?from=today&to=today&limit=5`) with staff, time and proof-photo thumbnail.
- Manual **Refresh** plus silent 60-second polling and refetch on window focus. All dates and times are formatted in the backend's timezone (`range.timezone`, `Africa/Cairo` by default), not the browser's.

### Rooms & schedules (`/rooms`)

- Table on desktop (≥ 1280 px), stacked cards on tablet and mobile; search across room names, floors and assigned staff, floor filter, status tabs with counts.
- **Create room** (name, floor) — the backend generates a 32-hex QR token; the schedule dialog opens immediately afterwards so the new room can be assigned.
- **Edit room** — rename, change floor, activate / deactivate (inactive rooms disappear from the staff app and cannot be scheduled or scanned).
- **QR code dialog** — renders the exact scanner payload `ok:room:v1:<room_id>:<qr_token>` as SVG, shows and copies the token and payload, **Regenerate QR** (with confirmation; old cards stop scanning), **Print card**, and **Print all QR cards** in the header for every active room.
- **Printing** — a dedicated print stylesheet renders A4 QR cards, 2 columns × 3 rows per page (6 per page), using the same payload as the mobile scanner and the backend's `qr-codes/qr-cards.pdf`.
- **Schedule dialog** — assign a staff member (from `GET /staff`), frequency (daily / weekly with weekday toggles), time window; saves through `POST /rooms/:id/schedules` (create / replace the active schedule) or `PATCH /schedules/:id` (update), and **Deactivate schedule** with confirmation. Validation mirrors the backend rules: window end after start, at least one weekday for weekly schedules, staff required, inactive rooms cannot get a new schedule.

### Proof trail (`/proof-trail`)

- Tabs and filters are deep-linkable through query params: `?tab=log` (default), `?tab=overdue`, `?tab=audit`, plus `room`, `staff`, `from`, `to`, `page` and `only_overdue`.
- **Scan log** — paginated `GET /scans` with room / staff / period filters. Columns: scanned time, room, staff, photo thumbnail, checklist progress, short audit hash. The scan detail dialog shows full metadata, checklist (done / not done), the proof photo from its signed URL (falls back gracefully when a link expires) and copyable scan ID + audit hash.
- **Overdue & missed** — summary band (expected / completed / overdue / pending) and one row per schedule occurrence from `GET /reports/overdue`, with an **Only overdue** toggle, status chips, minutes overdue and progressive loading (25 rows at a time).
- **Audit chain** — runs `GET /audit/verify` on open and on **Verify again**; shows intact / broken status, entries checked, head entry + hash, head update time and verification time.
- **Exports** — **Export PDF** and **Export CSV** call `GET /reports/proof` with the current room / staff / period filters, download the file with the bearer token (no public URLs) and toast the filename returned in `Content-Disposition`.
- Loading skeletons, empty and error states everywhere, and toast notifications on every action.

### Password reset (`/reset-password`)

- Target of `PASSWORD_RESET_REDIRECT_URL`. Reads the Supabase recovery session from the URL hash, validates the new password (at least 8 characters, confirmation match) and updates it through the Supabase Auth REST API with the anon key, then points the admin back to sign in.
- Without `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` the page explains that password reset is not configured for that build; invalid or expired links get a plain "request a new link" message.

### Not found (`*`)

- Simple recovery page with a link back to the overview.

## Design direction

Same design system as the mobile app: warm paper canvas `#F3F1EC`, paper-white surfaces `#FBFAF7`, deep pine accent `#0E5A4E`, and status colours reserved strictly for meaning (done / due / overdue / pending). Hanken Grotesk (self-hosted variable font through `@fontsource-variable/hanken-grotesk`) and Lucide icons match the Feather icon set used on mobile.

- Cards separate by tone shift rather than border + shadow doubles; dialogs are the only floating panels and carry a tinted shadow.
- 20 px card radius, 14 px field radius, pill chips; sidebar navigation collapses into an overlay drawer below 1024 px; tables appear at ≥ 1280 px with card lists below.
- Accessible dialogs (focus trap, Escape to close, focus restore, scroll lock), labelled inputs with errors below the field, `aria-pressed` segmented controls, skeletons that stop pulsing under `prefers-reduced-motion`.
- No gradients, glass effects, emoji or decorative chrome.

## Project structure

```
src/
  main.tsx                 QueryClient, router, AuthProvider, Sonner toaster
  App.tsx                  routes + RequireAuth guard
  index.css                Tailwind v4 theme tokens, base styles, print stylesheet
  lib/
    api.ts                 fetch wrapper, ApiError, typed endpoint functions incl. file download
    queries.ts             TanStack Query hooks (rooms, staff, reports, scans, audit, mutations)
    dates.ts               timezone formatting, service-date helpers, windows, durations
    format.ts              classnames, initials, floor labels, QR payload, clipboard
    types.ts               API DTOs mirrored from the backend
  store/auth.tsx           admin-only session, expiry timer, 401 handler, re-validation
  components/
    layout/                AppShell (sidebar, top bar, print context), PageHeader, BrandMark
    rooms/                 QrModal, QrPrintSheet, RoomFormModal, ScheduleModal
    proof/                 ProofFilters, ScanLogTab, OverdueTab, AuditTab, ScanDetailModal
    ui/                    Button/IconButton, Field inputs, Modal, StatusChip, Pagination, States, CopyButton, Skeleton, Toaster
  pages/
    LoginPage, ResetPasswordPage, DashboardPage, RoomsPage, ProofTrailPage, NotFoundPage
```

## How the dashboard maps to the brief

| Brief requirement | Implementation |
| --- | --- |
| Login — Supabase Auth, admin accounts only | `POST /auth/login` + role check `user.role === 'admin'`; session re-validated with `/auth/me`; expiry timer + global 401 sign-out |
| Dashboard — KPI cards: cleanings today, overdue / missed rooms, staff on duty | `useTodayReport()` (`/reports/overdue` for today) and `/staff` drive the three cards with real denominators and context, plus Needs attention and Latest cleanings lists |
| Rooms & Schedules — create / edit rooms, generate & print a unique QR per room, schedules, staff assignment | `/rooms` list + `RoomFormModal`, `QrModal`, `QrPrintSheet`, `ScheduleModal` against `/rooms`, `/rooms/:id`, `/rooms/:id/schedules`, `/schedules/:id`, `/staff` |
| Proof Trail — audit log with room / staff / period filter, overdue view, PDF / CSV export | `/proof-trail` tabs: Scan log (`/scans`), Overdue & missed (`/reports/overdue`), Audit chain (`/audit/verify`); Export PDF / CSV (`/reports/proof`) |
| Sidebar navigation, responsive (desktop & tablet) | `AppShell` sidebar at ≥ 1024 px, overlay drawer below; tables ≥ 1280 px, card lists below |
| Loading skeletons & toast notifications on all actions | Skeletons on every query view; Sonner toasts on create / update / regenerate / schedule / deactivate / export / copy |
| Clean professional look — Tailwind utility classes throughout | Tailwind CSS v4 utilities with theme tokens in `src/index.css`; no component CSS files |
