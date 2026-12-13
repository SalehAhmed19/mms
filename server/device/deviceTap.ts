// ESP32 NFC device endpoint (fast path) — MMS Supabase backend.
//
// Replaces the Apps Script Code.gs device path (doGet ?cardUid=... and
// ?action=nfc.directory). Framework-light: the Netlify function in
// netlify/functions/device-tap.ts is a thin adapter over the handlers
// here; tests inject a mocked fetch.
//
// Behaviour contract (mirrors Code.gs secured + nicknameEn, i.e.
// mms-security-patch + mms-nickname-en-patch combined):
//   * Auth: DEVICE_SECRET, constant-time compare. Primary transport is
//     the `x-device-secret` header. The legacy `syncSecret` query/body
//     field is accepted ONLY when env DEVICE_ALLOW_QUERY_SECRET=1
//     (transitional; query strings get logged — turn it off once the
//     firmware sends the header). Server fails CLOSED when
//     DEVICE_SECRET is not configured (Code.gs skipped auth when unset).
//   * Response envelope + data fields mirror Code.gs buildSuccess_ /
//     buildError_ / AttendanceService_.record exactly, so the firmware
//     only changes URL + secret transport. HTTP status is always 200
//     (Apps Script always returned 200; the firmware treats non-200 as
//     "No Connection" and would show the wrong LCD message).
//   * Unknown / revoked card -> rejected, no attendance written
//     (security patch behaviour; message "Unknown NFC card: <UID>").
//   * MIN_TAP_GAP 5 minutes per PERSON (not per card): a second tap
//     inside the gap returns the DUPLICATE shape, writes nothing,
//     sends no SMS. (attendance_events has no DUPLICATE event type in
//     the schema, unlike the old sheet, so no duplicate row is kept.)
//   * ENTRY/EXIT from today's (Asia/Dhaka) session: open session
//     (entry set, exit empty) -> EXIT; otherwise ENTRY. One session
//     row per person per day, id ATT-YYYYMMDD-<personId>, same as
//     Code.gs and the website. ENTRY status "Incomplete Session",
//     EXIT status "Present" (Left Early/Late/Excused preserved) —
//     the website's semantics. Re-ENTRY after EXIT the same day
//     reopens the same row keeping the original entry time (Code.gs
//     parity quirk, kept deliberately).
//   * MIE-T001's two Active items (ID card + key tag) are two
//     card_uids resolving to the same person_id, so they share the
//     one session: tap card = ENTRY, tap tag = EXIT. The "third link
//     revokes oldest" rule lives in the card-linking (core) code, not
//     here; this endpoint only ever reads Active bindings.
//   * Directory (GET ?action=nfc.directory / /api/v1/device/directory)
//     returns Active cards as { u, n, i }: u = bare-hex UID, n = LCD
//     display name, i = 1 when the person is currently inside (today's
//     Asia/Dhaka session: entry set, exit empty, status Present /
//     Incomplete Session / Late), else 0. The firmware fetches it on
//     boot so that after a power-cut restart an exit tap shows
//     "Goodbye", not "Welcome". Both of MIE-T001's items share one
//     session, so they always carry the same i. (Present alone would
//     never match a device ENTRY, which sets "Incomplete Session" —
//     see handleNfcDirectory.)
//   * Display name for the LCD: students.nickname_en (ASCII) else the
//     English full name with non-ASCII stripped, else "Student" —
//     Bangla never reaches the LCD (displayNameOf_ in Code.gs.final).
//   * Guardian SMS after a successful ENTRY/EXIT (see sms.ts); SMS
//     failure never fails the tap.
//   * Server time is authoritative; a client-supplied timestamp is
//     ignored (Code.gs accepted one — the firmware never sends it).
//
// Supabase access: plain PostgREST fetch, env SUPABASE_URL +
// SUPABASE_SECRET_KEY (SUPABASE_SERVICE_ROLE_KEY accepted as alias).
// `apikey` header always; `Authorization: Bearer` only for legacy JWT
// service_role keys — new sb_secret_ keys are apikey-only (same rule
// as import/import.mjs).
//
// NOTE on imports: explicit ".ts" extensions so Node's type-stripping
// can run the simulation tests directly; Netlify's esbuild bundler
// resolves them too. If a tsconfig with strict module resolution is
// added later, enable allowImportingTsExtensions or adjust.

