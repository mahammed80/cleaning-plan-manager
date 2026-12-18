import {
  AUDIT_GENESIS_HASH,
  computeAuditHash,
  toCanonicalIso,
} from '../lib/audit.js';
import type { BackendContext } from '../lib/context.js';
import { AppError } from '../lib/errors.js';
import type { AuditHeadRow, AuditLogRow, AuditVerifyDTO } from '../types.js';

export interface AuditEntryWithScan extends AuditLogRow {
  scans: { room_id: string; scanned_at: string };
}

export interface ChainCheckResult {
  valid: boolean;
  broken_at_id: number | null;
  reason: string | null;
}

/**
 * Pure chain check: recomputes every hash from the canonical payload, verifies
 * the prev_hash link, then compares the tip with the anchored chain head.
 * Exported so the verification logic can be unit-tested without a database.
 */
export function verifyAuditEntries(entries: AuditEntryWithScan[], head: AuditHeadRow | null): ChainCheckResult {
  let expectedPrev = AUDIT_GENESIS_HASH;

  for (const entry of entries) {
    if (entry.prev_hash !== expectedPrev) {
      return {
        valid: false,
        broken_at_id: Number(entry.id),
        reason: `prev_hash does not link to the previous entry (audit row ${entry.id})`,
      };
    }
    const expectedHash = computeAuditHash({
      prevHash: expectedPrev,
      scanId: entry.scan_id,
      actorId: entry.actor_id,
      action: entry.action,
      createdAtIso: toCanonicalIso(entry.created_at),
      roomId: entry.scans.room_id,
      scannedAtIso: toCanonicalIso(entry.scans.scanned_at),
    });
    if (entry.hash !== expectedHash) {
      return {
        valid: false,
        broken_at_id: Number(entry.id),
        reason: `hash does not match the entry payload (audit row ${entry.id})`,
      };
    }
    expectedPrev = entry.hash;
  }

  const last = entries.at(-1);
  if (!last) {
    if (head) {
      return { valid: false, broken_at_id: null, reason: 'The audit chain head exists but the audit log is empty.' };
    }
    return { valid: true, broken_at_id: null, reason: null };
  }
  if (!head) {
    return {
      valid: false,
      broken_at_id: null,
      reason: 'The audit chain head is missing (the tail of the log may have been removed).',
    };
  }
  if (Number(head.last_audit_id) !== Number(last.id) || head.last_hash !== last.hash) {
    return {
      valid: false,
      broken_at_id: null,
      reason: 'The audit chain head does not match the last audit entry (entries may have been removed from the tail).',
    };
  }
  return { valid: true, broken_at_id: null, reason: null };
}

async function fetchAuditEntries(ctx: BackendContext): Promise<AuditEntryWithScan[]> {
  const pageSize = 1000;
  const entries: AuditEntryWithScan[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await ctx.db
      .from('audit_log')
      .select('id, scan_id, actor_id, action, created_at, prev_hash, hash, scans!inner(room_id, scanned_at)')
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) {
      throw AppError.internal('Could not load the audit log.');
    }
    const batch = (data ?? []) as unknown as AuditEntryWithScan[];
    entries.push(...batch);
    if (batch.length < pageSize) break;
  }
  return entries;
}

/** Recomputes the full audit hash chain and checks it against the anchored head. */
export async function verifyAuditChain(ctx: BackendContext): Promise<AuditVerifyDTO> {
  const entries = await fetchAuditEntries(ctx);

  const { data: headData, error: headError } = await ctx.db
    .from('audit_chain_head')
    .select('*')
    .eq('id', 1)
    .maybeSingle();
  if (headError) {
    throw AppError.internal('Could not load the audit chain head.');
  }
  const head = headData as AuditHeadRow | null;

  const check = verifyAuditEntries(entries, head);

  return {
    valid: check.valid,
    entries_checked: entries.length,
    head: head
      ? {
          last_audit_id: Number(head.last_audit_id),
          last_hash: head.last_hash,
          updated_at: head.updated_at,
        }
      : null,
    broken_at_id: check.broken_at_id,
    reason: check.reason,
    verified_at: new Date().toISOString(),
  };
}
