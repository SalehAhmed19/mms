// Local simulation tests for the ESP32 device endpoint.
// Mocked PostgREST + Greenweb fetch; no network, no live writes.
// Run:  node backend/server/device/tests/device-tap.simulation.test.mjs
// (Node >= 22.18 type-stripping imports the .ts handler directly.)

import assert from "node:assert/strict";
import {
  handleDeviceTap,
  handleNfcDirectory,
  displayNameOf,
  normalizeUid,
  colonUid,
} from "../deviceTap.ts";
import { buildAttendanceSmsText, formatTimeBn12 } from "../sms.ts";

// ---------------------------------------------------------------------
// In-memory PostgREST mock (only the filter shapes the handler uses)
// ---------------------------------------------------------------------
function makeDb() {
  return {
    students: [
      {
        student_id: "MIE-S005",
        full_name: "Rafiul Islam Rafi",
        nickname: "রাফি",
        nickname_en: "Rafi",
        guardian_phone: "01712345678",
        status: "Active",
      },
      {
        student_id: "MIE-S009",
        full_name: "Tangimul Shoad",
        nickname: "",
        nickname_en: null,
        guardian_phone: "",
        status: "Active",
      },
    ],
    teachers: [
      {
        teacher_id: "MIE-T001",
        full_name: "Saleh Ahmed Mahin",
        status: "Active",
      },
    ],
    staff: [],
    nfc_cards: [
      {
        nfc_card_id: "NFC-1",
        card_uid: "43:28:88:31",
        person_id: "MIE-S005",
        person_name: "Rafiul Islam Rafi",
        person_type: "STUDENT",
        token_value: "MIEQR-S-AAA",
        status: "Active",
      },
      {
        nfc_card_id: "NFC-2",
        card_uid: "AA:11:BB:22",
        person_id: "MIE-T001",
        person_name: "Saleh Ahmed Mahin",
        person_type: "TEACHER",
        token_value: "MIEQR-T-AAA",
        status: "Active",
      },
      {
        // Owner's key tag: second Active item, same person.
        nfc_card_id: "NFC-3",
        card_uid: "CC:33:DD:44",
        person_id: "MIE-T001",
        person_name: "Saleh Ahmed Mahin",
        person_type: "TEACHER",
        token_value: "MIEQR-T-BBB",
        status: "Active",
      },
      {
        nfc_card_id: "NFC-4",
        card_uid: "99:88:77:66",
        person_id: "MIE-S009",
        person_name: "Tangimul Shoad",
        person_type: "STUDENT",
        token_value: "MIEQR-S-BBB",
        status: "Revoked",
      },
    ],
    qr_tokens: [
      {
        qr_token_id: "QRT-1796033144723-5674",
        person_id: "MIE-S005",
        person_type: "STUDENT",
        status: "Active",
      },
    ],
    enrollments: [
      { student_id: "MIE-S005", batch_id: "BAT-001", status: "Active" },
    ],
    attendance_sessions: [],
    attendance_events: [],
    audit_logs: [],
  };
}

const PK = {
  attendance_sessions: "attendance_id",
  attendance_events: "attendance_event_id",
  audit_logs: "audit_id",
};

function matchFilter(row, key, expr) {
  if (expr.startsWith("eq.")) return String(row[key] ?? "") === expr.slice(3);
  if (expr.startsWith("gte."))
    return String(row[key] ?? "") >= expr.slice(4);
  if (expr === "not.is.null") return row[key] !== null && row[key] !== undefined;
  throw new Error(`mock: unsupported filter ${key}=${expr}`);
}

function applyQuery(rows, params) {
  let out = rows.slice();
  for (const [key, value] of params.entries()) {
    if (["select", "order", "limit"].includes(key)) continue;
    if (key === "or") {
      // or=(card_uid.eq.X,card_uid.eq.Y)
      const inner = value.replace(/^\(|\)$/g, "");
      const clauses = inner.split(",").map((c) => {
        const dot = c.indexOf(".");
        return [c.slice(0, dot), c.slice(dot + 1)];
      });
      out = out.filter((row) =>
        clauses.some(([k, expr]) => matchFilter(row, k, expr)),
      );
    } else {
      out = out.filter((row) => matchFilter(row, key, value));
    }
  }
  const order = params.get("order");
  if (order) {
    const [col, dir] = order.split(".");
    out.sort((a, b) =>
      dir === "desc"
        ? String(b[col]).localeCompare(String(a[col]))
        : String(a[col]).localeCompare(String(b[col])),
    );
  }
  const limit = params.get("limit");
  if (limit) out = out.slice(0, Number(limit));
  return out;
}

