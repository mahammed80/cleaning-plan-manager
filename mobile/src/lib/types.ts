export type AppRole = 'staff' | 'admin';
export type ScheduleFrequency = 'daily' | 'weekly';
export type TodayStatus = 'due' | 'done' | 'overdue';

export interface ChecklistItem {
  item: string;
  done: boolean;
}

export interface UserDTO {
  id: string;
  name: string;
  email: string;
  role: AppRole;
}

export interface SessionDTO {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  expires_in: number;
  token_type: 'bearer';
}

export interface AuthResultDTO {
  user: UserDTO;
  session: SessionDTO;
}

export interface TodayRoomDTO {
  room: { id: string; name: string; floor: number };
  schedule: {
    id: string;
    frequency: ScheduleFrequency;
    window_start: string;
    window_end: string;
  };
  status: TodayStatus;
  scan: { id: string; scanned_at: string; synced_at: string } | null;
}

export interface MyRoomsResponseDTO {
  date: string;
  timezone: string;
  generated_at: string;
  rooms: TodayRoomDTO[];
}

export interface ScanDTO {
  id: string;
  room_id: string;
  room: { id: string; name: string; floor: number };
  schedule_id: string;
  user_id: string;
  scanned_at: string;
  service_date: string;
  synced_at: string;
  checklist: ChecklistItem[];
  photo_url: string | null;
  photo_signed_url: string | null;
  created_at: string;
}

export interface PaginationDTO {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
  has_more: boolean;
}

export interface MyScansResponseDTO {
  data: ScanDTO[];
  pagination: PaginationDTO;
}

export interface SyncScanInput {
  scan_id: string;
  qr_token: string;
  scanned_at: string;
  checklist: ChecklistItem[];
}

export interface SyncResultItemDTO {
  scan_id: string | null;
  status: 'synced' | 'duplicate' | 'failed';
  scan?: ScanDTO;
  error?: { statusCode: number; error: string; message: string };
}

export interface SyncResponseDTO {
  results: SyncResultItemDTO[];
  summary: { synced: number; duplicates: number; failed: number };
}

export interface ErrorEnvelope {
  statusCode: number;
  error: string;
  message: string;
}
