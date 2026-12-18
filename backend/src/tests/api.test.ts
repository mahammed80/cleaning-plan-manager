import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import { createContext, SCAN_PHOTOS_BUCKET, type BackendContext } from '../lib/context.js';
import { addDays, weekdayOfDate, zonedDateString } from '../lib/time.js';

const config = loadConfig();
const ctx: BackendContext = createContext(config);

let app: FastifyInstance;
let baseUrl = '';

const admin = { email: 'admin@cleaning.test', password: 'Admin123!' };
const sara = { email: 'staff@cleaning.test', password: 'Staff123!' };
const omar = { email: 'omar@cleaning.test', password: 'Staff123!' };

let adminToken = '';
let saraToken = '';
let omarToken = '';
let adminId = '';
let saraId = '';
let omarId = '';

const today = zonedDateString(new Date(), config.APP_TIMEZONE);
const yesterday = addDays(today, -1);

// Shared state across ordered tests.
let labRoomId = '';
let labQrToken = '';
let labScheduleId = '';
let labScanId = '';
let storageRoomId = '';
let batchRoomId = '';
let omarRoomId = '';
let omarScanId = '';

interface CallOptions {
  token?: string | null;
  body?: unknown;
  formData?: FormData;
}

interface CallResult {
  status: number;
  json: any;
  text: string;
  buffer: Buffer;
  headers: Headers;
}

async function call(method: string, path: string, options: CallOptions = {}): Promise<CallResult> {
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  let body: RequestInit['body'] | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  const response = await fetch(`${baseUrl}${path}`, { method, headers, body });
  const buffer = Buffer.from(await response.arrayBuffer());
  const text = buffer.toString('utf8');
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, json, text, buffer, headers: response.headers };
}

function decodeJwt(token: string): Record<string, any> {
  return JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'));
}

function expectErrorEnvelope(result: CallResult, statusCode: number): void {
  expect(result.status).toBe(statusCode);
  expect(result.json).not.toBeNull();
  expect(Object.keys(result.json).sort()).toEqual(['error', 'message', 'statusCode']);
  expect(result.json.statusCode).toBe(statusCode);
  expect(typeof result.json.error).toBe('string');
  expect(typeof result.json.message).toBe('string');
}

async function login(credentials: { email: string; password: string }): Promise<CallResult> {
  return call('POST', '/auth/login', { body: credentials });
}

async function createRoomWithSchedule(
  name: string,
  floor: number,
  assignedTo: string,
  windowStart: string,
  windowEnd: string,
  frequency: 'daily' | 'weekly' = 'daily',
  days?: number[],
): Promise<{ roomId: string; qrToken: string; scheduleId: string }> {
  const room = await call('POST', '/rooms', { token: adminToken, body: { name, floor } });
  expect(room.status).toBe(201);
  const schedule = await call('POST', `/rooms/${room.json.room.id}/schedules`, {
    token: adminToken,
    body: {
      assigned_to: assignedTo,
      frequency,
      ...(days ? { days_of_week: days } : {}),
      window_start: windowStart,
      window_end: windowEnd,
    },
  });
  expect(schedule.status).toBe(201);
  return { roomId: room.json.room.id, qrToken: room.json.room.qr_token, scheduleId: schedule.json.schedule.id };
}

beforeAll(async () => {
  app = await buildApp({ config, logger: false });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;

  const adminLogin = await login(admin);
  const saraLogin = await login(sara);
  const omarLogin = await login(omar);
  expect(adminLogin.status).toBe(200);
  expect(saraLogin.status).toBe(200);
  expect(omarLogin.status).toBe(200);
  adminToken = adminLogin.json.session.access_token;
  saraToken = saraLogin.json.session.access_token;
  omarToken = omarLogin.json.session.access_token;
  adminId = adminLogin.json.user.id;
  saraId = saraLogin.json.user.id;
  omarId = omarLogin.json.user.id;
});

afterAll(async () => {
  await app.close();
});

// ---------------------------------------------------------------------------
// Health & error envelope
// ---------------------------------------------------------------------------

describe('health & error format', () => {
  it('exposes a health check', async () => {
    const res = await call('GET', '/health');
    expect(res.status).toBe(200);
    expect(res.json.status).toBe('ok');
    expect(res.json.timezone).toBe(config.APP_TIMEZONE);
  });

  it('returns the consistent error envelope for unknown routes', async () => {
    const res = await call('GET', '/does-not-exist');
    expectErrorEnvelope(res, 404);
  });

  it('returns 400 with the error envelope for malformed JSON', async () => {
    const response = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email":',
    });
    const json = (await response.json()) as Record<string, unknown>;
    expect(response.status).toBe(400);
    expect(Object.keys(json).sort()).toEqual(['error', 'message', 'statusCode']);
  });
});

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

