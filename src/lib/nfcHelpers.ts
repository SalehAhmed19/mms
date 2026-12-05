// import type { AttendanceEvent, AttendanceSession, NfcCardType, ScanMethod } from '../types/mms';

// export const MENTORIUM_NFC_PREFIX = 'MIE-NFC:';
// export const DEFAULT_DUPLICATE_TAP_COOLDOWN_SEC = 15;
// export const DEFAULT_AUTO_EXIT_MIN_STAY_SEC = 60;

// /**
//  * Normalizes a hardware NFC / RFID card UID into a canonical uppercase colon-free or colon-separated string.
//  * Examples:
//  *  - "04:a1:2b:3c"      -> "04:A1:2B:3C"
//  *  - "04-a1-2b-3c"      -> "04:A1:2B:3C"
//  *  - "04a12b3c"         -> "04:A1:2B:3C"
//  *  - "0012345678" (USB) -> "0012345678"
//  */
// export function normalizeNfcUid(raw: string): string {
//   const trimmed = (raw || '').trim();
//   if (!trimmed) return '';

//   // Colon or dash separated hex bytes (e.g. from Chrome Web NFC event.serialNumber)
//   if (/^[0-9a-fA-F]{2}([:\- ][0-9a-fA-F]{2})+$/.test(trimmed)) {
//     return trimmed
//       .toUpperCase()
//       .split(/[:\- ]+/)
//       .filter(Boolean)
//       .join(':');
//   }

//   // Pure hex string of even length 8..20 (4-byte, 7-byte, 10-byte MIFARE/ISO14443 UID)
//   // Keep 10-digit pure numeric USB RFID decimal strings intact unless they contain A-F
//   const hasHexLetters = /[a-fA-F]/.test(trimmed);
//   if (/^[0-9a-fA-F]{8,20}$/.test(trimmed) && trimmed.length % 2 === 0 && (hasHexLetters || trimmed.length === 8 || trimmed.length === 14)) {
//     const upper = trimmed.toUpperCase();
//     const pairs: string[] = [];
//     for (let i = 0; i < upper.length; i += 2) {
//       pairs.push(upper.slice(i, i + 2));
//     }
//     return pairs.join(':');
//   }

//   // Fallback for USB keyboard-wedge decimal RFID readers (e.g. 10-digit Wiegand/MIFARE reader)
//   return trimmed.replace(/\s+/g, '').toUpperCase().slice(0, 64);
// }

// /**
//  * Validates that a normalized NFC UID is safe and structurally plausible.
//  */
// export function isValidNfcUid(uid: string): boolean {
//   const normalized = normalizeNfcUid(uid);
//   if (normalized.length < 4 || normalized.length > 64) return false;
//   return /^[A-Z0-9:\-_]+$/.test(normalized);
// }

// /**
//  * Encodes an opaque Mentorium token for writing onto a MIFARE Classic 1K / NTAG NDEF text record.
//  * Contains ZERO student personal data (matches SRS §12.2 privacy rule).
//  */
// export function encodeMentoriumNfcPayload(tokenValue: string): string {
//   const clean = (tokenValue || '').trim();
//   if (!clean) return '';
//   if (clean.startsWith(MENTORIUM_NFC_PREFIX)) return clean;
//   return `${MENTORIUM_NFC_PREFIX}${clean}`;
// }

// export interface ParsedAttendanceIdentifier {
//   raw: string;
//   kind: 'TOKEN' | 'NFC_UID';
//   /** Normalized opaque QR token value (when kind === 'TOKEN') or normalized NFC UID (when kind === 'NFC_UID') */
//   value: string;
//   inferredMethod: ScanMethod;
// }

// /**
//  * Parses any scanned input from Camera QR, Web NFC NDEF text record, Web NFC serialNumber,
//  * or USB keyboard-wedge barcode/RFID reader into a canonical identifier.
//  */
// export function parseAttendanceIdentifier(
//   rawInput: string,
//   explicitMethod?: ScanMethod
// ): ParsedAttendanceIdentifier {
//   const raw = (rawInput || '').trim();

//   // 1. Explicit Mentorium NDEF payload written on MIFARE Classic 1K card
//   if (raw.toUpperCase().startsWith(MENTORIUM_NFC_PREFIX)) {
//     const tokenPart = raw.slice(MENTORIUM_NFC_PREFIX.length).trim();
//     return {
//       raw,
//       kind: 'TOKEN',
//       value: tokenPart,
//       inferredMethod: explicitMethod || 'NFC',
//     };
//   }

//   // 2. Opaque institutional QR token (e.g., "MIE-QR-..." or "QR-..." or long opaque token)
//   if (/^MIE[-_]/i.test(raw) || raw.startsWith('QR-')) {
//     return {
//       raw,
//       kind: 'TOKEN',
//       value: raw,
//       inferredMethod: explicitMethod || 'QR',
//     };
//   }

//   // 3. Colon/dash hex UID (e.g. "04:A1:2B:3C") or 8/14-char hex UID or 10-digit USB RFID decimal UID
//   if (
//     /^[0-9a-fA-F]{2}([:\- ][0-9a-fA-F]{2})+$/.test(raw) ||
//     /^[0-9]{8,14}$/.test(raw) ||
//     (/^[0-9a-fA-F]{8,14}$/.test(raw) && raw.length % 2 === 0 && /[a-fA-F]/.test(raw))
//   ) {
//     return {
//       raw,
//       kind: 'NFC_UID',
//       value: normalizeNfcUid(raw),
//       inferredMethod: explicitMethod || 'NFC',
//     };
//   }

