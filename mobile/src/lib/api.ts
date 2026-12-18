import { API_URL, REQUEST_TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from './config';
import type {
  AuthResultDTO,
  ChecklistItem,
  ErrorEnvelope,
  MyRoomsResponseDTO,
  MyScansResponseDTO,
  SyncResponseDTO,
  SyncScanInput,
  UserDTO,
} from './types';

/** Error thrown for every failed API call. statusCode 0 means the server was unreachable. */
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
    return this.statusCode === 0 || this.statusCode >= 500;
  }
}

let unauthorizedHandler: (() => void) | null = null;

/** Registered once by the auth layer so any 401 signs the user out. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH';
  token?: string | null;
  body?: unknown;
  formData?: FormData;
  timeoutMs?: number;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', token, body, formData, timeoutMs = REQUEST_TIMEOUT_MS } = options;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: formData ?? (body !== undefined ? JSON.stringify(body) : undefined),
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timeout);
    if ((error as { name?: string }).name === 'AbortError') {
      throw new ApiError(0, 'Timeout', 'The server took too long to respond. Check your connection and try again.');
    }
    throw new ApiError(0, 'Network Error', 'Cannot reach the server. Check your connection and try again.');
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
    const envelope = (payload ?? {}) as Partial<ErrorEnvelope>;
    const statusCode = typeof envelope.statusCode === 'number' ? envelope.statusCode : response.status;
    const message = envelope.message ?? `Request failed with status ${response.status}.`;
    const errorName = envelope.error ?? 'Request Failed';
    if (response.status === 401 && token) {
      unauthorizedHandler?.();
    }
    throw new ApiError(statusCode, errorName, message);
  }

  return payload as T;
}

function photoMimeType(uri: string): { mime: string; extension: string } {
  const clean = uri.split('?')[0]?.toLowerCase() ?? '';
  if (clean.endsWith('.png')) return { mime: 'image/png', extension: 'png' };
  if (clean.endsWith('.webp')) return { mime: 'image/webp', extension: 'webp' };
  return { mime: 'image/jpeg', extension: 'jpg' };
}

export const api = {
  // ---- Auth ---------------------------------------------------------------
  login(email: string, password: string): Promise<AuthResultDTO> {
    return request<AuthResultDTO>('/auth/login', { method: 'POST', body: { email, password } });
  },

  register(name: string, email: string, password: string): Promise<AuthResultDTO> {
    return request<AuthResultDTO>('/auth/register', { method: 'POST', body: { name, email, password } });
  },

  forgotPassword(email: string): Promise<{ message: string }> {
    return request<{ message: string }>('/auth/forgot-password', { method: 'POST', body: { email } });
  },

  me(token: string): Promise<{ user: UserDTO }> {
    return request<{ user: UserDTO }>('/auth/me', { token });
  },

  // ---- Rooms --------------------------------------------------------------
  myRooms(token: string): Promise<MyRoomsResponseDTO> {
    return request<MyRoomsResponseDTO>('/rooms/my', { token });
  },

  // ---- Scans --------------------------------------------------------------
  myScans(token: string, page: number, limit: number): Promise<MyScansResponseDTO> {
    return request<MyScansResponseDTO>(`/scans/my?page=${page}&limit=${limit}`, { token });
  },

  syncScans(token: string, scans: SyncScanInput[]): Promise<SyncResponseDTO> {
    return request<SyncResponseDTO>('/scans/sync', { method: 'POST', token, body: { scans } });
  },

  /** Uploads a local proof photo. Kept for single uploads; sync uses uploadScanPhoto too. */
  uploadScanPhoto(token: string, scanId: string, photoUri: string): Promise<{ scan_id: string; photo_url: string; photo_signed_url: string | null }> {
    const { mime, extension } = photoMimeType(photoUri);
    const formData = new FormData();
    formData.append('photo', {
      uri: photoUri,
      name: `photo-${scanId}.${extension}`,
      type: mime,
    } as unknown as Blob);
    return request(`/scans/${scanId}/photo`, {
      method: 'POST',
      token,
      formData,
      timeoutMs: UPLOAD_TIMEOUT_MS,
    });
  },
};

export function buildScanPayload(input: {
  scanId: string;
  qrToken: string;
  scannedAt: string;
  checklist: ChecklistItem[];
}): SyncScanInput {
  return {
    scan_id: input.scanId,
    qr_token: input.qrToken,
    scanned_at: input.scannedAt,
    checklist: input.checklist,
  };
}
