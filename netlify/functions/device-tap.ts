// Netlify Function: ESP32 NFC device endpoint (fast path).
//
// Routes (see config below):
//   GET  /api/v1/device/tap?cardUid=<HEX>&source=ESP32_NFC_UID
//   POST /api/v1/device/tap            { "cardUid": "<HEX>" }
//   GET  /api/v1/device/directory      (firmware card cache)
//   GET  /api/v1/device/tap?action=nfc.directory   (legacy shape)
//
// Auth: header `x-device-secret: <DEVICE_SECRET>` (constant-time
// compare in the handler). Legacy `syncSecret` query/body field is
// honoured only when DEVICE_ALLOW_QUERY_SECRET=1 — transitional, off
// by default because query strings end up in logs.
//
// Always HTTP 200 with the Code.gs JSON envelope: the firmware treats
// any non-200 as "No Connection" and shows the wrong LCD message, and
// Apps Script always returned 200. Success/failure is in the body
// ("success":true/false), exactly as today.
//
// Env (Netlify, server-side only): DEVICE_SECRET, SUPABASE_URL,
// SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY), GREENWEB_TOKEN,
// SMS_NOTIFY=ALL, optional SMS_ENABLED / SMS_MODE /
// DEVICE_ALLOW_QUERY_SECRET. See backend/DEVICE-NOTES.md.

import {
  handleDeviceTap,
  handleNfcDirectory,
} from "../../server/device/deviceTap.ts";

type NetlifyContext = {
  waitUntil?: (promise: Promise<unknown>) => void;
};

function jsonResponse(envelope: unknown): Response {
  // Compact JSON: the firmware substring-parses "success":true and
  // "u":"..."/"n":"..." pairs, so no pretty-printing/spaces.
  return new Response(JSON.stringify(envelope), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

export default async function handler(
  req: Request,
  context: NetlifyContext,
): Promise<Response> {
  const url = new URL(req.url);
  const params = url.searchParams;
  const headerSecret = req.headers.get("x-device-secret") || "";

  let body: Record<string, unknown> = {};
  if (req.method === "POST") {
    try {
      const parsed: unknown = await req.json();
      if (parsed && typeof parsed === "object") {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      body = {};
    }
  }
  const payload =
    body.payload && typeof body.payload === "object"
      ? (body.payload as Record<string, unknown>)
      : {};

  const pick = (...values: unknown[]): string => {
    for (const v of values) {
      const s = v === null || v === undefined ? "" : String(v).trim();
      if (s) return s;
    }
    return "";
  };

  const querySecret = pick(
    params.get("syncSecret"),
    params.get("deviceSecret"),
    body.syncSecret,
    body.deviceSecret,
    payload.syncSecret,
  );

  const deps = {
    env: process.env,
    fetchFn: (u: string, init?: Record<string, unknown>) =>
      fetch(u, init as RequestInit),
    waitUntil:
      context && typeof context.waitUntil === "function"
        ? (p: Promise<unknown>) => context.waitUntil!(p)
        : undefined,
  };

  const action = pick(params.get("action"), body.action);
  const isDirectory =
    action === "nfc.directory" || url.pathname.endsWith("/directory");

  if (isDirectory) {
    return jsonResponse(
      await handleNfcDirectory({ headerSecret, querySecret }, deps),
    );
  }

  // Card UID field spellings Code.gs accepted (extractScanIdentifiers_).
  const cardUid = pick(
    params.get("cardUid"),
    params.get("uid"),
    params.get("cardId"),
    params.get("nfcId"),
    body.cardUid,
    body.uid,
    body.cardId,
    body.nfcId,
    payload.cardUid,
    payload.uid,
  );

  return jsonResponse(
    await handleDeviceTap(
      {
        method: req.method,
        cardUid,
        headerSecret,
        querySecret,
        source: pick(params.get("source"), body.source),
      },
      deps,
    ),
  );
}

export const config = {
  path: ["/api/v1/device/tap", "/api/v1/device/directory"],
};
