import type { FastifyError, FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { AppError, toErrorEnvelope } from '../lib/errors.js';
import { formatZodError } from '../lib/validation.js';

const HTTP_REASON: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  406: 'Not Acceptable',
  408: 'Request Timeout',
  409: 'Conflict',
  413: 'Payload Too Large',
  414: 'URI Too Long',
  415: 'Unsupported Media Type',
  429: 'Too Many Requests',
};

/** Every error response uses the same envelope: { statusCode, error, message }. */
export function registerErrorHandlers(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError | AppError | ZodError, request, reply) => {
    if (error instanceof AppError) {
      return reply
        .code(error.statusCode)
        .send(toErrorEnvelope(error.statusCode, error.error, error.message));
    }

    if (error instanceof ZodError) {
      return reply.code(400).send(toErrorEnvelope(400, 'Bad Request', formatZodError(error)));
    }

    const fastifyError = error as FastifyError;
    const statusCode = typeof fastifyError.statusCode === 'number' ? fastifyError.statusCode : 500;

    if (statusCode >= 400 && statusCode < 500) {
      const reason = HTTP_REASON[statusCode] ?? 'Bad Request';
      let message = fastifyError.message || 'The request could not be processed.';
      if (
        statusCode === 413 ||
        fastifyError.code === 'FST_REQ_FILE_TOO_LARGE' ||
        fastifyError.code === 'FST_ERR_CTP_BODY_TOO_LARGE' ||
        fastifyError.code === 'FST_FILES_LIMIT'
      ) {
        message = 'The uploaded file is too large. Photos must be 5 MB or smaller.';
        return reply.code(413).send(toErrorEnvelope(413, 'Payload Too Large', message));
      }
      if (statusCode === 415) {
        message = 'Unsupported media type. Send JSON or multipart/form-data as documented for this route.';
      }
      if (statusCode === 429) {
        message = 'Too many requests. Please wait a moment and try again.';
      }
      return reply.code(statusCode).send(toErrorEnvelope(statusCode, reason, message));
    }

    request.log.error({ err: fastifyError }, 'Unhandled error');
    return reply
      .code(500)
      .send(toErrorEnvelope(500, 'Internal Server Error', 'Something went wrong on our side. Please try again.'));
  });

  app.setNotFoundHandler((request, reply) => {
    return reply
      .code(404)
      .send(toErrorEnvelope(404, 'Not Found', `Route ${request.method} ${request.url} was not found.`));
  });
}