//   // 4. Default: treat as opaque QR token
//   return {
//     raw,
//     kind: 'TOKEN',
//     value: raw,
//     inferredMethod: explicitMethod || 'QR',
//   };
// }

// export type RequestedScanMode = 'ENTRY' | 'EXIT' | 'AUTO';

// export interface ZeroConflictDecision {
//   outcome: 'RECORD_ENTRY' | 'RECORD_EXIT' | 'DUPLICATE_IGNORED' | 'CONFLICT';
//   resolvedEventType?: 'ENTRY' | 'EXIT';
//   code?: 'DUPLICATE_ENTRY' | 'INVALID_TRANSITION' | 'ALREADY_COMPLETED' | 'COOLDOWN_ACTIVE';
//   message: string;
// }

// /**
//  * Pure zero-conflict attendance state machine.
//  * Guarantees that QR scans, NFC card taps (phone or USB), and manual records share ONE daily
//  * AttendanceSession per person without ever creating duplicates or accidental double-tap exits.
//  */
// export function evaluateZeroConflictScan(params: {
//   requestedMode: RequestedScanMode;
//   existingSession?: AttendanceSession;
//   recentPersonEvents?: AttendanceEvent[];
//   nowMs?: number;
//   duplicateCooldownSec?: number;
//   autoExitMinStaySec?: number;
// }): ZeroConflictDecision {
//   const nowMs = params.nowMs ?? Date.now();
//   const duplicateCooldownMs = (params.duplicateCooldownSec ?? DEFAULT_DUPLICATE_TAP_COOLDOWN_SEC) * 1000;
//   const autoExitMinStayMs = (params.autoExitMinStaySec ?? DEFAULT_AUTO_EXIT_MIN_STAY_SEC) * 1000;
//   const session = params.existingSession;

//   // Check rapid accidental double-tap against the most recent event for this person
//   const latestEvent = (params.recentPersonEvents || [])
//     .slice()
//     .sort((a, b) => new Date(b.eventTimestamp).getTime() - new Date(a.eventTimestamp).getTime())[0];

//   const msSinceLatestEvent = latestEvent
//     ? Math.max(0, nowMs - new Date(latestEvent.eventTimestamp).getTime())
//     : Infinity;

//   // ---- SMART AUTO MODE (Mobile NFC Companion default-friendly option) ----
//   if (params.requestedMode === 'AUTO') {
//     if (!session) {
//       return {
//         outcome: 'RECORD_ENTRY',
//         resolvedEventType: 'ENTRY',
//         message: 'Check-in ready.',
//       };
//     }

//     if (session.status === 'Absent' || session.status === 'Excused') {
//       // Allow overriding an Absent placeholder via real card/QR check-in
//       if (!session.entryTimestamp) {
//         return {
//           outcome: 'RECORD_ENTRY',
//           resolvedEventType: 'ENTRY',
//           message: 'Check-in ready.',
//         };
//       }
//     }

//     if (session.entryTimestamp && !session.exitTimestamp) {
//       const msSinceEntry = Math.max(0, nowMs - new Date(session.entryTimestamp).getTime());
//       if (msSinceEntry < autoExitMinStayMs) {
//         const waitSec = Math.max(1, Math.ceil((autoExitMinStayMs - msSinceEntry) / 1000));
//         return {
//           outcome: 'DUPLICATE_IGNORED',
//           resolvedEventType: 'ENTRY',
//           code: 'COOLDOWN_ACTIVE',
//           message: `Entry already recorded moments ago. Hold ${waitSec}s before recording Exit (or switch to explicit Exit mode).`,
//         };
//       }
//       return {
//         outcome: 'RECORD_EXIT',
//         resolvedEventType: 'EXIT',
//         message: 'Check-out ready.',
//       };
//     }

//     if (session.entryTimestamp && session.exitTimestamp) {
//       if (msSinceLatestEvent < duplicateCooldownMs) {
//         return {
//           outcome: 'DUPLICATE_IGNORED',
//           resolvedEventType: 'EXIT',
//           code: 'COOLDOWN_ACTIVE',
//           message: 'Exit already recorded moments ago (duplicate tap ignored safely).',
//         };
//       }
//       return {
//         outcome: 'CONFLICT',
//         code: 'ALREADY_COMPLETED',
//         message: 'Attendance session for today is already complete (both Entry and Exit recorded).',
//       };
//     }
//   }

//   // ---- EXPLICIT ENTRY MODE ----
//   if (params.requestedMode === 'ENTRY') {
//     if (!session || (!session.entryTimestamp && (session.status === 'Absent' || session.status === 'Excused'))) {
//       return {
//         outcome: 'RECORD_ENTRY',
//         resolvedEventType: 'ENTRY',
//         message: 'Check-in ready.',
//       };
//     }

//     // If ENTRY was just recorded moments ago (e.g., card held near S24 coil twice), treat safely as duplicate-ignored
//     if (session.entryTimestamp && !session.exitTimestamp) {
//       const msSinceEntry = Math.max(0, nowMs - new Date(session.entryTimestamp).getTime());
//       if (msSinceEntry < duplicateCooldownMs) {
//         return {
//           outcome: 'DUPLICATE_IGNORED',
//           resolvedEventType: 'ENTRY',
//           code: 'COOLDOWN_ACTIVE',
//           message: 'Entry already recorded seconds ago — duplicate tap safely ignored.',
//         };
//       }
//     }

