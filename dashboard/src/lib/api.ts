import type {
  AuditVerifyDTO,
  AuthResultDTO,
  ErrorEnvelope,
  OverdueReportDTO,
  PaginationDTO,
  RoomDTO,
  ScheduleDTO,
  ScheduleFrequency,
  ScanDTO,
  UserDTO,
} from './types';

const rawUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';
export const API_URL = rawUrl.replace(/\/+$/, '');
const REQUEST_TIMEOUT_MS = 15_000;

/** Error thrown for every failed API call. statusCode 0 means the server was unreachable or timed out. */
export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly error: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get isNetworkError(): boolean {
    return this.statusCode === 0;
  }
}

let unauthorizedHandler: (() => void) | null = null;

/** Registered once by the auth layer so any 401 from a signed-in request signs the admin out. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH';
  token?: string | null;
  body?: unknown;
}

function envelopeError(payload: unknown, status: number): ApiError {
  const envelope = (payload ?? {}) as Partial<ErrorEnvelope>;
  return new ApiError(
    typeof envelope.statusCode === 'number' ? envelope.statusCode : status,
    envelope.error ?? 'Request Failed',
    envelope.message ?? `Request failed with status ${status}.`,
  );
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', token, body } = options;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timeout);
    if ((error as { name?: string }).name === 'AbortError') {
      throw new ApiError(0, 'Timeout', 'The server took too long to respond. Try again.');
    }
    throw new ApiError(0, 'Network Error', 'Cannot reach the server. Check that the backend is running and try again.');
  }
  clearTimeout(timeout);

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const error = envelopeError(payload, response.status);
    if (response.status === 401 && token) unauthorizedHandler?.();
    throw error;
  }

  return payload as T;
}

async function downloadFile(path: string, token: string, fallbackName: string): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timeout);
    if ((error as { name?: string }).name === 'AbortError') {
      throw new ApiError(0, 'Timeout', 'The export took too long. Try a smaller date range.');
    }
    throw new ApiError(0, 'Network Error', 'Cannot reach the server. Check that the backend is running and try again.');
  }
  clearTimeout(timeout);

  if (!response.ok) {
    const text = await response.text();
    let payload: unknown = null;
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
    const error = envelopeError(payload, response.status);
    if (response.status === 401) unauthorizedHandler?.();
    throw error;
  }

  const disposition = response.headers.get('Content-Disposition') ?? '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const filename = match?.[1] ?? fallbackName;
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

// ---------------------------------------------------------------------------
// Request payload types
// ---------------------------------------------------------------------------

export interface ScheduleInput {
  assigned_to: string;
  frequency: ScheduleFrequency;
  days_of_week?: number[];
  window_start: string;
  window_end: string;
}

export type SchedulePatch = Partial<ScheduleInput> & { is_active?: boolean };

export interface RoomPatch {
  name?: string;
  floor?: number;
  is_active?: boolean;
  regenerate_qr?: boolean;
}

export interface ScanListFilters {
  room_id?: string;
  staff_id?: string;
  from?: string;
  to?: string;
  page: number;
  limit: number;
}

export interface OverdueFilters {
  room_id?: string;
  staff_id?: string;
  from?: string;
  to?: string;
  only_overdue?: boolean;
}

export interface ProofFilters {
  room_id?: string;
  staff_id?: string;
  from?: string;
  to?: string;
}

export const api = {
  // ---- Auth ---------------------------------------------------------------
  login(email: string, password: string): Promise<AuthResultDTO> {
    return request<AuthResultDTO>('/auth/login', { method: 'POST', body: { email, password } });
  },

  me(token: string): Promise<{ user: UserDTO }> {
    return request<{ user: UserDTO }>('/auth/me', { token });
  },

  // ---- Staff --------------------------------------------------------------
  staff(token: string): Promise<{ data: UserDTO[] }> {
    return request<{ data: UserDTO[] }>('/staff', { token });
  },

  // ---- Rooms & schedules --------------------------------------------------
  rooms(token: string): Promise<{ data: RoomDTO[] }> {
    return request<{ data: RoomDTO[] }>('/rooms', { token });
  },

  createRoom(token: string, input: { name: string; floor: number }): Promise<{ room: RoomDTO }> {
    return request<{ room: RoomDTO }>('/rooms', { method: 'POST', token, body: input });
  },

  updateRoom(token: string, roomId: string, patch: RoomPatch): Promise<{ room: RoomDTO }> {
    return request<{ room: RoomDTO }>(`/rooms/${roomId}`, { method: 'PATCH', token, body: patch });
  },

  createSchedule(token: string, roomId: string, input: ScheduleInput): Promise<{ schedule: ScheduleDTO }> {
    return request<{ schedule: ScheduleDTO }>(`/rooms/${roomId}/schedules`, { method: 'POST', token, body: input });
  },

  updateSchedule(token: string, scheduleId: string, patch: SchedulePatch): Promise<{ schedule: ScheduleDTO }> {
    return request<{ schedule: ScheduleDTO }>(`/schedules/${scheduleId}`, { method: 'PATCH', token, body: patch });
  },

  // ---- Proof trail & reports ---------------------------------------------
  scans(token: string, filters: ScanListFilters): Promise<{ data: ScanDTO[]; pagination: PaginationDTO }> {
    const qs = buildQuery({
      room_id: filters.room_id,
      staff_id: filters.staff_id,
      from: filters.from,
      to: filters.to,
      page: filters.page,
      limit: filters.limit,
    });
    return request<{ data: ScanDTO[]; pagination: PaginationDTO }>(`/scans${qs}`, { token });
  },

  overdue(token: string, filters: OverdueFilters): Promise<OverdueReportDTO> {
    const qs = buildQuery({
      room_id: filters.room_id,
      staff_id: filters.staff_id,
      from: filters.from,
      to: filters.to,
      only_overdue: filters.only_overdue ? 'true' : undefined,
    });
    return request<OverdueReportDTO>(`/reports/overdue${qs}`, { token });
  },

  verifyAudit(token: string): Promise<AuditVerifyDTO> {
    return request<AuditVerifyDTO>('/audit/verify', { token });
  },

  downloadProof(token: string, filters: ProofFilters, format: 'pdf' | 'csv'): Promise<string> {
    const qs = buildQuery({
      room_id: filters.room_id,
      staff_id: filters.staff_id,
      from: filters.from,
      to: filters.to,
      format,
    });
    const fallbackName = `cleaning-proof-${filters.from ?? 'start'}_${filters.to ?? 'today'}.${format}`;
    return downloadFile(`/reports/proof${qs}`, token, fallbackName);
  },
};
