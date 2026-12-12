# Device endpoint (ESP32 NFC) + keep-alive — notes

Part of the MMS→Supabase backend. Local build only; nothing deployed,
no live writes made while building this. Old Sheets/Apps Script system
stays authoritative until cutover.

## Files (this part only)

| File | What |
|---|---|
| `server/device/deviceTap.ts` | Tap + directory handlers, framework-light, injectable fetch/clock |
| `server/device/sms.ts` | Greenweb guardian SMS (Bangla nickname, 12h + day-part) |
| `server/device/tests/device-tap.simulation.test.mjs` | Mocked-DB simulation tests (23 checks) |
| `netlify/functions/device-tap.ts` | Netlify adapter, routes `/api/v1/device/tap`, `/api/v1/device/directory` |
| `netlify/functions/keep-alive.ts` | Scheduled Supabase ping, every 3 days |
| `firmware/README-Bangla.md` | Saleh-facing firmware change + cutover order (Bangla) |
| `firmware/MentoriumNFC-device-patch.diff.txt` | Diff-style firmware snippet (placeholders only) |

## Routes & auth

- `GET /api/v1/device/tap?cardUid=<HEX>&source=ESP32_NFC_UID` (firmware today)
- `POST /api/v1/device/tap` `{ "cardUid": "<HEX>" }` (also `{payload:{cardUid}}`;
  `uid`/`cardId`/`nfcId` spellings accepted, as Code.gs did)
- `GET /api/v1/device/directory` or `GET /api/v1/device/tap?action=nfc.directory`
- Auth: `x-device-secret` header vs env `DEVICE_SECRET`, constant-time
  compare. Legacy `syncSecret` query/body field honoured **only** if
  `DEVICE_ALLOW_QUERY_SECRET=1` (transitional; query strings get logged).
  Fails closed when `DEVICE_SECRET` is unset (Code.gs skipped auth then).
- **HTTP status is always 200** with the Code.gs envelope. Apps Script
  always returned 200 and the firmware treats non-200 as "No Connection",
  which would show the wrong LCD message. Failure is `"success":false`.

## Response shape (mirrors Code.gs exactly)

Success tap:
```json
{"success":true,"message":"Attendance ENTRY recorded (Incomplete Session)",
 "data":{"eventId":"EVT-20261215-MIE-S005-…","attendanceId":"ATT-20261215-MIE-S005",
 "studentId":"MIE-S005","personId":"MIE-S005","personName":"Rafi",
 "qrTokenId":"QRT-…","cardUid":"43288831","eventType":"ENTRY","tapNumber":1,
 "ignoredDuplicate":false,"status":"Incomplete Session",
 "timestamp":"2026-12-15T10:05:00.000Z"},"meta":{"requestId":"…"}}
```
- Duplicate (inside 5-min gap): same envelope, message
  `Duplicate tap within cooldown ignored; attendance session not updated`,
  data `eventType:"DUPLICATE"`, `ignoredDuplicate:true`,
  `remainingCooldownMinutes`, `status:"DUPLICATE_IGNORED"`,
  `attendanceId:""`, plus `message` inside data — field-for-field as Code.gs.
  Nothing is written and no SMS is sent. (The old sheet also wrote a
  DUPLICATE event row; `attendance_events.event_type` only allows
  ENTRY/EXIT, so no row is kept now.)
- Unknown/revoked card: `{"success":false,"message":"Unknown NFC card: DEADBEEF",
  "error":{"code":"INTERNAL_ERROR","details":[]},"meta":{…}}` — exactly what
  the security-patched Code.gs produces (it throws that message). No writes.
- Auth failure: `error.code:"AUTH_REQUIRED"`, message
  `Invalid device secret token.` (Code.gs: `Invalid SYNC_SECRET token.` —
  wording changed because the firmware's Auth-Failed LCD check looks for
  lowercase `"secret"`/`"AUTH"` in the message and the old text matched
  neither, so that screen never showed. Shape unchanged.)
- Directory: `data:{"count":N,"cards":[{"u":"43288831","n":"Rafi"},…]}`,
  compact JSON, `u` before `n` (firmware substring-parses the pairs).

## Rules implemented

- Single indexed lookup by `card_uid` among `status='Active'` bindings
  (`uq_nfc_card_uid_active`); both stored spellings (`43:28:88:31` and
  `43288831`) checked in one `or=` query, since the firmware sends bare hex
  and the DB stores colon hex.
- ENTRY/EXIT from today's (Asia/Dhaka) session: open session
  (entry set, exit empty) → EXIT, else ENTRY. One row per person per day,
  `ATT-YYYYMMDD-<personId>`. ENTRY status `Incomplete Session`, EXIT
  `Present` (preserving `Left Early`/`Late`/`Excused`), duration
  `max(1, round(minutes))` — website/Code.gs semantics.
  Re-ENTRY after EXIT the same day reopens the same row keeping the
  original entry time/operator (Code.gs parity quirk, kept deliberately).
  Yesterday's unclosed session does not turn today's first tap into EXIT.
- 5-minute tap gap **per person** (today's ENTRY/EXIT events, any method —
  a QR scan moments before also counts, as in the sheet version).
- MIE-T001's two Active items resolve to one `person_id`, so card tap =
  ENTRY, tag tap = EXIT on the shared session; gap is shared too. The
  "third link revokes oldest" rule is card-linking (core) code, not here.
- LCD name: `students.nickname_en` (ASCII, ≤16) else English full name
  with non-ASCII stripped else `"Student"` — Bangla never reaches the LCD.
  Official full name is what lands in `attendance_sessions.person_name`.
