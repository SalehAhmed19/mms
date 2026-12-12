// Netlify Scheduled Function: Supabase keep-alive.
//
// Supabase free projects pause after 7 days of inactivity. This runs
// every 3 days and does a cheap count query on students with the
// secret/service key, which counts as activity. Daily classes make
// this belt-and-braces only (see MIGRATION-PLAN.md "Keep-alive").
//
// Schedule: "0 3 */3 * *" = 03:00 UTC (09:00 Asia/Dhaka) on days
// 1, 4, 7, ... of the month. Worst-case gap across a month boundary
// is still well under 7 days.
//
// Env: SUPABASE_URL + SUPABASE_SECRET_KEY (or
// SUPABASE_SERVICE_ROLE_KEY). Result is logged either way; check the
// function log in the weekly routine. Never logs the key.

export default async function handler(): Promise<Response> {
  const baseUrl = (process.env.SUPABASE_URL || "")
    .trim()
    .replace(/\/$/, "");
  const key = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ""
  ).trim();

  if (!baseUrl || !key) {
    console.error(
      "[KeepAlive] SUPABASE_URL / SUPABASE_SECRET_KEY env missing — cannot ping Supabase",
    );
    return new Response("keep-alive not configured", { status: 500 });
  }

  const headers: Record<string, string> = {
    apikey: key,
    Prefer: "count=exact",
  };
  // sb_secret_ keys are apikey-only; legacy JWT also goes in Bearer.
  if (!key.startsWith("sb_secret_")) {
    headers.Authorization = `Bearer ${key}`;
  }

  try {
    const res = await fetch(
      `${baseUrl}/rest/v1/students?select=student_id&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(10000) },
    );
    const contentRange = res.headers.get("content-range") || "";
    const total = contentRange.split("/")[1] || "?";
    if (res.ok) {
      console.log(
        `[KeepAlive] Supabase ping OK at ${new Date().toISOString()} — students count=${total}`,
      );
      return new Response(`ok students=${total}`, { status: 200 });
    }
    const text = await res.text();
    console.error(
      `[KeepAlive] Supabase ping FAILED HTTP ${res.status}: ${text.slice(0, 300)}`,
    );
    return new Response("keep-alive ping failed", { status: 502 });
  } catch (err) {
    console.error("[KeepAlive] Supabase ping error:", err);
    return new Response("keep-alive ping error", { status: 502 });
  }
}

export const config = {
  schedule: "0 3 */3 * *",
};