//     return {
//       outcome: 'CONFLICT',
//       code: 'DUPLICATE_ENTRY',
//       message: session.exitTimestamp
//         ? 'Attendance session is already completed for today.'
//         : 'An active Entry session already exists for today. Switch to Exit mode to check out.',
//     };
//   }

//   // ---- EXPLICIT EXIT MODE ----
//   if (!session || !session.entryTimestamp) {
//     return {
//       outcome: 'CONFLICT',
//       code: 'INVALID_TRANSITION',
//       message: 'Cannot record Exit without an active Entry for today. Switch to Entry mode first.',
//     };
//   }

//   if (session.exitTimestamp) {
//     const msSinceExit = Math.max(0, nowMs - new Date(session.exitTimestamp).getTime());
//     if (msSinceExit < duplicateCooldownMs) {
//       return {
//         outcome: 'DUPLICATE_IGNORED',
//         resolvedEventType: 'EXIT',
//         code: 'COOLDOWN_ACTIVE',
//         message: 'Exit already recorded seconds ago — duplicate tap safely ignored.',
//       };
//     }
//     return {
//       outcome: 'CONFLICT',
//       code: 'ALREADY_COMPLETED',
//       message: 'Exit has already been recorded for today.',
//     };
//   }

//   return {
//     outcome: 'RECORD_EXIT',
//     resolvedEventType: 'EXIT',
//     message: 'Check-out ready.',
//   };
// }

// // ======================= WEB NFC BROWSER BRIDGE (Samsung S24 Chrome) =======================

// export interface WebNfcSupportInfo {
//   supported: boolean;
//   isSecureContext: boolean;
//   isAndroid: boolean;
//   reason?: string;
// }

// export function getWebNfcSupportInfo(): WebNfcSupportInfo {
//   if (typeof window === 'undefined') {
//     return { supported: false, isSecureContext: false, isAndroid: false, reason: 'Browser environment required.' };
//   }
//   const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
//   const isAndroid = /Android/i.test(ua);
//   const secure = Boolean(window.isSecureContext);
//   const hasReader = 'NDEFReader' in window;

//   if (hasReader && secure) {
//     return { supported: true, isSecureContext: true, isAndroid };
//   }
//   if (!secure) {
//     return {
//       supported: false,
//       isSecureContext: false,
//       isAndroid,
//       reason: 'Web NFC requires HTTPS (e.g., your live Netlify URL). Open the companion over HTTPS on Chrome for Android.',
//     };
//   }
//   return {
//     supported: false,
//     isSecureContext: true,
//     isAndroid,
//     reason: isAndroid
//       ? 'Please open this page in Google Chrome on your Samsung Galaxy S24 to enable Web NFC.'
//       : 'Web NFC works on Android Chrome (such as Samsung Galaxy S24). On desktop you can still use Camera QR or a USB RFID reader.',
//   };
// }

// interface NdefRecordLike {
//   recordType: string;
//   data?: DataView;
//   encoding?: string;
// }

// interface NdefReadingEventLike {
//   serialNumber?: string;
//   message?: {
//     records?: NdefRecordLike[];
//   };
// }

// interface NdefReaderLike {
//   scan(options?: { signal?: AbortSignal }): Promise<void>;
//   write(
//     message: { records: Array<{ recordType: string; data: string }> },
//     options?: { overwrite?: boolean; signal?: AbortSignal }
//   ): Promise<void>;
//   onreading: ((event: NdefReadingEventLike) => void) | null;
//   onreadingerror: ((event: Event) => void) | null;
// }

// type NdefReaderConstructor = new () => NdefReaderLike;

// export interface NfcReadResult {
//   cardUid: string;
//   tokenPayload?: string;
//   rawTextRecords: string[];
// }

// export function extractTextRecordsFromNdefEvent(event: NdefReadingEventLike): string[] {
//   const texts: string[] = [];
//   const records = event?.message?.records || [];
//   for (const rec of records) {
//     if (rec.data) {
//       try {
//         const decoder = new TextDecoder(rec.encoding || 'utf-8');
//         const decoded = decoder.decode(rec.data).trim();
//         if (decoded) texts.push(decoded);
//       } catch {
//         // Ignore undecodable non-text records
//       }
//     }
//   }
//   return texts;
// }

// /**
//  * Writes an opaque Mentorium NDEF token onto a MIFARE Classic 1K / NTAG card (auto-formatting blank
//  * MIFARE Classic 1K cards on Samsung S24 Chrome via Android's NdefFormatable) AND captures the card UID.
//  *
//  * Strategy for MIFARE Classic 1K reliability:
//  * 1. Start a short `scan()` listener first (captures `serialNumber` UID when card touches coil).
//  * 2. Simultaneously call `write({ records: [{ recordType: 'text', data: 'MIE-NFC:<token>' }] })`.
//  *    - If card is factory-blank MIFARE Classic 1K, Chrome's `write()` formats it to NDEF & writes the token!
//  *    - After write succeeds, we also wait briefly (up to 1.2s) if `serialNumber` hasn't arrived yet, or fall back to
//  *      reading immediately on next reading event, OR generate a deterministic tag reference only if hardware hides UID.
//  */
// export async function writeAndRegisterMifareCard(params: {
//   tokenValue: string;
//   signal?: AbortSignal;
//   onPhase?: (phase: 'WAITING_TAP' | 'WRITING' | 'READING_UID' | 'FALLBACK_UID_ONLY') => void;
// }): Promise<{
//   cardUid: string;
//   writeVerified: boolean;
//   cardType: NfcCardType;
//   note: string;
// }> {
//   const support = getWebNfcSupportInfo();
//   if (!support.supported) {
//     throw new Error(support.reason || 'Web NFC is not supported in this browser.');
//   }

