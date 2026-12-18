# Cleaning Plan · Mobile app

Expo SDK 58 (React Native + Expo Router + TypeScript + NativeWind) app for cleaning staff. It lists today's assigned rooms, starts a cleaning only after scanning the room's QR card, buffers scans and proof photos offline, and syncs them automatically without duplicates.

## Setup

```bash
pnpm install
cp .env.example .env
# EXPO_PUBLIC_API_URL=http://<your-computer-LAN-IP>:<backend PORT>   e.g. http://192.168.1.20:3000
pnpm start
```

Then open **Expo Go** (version for SDK 58) on a physical Android or iOS phone connected to the same Wi-Fi and scan the terminal QR code.

- Find your LAN IP with `hostname -I` (Linux) or `ipconfig getifaddr en0` (macOS) — do not use `localhost`, the phone cannot reach it.
- If port 3000 is already taken on your machine, set `PORT=3100` in `backend/.env` and use `:3100` in `mobile/.env`.
- The backend must listen on `0.0.0.0` (the default in `.env.example`).
- Sign in with the seeded staff account: `staff@cleaning.test` / `Staff123!`.

### Scripts

| Command | Description |
| --- | --- |
| `pnpm start` | Start the Expo dev server (Metro) |
| `pnpm android` / `pnpm ios` | Open on an attached emulator/simulator |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm export:android` | Bundle for Android (`expo export`) to verify the production bundle compiles |

### Optional browser preview

`npx expo start --web` renders the same app in a browser through `react-dom` + `react-native-web` for quick layout and flow checks (auth screens, rooms, history, profile, confirm screen and queue/sync logic). Camera QR scanning, SecureStore, haptics and native file storage are only complete in Expo Go on a device — the browser build is a development convenience, not a delivery target.

## Features

### Authentication & session

- **Sign in**, **Create account** (name, email, password), **Reset password** (Supabase reset email via the backend; the backend never reveals whether an email exists).
- Inline field validation, readable error banners from the API's `{ statusCode, error, message }` envelope, password visibility toggle, keyboard-aware layout.
- The session (`access_token`, `refresh_token`, `expires_at`) is stored in **expo-secure-store**; the user profile is cached in AsyncStorage.
- **Auto-logout on expiry**: an expired token is never restored on launch, a timer signs out exactly when `expires_at` passes, returning from the background re-checks expiry, and any `401` from the API triggers a global sign-out. The sign-in screen explains "Your session expired. Sign in again." when that happens.

### Today's rooms

- Date heading in the business timezone, progress summary ("4 of 8 cleaned" + bar), search (room name or floor), floor filter chips, status tabs (All / Due / Done / Overdue) with live counts.
- Room cards show name, floor, time window and a status chip; queued offline scans flip the room to **Done** with a **Pending sync** chip immediately.
- Pull-to-refresh refetches rooms and flushes the queue; loading skeletons, empty state ("No rooms scheduled today" / "No rooms match"), error state with retry.
- **Offline snapshot**: every successful `/rooms/my` response is cached per user. When offline (or when the request fails) the saved schedule is shown with a quiet notice.

### QR scan flow

1. **Scan tab** — `expo-camera` `CameraView` with a framed viewfinder, torch toggle and success/error haptics. The camera only runs while the tab is focused.
2. The scanner accepts only payloads in the format `ok:room:v1:<room_id>:<qr_token>` printed on the backend-generated QR cards, and checks the code against today's cached schedule:
   - unknown codes → "Unrecognised QR code"
   - rooms not in today's schedule → "Not on your schedule today"
   - rooms already cleaned on the server or already queued → "Already cleaned today" / "Already scanned"
   - offline with no saved schedule yet → asks the user to open Today's rooms online once
3. **Confirm cleaning screen** — room summary with scan time, optional 5-item checklist, optional proof photo (camera or library; stored in permanent app storage so it survives offline periods), offline notice, and a single "Confirm cleaning" action. There is no manual check-off without a scan.
4. **Confirmation screen** — animated check, room, floor and time, and the live sync state: **Synced**, **Pending sync** ("will sync automatically when you're back online") or **Needs attention** with the server's reason, Retry and Discard.

### Offline scan buffer

- Queue items are persisted in AsyncStorage (Zustand `persist`) and contain: client UUID `scanId`, owner id, QR token, room snapshot, `scannedAt`, checklist, local photo URI, `state` (`pending` | `failed`) and `serverConfirmed`.
- **Sync engine** (`src/lib/sync.ts`) runs automatically on sign-in, when NetInfo reports connectivity back, when the app returns to the foreground, after each new scan, on pull-to-refresh and from the "Sync now" buttons. Concurrent triggers share one in-flight run.
- Phase 1 sends all unconfirmed items in one `POST /scans/sync` batch; Phase 2 uploads queued photos to `POST /scans/:id/photo`; Phase 3 removes finished items and refreshes cached queries.
- Idempotency: retries reuse the same `scan_id`; the server returns the existing scan (`duplicate`) instead of creating a second cleaning. A scan whose photo upload fails keeps `serverConfirmed: true`, so the next attempt only retries the photo.
- Terminal rejections (room not assigned, already cleaned, invalid QR, oversized photo) stay visible as **failed** items with the server's message, a Retry button (re-queues and syncs) and Discard.
- Failed items never disappear silently; pending items are visible on the room card, in History, on the History tab badge and in Profile.

### History

- Sections: **Waiting to sync**, **Needs attention** (failed items with reason + Retry/Discard), then server history grouped by day ("Today", "Yesterday", "Mon, 15 Dec").
- Server cards show room, floor, time, checklist summary and the proof photo thumbnail from a signed URL (or a soft check tile when no photo was attached).
- Infinite scroll (`GET /scans/my?page=&limit=20`), pull-to-refresh, skeletons, empty and error states, and an offline banner.

### Profile

- Identity card with initials avatar, name, email and role chip ("Cleaning staff" / "Administrator").
- Sync card: waiting count, needs-attention count, last synced time, **Sync now** with clear feedback (including the offline and rejected-item cases).
- App info: version, API host, schedule timezone. Sign out with confirmation; unsynced scans stay on the device for the same user.

## Design direction

"Calm and clinical, warm neutrals": a warm paper canvas (`#F3F1EC`), paper-white raised surfaces (`#FBFAF7`), deep pine accent (`#0E5A4E`) for actions and primary marks, deep green-black ink, and status colours reserved strictly for meaning — **done** (forest), **due** (ochre), **overdue** (brick), **pending sync** (slate blue).

