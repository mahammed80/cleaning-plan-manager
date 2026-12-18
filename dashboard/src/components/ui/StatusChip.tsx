import type { ReactNode } from 'react';
import { cn } from '@/lib/format';

export type ChipTone = 'done' | 'due' | 'overdue' | 'pending' | 'neutral' | 'accent';

const TONE_CLASSES: Record<ChipTone, string> = {
  done: 'bg-done-bg text-done',
  due: 'bg-due-bg text-due',
  overdue: 'bg-overdue-bg text-overdue',
  pending: 'bg-pending-bg text-pending',
  neutral: 'bg-surface-muted text-ink-muted',
  accent: 'bg-accent-soft text-accent-ink',
};

interface StatusChipProps {
  tone: ChipTone;
  label: string;
  icon?: ReactNode;
  dot?: boolean;
  className?: string;
}

/** Colour always carries status meaning only (done / due / overdue / pending). */
export function StatusChip({ tone, label, icon, dot = false, className }: StatusChipProps) {
  return (
    <span
      className={cn(
        'inline-flex w-fit items-center gap-1.5 rounded-chip px-2.5 py-1 text-[12px] font-semibold leading-none',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {icon ?? (dot ? <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" /> : null)}
      {label}
    </span>
  );
}