//   const NDEFReaderCtor = (window as unknown as { NDEFReader: NdefReaderConstructor }).NDEFReader;
//   const payload = encodeMentoriumNfcPayload(params.tokenValue);
//   params.onPhase?.('WAITING_TAP');

//   let capturedUid = '';

//   // Step 1: Attempt NDEF write (formats factory-blank MIFARE Classic 1K on Samsung S24!)
//   const writer = new NDEFReaderCtor();
//   let writeVerified = false;
//   let writeErrorMsg = '';

//   // Also start a parallel scan so if the card is already NDEF formatted we catch its serialNumber immediately
//   const scanner = new NDEFReaderCtor();
//   const scanAbort = new AbortController();
//   const forwardAbort = () => scanAbort.abort();
//   params.signal?.addEventListener('abort', forwardAbort, { once: true });

//   const uidPromise = new Promise<string>((resolve) => {
//     scanner.onreading = (ev) => {
//       const uid = normalizeNfcUid(ev.serialNumber || '');
//       if (uid) {
//         capturedUid = uid;
//         resolve(uid);
//       }
//     };
//     scanner.onreadingerror = () => {
//       // Expected on factory-blank MIFARE Classic 1K before write formats it
//     };
//   });

//   try {
//     await scanner.scan({ signal: scanAbort.signal }).catch(() => {});
//     params.onPhase?.('WRITING');
//     await writer.write(
//       { records: [{ recordType: 'text', data: payload }] },
//       { overwrite: true, signal: params.signal }
//     );
//     writeVerified = true;
//   } catch (err) {
//     if (params.signal?.aborted) {
//       scanAbort.abort();
//       throw new Error('NFC card registration cancelled.');
//     }
//     writeErrorMsg = err instanceof Error ? err.message : 'Unable to write NDEF record.';
//     params.onPhase?.('FALLBACK_UID_ONLY');
//   }

//   // Step 2: If write succeeded (or failed due to read-only card), grab hardware UID via reading event (brief wait)
//   if (!capturedUid) {
//     params.onPhase?.('READING_UID');
//     await Promise.race([
//       uidPromise,
//       new Promise<string>((resolve) => window.setTimeout(() => resolve(''), writeVerified ? 1800 : 8000)),
//     ]);
//   }

//   scanAbort.abort();
//   params.signal?.removeEventListener('abort', forwardAbort);

//   if (capturedUid && writeVerified) {
//     return {
//       cardUid: capturedUid,
//       writeVerified: true,
//       cardType: 'MIFARE_CLASSIC_1K',
//       note: 'Token written to MIFARE Classic 1K card and hardware UID verified.',
//     };
//   }

//   if (writeVerified && !capturedUid) {
//     // Card was written successfully (token stored on chip), even if Android masked serialNumber
//     const fallbackRef = `NDEF-${params.tokenValue.slice(-8).toUpperCase()}`;
//     return {
//       cardUid: fallbackRef,
//       writeVerified: true,
//       cardType: 'MIFARE_CLASSIC_1K',
//       note: 'Token written directly to MIFARE Classic 1K chip. Ready for tap attendance.',
//     };
//   }

//   if (capturedUid && !writeVerified) {
//     return {
//       cardUid: capturedUid,
//       writeVerified: false,
//       cardType: 'MIFARE_CLASSIC_1K',
//       note: `Card linked by hardware UID (${capturedUid}). NDEF write skipped (${writeErrorMsg}).`,
//     };
//   }

//   throw new Error(
//     writeErrorMsg
//       ? `Could not write or read MIFARE Classic 1K card (${writeErrorMsg}). Hold the card steadily against the upper back of your Samsung S24 for 1–2 seconds and try again.`
//       : 'No NFC card detected. Hold the MIFARE Classic 1K card flat against the back of your Samsung S24.'
//   );
// }

// /**
//  * Starts continuous Web NFC listening for attendance taps on Samsung Galaxy S24 Chrome.
//  */
// export async function startContinuousWebNfcScanner(params: {
//   signal: AbortSignal;
//   onTagRead: (result: NfcReadResult) => void;
//   onReadError?: (message: string) => void;
// }): Promise<void> {
//   const support = getWebNfcSupportInfo();
//   if (!support.supported) {
//     throw new Error(support.reason || 'Web NFC is not supported in this browser.');
//   }
//   const NDEFReaderCtor = (window as unknown as { NDEFReader: NdefReaderConstructor }).NDEFReader;
//   const reader = new NDEFReaderCtor();

//   reader.onreading = (event) => {
//     const cardUid = normalizeNfcUid(event.serialNumber || '');
//     const rawTextRecords = extractTextRecordsFromNdefEvent(event);
//     const tokenPayload = rawTextRecords.find((t) => t.toUpperCase().startsWith(MENTORIUM_NFC_PREFIX));
//     if (cardUid || tokenPayload) {
//       params.onTagRead({
//         cardUid,
//         tokenPayload,
//         rawTextRecords,
//       });
//     } else {
//       params.onReadError?.('Card tapped, but no Mentorium token or UID was readable. Please link this card first.');
//     }
//   };

