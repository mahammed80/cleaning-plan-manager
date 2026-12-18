import { Camera, ChevronRight, ScanLine } from 'lucide-react';
import { useState } from 'react';
import { ScanDetailModal } from '@/components/proof/ScanDetailModal';
import { IconButton } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { formatShortDate, formatTime } from '@/lib/dates';
import { cn, floorLabel, shortHash } from '@/lib/format';
import { useAppContext, useScans } from '@/lib/queries';
import type { ScanDTO } from '@/lib/types';

interface ScanLogTabProps {
  roomId: string;
  staffId: string;
  from: string;
  to: string;
  page: number;
  onPageChange: (page: number) => void;
  onResetFilters: () => void;
  hasActiveFilters: boolean;
}

function ScanLogSkeleton() {
  return (
    <div aria-label="Loading scans" role="status">
      <div className="flex items-center gap-6 border-b border-hairline px-5 py-3">
        <Skeleton className="h-3.5 w-20" />
        <Skeleton className="hidden h-3.5 w-24 md:block" />
        <Skeleton className="hidden h-3.5 w-24 md:block" />
      </div>
      {[0, 1, 2, 3, 4].map((index) => (
        <div key={index} className="flex items-center gap-6 border-b border-hairline px-5 py-4 last:border-b-0">
          <div className="w-24">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="mt-2 h-3.5 w-12" />
          </div>
          <div className="flex-1">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="mt-2 h-3.5 w-1/3" />
          </div>
          <Skeleton className="hidden h-4 w-24 sm:block" />
          <Skeleton className="h-9 w-12 rounded-[9px]" />
        </div>
      ))}
    </div>
  );
}

export function ScanLogTab({ roomId, staffId, from, to, page, onPageChange, onResetFilters, hasActiveFilters }: ScanLogTabProps) {
  const { timezone } = useAppContext();
  const scansQuery = useScans(
    {
      room_id: roomId || undefined,
      staff_id: staffId || undefined,
      from,
      to,
      page,
      limit: 20,
    },
    true,
  );
  const [detailScan, setDetailScan] = useState<ScanDTO | null>(null);

  if (scansQuery.isPending) {
    return (
      <div className="mt-5 overflow-hidden rounded-card bg-surface">
        <ScanLogSkeleton />
      </div>
    );
  }

  if (scansQuery.isError) {
    return (
      <div className="mt-5 rounded-card bg-surface">
        <ErrorState message={scansQuery.error.message} onRetry={() => void scansQuery.refetch()} />
      </div>
    );
  }

  const scans = scansQuery.data.data;

  if (scans.length === 0) {
    return (
      <div className="mt-5 rounded-card bg-surface">
        <EmptyState
          icon={ScanLine}
          title="No scans match these filters"
          message="Widen the period or clear the room and staff filters to see confirmed cleanings."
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
      </div>
    );
  }

  return (
    <>
      <div
        className={cn(
          'mt-5 overflow-hidden rounded-card bg-surface transition-opacity',
          scansQuery.isFetching && 'opacity-70',
        )}
        aria-busy={scansQuery.isFetching || undefined}
      >
        <div className="hidden xl:block">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-hairline text-[12px] font-semibold text-ink-muted">
                <th scope="col" className="px-5 py-3 font-semibold">
                  Scanned
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Room
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Staff
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Photo
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Checklist
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Audit hash
                </th>
                <th scope="col" className="px-5 py-3 text-right font-semibold">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {scans.map((scan) => {
                const doneCount = scan.checklist.filter((item) => item.done).length;
                return (
                  <tr key={scan.id} className="border-b border-hairline transition-colors last:border-b-0 hover:bg-canvas">
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <p className="text-[14px] font-medium text-ink">{formatShortDate(scan.service_date)}</p>
                      <p className="text-[13px] text-ink-muted">{formatTime(scan.scanned_at, timezone)}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="text-[14px] font-semibold text-ink">{scan.room.name}</p>
                      <p className="text-[13px] text-ink-muted">{floorLabel(scan.room.floor)}</p>
                    </td>
                    <td className="px-4 py-3.5 text-[14px] text-ink">{scan.staff?.name ?? 'Unknown staff'}</td>
                    <td className="px-4 py-3.5">
                      {scan.photo_signed_url ? (
                        <button
                          type="button"
                          onClick={() => setDetailScan(scan)}
                          aria-label={`Open proof photo for ${scan.room.name}`}
                          className="block overflow-hidden rounded-[9px] border border-hairline bg-canvas"
                        >
                          <img
                            src={scan.photo_signed_url}
                            alt=""
                            loading="lazy"
                            className="h-10 w-14 object-cover"
                          />
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[13px] text-ink-faint">
                          <Camera size={14} strokeWidth={1.75} aria-hidden="true" />
                          None
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-[13px] text-ink">
                      {scan.checklist.length > 0 ? (
                        <span>
                          {doneCount} of {scan.checklist.length}
                        </span>
                      ) : (
                        <span className="text-ink-faint">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      {scan.audit_hash ? (
                        <span className="font-mono text-[12px] text-ink-muted">{shortHash(scan.audit_hash, 10)}</span>
                      ) : (
                        <span className="text-ink-faint">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <IconButton
                        label={`View details for the ${scan.room.name} cleaning`}
                        icon={ChevronRight}
                        onClick={() => setDetailScan(scan)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <ul className="divide-y divide-hairline xl:hidden">
          {scans.map((scan) => (
            <li key={scan.id}>
              <button
                type="button"
                onClick={() => setDetailScan(scan)}
                className="flex w-full items-center gap-3 p-4 text-left transition-colors hover:bg-canvas"
              >
                {scan.photo_signed_url ? (
                  <img
                    src={scan.photo_signed_url}
                    alt=""
                    loading="lazy"
                    className="h-11 w-11 shrink-0 rounded-[10px] bg-surface-muted object-cover"
                  />
                ) : (
                  <span
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-canvas text-ink-faint"
                    aria-hidden="true"
                  >
                    <Camera size={17} strokeWidth={1.75} />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold text-ink">{scan.room.name}</p>
                  <p className="truncate text-[13px] text-ink-muted">
                    {scan.staff?.name ?? 'Unknown staff'}, {formatShortDate(scan.service_date)} at{' '}
                    {formatTime(scan.scanned_at, timezone)}
                  </p>
                </div>
                <ChevronRight size={16} strokeWidth={2} className="shrink-0 text-ink-faint" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>

        <Pagination pagination={scansQuery.data.pagination} onPageChange={onPageChange} noun="scans" />
      </div>

      {detailScan ? (
        <ScanDetailModal
          key={detailScan.id}
          scan={detailScan}
          timezone={timezone}
          onClose={() => setDetailScan(null)}
        />
      ) : null}
    </>
  );
}