function makeFetch(db, smsCalls, opts = {}) {
  return async (url, init = {}) => {
    const respond = (status, bodyObj) => ({
      ok: status >= 200 && status < 300,
      status,
      text: async () =>
        typeof bodyObj === "string" ? bodyObj : JSON.stringify(bodyObj),
      headers: { get: () => null },
    });

    if (url.startsWith("https://api.greenweb.com.bd/")) {
      if (opts.smsThrows) throw new Error("greenweb unreachable (mock)");
      const form = new URLSearchParams(init.body);
      smsCalls.push({
        token: form.get("token"),
        to: form.get("to"),
        message: form.get("message"),
      });
      return respond(200, "Ok: SMS SENT (mock)");
    }

    const u = new URL(url);
    const table = u.pathname.split("/rest/v1/")[1];
    if (!db[table]) return respond(404, { message: `no table ${table}` });
    // Auth headers the handler must send:
    assert.equal(init.headers.apikey, "sb_secret_testkey");
    assert.equal(
      init.headers.Authorization,
      undefined,
      "sb_secret_ keys must be apikey-only",
    );

    const method = init.method || "GET";
    if (method === "GET") {
      return respond(200, applyQuery(db[table], u.searchParams));
    }
    if (method === "POST") {
      const row = JSON.parse(init.body);
      const pk = PK[table];
      if (pk && db[table].some((r) => r[pk] === row[pk])) {
        return respond(409, { message: "duplicate key (mock)" });
      }
      db[table].push(row);
      return respond(201, "");
    }
    if (method === "PATCH") {
      const patch = JSON.parse(init.body);
      const matched = applyQuery(db[table], u.searchParams);
      for (const row of matched) Object.assign(row, patch);
      return respond(204, "");
    }
    return respond(405, { message: method });
  };
}

// ---------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------
const BASE_ENV = {
  DEVICE_SECRET: "test-device-secret-0123456789",
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SECRET_KEY: "sb_secret_testkey",
  GREENWEB_TOKEN: "test-greenweb-token",
  SMS_NOTIFY: "ALL",
};

// 2026-12-15 16:05 Asia/Dhaka = 10:05 UTC
let clock = new Date("2026-12-15T10:05:00.000Z");
const advanceMin = (m) => {
  clock = new Date(clock.getTime() + m * 60000);
};

function deps(db, smsCalls, envOverrides = {}, fetchOpts = {}) {
  return {
    env: { ...BASE_ENV, ...envOverrides },
    fetchFn: makeFetch(db, smsCalls, fetchOpts),
    now: () => new Date(clock),
    logger: { log: () => {}, error: () => {} },
  };
}

const tap = (db, sms, uid, extra = {}, env = {}, fetchOpts = {}) =>
  handleDeviceTap(
    {
      method: "GET",
      cardUid: uid,
      headerSecret: BASE_ENV.DEVICE_SECRET,
      ...extra,
    },
    deps(db, sms, env, fetchOpts),
  );

// Firmware jsonField() equivalent (substring parse, as in the .ino)
function firmwareField(body, field) {
  const needle = `"${field}":"`;
  const i = body.indexOf(needle);
  if (i < 0) return "";
  const start = i + needle.length;
  return body.slice(start, body.indexOf('"', start));
}

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

// ---------------------------------------------------------------------
// Unit bits
// ---------------------------------------------------------------------
check("normalizeUid / colonUid", () => {
  assert.equal(normalizeUid("43:28:88:31"), "43288831");
  assert.equal(colonUid("43288831"), "43:28:88:31");
});

