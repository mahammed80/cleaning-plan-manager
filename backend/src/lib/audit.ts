import { createHash } from 'node:crypto';

export const AUDIT_GENESIS_HASH = 'GENESIS';
export const AUDIT_ACTION_SCAN_CONFIRMED = 'scan.confirmed';

export interface AuditHashInput {
  prevHash: string;
  scanId: string;
  actorId: string;
  action: string;
  /** ISO-8601 UTC string with millisecond precision, e.g. 2026-12-17T09:15:00.123Z */
  createdAtIso: string;
  roomId: string;
  /** ISO-8601 UTC string with millisecond precision */
  scannedAtIso: string;
}

/**
 * Canonical hash payload shared with the SQL function public.confirm_scan():
 *   v1|prev_hash|scan_id|actor_id|action|created_at|room_id|scanned_at
 * All timestamps are UTC with millisecond precision so Postgres and JS produce
 * byte-identical payloads.
 */
export function buildAuditPayload(input: AuditHashInput): string {
  return [
    'v1',
    input.prevHash,
    input.scanId,
    input.actorId,
    input.action,
    input.createdAtIso,
    input.roomId,
    input.scannedAtIso,
  ].join('|');
}

export function computeAuditHash(input: AuditHashInput): string {
  return createHash('sha256').update(buildAuditPayload(input), 'utf8').digest('hex');
}

/** Normalizes any timestamptz string returned by PostgREST to the canonical ISO form. */
export function toCanonicalIso(timestamp: string): string {
  return new Date(timestamp).toISOString();
}
