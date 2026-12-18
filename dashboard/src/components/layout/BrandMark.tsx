import { Check } from 'lucide-react';
import { cn } from '@/lib/format';

interface BrandMarkProps {
  /** dark = pine tile on paper; light = paper tile on the pine login panel. */
  tone?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function BrandMark({ tone = 'dark', size = 'md', className }: BrandMarkProps) {
  const tile =
    size === 'lg' ? 'h-11 w-11 rounded-[13px]' : size === 'sm' ? 'h-7 w-7 rounded-[9px]' : 'h-9 w-9 rounded-[11px]';
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center',
        tile,
        tone === 'dark' ? 'bg-accent text-on-accent' : 'bg-surface text-accent',
        className,
      )}
      aria-hidden="true"
    >
      <Check size={size === 'lg' ? 22 : size === 'sm' ? 15 : 18} strokeWidth={2.5} />
    </span>
  );
}
