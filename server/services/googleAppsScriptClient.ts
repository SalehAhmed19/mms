import {
  isAllowedAppsScriptRedirectUrl,
  isSafeGoogleDriveUrl,
  validateAppsScriptWebAppUrl,
} from '../../src/lib/googleSheetsSync';

export interface AppsScriptResponseEnvelope<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  error?: { code: string; details?: unknown[] };
}

export interface AppsScriptPingData {
  spreadsheetName: string;
  spreadsheetMaskedId: string;
  spreadsheetUrl?: string;
  ownerEmail: string;
  worksheetCount: number;
  secretProtected: boolean;
  timezone: string;
}

export interface AppsScriptSnapshotData {
  spreadsheetName: string;
  spreadsheetUrl?: string;
  ownerEmail: string;
  syncedSheets: number;
  totalRows: number;
  syncedAt: string;
}

export interface AppsScriptBackupData {
  backupId: string;
  fileName: string;
  fileUrl?: string;
  folderName: string;
  ownerEmail: string;
  createdAt: string;
}

const REQUEST_TIMEOUT_MS = 25000;
const MAX_REDIRECTS = 3;

/**
 * Safely invokes a user-deployed Google Apps Script Web App endpoint from the server.
 * Enforces strict host allowlisting on both the initial endpoint and every redirect hop
 * (Google Apps Script POST endpoints respond with a 302 redirect to script.googleusercontent.com).
 */
export async function invokeAppsScript<T>(
  rawWebAppUrl: string,
  action: string,
  payload: unknown,
  actorName: string
): Promise<AppsScriptResponseEnvelope<T>> {
  const validation = validateAppsScriptWebAppUrl(rawWebAppUrl);
  if (!validation.valid || !validation.normalizedUrl) {
    throw new Error(validation.error || 'Invalid Google Apps Script Web App URL.');
  }

  const syncSecret = (process.env.MMS_APPS_SCRIPT_SECRET || '').trim();
  const bodyJson = JSON.stringify({
    action,
    payload,
    actorName,
    ...(syncSecret ? { syncSecret } : {}),
  });

  let currentUrl = validation.normalizedUrl;
  let method: 'POST' | 'GET' = 'POST';
  let response: Response | null = null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    response = await fetch(currentUrl, {
      method,
      headers: {
        Accept: 'application/json',
        ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      },
      body: method === 'POST' ? bodyJson : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error('Google Apps Script returned an empty redirect location.');
      }
      const resolvedNext = new URL(location, currentUrl).toString();
      if (!isAllowedAppsScriptRedirectUrl(resolvedNext)) {
        throw new Error('Blocked unexpected redirect outside Google Apps Script domains.');
      }
      currentUrl = resolvedNext;
      if (response.status === 301 || response.status === 302 || response.status === 303) {
        method = 'GET';
      }
      continue;
    }

    break;
  }

  if (!response) {
    throw new Error('No response received from Google Apps Script Web App.');
  }

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Google Apps Script returned HTTP ${response.status}. Verify your Web App deployment.`);
  }

  const trimmed = text.trim();
  if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html')) {
    throw new Error(
      'Google returned a sign-in HTML page instead of JSON. In Apps Script -> Deploy -> Manage deployments, set "Execute as: Me" and "Who has access: Anyone".'
    );
  }

  let parsed: AppsScriptResponseEnvelope<T>;
  try {
    parsed = JSON.parse(trimmed) as AppsScriptResponseEnvelope<T>;
  } catch {
    throw new Error('Google Apps Script returned an unreadable response. Ensure the latest Code.gs is deployed.');
  }

  if (!parsed.success) {
    throw new Error(parsed.message || parsed.error?.code || 'Apps Script rejected the request.');
  }

  // Sanitize any returned Google Docs/Drive URLs
  if (parsed.data && typeof parsed.data === 'object') {
    const rec = parsed.data as Record<string, unknown>;
    if (typeof rec.spreadsheetUrl === 'string' && !isSafeGoogleDriveUrl(rec.spreadsheetUrl)) {
      delete rec.spreadsheetUrl;
    }
    if (typeof rec.fileUrl === 'string' && !isSafeGoogleDriveUrl(rec.fileUrl)) {
      delete rec.fileUrl;
    }
  }

  return parsed;
}
