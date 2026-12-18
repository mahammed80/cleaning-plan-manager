import { AppError } from '../lib/errors.js';
import type { BackendContext } from '../lib/context.js';
import {
  addDays,
  compareDateStrings,
  daysBetween,
  eachDate,
  normalizeTime,
  weekdayOfDate,
  zonedDateTimeToUtc,
  zonedDateString,
  zonedTimeString,
} from '../lib/time.js';
import type {
  OverdueItemDTO,
  OverdueReportDTO,
  ScanRow,
  ScheduleFrequency,
  ScheduleRow,
} from '../types.js';
import { signPhotoPaths } from './scans.service.js';

const MAX_REPORT_DAYS = 62;
const MAX_PROOF_DAYS = 366;

interface ReportScheduleRow extends ScheduleRow {
  rooms: { id: string; name: string; floor: number; is_active: boolean };
  profiles: { id: string; name: string; email: string | null } | null;
}

interface ReportScanRow {
  id: string;
  schedule_id: string;
  service_date: string;
  scanned_at: string;
  user_id: string;
  profiles: { id: string; name: string } | null;
}

export interface OverdueQuery {
  from?: string;
  to?: string;
  room_id?: string;
  staff_id?: string;
  only_overdue?: boolean;
}

export function resolveReportRange(
  tz: string,
  now: Date,
  fromInput?: string,
  toInput?: string,
  maxDays = MAX_REPORT_DAYS,
): { from: string; to: string } {
  const today = zonedDateString(now, tz);
  const from = fromInput ?? today;
  const to = toInput ?? today;
  if (from > to) {
    throw AppError.badRequest('`from` must be on or before `to`.');
  }
  if (daysBetween(from, to) > maxDays) {
    throw AppError.badRequest(`Date range cannot exceed ${maxDays} days.`);
  }
  return { from, to };
}

/**
 * Overdue / missed cleanings per active schedule for a date range.
 * An occurrence is expected on every date the schedule runs; it is overdue when
 * no scan exists for that occurrence after its window end has passed.
 */
export async function getOverdueReport(
  ctx: BackendContext,
  query: OverdueQuery,
  now: Date = new Date(),
): Promise<OverdueReportDTO> {
  const timezone = ctx.config.APP_TIMEZONE;
  const { from, to } = resolveReportRange(timezone, now, query.from, query.to);

  let scheduleRequest = ctx.db
    .from('cleaning_schedules')
    .select('*, rooms!inner(id, name, floor, is_active), profiles!cleaning_schedules_assigned_to_fkey(id, name, email)')
    .eq('is_active', true)
    .eq('rooms.is_active', true);
  if (query.room_id) scheduleRequest = scheduleRequest.eq('room_id', query.room_id);
  if (query.staff_id) scheduleRequest = scheduleRequest.eq('assigned_to', query.staff_id);

  const { data: scheduleData, error: scheduleError } = await scheduleRequest;
  if (scheduleError) {
    throw AppError.internal('Could not load schedules for the report.');
  }
  const schedules = (scheduleData ?? []) as unknown as ReportScheduleRow[];

  let scans: ReportScanRow[] = [];
  if (schedules.length > 0) {
    const { data: scanData, error: scanError } = await ctx.db
      .from('scans')
      .select('id, schedule_id, service_date, scanned_at, user_id, profiles!scans_user_id_fkey(id, name)')
      .in(
        'schedule_id',
        schedules.map((schedule) => schedule.id),
      )
      .gte('service_date', from)
      .lte('service_date', to);
    if (scanError) {
      throw AppError.internal('Could not load scans for the report.');
    }
    scans = (scanData ?? []) as unknown as ReportScanRow[];
  }

  const scanByOccurrence = new Map<string, ReportScanRow>();
  for (const scan of scans) {
    scanByOccurrence.set(`${scan.schedule_id}|${scan.service_date}`, scan);
  }

  const dates = eachDate(from, to);
  const allItems: OverdueItemDTO[] = [];

  for (const schedule of schedules) {
    const days = (schedule.days_of_week ?? []).map(Number);
    const createdDate = zonedDateString(new Date(schedule.created_at), timezone);
    const windowStart = normalizeTime(schedule.window_start);
    const windowEnd = normalizeTime(schedule.window_end);

    for (const date of dates) {
      if (compareDateStrings(date, createdDate) < 0) continue;
      if (!days.includes(weekdayOfDate(date))) continue;

      const windowEndUtc = zonedDateTimeToUtc(date, windowEnd, timezone);
      const scan = scanByOccurrence.get(`${schedule.id}|${date}`);

      let status: OverdueItemDTO['status'];
      let minutesOverdue: number | null = null;
      if (scan) {
        status = 'done';
      } else if (now.getTime() > windowEndUtc.getTime()) {
        status = 'overdue';
        minutesOverdue = Math.floor((now.getTime() - windowEndUtc.getTime()) / 60_000);
      } else {
        status = 'pending';
      }

      allItems.push({
        schedule_id: schedule.id,
        room: { id: schedule.rooms.id, name: schedule.rooms.name, floor: schedule.rooms.floor },
        staff: {
          id: schedule.profiles?.id ?? schedule.assigned_to,
          name: schedule.profiles?.name ?? 'Unknown',
          email: schedule.profiles?.email ?? null,
        },
        service_date: date,
        window_start: windowStart,
        window_end: windowEnd,
        status,
        scan: scan
          ? {
              id: scan.id,
              scanned_at: scan.scanned_at,
              staff: scan.profiles ? { id: scan.profiles.id, name: scan.profiles.name } : null,
            }
          : null,
        minutes_overdue: minutesOverdue,
      });
    }
  }

  const summary = {
    expected: allItems.length,
    done: allItems.filter((item) => item.status === 'done').length,
    overdue: allItems.filter((item) => item.status === 'overdue').length,
    pending: allItems.filter((item) => item.status === 'pending').length,
  };

  const statusRank: Record<OverdueItemDTO['status'], number> = { overdue: 0, pending: 1, done: 2 };
  const items = (query.only_overdue ? allItems.filter((item) => item.status === 'overdue') : allItems).sort(
    (a, b) =>
      statusRank[a.status] - statusRank[b.status] ||
      compareDateStrings(b.service_date, a.service_date) ||
      a.window_start.localeCompare(b.window_start) ||
      a.room.name.localeCompare(b.room.name),
  );

  return {
    range: { from, to, timezone },
    generated_at: now.toISOString(),
    summary,
    items,
  };
}

