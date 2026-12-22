/**
 * supabaseRepository.ts — Phase A Supabase-backed MMS repository.
 *
 * Drop-in replacement for server/repositories/mmsRepository.ts (the Google
 * Sheets blob repository): same exported names and method signatures, so
 * mmsService.ts / apiRouter.ts / authService.ts / netlify/functions/api.ts
 * need no changes beyond the import path. Business logic still mutates an
 * in-memory MmsDatabaseSchema; only hydrate/persist changed:
 *
 *   hydrate : SELECT all 45 tables (sort_order order for the 8 reorderable
 *             collections) -> rowsToState()
 *   persist : diff by primary key against the last hydrated/persisted
 *             rows; DELETE removed rows (reverse FK order), UPSERT
 *             changed/new rows only (FK order, mms_meta last).
 *
 * Decisions honoured (Saleh, 2026-12-12): permanent IDs (reorder changes
 * sort_order only); Supabase primary, Sheets nightly backup, no dual-write
 * (push/pullRemoteState below are therefore explicit no-op/throw stubs —
 * the Sheets backup worker owns that path now).
 *
 * Overlay assumption: this file sits at server/repositories/ in the app
 * tree, hence ../../src/... imports. See CORE-NOTES.md for every
 * behavioural difference from the blob repository.
 */
import type {
  AcademicSession, AdmissionInquiry, AttendanceEvent, AttendanceSession,
  AuditLog, BackupRecord, Batch, CharityLedgerEntry, ClassRoutineSlot,
  Course, DiscountRecord, Enrollment, ExamRecord, ExamScore, ExpenseRecord,
  FeeObligation, FeeStructure, FinancialLedgerEntry, FineExemption,
  GoogleSyncLog, LateFineRecord, NfcCardBinding, NfcPairingRequest, Payment,
  PaymentApplication, QRToken, RevenueAllocation, StaffMember, Student,
  StudentPaymentRequest, StudentPortalAccount, Subject, SystemSettings,
  Teacher, TeacherAssignment, TeacherSalaryRecord, TeacherSettlement,
  UserRecord, WebsiteSettings,
} from '../../src/types/mms';
import { normalizeWebsiteSettings } from '../../src/lib/publicWebsite';
import { cloneDatabaseForTestingMode } from '../../src/lib/testingMode';
import type { QuizLeaderboardEntry } from '../../src/lib/academicQuizEngine';
import type { ExamHubStoreData } from '../../src/types/examHub';
import {
  createSupabaseClient,
  type SupabaseClient,
  type SupabaseClientOptions,
} from './supabaseClient';
import {
  diffRows,
  orderClauseFor,
  PRIMARY_KEYS,
  rowsToState,
  stateToRows,
  TABLE_ORDER,
  type MmsStateLike,
  type RowsByTable,
} from './stateMapping';

export function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.NETLIFY ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.LAMBDA_TASK_ROOT
  );
}

/** Identical shape to the blob repository's schema (frontend contract). */
export interface MmsDatabaseSchema {
  version: number;
  stateVersion?: number;
  bootstrapped: boolean;
  users: UserRecord[];
  students: Student[];
  teachers: Teacher[];
  staff: StaffMember[];
  courses: Course[];
  subjects: Subject[];
  academicSessions: AcademicSession[];
  batches: Batch[];
  enrollments: Enrollment[];
  teacherAssignments: TeacherAssignment[];
  feeStructures: FeeStructure[];
  discounts: DiscountRecord[];
  feeObligations: FeeObligation[];
  payments: Payment[];
  financialLedger: FinancialLedgerEntry[];
  lateFines: LateFineRecord[];
  paymentApplications: PaymentApplication[];
  fineExemptions: FineExemption[];
  revenueAllocations: RevenueAllocation[];
  teacherSettlements: TeacherSettlement[];
  teacherSalaries: TeacherSalaryRecord[];
  charityLedger: CharityLedgerEntry[];
  expenses: ExpenseRecord[];
  qrTokens: QRToken[];
  nfcCards?: NfcCardBinding[];
  nfcPairingRequests?: NfcPairingRequest[];
  attendanceSessions: AttendanceSession[];
  attendanceEvents: AttendanceEvent[];
  googleSyncLogs: GoogleSyncLog[];
  exams: ExamRecord[];
  examScores: ExamScore[];
  classRoutines: ClassRoutineSlot[];
  studentAccounts: StudentPortalAccount[];
  studentPaymentRequests: StudentPaymentRequest[];
  idCounters: {
    student: number;
    teacher: number;
    staff: number;
    payment: number;
    obligation: number;
  };
  auditLogs: AuditLog[];
  systemSettings: SystemSettings;
  websiteSettings: WebsiteSettings;
  admissionInquiries: AdmissionInquiry[];
  quizLeaderboard?: QuizLeaderboardEntry[];
  publicVisitorHashes?: string[];
  examHubData?: ExamHubStoreData;
  backups: BackupRecord[];
}