//   reader.onreadingerror = () => {
//     params.onReadError?.(
//       'Blank or non-NDEF MIFARE Classic 1K card detected. Link this student card first using "Connect NFC Card" to auto-format it.'
//     );
//   };

//   await reader.scan({ signal: params.signal });
// }
import type {
  AttendanceEvent,
  AttendanceSession,
  NfcCardType,
  ScanMethod,
} from "../types/mms";

export const MENTORIUM_NFC_PREFIX = "MIE-NFC:";
export const DEFAULT_DUPLICATE_TAP_COOLDOWN_SEC = 15;
export const DEFAULT_AUTO_EXIT_MIN_STAY_SEC = 60;

/**
 * Normalizes a hardware NFC / RFID card UID into a canonical uppercase colon-separated string.
 * Examples:
 *  - "04:a1:2b:3c"      -> "04:A1:2B:3C"
 *  - "04-a1-2b-3c"      -> "04:A1:2B:3C"
 *  - "04a12b3c"         -> "04:A1:2B:3C"
 *  - "0012345678" (USB) -> "0012345678"
 */
export function normalizeNfcUid(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";

  // Colon, dash, or space separated hex bytes (e.g. from Chrome Web NFC event.serialNumber)
  if (/^[0-9a-fA-F]{2}([:\- ][0-9a-fA-F]{2})+$/.test(trimmed)) {
    return trimmed
      .toUpperCase()
      .split(/[:\- ]+/)
      .filter(Boolean)
      .join(":");
  }

  // Pure hex string of even length 8..20 (4-byte, 7-byte, 10-byte MIFARE/ISO14443 UID)
  const hasHexLetters = /[a-fA-F]/.test(trimmed);
  if (
    /^[0-9a-fA-F]{8,20}$/.test(trimmed) &&
    trimmed.length % 2 === 0 &&
    (hasHexLetters || trimmed.length === 8 || trimmed.length === 14)
  ) {
    const upper = trimmed.toUpperCase();
    const pairs: string[] = [];
    for (let i = 0; i < upper.length; i += 2) {
      pairs.push(upper.slice(i, i + 2));
    }
    return pairs.join(":");
  }

  // Fallback for USB keyboard-wedge decimal RFID readers (e.g. 10-digit Wiegand/MIFARE reader)
  return trimmed.replace(/\s+/g, "").toUpperCase().slice(0, 64);
}

/**
 * Validates that a normalized NFC UID is safe and structurally plausible.
 */
export function isValidNfcUid(uid: string): boolean {
  const normalized = normalizeNfcUid(uid);
  if (normalized.length < 4 || normalized.length > 64) return false;
  return /^[A-Z0-9:\-_]+$/.test(normalized);
}

/**
 * Encodes an opaque Mentorium token for writing onto a MIFARE Classic 1K / NTAG NDEF text record.
 * Contains ZERO student personal data (matches SRS §12.2 privacy rule).
 */
export function encodeMentoriumNfcPayload(tokenValue: string): string {
  const clean = (tokenValue || "").trim();
  if (!clean) return "";
  if (clean.startsWith(MENTORIUM_NFC_PREFIX)) return clean;
  return `${MENTORIUM_NFC_PREFIX}${clean}`;
}

export interface ParsedAttendanceIdentifier {
  raw: string;
  kind: "TOKEN" | "NFC_UID";
  /** Normalized opaque QR token value (when kind === 'TOKEN') or normalized NFC UID (when kind === 'NFC_UID') */
  value: string;
  inferredMethod: ScanMethod;
}

/**
 * Parses any scanned input from Camera QR, Web NFC NDEF text record, Web NFC serialNumber,
 * or USB keyboard-wedge barcode/RFID reader into a canonical identifier.
 */
export function parseAttendanceIdentifier(
  rawInput: string,
  explicitMethod?: ScanMethod,
): ParsedAttendanceIdentifier {
  const raw = (rawInput || "").trim();

  // 1. Explicit Mentorium NDEF payload written on MIFARE Classic 1K card
  if (raw.toUpperCase().startsWith(MENTORIUM_NFC_PREFIX)) {
    const tokenPart = raw.slice(MENTORIUM_NFC_PREFIX.length).trim();
    return {
      raw,
      kind: "TOKEN",
      value: tokenPart,
      inferredMethod: explicitMethod || "NFC",
    };
  }

  // 2. Opaque institutional QR token (e.g., "MIE-QR-..." or "QR-..." or long opaque token)
  if (/^MIE[-_]/i.test(raw) || raw.startsWith("QR-")) {
    return {
      raw,
      kind: "TOKEN",
      value: raw,
      inferredMethod: explicitMethod || "QR",
    };
  }

  // 3. Colon/dash hex UID (e.g. "04:A1:2B:3C") or 8/14-char hex UID or 10-digit USB RFID decimal UID
  if (
    /^[0-9a-fA-F]{2}([:\- ][0-9a-fA-F]{2})+$/.test(raw) ||
    /^[0-9]{8,14}$/.test(raw) ||
    (/^[0-9a-fA-F]{8,14}$/.test(raw) &&
      raw.length % 2 === 0 &&
      /[a-fA-F]/.test(raw))
  ) {
    return {
      raw,
      kind: "NFC_UID",
      value: normalizeNfcUid(raw),
      inferredMethod: explicitMethod || "NFC",
    };
  }

  // 4. Default: treat as opaque QR token
  return {
    raw,
    kind: "TOKEN",
    value: raw,
    inferredMethod: explicitMethod || "QR",
  };
}

