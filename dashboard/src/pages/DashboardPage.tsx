import { ArrowRight, CalendarCheck2, Camera, CircleAlert, RefreshCw, ShieldCheck, UserRoundCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { formatDuration, formatServiceDate, formatTime, formatWindow } from '@/lib/dates';
import { cn, floorLabel, pluralize } from '@/lib/format';
import { useAppContext, useStaff, useTodayReport, useTodayScans } from '@/lib/queries';

function DashboardSkeleton() {
  return (
    <div className="mt-6 flex flex-col gap-6" aria-label="Loading overview" role="status">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <div key={index} className="rounded-card bg-surface p-5">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="mt-4 h-9 w-24" />
            <Skeleton className="mt-4 h-4 w-full" />
            <Skeleton className="mt-2 h-4 w-2/3" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="rounded-card bg-surface p-5 lg:col-span-3">
          <Skeleton className="h-5 w-40" />
          <div className="mt-5 flex flex-col gap-4">
            {[0, 1, 2].map((index) => (
              <div key={index} className="flex items-center justify-between gap-4">
                <div className="flex-1">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="mt-2 h-3.5 w-2/3" />
                </div>
                <Skeleton className="h-4 w-24" />
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-card bg-surface p-5 lg:col-span-2">
          <Skeleton className="h-5 w-44" />
          <div className="mt-5 flex flex-col gap-4">
            {[0, 1, 2].map((index) => (
              <div key={index} className="flex items-center gap-3">
                <Skeleton className="h-9 w-9 shrink-0 rounded-[10px]" />
                <div className="flex-1">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="mt-2 h-3.5 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const report = useTodayReport();
  const staff = useStaff();
  const scans = useTodayScans(report.data?.range.from);
  const { today, timezone } = useAppContext();

  const refreshing = report.isFetching || staff.isFetching || scans.isFetching;
  const refreshAll = () => {
    void report.refetch();
    void staff.refetch();
    void scans.refetch();
  };

  const updatedAt = report.dataUpdatedAt
    ? formatTime(new Date(report.dataUpdatedAt).toISOString(), timezone)
    : null;

  const header = (
    <PageHeader
      title="Overview"
      description={`${formatServiceDate(today)} in ${timezone}${updatedAt ? `. Last updated ${updatedAt}.` : '.'}`}
      actions={
        <Button variant="outline" icon={RefreshCw} loading={refreshing} onClick={refreshAll}>
          Refresh
        </Button>
      }
    />
  );

  if (report.isPending) {
    return (
      <>
        {header}
        <DashboardSkeleton />
      </>
    );
  }

  if (report.isError) {
    return (
      <>
        {header}
        <div className="mt-6 rounded-card bg-surface">
          <ErrorState message={report.error.message} onRetry={() => void report.refetch()} />
        </div>
      </>
    );
  }

  const { summary, items } = report.data;
  const overdueItems = items.filter((item) => item.status === 'overdue');
  const onDuty = new Map<string, string>();
  for (const item of items) onDuty.set(item.staff.id, item.staff.name);
  const recentScans = scans.data?.data ?? [];
  const progressWidth = summary.expected > 0 ? Math.round((summary.done / summary.expected) * 100) : 0;

  return (
    <>
      {header}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <section className="rounded-card bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-ink-muted">Cleanings today</h2>
            <CalendarCheck2 size={17} strokeWidth={1.75} className="text-ink-muted" aria-hidden="true" />
          </div>
          <p className="mt-3 flex items-baseline gap-1.5">
            <span className="text-[34px] font-bold leading-none tracking-[-0.02em] text-ink">{summary.done}</span>
            <span className="text-[20px] font-semibold text-ink-faint">of {summary.expected}</span>
          </p>
          <div
            className="mt-4 h-1.5 w-full overflow-hidden rounded-chip bg-surface-muted"
            role="progressbar"
            aria-label="Rooms cleaned today"
            aria-valuemin={0}
            aria-valuemax={summary.expected}
            aria-valuenow={summary.done}
          >
            <div className="h-full rounded-chip bg-accent" style={{ width: `${progressWidth}%` }} />
          </div>
          <p className="mt-3 text-[13px] text-ink-muted">
            {summary.expected === 0
              ? 'No rooms are scheduled today.'
              : summary.pending > 0
                ? `${summary.pending} of them ${summary.pending === 1 ? 'is' : 'are'} still within the time window.`
                : summary.overdue > 0
                  ? `${pluralize(summary.overdue, 'room')} already past the time window.`
                  : 'All rooms scheduled today are cleaned.'}
          </p>
        </section>

        <section className="rounded-card bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-ink-muted">Overdue or missed today</h2>
            <CircleAlert
              size={17}
              strokeWidth={1.75}
              className={summary.overdue > 0 ? 'text-overdue' : 'text-ink-muted'}
              aria-hidden="true"
            />
          </div>
          <p
            className={cn(
              'mt-3 text-[34px] font-bold leading-none tracking-[-0.02em]',
              summary.overdue > 0 ? 'text-overdue' : 'text-ink',
            )}
          >
            {summary.overdue}
          </p>
          <p className="mt-4 text-[13px] text-ink-muted">
            {summary.overdue > 0
              ? `Past their time window with no scan, out of ${pluralize(summary.expected, 'room')} expected today.`
              : 'No room is past its time window without a scan.'}
          </p>
          <Link
            to="/proof-trail?tab=overdue"
            className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-accent transition-colors hover:text-accent-pressed"
          >
            Open overdue report
            <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-card bg-surface p-5 sm:col-span-2 xl:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-ink-muted">Staff on duty today</h2>
            <UserRoundCheck size={17} strokeWidth={1.75} className="text-ink-muted" aria-hidden="true" />
          </div>
          <p className="mt-3 flex items-baseline gap-1.5">
            <span className="text-[34px] font-bold leading-none tracking-[-0.02em] text-ink">{onDuty.size}</span>
            {staff.data ? (
              <span className="text-[20px] font-semibold text-ink-faint">of {staff.data.length}</span>
            ) : null}
          </p>
          <p className="mt-4 text-[13px] text-ink-muted">
            {onDuty.size > 0
              ? `Assigned to rooms today: ${[...onDuty.values()].join(', ')}.`
              : 'No staff member is assigned to a room today.'}
          </p>
        </section>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <section className="rounded-card bg-surface lg:col-span-3">
          <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-5">
            <div>
              <h2 className="text-[16px] font-bold text-ink">Needs attention</h2>
              <p className="mt-0.5 text-[13px] text-ink-muted">Rooms past their time window today with no confirmed scan.</p>
            </div>
          </div>
          {overdueItems.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="Nothing overdue"
              message="Every room whose time window has ended was cleaned on time today."
            />
          ) : (
            <ul className="mt-2 divide-y divide-hairline">
              {overdueItems.slice(0, 5).map((item) => (
                <li
                  key={`${item.schedule_id}-${item.service_date}`}
                  className="flex items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold text-ink">{item.room.name}</p>
                    <p className="mt-0.5 truncate text-[13px] text-ink-muted">
                      {floorLabel(item.room.floor)}, {item.staff.name}, window{' '}
                      {formatWindow(item.window_start, item.window_end)}
                    </p>
                  </div>
                  <span className="shrink-0 text-[13px] font-semibold text-overdue">
                    {item.minutes_overdue !== null ? `${formatDuration(item.minutes_overdue)} overdue` : 'Overdue'}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {overdueItems.length > 5 ? (
            <div className="border-t border-hairline px-5 py-3">
              <Link
                to="/proof-trail?tab=overdue"
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent transition-colors hover:text-accent-pressed"
              >
                View all {overdueItems.length} overdue rooms
                <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
              </Link>
            </div>
          ) : null}
        </section>

        <section className="rounded-card bg-surface lg:col-span-2">
          <div className="px-5 pb-2 pt-5">
            <h2 className="text-[16px] font-bold text-ink">Latest cleanings today</h2>
            <p className="mt-0.5 text-[13px] text-ink-muted">Confirmed scans from the mobile app, newest first.</p>
          </div>
          {scans.isError ? (
            <ErrorState message={scans.error.message} onRetry={() => void scans.refetch()} />
          ) : recentScans.length === 0 ? (
            <EmptyState
              icon={Camera}
              title="No cleanings recorded today"
              message="Confirmed scans appear here as soon as they are synced from the mobile app."
            />
          ) : (
            <ul className="mt-2 divide-y divide-hairline">
              {recentScans.map((scan) => (
                <li key={scan.id} className="flex items-center gap-3 px-5 py-3">
                  {scan.photo_signed_url ? (
                    <img
                      src={scan.photo_signed_url}
                      alt={`Proof photo for ${scan.room.name}`}
                      loading="lazy"
                      className="h-9 w-9 shrink-0 rounded-[10px] bg-surface-muted object-cover"
                    />
                  ) : (
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-canvas text-ink-faint"
                      aria-hidden="true"
                    >
                      <Camera size={15} strokeWidth={1.75} />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-semibold text-ink">{scan.room.name}</p>
                    <p className="truncate text-[13px] text-ink-muted">
                      {scan.staff?.name ?? 'Unknown staff'} at {formatTime(scan.scanned_at, timezone)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-hairline px-5 py-3">
            <Link
              to="/proof-trail"
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent transition-colors hover:text-accent-pressed"
            >
              Open proof trail
              <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>
    </>
  );
}
