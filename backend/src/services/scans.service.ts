import { AppError } from '../lib/errors.js';
import { SCAN_PHOTOS_BUCKET, type BackendContext } from '../lib/context.js';
import { scanInputSchema } from '../lib/schemas.js';
import { formatZodError, parseInput } from '../lib/validation.js';
import {
  addDays,
  daysBetween,
  weekdayOfDate,
  zonedDateTimeToUtc,
  zonedDateString,
  zonedTimeString,
} from '../lib/time.js';
import type {
  AppRole,
  ChecklistItem,
  PaginationDTO,
  RoomRow,
  ScanDTO,
  ScanRow,
  ScanRoomInfo,
  ScanStaffInfo,
  ScheduleRow,
  SyncResponseDTO,
  SyncResultItemDTO,
} from '../types.js';
import { normalizeChecklist, toScanDTO } from './mappers.js';

const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

export interface ScanActor {
  userId: string;
  role: AppRole | null;
}

export interface ScanInput {
  scan_id: string;
  qr_token: string;
  scanned_at: string;
  checklist: ChecklistItem[];
}

interface ConfirmScanRpcResult {
  status: 'created' | 'duplicate_id' | 'already_cleaned';
  scan: ScanRow;
  audit_id?: number;
  audit_hash?: string;
}

/** Creates short-lived signed URLs for private proof photos, keyed by object path. */
export async function signPhotoPaths(ctx: BackendContext, paths: string[]): Promise<Map<string, string>> {
  const uniquePaths = [...new Set(paths.filter(Boolean))];
  const signed = new Map<string, string>();
  if (uniquePaths.length === 0) return signed;

  const { data, error } = await ctx.db.storage
    .from(SCAN_PHOTOS_BUCKET)
    .createSignedUrls(uniquePaths, ctx.config.SIGNED_URL_TTL_SECONDS);
  if (error || !data) return signed;

  for (const item of data) {
    if (item.path && item.signedUrl) {
      signed.set(item.path, item.signedUrl);
    }
  }
  return signed;
}

/**
 * Confirms one cleaning from a QR token. Idempotent on scan_id:
 *  - created: new scan + audit entry
 *  - duplicate: the same scan_id was already stored for this user
 */
export async function confirmScan(
  ctx: BackendContext,
  actor: ScanActor,
  input: ScanInput,
  now: Date = new Date(),
): Promise<{ status: 'created' | 'duplicate'; scan: ScanDTO }> {
  const timezone = ctx.config.APP_TIMEZONE;
  const scannedAt = new Date(input.scanned_at);
  if (Number.isNaN(scannedAt.getTime())) {
    throw AppError.badRequest('scanned_at must be a valid timestamp.');
  }
  if (scannedAt.getTime() - now.getTime() > MAX_FUTURE_SKEW_MS) {
    throw AppError.badRequest('The scan time is in the future. Check your device clock.');
  }
  const maxAgeMs = ctx.config.MAX_OFFLINE_SCAN_AGE_DAYS * 86_400_000;
  if (now.getTime() - scannedAt.getTime() > maxAgeMs) {
    throw AppError.badRequest(
      `This scan is older than ${ctx.config.MAX_OFFLINE_SCAN_AGE_DAYS} days and can no longer be synced.`,
    );
  }

  const serviceDate = zonedDateString(scannedAt, timezone);
  const weekday = weekdayOfDate(serviceDate);
  const today = zonedDateString(now, timezone);

  const { data: roomData, error: roomError } = await ctx.db
    .from('rooms')
    .select('*')
    .eq('qr_token', input.qr_token)
    .maybeSingle();
  if (roomError) {
    throw AppError.internal('Could not verify the QR code.');
  }
  if (!roomData) {
    throw AppError.notFound('This QR code does not match any room.');
  }
  const room = roomData as RoomRow;
  if (!room.is_active) {
    throw AppError.conflict('This room is no longer active.');
  }

  const { data: scheduleData, error: scheduleError } = await ctx.db
    .from('cleaning_schedules')
    .select('*')
    .eq('room_id', room.id)
    .eq('is_active', true)
    .maybeSingle();
  if (scheduleError) {
    throw AppError.internal('Could not verify the room schedule.');
  }
  const schedule = scheduleData as ScheduleRow | null;
  if (!schedule) {
    throw AppError.forbidden('This room has no active cleaning schedule.');
  }
  if (schedule.assigned_to !== actor.userId) {
    throw AppError.forbidden('This room is assigned to another team member.');
  }
  if (!(schedule.days_of_week ?? []).map(Number).includes(weekday)) {
    throw AppError.forbidden('This room is not scheduled for cleaning on that day.');
  }

  const { data, error } = await ctx.db.rpc('confirm_scan', {
    p_scan_id: input.scan_id,
    p_room_id: room.id,
    p_schedule_id: schedule.id,
    p_user_id: actor.userId,
    p_scanned_at: scannedAt.toISOString(),
    p_service_date: serviceDate,
    p_checklist: normalizeChecklist(input.checklist),
  });
  if (error) {
    if (error.code === '23505') {
      throw AppError.conflict('This cleaning was already recorded.');
    }
    if (error.code === '23503') {
      throw AppError.badRequest('The room or schedule is no longer valid.');
    }
    throw AppError.internal('Could not record the cleaning.');
  }

  const result = data as ConfirmScanRpcResult;

  if (result.status === 'created') {
    return { status: 'created', scan: toScanDTO(result.scan, room) };
  }

  if (result.status === 'duplicate_id') {
    if (result.scan.user_id !== actor.userId) {
      throw AppError.conflict('This scan_id has already been used.');
    }
    if (result.scan.room_id !== room.id) {
      throw AppError.conflict('This scan_id was already used for a different room.');
    }
    return { status: 'duplicate', scan: toScanDTO(result.scan, room) };
  }

  // already_cleaned: another scan already covers this room + schedule + day.
  if (result.scan.id === input.scan_id && result.scan.user_id === actor.userId) {
    // Concurrent retry of the very same scan_id.
    return { status: 'duplicate', scan: toScanDTO(result.scan, room) };
  }
  const cleanedTime = zonedTimeString(new Date(result.scan.scanned_at), timezone);
  const when = result.scan.service_date === today ? 'today' : `on ${result.scan.service_date}`;
  throw AppError.conflict(`This room was already cleaned ${when} at ${cleanedTime}.`);
}

