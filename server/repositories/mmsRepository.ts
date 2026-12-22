/**
 * mmsRepository.ts — Unified MMS repository entrypoint.
 *
 * - Production / Netlify (serverless) or whenever SUPABASE_URL +
 *   SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) are configured:
 *   uses SupabaseMmsRepository (45-table relational backend from v1.1.10.7).
 * - Local non-serverless development / preview / unit tests without
 *   Supabase env vars: falls back gracefully to the local JSON store
 *   (data/mms-store.json) so local dev and tests run without external secrets.
 */

import {
  buildEmptyState,
  isServerlessRuntime,
  SupabaseMmsRepository,
  type MmsDatabaseSchema,
} from './supabaseRepository';
import {
  buildDemoSeed,
  mmsRepository as localJsonMmsRepository,
} from './localJsonRepository';

export { buildDemoSeed, buildEmptyState, isServerlessRuntime, SupabaseMmsRepository };
export type { MmsDatabaseSchema };

export function hasSupabaseConfig(): boolean {
  const url = process.env.SUPABASE_URL?.trim();
  const key = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();
  return Boolean(url && key);
}

const useSupabaseBackend = hasSupabaseConfig() || isServerlessRuntime();

if (!useSupabaseBackend && process.env.NODE_ENV !== 'test') {
  console.log(
    '[MMS] SUPABASE_URL / SUPABASE_SECRET_KEY not set in local dev — using local JSON store fallback (data/mms-store.json).',
  );
}

export const mmsRepository: Pick<
  SupabaseMmsRepository,
  | 'getStateVersion'
  | 'ensureHydrated'
  | 'loadLive'
  | 'isTestingMode'
  | 'getTestingModeStatus'
  | 'load'
  | 'withWriteLock'
  | 'setTestingMode'
  | 'resetTestingModeSandbox'
  | 'createBackupFile'
  | 'restoreBackupFile'
  | 'pushRemoteState'
  | 'pullRemoteState'
> = useSupabaseBackend ? new SupabaseMmsRepository() : localJsonMmsRepository;
