import { CircleCheck, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { CopyButton } from '@/components/ui/CopyButton';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/States';
import { formatDateTime } from '@/lib/dates';
import { pluralize } from '@/lib/format';
import { useAppContext, useAuditVerification } from '@/lib/queries';

export function AuditTab() {
  const { timezone } = useAppContext();
  const audit = useAuditVerification(true);

  if (audit.isPending) {
    return (
      <div className="mt-5 rounded-card bg-surface p-5 sm:p-6" role="status" aria-label="Verifying audit chain">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="mt-3 h-4 w-full max-w-xl" />
            <Skeleton className="mt-2 h-4 w-2/3 max-w-md" />
          </div>
          <Skeleton className="h-11 w-36 rounded-field" />
        </div>
        <Skeleton className="mt-5 h-16 w-full rounded-field" />
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
    );
  }

  if (audit.isError) {
    return (
      <div className="mt-5 rounded-card bg-surface">
        <ErrorState
          title="Could not verify the audit chain"
          message={audit.error.message}
          onRetry={() => void audit.refetch()}
        />
      </div>
    );
  }

  const result = audit.data;

  return (
    <div className="mt-5 rounded-card bg-surface p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-2xl">
          <h2 className="text-[16px] font-bold text-ink">Audit hash chain</h2>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
            Every confirmed scan appends a SHA-256 hash built from the previous hash and the scan details. Verification
            recomputes the chain from the first entry and compares the tip with the stored head, so edits or removed
            entries are detected.
          </p>
        </div>
        <Button variant="outline" icon={ShieldCheck} loading={audit.isFetching} onClick={() => void audit.refetch()}>
          Verify again
        </Button>
      </div>

      {result.valid ? (
        <div className="mt-5 flex items-start gap-3 rounded-field bg-done-bg px-4 py-3.5">
          <CircleCheck size={20} strokeWidth={2} className="mt-0.5 shrink-0 text-done" aria-hidden="true" />
          <div>
            <p className="text-[14px] font-bold text-done">Chain intact</p>
            <p className="mt-0.5 text-[13px] text-done">
              All {pluralize(result.entries_checked, 'audit entry', 'audit entries')} recomputed to the stored head hash with
              no broken links.
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-5 flex items-start gap-3 rounded-field bg-overdue-bg px-4 py-3.5">
          <ShieldAlert size={20} strokeWidth={2} className="mt-0.5 shrink-0 text-overdue" aria-hidden="true" />
          <div>
            <p className="text-[14px] font-bold text-overdue">Chain verification failed</p>
            <p className="mt-0.5 text-[13px] text-overdue">
              {result.reason ?? 'The stored hash chain does not match the recomputed values.'}
              {result.broken_at_id !== null ? ` Broken at audit entry #${result.broken_at_id}.` : ''}
            </p>
          </div>
        </div>
      )}

      <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
        <div>
          <dt className="text-[12px] font-semibold text-ink-muted">Entries checked</dt>
          <dd className="mt-0.5 text-[15px] font-semibold text-ink">{result.entries_checked}</dd>
        </div>
        <div>
          <dt className="text-[12px] font-semibold text-ink-muted">Head audit entry</dt>
          <dd className="mt-0.5 text-[15px] font-semibold text-ink">
            {result.head ? `#${result.head.last_audit_id}` : 'No entries yet'}
          </dd>
        </div>
        <div>
          <dt className="text-[12px] font-semibold text-ink-muted">Head updated at</dt>
          <dd className="mt-0.5 text-[14px] text-ink">
            {result.head ? formatDateTime(result.head.updated_at, timezone) : '—'}
          </dd>
        </div>
        <div>
          <dt className="text-[12px] font-semibold text-ink-muted">Verified at</dt>
          <dd className="mt-0.5 text-[14px] text-ink">{formatDateTime(result.verified_at, timezone)}</dd>
        </div>
        <div className="sm:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[12px] font-semibold text-ink-muted">Head hash</dt>
            {result.head ? <CopyButton value={result.head.last_hash} label="Copy head hash" /> : null}
          </div>
          <dd className="mt-0.5 break-all font-mono text-[12px] leading-5 text-ink">
            {result.head?.last_hash ?? '—'}
          </dd>
        </div>
      </dl>
    </div>
  );
}
