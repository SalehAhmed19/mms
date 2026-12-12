/**
 * Nightly Google Sheets backup — Netlify Scheduled Function.
 *
 * Schedule: 23:30 Asia/Dhaka = 17:30 UTC (Dhaka is UTC+6, no DST),
 * so cron is "30 17 * * *". Netlify cron expressions are always UTC.
 * 23:30 is after coaching hours and after the day's attendance/fees,
 * and before midnight date rollover in Dhaka.
 *
 * This function is NOT reachable over HTTP (Netlify scheduled functions
 * only run on their schedule); the manual "Sync All Data to Sheet"
 * button keeps using POST /api/v1/integrations/google/push
 * (see server/sheetsBackup/manualSyncHandler.ts).
 *
 * Required Netlify env (set only at/after Supabase cutover):
 *   SHEETS_BACKUP_ENABLED=true
 *   APPS_SCRIPT_URL=https://script.google.com/macros/s/.../exec
 *     (or existing MMS_APPS_SCRIPT_URL)
 *   SYNC_SECRET=...  (or existing MMS_APPS_SCRIPT_SECRET)
 *
 * Failure behaviour: runSheetsBackup retries once, logs, produces a
 * google_sync_logs row, and never throws — a failed backup cannot break
 * the main API. The handler still returns 200 with the result summary
 * so Netlify does not treat a backup failure as a function crash;
 * check function logs / google_sync_logs for ok:false.
 */
import { runSheetsBackup } from '../../server/sheetsBackup/runSheetsBackup';
import {
  loadStateForSheetsBackup,
  recordSheetsBackupLog,
} from '../../server/sheetsBackup/stateProvider';
import { consoleSheetsBackupLogger } from '../../server/sheetsBackup/types';

export const config = {
  schedule: '30 17 * * *', // 17:30 UTC = 23:30 Asia/Dhaka, nightly
};

export default async function handler(): Promise<Response> {
  const result = await runSheetsBackup('nightly', {
    getState: loadStateForSheetsBackup,
    recordLog: async (row) => {
      const persisted = await recordSheetsBackupLog(row);
      if (!persisted) {
        consoleSheetsBackupLogger.warn(
          'google_sync_logs insert not wired yet; row kept in logs only',
          { syncLogId: row.log.syncLogId, status: row.log.status },
        );
      }
    },
  });

  return new Response(
    JSON.stringify({
      ok: result.ok,
      skipped: result.skipped,
      trigger: result.trigger,
      generatedAt: result.generatedAt,
      stateVersion: result.stateVersion,
      attempts: result.attempts,
      stage: result.stage,
      syncedSheets: result.syncedSheets,
      totalRows: result.totalRows,
      chunkCount: result.chunkCount,
      errorCode: result.errorCode,
      errorMessage: result.errorMessage,
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    },
  );
}