export type RequestedScanMode = "ENTRY" | "EXIT" | "AUTO";

export interface ZeroConflictDecision {
  outcome: "RECORD_ENTRY" | "RECORD_EXIT" | "DUPLICATE_IGNORED" | "CONFLICT";
  resolvedEventType?: "ENTRY" | "EXIT";
  code?:
    | "DUPLICATE_ENTRY"
    | "INVALID_TRANSITION"
    | "ALREADY_COMPLETED"
    | "COOLDOWN_ACTIVE";
  message: string;
}

/**
 * Pure zero-conflict attendance state machine.
 * Guarantees that QR scans, NFC card taps (phone or USB), and manual records share ONE daily
 * AttendanceSession per person without ever creating duplicates or accidental double-tap exits.
 */
export function evaluateZeroConflictScan(params: {
  requestedMode: RequestedScanMode;
  existingSession?: AttendanceSession;
  recentPersonEvents?: AttendanceEvent[];
  nowMs?: number;
  duplicateCooldownSec?: number;
  autoExitMinStaySec?: number;
}): ZeroConflictDecision {
  const nowMs = params.nowMs ?? Date.now();
  const duplicateCooldownMs =
    (params.duplicateCooldownSec ?? DEFAULT_DUPLICATE_TAP_COOLDOWN_SEC) * 1000;
  const autoExitMinStayMs =
    (params.autoExitMinStaySec ?? DEFAULT_AUTO_EXIT_MIN_STAY_SEC) * 1000;
  const session = params.existingSession;

  const latestEvent = (params.recentPersonEvents || [])
    .slice()
    .sort(
      (a, b) =>
        new Date(b.eventTimestamp).getTime() -
        new Date(a.eventTimestamp).getTime(),
    )[0];

  const msSinceLatestEvent = latestEvent
    ? Math.max(0, nowMs - new Date(latestEvent.eventTimestamp).getTime())
    : Infinity;

  if (params.requestedMode === "AUTO") {
    if (!session) {
      return {
        outcome: "RECORD_ENTRY",
        resolvedEventType: "ENTRY",
        message: "Check-in ready.",
      };
    }

    if (session.status === "Absent" || session.status === "Excused") {
      if (!session.entryTimestamp) {
        return {
          outcome: "RECORD_ENTRY",
          resolvedEventType: "ENTRY",
          message: "Check-in ready.",
        };
      }
    }

    if (session.entryTimestamp && !session.exitTimestamp) {
      const msSinceEntry = Math.max(
        0,
        nowMs - new Date(session.entryTimestamp).getTime(),
      );
      if (msSinceEntry < autoExitMinStayMs) {
        const waitSec = Math.max(
          1,
          Math.ceil((autoExitMinStayMs - msSinceEntry) / 1000),
        );
        return {
          outcome: "DUPLICATE_IGNORED",
          resolvedEventType: "ENTRY",
          code: "COOLDOWN_ACTIVE",
          message: `Entry already recorded moments ago. Hold ${waitSec}s before recording Exit (or switch to explicit Exit mode).`,
        };
      }
      return {
        outcome: "RECORD_EXIT",
        resolvedEventType: "EXIT",
        message: "Check-out ready.",
      };
    }

    if (session.entryTimestamp && session.exitTimestamp) {
      if (msSinceLatestEvent < duplicateCooldownMs) {
        return {
          outcome: "DUPLICATE_IGNORED",
          resolvedEventType: "EXIT",
          code: "COOLDOWN_ACTIVE",
          message:
            "Exit already recorded moments ago (duplicate tap ignored safely).",
        };
      }
      return {
        outcome: "CONFLICT",
        code: "ALREADY_COMPLETED",
        message:
          "Attendance session for today is already complete (both Entry and Exit recorded).",
      };
    }
  }

  if (params.requestedMode === "ENTRY") {
    if (
      !session ||
      (!session.entryTimestamp &&
        (session.status === "Absent" || session.status === "Excused"))
    ) {
      return {
        outcome: "RECORD_ENTRY",
        resolvedEventType: "ENTRY",
        message: "Check-in ready.",
      };
    }

    if (session.entryTimestamp && !session.exitTimestamp) {
      const msSinceEntry = Math.max(
        0,
        nowMs - new Date(session.entryTimestamp).getTime(),
      );
      if (msSinceEntry < duplicateCooldownMs) {
        return {
          outcome: "DUPLICATE_IGNORED",
          resolvedEventType: "ENTRY",
          code: "COOLDOWN_ACTIVE",
          message:
            "Entry already recorded seconds ago — duplicate tap safely ignored.",
        };
      }
    }

    return {
      outcome: "CONFLICT",
      code: "DUPLICATE_ENTRY",
      message: session.exitTimestamp
        ? "Attendance session is already completed for today."
        : "An active Entry session already exists for today. Switch to Exit mode to check out.",
    };
  }

  if (!session || !session.entryTimestamp) {
    return {
      outcome: "CONFLICT",
      code: "INVALID_TRANSITION",
      message:
        "Cannot record Exit without an active Entry for today. Switch to Entry mode first.",
    };
  }

  if (session.exitTimestamp) {
    const msSinceExit = Math.max(
      0,
      nowMs - new Date(session.exitTimestamp).getTime(),
    );
    if (msSinceExit < duplicateCooldownMs) {
      return {
        outcome: "DUPLICATE_IGNORED",
        resolvedEventType: "EXIT",
        code: "COOLDOWN_ACTIVE",
        message:
          "Exit already recorded seconds ago — duplicate tap safely ignored.",
      };
    }
    return {
      outcome: "CONFLICT",
      code: "ALREADY_COMPLETED",
      message: "Exit has already been recorded for today.",
    };
  }

  return {
    outcome: "RECORD_EXIT",
    resolvedEventType: "EXIT",
    message: "Check-out ready.",
  };
}

