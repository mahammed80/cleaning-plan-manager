import { CircleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './Button';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  message: string;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, message, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-canvas">
        <Icon size={24} strokeWidth={1.75} className="text-ink-muted" aria-hidden="true" />
      </span>
      <p className="mt-4 text-[16px] font-bold text-ink">{title}</p>
      <p className="mt-1 max-w-sm text-[14px] text-ink-muted">{message}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({ title = 'Something went wrong', message, onRetry }: ErrorStateProps) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-overdue-bg">
        <CircleAlert size={24} strokeWidth={1.75} className="text-overdue" aria-hidden="true" />
      </span>
      <p className="mt-4 text-[16px] font-bold text-ink">{title}</p>
      <p className="mt-1 max-w-sm text-[14px] text-ink-muted">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" className="mt-5" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function InlineError({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-field bg-overdue-bg px-3.5 py-3 text-[13px] font-medium text-overdue"
    >
      <CircleAlert size={16} strokeWidth={2} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