describe('auth', () => {
  const newUser = { name: 'Nour Adel', email: 'nour@cleaning.test', password: 'NourPass123!' };
  let newUserToken = '';

  it('logs in seeded users and embeds user_role in the JWT claims', async () => {
    const staffLogin = await login(sara);
    expect(staffLogin.json.user).toMatchObject({ email: sara.email, role: 'staff', name: 'Sara Hassan' });
    expect(decodeJwt(staffLogin.json.session.access_token).user_role).toBe('staff');
    expect(staffLogin.json.session.expires_at).toBeGreaterThan(Math.floor(Date.now() / 1000));

    const adminLogin = await login(admin);
    expect(adminLogin.json.user.role).toBe('admin');
    expect(decodeJwt(adminLogin.json.session.access_token).user_role).toBe('admin');
  });

  it('rejects wrong credentials with 401 and the error envelope', async () => {
    const res = await login({ email: sara.email, password: 'wrong-password' });
    expectErrorEnvelope(res, 401);
    expect(res.json.message).toBe('Invalid email or password.');
  });

  it('registers a new staff user, creates the profile and returns a session', async () => {
    const res = await call('POST', '/auth/register', { body: newUser });
    expect(res.status).toBe(201);
    expect(res.json.user).toMatchObject({ name: newUser.name, email: newUser.email, role: 'staff' });
    newUserToken = res.json.session.access_token;
    expect(decodeJwt(newUserToken).user_role).toBe('staff');

    const me = await call('GET', '/auth/me', { token: newUserToken });
    expect(me.status).toBe(200);
    expect(me.json.user).toMatchObject({ name: newUser.name, email: newUser.email, role: 'staff' });
  });

  it('refuses duplicate email registration with 409', async () => {
    const res = await call('POST', '/auth/register', { body: newUser });
    expectErrorEnvelope(res, 409);
  });

  it('validates registration input with Zod', async () => {
    const badEmail = await call('POST', '/auth/register', {
      body: { name: 'Test Person', email: 'not-an-email', password: 'Password123!' },
    });
    expectErrorEnvelope(badEmail, 400);
    expect(badEmail.json.message).toContain('email');

    const shortPassword = await call('POST', '/auth/register', {
      body: { name: 'Test Person', email: 'valid@cleaning.test', password: 'short' },
    });
    expectErrorEnvelope(shortPassword, 400);
    expect(shortPassword.json.message).toContain('password');

    const missingName = await call('POST', '/auth/register', {
      body: { email: 'valid@cleaning.test', password: 'Password123!' },
    });
    expectErrorEnvelope(missingName, 400);
  });

  it('does not allow privilege escalation through registration metadata', async () => {
    const res = await call('POST', '/auth/register', {
      body: { name: 'Sneaky User', email: 'sneaky@cleaning.test', password: 'SneakyPass123!', role: 'admin' },
    });
    expect(res.status).toBe(201);
    expect(res.json.user.role).toBe('staff');
  });

  it('protects /auth/me', async () => {
    expectErrorEnvelope(await call('GET', '/auth/me'), 401);
    expectErrorEnvelope(await call('GET', '/auth/me', { token: 'not-a-real-token' }), 401);
    expectErrorEnvelope(await call('GET', '/auth/me', { token: adminToken.slice(0, -3) + 'abc' }), 401);
  });

  it('handles forgot-password without revealing whether the email exists', async () => {
    const existing = await call('POST', '/auth/forgot-password', { body: { email: sara.email } });
    const unknown = await call('POST', '/auth/forgot-password', { body: { email: 'nobody@cleaning.test' } });
    expect(existing.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(existing.json.message).toBe(unknown.json.message);
    expectErrorEnvelope(await call('POST', '/auth/forgot-password', { body: { email: 'nope' } }), 400);
  });
});

// ---------------------------------------------------------------------------
// Role-based access
// ---------------------------------------------------------------------------

describe('role-based access', () => {
  it('blocks staff from admin routes', async () => {
    expectErrorEnvelope(await call('GET', '/rooms', { token: saraToken }), 403);
    expectErrorEnvelope(await call('POST', '/rooms', { token: saraToken, body: { name: 'Hack', floor: 1 } }), 403);
    expectErrorEnvelope(await call('GET', '/scans', { token: saraToken }), 403);
    expectErrorEnvelope(await call('GET', '/reports/overdue', { token: saraToken }), 403);
    expectErrorEnvelope(await call('GET', '/reports/proof?format=csv', { token: saraToken }), 403);
    expectErrorEnvelope(await call('GET', '/audit/verify', { token: saraToken }), 403);
    expectErrorEnvelope(await call('GET', '/staff', { token: saraToken }), 403);
  });

  it('requires a bearer token on protected routes', async () => {
    expectErrorEnvelope(await call('GET', '/rooms/my'), 401);
    expectErrorEnvelope(await call('GET', '/scans/my'), 401);
    expectErrorEnvelope(await call('POST', '/scans', { body: {} }), 401);
    expectErrorEnvelope(await call('GET', '/staff'), 401);
  });

  it('lets admins list cleaning staff for schedule assignment', async () => {
    const res = await call('GET', '/staff', { token: adminToken });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.json.data)).toBe(true);
    const emails = res.json.data.map((member: any) => member.email);
    expect(emails).toContain(sara.email);
    expect(emails).toContain(omar.email);
    expect(emails).not.toContain(admin.email);
    for (const member of res.json.data) {
      expect(Object.keys(member).sort()).toEqual(['email', 'id', 'name', 'role']);
      expect(member.role).toBe('staff');
    }
    const names = res.json.data.map((member: any) => member.name);
    expect(names).toEqual([...names].sort((a: string, b: string) => a.localeCompare(b)));
  });

  it('lets admins list every room with QR tokens and active schedules', async () => {
    const res = await call('GET', '/rooms', { token: adminToken });
    expect(res.status).toBe(200);
    expect(res.json.data.length).toBeGreaterThanOrEqual(12);
    const floors = new Set(res.json.data.map((room: any) => room.floor));
    expect(floors.has(1)).toBe(true);
    expect(floors.has(2)).toBe(true);
    for (const room of res.json.data) {
      expect(room.qr_token).toMatch(/^[a-f0-9]{32}$/);
      expect(room).toHaveProperty('active_schedule');
    }
    const storage = res.json.data.find((room: any) => room.name === 'Storage Room 2F');
    expect(storage).toBeTruthy();
    storageRoomId = storage.id;
  });
});

