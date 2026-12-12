# Nightly Google Sheets backup + manual Sync — notes

Decision implemented (Saleh, 2026-12-12): Supabase is primary; every
night the data is synced to the existing Google Sheet (backup +
familiar view), plus the existing manual Sync button. No real-time
dual-write. Local build only — nothing deployed, no live writes made.

## Files (this worker's ownership)

```
backend/server/sheetsBackup/
  types.ts                      state/config/result/log-row types
  googleSheetsSyncAdapter.ts    ONLY import point for ../../src/lib/googleSheetsSync
  buildBackupPayload.ts         snapshot tabs + _MMS_State chunks (+ marker)
  appsScriptBackupClient.ts     backup-only Apps Script client + env config
  runSheetsBackup.ts            orchestration: guards, retry-once, log row, never throws
  manualSyncHandler.ts          POST /integrations/google/push handler (authorize callback)
  stateProvider.ts              dynamic-import bridge to core repository
  index.ts
  __tests__/sheetsBackup.test.ts
backend/netlify/functions/sheets-backup.ts   scheduled nightly function
backend/apps-script/README.md                Apps Script verdict (no new .gs)
backend/SHEETS-BACKUP-NOTES.md               this file
```

Final-repo layout: `backend/` overlays the repo root, so
`server/sheetsBackup/*` imports `../../src/lib/googleSheetsSync`
(nickname-en version) and `../../src/types/mms`, same depth as the
existing `server/services/googleAppsScriptClient.ts`. The snapshot
builder is **reused, not vendored** — sheet shapes cannot drift from
today's manual sync.

## How a run works (nightly and manual share this)