check("displayNameOf never sends Bangla to LCD", () => {
  assert.equal(displayNameOf("Rafiul Islam Rafi", "Rafi"), "Rafi");
  assert.equal(displayNameOf("Rafiul Islam Rafi", ""), "Rafiul Islam Rafi");
  assert.equal(displayNameOf("রাফিউল ইসলাম", ""), "Student");
  assert.equal(displayNameOf("Rafiul Islam", "রাফি"), "Rafiul Islam");
  assert.equal(displayNameOf("X", "A".repeat(20)), "A".repeat(16));
});

check("SMS text: Bangla nickname, 12h + day-part", () => {
  assert.equal(formatTimeBn12(clock), "বিকাল ৪:০৫");
  assert.equal(
    buildAttendanceSmsText(
      { fullName: "Rafiul Islam Rafi", nickname: "রাফি" },
      "ENTRY",
      clock,
    ),
    "Mentorium: রাফি আজ বিকাল ৪:০৫-এ উপস্থিত হয়েছে।",
  );
  assert.equal(
    buildAttendanceSmsText({ fullName: "Rafiul Islam" }, "EXIT", clock),
    "Mentorium: Rafiul আজ বিকাল ৪:০৫-এ চলে গেছে।",
  );
});

// ---------------------------------------------------------------------
// Main flow: ENTRY -> duplicate -> EXIT -> re-ENTRY
// ---------------------------------------------------------------------
const db = makeDb();
const sms = [];

const entry = await tap(db, sms, "43288831");
check("ENTRY: envelope + data mirror Code.gs shape", () => {
  assert.equal(entry.success, true);
  assert.equal(
    entry.message,
    "Attendance ENTRY recorded (Incomplete Session)",
  );
  assert.deepEqual(Object.keys(entry.data), [
    "eventId",
    "attendanceId",
    "studentId",
    "personId",
    "personName",
    "qrTokenId",
    "cardUid",
    "eventType",
    "tapNumber",
    "ignoredDuplicate",
    "status",
    "timestamp",
  ]);
  assert.equal(entry.data.personName, "Rafi"); // nicknameEn, not Bangla
  assert.equal(entry.data.eventType, "ENTRY");
  assert.equal(entry.data.tapNumber, 1);
  assert.equal(entry.data.attendanceId, "ATT-20261215-MIE-S005");
  assert.equal(entry.data.qrTokenId, "QRT-1796033144723-5674");
  assert.equal(entry.data.cardUid, "43288831");
  assert.equal(entry.data.timestamp, "2026-12-15T10:05:00.000Z");
});

check("ENTRY: session + event + audit rows written", () => {
  assert.equal(db.attendance_sessions.length, 1);
  const s = db.attendance_sessions[0];
  assert.equal(s.status, "Incomplete Session");
  assert.equal(s.batch_id, "BAT-001");
  assert.equal(s.entry_method, "NFC");
  assert.equal(s.entry_operator_id, "NFC_ESP32_GET");
  assert.equal(s.session_date, "2026-12-15");
  assert.equal(db.attendance_events.length, 1);
  assert.equal(db.attendance_events[0].event_type, "ENTRY");
  assert.equal(db.attendance_events[0].nfc_card_uid, "43:28:88:31");
  assert.equal(db.attendance_events[0].device_reference, "ESP32 NFC Reader");
  assert.equal(db.audit_logs.length, 1);
  assert.equal(db.audit_logs[0].action_type, "ATTENDANCE_ENTRY");
});

check("ENTRY: guardian SMS sent (Bangla nickname, +880 normalised)", () => {
  assert.equal(sms.length, 1);
  assert.equal(sms[0].to, "+8801712345678");
  assert.equal(
    sms[0].message,
    "Mentorium: রাফি আজ বিকাল ৪:০৫-এ উপস্থিত হয়েছে।",
  );
});

check("firmware substring parsing works on the body", () => {
  const body = JSON.stringify(entry);
  assert.ok(body.includes('"success":true'));
  assert.equal(firmwareField(body, "personName"), "Rafi");
  assert.equal(firmwareField(body, "eventType"), "ENTRY");
  assert.equal(firmwareField(body, "timestamp"), "2026-12-15T10:05:00.000Z");
});