// ======================= WEB NFC BROWSER BRIDGE (Samsung S24 Chrome) =======================

export interface WebNfcSupportInfo {
  supported: boolean;
  isSecureContext: boolean;
  isAndroid: boolean;
  reason?: string;
}

export function getWebNfcSupportInfo(): WebNfcSupportInfo {
  if (typeof window === "undefined") {
    return {
      supported: false,
      isSecureContext: false,
      isAndroid: false,
      reason: "Browser environment required.",
    };
  }
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  const isAndroid = /Android/i.test(ua);
  const secure = Boolean(window.isSecureContext);
  const hasReader = "NDEFReader" in window;

  if (hasReader && secure) {
    return { supported: true, isSecureContext: true, isAndroid };
  }
  if (!secure) {
    return {
      supported: false,
      isSecureContext: false,
      isAndroid,
      reason:
        "Web NFC requires HTTPS (e.g., your live Netlify URL). Open the companion over HTTPS on Chrome for Android.",
    };
  }
  return {
    supported: false,
    isSecureContext: true,
    isAndroid,
    reason: isAndroid
      ? "Please open this page in Google Chrome on your Samsung Galaxy S24 to enable Web NFC."
      : "Web NFC works on Android Chrome (such as Samsung Galaxy S24). On desktop you can still use Camera QR or a USB RFID reader.",
  };
}

interface NdefRecordLike {
  recordType: string;
  data?: DataView;
  encoding?: string;
}

interface NdefReadingEventLike {
  serialNumber?: string;
  message?: {
    records?: NdefRecordLike[];
  };
}

interface NdefReaderLike {
  scan(options?: { signal?: AbortSignal }): Promise<void>;
  write(
    message: { records: Array<{ recordType: string; data: string }> },
    options?: { overwrite?: boolean; signal?: AbortSignal },
  ): Promise<void>;
  onreading: ((event: NdefReadingEventLike) => void) | null;
  onreadingerror: ((event: Event) => void) | null;
}

type NdefReaderConstructor = new () => NdefReaderLike;

export interface NfcReadResult {
  cardUid: string;
  tokenPayload?: string;
  rawTextRecords: string[];
}

export function extractTextRecordsFromNdefEvent(
  event: NdefReadingEventLike,
): string[] {
  const texts: string[] = [];
  const records = event?.message?.records || [];
  for (const rec of records) {
    if (rec.data) {
      try {
        const decoder = new TextDecoder(rec.encoding || "utf-8");
        const decoded = decoder.decode(rec.data).trim();
        if (decoded) texts.push(decoded);
      } catch {
        // Ignore undecodable non-text records
      }
    }
  }
  return texts;
}

/**
 * Reads only the hardware UID (serialNumber) from a MIFARE Classic 1K / NFC card via Web NFC
 * without formatting/writing NDEF sectors that could lock MIFARE Classic sector keys.
 */
export async function readAndLinkMifareCardUid(params: {
  signal?: AbortSignal;
  onPhase?: (phase: "WAITING_TAP" | "READING_UID") => void;
}): Promise<{
  cardUid: string;
  writeVerified: boolean;
  cardType: NfcCardType;
  note: string;
}> {
  const support = getWebNfcSupportInfo();
  if (!support.supported) {
    throw new Error(
      support.reason || "Web NFC is not supported in this browser.",
    );
  }

  const NDEFReaderCtor = (
    window as unknown as { NDEFReader: NdefReaderConstructor }
  ).NDEFReader;
  const reader = new NDEFReaderCtor();
  params.onPhase?.("WAITING_TAP");

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      reader.onreading = null;
      reader.onreadingerror = null;
      params.signal?.removeEventListener("abort", onAbort);
    };

    const onAbort = () => {
      cleanup();
      reject(new Error("NFC card scan cancelled."));
    };

    if (params.signal?.aborted) {
      onAbort();
      return;
    }
    params.signal?.addEventListener("abort", onAbort, { once: true });

    reader.onreading = (event) => {
      params.onPhase?.("READING_UID");
      const uid = normalizeNfcUid(event.serialNumber || "");
      cleanup();
      if (uid) {
        resolve({
          cardUid: uid,
          writeVerified: false,
          cardType: "MIFARE_CLASSIC_1K",
          note: `Card UID (${uid}) linked without altering card sectors.`,
        });
      } else {
        reject(new Error("Card detected, but hardware UID could not be read."));
      }
    };

    reader.onreadingerror = () => {
      cleanup();
      reject(
        new Error(
          "Unable to read card UID. Hold the card flat against the upper back of your Samsung S24 and try again.",
        ),
      );
    };

    reader.scan({ signal: params.signal }).catch((err) => {
      cleanup();
      reject(
        err instanceof Error ? err : new Error("Failed to start NFC scan."),
      );
    });
  });
}