1. Guards, before any network call: `SHEETS_BACKUP_ENABLED=true`
   required (default off); URL + secret required (fail closed);
   Demo/Testing-Mode state refused (mirrors today's push refusal).
2. Load state from Supabase via core repository
   (`mmsRepository.ensureHydrated()` + `load()`).
3. Build payloads:
   - `state.save`: full state JSON + `_sheetsBackup` provenance marker,
     chunked at 40,000 chars (as today) → `_MMS_State` tab. This is
     what makes the Sheet restorable (`import/import.mjs` already
     accepts the `{data:{chunks:[...]}}` shape).
   - `sync.snapshot`: existing `buildWorkbookSnapshotPayload` tabs
     (credential-free) **plus** `GoogleSyncLogs` + `IDCounters` tabs
     (headers verbatim from Code.gs `MMS_HEADERS`; today's builder
     doesn't emit them, so they currently go stale). Students tab:
     guardianPhone index 6, nickname, nicknameEn last.
   - Both payloads carry `backup:{source:'supabase',trigger,
     generatedAt,stateVersion}` (ignored by current Code.gs).
4. Send `state.save` **first**, then `sync.snapshot` (today's manual
   push is snapshot-first; route/shape unchanged, order improved so a
   partial failure never leaves fresh tabs + unrestorable state).
   Both are idempotent full overwrites under Apps Script LockService.
5. On failure: log, wait 2 s, retry the whole run **once**. Still
   failing → return `{ok:false,...}`; never throws, never blocks the
   main API.
6. Produce a `google_sync_logs` row (app shape + snake_case `dbRow`
   for `public.google_sync_logs`): destination `FullWorkbook`,
   operation `UPDATE`, status `Synced`/`Failed`, attempt count, error
   code/message, summary. Persisted via core repository
   (`insertGoogleSyncLog` if added, else `withWriteLock` append +
   `lastGoogleSyncAt` on success — see stateProvider.ts). Note:
   MIGRATION-PLAN said "no new google_sync_logs rows after cutover";
   nightly backup is the deliberate exception (status UI reads these
   logs) — plan line should be updated.
   The row for run N appears in the Sheet's GoogleSyncLogs tab on run
   N+1 (payload is built before the run); Supabase row is immediate.

Concurrent runs in one warm container coalesce onto one promise.
Across containers, Apps Script's lock serialises writes; both writers
send full snapshots, last writer wins (stateVersion is logged/markered
so a stale overwrite is detectable; risk is negligible at 23:30).

## Nightly schedule

`netlify/functions/sheets-backup.ts` exports
`config = { schedule: '30 17 * * *' }` — Netlify cron is UTC;
17:30 UTC = **23:30 Asia/Dhaka** (UTC+6, no DST), after coaching
hours, before Dhaka midnight. Scheduled functions aren't HTTP-reachable;
the handler returns a JSON summary (always HTTP 200; check
`ok`/logs/google_sync_logs for failures).

## Manual Sync (existing button, unchanged contract)

Today: `POST /api/v1/integrations/google/push`,
`requireAuth` + `requirePermission('sheets.manage')` →
`mmsService.pushFullSnapshotToGoogleSheets`. Frontend only reads
`res.message`, then refetches `/integrations/google/status`.

`createManualSheetsSyncHandler({authorize, getState, recordLog})`
keeps route, envelope, message (`Synced N sheets (M rows) to Google
Sheets`), `data:{sync,status}` shape, and error mapping
(401/403 auth, 400 not-configured, 409 disabled/demo, 502
EXTERNAL_SERVICE_ERROR). Core worker wiring (2 lines in apiRouter,
replacing the mmsService call) is in manualSyncHandler.ts header.
Auth stays apiRouter's existing session check; handler re-checks
`sheets.manage` if permissions are present.

Related endpoints the core worker should retire/guard at cutover:
`/integrations/google/pull` (restore-from-Sheet — must not overwrite
Supabase; core repository already throws), `/config`, `/test`,
`/retry`, `/backup-drive`, `/script-template`, `/status` (status can
keep serving lastGoogleSyncAt + google_sync_logs).

## Env (Netlify; set only at/after cutover)

| Var | Meaning |
|---|---|
| `SHEETS_BACKUP_ENABLED=true` | master switch; anything else = off |
| `APPS_SCRIPT_URL` | Web App /exec URL (falls back to `MMS_APPS_SCRIPT_URL`) |
| `SYNC_SECRET` | Apps Script secret (falls back to `MMS_APPS_SCRIPT_SECRET`) |
| `SHEETS_BACKUP_ACTOR_NAME` | optional; default `MMS Supabase Backup (nightly/manual)` |

## Guard: backup is never read back as authoritative

- This module's client type only allows `state.save`/`sync.snapshot`;
  there is no `state.load` code path in the new backend.
- Core repository `pullRemoteState` throws; `pushRemoteState` no-ops.
- `SHEETS_BACKUP_ENABLED` stays off until cutover, so a preview deploy
  cannot overwrite the still-authoritative Sheet (old system reads
  `_MMS_State` on hydration — a pre-cutover backup run would corrupt
  its source of truth).
- At cutover: rotate `SYNC_SECRET` (firmware no longer needs it),
  disable/remove the old deployment's Apps Script env, and optionally
  apply the BACKUP_ONLY Apps Script snippet (apps-script/README.md)
  **last**, after device + website are off Apps Script.
- Restore, if ever needed, is deliberate and verified: export
  `_MMS_State` chunks → `import/import.mjs` dry-run → review counts →
  live import. Never a one-click pull.

## Apps Script verdict

No new `.gs` shipped: existing `sync.snapshot` + `state.save` already
accept these writes safely (lock + full overwrite + secret). Full
analysis, accepted limitations, and the optional post-cutover
BACKUP_ONLY snippet: `apps-script/README.md`.

## Tests (local simulation, no network)

Overlay = clone `src/lib/expenseAccounting.ts` + nickname-en
`googleSheetsSync.ts`/`types/mms.ts` + this `backend/{server,netlify}`
at repo root, fixture `import/fixture-state.json`:

```
bun test server/sheetsBackup/__tests__/sheetsBackup.test.ts
→ 21 pass, 0 fail
bun build netlify/functions/sheets-backup.ts  → bundles clean (42.7 KB)
```

Covered: payload from fixture (32 sheets), Students column order
(guardianPhone idx 6, nickname/nicknameEn last, row alignment), chunk
round-trip (forced 500-char chunks + 40,000 limit), idempotent rebuild,
client redirect/secret/backup-marker, env fallback names, run order
(state→snapshot), retry-once success, double-failure never-throws +
Failed log row, disabled/demo guards make no network call, manual
handler 401/403/200-shape/502, cron value.
Scale check on `import/state-real.json` (counts only): 32 sheets,
1,296 rows, 18 chunks, ~697 KB state / ~197 KB snapshot payload.

Not tested (needs live systems, post-cutover): real Apps Script write,
Netlify schedule firing, Supabase hydrate→backup end-to-end.

## Risks / open items

1. **`_MMS_State` sensitivity** — full state incl. password hashes +
   guardian phones, same as today. Sheet must stay private; secret
   rotation at cutover; BACKUP_ONLY snippet after cutover.
2. **Function timeout** — two Apps Script calls (25 s client timeout
   each) + one retry can exceed a synchronous function's limit in the
   worst case. Manual push already does two calls today and works
   (~1 s each at current size); nightly scheduled function has more
   headroom. Verify Netlify timeout settings at deploy; payload grows
   with attendance history (AuditLogs tab capped 300, sync-log tab
   capped 300, chunks unbounded but small: 18 now).
3. **State shape drift** — backup trusts core repository's
   `load()` to return the full `MmsDatabaseSchema`; missing collections
   are defaulted to `[]` (a silent-empty tab is possible if the core
   mapping drops a collection — core tests own that; spot-check tabs
   after first nightly run).
4. **Testing Mode left on** → nightly backup refused + Failed log row
   (by design, mirrors today). Visible in status UI/logs.
5. **First-run check** (cutover night): trigger manual Sync, verify
   Sheet tabs + `_MMS_State` chunk count, then confirm next morning's
   nightly log row is `Synced`.
