import { AppError } from '../lib/errors.js';
import type { BackendContext } from '../lib/context.js';
import type { AuthResultDTO, ProfileRow, SessionDTO, UserDTO } from '../types.js';
import { toUserDTO } from './mappers.js';

export async function getProfileById(ctx: BackendContext, userId: string): Promise<ProfileRow> {
  const { data, error } = await ctx.db.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) {
    throw AppError.internal('Your profile could not be loaded.');
  }
  if (!data) {
    throw AppError.notFound('Profile not found.');
  }
  return data as ProfileRow;
}

function mapSession(session: {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
  expires_in: number;
}): SessionDTO {
  const expiresAt = session.expires_at ?? Math.floor(Date.now() / 1000) + session.expires_in;
  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: expiresAt,
    expires_in: session.expires_in,
    token_type: 'bearer',
  };
}

function isDuplicateEmailError(error: { code?: string; status?: number; message?: string }): boolean {
  const message = (error.message ?? '').toLowerCase();
  return (
    error.code === 'email_exists' ||
    error.code === 'user_already_exists' ||
    message.includes('already been registered') ||
    message.includes('already exists')
  );
}

export async function registerUser(
  ctx: BackendContext,
  input: { name: string; email: string; password: string },
): Promise<AuthResultDTO> {
  const { data, error } = await ctx.db.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    user_metadata: { name: input.name },
  });

  if (error) {
    if (isDuplicateEmailError(error)) {
      throw AppError.conflict('An account with this email already exists. Sign in instead.');
    }
    throw AppError.badRequest(error.message || 'Could not create the account.');
  }
  if (!data.user) {
    throw AppError.internal('Could not create the account.');
  }

  // Sign in immediately so registration returns a usable session.
  const { data: signInData, error: signInError } = await ctx.anon.auth.signInWithPassword({
    email: input.email,
    password: input.password,
  });
  if (signInError || !signInData.session || !signInData.user) {
    throw AppError.internal('Account created, but signing in failed. Try signing in manually.');
  }

  const profile = await getProfileById(ctx, data.user.id);
  return {
    user: toUserDTO(profile),
    session: mapSession(signInData.session),
  };
}

export async function loginUser(
  ctx: BackendContext,
  input: { email: string; password: string },
): Promise<AuthResultDTO> {
  const { data, error } = await ctx.anon.auth.signInWithPassword({
    email: input.email,
    password: input.password,
  });
  if (error || !data.session || !data.user) {
    throw AppError.unauthorized('Invalid email or password.');
  }

  const profile = await getProfileById(ctx, data.user.id);
  return {
    user: toUserDTO(profile),
    session: mapSession(data.session),
  };
}

export async function requestPasswordReset(ctx: BackendContext, email: string): Promise<{ message: string }> {
  const { error } = await ctx.anon.auth.resetPasswordForEmail(email, {
    redirectTo: ctx.config.PASSWORD_RESET_REDIRECT_URL,
  });
  if (error) {
    // Never reveal whether the email exists; log the failure for operators.
    console.warn('[auth] password reset email could not be sent:', error.message);
  }
  return {
    message: 'If an account exists for that email, a password reset link is on its way.',
  };
}

export async function getMe(ctx: BackendContext, userId: string): Promise<UserDTO> {
  const profile = await getProfileById(ctx, userId);
  return toUserDTO(profile);
}

/** Admin listing of cleaning-staff profiles, for schedule assignment. */
export async function listStaff(ctx: BackendContext): Promise<UserDTO[]> {
  const { data, error } = await ctx.db
    .from('profiles')
    .select('*')
    .eq('role', 'staff')
    .order('name', { ascending: true });
  if (error) {
    throw AppError.internal('Could not load staff.');
  }
  return ((data ?? []) as ProfileRow[]).map(toUserDTO);
}
