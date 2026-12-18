import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { loadConfig, type AppConfig } from './config.js';
import { createContext, type BackendContext } from './lib/context.js';
import { registerErrorHandlers } from './plugins/error-handler.js';
import { authRoutes } from './routes/auth.routes.js';
import { reportsRoutes } from './routes/reports.routes.js';
import { roomsRoutes } from './routes/rooms.routes.js';
import { scansRoutes } from './routes/scans.routes.js';
import { staffRoutes } from './routes/staff.routes.js';

export interface BuildAppOptions {
  config?: AppConfig;
  context?: BackendContext;
  logger?: FastifyServerOptions['logger'];
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const config = options.config ?? loadConfig();
  const ctx = options.context ?? createContext(config);
  const logger: FastifyServerOptions['logger'] =
    options.logger ?? (config.NODE_ENV === 'test' ? false : { level: config.NODE_ENV === 'production' ? 'info' : 'info' });

  const app = Fastify({ logger, trustProxy: true, bodyLimit: 1_000_000 });

  await app.register(helmet, { crossOriginResourcePolicy: { policy: 'cross-origin' } });
  await app.register(cors, {
    origin: config.CORS_ORIGIN === '*' ? true : config.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    // Lets the admin dashboard read the export filename from proof downloads.
    exposedHeaders: ['Content-Disposition'],
  });
  await app.register(rateLimit, { global: false });
  await app.register(multipart, {
    limits: { fileSize: config.MAX_PHOTO_BYTES, files: 1, fields: 10, parts: 12 },
  });

  app.decorateRequest('auth', null);
  registerErrorHandlers(app);

  app.get('/health', async () => ({
    status: 'ok',
    service: 'cleaning-plan-backend',
    timezone: config.APP_TIMEZONE,
    time: new Date().toISOString(),
  }));

  authRoutes(app, ctx);
  roomsRoutes(app, ctx);
  scansRoutes(app, ctx);
  reportsRoutes(app, ctx);
  staffRoutes(app, ctx);

  return app;
}