- `batch_id` from the student's Active enrollment on ENTRY insert
  (best-effort), `qr_token_id` from the person's Active QR token
  (fallback `UID-<HEX>`, as Code.gs), operator `NFC_ESP32_GET`/`_POST`,
  `device_reference:"ESP32 NFC Reader"`, audit log row per tap
  (best-effort, `ATTENDANCE_ENTRY`/`_EXIT`).
- Guardian SMS after success only, students only: Bangla nickname else
  first name, `Mentorium: রাফি আজ বিকাল ৪:০৫-এ উপস্থিত হয়েছে।` /
  `… চলে গেছে।`, phone normalised to `+880…`. Sent via Netlify
  `context.waitUntil` when available so the tap reply is not delayed;
  otherwise awaited with a 5 s timeout. **SMS failure never fails a tap.**
- Server time is authoritative; client `timestamp` is ignored (Code.gs
  accepted one; the firmware never sends it).

## Env (Netlify, server-side only)

| Var | Meaning |
|---|---|
| `DEVICE_SECRET` | Shared with firmware; new secret at cutover, 24+ random chars |
| `SUPABASE_URL` | Project URL |
| `SUPABASE_SECRET_KEY` | sb_secret_/service key (`SUPABASE_SERVICE_ROLE_KEY` accepted as alias; apikey header always, Bearer only for legacy JWT keys) |
| `GREENWEB_TOKEN` | Absent = SMS off |
| `SMS_NOTIFY` | `ALL` = ENTRY+EXIT (production today), else ENTRY only |
| `SMS_MODE` | `DEMO` = Greenweb demo token, no real SMS (previews); unset = LIVE |
| `SMS_ENABLED` | `0` = hard off (kill switch) |
| `DEVICE_ALLOW_QUERY_SECRET` | `1` = accept legacy `syncSecret` query/body (transitional only) |

Cutover order: Netlify env → redeploy → test directory/tap → flash
firmware → verify ENTRY/EXIT/SMS/unknown/gap → disable Apps Script last.
Details in `firmware/README-Bangla.md`.

## Keep-alive

`netlify/functions/keep-alive.ts`, schedule `0 3 */3 * *` (03:00 UTC =
09:00 Dhaka, every 3 days): `GET students?select=student_id&limit=1` with
`Prefer: count=exact`, logs count or failure. Supabase free tier pauses
after 7 idle days; worst-case gap across a month boundary is < 7 days.

## Tests

```
node backend/server/device/tests/device-tap.simulation.test.mjs
```
23 checks, all passing (2026-12-12): ENTRY shape/rows/SMS text, firmware
substring parsing, tap-gap duplicate, EXIT + duration + SMS, same-day
re-ENTRY, unknown + revoked rejection with no writes, header/query auth
gating, fail-closed without `DEVICE_SECRET`, MIE-T001 two-items-one-session
+ shared gap, directory contents/auth, SMS outage/DEMO/no-token never
failing a tap. Node ≥22.18 type-stripping imports the `.ts` handler
directly (hence explicit `.ts` import extensions; esbuild resolves them
too — if a strict tsconfig arrives, enable `allowImportingTsExtensions`).

## Integration points for the core backend (not this part)

- **Card linking** must keep the MIE-T001 rule (2 Active items max, third
  link revokes oldest; everyone else 1) and should normalise `card_uid`
  on write (one canonical spelling — the unique index is on the exact
  string, so `43:28:…` and `4328…` Active rows for one physical card
  would not collide in the DB; this endpoint reads either spelling).
- **`mms_meta.state_version`**: this endpoint writes attendance directly
  and does not bump it. If the core repository keeps a stale-snapshot
  guard, decide whether device writes must bump it (needs an atomic
  increment — an RPC — to be race-safe) or whether per-table hydration
  makes it moot.
- **QR-scan path** should share these session semantics (same
  `ATT-YYYYMMDD-<personId>` row, Incomplete→Present) so phone scans and
  device taps interleave correctly; the tap gap here already counts QR
  events.
- Person `status` (e.g. Withdrawn student) is **not** checked, mirroring
  Code.gs: an Active card still records. Decide in core whether revoking
  the card on withdrawal is the enforcement point.

## Risks / open items

- **⚠️ Code.gs.final.txt regression**: the nicknameEn patch's Code.gs
  lost the security patch's two fixes — `MIN_TAP_GAP_MS` is back to `0`
  and the unknown-card throw is gone (diffed 2026-12-12). If that file is
  what's deployed now, unknown cards currently record blank-name
  attendance and there is no tap gap on the live system. This endpoint
  implements the secured behaviour regardless; the live Apps Script may
  want the two fixes re-applied until cutover. (Flagged to parent.)
- **Non-atomic session+event write**: PostgREST has no multi-table
  transaction. Session is written first (FK), then the event; if the
  event insert fails, the session is already updated and a retry inside
  5 minutes returns DUPLICATE (no double-record, but the event row and
  tapNumber count are missing one). An RPC (`record_device_tap`) doing
  lookup+gap+session+event in one transaction is the clean fix if this
  ever bites; not built here because schema changes are core's call.
- **Race**: two simultaneous taps for one person (device + phone QR) can
  both pass the gap check. `uq_attendance_open_session` only covers
  `status='Present'` open sessions, while app-open sessions are
  `Incomplete Session`, so the DB does not backstop duplicate opens.
  Single device + 5-min gap makes this unlikely; same RPC would fix it.
- Directory returns up to 1000 Active cards; firmware cache holds
  `MAX_CARDS 200` and silently keeps the first 200. Fine at current size
  (~20 students); revisit if enrolment grows past ~190 cards.
- SMS via `waitUntil`: if Netlify's context lacks it in the deployed
  runtime, the handler falls back to awaiting the send (≤5 s) — tap
  still succeeds, reply just slower.
