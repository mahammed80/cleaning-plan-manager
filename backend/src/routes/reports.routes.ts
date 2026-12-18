import type { FastifyInstance } from 'fastify';
import type { BackendContext } from '../lib/context.js';
import { renderProofPdf } from '../lib/pdf.js';
import { overdueQuerySchema, proofQuerySchema } from '../lib/schemas.js';
import { parseInput } from '../lib/validation.js';
import { requireAdmin } from '../plugins/auth.js';
import { verifyAuditChain } from '../services/audit.service.js';
import {
  buildProofReport,
  getOverdueReport,
  proofFileName,
  renderProofCsv,
} from '../services/reports.service.js';

export function reportsRoutes(app: FastifyInstance, ctx: BackendContext): void {
  const adminOnly = requireAdmin(ctx);

  app.get('/reports/overdue', { preHandler: adminOnly }, async (request, reply) => {
    const query = parseInput(overdueQuerySchema, request.query, 'query');
    const report = await getOverdueReport(ctx, query);
    return reply.send(report);
  });

  app.get('/reports/proof', { preHandler: adminOnly }, async (request, reply) => {
    const query = parseInput(proofQuerySchema, request.query, 'query');
    const report = await buildProofReport(ctx, {
      room_id: query.room_id,
      staff_id: query.staff_id,
      from: query.from,
      to: query.to,
    });
    const fileName = proofFileName(report, query.format);

    if (query.format === 'csv') {
      const csv = renderProofCsv(report);
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="${fileName}"`)
        .send(csv);
    }

    const pdf = await renderProofPdf(report);
    return reply
      .header('Content-Type', 'application/pdf')
      .header('Content-Disposition', `attachment; filename="${fileName}"`)
      .header('Content-Length', String(pdf.length))
      .send(pdf);
  });

  app.get('/audit/verify', { preHandler: adminOnly }, async (_request, reply) => {
    const result = await verifyAuditChain(ctx);
    return reply.send(result);
  });
}
