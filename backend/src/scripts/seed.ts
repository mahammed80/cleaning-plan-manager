/**
 * Demo seeder.
 *
 * Creates test accounts, 12 rooms on 2 floors with schedules, one week of scans
 * (including one missed cleaning), a valid audit hash chain, and printable QR
 * cards in backend/qr-codes/.
 *
 * Safe to re-run: it wipes demo data first (auth users, rooms, schedules,
 * scans and audit entries) and then rebuilds everything deterministically
 * relative to "today" in APP_TIMEZONE.
 *
 * Usage: pnpm seed
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { loadConfig } from '../config.js';
import { createContext, type BackendContext } from '../lib/context.js';
import {
  addDays,
  weekdayOfDate,
  zonedDateTimeToUtc,
  zonedDateString,
  zonedTimeString,
} from '../lib/time.js';
import { verifyAuditChain } from '../services/audit.service.js';
import { getMyRooms } from '../services/rooms.service.js';
import type { AppRole, ChecklistItem, ScheduleFrequency } from '../types.js';
import { generateQrCards, type QrCardRoom } from './generate-qr.js';

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

const USERS = {
  admin: { name: 'Nadia Farouk', email: 'admin@cleaning.test', password: 'Admin123!', role: 'admin' as AppRole },
  sara: { name: 'Sara Hassan', email: 'staff@cleaning.test', password: 'Staff123!', role: 'staff' as AppRole },
  omar: { name: 'Omar Khaled', email: 'omar@cleaning.test', password: 'Staff123!', role: 'staff' as AppRole },
};

type StaffKey = 'sara' | 'omar';

interface SeedRoom {
  name: string;
  floor: number;
  frequency: ScheduleFrequency;
  days: number[];
  windowStart: string;
  windowEnd: string;
  staff: StaffKey;
  /** Skips yesterday's cleaning so the proof trail contains one missed cleaning. */
  missedYesterday?: boolean;
}

const ROOMS: SeedRoom[] = [
  { name: 'Reception & Lobby', floor: 1, frequency: 'daily', days: ALL_DAYS, windowStart: '07:00', windowEnd: '09:00', staff: 'sara' },
  { name: 'Conference Room A', floor: 1, frequency: 'daily', days: ALL_DAYS, windowStart: '09:00', windowEnd: '11:00', staff: 'sara' },
  { name: 'Open Office North', floor: 1, frequency: 'daily', days: ALL_DAYS, windowStart: '11:00', windowEnd: '13:00', staff: 'sara' },
  { name: 'Kitchen & Pantry', floor: 1, frequency: 'daily', days: ALL_DAYS, windowStart: '12:00', windowEnd: '14:00', staff: 'omar' },
  { name: 'Restrooms 1F', floor: 1, frequency: 'daily', days: ALL_DAYS, windowStart: '14:00', windowEnd: '16:00', staff: 'sara' },
  { name: 'Server Room 1F', floor: 1, frequency: 'weekly', days: [1, 3, 5], windowStart: '16:00', windowEnd: '17:00', staff: 'omar' },
  { name: 'Executive Office 201', floor: 2, frequency: 'daily', days: ALL_DAYS, windowStart: '08:00', windowEnd: '10:00', staff: 'sara' },
  { name: 'Meeting Room 2B', floor: 2, frequency: 'daily', days: ALL_DAYS, windowStart: '10:00', windowEnd: '12:00', staff: 'omar' },
  { name: 'Open Office South', floor: 2, frequency: 'daily', days: ALL_DAYS, windowStart: '13:00', windowEnd: '15:00', staff: 'sara' },
  { name: 'Restrooms 2F', floor: 2, frequency: 'daily', days: ALL_DAYS, windowStart: '15:00', windowEnd: '17:00', staff: 'omar' },
  { name: 'Library & Quiet Zone', floor: 2, frequency: 'daily', days: ALL_DAYS, windowStart: '16:00', windowEnd: '18:00', staff: 'sara' },
  { name: 'Storage Room 2F', floor: 2, frequency: 'daily', days: ALL_DAYS, windowStart: '07:00', windowEnd: '08:00', staff: 'omar', missedYesterday: true },
];

const CHECKLIST_TEMPLATE = [
  'Surfaces dusted and wiped',
  'Floors swept and mopped',
  'Restroom sanitised',
  'Trash emptied',
  'Supplies restocked',
];

function buildChecklist(roomIndex: number, dayOfMonth: number): ChecklistItem[] {
  return CHECKLIST_TEMPLATE.map((item, itemIndex) => ({
    item,
    done: !((roomIndex + itemIndex + dayOfMonth) % 6 === 0),
  }));
}

