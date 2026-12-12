// Guardian SMS (Greenweb) for the ESP32 device tap path.
//
// Mirrors the website QR-scan SMS in mms-qr-sms-patch/mmsService.ts
// (notifyGuardianSmsForScan_ / buildAttendanceSmsText_ / formatTimeBnSms_)
// and the Apps Script GreenwebSms.gs behaviour, so a guardian gets the
// exact same text whichever path recorded the tap:
//   "Mentorium: <Bangla nickname, else first name> আজ বিকাল ৪:০৫-এ উপস্থিত হয়েছে।"
//   "Mentorium: <name> আজ বিকাল ৪:০৫-এ চলে গেছে।"          (EXIT)
//
// Env (Netlify, server-side only):
//   GREENWEB_TOKEN  absent/empty = SMS off (tap still succeeds)
//   SMS_NOTIFY      "ALL" = ENTRY+EXIT; anything else = ENTRY only
//                   (production value today: ALL)
//   SMS_ENABLED     "0" = hard off (kill switch; default on)
//   SMS_MODE        "DEMO" = call Greenweb with its public demo token
//                   (real API response, no SMS sent, no cost) — use on
//                   deploy previews. Unset/other = LIVE.
//
// This module NEVER throws: SMS failure must not fail a tap.

export const GREENWEB_API_URL = "https://api.greenweb.com.bd/api.php?json";
// bdbulksms.net manual's public demo token — sends nothing.
const GREENWEB_DEMO_TOKEN = "1234567890123456789";

export type SmsEnv = {
  GREENWEB_TOKEN?: string;
  SMS_NOTIFY?: string;
  SMS_ENABLED?: string;
  SMS_MODE?: string;
};

export type SmsStudent = {
  fullName?: string;
  nickname?: string; // Bangla home name — what guardians recognise
  guardianPhone?: string;
};

export type SmsResult = {
  sent: boolean;
  reason: string;
  message?: string;
};

type FetchFn = (
  url: string,
  init?: Record<string, unknown>,
) => Promise<{
  ok: boolean;
  status: number;
  text: () => Promise<string>;
}>;

const BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];

export function toBanglaDigits(value: string): string {
  return String(value).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}

// +8801... / 8801... / 01... — same normalisation as GreenwebSms.gs.
export function normalizeBdPhone(phone: string): string {
  const p = String(phone || "").replace(/[\s\-()]/g, "");
  if (p.startsWith("+880")) return p;
  if (p.startsWith("880")) return "+" + p;
  if (p.startsWith("01")) return "+880" + p.slice(1);
  return p;
}

// 12-hour Bangla time with day-part, Asia/Dhaka: 16:05 -> "বিকাল ৪:০৫".
// Day-part boundaries identical to formatTimeBnSms_ in mmsService.ts.
export function formatTimeBn12(tapDate: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(tapDate);
  const h = Number(parts.find((p) => p.type === "hour")?.value || "0") % 24;
  const mm = parts.find((p) => p.type === "minute")?.value || "00";
  const part =
    h < 5
      ? "রাত"
      : h < 12
        ? "সকাল"
        : h < 15
          ? "দুপুর"
          : h < 18
            ? "বিকাল"
            : h < 20
              ? "সন্ধ্যা"
              : "রাত";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${part} ${toBanglaDigits(`${h12}:${mm}`)}`;
}

export function buildAttendanceSmsText(
  student: { fullName?: string; nickname?: string },
  eventType: string,
  tapDate: Date,
): string {
  const nickname = (student.nickname || "").trim();
  const name =
    nickname || (student.fullName || "").trim().split(/\s+/)[0] || "";
  const timeBn = formatTimeBn12(tapDate);
  return eventType === "EXIT"
    ? `Mentorium: ${name} আজ ${timeBn}-এ চলে গেছে।`
    : `Mentorium: ${name} আজ ${timeBn}-এ উপস্থিত হয়েছে।`;
}

export async function notifyGuardianSms(args: {
  env: SmsEnv;
  fetchFn: FetchFn;
  student: SmsStudent | undefined;
  personType: string;
  eventType: string; // ENTRY | EXIT | DUPLICATE
  tapDate: Date;
  logger?: Pick<Console, "log" | "error">;
}): Promise<SmsResult> {
  const logger = args.logger || console;
  try {
    const env = args.env || {};
    if ((env.SMS_ENABLED || "").trim() === "0") {
      return { sent: false, reason: "disabled" };
    }
    const token = (env.GREENWEB_TOKEN || "").trim();
    if (!token) return { sent: false, reason: "no-token" };
    if (!args.student || args.personType !== "STUDENT") {
      return { sent: false, reason: "not-student" };
    }
    if (args.eventType === "DUPLICATE") {
      return { sent: false, reason: "duplicate" };
    }
    const notifyAll =
      (env.SMS_NOTIFY || "").trim().toUpperCase() === "ALL";
    if (!notifyAll && args.eventType !== "ENTRY") {
      return { sent: false, reason: "entry-only" };
    }
    const guardianPhone = (args.student.guardianPhone || "").trim();
    if (!guardianPhone) return { sent: false, reason: "no-guardian-phone" };

    const message = buildAttendanceSmsText(
      args.student,
      args.eventType,
      args.tapDate,
    );
    const to = normalizeBdPhone(guardianPhone);
    const demo = (env.SMS_MODE || "").trim().toUpperCase() === "DEMO";
    const response = await args.fetchFn(GREENWEB_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        token: demo ? GREENWEB_DEMO_TOKEN : token,
        to,
        message,
      }).toString(),
      signal: AbortSignal.timeout(5000),
    });
    const text = await response.text();
    const confirmed = text.includes("SENT") || text.trim().startsWith("Ok:");
    if (demo) {
      logger.log(
        `[GuardianSMS] DEMO ${args.eventType} to ${to}: ${message} => ${text.slice(0, 200)}`,
      );
      return { sent: false, reason: "demo-mode", message };
    }
    if (confirmed) {
      logger.log(`[GuardianSMS] ${args.eventType} SMS sent to ${to}: ${message}`);
      return { sent: true, reason: "sent", message };
    }
    logger.error(
      `[GuardianSMS] Greenweb did not confirm send: ${text.slice(0, 200)}`,
    );
    return { sent: false, reason: "not-confirmed", message };
  } catch (err) {
    logger.error("[GuardianSMS] Failed (attendance unaffected):", err);
    return { sent: false, reason: "error" };
  }
}
