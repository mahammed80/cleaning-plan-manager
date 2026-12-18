import { ChevronDown } from 'lucide-react';
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';
import { cn } from '@/lib/format';

export function inputClasses(hasError?: boolean, extra?: string): string {
  return cn(
    'h-11 w-full rounded-field border bg-surface px-3.5 text-[15px] text-ink placeholder:text-ink-faint transition-colors',
    'focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20',
    'disabled:cursor-not-allowed disabled:opacity-60',
    hasError ? 'border-overdue' : 'border-hairline',
    extra,
  );
}

interface FieldProps {
  label: string;
  htmlFor: string;
  error?: string | null;
  hint?: string;
  children: ReactNode;
  className?: string;
}

/** Label above the control, helper or error text below it. */
export function Field({ label, htmlFor, error, hint, children, className }: FieldProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-[13px] font-semibold text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-[12px] font-medium text-overdue">
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-[12px] text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  error?: boolean;
}

export function TextInput({ error, className, ...props }: TextInputProps) {
  return <input {...props} aria-invalid={error || undefined} className={inputClasses(error, className)} />;
}

interface SelectInputProps extends SelectHTMLAttributes<HTMLSelectElement> {
  error?: boolean;
}

export function SelectInput({ error, className, children, ...props }: SelectInputProps) {
  return (
    <div className={cn('relative', className)}>
      <select {...props} aria-invalid={error || undefined} className={inputClasses(error, 'appearance-none pr-9')}>
        {children}
      </select>
      <ChevronDown
        size={16}
        strokeWidth={2}
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted"
        aria-hidden="true"
      />
    </div>
  );
}