advanceMin(2);
const dup = await tap(db, sms, "43288831");
check("tap gap: 2 min later -> DUPLICATE, nothing written, no SMS", () => {
  assert.equal(dup.success, true);
  assert.equal(
    dup.message,
    "Duplicate tap within cooldown ignored; attendance session not updated",
  );
  assert.equal(dup.data.eventType, "DUPLICATE");
  assert.equal(dup.data.ignoredDuplicate, true);
  assert.equal(dup.data.remainingCooldownMinutes, 3);
  assert.equal(dup.data.status, "DUPLICATE_IGNORED");
  assert.equal(dup.data.attendanceId, "");
  assert.equal(db.attendance_events.length, 1);
  assert.equal(db.attendance_sessions[0].exit_timestamp, null);
  assert.equal(sms.length, 1);
});

advanceMin(4); // 6 min after ENTRY
const exit = await tap(db, sms, "43288831");
check("EXIT: closes session, Present, duration, EXIT SMS", () => {
  assert.equal(exit.success, true);
  assert.equal(exit.message, "Attendance EXIT recorded (Present)");
  assert.equal(exit.data.eventType, "EXIT");
  assert.equal(exit.data.tapNumber, 2);
  const s = db.attendance_sessions[0];
  assert.equal(s.status, "Present");
  assert.equal(s.duration_minutes, 6);
  assert.equal(s.exit_method, "NFC");
  assert.equal(db.attendance_events.length, 2);
  assert.equal(sms.length, 2);
  assert.equal(
    sms[1].message,
    "Mentorium: রাফি আজ বিকাল ৪:১১-এ চলে গেছে।",
  );
});

advanceMin(6);
const reEntry = await tap(db, sms, "43288831");
check("re-ENTRY same day reopens same row, original entry kept", () => {
  assert.equal(reEntry.data.eventType, "ENTRY");
  assert.equal(reEntry.data.tapNumber, 3);
  assert.equal(db.attendance_sessions.length, 1);
  const s = db.attendance_sessions[0];
  assert.equal(s.entry_timestamp, "2026-12-15T10:05:00.000Z");
  assert.equal(s.exit_timestamp, null);
  assert.equal(s.status, "Incomplete Session");
});

// ---------------------------------------------------------------------
// Unknown / revoked card
// ---------------------------------------------------------------------
const eventsBefore = db.attendance_events.length;
const unknown = await tap(db, sms, "DEADBEEF");
check("unknown card rejected, no writes (secured Code.gs shape)", () => {
  assert.equal(unknown.success, false);
  assert.equal(unknown.error.code, "INTERNAL_ERROR");
  assert.equal(unknown.message, "Unknown NFC card: DEADBEEF");
  assert.equal(db.attendance_events.length, eventsBefore);
});

const revoked = await tap(db, sms, "99887766");
check("revoked card rejected like unknown", () => {
  assert.equal(revoked.success, false);
  assert.equal(revoked.message, "Unknown NFC card: 99887766");
  assert.equal(db.attendance_events.length, eventsBefore);
});

// ---------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------
const badAuth = await tap(db, sms, "43288831", { headerSecret: "wrong" });
check("wrong header secret -> AUTH_REQUIRED, LCD-friendly message", () => {
  assert.equal(badAuth.success, false);
  assert.equal(badAuth.error.code, "AUTH_REQUIRED");
  assert.ok(badAuth.message.includes("secret")); // firmware Auth Failed check
});

const queryOnly = await tap(db, sms, "43288831", {
  headerSecret: "",
  querySecret: BASE_ENV.DEVICE_SECRET,
});
check("query secret rejected by default", () => {
  assert.equal(queryOnly.success, false);
  assert.equal(queryOnly.error.code, "AUTH_REQUIRED");
});

advanceMin(6);
const queryAllowed = await tap(
  db,
  sms,
  "43288831",
  { headerSecret: "", querySecret: BASE_ENV.DEVICE_SECRET },
  { DEVICE_ALLOW_QUERY_SECRET: "1" },
);
check("query secret accepted only with DEVICE_ALLOW_QUERY_SECRET=1", () => {
  assert.equal(queryAllowed.success, true);
  assert.equal(queryAllowed.data.eventType, "EXIT"); // closes re-ENTRY
});

