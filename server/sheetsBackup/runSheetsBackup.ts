/**
 * Orchestrates one Sheets backup run (nightly or manual).
 *
 * Order: `state.save` first, then `sync.snapshot`. Both are idempotent
 * full overwrites (Code.gs clearContents + setValues under LockService),
 * so retrying the whole run once is safe. State-first means the worst
 * partial failure leaves a restorable `_MMS_State` with stale-looking
 * tabs, never fresh tabs with an unrestorable state. (Today's manual
 * push does snapshot-first; the route/response shape is unchanged.)
 *
 * This function NEVER throws and never blocks the main API: failures are
 * logged, turned into a google_sync_logs row for the caller to persist,
 * and returned as { ok: false }.
 */
import crypto from 'node:crypto';
import {
  createAppsScriptBackupClient,
  sheetsBackupConfigFromEnv,
  type AppsScriptBackupClient,
} from './appsScriptBackupClient';
import { buildBackupPayload } from './buildBackupPayload';
import {
  consoleSheetsBackupLogger,
  type AppsScriptSnapshotResult,
  type AppsScriptStateSaveResult,
  type SheetsBackupConfig,
  type SheetsBackupLogRow,
  type SheetsBackupLogger,
  type SheetsBackupResult,
  type SheetsBackupStage,
  type SheetsBackupState,
  type SheetsBackupTrigger,
} from './types';

export interface RunSheetsBackupDeps {
  /** Loads the current state from Supabase (core repository). */
  getState: () => Promise<SheetsBackupState> | SheetsBackupState;
  config?: SheetsBackupConfig;
  client?: AppsScriptBackupClient;
  logger?: SheetsBackupLogger;
  /**
   * Persists the google_sync_logs row (core repository insert into
   * public.google_sync_logs using row.dbRow). Optional: without it the
   * row is only logged/returned. Errors here are swallowed + logged.
   */
  recordLog?: (row: SheetsBackupLogRow) => Promise<void> | void;
  /** Delay before the single retry. Injectable for tests. */
  retryDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
}

const MAX_ATTEMPTS = 2; // initial try + retry once

