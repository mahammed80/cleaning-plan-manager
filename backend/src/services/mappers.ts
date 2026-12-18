import type {
  ChecklistItem,
  ProfileRow,
  RoomDTO,
  RoomRow,
  ScanDTO,
  ScanRow,
  ScanRoomInfo,
  ScanStaffInfo,
  ScheduleDTO,
  ScheduleRow,
  ScheduleFrequency,
  UserDTO,
} from '../types.js';
import { normalizeTime } from '../lib/time.js';

export function toUserDTO(profile: ProfileRow): UserDTO {
  return {
    id: profile.id,
    name: profile.name,
    email: profile.email ?? '',
    role: profile.role,
  };
}

export function toScheduleDTO(
  row: ScheduleRow,
  assignee?: { id: string; name: string; email: string | null } | null,
): ScheduleDTO {
  const dto: ScheduleDTO = {
    id: row.id,
    room_id: row.room_id,
    assigned_to: row.assigned_to,
    frequency: row.frequency,
    days_of_week: [...(row.days_of_week ?? [])].map(Number).sort((a, b) => a - b),
    window_start: normalizeTime(row.window_start),
    window_end: normalizeTime(row.window_end),
    is_active: row.is_active,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
  if (assignee) {
    dto.assignee = { id: assignee.id, name: assignee.name, email: assignee.email };
  }
  return dto;
}

export function toRoomDTO(row: RoomRow, activeSchedule: ScheduleDTO | null): RoomDTO {
  return {
    id: row.id,
    name: row.name,
    floor: row.floor,
    qr_token: row.qr_token,
    is_active: row.is_active,
    created_at: row.created_at,
    updated_at: row.updated_at,
    active_schedule: activeSchedule,
  };
}

export interface ScanDTOExtras {
  staff?: ScanStaffInfo;
  photoSignedUrl?: string | null;
  auditHash?: string | null;
}

export function toScanDTO(row: ScanRow, room: ScanRoomInfo, extras: ScanDTOExtras = {}): ScanDTO {
  const checklist: ChecklistItem[] = Array.isArray(row.checklist) ? row.checklist : [];
  const dto: ScanDTO = {
    id: row.id,
    room_id: row.room_id,
    room: { id: room.id, name: room.name, floor: room.floor },
    schedule_id: row.schedule_id,
    user_id: row.user_id,
    scanned_at: row.scanned_at,
    service_date: row.service_date,
    synced_at: row.synced_at,
    checklist,
    photo_url: row.photo_url ?? null,
    photo_signed_url: extras.photoSignedUrl ?? null,
    created_at: row.created_at,
  };
  if (extras.staff) dto.staff = extras.staff;
  if (extras.auditHash !== undefined) dto.audit_hash = extras.auditHash;
  return dto;
}

export function normalizeChecklist(items: ChecklistItem[]): ChecklistItem[] {
  return items.map((entry) => ({ item: entry.item.trim(), done: entry.done }));
}

export function isScheduleFrequency(value: string): value is ScheduleFrequency {
  return value === 'daily' || value === 'weekly';
}
