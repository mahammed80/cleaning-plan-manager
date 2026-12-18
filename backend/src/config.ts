import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  /** 0.0.0.0 so a phone on the same Wi-Fi can reach the API during development. */
  HOST: z.string().min(1).default('0.0.0.0'),
  SUPABASE_URL: z.url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  /** All "today", time window and overdue logic is evaluated in this timezone. */
  APP_TIMEZONE: z.string().min(1).default('Africa/Cairo'),
  CORS_ORIGIN: z.string().default('*'),
  PASSWORD_RESET_REDIRECT_URL: z.url().default('http://localhost:8080/reset-password'),
  SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(604_800).default(3600),
  MAX_PHOTO_BYTES: z.coerce.number().int().min(1024).max(10_485_760).default(5 * 1024 * 1024),
  /** Offline scans older than this are rejected instead of silently back-filled. */
  MAX_OFFLINE_SCAN_AGE_DAYS: z.coerce.number().int().min(1).max(30).default(7),
});

export type AppConfig = z.infer<typeof envSchema>;

function assertValidTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date());
  } catch {
    throw new Error(`APP_TIMEZONE "${timezone}" is not a valid IANA timezone.`);
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}\nCopy .env.example to .env and fill it in.`);
  }
  assertValidTimezone(parsed.data.APP_TIMEZONE);
  return parsed.data;
}