// ---------------------------------------------------------------------------
// Rooms & schedules
// ---------------------------------------------------------------------------

describe('rooms & schedules', () => {
  it('validates room creation input', async () => {
    expectErrorEnvelope(await call('POST', '/rooms', { token: adminToken, body: { name: 'X', floor: 1 } }), 400);
    expectErrorEnvelope(await call('POST', '/rooms', { token: adminToken, body: { name: 'Lab', floor: -1 } }), 400);
    expectErrorEnvelope(await call('POST', '/rooms', { token: adminToken, body: { name: 'Lab', floor: 1.5 } }), 400);
  });

  it('creates a room with a unique QR token and a daily schedule', async () => {
    const room = await call('POST', '/rooms', { token: adminToken, body: { name: 'Test Lab', floor: 3 } });
    expect(room.status).toBe(201);
    labRoomId = room.json.room.id;
    labQrToken = room.json.room.qr_token;
    expect(labQrToken).toMatch(/^[a-f0-9]{32}$/);
    expect(room.json.room.active_schedule).toBeNull();

    const schedule = await call('POST', `/rooms/${labRoomId}/schedules`, {
      token: adminToken,
      body: { assigned_to: saraId, frequency: 'daily', window_start: '00:00', window_end: '23:59' },
    });
    expect(schedule.status).toBe(201);
    labScheduleId = schedule.json.schedule.id;
    expect(schedule.json.schedule).toMatchObject({
      room_id: labRoomId,
      assigned_to: saraId,
      frequency: 'daily',
      window_start: '00:00',
      window_end: '23:59',
      is_active: true,
      days_of_week: [0, 1, 2, 3, 4, 5, 6],
    });
    expect(schedule.json.schedule.assignee).toMatchObject({ id: saraId, name: 'Sara Hassan' });
  });

  it('validates schedules', async () => {
    expectErrorEnvelope(
      await call('POST', `/rooms/${randomUUID()}/schedules`, {
        token: adminToken,
        body: { assigned_to: saraId, frequency: 'daily', window_start: '09:00', window_end: '10:00' },
      }),
      404,
    );
    expectErrorEnvelope(
      await call('POST', `/rooms/${labRoomId}/schedules`, {
        token: adminToken,
        body: { assigned_to: saraId, frequency: 'daily', window_start: '11:00', window_end: '10:00' },
      }),
      400,
    );
    expectErrorEnvelope(
      await call('POST', `/rooms/${labRoomId}/schedules`, {
        token: adminToken,
        body: { assigned_to: saraId, frequency: 'weekly', window_start: '09:00', window_end: '10:00' },
      }),
      400,
    );
    expectErrorEnvelope(
      await call('POST', `/rooms/${labRoomId}/schedules`, {
        token: adminToken,
        body: { assigned_to: randomUUID(), frequency: 'daily', window_start: '09:00', window_end: '10:00' },
      }),
      400,
    );
  });

  it('keeps exactly one active schedule per room across API calls', async () => {
    const replacement = await call('POST', `/rooms/${labRoomId}/schedules`, {
      token: adminToken,
      body: { assigned_to: omarId, frequency: 'daily', window_start: '09:00', window_end: '10:00' },
    });
    expect(replacement.status).toBe(201);
    const replacementId = replacement.json.schedule.id;
    expect(replacementId).not.toBe(labScheduleId);

    // Reactivating the old schedule deactivates the replacement.
    const reactivated = await call('PATCH', `/schedules/${labScheduleId}`, {
      token: adminToken,
      body: { is_active: true },
    });
    expect(reactivated.status).toBe(200);
    expect(reactivated.json.schedule.is_active).toBe(true);

    // The replacement should now be inactive: activating it flips the old one off.
    const flipped = await call('PATCH', `/schedules/${replacementId}`, {
      token: adminToken,
      body: { is_active: true },
    });
    expect(flipped.json.schedule.is_active).toBe(true);

    const rooms = await call('GET', '/rooms', { token: adminToken });
    const lab = rooms.json.data.find((room: any) => room.id === labRoomId);
    expect(lab.active_schedule.id).toBe(replacementId);

    // Restore the original 00:00-23:59 schedule for Sara for the scan tests.
    const restored = await call('PATCH', `/schedules/${labScheduleId}`, {
      token: adminToken,
      body: { is_active: true, assigned_to: saraId, window_start: '00:00', window_end: '23:59' },
    });
    expect(restored.status).toBe(200);
    expect(restored.json.schedule).toMatchObject({ is_active: true, assigned_to: saraId, window_start: '00:00', window_end: '23:59' });
  });

  it('updates a weekly schedule partially without resending its days', async () => {
    const rooms = await call('GET', '/rooms', { token: adminToken });
    const serverRoom = rooms.json.data.find((room: any) => room.name === 'Server Room 1F');
    expect(serverRoom?.active_schedule?.frequency).toBe('weekly');
    const scheduleId = serverRoom.active_schedule.id;
    const days = serverRoom.active_schedule.days_of_week;

    const deactivated = await call('PATCH', `/schedules/${scheduleId}`, {
      token: adminToken,
      body: { is_active: false },
    });
    expect(deactivated.status).toBe(200);
    expect(deactivated.json.schedule).toMatchObject({
      is_active: false,
      frequency: 'weekly',
      days_of_week: days,
      assigned_to: serverRoom.active_schedule.assigned_to,
    });

    const reactivated = await call('PATCH', `/schedules/${scheduleId}`, {
      token: adminToken,
      body: { is_active: true, window_start: '16:00', window_end: '17:00' },
    });
    expect(reactivated.status).toBe(200);
    expect(reactivated.json.schedule).toMatchObject({
      is_active: true,
      frequency: 'weekly',
      days_of_week: days,
      window_start: '16:00',
      window_end: '17:00',
    });
  });

  it('validates schedule updates', async () => {
    expectErrorEnvelope(
      await call('PATCH', `/schedules/${labScheduleId}`, { token: adminToken, body: { window_end: '00:00' } }),
      400,
    );
    expectErrorEnvelope(await call('PATCH', `/schedules/${labScheduleId}`, { token: adminToken, body: {} }), 400);
    expectErrorEnvelope(await call('PATCH', `/schedules/${randomUUID()}`, { token: adminToken, body: { is_active: false } }), 404);
    expectErrorEnvelope(
      await call('PATCH', `/schedules/${labScheduleId}`, { token: adminToken, body: { assigned_to: randomUUID() } }),
      400,
    );
  });

  it('updates a room and regenerates its QR token', async () => {
    const renamed = await call('PATCH', `/rooms/${labRoomId}`, { token: adminToken, body: { name: 'Test Lab', floor: 3 } });
    expect(renamed.status).toBe(200);
    const previousToken = renamed.json.room.qr_token;

    const regenerated = await call('PATCH', `/rooms/${labRoomId}`, { token: adminToken, body: { regenerate_qr: true } });
    expect(regenerated.status).toBe(200);
    labQrToken = regenerated.json.room.qr_token;
    expect(labQrToken).not.toBe(previousToken);
    expect(labQrToken).toMatch(/^[a-f0-9]{32}$/);
    expect(regenerated.json.room.active_schedule.id).toBe(labScheduleId);

    expectErrorEnvelope(await call('PATCH', `/rooms/${labRoomId}`, { token: adminToken, body: {} }), 400);
    expectErrorEnvelope(await call('PATCH', `/rooms/${randomUUID()}`, { token: adminToken, body: { name: 'Ghost' } }), 404);
  });
});