async function deleteExistingDemoUsers(ctx: BackendContext): Promise<void> {
  const emails = new Set(Object.values(USERS).map((user) => user.email));
  let page = 1;
  for (;;) {
    const { data, error } = await ctx.db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`Could not list auth users: ${error.message}`);
    // Remove the seeded accounts and any test accounts created under the reserved demo domain.
    const toDelete = data.users.filter((user) => user.email && (emails.has(user.email) || user.email.endsWith('@cleaning.test')));
    for (const user of toDelete) {
      const { error: deleteError } = await ctx.db.auth.admin.deleteUser(user.id);
      if (deleteError) throw new Error(`Could not delete user ${user.email}: ${deleteError.message}`);
    }
    if (data.users.length < 1000) break;
    page += 1;
  }
}

async function createDemoUser(ctx: BackendContext, user: (typeof USERS)[StaffKey]): Promise<string> {
  const { data, error } = await ctx.db.auth.admin.createUser({
    email: user.email,
    password: user.password,
    email_confirm: true,
    user_metadata: { name: user.name },
  });
  if (error || !data.user) {
    throw new Error(`Could not create ${user.email}: ${error?.message ?? 'unknown error'}`);
  }
  if (user.role === 'admin') {
    const { error: roleError } = await ctx.db
      .from('profiles')
      .update({ role: 'admin' })
      .eq('id', data.user.id);
    if (roleError) throw new Error(`Could not promote admin user: ${roleError.message}`);
  }
  return data.user.id;
}

interface SeededRoom {
  index: number;
  roomId: string;
  scheduleId: string;
  name: string;
  floor: number;
  qrToken: string;
  staffId: string;
  config: SeedRoom;
}

interface PlannedScan {
  date: string;
  room: SeededRoom;
  scannedAt: Date;
  checklist: ChecklistItem[];
}

