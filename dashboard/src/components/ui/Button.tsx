import { Loader2, type LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/format';

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
type ButtonSize = 'md' | 'sm';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-pressed',
  secondary: 'bg-surface-muted text-ink hover:bg-hairline',
  outline: 'border border-hairline bg-surface text-ink hover:bg-surface-muted',
  ghost: 'bg-transparent text-accent hover:bg-accent-soft',
  danger: 'bg-overdue-bg text-overdue hover:bg-[#F0D3CC]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: 'h-11 px-4 text-[15px]',
  sm: 'h-9 px-3 text-[13px]',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: LucideIcon;
  children: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon: Icon,
  children,
  className,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-field font-semibold transition-colors duration-150 active:translate-y-px disabled:pointer-events-none disabled:opacity-50',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...rest}
    >
      {loading ? (
        <Loader2 size={size === 'sm' ? 15 : 16} strokeWidth={2} className="animate-spin" aria-hidden="true" />
      ) : Icon ? (
        <Icon size={size === 'sm' ? 15 : 16} strokeWidth={2} aria-hidden="true" />
      ) : null}
      {children}
    </button>
  );
}

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** Accessible name; icon-only buttons always need one. */
  label: string;
  icon: LucideIcon;
  variant?: 'ghost' | 'outline' | 'secondary';
  size?: 'sm' | 'md';
  loading?: boolean;
}

const ICON_VARIANT_CLASSES: Record<NonNullable<IconButtonProps['variant']>, string> = {
  ghost: 'text-ink-muted hover:bg-surface-muted hover:text-ink',
  outline: 'border border-hairline bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink',
  secondary: 'bg-surface-muted text-ink hover:bg-hairline',
};

export function IconButton({
  label,
  icon: Icon,
  variant = 'ghost',
  size = 'md',
  loading = false,
  className,
  disabled,
  type = 'button',
  ...rest
}: IconButtonProps) {
  const box = size === 'sm' ? 'h-8 w-8' : 'h-10 w-10';
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-field transition-colors duration-150 active:translate-y-px disabled:pointer-events-none disabled:opacity-50',
        box,
        ICON_VARIANT_CLASSES[variant],
        className,
      )}
      {...rest}
    >
      {loading ? (
        <Loader2 size={16} strokeWidth={2} className="animate-spin" aria-hidden="true" />
      ) : (
        <Icon size={size === 'sm' ? 15 : 17} strokeWidth={1.75} aria-hidden="true" />
      )}
    </button>
  );
}