/**
 * Empty state skeleton (fresh/unimported database). The blob repository's
 * buildDemoSeed() fabricated demo records; against a real database that
 * would be dangerous, so the seed is now empty collections + defaults.
 * Nothing in mmsService/apiRouter imports buildDemoSeed (verified by grep).
 */
export function buildEmptyState(): MmsDatabaseSchema {
  return {
    version: 1,
    stateVersion: 0,
    bootstrapped: false,
    users: [], students: [], teachers: [], staff: [], courses: [],
    subjects: [], academicSessions: [], batches: [], enrollments: [],
    teacherAssignments: [], feeStructures: [], discounts: [],
    feeObligations: [], payments: [], financialLedger: [], lateFines: [],
    paymentApplications: [], fineExemptions: [], revenueAllocations: [],
    teacherSettlements: [], teacherSalaries: [], charityLedger: [],
    expenses: [], qrTokens: [], nfcCards: [], nfcPairingRequests: [],
    attendanceSessions: [], attendanceEvents: [], googleSyncLogs: [],
    exams: [], examScores: [], classRoutines: [], studentAccounts: [],
    studentPaymentRequests: [],
    idCounters: { student: 0, teacher: 0, staff: 0, payment: 0, obligation: 0 },
    auditLogs: [],
    systemSettings: {} as SystemSettings,
    websiteSettings: normalizeWebsiteSettings(undefined, { includeDefaultOffers: false }),
    admissionInquiries: [], quizLeaderboard: [], publicVisitorHashes: [],
    backups: [],
  };
}

/** @deprecated Kept only for export-surface parity; returns empty state. */
export function buildDemoSeed(): MmsDatabaseSchema {
  return buildEmptyState();
}

interface RemoteStateSaveData {
  savedAt: string;
  chunkCount: number;
  spreadsheetName?: string;
  spreadsheetUrl?: string;
  ownerEmail?: string;
}

const HYDRATE_CONCURRENCY = 8;

export class SupabaseMmsRepository {
  private db: MmsDatabaseSchema | null = null;
  private testDb: MmsDatabaseSchema | null = null;
  private writeQueue: Promise<void> = Promise.resolve();
  private hydrationPromise: Promise<void> | null = null;
  private hydrated = false;
  private lastLoadAt = 0;
  /** Rows as last read from / written to Supabase — the diff baseline. */
  private baselineRows: RowsByTable | null = null;
  /** state_version corresponding to baselineRows (optimistic guard). */
  private baselineVersion = 0;
  private client: SupabaseClient | null = null;
  private readonly clientOptions?: SupabaseClientOptions;

  constructor(clientOptions?: SupabaseClientOptions) {
    this.clientOptions = clientOptions;
  }

  private supabase(): SupabaseClient {
    // Lazy: importing this module must not require env vars (build time).
    this.client ??= createSupabaseClient(this.clientOptions);
    return this.client;
  }

  public getStateVersion(): number {
    return this.load().stateVersion ?? 0;
  }

  // -------------------------------------------------------------------------
  // Hydrate
  // -------------------------------------------------------------------------
  private async fetchAllRows(): Promise<RowsByTable> {
    const client = this.supabase();
    const rows: RowsByTable = {};
    for (let i = 0; i < TABLE_ORDER.length; i += HYDRATE_CONCURRENCY) {
      const batch = TABLE_ORDER.slice(i, i + HYDRATE_CONCURRENCY);
      const results = await Promise.all(
        batch.map((table) => client.selectAll(table, orderClauseFor(table))),
      );
      batch.forEach((table, j) => { rows[table] = results[j]; });
    }
    return rows;
  }

  private applyRows(rows: RowsByTable): void {
    const state = rowsToState(rows) as unknown as MmsDatabaseSchema;
    // Fresh database (schema created, import not run yet): settings rows
    // may be absent. Fall back to empty-state defaults, never demo data.
    const empty = buildEmptyState();
    if (!state.systemSettings || Object.keys(state.systemSettings).length === 0) {
      state.systemSettings = empty.systemSettings;
    }
    state.websiteSettings = normalizeWebsiteSettings(state.websiteSettings, {
      includeDefaultOffers: Boolean(state.systemSettings?.demoMode),
    });
    this.db = state;
    // Baseline MUST be the normalised round-trip of the hydrated state,
    // not the raw DB rows: PostgREST returns timestamptz as
    // '2026-12-12T10:00:00+00:00' while stateToRows emits '...Z', so a raw
    // baseline makes ~every row look changed and the first persist
    // (login) upserts thousands of rows -> Netlify 10s timeout -> 502.
    this.baselineRows = stateToRows(state as unknown as MmsStateLike);
    this.baselineVersion = state.stateVersion ?? 0;
    this.hydrated = true;
    this.lastLoadAt = Date.now();
  }

