/**
 * Builds the two payloads a backup run sends to Apps Script:
 *   1. `state.save`    — full state JSON, chunked at 40,000 chars exactly as
 *                        today (mmsRepository.pushRemoteState), written to
 *                        the `_MMS_State` tab so the Sheet stays restorable
 *                        (import/import.mjs accepts this chunk shape).
 *   2. `sync.snapshot` — human-readable workbook tabs from the existing
 *                        buildWorkbookSnapshotPayload (credential-free),
 *                        plus GoogleSyncLogs + IDCounters tabs (headers
 *                        copied from Code.gs MMS_HEADERS; the existing
 *                        builder does not emit those two tabs, so today
 *                        they go stale on a manual push).
 *
 * Both payloads carry a `backup` marker. Current Code.gs ignores unknown
 * payload fields, so this is safe today and lets a future backup-only
 * Apps Script guard recognise (and restrict) these writes. The chunked
 * state JSON also embeds `_sheetsBackup` provenance; restore tooling
 * ignores unknown top-level keys.
 */
import {
  buildWorkbookSnapshotPayload,
  chunkString,
  type SheetTablePayload,
  type SnapshotSourceData,
} from './googleSheetsSyncAdapter';
import type {
  BackupMarker,
  BuiltBackupPayload,
  SheetsBackupState,
  SheetsBackupTrigger,
} from './types';

/** Same chunk size as today: safely under Sheets' 50,000-char cell limit. */
export const STATE_CHUNK_SIZE = 40000;

/** AuditLogs is already capped at 300 by the existing builder; match it. */
const SYNC_LOG_TAB_CAP = 300;

const ARRAY_COLLECTIONS = [
  'users',
  'students',
  'teachers',
  'staff',
  'courses',
  'subjects',
  'academicSessions',
  'batches',
  'enrollments',
  'teacherAssignments',
  'feeStructures',
  'feeObligations',
  'discounts',
  'payments',
  'financialLedger',
  'lateFines',
  'paymentApplications',
  'fineExemptions',
  'revenueAllocations',
  'teacherSettlements',
  'teacherSalaries',
  'expenses',
  'charityLedger',
  'qrTokens',
  'attendanceSessions',
  'attendanceEvents',
  'googleSyncLogs',
  'auditLogs',
  'admissionInquiries',
] as const;

/**
 * Fills in anything a Supabase-hydrated state might legitimately lack
 * (empty collections, settings fields the snapshot builder reads) so the
 * builder never emits `undefined` cells. Defaults mirror the existing
 * seed in mmsRepository.buildDemoSeed. Does not mutate the input.
 */
export function normalizeStateForBackup(
  state: SheetsBackupState,
): SheetsBackupState {
  const normalized: SheetsBackupState = { ...state };
  for (const key of ARRAY_COLLECTIONS) {
    if (!Array.isArray(normalized[key])) {
      (normalized as Record<string, unknown>)[key] = [];
    }
  }
  const settings = (state.systemSettings ?? {}) as unknown as Record<string, unknown>;
  normalized.systemSettings = {
    institutionNameEn: 'Mentorium: Institute of Excellence',
    institutionNameBn: '',
    currency: 'BDT',
    timezone: 'Asia/Dhaka',
    paymentWindowStartDay: 5,
    paymentWindowEndDay: 15,
    dailyLateFineBdt: 50,
    revenueShareTeacherPct: 66,
    revenueShareMentoriumPct: 33,
    revenueShareCharityPct: 1,
    ...settings,
  } as SheetsBackupState['systemSettings'];
  return normalized;
}

function cell(v: unknown): string | number | boolean {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

/** Headers copied verbatim from Code.gs MMS_HEADERS.GoogleSyncLogs. */
function googleSyncLogsSheet(state: SheetsBackupState): SheetTablePayload {
  const logs = Array.isArray(state.googleSyncLogs)
    ? state.googleSyncLogs.slice(0, SYNC_LOG_TAB_CAP)
    : [];
  return {
    headers: [
      'syncLogId', 'sourceRecordId', 'destination', 'operationType',
      'status', 'attemptCount', 'lastAttemptAt', 'errorCode', 'createdAt',
    ],
    rows: logs.map((l) => [
      cell(l.syncLogId), cell(l.sourceRecordId), cell(l.destination),
      cell(l.operationType), cell(l.status), cell(l.attemptCount),
      cell(l.lastAttemptAt), cell(l.errorCode), cell(l.createdAt),
    ]),
  };
}

/** Headers copied verbatim from Code.gs MMS_HEADERS.IDCounters. */
function idCountersSheet(
  state: SheetsBackupState,
  generatedAt: string,
): SheetTablePayload {
  const counters = state.idCounters ?? {};
  return {
    headers: ['counterName', 'currentValue', 'updatedAt'],
    rows: Object.entries(counters).map(([name, value]) => [
      name.toUpperCase(),
      cell(value),
      generatedAt,
    ]),
  };
}

export interface BuildBackupPayloadOptions {
  trigger: SheetsBackupTrigger;
  /** Injectable for tests; defaults to now. */
  generatedAt?: string;
  /** Injectable for tests; defaults to STATE_CHUNK_SIZE (40,000). */
  chunkSize?: number;
}

export function buildBackupPayload(
  rawState: SheetsBackupState,
  options: BuildBackupPayloadOptions,
): BuiltBackupPayload {
  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const state = normalizeStateForBackup(rawState);
  const stateVersion =
    typeof state.stateVersion === 'number' ? state.stateVersion : 0;
  const marker: BackupMarker = {
    source: 'supabase',
    trigger: options.trigger,
    generatedAt,
    stateVersion,
  };

  const snapshot = buildWorkbookSnapshotPayload(
    state as SnapshotSourceData,
  );
  // Builder stamps wall-clock time; pin it to the run's generatedAt so a
  // retry sends a byte-identical payload (SystemSettings tab timestamps
  // inside the builder remain wall-clock, as today).
  snapshot.generatedAt = generatedAt;
  snapshot.sheets.GoogleSyncLogs = googleSyncLogsSheet(state);
  snapshot.sheets.IDCounters = idCountersSheet(state, generatedAt);
  snapshot.totalRows = Object.values(snapshot.sheets).reduce(
    (sum, s) => sum + s.rows.length,
    0,
  );

  // Full state (every collection, incl. ones with no tab) for restorability.
  // NOTE: like today's _MMS_State, this contains password hashes and
  // guardian phone numbers. The Sheet must stay private; see notes.
  const stateJson = JSON.stringify({ ...state, _sheetsBackup: marker });
  const chunks = chunkString(stateJson, options.chunkSize ?? STATE_CHUNK_SIZE);

  return {
    generatedAt,
    stateVersion,
    snapshot: { ...snapshot, backup: marker },
    stateChunks: { chunks, backup: marker },
    chunkCount: chunks.length,
    stateJsonBytes: new TextEncoder().encode(stateJson).length,
  };
}
