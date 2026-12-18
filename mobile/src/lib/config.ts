/**
 * Base URL of the Fastify backend. Set EXPO_PUBLIC_API_URL in mobile/.env to
 * your computer's LAN address (for example http://192.168.1.20:3000) so the
 * Expo Go app on your phone can reach it.
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000').replace(/\/+$/, '');

export const REQUEST_TIMEOUT_MS = 15_000;
export const UPLOAD_TIMEOUT_MS = 60_000;

/** Prefix baked into every room QR card. */
export const QR_PAYLOAD_PREFIX = 'ok:room:v1:';

/** Default checklist offered after scanning a room. Every item is optional. */
export const DEFAULT_CHECKLIST = [
  'Surfaces dusted and wiped',
  'Floors swept and mopped',
  'Restroom sanitised',
  'Trash emptied',
  'Supplies restocked',
] as const;

export const HISTORY_PAGE_SIZE = 20;