  /**
   * Same contract as the blob repository: refresh when forced, when the
   * caller's minVersion exceeds the cache, or when the cache is stale
   * (4s serverless / 15s local). Coalesces concurrent refreshes; forced
   * callers wait for an in-flight refresh then read again.
   *
   * Difference: with no cache yet, a failed hydrate THROWS instead of
   * falling back to a demo seed — serving fabricated data against the
   * real database would be worse than a 502. With a cache, a failed
   * refresh warns and keeps serving it (mirrors blob behaviour).
   */
  public async ensureHydrated(options?: {
    force?: boolean;
    minVersion?: number;
    allowDuringTestingMode?: boolean;
  }): Promise<void> {
    if (this.db && this.isTestingMode() && !options?.allowDuringTestingMode) {
      return;
    }
    const force = Boolean(options?.force);
    const minVersion = typeof options?.minVersion === 'number' && options.minVersion > 0
      ? options.minVersion : 0;
    const currentVersion = this.db?.stateVersion ?? 0;
    const staleThresholdMs = isServerlessRuntime() ? 4000 : 15000;
    const isStale = !this.hydrated
      || minVersion > currentVersion
      || Date.now() - this.lastLoadAt > staleThresholdMs;

    if (!force && this.hydrated && !isStale) return;

    if (this.hydrationPromise) {
      await this.hydrationPromise;
      if (!force && minVersion <= (this.db?.stateVersion ?? 0)) return;
    }

    const runRefresh = (async () => {
      try {
        this.applyRows(await this.fetchAllRows());
      } catch (err) {
        if (!this.hydrated) throw err;
        console.warn(
          '[MMS] Supabase hydration refresh skipped, serving cache:',
          err instanceof Error ? err.message : String(err),
        );
      }
    })();

    this.hydrationPromise = runRefresh;
    try {
      await runRefresh;
    } finally {
      if (this.hydrationPromise === runRefresh) this.hydrationPromise = null;
    }
  }

  // -------------------------------------------------------------------------
  // Synchronous accessors (middleware hydrates before routing, as today)
  // -------------------------------------------------------------------------
  public loadLive(): MmsDatabaseSchema {
    if (!this.db) {
      throw new Error(
        'MMS repository is not hydrated yet. Call ensureHydrated() before load()/loadLive() ' +
        '(the Netlify API middleware already does this per request).',
      );
    }
    return this.db;
  }

  public isTestingMode(): boolean {
    return this.loadLive().systemSettings.testingModeEnabled === true;
  }

  public getTestingModeStatus(): {
    enabled: boolean;
    activatedAt?: string;
    liveStudentCount: number;
    sandboxStudentCount: number;
  } {
    const live = this.loadLive();
    const enabled = live.systemSettings.testingModeEnabled === true;
    const active = enabled ? this.load() : live;
    return {
      enabled,
      activatedAt: live.systemSettings.testingModeActivatedAt,
      liveStudentCount: live.students.length,
      sandboxStudentCount: enabled ? active.students.length : 0,
    };
  }

  public load(): MmsDatabaseSchema {
    const live = this.loadLive();
    if (live.systemSettings.testingModeEnabled !== true) return live;
    if (!this.testDb) {
      this.testDb = cloneDatabaseForTestingMode(
        live,
        live.systemSettings.testingModeActivatedAt || new Date().toISOString(),
      );
    }
    // Keep auth accounts synced with live so toggling never breaks sessions.
    this.testDb.users = live.users;
    this.testDb.bootstrapped = live.bootstrapped;
    return this.testDb;
  }

