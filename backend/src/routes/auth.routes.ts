import type { FastifyInstance } from 'fastify';
import type { BackendContext } from '../lib/context.js';
import { forgotPasswordSchema, loginSchema, registerSchema } from '../lib/schemas.js';
import { parseInput } from '../lib/validation.js';
import { requireAuth } from '../plugins/auth.js';
import { getMe, loginUser, registerUser, requestPasswordReset } from '../services/auth.service.js';

/** Tighter limit on credential endpoints to slow down brute-force attempts. */
const authRateLimit = { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } } as const;

export function authRoutes(app: FastifyInstance, ctx: BackendContext): void {
  const authenticate = requireAuth(ctx);

  app.post('/auth/register', authRateLimit, async (request, reply) => {
    const body = parseInput(registerSchema, request.body, 'body');
    const result = await registerUser(ctx, body);
    request.log.info({ userId: result.user.id }, 'user registered');
    return reply.code(201).send(result);
  });

  app.post('/auth/login', authRateLimit, async (request, reply) => {
    const body = parseInput(loginSchema, request.body, 'body');
    const result = await loginUser(ctx, body);
    const tokenPayload = JSON.parse(Buffer.from(result.session.access_token.split('.')[1] ?? '', 'base64url').toString('utf8')) as {
      user_role?: string;
    };
    if (tokenPayload.user_role === undefined) {
      request.log.warn(
        'Access token has no user_role claim. Enable the Supabase custom access token hook (public.custom_access_token_hook).',
      );
    }
    return reply.send(result);
  });

  app.post('/auth/forgot-password', authRateLimit, async (request, reply) => {
    const body = parseInput(forgotPasswordSchema, request.body, 'body');
    const result = await requestPasswordReset(ctx, body.email);
    return reply.send(result);
  });

  app.get('/auth/me', { preHandler: authenticate }, async (request, reply) => {
    const user = await getMe(ctx, request.auth!.userId);
    return reply.send({ user });
  });
}
