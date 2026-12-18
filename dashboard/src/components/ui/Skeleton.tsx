import { cn } from '@/lib/format';

/** Loading placeholder that pulses only when the user has not asked for reduced motion. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('rounded-[10px] bg-surface-muted motion-safe:animate-pulse', className)} />;
}
