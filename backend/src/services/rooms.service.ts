import { randomBytes } from 'node:crypto';
import { AppError } from '../lib/errors.js';
import type { BackendContext } from '../lib/context.js';
import {
  normalizeTime,
  timeToMinutes,
  weekdayOfDate,
  zonedDateString,
  zonedMinutesOfDay,
} from '../lib/time.js';
import type { RoomDTO, RoomRow, ScheduleDTO, ScheduleRow, TodayRoomDTO, TodayStatus } from '../types.js';
import { toRoomDTO, toScheduleDTO } from './mappers.js';

interface ScheduleWithRoomRow extends ScheduleRow {
  rooms: { id: string; name: string; floor: number; is_active: boolean };
}

interface ActiveScheduleWithAssigneeRow extends ScheduleRow {
  profiles: { id: string; name: string; email: string | null } | null;
}

export interface MyRoomsResult {
  date: string;
  timezone: string;
  generated_at: string;
  rooms: TodayRoomDTO[];
}

/**
 * Rooms assigned to the current staff member that are expected today, with a
 * due / done / overdue status computed in the configured timezone.
 */
export async function getMyRooms(
  ctx: BackendContext,
  userId: string,
  now: Date = new Date(),
): Promise<MyRoomsResult> {
  const timezone = ctx.config.APP_TIMEZONE;
  const today = zonedDateString(now, timezone);
  const weekday = weekdayOfDate(today);
  const minutesNow = zonedMinutesOfDay(now, timezone);

  const { data: scheduleData, error: scheduleError } = await ctx.db
    .from('cleaning_schedules')
    .select('*, rooms!inner(id, name, floor, is_active)')
    .eq('assigned_to', userId)
    .eq('is_active', true)
    .eq('rooms.is_active', true);

  if (scheduleError) {
    throw AppError.internal('Could not load your rooms.');
  }

  const rows = (scheduleData ?? []) as unknown as ScheduleWithRoomRow[];
  const expectedToday = rows.filter((row) => (row.days_of_week ?? []).map(Number).includes(weekday));

  let scanBySchedule = new Map<string, { id: string; scanned_at: string; synced_at: string }>();
  if (expectedToday.length > 0) {
    const { data: scanData, error: scanError } = await ctx.db
      .from('scans')
      .select('id, schedule_id, scanned_at, synced_at')
      .eq('service_date', today)
      .in(
        'schedule_id',
        expectedToday.map((row) => row.id),
      );

    if (scanError) {
      throw AppError.internal('Could not load today’s cleanings.');
    }
    scanBySchedule = new Map(
      ((scanData ?? []) as { id: string; schedule_id: string; scanned_at: string; synced_at: string }[]).map((scan) => [
        scan.schedule_id,
        { id: scan.id, scanned_at: scan.scanned_at, synced_at: scan.synced_at },
      ]),
    );
  }

  const rooms: TodayRoomDTO[] = expectedToday
    .map((row) => {
      const scan = scanBySchedule.get(row.id) ?? null;
      let status: TodayStatus;
      if (scan) {
        status = 'done';
      } else if (minutesNow > timeToMinutes(row.window_end)) {
        status = 'overdue';
      } else {
        status = 'due';
      }
      return {
        room: { id: row.rooms.id, name: row.rooms.name, floor: row.rooms.floor },
        schedule: {
          id: row.id,
          frequency: row.frequency,
          window_start: normalizeTime(row.window_start),
          window_end: normalizeTime(row.window_end),
        },
        status,
        scan,
      } satisfies TodayRoomDTO;
    })
    .sort(
      (a, b) =>
        timeToMinutes(a.schedule.window_start) - timeToMinutes(b.schedule.window_start) ||
        a.room.name.localeCompare(b.room.name),
    );

  return { date: today, timezone, generated_at: now.toISOString(), rooms };
}

async function loadActiveSchedules(ctx: BackendContext): Promise<Map<string, ScheduleDTO>> {
  const { data, error } = await ctx.db
    .from('cleaning_schedules')
    .select('*, profiles!cleaning_schedules_assigned_to_fkey(id, name, email)')
    .eq('is_active', true);
  if (error) {
    throw AppError.internal('Could not load schedules.');
  }
  const map = new Map<string, ScheduleDTO>();
  for (const row of (data ?? []) as unknown as ActiveScheduleWithAssigneeRow[]) {
    map.set(row.room_id, toScheduleDTO(row, row.profiles ?? undefined));
  }
  return map;
}

/** Admin listing: every room (active and inactive) with its QR token and active schedule. */
export async function listRooms(ctx: BackendContext): Promise<RoomDTO[]> {
  const [{ data, error }, schedules] = await Promise.all([
    ctx.db.from('rooms').select('*').order('is_active', { ascending: false }).order('floor', { ascending: true }).order('name', { ascending: true }),
    loadActiveSchedules(ctx),
  ]);
  if (error) {
    throw AppError.internal('Could not load rooms.');
  }
  return ((data ?? []) as RoomRow[]).map((room) => toRoomDTO(room, schedules.get(room.id) ?? null));
}

export async function createRoom(ctx: BackendContext, input: { name: string; floor: number }): Promise<RoomDTO> {
  const qrToken = randomBytes(16).toString('hex');
  const { data, error } = await ctx.db
    .from('rooms')
    .insert({ name: input.name, floor: input.floor, qr_token: qrToken })
    .select('*')
    .single();
  if (error || !data) {
    throw AppError.internal('Could not create the room.');
  }
  return toRoomDTO(data as RoomRow, null);
}

export async function updateRoom(
  ctx: BackendContext,
  roomId: string,
  input: { name?: string; floor?: number; is_active?: boolean; regenerate_qr?: boolean },
): Promise<RoomDTO> {
  const { data: existing, error: existingError } = await ctx.db.from('rooms').select('*').eq('id', roomId).maybeSingle();
  if (existingError) {
    throw AppError.internal('Could not load the room.');
  }
  if (!existing) {
    throw AppError.notFound('Room not found.');
  }

  const updates: Partial<RoomRow> = {};
  if (input.name !== undefined) updates.name = input.name;
  if (input.floor !== undefined) updates.floor = input.floor;
  if (input.is_active !== undefined) updates.is_active = input.is_active;
  if (input.regenerate_qr === true) updates.qr_token = randomBytes(16).toString('hex');

  const { data, error } = await ctx.db.from('rooms').update(updates).eq('id', roomId).select('*').single();
  if (error || !data) {
    throw AppError.internal('Could not update the room.');
  }

  const { data: schedule } = await ctx.db
    .from('cleaning_schedules')
    .select('*, profiles!cleaning_schedules_assigned_to_fkey(id, name, email)')
    .eq('room_id', roomId)
    .eq('is_active', true)
    .maybeSingle();
  const scheduleRow = schedule as unknown as ActiveScheduleWithAssigneeRow | null;

  return toRoomDTO(data as RoomRow, scheduleRow ? toScheduleDTO(scheduleRow, scheduleRow.profiles ?? undefined) : null);
}
