import type { FastifyInstance } from 'fastify';
import type { BackendContext } from '../lib/context.js';
import { AppError } from '../lib/errors.js';
import {
  adminScansQuerySchema,
  myScansQuerySchema,
  scanIdParamsSchema,
  syncScansSchema,
} from '../lib/schemas.js';
import { parseInput } from '../lib/validation.js';
import { requireAdmin, requireAuth } from '../plugins/auth.js';
import {
  confirmScanFromBody,
  getAdminScans,
  getMyScans,
  syncScans,
  uploadScanPhoto,
  type ScanActor,
} from '../services/scans.service.js';

function actorFromRequest(request: { auth: { userId: string; role: 'staff' | 'admin' | null } | null }): ScanActor {
  if (!request.auth) throw AppError.unauthorized();
  return { userId: request.auth.userId, role: request.auth.role };
}

export function scansRoutes(app: FastifyInstance, ctx: BackendContext): void {
  const authenticate = requireAuth(ctx);
  const adminOnly = requireAdmin(ctx);

  // Confirm one cleaning by QR token (idempotent on scan_id).
  app.post('/scans', { preHandler: authenticate }, async (request, reply) => {
    const actor = actorFromRequest(request);
    const outcome = await confirmScanFromBody(ctx, actor, request.body);
    request.log.info({ scanId: outcome.scan.id, status: outcome.status, roomId: outcome.scan.room_id }, 'scan confirmed');
    return reply.code(outcome.status === 'created' ? 201 : 200).send({
      scan: outcome.scan,
      duplicate: outcome.status === 'duplicate',
    });
  });

  // Batch-sync an offline queue.
  app.post('/scans/sync', { preHandler: authenticate }, async (request, reply) => {
    const actor = actorFromRequest(request);
    const body = parseInput(syncScansSchema, request.body, 'body');
    const result = await syncScans(ctx, actor, body.scans);
    request.log.info(result.summary, 'offline queue synced');
    return reply.send(result);
  });

  // Upload a proof photo for one of the caller's scans.
  app.post('/scans/:id/photo', { preHandler: authenticate }, async (request, reply) => {
    const { id } = parseInput(scanIdParamsSchema, request.params, 'params');
    const actor = actorFromRequest(request);

    if (!request.isMultipart()) {
      throw AppError.badRequest('Send the photo as multipart/form-data using the "photo" field.');
    }

    let part;
    try {
      part = await request.file();
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode;
      if (statusCode === 413) {
        throw AppError.payloadTooLarge('The photo is too large. Photos must be 5 MB or smaller.');
      }
      throw error;
    }
    if (!part) {
      throw AppError.badRequest('Attach a photo using the "photo" field.');
    }
    if (part.fieldname !== 'photo') {
      throw AppError.badRequest('Attach the photo using the field name "photo".');
    }

    let buffer: Buffer;
    try {
      buffer = await part.toBuffer();
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode;
      if (statusCode === 413 || (error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') {
        throw AppError.payloadTooLarge('The photo is too large. Photos must be 5 MB or smaller.');
      }
      throw error;
    }

    const result = await uploadScanPhoto(ctx, actor, id, { buffer, mimetype: part.mimetype });
    return reply.code(200).send(result);
  });

  // Current staff's scan history (paginated).
  app.get('/scans/my', { preHandler: authenticate }, async (request, reply) => {
    const query = parseInput(myScansQuerySchema, request.query, 'query');
    const result = await getMyScans(ctx, request.auth!.userId, query);
    return reply.send(result);
  });

  // Admin proof trail with filters.
  app.get('/scans', { preHandler: adminOnly }, async (request, reply) => {
    const query = parseInput(adminScansQuerySchema, request.query, 'query');
    const result = await getAdminScans(ctx, query);
    return reply.send(result);
  });
}