// ---------------------------------------------------------------------------
// Proof export (PDF / CSV)
// ---------------------------------------------------------------------------

export interface ProofQuery {
  room_id?: string;
  staff_id?: string;
  from?: string;
  to?: string;
}

export interface ProofRow {
  status: 'completed' | 'missed';
  scan_id: string;
  service_date: string;
  scanned_at_local: string;
  scanned_at_utc: string;
  room_name: string;
  floor: number;
  staff_name: string;
  staff_email: string;
  window: string;
  checklist_summary: string;
  checklist_done: number;
  checklist_total: number;
  photo_signed_url: string;
  audit_hash: string;
}

export interface ProofReport {
  title: string;
  generated_at: string;
  timezone: string;
  range: { from: string; to: string };
  scope: string;
  summary: { expected: number; completed: number; missed: number; pending: number };
  rows: ProofRow[];
}

interface ProofScanRow extends ScanRow {
  rooms: { id: string; name: string; floor: number };
  profiles: { id: string; name: string; email: string | null } | null;
}

export async function buildProofReport(
  ctx: BackendContext,
  query: ProofQuery,
  now: Date = new Date(),
): Promise<ProofReport> {
  const timezone = ctx.config.APP_TIMEZONE;
  const today = zonedDateString(now, timezone);
  const from = query.from ?? addDays(today, -6);
  const to = query.to ?? today;
  if (from > to) {
    throw AppError.badRequest('`from` must be on or before `to`.');
  }
  if (daysBetween(from, to) > MAX_PROOF_DAYS) {
    throw AppError.badRequest(`Date range cannot exceed ${MAX_PROOF_DAYS} days.`);
  }

  // Scope labels
  let roomFilter: { id: string; name: string; floor: number } | null = null;
  if (query.room_id) {
    const { data: room } = await ctx.db.from('rooms').select('id, name, floor').eq('id', query.room_id).maybeSingle();
    if (!room) throw AppError.notFound('Room not found.');
    roomFilter = room as { id: string; name: string; floor: number };
  }
  let staffFilter: { id: string; name: string } | null = null;
  if (query.staff_id) {
    const { data: staff } = await ctx.db.from('profiles').select('id, name').eq('id', query.staff_id).maybeSingle();
    if (!staff) throw AppError.notFound('Staff member not found.');
    staffFilter = staff as { id: string; name: string };
  }

  const startIso = zonedDateTimeToUtc(from, '00:00:00', timezone).toISOString();
  const endIso = zonedDateTimeToUtc(addDays(to, 1), '00:00:00', timezone).toISOString();

  // Fetch all scans in range (paginated past PostgREST's 1000-row cap).
  const pageSize = 1000;
  const scans: ProofScanRow[] = [];
  for (let offset = 0; ; offset += pageSize) {
    let request = ctx.db
      .from('scans')
      .select('*, rooms!inner(id, name, floor), profiles!scans_user_id_fkey(id, name, email)')
      .gte('scanned_at', startIso)
      .lt('scanned_at', endIso);
    if (query.room_id) request = request.eq('room_id', query.room_id);
    if (query.staff_id) request = request.eq('user_id', query.staff_id);
    const { data, error } = await request
      .order('scanned_at', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) {
      throw AppError.internal('Could not load scans for the proof export.');
    }
    const batch = (data ?? []) as unknown as ProofScanRow[];
    scans.push(...batch);
    if (batch.length < pageSize) break;
  }

  // Audit hashes (chunked to keep request URLs short).
  const hashByScan = new Map<string, string>();
  for (let index = 0; index < scans.length; index += 150) {
    const chunk = scans.slice(index, index + 150).map((scan) => scan.id);
    const { data: auditRows, error: auditError } = await ctx.db
      .from('audit_log')
      .select('scan_id, hash')
      .in('scan_id', chunk);
    if (auditError) {
      throw AppError.internal('Could not load audit entries for the proof export.');
    }
    for (const row of (auditRows ?? []) as { scan_id: string; hash: string }[]) {
      hashByScan.set(row.scan_id, row.hash);
    }
  }

  const signed = await signPhotoPaths(
    ctx,
    scans.map((scan) => scan.photo_url).filter((path): path is string => Boolean(path)),
  );

  const completedRows: ProofRow[] = scans.map((scan) => {
    const scannedDate = new Date(scan.scanned_at);
    const items = Array.isArray(scan.checklist) ? scan.checklist : [];
    const done = items.filter((item) => item.done).length;
    return {
      status: 'completed',
      scan_id: scan.id,
      service_date: scan.service_date,
      scanned_at_local: `${zonedDateString(scannedDate, timezone)} ${zonedTimeString(scannedDate, timezone)}`,
      scanned_at_utc: scannedDate.toISOString(),
      room_name: scan.rooms.name,
      floor: scan.rooms.floor,
      staff_name: scan.profiles?.name ?? 'Unknown',
      staff_email: scan.profiles?.email ?? '',
      window: '',
      checklist_summary: items.map((entry) => `${entry.done ? '[x]' : '[ ]'} ${entry.item}`).join('; '),
      checklist_done: done,
      checklist_total: items.length,
      photo_signed_url: scan.photo_url ? (signed.get(scan.photo_url) ?? '') : '',
      audit_hash: hashByScan.get(scan.id) ?? '',
    };
  });

  const overdue = await getOverdueReport(
    ctx,
    { from, to, room_id: query.room_id, staff_id: query.staff_id },
    now,
  );

  const missedRows: ProofRow[] = overdue.items
    .filter((item) => item.status === 'overdue')
    .map((item) => ({
      status: 'missed',
      scan_id: '',
      service_date: item.service_date,
      scanned_at_local: '',
      scanned_at_utc: '',
      room_name: item.room.name,
      floor: item.room.floor,
      staff_name: item.staff.name,
      staff_email: item.staff.email ?? '',
      window: `${item.window_start}-${item.window_end}`,
      checklist_summary: '',
      checklist_done: 0,
      checklist_total: 0,
      photo_signed_url: '',
      audit_hash: '',
    }));

  const rows = [...completedRows, ...missedRows].sort(
    (a, b) =>
      compareDateStrings(a.service_date, b.service_date) ||
      (a.scanned_at_utc || `${a.service_date}T${a.window.slice(0, 5)}:00Z`).localeCompare(
        b.scanned_at_utc || `${b.service_date}T${b.window.slice(0, 5)}:00Z`,
      ) ||
      a.room_name.localeCompare(b.room_name),
  );

  const scopeParts: string[] = [];
  if (roomFilter) scopeParts.push(`${roomFilter.name} (Floor ${roomFilter.floor})`);
  if (staffFilter) scopeParts.push(`Staff: ${staffFilter.name}`);

  return {
    title: 'Cleaning Proof Report',
    generated_at: now.toISOString(),
    timezone,
    range: { from, to },
    scope: scopeParts.length > 0 ? scopeParts.join(' / ') : 'All rooms',
    summary: {
      expected: overdue.summary.expected,
      completed: completedRows.length,
      missed: missedRows.length,
      pending: overdue.summary.pending,
    },
    rows,
  };
}

