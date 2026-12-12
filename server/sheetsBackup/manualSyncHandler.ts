/**
 * Manual "Sync All Data to Sheet" handler.
 *
 * Keeps today's route and shape exactly:
 *   POST /api/v1/integrations/google/push
 *   auth: requireAuth + requirePermission('sheets.manage')   (apiRouter)
 *   200: { success, message: "Synced N sheets (M rows) to Google Sheets",
 *          data: { sync, status }, meta }
 *   502: EXTERNAL_SERVICE_ERROR on Apps Script failure (as today)
 *
 * Auth is injected as an `authorize` callback so this module does not
 * couple to apiRouter/authService internals. Wiring in apiRouter
 * (core worker, replacing mmsService.pushFullSnapshotToGoogleSheets):
 *
 *   router.post('/integrations/google/push', requireAuth,
 *     requirePermission('sheets.manage'), async (req, res) => {
 *       const areq = req as AuthenticatedRequest;
 *       const out = await manualSheetsSync({
 *         actor: areq.user, requestId: areq.requestId,
 *       });
 *       res.status(out.statusCode).json(out.body);
 *     });
 *
 * with manualSheetsSync = createManualSheetsSyncHandler({
 *   authorize: ({ actor }) => actor ?? null,   // requireAuth already ran
 *   getState: loadStateForSheetsBackup,        // ./stateProvider
 *   recordLog: insertGoogleSyncLog,            // core repository
 * });
 *
 * If `authorize` returns an actor whose `permissions` array is present,
 * 'sheets.manage' is re-checked here as defence in depth.
 */
import {
  runSheetsBackup,
  type RunSheetsBackupDeps,
} from './runSheetsBackup';
import type { SheetsBackupResult } from './types';

export interface ManualSyncActor {
  userId: string;
  fullName: string;
  permissions?: string[];
}

export interface ManualSyncInput {
  /** Actor already authenticated by apiRouter's requireAuth, if any. */
  actor?: ManualSyncActor | null;
  headers?: Record<string, string | string[] | undefined>;
  requestId?: string;
}

export interface ManualSyncOutput {
  statusCode: number;
  body: {
    success: boolean;
    message: string;
    data?: Record<string, unknown>;
    error?: { code: string; details?: unknown[] };
    meta: { requestId: string; timestamp: string; stateVersion?: number };
  };
}

export interface ManualSheetsSyncDeps
  extends Omit<RunSheetsBackupDeps, 'getState'> {
  getState: RunSheetsBackupDeps['getState'];
  /**
   * Returns the authorized actor, or null. May verify the session itself
   * (headers) or simply pass through apiRouter's requireAuth actor.
   */
  authorize: (
    input: ManualSyncInput,
  ) => Promise<ManualSyncActor | null> | ManualSyncActor | null;
  /** Injectable for tests. */
  runBackup?: (
    deps: RunSheetsBackupDeps,
  ) => Promise<SheetsBackupResult>;
}

function errorOutput(
  statusCode: number,
  code: string,
  message: string,
  requestId: string,
  data?: Record<string, unknown>,
): ManualSyncOutput {
  return {
    statusCode,
    body: {
      success: false,
      message,
      ...(data ? { data } : {}),
      error: { code, details: [] },
      meta: { requestId, timestamp: new Date().toISOString() },
    },
  };
}

export function createManualSheetsSyncHandler(deps: ManualSheetsSyncDeps) {
  return async function manualSheetsSync(
    input: ManualSyncInput = {},
  ): Promise<ManualSyncOutput> {
    const requestId =
      input.requestId ??
      `req-${Math.random().toString(16).slice(2, 14).padStart(12, '0')}`;

    const actor = await deps.authorize(input);
    if (!actor) {
      return errorOutput(
        401,
        'AUTH_REQUIRED',
        'Authentication required. Please sign in.',
        requestId,
      );
    }
    if (
      Array.isArray(actor.permissions) &&
      !actor.permissions.includes('sheets.manage')
    ) {
      return errorOutput(
        403,
        'ACCESS_DENIED',
        'Your account does not have permission for this operation.',
        requestId,
      );
    }

    const run =
      deps.runBackup ??
      ((d: RunSheetsBackupDeps) => runSheetsBackup('manual', d));
    const result = await run({
      getState: deps.getState,
      config: deps.config,
      client: deps.client,
      logger: deps.logger,
      recordLog: deps.recordLog,
      retryDelayMs: deps.retryDelayMs,
      sleep: deps.sleep,
      now: deps.now,
    });

    if (!result.ok) {
      const statusCode =
        result.errorCode === 'BACKUP_NOT_CONFIGURED'
          ? 400
          : result.errorCode === 'BACKUP_DISABLED' ||
              result.errorCode === 'BACKUP_DEMO_MODE'
            ? 409
            : 502;
      const code =
        statusCode === 400
          ? 'VALIDATION_ERROR'
          : statusCode === 409
            ? 'CONFLICT_ERROR'
            : 'EXTERNAL_SERVICE_ERROR';
      return errorOutput(
        statusCode,
        code,
        result.errorMessage || 'Failed to sync to Google Sheets.',
        requestId,
        {
          backup: {
            trigger: result.trigger,
            attempts: result.attempts,
            stage: result.stage,
            generatedAt: result.generatedAt,
          },
        },
      );
    }

    return {
      statusCode: 200,
      body: {
        success: true,
        message: `Synced ${result.syncedSheets} sheets (${result.totalRows} rows) to Google Sheets`,
        data: {
          sync: {
            spreadsheetName: result.spreadsheetName,
            spreadsheetUrl: result.spreadsheetUrl,
            ownerEmail: result.ownerEmail,
            syncedSheets: result.syncedSheets,
            totalRows: result.totalRows,
            syncedAt: result.syncedAt,
            chunkCount: result.chunkCount,
            stateSavedAt: result.stateSavedAt,
          },
          // Subset of today's getGoogleSyncStatus() shape; the status
          // endpoint itself stays with the core worker. The frontend push
          // mutation only reads `message`, then refetches status.
          status: {
            connected: true,
            lastGoogleSyncAt: result.syncedAt ?? result.generatedAt,
            logs: [result.logRow.log],
            summary: { total: 1, synced: 1, pending: 0, failed: 0 },
          },
          backup: {
            trigger: result.trigger,
            attempts: result.attempts,
            generatedAt: result.generatedAt,
            stateVersion: result.stateVersion,
          },
        },
        meta: {
          requestId,
          timestamp: new Date().toISOString(),
          stateVersion: result.stateVersion,
        },
      },
    };
  };
}
