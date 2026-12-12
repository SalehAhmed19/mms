# Phase A Core — Supabase repository layer (CORE-NOTES)

Local build only. Nothing deployed, no live writes, old Sheets system stays
authoritative. Decisions honoured: **permanent IDs** (reorder = `sort_order`
only), **Supabase primary + nightly Sheets backup, no dual-write**.

## Files (this worker's part)

| File | What |
|---|---|
| `backend/server/repositories/supabaseClient.ts` | Fetch-based PostgREST client, no new deps. Env `SUPABASE_URL` + `SUPABASE_SECRET_KEY` (alias `SUPABASE_SERVICE_ROLE_KEY` accepted). `apikey` header always; `Authorization: Bearer` added **only** for legacy JWT keys — `sb_secret_` keys are apikey-only (Bearer is rejected, as verified in `import/import.mjs`; apikey-only with a legacy JWT would fall back to the anon role and RLS would block everything). 15 s timeout, typed `SupabaseError` (status/code/details/hint/table/operation), paginated `selectAll` (1000-row PostgREST cap), chunked upsert/delete. Keys never hardcoded; missing env throws loudly. |
| `backend/server/repositories/stateMapping.ts` | Pure transforms. `stateToRows(state)` reuses import.mjs mapping verbatim (whitelist, renames, normalisation, installment explosion, `sort_order` = array index for the 8 reorderable collections); `rowsToState(rows)` is the new reverse (sort by `sort_order`, reassemble `payments[]`/`paymentHistory[]`, settings/meta/counters, nickname + nicknameEn). Plus `diffRows(prev,next)` dirty-diff by PK. |
| `backend/server/repositories/supabaseRepository.ts` | `SupabaseMmsRepository` + `mmsRepository` singleton, same interface as the blob repository. Hydrate = SELECT 45 tables; persist = dirty-diff only (deletes reverse-FK, upserts FK order, `mms_meta` last), `stateVersion` guard via `mms_meta`. |
| `backend/tests/mapping.test.mjs` | 14 tests, `node --test backend/tests/mapping.test.mjs` (Node ≥22.6 strips .ts types). |

## Interface mirrored (verified by grep over mmsService/apiRouter/authService/netlify)

Exports: `isServerlessRuntime`, `MmsDatabaseSchema`, `buildDemoSeed`,
`mmsRepository`. Methods: `getStateVersion`, `ensureHydrated({force,
minVersion, allowDuringTestingMode})`, `load`, `loadLive`, `isTestingMode`,
`getTestingModeStatus`, `setTestingMode`, `resetTestingModeSandbox`,
`withWriteLock(fn, {skipSheetTables, skipRemoteRefresh})`,
`createBackupFile`, `restoreBackupFile`, `pushRemoteState`,
`pullRemoteState`. All signatures identical; `mmsService`/`apiRouter`
unchanged.

**Deploy tip:** copy `supabaseRepository.ts` over
`server/repositories/mmsRepository.ts` (keeping the filename) and *zero*
import paths change anywhere — including `src/lib/testingMode.ts`, which
imports `MmsDatabaseSchema` from the repository. The file assumes the app
overlay layout (`../../src/types/mms`, `../../src/lib/publicWebsite`,
`../../src/lib/testingMode`).

## Behaviour preserved

- Hydrate staleness rules (force / minVersion / 4 s serverless, 15 s local),
  refresh coalescing, write-queue serialization, `stateVersion` bump per
  write, testing-mode sandbox semantics (auth users synced from live,
  sandbox writes never touch live data — now by construction: the sandbox
  is memory-only and persist only ever diffs the live state).
- API shapes: same state object, same list order (sortable collections
  `ORDER BY sort_order, pk`), null optional columns dropped on hydrate so
  JSON responses don't gain `field: null` everywhere (exceptions: JSONB
  documents, `class_routine_slots.subject_id` where null = AS_PER_REQUIRED).

## Behaviour changed (explicit)

1. **No demo-seed fallback.** First hydrate failure throws (502) instead of
   serving fabricated demo data. With a cache, failed refresh warns and
   serves cache (as before). `buildDemoSeed()` now returns an empty state
   skeleton (nothing imports it — verified); `buildEmptyState()` added.
2. **`load()`/`loadLive()` before hydrate throw** a clear error instead of
   reading a local file. The Netlify middleware already hydrates per
   request; any local-dev entrypoint must call `ensureHydrated()` once.
3. **Testing-mode sandbox is in-memory only** (was `mms-test-store.json`):
   resets on serverless cold start; the live `testingModeEnabled` flag in
   `system_settings` survives, so it re-clones from live on next load.