export async function confirmScanFromBody(
  ctx: BackendContext,
  actor: ScanActor,
  body: unknown,
  now: Date = new Date(),
): Promise<{ status: 'created' | 'duplicate'; scan: ScanDTO }> {
  const input = parseInput(scanInputSchema, body, 'body');
  return confirmScan(ctx, actor, input, now);
}

/** Batch-syncs an offline queue. Every item gets its own result; one bad item never fails the batch. */
export async function syncScans(
  ctx: BackendContext,
  actor: ScanActor,
  rawScans: unknown[],
  now: Date = new Date(),
): Promise<SyncResponseDTO> {
  const results: SyncResultItemDTO[] = [];

  for (const raw of rawScans) {
    const parsed = scanInputSchema.safeParse(raw);
    if (!parsed.success) {
      const rawId =
        raw && typeof raw === 'object' && typeof (raw as { scan_id?: unknown }).scan_id === 'string'
          ? (raw as { scan_id: string }).scan_id
          : null;
      results.push({
        scan_id: rawId,
        status: 'failed',
        error: { statusCode: 400, error: 'Bad Request', message: formatZodError(parsed.error) },
      });
      continue;
    }

    try {
      const outcome = await confirmScan(ctx, actor, parsed.data, now);
      results.push({
        scan_id: parsed.data.scan_id,
        status: outcome.status === 'created' ? 'synced' : 'duplicate',
        scan: outcome.scan,
      });
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      results.push({
        scan_id: parsed.data.scan_id,
        status: 'failed',
        error: { statusCode: error.statusCode, error: error.error, message: error.message },
      });
    }
  }

  return {
    results,
    summary: {
      synced: results.filter((item) => item.status === 'synced').length,
      duplicates: results.filter((item) => item.status === 'duplicate').length,
      failed: results.filter((item) => item.status === 'failed').length,
    },
  };
}

function buildPagination(page: number, limit: number, total: number): PaginationDTO {
  const totalPages = Math.ceil(total / limit);
  return { page, limit, total, total_pages: totalPages, has_more: page < totalPages };
}

