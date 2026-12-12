# Apps Script side — verdict: NO new Code.gs needed

Analysed: clone `apps-script/src/Code.gs`, the secured variant
(`mms-security-patch/Code.gs.secured.txt`) and the nickname-en variant
(`mms-nickname-en-patch/Code.gs.final.txt`). All three expose the same
`doPost` actions behind the `SYNC_SECRET` script property, including the
two this backup uses:

| Action | Handler | Behaviour |
|---|---|---|
| `state.save` | `StateStoreService_.save` | LockService lock, clears `_MMS_State`, writes `payload.chunks` as `chunkIndex/payloadChunk/savedAt` rows. Full overwrite, idempotent. |
| `sync.snapshot` | `SyncService_.writeSnapshot` | LockService lock, per provided sheet: `clearContents()` then header+rows `setValues`, freeze row 1. Creates missing tabs. Full overwrite, idempotent. |

These are exactly the calls today's manual "Sync All Data to Sheet"
already makes (`mmsService.pushFullSnapshotToGoogleSheets`), so the
nightly/manual backup needs **no Apps Script change and no redeploy**.
Unknown payload fields are ignored by both handlers, which is why the
backup can safely attach a `backup: {source:'supabase', trigger,
generatedAt, stateVersion}` marker today.

## What the existing endpoint does NOT give us (accepted, documented)

1. **No backup-only credential.** `SYNC_SECRET` authorises every action:
   `state.load` (full data incl. password hashes), `attendance.record`,
   `system.backup`, arbitrary `state.save`. Whoever holds the backup
   secret holds all of that. Mitigations: secret lives only in Netlify
   env + Script Properties; **rotate it at cutover** (the ESP32 will no
   longer need it once it points at `/api/v1/device/tap`, so rotation
   stops breaking the device); keep the Sheet private.
2. **No server-side "backup only" mode / no read-back guard in Code.gs.**
   The guard is on our side: the new backend contains no `state.load`
   call at all (client type only allows `state.save`/`sync.snapshot`),
   and the core repository's `pullRemoteState` throws. See
   `../SHEETS-BACKUP-NOTES.md` § Guard.
3. **Partial-write window.** `writeSnapshot` clears then writes sheet by
   sheet; a mid-write failure (e.g. a >50,000-char cell — our state
   chunks are 40,000, tab cells are short) can leave some tabs fresh,
   some cleared. The run retries once as a whole; `_MMS_State` is
   written first so restorability is never the casualty.

## Optional hardening AFTER cutover (do not apply before)

Once the ESP32 and website no longer use Apps Script (device on
`/api/v1/device/tap`, website on Supabase), the Sheet can be made truly
write-only by rejecting the read/device actions. In `doPost`, right
after `var action = ...` is computed and the secret check has passed:

```js
// [BACKUP-ONLY, post-cutover] Sheet is a backup target, never a source.
var BACKUP_ONLY = PropertiesService.getScriptProperties()
  .getProperty('BACKUP_ONLY') === 'true';
if (BACKUP_ONLY && action !== 'state.save' && action !== 'sync.snapshot'
    && action !== 'system.ping') {
  return jsonOutput_(buildError_(requestId, 'ACCESS_DENIED',
    'This spreadsheet is a write-only backup (Supabase is primary).'));
}
```

Then set Script Property `BACKUP_ONLY=true` and deploy a new version.
**Applying this before device cutover would break NFC attendance**
(`attendance.record`) and website hydration (`state.load`) — sequence
it last, with the old-system shutdown. This snippet is intentionally
not shipped as a `.gs` file so it cannot be pasted by accident.

## Observed while analysing (not this worker's scope)

- `Code.gs.final.txt` (nickname-en) has `MIN_TAP_GAP_MS: 0` while the
  secured variant has `5 * 60 * 1000`. Whichever is deployed live, the
  5-minute tap gap should survive; flagging for the device/core worker.
- `MMS_HEADERS.Students` in Code.gs still ends at `createdAt` (no
  nickname/nicknameEn). Harmless: headers only seed a brand-new tab;
  `sync.snapshot` overwrites row 1 with the payload headers
  (guardianPhone index 6, nickname, nicknameEn last).