const noSecretEnv = await handleDeviceTap(
  { method: "GET", cardUid: "43288831", headerSecret: "anything" },
  deps(db, sms, { DEVICE_SECRET: "" }),
);
check("DEVICE_SECRET unset on server -> fail closed", () => {
  assert.equal(noSecretEnv.success, false);
  assert.equal(noSecretEnv.error.code, "AUTH_REQUIRED");
});

// ---------------------------------------------------------------------
// MIE-T001 two Active items share one session
// ---------------------------------------------------------------------
advanceMin(6);
const tEntry = await tap(db, sms, "AA11BB22"); // ID card
advanceMin(6);
const tExit = await tap(db, sms, "CC33DD44"); // key tag
check("MIE-T001: card ENTRY, tag EXIT, one shared session, no SMS", () => {
  assert.equal(tEntry.data.eventType, "ENTRY");
  assert.equal(tEntry.data.personName, "Saleh Ahmed Mahin");
  assert.equal(tExit.data.eventType, "EXIT");
  assert.equal(tExit.data.attendanceId, tEntry.data.attendanceId);
  assert.equal(tExit.data.attendanceId, "ATT-20261215-MIE-T001");
  const tSessions = db.attendance_sessions.filter(
    (s) => s.person_id === "MIE-T001",
  );
  assert.equal(tSessions.length, 1);
  assert.equal(tSessions[0].status, "Present");
  assert.equal(sms.filter((m) => m.message.includes("Saleh")).length, 0);
});

advanceMin(2);
const tDup = await tap(db, sms, "AA11BB22");
check("MIE-T001: tap gap is per person across both items", () => {
  assert.equal(tDup.data.eventType, "DUPLICATE");
});

// ---------------------------------------------------------------------
// Directory
// ---------------------------------------------------------------------
const dir = await handleNfcDirectory(
  { headerSecret: BASE_ENV.DEVICE_SECRET },
  deps(db, sms),
);
check("directory: Active only, stripped UID, nicknameEn name", () => {
  assert.equal(dir.success, true);
  assert.equal(dir.message, "NFC directory fetched");
  assert.equal(dir.data.count, 3); // student + both MIE-T001 items
  const body = JSON.stringify(dir);
  assert.ok(body.includes('"u":"43288831","n":"Rafi"'));
  assert.ok(body.includes('"u":"AA11BB22","n":"Saleh Ahmed Mahin"'));
  assert.ok(body.includes('"u":"CC33DD44","n":"Saleh Ahmed Mahin"'));
  assert.ok(!body.includes("99887766")); // revoked excluded
});

const dirBad = await handleNfcDirectory(
  { headerSecret: "wrong" },
  deps(db, sms),
);
check("directory requires auth", () => {
  assert.equal(dirBad.success, false);
  assert.equal(dirBad.error.code, "AUTH_REQUIRED");
});

// ---------------------------------------------------------------------
// SMS failure / modes never fail the tap
// ---------------------------------------------------------------------
advanceMin(10);
const smsDown = await tap(db, sms, "43288831", {}, {}, { smsThrows: true });
check("Greenweb unreachable -> tap still succeeds", () => {
  assert.equal(smsDown.success, true);
  assert.equal(smsDown.data.eventType, "ENTRY");
});

advanceMin(6);
const smsCountBefore = sms.length;
const demoTap = await tap(db, sms, "43288831", {}, { SMS_MODE: "DEMO" });
check("SMS_MODE=DEMO uses demo token, tap succeeds", () => {
  assert.equal(demoTap.success, true);
  assert.equal(sms.length, smsCountBefore + 1);
  assert.equal(sms[sms.length - 1].token, "1234567890123456789");
});

advanceMin(6);
const noToken = await tap(db, sms, "43288831", {}, { GREENWEB_TOKEN: "" });
check("no GREENWEB_TOKEN -> SMS off, tap succeeds", () => {
  assert.equal(noToken.success, true);
  assert.equal(sms.length, smsCountBefore + 1); // unchanged
});

console.log(`\nAll ${passed} checks passed.`);
