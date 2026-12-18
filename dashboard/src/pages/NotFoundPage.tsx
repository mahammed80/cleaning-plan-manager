import { Link } from 'react-router-dom';
import { BrandMark } from '@/components/layout/BrandMark';

export function NotFoundPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <BrandMark size="lg" />
      <h1 className="mt-5 text-[24px] font-bold tracking-[-0.02em] text-ink">Page not found</h1>
      <p className="mt-1 text-[14px] text-ink-muted">The page you opened does not exist in the dashboard.</p>
      <Link
        to="/"
        className="mt-6 inline-flex h-11 items-center rounded-field bg-accent px-4 text-[15px] font-semibold text-on-accent transition-colors hover:bg-accent-pressed"
      >
        Back to overview
      </Link>
    </div>
  );
}
