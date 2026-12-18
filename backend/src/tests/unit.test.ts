import { describe, expect, it } from 'vitest';
import { computeAuditHash } from '../lib/audit.js';
import {
  addDays,
  eachDate,
  normalizeTime,
  timeToMinutes,
  weekdayOfDate,
  zonedDateString,
  zonedDateTimeToUtc,
  zonedMinutesOfDay,
  zonedTimeString,
} from '../lib/time.js';
import { verifyAuditEntries, type AuditEntryWithScan } from '../services/audit.service.js';
import type { AuditHeadRow } from '../types.js';

const TZ = 'Africa/Cairo';

describe('time helpers', () => {
  it('formats dates and times in the business timezone', () => {
    // 22:30 UTC on 16 Dec = 00:30 on 17 Dec in Cairo (UTC+2 in winter).
    const instant = new Date('2026-12-16T22:30:00.000Z');
    expect(zonedDateString(instant, TZ)).toBe('2026-12-17');
    expect(zonedTimeString(instant, TZ)).toBe('00:30');
    expect(zonedMinutesOfDay(instant, TZ)).toBe(30);
  });

  it('converts Cairo wall-clock times to UTC, including summer DST', () => {
    expect(zonedDateTimeToUtc('2026-12-17', '09:00', TZ).toISOString()).toBe('2026-12-17T07:00:00.000Z');
    // Cairo observes DST (UTC+3) in July.
    expect(zonedDateTimeToUtc('2026-07-15', '09:00', TZ).toISOString()).toBe('2026-07-15T06:00:00.000Z');
    // 00:30 local is still the previous UTC day.
    expect(zonedDateTimeToUtc('2026-12-17', '00:30', TZ).toISOString()).toBe('2026-12-16T22:30:00.000Z');
  });

  it('handles calendar arithmetic and weekdays', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(eachDate('2026-12-15', '2026-12-17')).toEqual(['2026-12-15', '2026-12-16', '2026-12-17']);
    expect(weekdayOfDate('2026-12-17')).toBe(4); // Thursday
    expect(timeToMinutes('09:30')).toBe(570);
    expect(normalizeTime('09:30:00')).toBe('09:30');
  });
});

function makeEntry(index: number, prevHash: string): AuditEntryWithScan {
  const createdAt = `2026-12-17T10:00:0${index}.000Z`;
  const scannedAt = `2026-12-17T09:59:5${index}.000Z`;
  const base = {
    scan_id: `00000000-0000-4000-8000-00000000000${index}`,
    actor_id: '11111111-1111-4111-8111-111111111111',
    action: 'scan.confirmed',
    created_at: createdAt,
    prev_hash: prevHash,
  };
  const hash = computeAuditHash({
    prevHash,
    scanId: base.scan_id,
    actorId: base.actor_id,
    action: base.action,
    createdAtIso: createdAt,
    roomId: '22222222-2222-4222-8222-222222222222',
    scannedAtIso: scannedAt,
  });
  return {
    id: index,
    ...base,
    hash,
    scans: { room_id: '22222222-2222-4222-8222-222222222222', scanned_at: scannedAt },
  };
}

function makeChain(count: number): { entries: AuditEntryWithScan[]; head: AuditHeadRow } {
  const entries: AuditEntryWithScan[] = [];
  let prev = 'GENESIS';
  for (let index = 1; index <= count; index += 1) {
    const entry = makeEntry(index, prev);
    entries.push(entry);
    prev = entry.hash;
  }
  const last = entries.at(-1)!;
  return {
    entries,
    head: {
      id: 1,
      last_audit_id: last.id,
      last_hash: last.hash,
      updated_at: '2026-12-17T10:00:00.000Z',
    },
  };
}

describe('audit hash chain verification', () => {
  it('accepts an untouched chain anchored at its head', () => {
    const { entries, head } = makeChain(3);
    expect(verifyAuditEntries(entries, head)).toEqual({ valid: true, broken_at_id: null, reason: null });
  });

  it('accepts an empty log when no head exists', () => {
    expect(verifyAuditEntries([], null)).toEqual({ valid: true, broken_at_id: null, reason: null });
  });

  it('detects a modified entry payload', () => {
    const { entries, head } = makeChain(3);
    const tampered = entries.map((entry, index) =>
      index === 1 ? { ...entry, scans: { ...entry.scans, scanned_at: '2026-12-17T09:00:00.000Z' } } : entry,
    );
    const result = verifyAuditEntries(tampered, head);
    expect(result.valid).toBe(false);
    expect(result.broken_at_id).toBe(2);
  });

  it('detects a rewritten hash in place', () => {
    const { entries, head } = makeChain(3);
    const tampered = entries.map((entry, index) => (index === 0 ? { ...entry, hash: 'f'.repeat(64) } : entry));
    const result = verifyAuditEntries(tampered, head);
    expect(result.valid).toBe(false);
    expect(result.broken_at_id).toBe(1);
    expect(result.reason).toContain('hash does not match');
  });

  it('detects a broken prev_hash link', () => {
    const { entries, head } = makeChain(3);
    const tampered = entries.map((entry, index) => (index === 1 ? { ...entry, prev_hash: 'f'.repeat(64) } : entry));
    const result = verifyAuditEntries(tampered, head);
    expect(result.valid).toBe(false);
    expect(result.broken_at_id).toBe(2);
    expect(result.reason).toContain('prev_hash');
  });

  it('detects rows removed from the tail via the anchored head', () => {
    const { entries, head } = makeChain(3);
    const result = verifyAuditEntries(entries.slice(0, 2), head);
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('chain head');
  });

  it('detects an empty log when a head still exists', () => {
    const { head } = makeChain(1);
    const result = verifyAuditEntries([], head);
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('empty');
  });
});
