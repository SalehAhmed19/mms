/**
 * Single import point for the existing workbook-snapshot logic.
 *
 * Final-repo layout: `server/sheetsBackup/` -> `../../src/lib/googleSheetsSync`
 * is the repo's `src/lib/googleSheetsSync.ts` (the nickname-en version:
 * Students tab has guardianPhone at index 6, nickname second-to-last and
 * nicknameEn last). We reuse that file as-is instead of vendoring a copy,
 * so sheet shapes/columns can never drift between the old manual sync and
 * this backup. If the repo layout ever changes, this is the only file to fix.
 */
export {
  buildWorkbookSnapshotPayload,
  chunkString,
  reassembleChunks,
  validateAppsScriptWebAppUrl,
  isAllowedAppsScriptRedirectUrl,
  isSafeGoogleDriveUrl,
} from '../../src/lib/googleSheetsSync';
export type {
  SheetTablePayload,
  SnapshotSourceData,
  WorkbookSnapshotPayload,
} from '../../src/lib/googleSheetsSync';
