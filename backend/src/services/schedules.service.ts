import { AppError } from '../lib/errors.js';
import type { BackendContext } from '../lib/context.js';
import { normalizeTime, timeToMinutes, toPgTime } from '../lib/time.js';
import type { ScheduleDTO, ScheduleFrequency, ScheduleRow } from '../types.js';
import { toScheduleDTO } from './mappers.js';

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

async function assertAssigneeExists(
  ctx: BackendContext,
  profileId: string,
): Promise<{ id: string; name: string; email: string | null }> {
  const { data, error } = await ctx.db
    .from('profiles')
    .select('id, name, email')
    .eq('id', profileId)
    .maybeSingle();
  if (error) {
    throw AppError.internal('Could not verify the assigned staff member.');
  }
  if (!data) {
    throw AppError.badRequest('Assigned staff member does not exist.');
  }
  return data as { id: string; name: string; email: string | null };
}

function mapRpcError(error: { code?: string; message?: string }, fallback: string): AppError {
  if (error.message?.includes('schedule_not_found')) {
    return AppError.notFound('Schedule not found.');
  }
  if (error.code === '23514' || error.code === '22P02' || error.code === '22007') {
    return AppError.badRequest('The schedule values are invalid. Check the days and time window.');
  }
  if (error.code === '23503') {
    return AppError.badRequest('The room or staff member does not exist.');
  }
  return AppError.internal(fallback);
}

export interface CreateScheduleInput {
  assigned_to: string;
  frequency: ScheduleFrequency;
  days_of_week?: number[];
  window_start: string;
  window_end: string;
}

export async function createSchedule(
  ctx: BackendContext,
  roomId: string,
  input: CreateScheduleInput,
): Promise<ScheduleDTO> {
  const { data: room, error: roomError } = await ctx.db
    .from('rooms')
    .select('id, is_active')
    .eq('id', roomId)
    .maybeSingle();
  if (roomError) {
    throw AppError.internal('Could not load the room.');
  }
  if (!room) {
    throw AppError.notFound('Room not found.');
  }
  if (!(room as { is_active: boolean }).is_active) {
    throw AppError.conflict('Reactivate the room before adding a schedule.');
  }

  const assignee = await assertAssigneeExists(ctx, input.assigned_to);
  const days = input.frequency === 'daily' ? ALL_DAYS : (input.days_of_week ?? []);

  const { data, error } = await ctx.db.rpc('set_room_schedule', {
    p_room_id: roomId,
    p_assigned_to: input.assigned_to,
    p_frequency: input.frequency,
    p_days_of_week: days,
    p_window_start: toPgTime(normalizeTime(input.window_start)),
    p_window_end: toPgTime(normalizeTime(input.window_end)),
  });

  if (error) {
    throw mapRpcError(error, 'Could not add the schedule.');
  }
  return toScheduleDTO(data as ScheduleRow, assignee);
}

export interface UpdateScheduleInput {
  assigned_to?: string;
  frequency?: ScheduleFrequency;
  days_of_week?: number[];
  window_start?: string;
  window_end?: string;
  is_active?: boolean;
}

export async function updateSchedule(
  ctx: BackendContext,
  scheduleId: string,
  input: UpdateScheduleInput,
): Promise<ScheduleDTO> {
  const { data: existingData, error: existingError } = await ctx.db
    .from('cleaning_schedules')
    .select('*')
    .eq('id', scheduleId)
    .maybeSingle();
  if (existingError) {
    throw AppError.internal('Could not load the schedule.');
  }
  if (!existingData) {
    throw AppError.notFound('Schedule not found.');
  }
  const existing = existingData as ScheduleRow;

  // Validate the merged result before calling the RPC.
  const start = normalizeTime(input.window_start ?? existing.window_start);
  const end = normalizeTime(input.window_end ?? existing.window_end);
  if (timeToMinutes(start) >= timeToMinutes(end)) {
    throw AppError.badRequest('Window end must be after window start.');
  }

  const frequency = input.frequency ?? existing.frequency;
  let days: number[] | null;
  if (frequency === 'daily') {
    days = ALL_DAYS;
  } else {
    // Weekly: keep the stored days when the PATCH does not send new ones
    // (e.g. deactivating); a daily schedule switching to weekly defaults to all days.
    days =
      input.days_of_week ??
      (existing.frequency === 'weekly' ? [...(existing.days_of_week ?? [])].map(Number) : ALL_DAYS);
  }
  if (frequency === 'weekly' && (!days || days.length === 0)) {
    throw AppError.badRequest('Weekly schedules need at least one day of the week.');
  }

  let assignee: { id: string; name: string; email: string | null } | null = null;
  const assigneeId = input.assigned_to ?? existing.assigned_to;
  if (input.assigned_to !== undefined) {
    assignee = await assertAssigneeExists(ctx, input.assigned_to);
  } else {
    const { data } = await ctx.db.from('profiles').select('id, name, email').eq('id', assigneeId).maybeSingle();
    assignee = (data as { id: string; name: string; email: string | null } | null) ?? null;
  }

  const { data, error } = await ctx.db.rpc('update_room_schedule', {
    p_schedule_id: scheduleId,
    p_assigned_to: input.assigned_to ?? null,
    p_frequency: input.frequency ?? null,
    p_days_of_week: days,
    p_window_start: input.window_start ? toPgTime(normalizeTime(input.window_start)) : null,
    p_window_end: input.window_end ? toPgTime(normalizeTime(input.window_end)) : null,
    p_is_active: input.is_active ?? null,
  });

  if (error) {
    throw mapRpcError(error, 'Could not update the schedule.');
  }
  return toScheduleDTO(data as ScheduleRow, assignee ?? undefined);
}