- Typeface: **Hanken Grotesk** (400–800) with a compact display/title/heading/body/label scale and strong weight contrast. One font family, no monospace decoration.
- Icons: Feather (`@expo/vector-icons`) only, consistent 15–24 px sizes.
- Surfaces separate by tone shift (no border + shadow doubles); the only shadow is under the raised centre Scan button; cards are never nested.
- Layout uses a 4-pt spacing rhythm, 20 px screen padding, 20 px card radius, 14 px field radius and pill chips.
- Copy is specific and operational (what happened, what happens next), no marketing language, no emoji, no decorative separators.
- Motion is limited to state changes: the confirmation check eases in (ease-out, no bounce), skeletons pulse while loading, images fade in.

All tokens live in `tailwind.config.js` and are mirrored for JS props in `src/theme/tokens.ts`.

## Project structure

```
src/
  app/
    _layout.tsx            fonts + splash gate, providers, Stack.Protected auth guards
    (auth)/                sign-in, sign-up, forgot-password
    (tabs)/                index (Today's rooms), scan, history, profile
    scan-review.tsx        optional checklist + proof photo → enqueue
    scan-confirm.tsx       live sync status for the just-created scan
  components/
    AppTabBar.tsx          custom bottom bar with raised Scan button + pending badge
    BrandMark.tsx, auth/AuthShell.tsx
    rooms/RoomCard.tsx
    ui/                    Button, TextField, StatusChip, Skeleton, Banner, Avatar, States
  hooks/useTodayRooms.ts   live rooms + offline snapshot + local queue overrides
  lib/
    api.ts                 fetch wrapper, ApiError, 401 hook, typed endpoints
    sync.ts                offline queue state machine
    scanRules.ts           QR payload parsing + offline scan eligibility rules
    roomsCache.ts          per-user snapshot of today's rooms
    photos.ts              permanent storage for proof photos (expo-file-system)
    time.ts, format.ts     Cairo-timezone helpers, labels, initials
    config.ts, types.ts, queryClient.ts
  store/
    authStore.ts           session + user state, hydrate/sign-in/sign-up/sign-out
    AuthProvider.tsx       hydration, 401 handler, expiry timer + foreground check
    queueStore.ts          persisted offline queue (Zustand persist)
    networkStore.ts        online/offline flag from NetInfo
    SyncEngine.tsx         reconnect / foreground / sign-in sync triggers
  theme/tokens.ts          colour + font-family mirror of tailwind.config.js
  global.css               Tailwind entry for NativeWind
```