async function main(): Promise<void> {
  const config = loadConfig();
  const ctx = createContext(config);
  const timezone = config.APP_TIMEZONE;
  const now = new Date();
  const today = zonedDateString(now, timezone);

  console.log(`Seeding demo data (timezone ${timezone}, today ${today})…`);

  // 1. Wipe previous demo data.
  const { error: resetError } = await ctx.db.rpc('reset_demo_data');
  if (resetError) {
    throw new Error(
      `reset_demo_data failed: ${resetError.message}. Did you apply supabase/migrations to this project?`,
    );
  }
  await deleteExistingDemoUsers(ctx);

  // 2. Create accounts.
  const adminId = await createDemoUser(ctx, USERS.admin);
  const saraId = await createDemoUser(ctx, USERS.sara);
  const omarId = await createDemoUser(ctx, USERS.omar);
  const staffIds: Record<StaffKey, string> = { sara: saraId, omar: omarId };
  console.log('Created accounts:', Object.values(USERS).map((user) => `${user.email} (${user.role})`).join(', '));

  // 3. Rooms + schedules. Schedules are backdated two weeks so historical
  //    occurrences (and the missed cleaning) are covered by overdue reports.
  const scheduleCreatedAt = new Date(now.getTime() - 14 * 86_400_000).toISOString();
  const seededRooms: SeededRoom[] = [];

  for (const [index, roomConfig] of ROOMS.entries()) {
    const qrToken = randomBytes(16).toString('hex');
    const { data: roomData, error: roomError } = await ctx.db
      .from('rooms')
      .insert({ name: roomConfig.name, floor: roomConfig.floor, qr_token: qrToken })
      .select('id')
      .single();
    if (roomError || !roomData) {
      throw new Error(`Could not create room ${roomConfig.name}: ${roomError?.message ?? ''}`);
    }
    const roomId = (roomData as { id: string }).id;
    const staffId = staffIds[roomConfig.staff];

    const { data: scheduleData, error: scheduleError } = await ctx.db.rpc('set_room_schedule', {
      p_room_id: roomId,
      p_assigned_to: staffId,
      p_frequency: roomConfig.frequency,
      p_days_of_week: roomConfig.frequency === 'daily' ? ALL_DAYS : roomConfig.days,
      p_window_start: `${roomConfig.windowStart}:00`,
      p_window_end: `${roomConfig.windowEnd}:00`,
    });
    if (scheduleError || !scheduleData) {
      throw new Error(`Could not schedule ${roomConfig.name}: ${scheduleError?.message ?? ''}`);
    }
    const scheduleId = (scheduleData as { id: string }).id;

    const { error: backdateError } = await ctx.db
      .from('cleaning_schedules')
      .update({ created_at: scheduleCreatedAt })
      .eq('id', scheduleId);
    if (backdateError) throw new Error(`Could not backdate schedule: ${backdateError.message}`);

    seededRooms.push({
      index,
      roomId,
      scheduleId,
      name: roomConfig.name,
      floor: roomConfig.floor,
      qrToken,
      staffId,
      config: roomConfig,
    });
  }
  console.log(`Created ${seededRooms.length} rooms with schedules on floors 1 and 2.`);

  // 4. Plan one week of scans (the 7 days before today) plus today's completed
  //    windows. Today's rooms whose window is still open stay unscanned so the
  //    mobile app shows due / done / overdue states right away.
  const historyDates = Array.from({ length: 7 }, (_, offset) => addDays(today, offset - 7));
  const plan: PlannedScan[] = [];

  for (const date of historyDates) {
    const weekday = weekdayOfDate(date);
    for (const room of seededRooms) {
      if (!room.config.days.includes(weekday)) continue;
      const yesterday = addDays(today, -1);
      if (date === yesterday && room.config.missedYesterday) continue;

      const startUtc = zonedDateTimeToUtc(date, room.config.windowStart, timezone);
      const endUtc = zonedDateTimeToUtc(date, room.config.windowEnd, timezone);
      const span = endUtc.getTime() - startUtc.getTime();
      const offsetMs = Math.min(span * 0.45, (18 + (room.index % 4) * 6) * 60_000);
      const scannedAt = new Date(startUtc.getTime() + offsetMs);
      plan.push({
        date,
        room,
        scannedAt,
        checklist: buildChecklist(room.index, Number(date.slice(8, 10))),
      });
    }
  }

  // Scans for today: completed windows are recorded (except the problem room),
  // open windows remain due.
  for (const room of seededRooms) {
    if (room.config.missedYesterday) continue; // stays overdue once 08:00 passes
    const startUtc = zonedDateTimeToUtc(today, room.config.windowStart, timezone);
    const endUtc = zonedDateTimeToUtc(today, room.config.windowEnd, timezone);
    if (endUtc.getTime() > now.getTime() - 60_000) continue; // window still open → due

    const span = endUtc.getTime() - startUtc.getTime();
    const offsetMs = Math.min(span * 0.5, (15 + (room.index % 3) * 5) * 60_000);
    plan.push({
      date: today,
      room,
      scannedAt: new Date(startUtc.getTime() + offsetMs),
      checklist: buildChecklist(room.index, Number(today.slice(8, 10))),
    });
  }

  // Chronological order keeps the audit chain aligned with scan times.
  plan.sort((a, b) => a.scannedAt.getTime() - b.scannedAt.getTime() || a.room.index - b.room.index);

  let created = 0;
  for (const item of plan) {
    const { data, error } = await ctx.db.rpc('confirm_scan', {
      p_scan_id: randomUUID(),
      p_room_id: item.room.roomId,
      p_schedule_id: item.room.scheduleId,
      p_user_id: item.room.staffId,
      p_scanned_at: item.scannedAt.toISOString(),
      p_service_date: item.date,
      p_checklist: item.checklist,
    });
    if (error) {
      throw new Error(`Scan insert failed for ${item.room.name} on ${item.date}: ${error.message}`);
    }
    const result = data as { status: string };
    if (result.status !== 'created') {
      throw new Error(`Unexpected scan status for ${item.room.name} on ${item.date}: ${result.status}`);
    }
    created += 1;
  }
  console.log(`Created ${created} scans (${historyDates[0]} → ${today}), including 1 missed cleaning.`);

  // 5. Printable QR cards.
  const qrRooms: QrCardRoom[] = seededRooms.map((room) => ({
    id: room.roomId,
    name: room.name,
    floor: room.floor,
    qr_token: room.qrToken,
    window_start: room.config.windowStart,
    window_end: room.config.windowEnd,
  }));
  const { pdfPath, pngPaths } = await generateQrCards(qrRooms);
  console.log(`QR cards written: ${pngPaths.length} PNG files + ${pdfPath}`);

  // 6. Prove the audit chain and show today's board for the staff account.
  const audit = await verifyAuditChain(ctx);
  if (!audit.valid) {
    throw new Error(`Audit chain verification failed after seeding: ${audit.reason ?? 'unknown reason'}`);
  }
  console.log(`Audit chain valid: ${audit.entries_checked} entries, head ${audit.head?.last_hash.slice(0, 16)}…`);

  const board = await getMyRooms(ctx, saraId, now);
  console.log(`\nToday's rooms for ${USERS.sara.email}:`);
  for (const entry of board.rooms) {
    console.log(
      `  ${entry.status.padEnd(7)}  ${entry.room.name} (Floor ${entry.room.floor})  ${entry.schedule.window_start}-${entry.schedule.window_end}`,
    );
  }

  const missed = await ctx.db
    .from('scans')
    .select('id', { count: 'exact', head: true })
    .eq('service_date', addDays(today, -1));
  console.log(`Scans recorded yesterday: ${missed.count ?? 'n/a'} (one daily room was intentionally skipped).`);

  console.log('\nTest credentials');
  console.log('  Admin :', USERS.admin.email, '/', USERS.admin.password);
  console.log('  Staff :', USERS.sara.email, '/', USERS.sara.password);
  console.log('  Staff :', USERS.omar.email, '/', USERS.omar.password);
  console.log(`  Admin user id: ${adminId}`);
  console.log(`  Local time: ${zonedTimeString(now, timezone)} (${timezone})`);
}

main().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
