import type { FastifyRequest } from 'fastify';
import type { BackendContext } from '../lib/context.js';
import { AppError } from '../lib/errors.js';
import type { AppRole } from '../types.js';

export interface AuthContext {
  userId: string;
  email: string | null;
  /** Role taken from the verified JWT `user_role` claim (injected by the Supabase access-token hook). */
  role: AppRole | null;
  token: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext | null;
  }
}

export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Verifies the Supabase access token: expiry check on the JWT claims plus
 * server-side validation through Supabase Auth (signature, revocation, user).
 */
export function requireAuth(ctx: BackendContext) {
  return async (request: FastifyRequest): Promise<void> => {
    const header = request.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw AppError.unauthorized('Missing bearer token.');
    }
    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      throw AppError.unauthorized('Missing bearer token.');
    }

    const payload = decodeJwtPayload(token);
    if (!payload) {
      throw AppError.unauthorized('Malformed access token.');
    }
    if (typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now()) {
      throw AppError.unauthorized('Session expired. Sign in again.');
    }

    const { data, error } = await ctx.db.auth.getUser(token);
    if (error || !data.user) {
      throw AppError.unauthorized('Invalid access token.');
    }

    const claimedRole = payload.user_role;
    const role: AppRole | null = claimedRole === 'admin' ? 'admin' : claimedRole === 'staff' ? 'staff' : null;

    request.auth = {
      userId: data.user.id,
      email: data.user.email ?? null,
      role,
      token,
    };
  };
}

/** Requires an authenticated user whose verified JWT carries `user_role: admin`. */
export function requireAdmin(ctx: BackendContext) {
  const authenticate = requireAuth(ctx);
  return async (request: FastifyRequest): Promise<void> => {
    await authenticate(request);
    if (request.auth?.role !== 'admin') {
      throw AppError.forbidden('Admin access required. Sign in with an administrator account.');
    }
  };
}
