import { FileDown, FileText } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { AuditTab } from '@/components/proof/AuditTab';
import { OverdueTab } from '@/components/proof/OverdueTab';
import { ProofFilters, type ProofFilterValues } from '@/components/proof/ProofFilters';
import { ScanLogTab } from '@/components/proof/ScanLogTab';
import { Button } from '@/components/ui/Button';
import { api } from '@/lib/api';
import { shiftDate } from '@/lib/dates';
import { cn } from '@/lib/format';
import { useAppContext } from '@/lib/queries';
import { useAuth } from '@/store/auth';

type ProofTab = 'log' | 'overdue' | 'audit';

const TABS: { value: ProofTab; label: string }[] = [
  { value: 'log', label: 'Scan log' },
  { value: 'overdue', label: 'Overdue & missed' },
  { value: 'audit', label: 'Audit chain' },
];

function parseTab(value: string | null): ProofTab {
  return value === 'overdue' || value === 'audit' ? value : 'log';
}

export function ProofTrailPage() {
  const { token } = useAuth();
  const { today } = useAppContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const [exporting, setExporting] = useState<'pdf' | 'csv' | null>(null);

  const tab = parseTab(searchParams.get('tab'));
  const roomId = searchParams.get('room') ?? '';
  const staffId = searchParams.get('staff') ?? '';
  const from = searchParams.get('from') ?? shiftDate(today, -6);
  const to = searchParams.get('to') ?? today;
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);
  const onlyOverdue = searchParams.get('only_overdue') === 'true';

  const updateParams = useCallback(
    (changes: Record<string, string | null>, options?: { resetPage?: boolean }) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(changes)) {
            if (value === null || value === '') next.delete(key);
            else next.set(key, value);
          }
          if (options?.resetPage !== false) next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const handleFilterChange = (patch: Partial<ProofFilterValues>) => {
    const changes: Record<string, string | null> = {};
    if ('roomId' in patch) changes.room = patch.roomId || null;
    if ('staffId' in patch) changes.staff = patch.staffId || null;
    if ('from' in patch) changes.from = patch.from || null;
    if ('to' in patch) changes.to = patch.to || null;
    updateParams(changes);
  };

  const resetFilters = () => updateParams({ room: null, staff: null, from: null, to: null, only_overdue: null });

  const hasActiveFilters = Boolean(
    roomId || staffId || searchParams.has('from') || searchParams.has('to') || onlyOverdue,
  );

  const handleExport = async (format: 'pdf' | 'csv') => {
    if (!token) return;
    setExporting(format);
    try {
      const filename = await api.downloadProof(
        token,
        {
          room_id: roomId || undefined,
          staff_id: staffId || undefined,
          from,
          to,
        },
        format,
      );
      toast.success(`${format.toUpperCase()} export downloaded`, { description: filename });
    } catch (error) {
      toast.error('Export failed', {
        description: error instanceof Error ? error.message : 'Could not export the proof report.',
      });
    } finally {
      setExporting(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Proof trail"
        description="Scan history, missed cleanings and the audit chain check. Exports use the room, staff and period filters below."
        actions={
          <>
            <Button
              variant="outline"
              icon={FileDown}
              loading={exporting === 'pdf'}
              disabled={exporting !== null && exporting !== 'pdf'}
              onClick={() => void handleExport('pdf')}
            >
              Export PDF
            </Button>
            <Button
              variant="outline"
              icon={FileText}
              loading={exporting === 'csv'}
              disabled={exporting !== null && exporting !== 'csv'}
              onClick={() => void handleExport('csv')}
            >
              Export CSV
            </Button>
          </>
        }
      />

      <div role="tablist" aria-label="Proof trail views" className="mt-6 flex gap-6 border-b border-hairline">
        {TABS.map((entry) => (
          <button
            key={entry.value}
            type="button"
            role="tab"
            aria-selected={tab === entry.value}
            onClick={() => updateParams({ tab: entry.value === 'log' ? null : entry.value, only_overdue: null })}
            className={cn(
              '-mb-px border-b-2 pb-2.5 text-[14px] font-semibold transition-colors duration-150',
              tab === entry.value
                ? 'border-accent text-accent-ink'
                : 'border-transparent text-ink-muted hover:text-ink',
            )}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {tab !== 'audit' ? (
        <ProofFilters
          values={{ roomId, staffId, from, to }}
          onChange={handleFilterChange}
          onReset={resetFilters}
          hasActiveFilters={hasActiveFilters}
          showOnlyOverdue={tab === 'overdue'}
          onlyOverdue={onlyOverdue}
          onOnlyOverdueChange={(value) => updateParams({ only_overdue: value ? 'true' : null })}
        />
      ) : null}

      {tab === 'log' ? (
        <ScanLogTab
          roomId={roomId}
          staffId={staffId}
          from={from}
          to={to}
          page={page}
          onPageChange={(nextPage) =>
            updateParams({ page: nextPage === 1 ? null : String(nextPage) }, { resetPage: false })
          }
          onResetFilters={resetFilters}
          hasActiveFilters={hasActiveFilters}
        />
      ) : null}

      {tab === 'overdue' ? (
        <OverdueTab
          roomId={roomId}
          staffId={staffId}
          from={from}
          to={to}
          onlyOverdue={onlyOverdue}
          onResetFilters={resetFilters}
          hasActiveFilters={hasActiveFilters}
        />
      ) : null}

      {tab === 'audit' ? <AuditTab /> : null}
    </>
  );
}