import { notifyGuardianSms } from "./sms.ts";

export const MIN_TAP_GAP_MS = 5 * 60 * 1000;
export const DEVICE_OPERATOR_GET = "NFC_ESP32_GET";
export const DEVICE_OPERATOR_POST = "NFC_ESP32_POST";

export type DeviceEnv = {
  DEVICE_SECRET?: string;
  DEVICE_ALLOW_QUERY_SECRET?: string;
  SUPABASE_URL?: string;
  SUPABASE_SECRET_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  GREENWEB_TOKEN?: string;
  SMS_NOTIFY?: string;
  SMS_ENABLED?: string;
  SMS_MODE?: string;
};

export type FetchResponse = {
  ok: boolean;
  status: number;
  text: () => Promise<string>;
  headers?: { get: (name: string) => string | null };
};

export type FetchFn = (
  url: string,
  init?: Record<string, unknown>,
) => Promise<FetchResponse>;

export type DeviceDeps = {
  env: DeviceEnv;
  fetchFn: FetchFn;
  now?: () => Date;
  requestId?: string;
  logger?: Pick<Console, "log" | "error">;
  // Optional Netlify context.waitUntil: when present the SMS send is
  // scheduled there so the tap response returns immediately.
  waitUntil?: (promise: Promise<unknown>) => void;
};

export type TapInput = {
  method: string; // GET | POST
  cardUid?: string;
  // Secret candidates, in priority order. Header first.
  headerSecret?: string;
  querySecret?: string;
  source?: string;
};

export type Envelope = {
  success: boolean;
  message: string;
  data?: Record<string, unknown>;
  error?: { code: string; details: unknown[] };
  meta: { requestId: string };
};

// ---------------------------------------------------------------------
// Small helpers (mirroring Code.gs)
// ---------------------------------------------------------------------

