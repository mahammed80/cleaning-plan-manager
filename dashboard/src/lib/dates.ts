/**
 * Date helpers. The backend evaluates "today", windows and overdue math in its
 * own APP_TIMEZONE (returned on every report as `range.timezone`); the dashboard
 * formats with that same zone instead of the browser's local one.
 */

export const DEFAULT_TIMEZONE = 'Africa/Cairo';

export function todayInTimezone(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Shifts a YYYY-MM-DD service date by whole days using UTC calendar math. */
export function shiftDate(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const utc = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1);
  return new Date(utc + days * 86_400_000).toISOString().slice(0, 10);
}

/** Service dates are calendar dates (not instants); format them at UTC noon so they never shift a day. */
function atNoonUtc(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}

const serviceDateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const shortDateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
});

const weekdayFormatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short' });

/** "Fri, 18 Dec 2026" */
export function formatServiceDate(date: string): string {
  return serviceDateFormatter.format(atNoonUtc(date));
}

/** "18 Dec" */
export function formatShortDate(date: string): string {
  return shortDateFormatter.format(atNoonUtc(date));
}

/** 0 = Sunday … 6 = Saturday, matching the backend's `days_of_week`. */
export const WEEKDAYS: { value: number; label: string }[] = [
  { value: 0, label: 'Sun' },
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
];

export function weekdayShort(day: number): string {
  return WEEKDAYS.find((entry) => entry.value === day)?.label ?? weekdayFormatter.format(new Date(Date.UTC(2024, 0, 7 + day)));
}

export function formatTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

/** "18 Dec 2026, 09:20" */
export function formatDateTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

/** "08:00 – 10:00" from HH:MM or HH:MM:SS values. */
export function formatWindow(start: string, end: string): string {
  return `${start.slice(0, 5)} – ${end.slice(0, 5)}`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 1) return 'under a minute';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 24) return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return restHours === 0 ? `${days} d` : `${days} d ${restHours} h`;
}

export function formatFrequency(frequency: 'daily' | 'weekly', daysOfWeek: number[]): string {
  if (frequency === 'daily') return 'Daily';
  const days = [...daysOfWeek].sort((a, b) => a - b).map(weekdayShort);
  return days.length > 0 ? `Weekly on ${days.join(', ')}` : 'Weekly';
}