// ---------------------------------------------------------------------------
// Scans
// ---------------------------------------------------------------------------

describe('scans', () => {
  it("returns today's rooms for the signed-in staff member with status", async () => {
    const res = await call('GET', '/rooms/my', { token: saraToken });
    expect(res.status).toBe(200);
    expect(res.json.date).toBe(today);
    expect(res.json.timezone).toBe(config.APP_TIMEZONE);
    const lab = res.json.rooms.find((entry: any) => entry.room.id === labRoomId);
    expect(lab).toBeTruthy();
    expect(lab.status).toBe('due');
    expect(lab.schedule).toMatchObject({ window_start: '00:00', window_end: '23:59' });
    expect(lab.room).not.toHaveProperty('qr_token');
    for (const entry of res.json.rooms) {
      expect(['due', 'done', 'overdue']).toContain(entry.status);
    }

    // Omar's rooms do not include Sara's lab.
    const omarRooms = await call('GET', '/rooms/my', { token: omarToken });
    expect(omarRooms.json.rooms.some((entry: any) => entry.room.id === labRoomId)).toBe(false);
  });

  it('confirms a cleaning by QR token and returns the stored scan', async () => {
    labScanId = randomUUID();
    const checklist = [
      { item: 'Surfaces dusted and wiped', done: true },
      { item: 'Trash emptied', done: false },
    ];
    const res = await call('POST', '/scans', {
      token: saraToken,
      body: { scan_id: labScanId, qr_token: labQrToken, scanned_at: new Date().toISOString(), checklist },
    });
    expect(res.status).toBe(201);
    expect(res.json.duplicate).toBe(false);
    expect(res.json.scan).toMatchObject({
      id: labScanId,
      room_id: labRoomId,
      room: { id: labRoomId, name: 'Test Lab', floor: 3 },
      user_id: saraId,
      service_date: today,
      photo_url: null,
      photo_signed_url: null,
      checklist,
    });

    const rooms = await call('GET', '/rooms/my', { token: saraToken });
    const lab = rooms.json.rooms.find((entry: any) => entry.room.id === labRoomId);
    expect(lab.status).toBe('done');
    expect(lab.scan.id).toBe(labScanId);
  });

  it('is idempotent on scan_id: retries return the existing scan', async () => {
    const auditBefore = await call('GET', '/audit/verify', { token: adminToken });
    const res = await call('POST', '/scans', {
      token: saraToken,
      body: { scan_id: labScanId, qr_token: labQrToken, scanned_at: new Date().toISOString() },
    });
    expect(res.status).toBe(200);
    expect(res.json.duplicate).toBe(true);
    expect(res.json.scan.id).toBe(labScanId);
    const auditAfter = await call('GET', '/audit/verify', { token: adminToken });
    expect(auditAfter.json.entries_checked).toBe(auditBefore.json.entries_checked);
  });

  it('rejects a second cleaning for the same room and day', async () => {
    const res = await call('POST', '/scans', {
      token: saraToken,
      body: { scan_id: randomUUID(), qr_token: labQrToken, scanned_at: new Date().toISOString() },
    });
    expectErrorEnvelope(res, 409);
    expect(res.json.message).toContain('already cleaned');
  });

  it('rejects unknown, foreign and unscheduled scans', async () => {
    const unknownQr = await call('POST', '/scans', {
      token: saraToken,
      body: { scan_id: randomUUID(), qr_token: 'ffffffffffffffffffffffffffffffff', scanned_at: new Date().toISOString() },
    });
    expectErrorEnvelope(unknownQr, 404);

    // Weekly room that does not run today.
    const otherDay = (weekdayOfDate(today) + 3) % 7;
    const weekly = await createRoomWithSchedule('Weekly Room', 3, saraId, '10:00', '11:00', 'weekly', [otherDay]);
    const notToday = await call('POST', '/scans', {
      token: saraToken,
      body: { scan_id: randomUUID(), qr_token: weekly.qrToken, scanned_at: new Date().toISOString() },
    });
    expectErrorEnvelope(notToday, 403);
    expect(notToday.json.message).toContain('not scheduled');

    // Room assigned to Omar: Sara cannot scan it, Omar can.
    const omarRoom = await createRoomWithSchedule('Omar Room', 3, omarId, '00:00', '23:59');
    omarRoomId = omarRoom.roomId;
    const foreign = await call('POST', '/scans', {
      token: saraToken,
      body: { scan_id: randomUUID(), qr_token: omarRoom.qrToken, scanned_at: new Date().toISOString() },
    });
    expectErrorEnvelope(foreign, 403);
    expect(foreign.json.message).toContain('another team member');

    omarScanId = randomUUID();
    const omarScan = await call('POST', '/scans', {
      token: omarToken,
      body: { scan_id: omarScanId, qr_token: omarRoom.qrToken, scanned_at: new Date().toISOString() },
    });
    expect(omarScan.status).toBe(201);

    // Sara cannot claim Omar's scan_id.
    const hijack = await call('POST', '/scans', {
      token: saraToken,
      body: { scan_id: omarScanId, qr_token: labQrToken, scanned_at: new Date().toISOString() },
    });
    expectErrorEnvelope(hijack, 409);
  });

  it('rejects scans from the far future or older than the offline window', async () => {
    const future = new Date(Date.now() + 15 * 60_000).toISOString();
    const futureRes = await call('POST', '/scans', {
      token: saraToken,
      body: { scan_id: randomUUID(), qr_token: labQrToken, scanned_at: future },
    });
    expectErrorEnvelope(futureRes, 400);
    expect(futureRes.json.message.toLowerCase()).toContain('future');

    const tooOld = new Date(Date.now() - (config.MAX_OFFLINE_SCAN_AGE_DAYS + 1) * 86_400_000).toISOString();
    const oldRes = await call('POST', '/scans', {
      token: saraToken,
      body: { scan_id: randomUUID(), qr_token: labQrToken, scanned_at: tooOld },
    });
    expectErrorEnvelope(oldRes, 400);
    expect(oldRes.json.message.toLowerCase()).toContain('older');
  });

  it('validates scan payloads with Zod', async () => {
    const bad = await call('POST', '/scans', {
      token: saraToken,
      body: { scan_id: 'not-a-uuid', qr_token: labQrToken, scanned_at: 'yesterday' },
    });
    expectErrorEnvelope(bad, 400);
  });

  it('batch-syncs an offline queue per item, safe to retry without duplicates', async () => {
    const batch = await createRoomWithSchedule('Batch Room', 4, saraId, '00:00', '23:59');
    batchRoomId = batch.roomId;
    const scanId = randomUUID();
    const nowIso = new Date().toISOString();
    const payload = [
      {
        scan_id: scanId,
        qr_token: batch.qrToken,
        scanned_at: nowIso,
        checklist: [{ item: 'Floors swept and mopped', done: true }],
      },
      // Same scan twice in one batch (client bug / duplicate queue entry).
      { scan_id: scanId, qr_token: batch.qrToken, scanned_at: nowIso, checklist: [] },
      // Unknown QR token.
      { scan_id: randomUUID(), qr_token: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', scanned_at: nowIso },
      // Malformed item.
      { scan_id: 'nope', qr_token: 'x', scanned_at: 'not-a-date' },
      // Room already cleaned today (Test Lab).
      { scan_id: randomUUID(), qr_token: labQrToken, scanned_at: nowIso },
    ];

    const first = await call('POST', '/scans/sync', { token: saraToken, body: { scans: payload } });
    expect(first.status).toBe(200);
    expect(first.json.summary).toEqual({ synced: 1, duplicates: 1, failed: 3 });
    expect(first.json.results.map((item: any) => item.status)).toEqual(['synced', 'duplicate', 'failed', 'failed', 'failed']);
    expect(first.json.results[0].scan.id).toBe(scanId);
    expect(first.json.results[2].error.statusCode).toBe(404);
    expect(first.json.results[3].error.statusCode).toBe(400);
    expect(first.json.results[4].error.statusCode).toBe(409);
    for (const failed of first.json.results.slice(2)) {
      expect(Object.keys(failed.error).sort()).toEqual(['error', 'message', 'statusCode']);
    }

    // Retrying the whole batch is safe: nothing is created twice.
    const retry = await call('POST', '/scans/sync', { token: saraToken, body: { scans: payload } });
    expect(retry.status).toBe(200);
    expect(retry.json.summary).toEqual({ synced: 0, duplicates: 2, failed: 3 });
    expect(retry.json.results[0].scan.id).toBe(scanId);

    const history = await call('GET', '/scans/my?page=1&limit=50', { token: saraToken });
    const matches = history.json.data.filter((scan: any) => scan.id === scanId);
    expect(matches).toHaveLength(1);
    expect(matches[0].room.name).toBe('Batch Room');
  });

  it('validates the sync body', async () => {
    expectErrorEnvelope(await call('POST', '/scans/sync', { token: saraToken, body: { scans: [] } }), 400);
    expectErrorEnvelope(await call('POST', '/scans/sync', { token: saraToken, body: {} }), 400);
    expectErrorEnvelope(
      await call('POST', '/scans/sync', { token: saraToken, body: { scans: Array.from({ length: 51 }, () => ({})) } }),
      400,
    );
  });

  it("paginates the staff member's own scan history", async () => {
    const page1 = await call('GET', '/scans/my?page=1&limit=5', { token: saraToken });
    expect(page1.status).toBe(200);
    expect(page1.json.data).toHaveLength(5);
    expect(page1.json.pagination).toMatchObject({ page: 1, limit: 5, has_more: true });
    expect(page1.json.pagination.total).toBeGreaterThanOrEqual(9);
    for (const scan of page1.json.data) {
      expect(scan.user_id).toBe(saraId);
      expect(scan.room).toHaveProperty('name');
    }
    const sortedDesc = [...page1.json.data].sort((a: any, b: any) => Date.parse(b.scanned_at) - Date.parse(a.scanned_at));
    expect(page1.json.data.map((scan: any) => scan.id)).toEqual(sortedDesc.map((scan: any) => scan.id));

    const page2 = await call('GET', '/scans/my?page=2&limit=5', { token: saraToken });
    expect(page2.status).toBe(200);
    const ids1 = new Set(page1.json.data.map((scan: any) => scan.id));
    expect(page2.json.data.some((scan: any) => ids1.has(scan.id))).toBe(false);

    expectErrorEnvelope(await call('GET', '/scans/my?limit=100', { token: saraToken }), 400);
    expectErrorEnvelope(await call('GET', '/scans/my?page=0', { token: saraToken }), 400);

    // Omar only sees his own scans.
    const omarHistory = await call('GET', '/scans/my?page=1&limit=50', { token: omarToken });
    expect(omarHistory.json.data.some((scan: any) => scan.id === omarScanId)).toBe(true);
    expect(omarHistory.json.data.some((scan: any) => scan.id === labScanId)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Proof photos
// ---------------------------------------------------------------------------

describe('proof photos', () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  );

  function photoForm(contents: Buffer, type: string, filename: string, field = 'photo'): FormData {
    const form = new FormData();
    form.append(field, new File([new Uint8Array(contents)], filename, { type }));
    return form;
  }

  it('uploads a proof photo to the private bucket and returns a signed URL', async () => {
    const res = await call('POST', `/scans/${labScanId}/photo`, {
      token: saraToken,
      formData: photoForm(png, 'image/png', 'proof.png'),
    });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({
      scan_id: labScanId,
      photo_url: `scans/${saraId}/${labScanId}.png`,
      expires_in: config.SIGNED_URL_TTL_SECONDS,
    });
    expect(typeof res.json.photo_signed_url).toBe('string');
    expect(res.json.photo_signed_url).toContain('/storage/v1/object/sign/');

    // The signed URL serves the exact bytes.
    const download = await fetch(res.json.photo_signed_url);
    expect(download.status).toBe(200);
    const downloaded = Buffer.from(await download.arrayBuffer());
    expect(downloaded.equals(png)).toBe(true);

    // The bucket is private: unsigned access is refused.
    const direct = await fetch(`${config.SUPABASE_URL}/storage/v1/object/${SCAN_PHOTOS_BUCKET}/${res.json.photo_url}`);
    expect(direct.status).not.toBe(200);
  });

  it('returns signed photo URLs in the staff history and admin proof trail', async () => {
    const mine = await call('GET', '/scans/my?page=1&limit=50', { token: saraToken });
    const scan = mine.json.data.find((entry: any) => entry.id === labScanId);
    expect(scan.photo_url).toBe(`scans/${saraId}/${labScanId}.png`);
    expect(scan.photo_signed_url).toContain('/storage/v1/object/sign/');

    const trail = await call('GET', `/scans?room_id=${labRoomId}&staff_id=${saraId}&limit=50`, { token: adminToken });
    expect(trail.status).toBe(200);
    const adminScan = trail.json.data.find((entry: any) => entry.id === labScanId);
    expect(adminScan.photo_signed_url).toContain('/storage/v1/object/sign/');
    expect(adminScan.staff).toMatchObject({ id: saraId, name: 'Sara Hassan', email: sara.email });
    expect(adminScan.audit_hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('enforces photo ownership and scan existence', async () => {
    const foreign = await call('POST', `/scans/${labScanId}/photo`, {
      token: omarToken,
      formData: photoForm(png, 'image/png', 'proof.png'),
    });
    expectErrorEnvelope(foreign, 403);

    const missing = await call('POST', `/scans/${randomUUID()}/photo`, {
      token: saraToken,
      formData: photoForm(png, 'image/png', 'proof.png'),
    });
    expectErrorEnvelope(missing, 404);
  });

  it('validates the upload format, field name, size and content type', async () => {
    const badId = await call('POST', `/scans/${randomUUID()}/photo`, {
      token: saraToken,
      formData: photoForm(png, 'image/png', 'proof.png'),
    });
    expectErrorEnvelope(badId, 404);

    expectErrorEnvelope(
      await call('POST', `/scans/${labScanId}/photo`, { token: saraToken, body: { photo: 'base64' } }),
      400,
    );

    const wrongField = await call('POST', `/scans/${labScanId}/photo`, {
      token: saraToken,
      formData: photoForm(png, 'image/png', 'proof.png', 'file'),
    });
    expectErrorEnvelope(wrongField, 400);

    const wrongType = await call('POST', `/scans/${labScanId}/photo`, {
      token: saraToken,
      formData: photoForm(Buffer.from('hello'), 'text/plain', 'notes.txt'),
    });
    expectErrorEnvelope(wrongType, 400);

    const empty = await call('POST', `/scans/${labScanId}/photo`, {
      token: saraToken,
      formData: photoForm(Buffer.alloc(0), 'image/png', 'empty.png'),
    });
    expectErrorEnvelope(empty, 400);

    const huge = Buffer.alloc(config.MAX_PHOTO_BYTES + 2048, 7);
    const tooBig = await call('POST', `/scans/${labScanId}/photo`, {
      token: saraToken,
      formData: photoForm(huge, 'image/jpeg', 'huge.jpg'),
    });
    expectErrorEnvelope(tooBig, 413);
  });
});

// ---------------------------------------------------------------------------
// Proof trail, reports & audit
// ---------------------------------------------------------------------------

describe('proof trail, reports & audit', () => {
  it('filters admin scans by room, staff and period', async () => {
    const res = await call('GET', `/scans?room_id=${labRoomId}&staff_id=${saraId}&from=${today}&to=${today}&limit=50`, {
      token: adminToken,
    });
    expect(res.status).toBe(200);
    expect(res.json.data).toHaveLength(1);
    expect(res.json.data[0].id).toBe(labScanId);
    expect(res.json.pagination.total).toBe(1);

    const encoder = await call('GET', `/scans?staff_id=${encodeURIComponent(omarId)}&limit=50`, { token: adminToken });
    expect(encoder.json.data.every((scan: any) => scan.user_id === omarId)).toBe(true);

    expectErrorEnvelope(await call('GET', '/scans?room_id=not-a-uuid', { token: adminToken }), 400);
    expectErrorEnvelope(await call('GET', `/scans?from=${today}&to=${yesterday}`, { token: adminToken }), 400);
    expectErrorEnvelope(await call('GET', '/scans?from=17-12-2026', { token: adminToken }), 400);
  });

  it('reports the seeded missed cleaning as overdue', async () => {
    const res = await call('GET', `/reports/overdue?from=${yesterday}&to=${yesterday}`, { token: adminToken });
    expect(res.status).toBe(200);
    expect(res.json.range).toEqual({ from: yesterday, to: yesterday, timezone: config.APP_TIMEZONE });
    expect(res.json.summary.overdue).toBeGreaterThanOrEqual(1);
    expect(res.json.summary.done + res.json.summary.overdue + res.json.summary.pending).toBe(res.json.summary.expected);

    const missed = res.json.items.find(
      (item: any) => item.room.name === 'Storage Room 2F' && item.service_date === yesterday,
    );
    expect(missed).toBeTruthy();
    expect(missed.status).toBe('overdue');
    expect(missed.minutes_overdue).toBeGreaterThan(0);
    expect(missed.scan).toBeNull();
    expect(missed.staff).toMatchObject({ name: 'Omar Khaled' });

    // Every other daily room was cleaned yesterday.
    const cleanedYesterday = res.json.items.filter(
      (item: any) => item.service_date === yesterday && item.status === 'done' && item.room.name !== 'Storage Room 2F',
    );
    expect(cleanedYesterday.length).toBeGreaterThanOrEqual(10);

    const onlyOverdue = await call('GET', `/reports/overdue?from=${yesterday}&to=${yesterday}&only_overdue=true`, {
      token: adminToken,
    });
    expect(onlyOverdue.json.items.every((item: any) => item.status === 'overdue')).toBe(true);
    expect(onlyOverdue.json.items).toHaveLength(res.json.summary.overdue);

    // Room filter narrows to the missed room only.
    const filtered = await call(
      'GET',
      `/reports/overdue?from=${yesterday}&to=${yesterday}&room_id=${storageRoomId}`,
      { token: adminToken },
    );
    expect(filtered.json.items).toHaveLength(1);
    expect(filtered.json.items[0].status).toBe('overdue');

    expectErrorEnvelope(await call('GET', '/reports/overdue?from=2026-01-01&to=2026-12-31', { token: adminToken }), 400);
  });

  it('defaults the overdue report to today and validates the query', async () => {
    const res = await call('GET', '/reports/overdue', { token: adminToken });
    expect(res.status).toBe(200);
    expect(res.json.range.from).toBe(today);
    expect(res.json.range.to).toBe(today);
    expect(res.json.summary.expected).toBeGreaterThanOrEqual(11);
    expectErrorEnvelope(await call('GET', '/reports/overdue?room_id=nope', { token: adminToken }), 400);
  });

  it('exports a CSV proof with completed and missed rows', async () => {
    const missedCsv = await call(
      'GET',
      `/reports/proof?room_id=${storageRoomId}&from=${yesterday}&to=${yesterday}&format=csv`,
      { token: adminToken },
    );
    expect(missedCsv.status).toBe(200);
    expect(missedCsv.headers.get('content-type')).toContain('text/csv');
    expect(missedCsv.headers.get('content-disposition')).toMatch(/attachment; filename="cleaning-proof-.*\.csv"/);
    const missedLines = missedCsv.text.replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(missedLines[0]).toContain('status,service_date,scanned_at_local');
    expect(missedLines[0]).toContain('audit_hash,scan_id');
    expect(missedLines).toHaveLength(2);
    expect(missedLines[1]).toContain(`missed,${yesterday},,`);
    expect(missedLines[1]).toContain('Storage Room 2F');
    expect(missedLines[1]).toContain('Omar Khaled');

    const completedCsv = await call(
      'GET',
      `/reports/proof?room_id=${labRoomId}&from=${today}&to=${today}&format=csv`,
      { token: adminToken },
    );
    expect(completedCsv.status).toBe(200);
    const completedLines = completedCsv.text.replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(completedLines).toHaveLength(2);
    expect(completedLines[1]).toContain(`completed,${today},`);
    expect(completedLines[1]).toContain('Test Lab');
    expect(completedLines[1]).toContain('Sara Hassan');
    expect(completedLines[1]).toContain(labScanId);
    expect(completedLines[1]).toMatch(/[a-f0-9]{64}/);
    expect(completedLines[1]).toContain('/storage/v1/object/sign/');
  });

  it('exports a valid PDF proof', async () => {
    const res = await call(
      'GET',
      `/reports/proof?room_id=${storageRoomId}&from=${yesterday}&to=${yesterday}&format=pdf`,
      { token: adminToken },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/pdf');
    expect(res.headers.get('content-disposition')).toMatch(/attachment; filename="cleaning-proof-.*\.pdf"/);
    expect(res.buffer.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(res.buffer.length).toBeGreaterThan(1500);

    // Range across all rooms also renders (multiple table rows, page handling).
    const wide = await call('GET', `/reports/proof?from=${addDays(today, -6)}&to=${today}&format=pdf`, {
      token: adminToken,
    });
    expect(wide.status).toBe(200);
    expect(wide.buffer.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  it('validates proof export queries', async () => {
    expectErrorEnvelope(await call('GET', '/reports/proof?format=json', { token: adminToken }), 400);
    expectErrorEnvelope(await call('GET', `/reports/proof?from=${today}&to=${yesterday}`, { token: adminToken }), 400);
    expectErrorEnvelope(await call('GET', `/reports/proof?room_id=${randomUUID()}`, { token: adminToken }), 404);
  });

  it('verifies the audit hash chain end to end', async () => {
    const res = await call('GET', '/audit/verify', { token: adminToken });
    expect(res.status).toBe(200);
    expect(res.json.valid).toBe(true);
    expect(res.json.broken_at_id).toBeNull();
    expect(res.json.reason).toBeNull();
    // The seeded scan count depends on how many of today's windows have completed
    // when the suite runs, so compare against the actual audit_log row count
    // (seeded week + Lab + Omar room + Batch Room; the duplicate retry adds nothing).
    const { count, error } = await ctx.db.from('audit_log').select('*', { count: 'exact', head: true });
    expect(error).toBeNull();
    expect(res.json.entries_checked).toBe(count);
    expect(res.json.entries_checked).toBeGreaterThanOrEqual(82);
    expect(res.json.head).not.toBeNull();
    // Audit ids come from an identity sequence, so they are monotonic but not necessarily contiguous.
    expect(res.json.head.last_audit_id).toBeGreaterThanOrEqual(res.json.entries_checked);
    expect(res.json.head.last_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(typeof res.json.verified_at).toBe('string');
  });

  it('keeps audit_log append-only even for the service role', async () => {
    const verified = await call('GET', '/audit/verify', { token: adminToken });
    const targetId: number = verified.json.head.last_audit_id;

    const update = await ctx.db.from('audit_log').update({ hash: '0'.repeat(64) }).eq('id', targetId);
    expect(update.error).not.toBeNull();
    expect(update.error?.message ?? '').toContain('append-only');

    const del = await ctx.db.from('audit_log').delete().eq('id', targetId);
    expect(del.error).not.toBeNull();
    expect(del.error?.message ?? '').toContain('append-only');


    const stillValid = await call('GET', '/audit/verify', { token: adminToken });
    expect(stillValid.json.valid).toBe(true);
  });

  it('enforces RLS: staff JWTs only see their own rows via the Supabase Data API', async () => {
    // Use the public API URL with a staff JWT directly, bypassing our backend.
    const restUrl = `${config.SUPABASE_URL}/rest/v1`;
    const saraHeaders = { apikey: config.SUPABASE_ANON_KEY, Authorization: `Bearer ${saraToken}` };

    const scans = await fetch(`${restUrl}/scans?select=id,user_id`, { headers: saraHeaders });
    expect(scans.status).toBe(200);
    const scanRows = (await scans.json()) as { id: string; user_id: string }[];
    expect(scanRows.length).toBeGreaterThan(0);
    expect(scanRows.every((row) => row.user_id === saraId)).toBe(true);

    const profiles = await fetch(`${restUrl}/profiles?select=id,email`, { headers: saraHeaders });
    const profileRows = (await profiles.json()) as { id: string }[];
    expect(profileRows.map((row) => row.id)).toEqual([saraId]);

    const auditRows = await fetch(`${restUrl}/audit_log?select=id`, { headers: saraHeaders });
    expect((await auditRows.json()) as unknown[]).toHaveLength(0);

    const insertOther = await fetch(`${restUrl}/scans`, {
      method: 'POST',
      headers: { ...saraHeaders, 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify({
        id: randomUUID(),
        room_id: batchRoomId,
        schedule_id: randomUUID(),
        user_id: omarId,
        scanned_at: new Date().toISOString(),
        service_date: today,
      }),
    });
    expect(insertOther.status).toBeGreaterThanOrEqual(400);

    const adminHeaders = { apikey: config.SUPABASE_ANON_KEY, Authorization: `Bearer ${adminToken}` };
    const allProfiles = await fetch(`${restUrl}/profiles?select=id`, { headers: adminHeaders });
    const allProfileRows = (await allProfiles.json()) as { id: string }[];
    expect(allProfileRows.length).toBeGreaterThanOrEqual(5);

    // Anon key alone cannot read any table.
    const anon = await fetch(`${restUrl}/rooms?select=id`, { headers: { apikey: config.SUPABASE_ANON_KEY } });
    const anonBody = await anon.text();
    expect(anon.status >= 400 || anonBody === '[]').toBe(true);
  });
});

// Silence unused variable lint for adminId (kept for debugging clarity).
void adminId;
