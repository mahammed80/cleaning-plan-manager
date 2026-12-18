import { CalendarX2, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusChip, type ChipTone } from '@/components/ui/StatusChip';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { formatDuration, formatServiceDate, formatShortDate, formatTime, formatWindow } from '@/lib/dates';
import { cn, floorLabel } from '@/lib/format';
import { useAppContext, useOverdueReport } from '@/lib/queries';
import type { OverdueItemDTO } from '@/lib/types';

interface OverdueTabProps {
  roomId: string;
  staffId: string;
  from: string;
  to: string;
  onlyOverdue: boolean;
  onResetFilters: () => void;
  hasActiveFilters: boolean;
}

const STATUS_META: Record<OverdueItemDTO['status'], { label: string; tone: ChipTone }> = {
  done: { label: 'Done', tone: 'done' },
  overdue: { label: 'Overdue', tone: 'overdue' },
  pending: { label: 'Pending', tone: 'due' },
};

function itemDetail(item: OverdueItemDTO, timezone: string): string {
  if (item.status === 'done' && item.scan) {
    const who = item.scan.staff?.name ?? item.staff.name;
    return `Cleaned at ${formatTime(item.scan.scanned_at, timezone)} by ${who}`;
  }
  if (item.status === 'overdue' && item.minutes_overdue !== null) {
    return `${formatDuration(item.minutes_overdue)} past the window`;
  }
  return 'No scan yet';
}