/**
 * Writes an opaque Mentorium NDEF token onto a MIFARE Classic 1K / NTAG card AND captures the card UID.
 */
export async function writeAndRegisterMifareCard(params: {
  tokenValue: string;
  signal?: AbortSignal;
  onPhase?: (
    phase: "WAITING_TAP" | "WRITING" | "READING_UID" | "FALLBACK_UID_ONLY",
  ) => void;
}): Promise<{
  cardUid: string;
  writeVerified: boolean;
  cardType: NfcCardType;
  note: string;
}> {
  const support = getWebNfcSupportInfo();
  if (!support.supported) {
    throw new Error(
      support.reason || "Web NFC is not supported in this browser.",
    );
  }

  const NDEFReaderCtor = (
    window as unknown as { NDEFReader: NdefReaderConstructor }
  ).NDEFReader;
  const payload = encodeMentoriumNfcPayload(params.tokenValue);
  params.onPhase?.("WAITING_TAP");

  let capturedUid = "";

  const writer = new NDEFReaderCtor();
  let writeVerified = false;
  let writeErrorMsg = "";

  const scanner = new NDEFReaderCtor();
  const scanAbort = new AbortController();
  const forwardAbort = () => scanAbort.abort();
  params.signal?.addEventListener("abort", forwardAbort, { once: true });

  const uidPromise = new Promise<string>((resolve) => {
    scanner.onreading = (ev) => {
      const uid = normalizeNfcUid(ev.serialNumber || "");
      if (uid) {
        capturedUid = uid;
        resolve(uid);
      }
    };
    scanner.onreadingerror = () => {
      // Expected on blank MIFARE Classic 1K before write formats it
    };
  });

  try {
    await scanner.scan({ signal: scanAbort.signal }).catch(() => {});
    params.onPhase?.("WRITING");
    await writer.write(
      { records: [{ recordType: "text", data: payload }] },
      { overwrite: true, signal: params.signal },
    );
    writeVerified = true;
  } catch (err) {
    if (params.signal?.aborted) {
      scanAbort.abort();
      throw new Error("NFC card registration cancelled.");
    }
    writeErrorMsg =
      err instanceof Error ? err.message : "Unable to write NDEF record.";
    params.onPhase?.("FALLBACK_UID_ONLY");
  }

  if (!capturedUid) {
    params.onPhase?.("READING_UID");
    await Promise.race([
      uidPromise,
      new Promise<string>((resolve) =>
        window.setTimeout(() => resolve(""), writeVerified ? 1800 : 8000),
      ),
    ]);
  }

  scanAbort.abort();
  params.signal?.removeEventListener("abort", forwardAbort);

  if (capturedUid && writeVerified) {
    return {
      cardUid: capturedUid,
      writeVerified: true,
      cardType: "MIFARE_CLASSIC_1K",
      note: "Token written to MIFARE Classic 1K card and hardware UID verified.",
    };
  }

  if (writeVerified && !capturedUid) {
    const fallbackRef = `NDEF-${params.tokenValue.slice(-8).toUpperCase()}`;
    return {
      cardUid: fallbackRef,
      writeVerified: true,
      cardType: "MIFARE_CLASSIC_1K",
      note: "Token written directly to MIFARE Classic 1K chip. Ready for tap attendance.",
    };
  }

  if (capturedUid && !writeVerified) {
    return {
      cardUid: capturedUid,
      writeVerified: false,
      cardType: "MIFARE_CLASSIC_1K",
      note: `Card linked by hardware UID (${capturedUid}). NDEF write skipped (${writeErrorMsg}).`,
    };
  }

  throw new Error(
    writeErrorMsg
      ? `Could not write or read MIFARE Classic 1K card (${writeErrorMsg}). Hold the card steadily against the upper back of your Samsung S24 for 1–2 seconds and try again.`
      : "No NFC card detected. Hold the MIFARE Classic 1K card flat against the back of your Samsung S24.",
  );
}

/**
 * Starts continuous Web NFC listening for attendance taps on Samsung Galaxy S24 Chrome.
 */
export async function startContinuousWebNfcScanner(params: {
  signal: AbortSignal;
  onTagRead: (result: NfcReadResult) => void;
  onReadError?: (message: string) => void;
}): Promise<void> {
  const support = getWebNfcSupportInfo();
  if (!support.supported) {
    throw new Error(
      support.reason || "Web NFC is not supported in this browser.",
    );
  }
  const NDEFReaderCtor = (
    window as unknown as { NDEFReader: NdefReaderConstructor }
  ).NDEFReader;
  const reader = new NDEFReaderCtor();

  reader.onreading = (event) => {
    const cardUid = normalizeNfcUid(event.serialNumber || "");
    const rawTextRecords = extractTextRecordsFromNdefEvent(event);
    const tokenPayload = rawTextRecords.find((t) =>
      t.toUpperCase().startsWith(MENTORIUM_NFC_PREFIX),
    );
    if (cardUid || tokenPayload) {
      params.onTagRead({
        cardUid,
        tokenPayload,
        rawTextRecords,
      });
    } else {
      params.onReadError?.(
        "Card tapped, but no Mentorium token or UID was readable. Please link this card first.",
      );
    }
  };

  reader.onreadingerror = () => {
    params.onReadError?.(
      'Blank or non-NDEF MIFARE Classic 1K card detected. Link this student card first using "Connect NFC Card" to auto-format it.',
    );
  };

  await reader.scan({ signal: params.signal });
}