  // -------------------------------------------------------------------------
  // Persist: dirty-diff only, stateVersion-guarded
  // -------------------------------------------------------------------------
  /**
   * Writes only what changed since baselineRows. Caller must hold the
   * write queue. Throws a 409 CONFLICT_ERROR if another writer advanced
   * mms_meta.state_version since our baseline (stale-snapshot guard);
   * the caller then rehydrates. Note Phase A limit: PostgREST calls are
   * not one transaction — a crash mid-persist can leave a partial write,
   * which the next hydrate + version guard surfaces instead of hiding.
   * Phase B moves hot paths to transactional SQL/RPC.
   */
  private async persistDirty(): Promise<void> {
    if (!this.db || !this.baselineRows) return;
    const nextRows = stateToRows(this.db as unknown as MmsStateLike);
    const diff = diffRows(this.baselineRows, nextRows);
    if (diff.isEmpty) return;

    const client = this.supabase();
    const meta = await client.select<{ value: string }>(
      'mms_meta', 'select=value&key=eq.state_version',
    );
    const remoteVersion = meta.length ? Number(meta[0].value) : 0;
    if (remoteVersion !== this.baselineVersion) {
      throw Object.assign(
        new Error(
          `MMS state changed underneath this request (expected stateVersion ` +
          `${this.baselineVersion}, database is at ${remoteVersion}). Retry the request.`,
        ),
        { code: 'CONFLICT_ERROR', status: 409 },
      );
    }

    for (const table of [...TABLE_ORDER].reverse()) {
      const ids = diff.deletes[table];
      if (ids?.length) await client.deleteByIds(table, PRIMARY_KEYS[table], ids);
    }
    for (const table of TABLE_ORDER) {
      const rows = diff.upserts[table];
      if (rows?.length) await client.upsert(table, rows, PRIMARY_KEYS[table]);
    }
    this.baselineRows = nextRows;
    this.baselineVersion = this.db.stateVersion ?? this.baselineVersion;
    this.lastLoadAt = Date.now();
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const prev = this.writeQueue;
    this.writeQueue = new Promise<void>((res) => { release = res; });
    return (async () => {
      await prev;
      try {
        return await fn();
      } finally {
        release();
      }
    })();
  }

  /**
   * Serialized write lock, same contract as the blob repository.
   * Testing Mode writes touch ONLY the in-memory sandbox. Live writes
   * refresh first if the cache is older than 15s, mutate, bump
   * stateVersion, then persist the dirty diff.
   * options.skipSheetTables / skipRemoteRefresh are accepted for signature
   * parity and ignored: there is no per-write Sheets sync anymore
   * (nightly backup instead, no dual-write).
   */
  public async withWriteLock<T>(
    fn: (db: MmsDatabaseSchema) => T | Promise<T>,
    options?: { skipSheetTables?: boolean; skipRemoteRefresh?: boolean },
  ): Promise<T> {
    void options;
    return this.enqueue(async () => {
      if (this.isTestingMode()) {
        const sandboxDb = this.load();
        const result = await fn(sandboxDb);
        sandboxDb.stateVersion = (sandboxDb.stateVersion ?? 0) + 1;
        return result;
      }

      if (!options?.skipRemoteRefresh && Date.now() - this.lastLoadAt > 15000) {
        await this.ensureHydrated({ force: true });
      }

      const db = this.loadLive();
      let result: T;
      try {
        result = await fn(db);
      } catch (err) {
        // Discard partial in-memory mutations (blob repo kept them in its
        // cache; resyncing from the DB is strictly safer).
        await this.ensureHydrated({ force: true }).catch(() => undefined);
        throw err;
      }
      db.stateVersion = (db.stateVersion ?? 0) + 1;
      try {
        await this.persistDirty();
      } catch (err) {
        await this.ensureHydrated({ force: true }).catch(() => undefined);
        throw err;
      }
      return result;
    });
  }

  // -------------------------------------------------------------------------
  // Testing Mode. Sandbox is IN-MEMORY ONLY (blob repo persisted it to
  // mms-test-store.json): on serverless it resets on cold start, and the
  // live testingMode flag in system_settings is what survives. Sandbox
  // data can never reach Supabase tables — by construction, not by flag.
  // -------------------------------------------------------------------------
  public async setTestingMode(
    enabled: boolean,
    actorName: string,
  ): Promise<{
    enabled: boolean;
    activatedAt?: string;
    liveStudentCount: number;
    sandboxStudentCount: number;
  }> {
    void actorName;
    return this.enqueue(async () => {
      const live = this.loadLive();
      const nowIso = new Date().toISOString();
      if (enabled) {
        live.systemSettings.testingModeEnabled = true;
        live.systemSettings.testingModeActivatedAt = nowIso;
        live.stateVersion = (live.stateVersion ?? 0) + 1;
        await this.persistDirty();
        this.testDb = cloneDatabaseForTestingMode(live, nowIso);
        this.testDb.users = live.users;
        this.testDb.bootstrapped = live.bootstrapped;
      } else {
        live.systemSettings.testingModeEnabled = false;
        live.systemSettings.testingModeActivatedAt = undefined;
        live.stateVersion = (live.stateVersion ?? 0) + 1;
        this.testDb = null;
        await this.persistDirty();
      }
      return {
        enabled,
        activatedAt: live.systemSettings.testingModeActivatedAt,
        liveStudentCount: live.students.length,
        sandboxStudentCount: enabled && this.testDb ? this.testDb.students.length : 0,
      };
    });
  }

