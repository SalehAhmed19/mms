# Google Apps Script & Google Sheets Deployment Guide (MMS)

This guide explains how to deploy the included `apps-script/` backend with a private institutional Google Spreadsheet and connect the React frontend using **Approach A: Apps Script HTML Service (Recommended PoC)** or **Approach B: Controlled Web App API**.

> **Important Security Note**: Never publish your institutional spreadsheet publicly, and never place `SPREADSHEET_ID`, credentials, or tokens in frontend source code.

## 1. Create Private Institutional Spreadsheet

1. Sign in to the institution-owned Google account (`Mentorium: Institute of Excellence`).
2. Create a new private Google Spreadsheet named `Mentorium_MMS_Production`.
3. Keep sharing restricted to the institutional owner account only.
4. Copy the Spreadsheet ID from the URL (`https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit`).
5. Create a private Google Drive folder named `MMS_Backups` and copy its Folder ID.

## 2. Configure Apps Script Project

1. Open [script.google.com](https://script.google.com) under the institutional Google account (or use `clasp`).
2. Create a project named `Mentorium_MMS_Backend`.
3. Copy `apps-script/appsscript.json` and `apps-script/src/Code.gs` into the project.
4. In **Project Settings → Script Properties**, add:
   - `SPREADSHEET_ID` = `<your-private-spreadsheet-id>`
   - `BACKUP_FOLDER_ID` = `<your-private-backup-folder-id>`
5. Run `initializeInstitutionalWorkbook()` once from the Apps Script editor to automatically create all 28 structured worksheets and initialize `IDCounters`.
6. Add your initial Super Administrator email to the `Users` worksheet (`status = Active`, `role = SUPER_ADMIN`).

## 3. Proof-of-Concept Verification Checklist (Phase 2)

Before storing real institutional records, verify:
- [ ] Run `npm run build` to produce the React bundle.
- [ ] Verify one backend read (`students.list`) and one write (`students.create`) via `google.script.run.dispatchAction(...)`.
- [ ] Confirm `MIE-S001` increments atomically under `LockService`.
- [ ] Confirm unauthorized Google accounts receive `AUTH_REQUIRED` / `ACCESS_DENIED`.
- [ ] Test mobile Chrome/Safari compatibility and Camera API QR scanning permissions.
- [ ] Run `system.backup` and confirm a timestamped backup copy appears in `MMS_Backups`.

## 4. Scheduled Time-Driven Triggers (Idempotent)

Configure time-driven triggers in Apps Script (Timezone: `Asia/Dhaka`):
- **Daily at 00:15 AM**: Daily late fine calculation (idempotent per obligation + date).
- **Monthly on 1st at 01:00 AM**: Monthly fee obligation generation.
- **Daily at 02:00 AM**: Google Drive spreadsheet backup (`BackupService_.createBackup`).

## 5. Future Migration to PostgreSQL

All business rules live in `src/lib/businessRules.ts` and `server/services/mmsService.ts`, decoupled from storage via the Repository pattern (`server/repositories/mmsRepository.ts`). Replacing the storage adapter with PostgreSQL (Drizzle/Prisma) requires zero frontend rewrites.
