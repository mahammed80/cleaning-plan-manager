import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AppConfig } from '../config.js';

export const SCAN_PHOTOS_BUCKET = 'scan-photos';

export interface BackendContext {
  config: AppConfig;
  /** Service-role client. Bypasses RLS; only used inside the trusted backend. */
  db: SupabaseClient;
  /** Anon client used for credential flows (sign-in, password reset emails). */
  anon: SupabaseClient;
}

export function createContext(config: AppConfig): BackendContext {
  const options = {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  };
  return {
    config,
    db: createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, options),
    anon: createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY, options),
  };
}
