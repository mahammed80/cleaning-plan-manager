/**
 * Small timezone-aware helpers. Only Africa/Cairo (the backend's business
 * timezone) is needed on the device so that offline status calculations match
 * the server's "today".
 */

export const BUSINESS_TIMEZONE = 'Africa/Cairo';

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat('en-GB', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      });
    } catch {
      // Fall back to device time if the runtime lacks full ICU data.
      formatter = new Intl.DateTimeFormat('en-GB', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      });
    }
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function zonedParts(date: Date, timeZone: string = BUSINESS_TIMEZONE): ZonedParts {
  const parts = getFormatter(timeZone).formatToParts(date);
  const lookup = (type: Intl.DateTimeFormatPartTypes): number => {
    const part = parts.find((entry) => entry.type === type);
    return part ? Number(part.value) : 0;
  };
  return {
    year: lookup('year'),
    month: lookup('month'),
    day: lookup('day'),
    hour: lookup('hour'),
    minute: lookup('minute'),
  };
}

/** YYYY-MM-DD calendar date in the business timezone. */
export function zonedDateString(date: Date = new Date(), timeZone: string = BUSINESS_TIMEZONE): string {
  const p = zonedParts(date, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Minutes since midnight in the business timezone. */
export function zonedMinutesOfDay(date: Date = new Date(), timeZone: string = BUSINESS_TIMEZONE): number {
  const p = zonedParts(date, timeZone);
  return p.hour * 60 + p.minute;
}

export function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

/** 0 = Sunday … 6 = Saturday for a YYYY-MM-DD calendar date. */
export function weekdayOfDate(dateString: string): number {
  return new Date(`${dateString}T00:00:00.000Z`).getUTCDay();
}

export function addDaysToDateString(dateString: string, days: number): string {
  const date = new Date(`${dateString}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** "07:00" → "07:00" (24h). Kept as a named helper so formatting stays consistent. */
export function formatWindowTime(time: string): string {
  return time.slice(0, 5);
}

/** Deterministic weekday + day + month formatter: "Wednesday, 17 Dec 2026". */
export function formatDateHeading(dateString: string): string {
  const [year, month, day] = dateString.split('-').map(Number) as [number, number, number];
  const weekdayIndex = weekdayOfDate(dateString);
  const fullWeekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
  return `${fullWeekday}, ${day} ${MONTHS_SHORT[month - 1] ?? ''} ${year}`;
}

/** Compact date label: "Today", "Yesterday" or "Mon, 15 Dec". */
export function formatRelativeDateLabel(dateString: string, todayString: string): string {
  if (dateString === todayString) return 'Today';
  if (dateString === addDaysToDateString(todayString, -1)) return 'Yesterday';
  const [year, month, day] = dateString.split('-').map(Number) as [number, number, number];
  const weekday = WEEKDAYS_SHORT[weekdayOfDate(dateString)] ?? '';
  const withYear = year !== Number(todayString.slice(0, 4)) ? ` ${year}` : '';
  return `${weekday}, ${day} ${MONTHS_SHORT[month - 1] ?? ''}${withYear}`;
}

/** Device-local clock time of an ISO timestamp, e.g. "14:05". */
export function formatClockTime(iso: string): string {
  const date = new Date(iso);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Device-local date key (YYYY-MM-DD) of an ISO timestamp. */
export function localDateKey(iso: string): string {
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