/** Paginated scan history of the signed-in staff member. */
export async function getMyScans(
  ctx: BackendContext,
  userId: string,
  query: { page: number; limit: number },
): Promise<{ data: ScanDTO[]; pagination: PaginationDTO }> {
  const from = (query.page - 1) * query.limit;
  const to = from + query.limit - 1;

  const { data, error, count } = await ctx.db
    .from('scans')
    .select('*, rooms!inner(id, name, floor)', { count: 'exact' })
    .eq('user_id', userId)
    .order('scanned_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, to);

  if (error) {
    throw AppError.internal('Could not load your scan history.');
  }

  const rows = (data ?? []) as unknown as (ScanRow & { rooms: ScanRoomInfo })[];
  const signed = await signPhotoPaths(
    ctx,
    rows.map((row) => row.photo_url).filter((path): path is string => Boolean(path)),
  );

  return {
    data: rows.map((row) =>
      toScanDTO(row, row.rooms, { photoSignedUrl: row.photo_url ? (signed.get(row.photo_url) ?? null) : null }),
    ),
    pagination: buildPagination(query.page, query.limit, count ?? 0),
  };
}

export interface AdminScansQuery {
  room_id?: string;
  staff_id?: string;
  from?: string;
  to?: string;
  page: number;
  limit: number;
}

/** Admin proof trail: every scan with room, staff, photo link and audit hash. */
export async function getAdminScans(
  ctx: BackendContext,
  query: AdminScansQuery,
): Promise<{ data: ScanDTO[]; pagination: PaginationDTO }> {
  if (query.from && query.to) {
    if (query.from > query.to) {
      throw AppError.badRequest('`from` must be on or before `to`.');
    }
    if (daysBetween(query.from, query.to) > 366) {
      throw AppError.badRequest('Date range cannot exceed 366 days.');
    }
  }

  let request = ctx.db
    .from('scans')
    .select('*, rooms!inner(id, name, floor), profiles!scans_user_id_fkey(id, name, email)', { count: 'exact' });

  if (query.room_id) request = request.eq('room_id', query.room_id);
  if (query.staff_id) request = request.eq('user_id', query.staff_id);
  if (query.from) {
    const fromIso = zonedDateTimeToUtc(query.from, '00:00:00', ctx.config.APP_TIMEZONE).toISOString();
    request = request.gte('scanned_at', fromIso);
  }
  if (query.to) {
    const toIso = zonedDateTimeToUtc(addDays(query.to, 1), '00:00:00', ctx.config.APP_TIMEZONE).toISOString();
    request = request.lt('scanned_at', toIso);
  }

  const fromIndex = (query.page - 1) * query.limit;
  const { data, error, count } = await request
    .order('scanned_at', { ascending: false })
    .order('id', { ascending: false })
    .range(fromIndex, fromIndex + query.limit - 1);

  if (error) {
    throw AppError.internal('Could not load scans.');
  }

  const rows = (data ?? []) as unknown as (ScanRow & {
    rooms: ScanRoomInfo;
    profiles: ScanStaffInfo | null;
  })[];

  const signed = await signPhotoPaths(
    ctx,
    rows.map((row) => row.photo_url).filter((path): path is string => Boolean(path)),
  );

  const hashes = new Map<string, string>();
  if (rows.length > 0) {
    const { data: auditRows } = await ctx.db
      .from('audit_log')
      .select('scan_id, hash')
      .in(
        'scan_id',
        rows.map((row) => row.id),
      );
    for (const entry of (auditRows ?? []) as { scan_id: string; hash: string }[]) {
      hashes.set(entry.scan_id, entry.hash);
    }
  }

  return {
    data: rows.map((row) =>
      toScanDTO(row, row.rooms, {
        staff: row.profiles ?? undefined,
        photoSignedUrl: row.photo_url ? (signed.get(row.photo_url) ?? null) : null,
        auditHash: hashes.get(row.id) ?? null,
      }),
    ),
    pagination: buildPagination(query.page, query.limit, count ?? 0),
  };
}

const ALLOWED_PHOTO_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export interface UploadedPhoto {
  buffer: Buffer;
  mimetype: string;
}

export interface ScanPhotoDTO {
  scan_id: string;
  photo_url: string;
  photo_signed_url: string | null;
  expires_in: number;
}

/** Uploads a proof photo for one of the caller's scans into the private bucket. */
export async function uploadScanPhoto(
  ctx: BackendContext,
  actor: ScanActor,
  scanId: string,
  file: UploadedPhoto,
): Promise<ScanPhotoDTO> {
  const extension = ALLOWED_PHOTO_TYPES[file.mimetype];
  if (!extension) {
    throw AppError.badRequest('Photo must be a JPEG, PNG or WebP image.');
  }
  if (file.buffer.length === 0) {
    throw AppError.badRequest('The photo file is empty.');
  }
  if (file.buffer.length > ctx.config.MAX_PHOTO_BYTES) {
    const limitMb = Math.round(ctx.config.MAX_PHOTO_BYTES / (1024 * 1024));
    throw AppError.payloadTooLarge(`Photo must be ${limitMb} MB or smaller.`);
  }

  const { data: scanData, error: scanError } = await ctx.db.from('scans').select('*').eq('id', scanId).maybeSingle();
  if (scanError) {
    throw AppError.internal('Could not load the scan.');
  }
  if (!scanData) {
    throw AppError.notFound('Scan not found.');
  }
  const scan = scanData as ScanRow;
  if (scan.user_id !== actor.userId && actor.role !== 'admin') {
    throw AppError.forbidden('You can only attach a photo to your own scans.');
  }

  const objectPath = `scans/${scan.user_id}/${scan.id}.${extension}`;
  const { error: uploadError } = await ctx.db.storage
    .from(SCAN_PHOTOS_BUCKET)
    .upload(objectPath, file.buffer, { contentType: file.mimetype, upsert: true });
  if (uploadError) {
    throw AppError.internal('Could not store the photo.');
  }

  const { data: updated, error: updateError } = await ctx.db
    .from('scans')
    .update({ photo_url: objectPath })
    .eq('id', scanId)
    .select('*')
    .single();
  if (updateError || !updated) {
    throw AppError.internal('Could not attach the photo to the scan.');
  }

  // Best effort: remove a previous photo that had a different extension.
  if (scan.photo_url && scan.photo_url !== objectPath) {
    await ctx.db.storage.from(SCAN_PHOTOS_BUCKET).remove([scan.photo_url]);
  }

  const { data: signedData } = await ctx.db.storage
    .from(SCAN_PHOTOS_BUCKET)
    .createSignedUrl(objectPath, ctx.config.SIGNED_URL_TTL_SECONDS);

  return {
    scan_id: scanId,
    photo_url: objectPath,
    photo_signed_url: signedData?.signedUrl ?? null,
    expires_in: ctx.config.SIGNED_URL_TTL_SECONDS,
  };
}
