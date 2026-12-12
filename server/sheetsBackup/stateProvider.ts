/**
 * Default state loader / log recorder for the backup, via the core
 * repository (owned by the core-backend worker). Dynamic import keeps
 * this module compiling/shipping independently of the repository file's
 * final name.
 *
 * Contract (Phase-A Supabase repository, supabaseRepository.ts — a
 * drop-in replacement for the blob mmsRepository.ts):
 *   mmsRepository.ensureHydrated(): Promise<void>
 *   mmsRepository.load(): MmsDatabaseSchema   (sandbox in Testing Mode,
 *     which our demo/testing guard then refuses — same as today's push)
 *   mmsRepository.withWriteLock(fn): persists the dirty diff, so
 *     appending to db.googleSyncLogs inserts the google_sync_logs row.
 * If the core worker later adds insertGoogleSyncLog(row.dbRow), that is
 * preferred automatically. If names change, change ONLY this file.
 */
import type {
  SheetsBackupLogRow,
  SheetsBackupState,
} from './types';

interface RepositoryLike {
  ensureHydrated?: () => Promise<void>;
  load?: () => SheetsBackupState | Promise<SheetsBackupState>;
  isTestingMode?: () => boolean;
  withWriteLock?: (
    fn: (db: SheetsBackupState) => void,
    options?: { skipSheetTables?: boolean; skipRemoteRefresh?: boolean },
  ) => Promise<unknown>;
  insertGoogleSyncLog?: (
    row: SheetsBackupLogRow['dbRow'],
  ) => Promise<void> | void;
}

interface RepositoryModule {
  mmsRepository?: RepositoryLike;
  loadState?: () => SheetsBackupState | Promise<SheetsBackupState>;
  insertGoogleSyncLog?: (
    row: SheetsBackupLogRow['dbRow'],
  ) => Promise<void> | void;
}

async function loadRepositoryModule(): Promise<RepositoryModule> {
  // Final-repo layout: server/sheetsBackup/ -> server/repositories/*.
  // Try the drop-in name first, then the Phase-A file name.
  let lastError: unknown = null;
  for (const specifier of [
    '../repositories/mmsRepository',
    '../repositories/supabaseRepository',
  ]) {
    try {
      return (await import(
        /* @vite-ignore */ specifier
      )) as RepositoryModule;
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error(
    'Sheets backup state provider is not wired: could not import ' +
      'server/repositories/mmsRepository (or supabaseRepository). See ' +
      'server/sheetsBackup/stateProvider.ts.',
    { cause: lastError },
  );
}

export async function loadStateForSheetsBackup(): Promise<SheetsBackupState> {
  const mod = await loadRepositoryModule();
  if (typeof mod.loadState === 'function') {
    return mod.loadState();
  }
  const repo = mod.mmsRepository;
  if (repo && typeof repo.load === 'function') {
    if (typeof repo.ensureHydrated === 'function') {
      await repo.ensureHydrated();
    }
    return repo.load();
  }
  throw new Error(
    'Sheets backup state provider is not wired: mmsRepository.load() ' +
      'not found. See server/sheetsBackup/stateProvider.ts.',
  );
}

/**
 * Best-effort google_sync_logs persistence. Returns false (never throws)
 * when backup is disabled (pre-cutover: do not write into the scratch
 * Supabase), in Testing Mode, or when no persistence path exists yet;
 * the row is still in the function logs + manual-sync response.
 */
export async function recordSheetsBackupLog(
  row: SheetsBackupLogRow,
): Promise<boolean> {
  if ((process.env.SHEETS_BACKUP_ENABLED || '').trim() !== 'true') {
    return false;
  }
  try {
    const mod = await loadRepositoryModule();
    const repo = mod.mmsRepository;
    const insert = mod.insertGoogleSyncLog ?? repo?.insertGoogleSyncLog;
    if (typeof insert === 'function') {
      await insert(row.dbRow);
      return true;
    }
    if (repo && typeof repo.withWriteLock === 'function') {
      if (typeof repo.ensureHydrated === 'function') {
        await repo.ensureHydrated();
      }
      if (repo.isTestingMode?.()) return false;
      await repo.withWriteLock(
        (db) => {
          if (!Array.isArray(db.googleSyncLogs)) db.googleSyncLogs = [];
          db.googleSyncLogs.unshift(row.log);
          if (row.log.status === 'Synced') {
            const settings = db.systemSettings as unknown as Record<
              string,
              unknown
            >;
            settings.lastGoogleSyncAt =
              row.log.lastAttemptAt ?? row.log.createdAt;
            settings.googleSheetsConnected = true;
          }
        },
        { skipSheetTables: true, skipRemoteRefresh: true },
      );
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
