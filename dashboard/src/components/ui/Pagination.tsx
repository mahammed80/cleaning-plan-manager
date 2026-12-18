import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PaginationDTO } from '@/lib/types';
import { Button } from './Button';

interface PaginationProps {
  pagination: PaginationDTO;
  onPageChange: (page: number) => void;
  noun?: string;
}

export function Pagination({ pagination, onPageChange, noun = 'scans' }: PaginationProps) {
  const { page, limit, total, total_pages, has_more } = pagination;
  if (total === 0) return null;
  const from = (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);

  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-hairline px-4 py-3 sm:flex-row sm:px-5">
      <p className="text-[13px] text-ink-muted">
        Showing <span className="font-semibold text-ink">{from}</span> to{' '}
        <span className="font-semibold text-ink">{to}</span> of{' '}
        <span className="font-semibold text-ink">{total}</span> {noun}
      </p>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" icon={ChevronLeft} disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          Previous
        </Button>
        <span className="px-1.5 text-[13px] font-medium text-ink-muted">
          Page {page} of {Math.max(1, total_pages)}
        </span>
        <Button variant="outline" size="sm" disabled={!has_more} onClick={() => onPageChange(page + 1)}>
          Next
          <ChevronRight size={15} strokeWidth={2} aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