function OverdueSkeleton() {
  return (
    <div aria-label="Loading overdue report" role="status" className="mt-5 flex flex-col gap-4">
      <div className="rounded-card bg-surface p-5">
        <div className="flex flex-wrap gap-10">
          {[0, 1, 2, 3].map((index) => (
            <div key={index}>
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="mt-2.5 h-7 w-12" />
            </div>
          ))}
        </div>
        <Skeleton className="mt-5 h-3.5 w-64" />
      </div>
      <div className="rounded-card bg-surface p-5">
        <div className="flex flex-col gap-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="flex items-center justify-between gap-6">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-6 w-20 rounded-chip" />
              <Skeleton className="h-4 w-32" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const PAGE_SIZE = 25;

export function OverdueTab({ roomId, staffId, from, to, onlyOverdue, onResetFilters, hasActiveFilters }: OverdueTabProps) {
  const { timezone } = useAppContext();
  const report = useOverdueReport({
    room_id: roomId || undefined,
    staff_id: staffId || undefined,
    from,
    to,
    only_overdue: onlyOverdue || undefined,
  });
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [roomId, staffId, from, to, onlyOverdue]);

  if (report.isPending) return <OverdueSkeleton />;

  if (report.isError) {
    return (
      <div className="mt-5 rounded-card bg-surface">
        <ErrorState
          title="Could not load the overdue report"
          message={report.error.message}
          onRetry={() => void report.refetch()}
        />
      </div>
    );
  }

  const { summary, items, range } = report.data;
  const visibleItems = items.slice(0, visibleCount);
  const statValue = (value: number, tone: 'done' | 'overdue' | 'due') =>
    cn(
      'mt-1 text-[26px] font-bold leading-none tracking-[-0.02em]',
      value > 0 ? (tone === 'done' ? 'text-done' : tone === 'overdue' ? 'text-overdue' : 'text-due') : 'text-ink',
    );

  return (
    <>
      <section className="mt-5 rounded-card bg-surface p-5">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:flex sm:flex-wrap sm:gap-x-12">
          <div>
            <dt className="text-[12px] font-semibold text-ink-muted">Expected cleanings</dt>
            <dd className="mt-1 text-[26px] font-bold leading-none tracking-[-0.02em] text-ink">{summary.expected}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-semibold text-ink-muted">Completed</dt>
            <dd className={statValue(summary.done, 'done')}>{summary.done}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-semibold text-ink-muted">Overdue</dt>
            <dd className={statValue(summary.overdue, 'overdue')}>{summary.overdue}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-semibold text-ink-muted">Pending</dt>
            <dd className={statValue(summary.pending, 'due')}>{summary.pending}</dd>
          </div>
        </dl>
        <p className="mt-4 text-[12px] text-ink-muted">
          {formatServiceDate(range.from)} to {formatServiceDate(range.to)}, times in {range.timezone}.
        </p>
      </section>

      <div
        className={cn(
          'mt-4 overflow-hidden rounded-card bg-surface transition-opacity',
          report.isFetching && 'opacity-70',
        )}
        aria-busy={report.isFetching || undefined}
      >
        {items.length === 0 ? (
          <EmptyState
            icon={onlyOverdue ? ShieldCheck : CalendarX2}
            title={onlyOverdue ? 'No overdue cleanings' : 'No scheduled cleanings'}
            message={
              onlyOverdue
                ? 'Every expected room in this period was cleaned within its window.'
                : 'No active schedule ran in this period for the selected room and staff filters.'
            }
            action={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="text-[13px] font-semibold text-accent transition-colors hover:text-accent-pressed"
                >
                  Reset filters
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="hidden xl:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-hairline text-[12px] font-semibold text-ink-muted">
                    <th scope="col" className="px-5 py-3 font-semibold">
                      Date
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Room
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Staff
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Window
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Status
                    </th>
                    <th scope="col" className="px-5 py-3 font-semibold">
                      Detail
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleItems.map((item) => {
                    const meta = STATUS_META[item.status];
                    return (
                      <tr
                        key={`${item.schedule_id}-${item.service_date}`}
                        className="border-b border-hairline transition-colors last:border-b-0 hover:bg-canvas"
                      >
                        <td className="whitespace-nowrap px-5 py-3.5 text-[14px] font-medium text-ink" title={formatServiceDate(item.service_date)}>
                          {formatShortDate(item.service_date)}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="text-[14px] font-semibold text-ink">{item.room.name}</p>
                          <p className="text-[13px] text-ink-muted">{floorLabel(item.room.floor)}</p>
                        </td>
                        <td className="px-4 py-3.5 text-[14px] text-ink">{item.staff.name}</td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-[13px] text-ink-muted">
                          {formatWindow(item.window_start, item.window_end)}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusChip tone={meta.tone} label={meta.label} dot />
                        </td>
                        <td className={cn('px-5 py-3.5 text-[13px]', item.status === 'overdue' ? 'font-semibold text-overdue' : 'text-ink-muted')}>
                          {itemDetail(item, timezone)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-hairline xl:hidden">
              {visibleItems.map((item) => {
                const meta = STATUS_META[item.status];
                return (
                  <li key={`${item.schedule_id}-${item.service_date}`} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-semibold text-ink">{item.room.name}</p>
                        <p className="text-[13px] text-ink-muted">
                          {floorLabel(item.room.floor)}, {item.staff.name}
                        </p>
                      </div>
                      <StatusChip tone={meta.tone} label={meta.label} dot />
                    </div>
                    <p className="mt-2.5 text-[13px] text-ink-muted">
                      {formatShortDate(item.service_date)}, window {formatWindow(item.window_start, item.window_end)}
                    </p>
                    <p className={cn('mt-1 text-[13px]', item.status === 'overdue' ? 'font-semibold text-overdue' : 'text-ink-muted')}>
                      {itemDetail(item, timezone)}
                    </p>
                  </li>
                );
              })}
            </ul>

            {items.length > visibleCount ? (
              <div className="flex flex-col items-center justify-between gap-3 border-t border-hairline px-5 py-3 sm:flex-row">
                <p className="text-[13px] text-ink-muted">
                  Showing <span className="font-semibold text-ink">{visibleCount}</span> of{' '}
                  <span className="font-semibold text-ink">{items.length}</span> occurrences
                </p>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
                    Show {PAGE_SIZE} more
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setVisibleCount(items.length)}>
                    Show all
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
    </>
  );
}