4. **Sheets blob sync retired:** `pushRemoteState` = no-op returning
   `undefined` (callers already tolerate it); `pullRemoteState` throws
   400 so a stale UI action can't overwrite Supabase with a Sheets
   snapshot. `withWriteLock` options `skipSheetTables`/`skipRemoteRefresh`
   accepted and ignored. The Sheets-backup worker owns the nightly sync;
   `mmsService` Google-sync endpoints should be rewired to it.
5. **Backups:** `createBackupFile` records a `backups` row (queued persist,
   sync signature kept) instead of writing a local JSON file;
   `restoreBackupFile` throws 400 pointing at import tooling / nightly
   Sheets backup. Real safety net = Supabase + nightly backup + export.
6. **Failed mutation resyncs:** if the `withWriteLock` callback or persist
   throws, cache rehydrates from DB (blob repo kept partial mutations in
   its cache). Persist conflict (another writer advanced `state_version`)
   throws `CONFLICT_ERROR` 409 after resync — client should retry.
7. **Old `normalizeDatabaseSchema` side-effects not replicated:**
   auto-creating student portal accounts for students lacking one,
   obligation billing-schedule realignment, expense-record defaults.
   Import already materialises accounts; service code creates them for new
   students. `normalizeWebsiteSettings` **is** still applied on hydrate.

## Round-trip normalisations (lossless except these)

Unknown source fields dropped; duplicate `publicVisitorHashes` deduped;
`''` in nullable ref/enum columns → absent; dates → `YYYY-MM-DD`,
timestamps → ISO UTC (date-only `enrolledAt` gains a time), money → 2 dp,
`HH:MM:SS` → `HH:MM`; empty `payments[]`/`paymentHistory[]` → absent
(legacy `paidAmount` without history stays absent — import report flags
it). On live hydrate, DB-default `created_at`/`updated_at` appear where
the blob had none.

## Verification (2026-12-12, local only)

- `node --test backend/tests/mapping.test.mjs` — **14/14 pass**: fixture
  round-trip lossless (modulo above), installment explode/reassemble
  (settlement 500+400+200, salary 2000+1000), nickname/nicknameEn,
  settings/meta/counters, reorder changes only `sort_order` (IDs
  unchanged, diff = only the 2 reordered tables), dirty-diff exactness
  (unchanged → empty even with new clock; one field → one row + meta;
  removal → delete), DB null/numeric-string diff equality, client header
  rules, pagination, error typing, missing-env failure.
- `stateToRows(fixture)` compared against `import/import.mjs` dry-run
  output on the same fixture: **all 45 tables identical** (modulo
  timestamps/key order).
- Round-trip on the real state export (`import/state-real.json`, read-only,
  diff paths counted only): 37 diffs, all documented normalisations
  (`''` refs → absent ×16, date-only timestamps → ISO ×21).
- `tsc --strict --skipLibCheck` on the 3 modules in a stub overlay tree
  (real `src/types/mms.ts` from nickname-en patch; `publicWebsite`/
  `testingMode`/`academicQuizEngine` stubbed to their real signatures;
  `process` declared): **clean**. Only stub-env artefact was missing
  `@types/node`, which the app has.
- Repository runtime smoke (compiled stub tree, fake fetch): hydrate →
  reorder write upserts only `students` + `mms_meta` (meta last, version
  42→43), no-op write upserts only meta, stale-writer guard throws 409.
  (Smoke script was throwaway in /tmp, not part of the deliverable.)

## Risks / gaps for integration

- **No cross-table transaction in Phase A** (PostgREST per-table calls):
  a crash mid-persist can leave a partial write. Mitigations in place:
  FK-ordered writes, meta/version written last, version guard + resync on
  next request. Phase B (RPC/SQL hot paths) removes this.
- **Hydrate cost:** 45 SELECTs (concurrency 8, paginated) per cold/stale
  request — far cheaper than the Apps Script blob, but attendance tap
  should still get its Phase B direct-SQL path before relying on <1 s.
- **Non-sortable list order** approximates blob insertion order
  (`created_at` asc; audit/backups desc as they were unshifted). Verify
  against UI expectations for `payments`, `financialLedger`,
  `attendanceSessions` on the deploy preview.
- **`updated_at` trigger** overwrites state `updatedAt` on every UPDATE;
  baseline diffing is state-vs-state so no write churn, but after a
  rehydrate some `updatedAt` values will be DB-stamped, not app-stamped.
- **Unique-index collisions on persist** (obligation per
  student+batch+period, receipt/idempotency, open attendance session,
  active NFC UID) now fail the whole write with `SupabaseError` instead of
  silently coexisting as in the blob — correct, but surface these in the
  preview test (tap ENTRY/EXIT, fee collect, partial withdrawal).
- Env needed at deploy (Saleh sets them): `SUPABASE_URL`,
  `SUPABASE_SECRET_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`). Patch 03
  (open-session index) must be applied before live import, per plan.
