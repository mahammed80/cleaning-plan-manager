export type AppRole = 'staff' | 'admin';
export type ScheduleFrequency = 'daily' | 'weekly';
export type TodayStatus = 'due' | 'done' | 'overdue';

export interface ChecklistItem {
  item: string;
  done: boolean;
}

// ---------------------------------------------------------------------------
// Database rows (snake_case mirrors the Postgres schema)
// ---------------------------------------------------------------------------

export interface ProfileRow {
  id: string;
  name: string;
  email: string | null;
  role: AppRole;
  created_at: string;
  updated_at: string;
}

export interface RoomRow {
  id: string;
  name: string;
  floor: number;
  qr_token: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ScheduleRow {
  id: string;
  room_id: string;
  assigned_to: string;
  frequency: ScheduleFrequency;
  days_of_week: number[];
  window_start: string;
  window_end: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ScanRow {
  id: string;
  room_id: string;
  schedule_id: string;
  user_id: string;
  scanned_at: string;
  service_date: string;
  synced_at: string;
  checklist: ChecklistItem[];
  photo_url: string | null;
  created_at: string;
}

export interface AuditLogRow {
  id: number;
  scan_id: string;
  actor_id: string;
  action: string;
  created_at: string;
  prev_hash: string;
  hash: string;
}

export interface AuditHeadRow {
  id: number;
  last_audit_id: number;
  last_hash: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// API DTOs (camelCase where it reads better for clients, snake_case for filters)
// ---------------------------------------------------------------------------

export interface UserDTO {
  id: string;
  name: string;
  email: string;
  role: AppRole;
}

export interface SessionDTO {
  access_token: string;
  refresh_token: string;
  /** Unix epoch seconds at which the access token expires. */
  expires_at: number;
  expires_in: number;
  token_type: 'bearer';
}

export interface AuthResultDTO {
  user: UserDTO;
  session: SessionDTO;
}

export interface ScheduleDTO {
  id: string;
  room_id: string;
  assigned_to: string;
  frequency: ScheduleFrequency;
  days_of_week: number[];
  window_start: string;
  window_end: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  assignee?: { id: string; name: string; email: string | null };
}

export interface RoomDTO {
  id: string;
  name: string;
  floor: number;
  qr_token: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  active_schedule: ScheduleDTO | null;
}

export interface ScanRoomInfo {
  id: string;
  name: string;
  floor: number;
}

export interface ScanStaffInfo {
  id: string;
  name: string;
  email: string | null;
}

export interface ScanDTO {
  id: string;
  room_id: string;
  room: ScanRoomInfo;
  schedule_id: string;
  user_id: string;
  staff?: ScanStaffInfo;
  scanned_at: string;
  service_date: string;
  synced_at: string;
  checklist: ChecklistItem[];
  photo_url: string | null;
  photo_signed_url: string | null;
  created_at: string;
  audit_hash?: string | null;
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

export interface PaginationDTO {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
  has_more: boolean;
}

export interface OverdueItemDTO {
  schedule_id: string;
  room: { id: string; name: string; floor: number };
  staff: { id: string; name: string; email: string | null };
  service_date: string;
  window_start: string;
  window_end: string;
  status: 'done' | 'overdue' | 'pending';
  scan: { id: string; scanned_at: string; staff: { id: string; name: string } | null } | null;
  minutes_overdue: number | null;
}

export interface OverdueReportDTO {
  range: { from: string; to: string; timezone: string };
  generated_at: string;
  summary: { expected: number; done: number; overdue: number; pending: number };
  items: OverdueItemDTO[];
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

export interface AuditVerifyDTO {
  valid: boolean;
  entries_checked: number;
  head: { last_audit_id: number; last_hash: string; updated_at: string } | null;
  broken_at_id: number | null;
  reason: string | null;
  verified_at: string;
}