## How the offline flow maps to the brief

| Brief requirement | Implementation |
| --- | --- |
| No network → scan queued locally with client `scan_id` (UUID) + timestamp | `Crypto.randomUUID()` + `new Date().toISOString()` stored in the persisted queue; camera and validation work from the cached schedule |
| "Pending sync" badge | Chip on the room card, chip in History, count badge on the History tab, pending state on the confirmation screen, counts in Profile |
| Auto-sync when back online | NetInfo listener calls `runSync()` when connectivity returns; also on foreground, sign-in, after enqueue, pull-to-refresh and "Sync now" |
| Safe to retry, no duplicate cleanings | `scan_id` is the scans primary key; `POST /scans/sync` returns `duplicate` for repeats; photo upload is `upsert` and skipped once confirmed |
| Optional checklist + photo after scan | Confirm cleaning screen with 5 optional checklist rows and camera/library photo; both travel with the queued item |
| Photo visible as proof | `GET /scans/my` returns signed URLs; History shows thumbnails; the backend proof trail links the same photo |

## On-device test checklist

1. Sign in with `staff@cleaning.test` / `Staff123!`; kill and reopen the app → still signed in.
2. Pull to refresh Today's rooms → statuses update; search, floor chips and status tabs filter correctly.
3. Tap **Scan**, scan a due room's QR from `backend/qr-codes/qr-cards.pdf` → confirm screen → toggle checklist items, add a photo → **Confirm cleaning** → confirmation shows **Synced**; room becomes Done and appears in History with the photo.
4. Scan an already-cleaned room → "Already cleaned today" message; scan an unrelated QR code → "Unrecognised QR code".
5. Enable airplane mode: the offline banner appears on Rooms/History. Open **Scan** → scan another due room's card → confirm with checklist/photo → confirmation shows **Pending sync**; room card shows **Done** + **Pending sync**; History lists it under **Waiting to sync**.
6. Disable airplane mode → the banner switches to syncing/synced automatically; pending item disappears from Waiting to sync and appears as a confirmed server entry; the room card loses the Pending sync chip. Re-triggering sync creates no duplicate.
7. Sign out and sign back in; pending items (if any) still belong to the same account and sync.
8. Expiry: after the JWT lifetime (1 hour by default in Supabase) the app signs out by itself and shows "Your session expired. Sign in again." (Shorten `jwt_expiry` in Supabase Auth settings to test quickly.)

## Dependencies that matter

- `expo-camera` (QR scanning), `expo-image-picker` (proof photo), `expo-file-system` (`File`/`Directory` API for permanent photo storage), `expo-secure-store` (session), `expo-crypto` (UUID), `expo-haptics`, `expo-image`, `expo-font` + `@expo-google-fonts/hanken-grotesk`.
- `@react-native-community/netinfo` (connectivity), `@react-native-async-storage/async-storage` (snapshots + persisted queue), `@tanstack/react-query` (server cache), `zustand` (auth/queue/network stores).
- `nativewind` 4.2 + `tailwindcss` 3.4. pnpm does not hoist transitive packages, so `react-native-css-interop` (the runtime NativeWind's JSX transform imports) is listed explicitly as a direct dependency.
- `react-dom` + `react-native-web` exist only for the optional browser preview. `index.js` is a thin entry wrapper around `expo-router/entry` that also switches react-native-web to class-based colour schemes before NativeWind loads; native builds are unaffected.

Everything used here is bundled in Expo Go, so no development build is required.
