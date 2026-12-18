/**
 * Timezone-aware helpers. Every business rule ("today", time windows, overdue)
 * is evaluated in the configured IANA timezone (Africa/Cairo by default) so
 * that results are identical no matter where the server or phone runs.
 */

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = getFormatter(timeZone).formatToParts(date);
  const lookup = (type: Intl.DateTimeFormatPartTypes): number => {
    const part = parts.find((p) => p.type === type);
    return part ? Number(part.value) : 0;
  };
  return {
    year: lookup('year'),
    month: lookup('month'),
    day: lookup('day'),
    hour: lookup('hour'),
    minute: lookup('minute'),
    second: lookup('second'),
  };
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0');
}

/** Calendar date of `date` in `timeZone`, formatted YYYY-MM-DD. */
export function zonedDateString(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Wall-clock time of `date` in `timeZone`, formatted HH:MM. */
export function zonedTimeString(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** Minutes since local midnight of `date` in `timeZone`. */
export function zonedMinutesOfDay(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  return p.hour * 60 + p.minute;
}

/** "HH:MM" or "HH:MM:SS" → minutes since midnight. */
export function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

/** Normalizes "HH:MM" / "HH:MM:SS" to "HH:MM". */
export function normalizeTime(time: string): string {
  const [hours, minutes] = time.split(':');
  return `${pad(Number(hours ?? 0))}:${pad(Number(minutes ?? 0))}`;
}

/** Normalizes "HH:MM" to "HH:MM:SS" for Postgres `time` parameters. */
export function toPgTime(time: string): string {
  return time.length === 5 ? `${time}:00` : time;
}

/** Day of week (0 = Sunday … 6 = Saturday) for a YYYY-MM-DD calendar date. */
export function weekdayOfDate(dateString: string): number {
  return new Date(`${dateString}T00:00:00.000Z`).getUTCDay();
}

export function addDays(dateString: string, days: number): string {
  const date = new Date(`${dateString}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function compareDateStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Every inclusive calendar date between `from` and `to`. */
export function eachDate(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let cursor = from; compareDateStrings(cursor, to) <= 0; cursor = addDays(cursor, 1)) {
    dates.push(cursor);
    if (dates.length > 400) break;
  }
  return dates;
}

/** Difference in whole calendar days (b - a). */
export function daysBetween(a: string, b: string): number {
  const start = Date.parse(`${a}T00:00:00.000Z`);
  const end = Date.parse(`${b}T00:00:00.000Z`);
  return Math.round((end - start) / 86_400_000);
}

function timezoneOffsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * Converts a wall-clock date ("YYYY-MM-DD") + time ("HH:MM[:SS]") in `timeZone`
 * to the matching UTC instant. Resolves DST offsets with a second pass.
 */
export function zonedDateTimeToUtc(dateString: string, time: string, timeZone: string): Date {
  const [year, month, day] = dateString.split('-').map(Number) as [number, number, number];
  const [hours, minutes, seconds = 0] = time.split(':').map(Number) as [number, number, number?];
  const guess = Date.UTC(year, month - 1, day, hours, minutes, seconds);
  const firstOffset = timezoneOffsetMs(new Date(guess), timeZone);
  let timestamp = guess - firstOffset;
  const secondOffset = timezoneOffsetMs(new Date(timestamp), timeZone);
  if (secondOffset !== firstOffset) {
    timestamp = guess - secondOffset;
  }
  return new Date(timestamp);
}
