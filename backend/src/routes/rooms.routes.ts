import type { FastifyInstance } from 'fastify';
import type { BackendContext } from '../lib/context.js';
import {
  createRoomSchema,
  createScheduleSchema,
  idParamsSchema,
  patchRoomSchema,
  patchScheduleSchema,
} from '../lib/schemas.js';
import { parseInput } from '../lib/validation.js';
import { requireAdmin, requireAuth } from '../plugins/auth.js';
import { createRoom, getMyRooms, listRooms, updateRoom } from '../services/rooms.service.js';
import { createSchedule, updateSchedule } from '../services/schedules.service.js';

export function roomsRoutes(app: FastifyInstance, ctx: BackendContext): void {
  const authenticate = requireAuth(ctx);
  const adminOnly = requireAdmin(ctx);

  // ---- Staff ------------------------------------------------------------
  app.get('/rooms/my', { preHandler: authenticate }, async (request, reply) => {
    const result = await getMyRooms(ctx, request.auth!.userId);
    return reply.send(result);
  });

  // ---- Admin ------------------------------------------------------------
  app.get('/rooms', { preHandler: adminOnly }, async (_request, reply) => {
    const rooms = await listRooms(ctx);
    return reply.send({ data: rooms });
  });

  app.post('/rooms', { preHandler: adminOnly }, async (request, reply) => {
    const body = parseInput(createRoomSchema, request.body, 'body');
    const room = await createRoom(ctx, body);
    request.log.info({ roomId: room.id }, 'room created');
    return reply.code(201).send({ room });
  });

  app.patch('/rooms/:id', { preHandler: adminOnly }, async (request, reply) => {
    const { id } = parseInput(idParamsSchema, request.params, 'params');
    const body = parseInput(patchRoomSchema, request.body, 'body');
    const room = await updateRoom(ctx, id, body);
    request.log.info({ roomId: id, qrRegenerated: body.regenerate_qr === true }, 'room updated');
    return reply.send({ room });
  });

  app.post('/rooms/:id/schedules', { preHandler: adminOnly }, async (request, reply) => {
    const { id } = parseInput(idParamsSchema, request.params, 'params');
    const body = parseInput(createScheduleSchema, request.body, 'body');
    const schedule = await createSchedule(ctx, id, body);
    request.log.info({ roomId: id, scheduleId: schedule.id }, 'schedule created');
    return reply.code(201).send({ schedule });
  });

  app.patch('/schedules/:id', { preHandler: adminOnly }, async (request, reply) => {
    const { id } = parseInput(idParamsSchema, request.params, 'params');
    const body = parseInput(patchScheduleSchema, request.body, 'body');
    const schedule = await updateSchedule(ctx, id, body);
    request.log.info({ scheduleId: id }, 'schedule updated');
    return reply.send({ schedule });
  });
}