// ---------------------------------------------------------------------------
// Export formatters
// ---------------------------------------------------------------------------

function csvEscape(value: string | number): string {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function renderProofCsv(report: ProofReport): string {
  const headers = [
    'status',
    'service_date',
    'scanned_at_local',
    'scanned_at_utc',
    'room',
    'floor',
    'staff_name',
    'staff_email',
    'window',
    'checklist_done',
    'checklist_total',
    'checklist',
    'photo_url',
    'audit_hash',
    'scan_id',
  ];
  const lines = [headers.join(',')];
  for (const row of report.rows) {
    lines.push(
      [
        row.status,
        row.service_date,
        row.scanned_at_local,
        row.scanned_at_utc,
        row.room_name,
        row.floor,
        row.staff_name,
        row.staff_email,
        row.window,
        row.checklist_total > 0 ? row.checklist_done : '',
        row.checklist_total > 0 ? row.checklist_total : '',
        row.checklist_summary,
        row.photo_signed_url,
        row.audit_hash,
        row.scan_id,
      ]
        .map(csvEscape)
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function proofFileName(report: ProofReport, extension: 'pdf' | 'csv'): string {
  const slug = (value: string): string =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'all-rooms';
  return `cleaning-proof-${slug(report.scope)}-${report.range.from}_${report.range.to}.${extension}`;
}
