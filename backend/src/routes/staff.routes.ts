import type { FastifyInstance } from 'fastify';
import type { BackendContext } from '../lib/context.js';
import { requireAdmin } from '../plugins/auth.js';
import { listStaff } from '../services/auth.service.js';

export function staffRoutes(app: FastifyInstance, ctx: BackendContext): void {
  const adminOnly = requireAdmin(ctx);

  // Cleaning-staff accounts the admin dashboard can assign schedules to.
  app.get('/staff', { preHandler: adminOnly }, async (_request, reply) => {
    const staff = await listStaff(ctx);
    return reply.send({ data: staff });
  });
}
