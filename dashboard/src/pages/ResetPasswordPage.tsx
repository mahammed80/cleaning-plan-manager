import { CircleCheck, Eye, EyeOff } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useMemo, useState, type FormEvent } from 'react';
import { BrandMark } from '@/components/layout/BrandMark';
import { Button } from '@/components/ui/Button';
import { Field, TextInput } from '@/components/ui/Field';
import { InlineError } from '@/components/ui/States';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';

interface RecoveryLink {
  accessToken: string;
  error: string | null;
}

/** Supabase recovery emails redirect here with the session in the URL hash (#access_token=...&type=recovery). */
function readRecoveryLink(): RecoveryLink {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const query = new URLSearchParams(window.location.search);
  const error = hash.get('error_description') ?? query.get('error_description');
  const accessToken = hash.get('access_token') ?? query.get('access_token') ?? '';
  if (error) return { accessToken: '', error };
  if (!accessToken) {
    return {
      accessToken: '',
      error: 'This reset link is invalid or has already been used. Request a new one from the Forgot password screen in the mobile app.',
    };
  }
  return { accessToken, error: null };
}

async function updatePassword(accessToken: string, password: string): Promise<void> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('Password reset is not configured for this dashboard build.');
  }
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    method: 'PUT',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ password }),
  });
  if (!response.ok) {
    let detail = '';
    try {
      const payload = (await response.json()) as Record<string, unknown>;
      const value = payload.msg ?? payload.message ?? payload.error_description ?? payload.error;
      if (typeof value === 'string') detail = value;
    } catch {
      // No JSON body; map the status below.
    }
    const lower = detail.toLowerCase();
    if (response.status === 401 || response.status === 403 || lower.includes('jwt') || lower.includes('token') || lower.includes('expired')) {
      throw new Error(
        'This reset link is invalid or has expired. Request a new one from the Forgot password screen in the mobile app.',
      );
    }
    if (lower.includes('password')) throw new Error(detail);
    throw new Error('Could not update the password. Try again or request a new reset link.');
  }
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const recovery = useMemo(readRecoveryLink, []);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextPasswordError =
      password.length === 0
        ? 'Enter a new password.'
        : password.length < 8
          ? 'Password must be at least 8 characters.'
          : password.length > 72
            ? 'Password must be at most 72 characters.'
            : null;
    const nextConfirmError = confirm === password ? null : 'Passwords do not match.';
    setPasswordError(nextPasswordError);
    setConfirmError(nextConfirmError);
    setFormError(null);
    if (nextPasswordError || nextConfirmError) return;

    setSubmitting(true);
    try {
      await updatePassword(recovery.accessToken, password);
      window.history.replaceState({}, '', window.location.pathname);
      setDone(true);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not update the password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-8 flex items-center gap-2.5">
          <BrandMark />
          <span className="text-[17px] font-bold tracking-[-0.01em] text-ink">Cleaning Plan</span>
        </div>

        {done ? (
          <>
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-done-bg">
              <CircleCheck size={26} strokeWidth={1.75} className="text-done" aria-hidden="true" />
            </span>
            <h1 className="mt-4 text-[28px] font-bold leading-9 tracking-[-0.02em] text-ink">Password updated</h1>
            <p className="mt-1.5 text-[15px] text-ink-muted">
              Your new password is active. Sign in with it on the mobile app or the admin dashboard.
            </p>
            <Button className="mt-6 w-full" onClick={() => navigate('/login', { replace: true })}>
              Go to dashboard sign in
            </Button>
          </>
        ) : (
          <>
            <h1 className="text-[28px] font-bold leading-9 tracking-[-0.02em] text-ink">Choose a new password</h1>
            <p className="mt-1.5 text-[15px] text-ink-muted">
              Your reset link signed you in for one password change. Use at least 8 characters.
            </p>

            {recovery.error ? (
              <div className="mt-5">
                <InlineError message={recovery.error} />
              </div>
            ) : null}
            {formError ? (
              <div className="mt-5">
                <InlineError message={formError} />
              </div>
            ) : null}

            {!recovery.error ? (
              <form onSubmit={(event) => void handleSubmit(event)} className="mt-6 flex flex-col gap-4" noValidate>
                <Field label="New password" htmlFor="reset-password" error={passwordError}>
                  <div className="relative">
                    <TextInput
                      id="reset-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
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
                <Field label="Confirm new password" htmlFor="reset-confirm" error={confirmError}>
                  <TextInput
                    id="reset-confirm"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Repeat the new password"
                    value={confirm}
                    onChange={(event) => {
                      setConfirm(event.target.value);
                      if (confirmError) setConfirmError(null);
                    }}
                    error={Boolean(confirmError)}
                    disabled={submitting}
                  />
                </Field>
                <Button type="submit" loading={submitting} className="mt-1 w-full">
                  Update password
                </Button>
              </form>
            ) : null}

            <button
              type="button"
              onClick={() => navigate('/login', { replace: true })}
              className="mt-6 text-[13px] font-semibold text-accent transition-colors hover:text-accent-pressed"
            >
              Back to sign in
            </button>
          </>
        )}
      </div>
    </div>
  );
}
