/**
 * Types for the Supabase -> Google Sheets nightly backup.
 *
 * Final-repo layout note: this folder is `server/sheetsBackup/` in the MMS
 * repo, so `../../src/...` resolves to the repo's `src/` (same depth as the
 * existing `server/services/googleAppsScriptClient.ts`).
 */
import type { GoogleSyncLog } from '../../src/types/mms';
import type {
  SnapshotSourceData,
  WorkbookSnapshotPayload,
} from './googleSheetsSyncAdapter';

/**
 * The state object the backup is built from. Structurally this is the
 * existing `MmsDatabaseSchema` (server/repositories/mmsRepository.ts):
 * every collection `buildWorkbookSnapshotPayload` needs, plus the extra
 * collections that only travel inside the `_MMS_State` chunks (nfcCards,
 * exams, studentAccounts, ...). We deliberately do NOT import
 * `MmsDatabaseSchema` itself so this module stays decoupled from the
 * repository implementation the core-backend worker is rewriting; any
 * object with this shape (e.g. `mmsRepository.load()`) satisfies it.
 */
export interface SheetsBackupState extends SnapshotSourceData {
  version?: number;
  stateVersion?: number;
  bootstrapped?: boolean;
  idCounters?: Record<string, number>;
  [key: string]: unknown;
}

export type SheetsBackupTrigger = 'nightly' | 'manual';

export interface SheetsBackupConfig {
  /** Master switch. Default OFF; only enable at/after Supabase cutover. */
  enabled: boolean;
  /** Apps Script Web App /exec URL (env APPS_SCRIPT_URL). */
  appsScriptUrl: string;
  /** Shared secret (env SYNC_SECRET). Required; backup fails closed. */
  syncSecret: string;
  /** actorName sent to Apps Script (shows in its AuditLogs tab). */
  actorName: string;
}

export interface BackupMarker {
  source: 'supabase';
  trigger: SheetsBackupTrigger;
  generatedAt: string;
  stateVersion: number;
}

export interface BuiltBackupPayload {
  generatedAt: string;
  stateVersion: number;
  /** Workbook tabs payload for Apps Script action `sync.snapshot`. */
  snapshot: WorkbookSnapshotPayload & { backup: BackupMarker };
  /** Chunked full-state payload for Apps Script action `state.save`. */
  stateChunks: { chunks: string[]; backup: BackupMarker };
  chunkCount: number;
  stateJsonBytes: number;
}

/** Data Apps Script returns for `sync.snapshot` (see Code.gs writeSnapshot). */
export interface AppsScriptSnapshotResult {
  spreadsheetName: string;
  spreadsheetUrl?: string;
  ownerEmail: string;
  syncedSheets: number;
  totalRows: number;
  syncedAt: string;
}

/** Data Apps Script returns for `state.save` (see Code.gs StateStoreService_). */
export interface AppsScriptStateSaveResult {
  savedAt: string;
  chunkCount: number;
  spreadsheetName: string;
  spreadsheetUrl?: string;
  ownerEmail: string;
}

/**
 * One `google_sync_logs` row describing a backup run, in both shapes:
 * `log` is the app-level GoogleSyncLog (status UI / state object),
 * `dbRow` is the snake_case row for public.google_sync_logs
 * (01-schema.sql) ready for the core repository to insert.
 */
export interface SheetsBackupLogRow {
  log: GoogleSyncLog;
  dbRow: {
    sync_log_id: string;
    source_record_id: string;
    destination: string;
    operation_type: string;
    status: string;
    attempt_count: number;
    last_attempt_at: string;
    error_code: string | null;
    error_message: string | null;
    payload_summary: string;
    created_at: string;
  };
}

export type SheetsBackupStage =
  | 'config'
  | 'build'
  | 'state.save'
  | 'sync.snapshot'
  | 'done';

export interface SheetsBackupResult {
  ok: boolean;
  /** True when the run was refused before any network call (disabled/demo). */
  skipped: boolean;
  trigger: SheetsBackupTrigger;
  generatedAt: string;
  stateVersion: number;
  attempts: number;
  stage: SheetsBackupStage;
  syncedSheets: number;
  totalRows: number;
  chunkCount: number;
  syncedAt?: string;
  stateSavedAt?: string;
  spreadsheetName?: string;
  spreadsheetUrl?: string;
  ownerEmail?: string;
  errorCode?: string;
  errorMessage?: string;
  logRow: SheetsBackupLogRow;
}

export interface SheetsBackupLogger {
  info: (message: string, meta?: Record<string, unknown>) => void;
  warn: (message: string, meta?: Record<string, unknown>) => void;
  error: (message: string, meta?: Record<string, unknown>) => void;
}

export const consoleSheetsBackupLogger: SheetsBackupLogger = {
  info: (message, meta) =>
    console.log(`[sheets-backup] ${message}`, meta ?? ''),
  warn: (message, meta) =>
    console.warn(`[sheets-backup] ${message}`, meta ?? ''),
  error: (message, meta) =>
    console.error(`[sheets-backup] ${message}`, meta ?? ''),
};
