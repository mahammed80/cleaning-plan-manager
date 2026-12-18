// API DTOs mirroring backend/src/types.ts (the dashboard only consumes the REST API).

export type AppRole = 'staff' | 'admin';
export type ScheduleFrequency = 'daily' | 'weekly';
export type OccurrenceStatus = 'done' | 'overdue' | 'pending';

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

export interface AssigneeDTO {
  id: string;
  name: string;
  email: string | null;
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
  assignee?: AssigneeDTO;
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

export interface ChecklistItem {
  item: string;
  done: boolean;
}

export interface ScanDTO {
  id: string;
  room_id: string;
  room: { id: string; name: string; floor: number };
  schedule_id: string;
  user_id: string;
  staff?: { id: string; name: string; email: string | null };
  scanned_at: string;
  service_date: string;
  synced_at: string;
  checklist: ChecklistItem[];
  photo_url: string | null;
  photo_signed_url: string | null;
  created_at: string;
  audit_hash?: string | null;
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
  status: OccurrenceStatus;
  scan: { id: string; scanned_at: string; staff: { id: string; name: string } | null } | null;
  minutes_overdue: number | null;
}

export interface OverdueReportDTO {
  range: { from: string; to: string; timezone: string };
  generated_at: string;
  summary: { expected: number; done: number; overdue: number; pending: number };
  items: OverdueItemDTO[];
}

export interface AuditVerifyDTO {
  valid: boolean;
  entries_checked: number;
  head: { last_audit_id: number; last_hash: string; updated_at: string } | null;
  broken_at_id: number | null;
  reason: string | null;
  verified_at: string;
}

export interface ErrorEnvelope {
  statusCode: number;
  error: string;
  message: string;
}
