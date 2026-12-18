import { Clock3, Eye, EyeOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { BrandMark } from '@/components/layout/BrandMark';
import { Button } from '@/components/ui/Button';
import { Field, TextInput } from '@/components/ui/Field';
import { InlineError } from '@/components/ui/States';
import { useAuth } from '@/store/auth';

const DEMO_EMAIL = 'admin@cleaning.test';
const DEMO_PASSWORD = 'Admin123!';

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function LoginPage() {
  const { status, login, notice, clearNotice } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'authenticated') {
    return <Navigate to={from} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const nextEmailError = !cleanEmail
      ? 'Enter your email address.'
      : !isValidEmail(cleanEmail)
        ? 'Enter a valid email address.'
        : null;
    const nextPasswordError = password ? null : 'Enter your password.';
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setFormError(null);
    if (nextEmailError || nextPasswordError) return;

    setSubmitting(true);
    clearNotice();
    try {
      await login(cleanEmail, password);
      navigate(from, { replace: true });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not sign in. Please try again.');
      setSubmitting(false);
    }
  };

  const fillDemo = () => {
    setEmail(DEMO_EMAIL);
    setPassword(DEMO_PASSWORD);
    setEmailError(null);
    setPasswordError(null);
    setFormError(null);
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section className="flex flex-col justify-between bg-accent px-6 py-6 text-on-accent sm:px-10 lg:px-12 lg:py-12">
        <div className="flex items-center gap-2.5">
          <BrandMark tone="light" />
          <span className="text-[17px] font-bold tracking-[-0.01em] text-on-accent">Cleaning Plan</span>
        </div>
        <div className="hidden max-w-md lg:block">
          <p className="text-[34px] font-bold leading-[1.15] tracking-[-0.02em] text-on-accent">
            Every cleaning verified by scan, photo and audit hash.
          </p>
          <p className="mt-4 text-[15px] leading-relaxed text-on-accent/80">
            Rooms, schedules and the proof trail behind every confirmed cleaning, in one place.
          </p>
        </div>
        <p className="mt-8 text-[12px] font-medium text-on-accent/70 lg:mt-0">OrderKing Egypt, Cairo</p>
      </section>

      <main className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-[400px]">
          <h1 className="text-[28px] font-bold leading-9 tracking-[-0.02em] text-ink">
            Sign in to the admin dashboard
          </h1>
          <p className="mt-1.5 text-[15px] text-ink-muted">
            Use your administrator account to manage rooms, schedules and the proof trail.
          </p>

          {notice ? (
            <div
              role="status"
              className="mt-5 flex items-start gap-2.5 rounded-field bg-pending-bg px-3.5 py-3 text-[13px] font-medium text-pending"
            >
              <Clock3 size={16} strokeWidth={2} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{notice}</span>
            </div>
          ) : null}

          {formError ? (
            <div className="mt-5">
              <InlineError message={formError} />
            </div>
          ) : null}

          <form onSubmit={(event) => void handleSubmit(event)} className="mt-6 flex flex-col gap-4" noValidate>
            <Field label="Email" htmlFor="login-email" error={emailError}>
              <TextInput
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (emailError) setEmailError(null);
                }}
                error={Boolean(emailError)}
                disabled={submitting}
              />
            </Field>

            <Field label="Password" htmlFor="login-password" error={passwordError}>
              <div className="relative">
                <TextInput
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Your password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (passwordError) setPasswordError(null);
                  }}
                  error={Boolean(passwordError)}
                  disabled={submitting}
                  className="pr-11"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((current) => !current)}
                  className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-[10px] text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
                >
                  {showPassword ? (
                    <EyeOff size={17} strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Eye size={17} strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              </div>
            </Field>

            <Button type="submit" loading={submitting} className="mt-1 w-full">
              Sign in
            </Button>
          </form>

          <div className="mt-6 rounded-field bg-surface px-4 py-3.5">
            <p className="text-[12px] font-semibold text-ink">Seeded demo admin</p>
            <p className="mt-0.5 font-mono text-[12px] text-ink-muted">
              {DEMO_EMAIL} / {DEMO_PASSWORD}
            </p>
            <button
              type="button"
              onClick={fillDemo}
              disabled={submitting}
              className="mt-2 text-[12px] font-semibold text-accent transition-colors hover:text-accent-pressed disabled:opacity-50"
            >
              Fill in demo credentials
            </button>
          </div>

          <p className="mt-6 text-[12px] text-ink-muted">
            Cleaning staff sign in through the mobile app, not this dashboard.
          </p>
        </div>
      </main>
    </div>
  );
}