export function constantTimeEquals(a: string, b: string): boolean {
  // Same algorithm as constantTimeEquals_ in Code.gs. Length mismatch
  // returns early there too; kept for parity (secret length is not
  // treated as sensitive here).
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function normalizeUid(raw: unknown): string {
  return String(raw || "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
}

// Stored card_uid format in nfc_cards is colon hex ("43:28:88:31");
// the firmware sends bare hex ("43288831"). Look up both spellings in
// one query so either storage format resolves.
export function colonUid(normalized: string): string {
  if (normalized.length < 2 || normalized.length % 2 !== 0) return normalized;
  return normalized.match(/.{2}/g)!.join(":");
}

// LCD name: nicknameEn (ASCII) -> English full name -> "Student".
// Identical to displayNameOf_ in Code.gs.final.txt.
export function displayNameOf(
  fullName: string,
  nicknameEn: string | null | undefined,
): string {
  const nk = String(nicknameEn || "").trim();
  if (nk && /^[\x20-\x7E]+$/.test(nk)) return nk.slice(0, 16);
  const fn = String(fullName || "")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return fn ? fn : "Student";
}

// Asia/Dhaka calendar date (YYYY-MM-DD) for an instant. Dhaka is
// UTC+6 year-round (no DST), but go through Intl like the rest of MMS.
export function dhakaDateString(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

// UTC instant of Asia/Dhaka midnight starting the given Dhaka date.
export function dhakaDayStartUtc(dhakaDate: string): Date {
  return new Date(`${dhakaDate}T00:00:00+06:00`);
}

function buildSuccess(
  requestId: string,
  message: string,
  data: Record<string, unknown>,
): Envelope {
  return { success: true, message, data, meta: { requestId } };
}

function buildError(
  requestId: string,
  code: string,
  message: string,
): Envelope {
  return {
    success: false,
    message,
    error: { code, details: [] },
    meta: { requestId },
  };
}

function newRequestId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return `req-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
}

// ---------------------------------------------------------------------
// PostgREST client (injectable fetch)
// ---------------------------------------------------------------------

type PgConfig = { baseUrl: string; key: string };

function pgConfig(env: DeviceEnv): PgConfig | null {
  const baseUrl = (env.SUPABASE_URL || "").trim().replace(/\/$/, "");
  const key = (
    env.SUPABASE_SECRET_KEY ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    ""
  ).trim();
  if (!baseUrl || !key) return null;
  return { baseUrl, key };
}

function pgHeaders(cfg: PgConfig): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: cfg.key,
    "Content-Type": "application/json",
  };
  // Legacy service_role JWT goes in Authorization too; new sb_secret_
  // keys are apikey-only (Bearer sb_secret_... is rejected).
  if (!cfg.key.startsWith("sb_secret_")) {
    headers.Authorization = `Bearer ${cfg.key}`;
  }
  return headers;
}

async function pgRequest(
  deps: DeviceDeps,
  cfg: PgConfig,
  method: string,
  pathAndQuery: string,
  body?: unknown,
  prefer?: string,
): Promise<unknown> {
  const headers = pgHeaders(cfg);
  if (prefer) headers.Prefer = prefer;
  const res = await deps.fetchFn(`${cfg.baseUrl}/rest/v1/${pathAndQuery}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(
      `PostgREST ${method} ${pathAndQuery.split("?")[0]} HTTP ${res.status}: ${text.slice(0, 300)}`,
    );
  }
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function asRows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function str(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

// ---------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------

function checkDeviceAuth(
  deps: DeviceDeps,
  input: { headerSecret?: string; querySecret?: string },
): { ok: true } | { ok: false; message: string } {
  const expected = (deps.env.DEVICE_SECRET || "").trim();
  if (!expected) {
    // Fail closed. Message contains "secret" so the firmware shows
    // "Auth Failed! / Check Secret" instead of "Not Recorded".
    return {
      ok: false,
      message: "Device secret not configured on server.",
    };
  }
  const headerSecret = String(input.headerSecret || "");
  if (headerSecret && constantTimeEquals(headerSecret, expected)) {
    return { ok: true };
  }
  const allowQuery = (deps.env.DEVICE_ALLOW_QUERY_SECRET || "").trim() === "1";
  const querySecret = String(input.querySecret || "");
  if (allowQuery && querySecret && constantTimeEquals(querySecret, expected)) {
    return { ok: true };
  }
  // Code.gs said "Invalid SYNC_SECRET token." — the firmware's
  // Auth-Failed check looks for lowercase "secret"/"AUTH" in the
  // message, which that text never matched. This wording keeps the
  // same envelope shape and makes the LCD show the right screen.
  return { ok: false, message: "Invalid device secret token." };
}

// ---------------------------------------------------------------------
// Tap handler
// ---------------------------------------------------------------------

type PersonProfile = {
  personId: string;
  personName: string; // official full name (records)
  personType: string; // STUDENT | TEACHER | STAFF
  nickname: string; // Bangla, SMS only
  nicknameEn: string; // ASCII, LCD only
  guardianPhone: string;
};

export async function handleDeviceTap(
  input: TapInput,
  deps: DeviceDeps,
): Promise<Envelope> {
  const requestId = deps.requestId || newRequestId();
  const logger = deps.logger || console;
  try {
    const auth = checkDeviceAuth(deps, input);
    if (!auth.ok) return buildError(requestId, "AUTH_REQUIRED", auth.message);

    const normUid = normalizeUid(input.cardUid);
    if (!normUid) {
      return buildError(
        requestId,
        "VALIDATION_ERROR",
        "Student ID, QR Token ID, or Card UID required.",
      );
    }

    const cfg = pgConfig(deps.env);
    if (!cfg) {
      logger.error("[DeviceTap] SUPABASE_URL / secret key env missing");
      return buildError(
        requestId,
        "INTERNAL_ERROR",
        "Device endpoint is not configured.",
      );
    }

    const now = deps.now ? deps.now() : new Date();
    const nowIso = now.toISOString();
    const todayDhaka = dhakaDateString(now);
    const compactDate = todayDhaka.replace(/-/g, "");
    const operatorId =
      String(input.method || "GET").toUpperCase() === "POST"
        ? DEVICE_OPERATOR_POST
        : DEVICE_OPERATOR_GET;

    // 1) Single indexed lookup: Active binding for this card_uid
    //    (uq_nfc_card_uid_active). Both stored spellings checked.
    const uidVariants = Array.from(new Set([normUid, colonUid(normUid)]));
    const orFilter =
      uidVariants.length === 1
        ? `card_uid=eq.${encodeURIComponent(uidVariants[0])}`
        : `or=(${uidVariants
            .map((u) => `card_uid.eq.${encodeURIComponent(u)}`)
            .join(",")})`;
    const cardRows = asRows(
      await pgRequest(
        deps,
        cfg,
        "GET",
        `nfc_cards?select=nfc_card_id,card_uid,person_id,person_name,person_type,token_value,status&status=eq.Active&${orFilter}&limit=1`,
      ),
    );
    const card = cardRows[0];
    if (!card || !str(card.person_id)) {
      // Unknown or revoked card: reject, write nothing. Same message
      // the security-patched Code.gs throws.
      return buildError(
        requestId,
        "INTERNAL_ERROR",
        `Unknown NFC card: ${normUid}`,
      );
    }

    const personId = str(card.person_id);
    const personType = str(card.person_type).toUpperCase() || "STUDENT";
    const storedCardUid = str(card.card_uid) || normUid;

    // 2) Person profile + active QR token + today's session + today's
    //    events, in parallel. (Profile table depends on person_type.)
    const profilePath =
      personType === "TEACHER"
        ? `teachers?select=teacher_id,full_name,status&teacher_id=eq.${encodeURIComponent(personId)}&limit=1`
        : personType === "STAFF"
          ? `staff?select=staff_id,full_name,status&staff_id=eq.${encodeURIComponent(personId)}&limit=1`
          : `students?select=student_id,full_name,nickname,nickname_en,guardian_phone,status&student_id=eq.${encodeURIComponent(personId)}&limit=1`;
    const dayStartIso = dhakaDayStartUtc(todayDhaka).toISOString();
    const [profileRowsRaw, qrRowsRaw, sessionRowsRaw, eventRowsRaw] =
      await Promise.all([
        pgRequest(deps, cfg, "GET", profilePath),
        pgRequest(
          deps,
          cfg,
          "GET",
          `qr_tokens?select=qr_token_id&person_id=eq.${encodeURIComponent(personId)}&status=eq.Active&limit=1`,
        ),
        pgRequest(
          deps,
          cfg,
          "GET",
          `attendance_sessions?select=attendance_id,person_id,person_name,person_type,batch_id,session_date,entry_timestamp,exit_timestamp,entry_method,exit_method,duration_minutes,status,entry_operator_id,exit_operator_id,qr_token_id&person_id=eq.${encodeURIComponent(personId)}&session_date=eq.${todayDhaka}&limit=1`,
        ),
        pgRequest(
          deps,
          cfg,
          "GET",
          `attendance_events?select=attendance_event_id,event_type,event_timestamp&person_id=eq.${encodeURIComponent(personId)}&event_timestamp=gte.${encodeURIComponent(dayStartIso)}&order=event_timestamp.desc`,
        ),
      ]);

    const profileRow = asRows(profileRowsRaw)[0];
    const person: PersonProfile = {
      personId,
      personName: str(profileRow?.full_name) || str(card.person_name),
      personType,
      nickname: str(profileRow?.nickname).trim(),
      nicknameEn: str(profileRow?.nickname_en).trim(),
      guardianPhone: str(profileRow?.guardian_phone).trim(),
    };
    if (!person.personName) {
      // Binding exists but the person record is gone/blank: treat like
      // the secured Code.gs (no blank-name attendance).
      return buildError(
        requestId,
        "INTERNAL_ERROR",
        `Unknown NFC card: ${normUid}`,
      );
    }
    const lcdName = displayNameOf(person.personName, person.nicknameEn);
    const qrTokenId =
      str(asRows(qrRowsRaw)[0]?.qr_token_id) || `UID-${normUid}`;
    const session = asRows(sessionRowsRaw)[0];
    const todayEvents = asRows(eventRowsRaw).filter(
      (e) => str(e.event_type) === "ENTRY" || str(e.event_type) === "EXIT",
    );

    // 3) 5-minute tap gap, per person (both of MIE-T001's items share
    //    it, and a QR scan moments before also counts — same as the
    //    sheet version, which looked at all of today's events).
    const lastEvent = todayEvents[0];
    const lastEventMs = lastEvent
      ? new Date(str(lastEvent.event_timestamp)).getTime()
      : NaN;
    if (
      Number.isFinite(lastEventMs) &&
      Math.abs(now.getTime() - lastEventMs) < MIN_TAP_GAP_MS
    ) {
      const remainingMin = Math.max(
        1,
        Math.ceil(
          (MIN_TAP_GAP_MS - Math.abs(now.getTime() - lastEventMs)) / 60000,
        ),
      );
      const dupEventId = `EVT-${compactDate}-${personId}-DUP-${now.getTime() % 1000000}`;
      const data = {
        eventId: dupEventId,
        attendanceId: "",
        studentId: personId,
        personId,
        personName: lcdName,
        qrTokenId,
        cardUid: normUid,
        eventType: "DUPLICATE",
        ignoredDuplicate: true,
        remainingCooldownMinutes: remainingMin,
        status: "DUPLICATE_IGNORED",
        timestamp: nowIso,
        message: `Duplicate tap within cooldown (${remainingMin} min remaining). Session not updated.`,
      };
      return buildSuccess(
        requestId,
        "Duplicate tap within cooldown ignored; attendance session not updated",
        data,
      );
    }

    // 4) ENTRY/EXIT decision from today's open session.
    const hasOpenSession = Boolean(
      session && session.entry_timestamp && !session.exit_timestamp,
    );
    const eventType = hasOpenSession ? "EXIT" : "ENTRY";
    const tapNumber = todayEvents.length + 1;
    const attendanceId =
      str(session?.attendance_id) || `ATT-${compactDate}-${personId}`;
    const eventId = `EVT-${compactDate}-${personId}-${now.getTime().toString(36).toUpperCase()}${Math.floor(
      Math.random() * 1296,
    )
      .toString(36)
      .toUpperCase()
      .padStart(2, "0")}`;

    let sessionStatus: string;
    if (eventType === "ENTRY") {
      sessionStatus = "Incomplete Session";
      if (session) {
        // Reopen today's row. Two cases, both mirroring Code.gs /
        // website: (a) Absent/Excused placeholder with no entry yet
        // -> entry starts now; (b) already exited -> keep the
        // original entry time/operator, clear the exit.
        const hadEntry = Boolean(session.entry_timestamp);
        await pgRequest(
          deps,
          cfg,
          "PATCH",
          `attendance_sessions?attendance_id=eq.${encodeURIComponent(attendanceId)}`,
          {
            person_name: person.personName,
            entry_timestamp: hadEntry ? str(session.entry_timestamp) : nowIso,
            exit_timestamp: null,
            exit_method: null,
            exit_operator_id: null,
            duration_minutes: null,
            entry_method: hadEntry ? str(session.entry_method) || "NFC" : "NFC",
            entry_operator_id: hadEntry
              ? str(session.entry_operator_id) || operatorId
              : operatorId,
            status: sessionStatus,
            qr_token_id: str(session.qr_token_id) || qrTokenId,
            updated_at: nowIso,
          },
          "return=minimal",
        );
      } else {
        // batch_id from the student's active enrollment (what
        // mergeDeviceScanIntoState_ did). Best-effort: a failure
        // here must not lose the tap.
        let batchId: string | null = null;
        if (personType === "STUDENT") {
          try {
            const enr = asRows(
              await pgRequest(
                deps,
                cfg,
                "GET",
                `enrollments?select=batch_id&student_id=eq.${encodeURIComponent(personId)}&status=eq.Active&limit=1`,
              ),
            );
            batchId = str(enr[0]?.batch_id) || null;
          } catch (enrErr) {
            logger.error("[DeviceTap] enrollment lookup failed:", enrErr);
          }
        }
        await pgRequest(
          deps,
          cfg,
          "POST",
          "attendance_sessions",
          {
            attendance_id: attendanceId,
            person_id: personId,
            person_name: person.personName,
            person_type: personType,
            batch_id: batchId,
            session_date: todayDhaka,
            entry_timestamp: nowIso,
            exit_timestamp: null,
            entry_method: "NFC",
            exit_method: null,
            duration_minutes: null,
            status: sessionStatus,
            entry_operator_id: operatorId,
            exit_operator_id: null,
            qr_token_id: qrTokenId,
            created_at: nowIso,
            updated_at: nowIso,
          },
          "return=minimal",
        );
      }
    } else {
      // EXIT: close the open session.
      const entryMs = new Date(str(session!.entry_timestamp)).getTime();
      const durationMinutes = Number.isFinite(entryMs)
        ? Math.max(1, Math.round((now.getTime() - entryMs) / 60000))
        : null;
      const prevStatus = str(session!.status);
      sessionStatus =
        prevStatus === "Left Early" ||
        prevStatus === "Late" ||
        prevStatus === "Excused"
          ? prevStatus
          : "Present";
      await pgRequest(
        deps,
        cfg,
        "PATCH",
        `attendance_sessions?attendance_id=eq.${encodeURIComponent(attendanceId)}`,
        {
          person_name: person.personName,
          exit_timestamp: nowIso,
          exit_method: "NFC",
          exit_operator_id: operatorId,
          duration_minutes: durationMinutes,
          status: sessionStatus,
          qr_token_id: str(session!.qr_token_id) || qrTokenId,
          updated_at: nowIso,
        },
        "return=minimal",
      );
    }

    // 5) Event row. Session first (FK), then event. PostgREST has no
    //    multi-table transaction; if this insert fails the session is
    //    already updated and the 5-minute gap makes a retry return
    //    DUPLICATE instead of double-recording. See DEVICE-NOTES.md.
    await pgRequest(
      deps,
      cfg,
      "POST",
      "attendance_events",
      {
        attendance_event_id: eventId,
        attendance_id: attendanceId,
        person_id: personId,
        person_type: personType,
        qr_token_id: qrTokenId,
        event_type: eventType,
        scan_method: "NFC",
        nfc_card_uid: storedCardUid,
        event_timestamp: nowIso,
        operator_id: operatorId,
        device_reference: "ESP32 NFC Reader",
        status: "Recorded",
        created_at: nowIso,
      },
      "return=minimal",
    );

    // 6) Audit log (Code.gs AuditService_.log parity). Best-effort.
    try {
      await pgRequest(
        deps,
        cfg,
        "POST",
        "audit_logs",
        {
          audit_id: `AUD-${now.getTime()}-${Math.floor(Math.random() * 1e6)}`,
          user_id: operatorId,
          user_name: "NFC Reader",
          user_role: "STAFF",
          action_type: `ATTENDANCE_${eventType}`,
          affected_entity: "AttendanceEvent",
          affected_record_id: eventId,
          updated_value: {
            personId,
            eventType,
            tapNumber,
            status: sessionStatus,
            qrTokenId,
            cardUid: normUid,
          },
          event_timestamp: nowIso,
          request_id: requestId,
          created_at: nowIso,
        },
        "return=minimal",
      );
    } catch (auditErr) {
      logger.error("[DeviceTap] audit log failed:", auditErr);
    }

    // 7) Guardian SMS — after success, never blocks/fails the tap.
    const smsPromise = notifyGuardianSms({
      env: deps.env,
      fetchFn: deps.fetchFn,
      student: {
        fullName: person.personName,
        nickname: person.nickname,
        guardianPhone: person.guardianPhone,
      },
      personType,
      eventType,
      tapDate: now,
      logger,
    });
    if (deps.waitUntil) {
      deps.waitUntil(smsPromise);
    } else {
      await smsPromise; // notifyGuardianSms never throws
    }

    const data = {
      eventId,
      attendanceId,
      studentId: personId,
      personId,
      personName: lcdName,
      qrTokenId,
      cardUid: normUid,
      eventType,
      tapNumber,
      ignoredDuplicate: false,
      status: sessionStatus,
      timestamp: nowIso,
    };
    return buildSuccess(
      requestId,
      `Attendance ${eventType} recorded (${sessionStatus})`,
      data,
    );
  } catch (err) {
    logger.error(`[DeviceTap][${requestId}]`, err);
    return buildError(
      requestId,
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Unable to process request.",
    );
  }
}

// ---------------------------------------------------------------------
// Directory handler (firmware card cache, v10+)
// ---------------------------------------------------------------------
// GET ?action=nfc.directory (or /api/v1/device/directory)
// -> { success, message: "NFC directory fetched",
//      data: { count, cards: [{ u: "43288831", n: "Rafi", i: 1 }, ...] } }
// Same DEVICE_SECRET auth as the tap handler. Only Active cards.
// i = inside flag: 1 when the person has an open session TODAY
// (Asia/Dhaka) — entry_timestamp set, exit_timestamp empty, status
// Present / Incomplete Session / Late — else 0. The firmware fetches
// the directory on boot, so after a power-cut restart it knows who is
// already inside and an exit tap shows "Goodbye", not "Welcome".
// Notes on the status set: a device/QR ENTRY sets "Incomplete
// Session" (EXIT sets "Present"), so Present-only would report
// everybody as outside and defeat the flag; Present-open rows (e.g.
// manual/website entry) and Late-open rows are inside too. Scoping to
// today keeps historical unclosed "Incomplete Session" rows (15 in
// the imported history) from marking people inside forever, and
// mirrors the tap handler, whose ENTRY/EXIT decision also only looks
// at today's session. MIE-T001's two items resolve to one person_id,
// so both cards get the same i from the shared session.
// The firmware substring-parses "u":"..." / "n":"..." pairs, so the
// JSON must stay compact (JSON.stringify) with u before n; i rides
// after n so the "u":"...","n":"..." substring stays contiguous.

export async function handleNfcDirectory(
  input: { headerSecret?: string; querySecret?: string },
  deps: DeviceDeps,
): Promise<Envelope> {
  const requestId = deps.requestId || newRequestId();
  const logger = deps.logger || console;
  try {
    const auth = checkDeviceAuth(deps, input);
    if (!auth.ok) return buildError(requestId, "AUTH_REQUIRED", auth.message);

    const cfg = pgConfig(deps.env);
    if (!cfg) {
      logger.error("[DeviceDirectory] SUPABASE_URL / secret key env missing");
      return buildError(
        requestId,
        "INTERNAL_ERROR",
        "Device endpoint is not configured.",
      );
    }

    const now = deps.now ? deps.now() : new Date();
    const todayDhaka = dhakaDateString(now);

    const [cardRowsRaw, studentRowsRaw, openSessionRowsRaw] = await Promise.all(
      [
        pgRequest(
          deps,
          cfg,
          "GET",
          "nfc_cards?select=card_uid,person_id,person_name,person_type&status=eq.Active&order=person_id.asc&limit=1000",
        ),
        pgRequest(
          deps,
          cfg,
          "GET",
          "students?select=student_id,nickname_en&nickname_en=not.is.null&limit=1000",
        ),
        // Today's open sessions (entered, not yet exited). Status is
        // filtered below so the inside rule stays readable/testable.
        pgRequest(
          deps,
          cfg,
          "GET",
          `attendance_sessions?select=person_id,entry_timestamp,exit_timestamp,status&session_date=eq.${todayDhaka}&entry_timestamp=not.is.null&exit_timestamp=is.null&limit=1000`,
        ),
      ],
    );

    const nickEnById = new Map<string, string>();
    for (const st of asRows(studentRowsRaw)) {
      const nk = str(st.nickname_en).trim();
      if (st.student_id && nk) nickEnById.set(str(st.student_id), nk);
    }

    const insidePersonIds = new Set<string>();
    for (const s of asRows(openSessionRowsRaw)) {
      const status = str(s.status);
      if (
        s.person_id &&
        s.entry_timestamp &&
        !s.exit_timestamp &&
        (status === "Present" ||
          status === "Incomplete Session" ||
          status === "Late")
      ) {
        insidePersonIds.add(str(s.person_id));
      }
    }

    const cards: { u: string; n: string; i: 0 | 1 }[] = [];
    for (const c of asRows(cardRowsRaw)) {
      const u = normalizeUid(c.card_uid);
      const personName = str(c.person_name);
      if (!u || !personName) continue;
      cards.push({
        u,
        n: displayNameOf(personName, nickEnById.get(str(c.person_id))),
        i: insidePersonIds.has(str(c.person_id)) ? 1 : 0,
      });
    }

    return buildSuccess(requestId, "NFC directory fetched", {
      count: cards.length,
      cards,
    });
  } catch (err) {
    logger.error(`[DeviceDirectory][${requestId}]`, err);
    return buildError(
      requestId,
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Unable to process request.",
    );
  }
}