function dhakaDateString(date: Date): string {
  // en-CA gives YYYY-MM-DD; timeZone pins it to Asia/Dhaka like the app.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function buildLogRow(args: {
  trigger: SheetsBackupTrigger;
  ok: boolean;
  attempts: number;
  generatedAt: string;
  syncedSheets: number;
  totalRows: number;
  chunkCount: number;
  errorCode?: string;
  errorMessage?: string;
}): SheetsBackupLogRow {
  const nowIso = args.generatedAt;
  const summary = args.ok
    ? `Sheets backup (${args.trigger}): ${args.syncedSheets} sheets · ${args.totalRows} rows (+ recovery state, ${args.chunkCount} chunks)`
    : `Sheets backup (${args.trigger}) failed: ${args.errorMessage ?? 'unknown error'}`;
  const log = {
    syncLogId: `SYN-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    sourceRecordId: `SNAP-${dhakaDateString(new Date(nowIso))}`,
    destination: 'FullWorkbook' as const,
    operationType: 'UPDATE' as const,
    status: args.ok ? ('Synced' as const) : ('Failed' as const),
    attemptCount: args.attempts,
    lastAttemptAt: nowIso,
    errorCode: args.ok ? undefined : args.errorCode,
    errorMessage: args.ok ? undefined : args.errorMessage,
    payloadSummary: summary,
    createdAt: nowIso,
  };
  return {
    log,
    dbRow: {
      sync_log_id: log.syncLogId,
      source_record_id: log.sourceRecordId,
      destination: log.destination,
      operation_type: log.operationType,
      status: log.status,
      attempt_count: log.attemptCount,
      last_attempt_at: log.lastAttemptAt,
      error_code: log.errorCode ?? null,
      error_message: log.errorMessage ?? null,
      payload_summary: log.payloadSummary,
      created_at: log.createdAt,
    },
  };
}

/** Coalesces concurrent runs inside one warm function container. */
let inFlight: Promise<SheetsBackupResult> | null = null;

export function runSheetsBackup(
  trigger: SheetsBackupTrigger,
  deps: RunSheetsBackupDeps,
): Promise<SheetsBackupResult> {
  if (inFlight) return inFlight;
  inFlight = runSheetsBackupOnce(trigger, deps).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function runSheetsBackupOnce(
  trigger: SheetsBackupTrigger,
  deps: RunSheetsBackupDeps,
): Promise<SheetsBackupResult> {
  const logger = deps.logger ?? consoleSheetsBackupLogger;
  const now = deps.now ?? (() => new Date());
  const generatedAt = now().toISOString();
  const config =
    deps.config ?? sheetsBackupConfigFromEnv(process.env, trigger);

  const finish = async (
    partial: Omit<SheetsBackupResult, 'logRow' | 'trigger' | 'generatedAt'>,
  ): Promise<SheetsBackupResult> => {
    const logRow = buildLogRow({
      trigger,
      ok: partial.ok,
      attempts: partial.attempts,
      generatedAt,
      syncedSheets: partial.syncedSheets,
      totalRows: partial.totalRows,
      chunkCount: partial.chunkCount,
      errorCode: partial.errorCode,
      errorMessage: partial.errorMessage,
    });
    const result: SheetsBackupResult = {
      ...partial,
      trigger,
      generatedAt,
      logRow,
    };
    if (partial.ok) {
      logger.info('backup complete', {
        trigger,
        syncedSheets: partial.syncedSheets,
        totalRows: partial.totalRows,
        chunkCount: partial.chunkCount,
        attempts: partial.attempts,
        stateVersion: partial.stateVersion,
      });
    } else {
      logger.error('backup failed', {
        trigger,
        stage: partial.stage,
        attempts: partial.attempts,
        errorCode: partial.errorCode,
        errorMessage: partial.errorMessage,
      });
    }
    if (deps.recordLog) {
      try {
        await deps.recordLog(logRow);
      } catch (err) {
        logger.warn('could not persist google_sync_logs row', {
          error: err instanceof Error ? err.message : String(err),
          syncLogId: logRow.log.syncLogId,
        });
      }
    }
    return result;
  };

  const refused = (
    errorCode: string,
    errorMessage: string,
    stateVersion = 0,
  ) =>
    finish({
      ok: false,
      skipped: true,
      stateVersion,
      attempts: 0,
      stage: 'config',
      syncedSheets: 0,
      totalRows: 0,
      chunkCount: 0,
      errorCode,
      errorMessage,
    });

  // --- Guards (no network call is made when any of these trip) ---
  if (!config.enabled) {
    return refused(
      'BACKUP_DISABLED',
      'Sheets backup is disabled (set SHEETS_BACKUP_ENABLED=true only at/after Supabase cutover).',
    );
  }
  if (!config.appsScriptUrl) {
    return refused(
      'BACKUP_NOT_CONFIGURED',
      'No Google Apps Script Web App URL is configured (APPS_SCRIPT_URL).',
    );
  }
  if (!config.syncSecret) {
    return refused(
      'BACKUP_NOT_CONFIGURED',
      'SYNC_SECRET is not configured; refusing to send Sheets backup.',
    );
  }

  let state: SheetsBackupState;
  try {
    state = await deps.getState();
  } catch (err) {
    return finish({
      ok: false,
      skipped: false,
      stateVersion: 0,
      attempts: 0,
      stage: 'build',
      syncedSheets: 0,
      totalRows: 0,
      chunkCount: 0,
      errorCode: 'STATE_LOAD_FAILED',
      errorMessage:
        err instanceof Error ? err.message : 'Could not load MMS state.',
    });
  }

  const settings = (state.systemSettings ?? {}) as unknown as Record<string, unknown>;
  if (settings.demoMode === true || settings.testingModeEnabled === true) {
    return refused(
      'BACKUP_DEMO_MODE',
      'Sheets backup is paused while Demo/Testing Mode is active so sandbox data never overwrites the live spreadsheet.',
      typeof state.stateVersion === 'number' ? state.stateVersion : 0,
    );
  }

  let built;
  try {
    built = buildBackupPayload(state, { trigger, generatedAt });
  } catch (err) {
    return finish({
      ok: false,
      skipped: false,
      stateVersion:
        typeof state.stateVersion === 'number' ? state.stateVersion : 0,
      attempts: 0,
      stage: 'build',
      syncedSheets: 0,
      totalRows: 0,
      chunkCount: 0,
      errorCode: 'BACKUP_BUILD_FAILED',
      errorMessage:
        err instanceof Error ? err.message : 'Could not build backup payload.',
    });
  }

  const client = deps.client ?? createAppsScriptBackupClient(config);
  const sleep =
    deps.sleep ??
    ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const retryDelayMs = deps.retryDelayMs ?? 2000;

  let stage: SheetsBackupStage = 'state.save';
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      stage = 'state.save';
      const stateRes = await client.invoke<AppsScriptStateSaveResult>(
        'state.save',
        built.stateChunks,
      );
      stage = 'sync.snapshot';
      const snapRes = await client.invoke<AppsScriptSnapshotResult>(
        'sync.snapshot',
        built.snapshot,
      );
      const snap = snapRes.data;
      return finish({
        ok: true,
        skipped: false,
        stateVersion: built.stateVersion,
        attempts: attempt,
        stage: 'done',
        syncedSheets:
          snap?.syncedSheets ?? Object.keys(built.snapshot.sheets).length,
        totalRows: snap?.totalRows ?? built.snapshot.totalRows,
        chunkCount: stateRes.data?.chunkCount ?? built.chunkCount,
        syncedAt: snap?.syncedAt,
        stateSavedAt: stateRes.data?.savedAt,
        spreadsheetName: snap?.spreadsheetName ?? stateRes.data?.spreadsheetName,
        spreadsheetUrl: snap?.spreadsheetUrl ?? stateRes.data?.spreadsheetUrl,
        ownerEmail: snap?.ownerEmail ?? stateRes.data?.ownerEmail,
      });
    } catch (err) {
      lastError = err;
      logger.warn('backup attempt failed', {
        trigger,
        attempt,
        stage,
        error: err instanceof Error ? err.message : String(err),
      });
      if (attempt < MAX_ATTEMPTS) await sleep(retryDelayMs);
    }
  }

  return finish({
    ok: false,
    skipped: false,
    stateVersion: built.stateVersion,
    attempts: MAX_ATTEMPTS,
    stage,
    syncedSheets: 0,
    totalRows: built.snapshot.totalRows,
    chunkCount: built.chunkCount,
    errorCode: 'SYNC_PUSH_FAILED',
    errorMessage:
      lastError instanceof Error
        ? lastError.message
        : 'Failed to push workbook snapshot to Google Sheets.',
  });
}
