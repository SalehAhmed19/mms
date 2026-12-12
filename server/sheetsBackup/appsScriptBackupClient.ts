/**
 * Minimal Apps Script Web App client for backup writes only.
 *
 * Mirrors the existing server/services/googleAppsScriptClient.ts
 * (strict URL validation, manual redirect handling with a Google-domain
 * allowlist, 25 s timeout, envelope parsing, Drive-URL sanitising), with
 * two differences:
 *   - URL/secret come from SheetsBackupConfig (env APPS_SCRIPT_URL +
 *     SYNC_SECRET, falling back to the existing MMS_APPS_SCRIPT_URL /
 *     MMS_APPS_SCRIPT_SECRET names), not read from process.env here.
 *   - Only the two backup actions are callable. There is deliberately no
 *     `state.load` / `attendance.record` path in this module: after
 *     cutover the Sheet is a write-only backup, never read back as
 *     authoritative.
 */
import {
  isAllowedAppsScriptRedirectUrl,
  isSafeGoogleDriveUrl,
  validateAppsScriptWebAppUrl,
} from './googleSheetsSyncAdapter';
import type { SheetsBackupConfig } from './types';

export type BackupAppsScriptAction = 'state.save' | 'sync.snapshot';

export interface AppsScriptEnvelope<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  error?: { code: string; details?: unknown[] };
}

const REQUEST_TIMEOUT_MS = 25000;
const MAX_REDIRECTS = 3;

export type FetchLike = (
  url: string,
  init: Record<string, unknown>,
) => Promise<{
  status: number;
  ok: boolean;
  headers: { get: (name: string) => string | null };
  text: () => Promise<string>;
}>;

export interface AppsScriptBackupClient {
  invoke<T>(
    action: BackupAppsScriptAction,
    payload: unknown,
  ): Promise<AppsScriptEnvelope<T>>;
}

export function createAppsScriptBackupClient(
  config: SheetsBackupConfig,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
): AppsScriptBackupClient {
  return {
    async invoke<T>(action: BackupAppsScriptAction, payload: unknown) {
      const validation = validateAppsScriptWebAppUrl(config.appsScriptUrl);
      if (!validation.valid || !validation.normalizedUrl) {
        throw new Error(
          validation.error || 'Invalid Google Apps Script Web App URL.',
        );
      }
      if (!config.syncSecret) {
        // Fail closed: the live Apps Script has SYNC_SECRET set, and the
        // backup contains guardian phones + password hashes (_MMS_State).
        throw new Error(
          'SYNC_SECRET is not configured; refusing to send Sheets backup.',
        );
      }

      const bodyJson = JSON.stringify({
        action,
        payload,
        actorName: config.actorName,
        syncSecret: config.syncSecret,
      });

      let currentUrl = validation.normalizedUrl;
      let method: 'POST' | 'GET' = 'POST';
      let response: Awaited<ReturnType<FetchLike>> | null = null;

      for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
        response = await fetchImpl(currentUrl, {
          method,
          headers: {
            Accept: 'application/json',
            ...(method === 'POST'
              ? { 'Content-Type': 'application/json' }
              : {}),
          },
          body: method === 'POST' ? bodyJson : undefined,
          redirect: 'manual',
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const location = response.headers.get('location');
          if (!location) {
            throw new Error(
              'Google Apps Script returned an empty redirect location.',
            );
          }
          const resolvedNext = new URL(location, currentUrl).toString();
          if (!isAllowedAppsScriptRedirectUrl(resolvedNext)) {
            throw new Error(
              'Blocked unexpected redirect outside Google Apps Script domains.',
            );
          }
          currentUrl = resolvedNext;
          if (
            response.status === 301 ||
            response.status === 302 ||
            response.status === 303
          ) {
            method = 'GET';
          }
          continue;
        }
        break;
      }

      if (!response) {
        throw new Error(
          'No response received from Google Apps Script Web App.',
        );
      }
      const text = await response.text();
      if (!response.ok) {
        throw new Error(
          `Google Apps Script returned HTTP ${response.status}. Verify your Web App deployment.`,
        );
      }
      const trimmed = text.trim();
      if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html')) {
        throw new Error(
          'Google returned a sign-in HTML page instead of JSON. In Apps Script -> Deploy -> Manage deployments, set "Execute as: Me" and "Who has access: Anyone".',
        );
      }
      let parsed: AppsScriptEnvelope<T>;
      try {
        parsed = JSON.parse(trimmed) as AppsScriptEnvelope<T>;
      } catch {
        throw new Error(
          'Google Apps Script returned an unreadable response. Ensure the latest Code.gs is deployed.',
        );
      }
      if (!parsed.success) {
        throw new Error(
          parsed.message ||
            parsed.error?.code ||
            'Apps Script rejected the request.',
        );
      }
      if (parsed.data && typeof parsed.data === 'object') {
        const rec = parsed.data as Record<string, unknown>;
        if (
          typeof rec.spreadsheetUrl === 'string' &&
          !isSafeGoogleDriveUrl(rec.spreadsheetUrl)
        ) {
          delete rec.spreadsheetUrl;
        }
        if (
          typeof rec.fileUrl === 'string' &&
          !isSafeGoogleDriveUrl(rec.fileUrl)
        ) {
          delete rec.fileUrl;
        }
      }
      return parsed;
    },
  };
}

/**
 * Reads backup config from env. Primary names per migration decision:
 * APPS_SCRIPT_URL + SYNC_SECRET. Falls back to the names the current
 * system already uses (MMS_APPS_SCRIPT_URL / MMS_APPS_SCRIPT_SECRET) so
 * cutover does not require renaming Netlify env vars.
 * SHEETS_BACKUP_ENABLED must be exactly "true" — default off, so a
 * preview deploy can never overwrite the still-authoritative Sheet
 * before cutover.
 */
export function sheetsBackupConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
  trigger: 'nightly' | 'manual' = 'nightly',
): SheetsBackupConfig {
  return {
    enabled: (env.SHEETS_BACKUP_ENABLED || '').trim() === 'true',
    appsScriptUrl: (
      env.APPS_SCRIPT_URL ||
      env.MMS_APPS_SCRIPT_URL ||
      ''
    ).trim(),
    syncSecret: (env.SYNC_SECRET || env.MMS_APPS_SCRIPT_SECRET || '').trim(),
    actorName:
      (env.SHEETS_BACKUP_ACTOR_NAME || '').trim() ||
      `MMS Supabase Backup (${trigger})`,
  };
}
