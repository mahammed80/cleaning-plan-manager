import type { z } from 'zod';
import { AppError } from './errors.js';

export function formatZodError(error: z.ZodError, label = ''): string {
  return error.issues
    .slice(0, 3)
    .map((issue) => {
      const path = [label, ...issue.path.map(String)].filter(Boolean).join('.');
      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join('; ');
}

/** Validates input with Zod and throws a 400 AppError with a readable message on failure. */
export function parseInput<TSchema extends z.ZodType>(
  schema: TSchema,
  data: unknown,
  label: 'body' | 'query' | 'params' | '' = '',
): z.infer<TSchema> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw AppError.badRequest(formatZodError(result.error, label));
  }
  return result.data;
}