  public async resetTestingModeSandbox(): Promise<{
    enabled: boolean;
    activatedAt?: string;
    liveStudentCount: number;
    sandboxStudentCount: number;
  }> {
    return this.enqueue(async () => {
      const live = this.loadLive();
      if (live.systemSettings.testingModeEnabled !== true) {
        throw Object.assign(new Error('Testing Mode is not currently active.'), {
          code: 'CONFLICT_ERROR',
          status: 409,
        });
      }
      const nowIso = new Date().toISOString();
      live.systemSettings.testingModeActivatedAt = nowIso;
      await this.persistDirty();
      this.testDb = cloneDatabaseForTestingMode(live, nowIso);
      this.testDb.users = live.users;
      this.testDb.bootstrapped = live.bootstrapped;
      return {
        enabled: true,
        activatedAt: nowIso,
        liveStudentCount: live.students.length,
        sandboxStudentCount: this.testDb.students.length,
      };
    });
  }

  // -------------------------------------------------------------------------
  // Backups. No local files on serverless: a backup record is written to
  // the backups table (the actual data safety net is Supabase + the
  // nightly Sheets backup + import/export tooling). Signature stays
  // synchronous for caller parity; persistence is queued on the write
  // queue and the diff is computed when it runs, so an audit entry the
  // caller adds right after is included.
  // -------------------------------------------------------------------------
  public createBackupFile(createdBy: string): BackupRecord {
    const db = this.load();
    const backupId = `BKP-${Date.now()}`;
    const record: BackupRecord = {
      backupId,
      timestamp: new Date().toISOString(),
      source: 'Supabase (Phase A repository)',
      fileName: `mms-backup-${backupId}.json`,
      recordCount:
        db.students.length + db.teachers.length + db.feeObligations.length +
        db.payments.length + db.attendanceSessions.length,
      status: 'Created',
      verificationResult:
        `Recorded against live Supabase state (${db.students.length} students, ` +
        `${db.payments.length} payments, ${db.financialLedger.length} ledger entries)`,
      createdBy,
    };
    db.backups.unshift(record);
    if (!this.isTestingMode()) {
      void this.enqueue(() => this.persistDirty()).catch((err) => {
        console.warn(
          '[MMS] Backup record persist warning:',
          err instanceof Error ? err.message : String(err),
        );
      });
    }
    return record;
  }

  public restoreBackupFile(
    backupId: string,
    actor: string,
  ): { safetyBackupId: string; restoredBackupId: string } {
    void backupId;
    void actor;
    throw Object.assign(
      new Error(
        'Restoring a local backup file is not available in the Supabase backend. ' +
        'Restore from the nightly Google Sheets backup / state export via the ' +
        'import tooling instead (old Sheets system stays authoritative until cutover).',
      ),
      { code: 'VALIDATION_ERROR', status: 400 },
    );
  }

  // -------------------------------------------------------------------------
  // Legacy Google Sheets blob sync — retired by decision (Supabase primary,
  // nightly Sheets backup, no dual-write). Stubs keep mmsService compiling
  // and behaving predictably until its Sheets endpoints are rewired to the
  // backup worker. pushRemoteState is a no-op (callers already tolerate
  // undefined); pullRemoteState throws so a stale UI action cannot
  // silently overwrite Supabase data with a Sheets snapshot.
  // -------------------------------------------------------------------------
  public async pushRemoteState(
    remoteUrl: string,
    actorName: string,
  ): Promise<RemoteStateSaveData | undefined> {
    void remoteUrl;
    void actorName;
    return undefined;
  }

  public async pullRemoteState(
    remoteUrl: string,
    actorName: string,
  ): Promise<{ restored: boolean; savedAt: string; studentCount: number; paymentCount: number }> {
    void remoteUrl;
    void actorName;
    throw Object.assign(
      new Error(
        'Pulling state from Google Sheets is disabled in the Supabase backend ' +
        '(Supabase is primary; Sheets is a nightly backup). Use the import ' +
        'tooling for a deliberate, verified restore.',
      ),
      { code: 'VALIDATION_ERROR', status: 400 },
    );
  }
}

export const mmsRepository = new SupabaseMmsRepository();
