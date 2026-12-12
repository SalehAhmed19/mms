import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type {
  AcademicSession,
  AdmissionInquiry,
  AdmissionInquiryStatus,
  AdmissionOffer,
  ApplicationStatus,
  AttendanceEvent,
  AttendanceSession,
  AuditLog,
  Batch,
  CharityLedgerEntry,
  ClassRoutineSlot,
  Course,
  DashboardSummary,
  DayOfWeek,
  DiscountRecord,
  Enrollment,
  EnrollmentMode,
  ExamRecord,
  ExamScore,
  ExamType,
  ExpenseCategory,
  ExpenseRecord,
  FeeObligation,
  FeeStructure,
  FineExemption,
  GoogleSyncLog,
  LateFineRecord,
  NfcCardBinding,
  NfcCardType,
  NfcPairingRequest,
  Payment,
  PaymentApplication,
  PaymentMethod,
  PublicUser,
  PublicWebsitePayload,
  QRToken,
  RevenueAllocation,
  RoutineSubjectMode,
  ScanMethod,
  StaffMember,
  StaffStatus,
  Student,
  StudentPaymentRequest,
  StudentStatus,
  Subject,
  SystemSettings,
  Teacher,
  TeacherAssignment,
  TeacherSalaryRecord,
  TeacherSettlement,
  TeacherStatus,
  WebsiteSettings,
} from "../../src/types/mms";
import {
  buildPublicWebsitePayload,
  normalizeWebsiteSettings,
  validateAdmissionInquiryInput,
} from "../../src/lib/publicWebsite";
import {
  applyExpenseDuePayment,
  deriveExpensePaymentStatus,
  normalizeExpenseRecord,
  round2 as roundExpense2,
} from "../../src/lib/expenseAccounting";
import {
  calculateMonthlyFineAndStatus,
  calculateNetMonthlyFee,
  canAccessPrivateBatch,
  computeDurationMinutes,
  computeObligationFeeAdjustment,
  formatInstitutionalId,
  getDhakaDateString,
  hasFineRecordForDate,
  POSTPAID_LATE_FINE_START_DAY,
  POSTPAID_PAYMENT_WINDOW_END_DAY,
  POSTPAID_PAYMENT_WINDOW_START_DAY,
  PREPAID_TRANSITION_YEAR,
  resolveBillingSchedule,
  validateAttendanceTransition,
} from "../../src/lib/businessRules";
import {
  allocatePaymentAcrossSubjects,
  normalizeBatchSubjectConfigs,
  resolveEnrollmentFeePolicy,
  resolveStudentMonthlyGrossFee,
} from "../../src/lib/subjectRevenue";
import {
  applyDecemberFeeProrate,
  syncStudentUnpaidObligationsInPlace,
} from "../../src/lib/obligationSync";
import {
  addId,
  cleanupDeletedBatchReferences,
  cleanupDeletedCourseReferences,
  cleanupDeletedSubjectReferences,
  removeId,
  syncBatchTeacherLinks,
  syncCourseTeacherLinks,
} from "../../src/lib/academicHelpers";
import {
  canRolePerformCustomAttendance,
  canRoleTakeAttendanceForPerson,
  extractDhakaTimeHHmm,
  validateCustomAttendanceTimes,
} from "../../src/lib/attendanceHelpers";
import {
  buildWorkbookSnapshotPayload,
  validateAppsScriptWebAppUrl,
} from "../../src/lib/googleSheetsSync";
import { clearDemoRecordsInPlace } from "../../src/lib/productionReset";
import {
  applyStaffReorderAndRenumberInPlace,
  applyStudentReorderAndRenumberInPlace,
  applyTeacherReorderAndRenumberInPlace,
  reorderSubsetById,
} from "../../src/lib/reorderHelpers";
import {
  deleteAttendanceSessionInPlace,
  deleteFeeObligationInPlace,
  deleteFineExemptionInPlace,
  deleteObligationsByPeriodInPlace,
  deletePaymentApplicationInPlace,
  deletePaymentInPlace,
  deleteStudentPaymentRequestInPlace,
} from "../../src/lib/recordDeletion";
import {
  deleteTeacherPayrollByPeriodInPlace,
  deleteTeacherSalaryInPlace,
  deleteTeacherSettlementInPlace,
  generateMonthlyTeacherPayrollInPlace,
} from "../../src/lib/teacherPayroll";
import {
  invokeAppsScript,
  type AppsScriptBackupData,
  type AppsScriptPingData,
  type AppsScriptSnapshotData,
} from "./googleAppsScriptClient";
import {
  buildStudentReportCard,
  computeClassLeaderboard,
  computeStudentOfTheMonth,
  computeStudentOfTheYear,
} from "../../src/lib/academicReports";
import {
  detectRoutineConflicts,
  sortRoutineSlots,
  validateRoutineSubjectSelection,
  validateRoutineTimeRange,
} from "../../src/lib/classRoutine";
import {
  authService,
  generateReadableTempPassword,
  hashPassword,
} from "./authService";
import {
  evaluateZeroConflictScan,
  isValidNfcUid,
  normalizeNfcUid,
  parseAttendanceIdentifier,
  type RequestedScanMode,
} from "../../src/lib/nfcHelpers";
import {
  isServerlessRuntime,
  mmsRepository,
  type MmsDatabaseSchema,
} from "../repositories/mmsRepository";

interface CompanionDeviceHeartbeat {
  deviceKey: string;
  deviceLabel: string;
  userId: string;
  userName: string;
  webNfcReady: boolean;
  lastSeenAt: number;
}
export interface HardwareScanInput {
  cardUid: string;
  eventType?: RequestedScanMode; // 'ENTRY' | 'EXIT' | 'AUTO'
  deviceReference?: string;
  terminalId?: string;
}

const companionHeartbeats = new Map<string, CompanionDeviceHeartbeat>();
const COMPANION_ONLINE_TTL_MS = 18_000;
const PAIRING_REQUEST_TTL_MS = 3 * 60 * 1000; // 3 minutes

function pruneCompanionHeartbeats() {
  const cutoff = Date.now() - COMPANION_ONLINE_TTL_MS;
  for (const [key, item] of companionHeartbeats.entries()) {
    if (item.lastSeenAt < cutoff) companionHeartbeats.delete(key);
  }
}

function expireStalePairingRequests(db: MmsDatabaseSchema, nowMs = Date.now()) {
  if (!Array.isArray(db.nfcPairingRequests)) {
    db.nfcPairingRequests = [];
    return;
  }
  for (const req of db.nfcPairingRequests) {
    if (
      req.status === "WAITING" &&
      new Date(req.expiresAt).getTime() <= nowMs
    ) {
      req.status = "EXPIRED";
    }
  }
}

function resolvePersonProfile(
  db: MmsDatabaseSchema,
  personId: string,
  personType: "STUDENT" | "TEACHER" | "STAFF",
): {
  exists: boolean;
  personName: string;
  personActive: boolean;
  batchId?: string;
  subtitle?: string;
} {
  if (personType === "STUDENT") {
    const s = db.students.find((st) => st.studentId === personId);
    if (!s) return { exists: false, personName: "", personActive: false };
    return {
      exists: true,
      personName: s.fullName,
      personActive: s.status === "Active",
      batchId: s.batchIds[0],
      subtitle: [s.currentClass, s.academicGroup].filter(Boolean).join(" · "),
    };
  }
  if (personType === "TEACHER") {
    const t = db.teachers.find((tc) => tc.teacherId === personId);
    if (!t) return { exists: false, personName: "", personActive: false };
    return {
      exists: true,
      personName: t.fullName,
      personActive: t.status === "Active",
      batchId: t.batchIds[0],
      subtitle: t.specialization || "Faculty Member",
    };
  }
  const st = db.staff.find((sf) => sf.staffId === personId);
  if (!st) return { exists: false, personName: "", personActive: false };
  return {
    exists: true,
    personName: st.fullName,
    personActive: st.status === "Active" && st.attendanceEligible,
    subtitle: st.designation || "Staff Member",
  };
}

function bindNfcCardInDb(
  db: MmsDatabaseSchema,
  actor: PublicUser,
  input: {
    personId: string;
    personType: "STUDENT" | "TEACHER" | "STAFF";
    cardUid: string;
    cardType?: NfcCardType;
    writeVerified?: boolean;
    label?: string;
    forceReassign?: boolean;
  },
  requestId: string,
): { nfcCard: NfcCardBinding; qrToken: QRToken; reassignedFrom?: string } {
  if (!Array.isArray(db.nfcCards)) db.nfcCards = [];

  const teacherAuth = canRoleTakeAttendanceForPerson(
    actor.role,
    input.personType,
  );
  if (!teacherAuth.allowed) {
    throw appError(
      teacherAuth.message ||
        "Only Super Administrator can register Teacher NFC cards.",
      "FORBIDDEN",
      403,
    );
  }

  const normalizedUid = normalizeNfcUid(input.cardUid);
  if (!isValidNfcUid(normalizedUid)) {
    throw appError(
      "Invalid NFC card UID format. Please tap a valid MIFARE Classic 1K / NFC card.",
      "VALIDATION_ERROR",
      400,
    );
  }

  const profile = resolvePersonProfile(db, input.personId, input.personType);
  if (!profile.exists) {
    throw appError(
      `No ${input.personType.toLowerCase()} record found for ${input.personId}.`,
      "RECORD_NOT_FOUND",
      404,
    );
  }

  // Ensure the person has an Active opaque QRToken so QR and NFC share one revocable identity
  let qrToken = db.qrTokens.find(
    (q) => q.personId === input.personId && q.status === "Active",
  );
  if (!qrToken) {
    qrToken = generateOpaqueQrToken(
      input.personId,
      input.personType,
      actor.userId,
    );
    db.qrTokens.unshift(qrToken);
  }

  const nowIso = new Date().toISOString();
  let reassignedFrom: string | undefined;

  // Enforce global active uniqueness of hardware UID across all students/teachers/staff
  const existingOnOther = db.nfcCards.find(
    (c) =>
      c.status === "Active" &&
      c.cardUid === normalizedUid &&
      c.personId !== input.personId,
  );
  if (existingOnOther) {
    if (!input.forceReassign) {
      throw appError(
        `This NFC card (${normalizedUid}) is already linked to ${existingOnOther.personName} (${existingOnOther.personId}). Tap "Reassign Card" if you want to move it to ${profile.personName}.`,
        "CONFLICT_ERROR",
        409,
      );
    }
    existingOnOther.status = "Revoked";
    existingOnOther.revokedAt = nowIso;
    reassignedFrom = `${existingOnOther.personName} (${existingOnOther.personId})`;
    addAudit(
      db,
      actor,
      "NFC_CARD_REASSIGNED_REVOKED",
      "NfcCardBinding",
      existingOnOther.nfcCardId,
      requestId,
      { personId: existingOnOther.personId, status: "Active" },
      {
        personId: existingOnOther.personId,
        status: "Revoked",
        reassignedTo: input.personId,
      },
    );
  }

  // Only MIE-T001 (the institute owner) may hold 2 simultaneously Active
  // NFC items (ID card + key-tag). Everyone else keeps the standard rule:
  // a new link revokes all previous Active cards so lost/old cards cannot
  // linger. Re-linking the same UID always replaces its old binding, and
  // when a link would exceed the cap, the OLDEST Active binding is revoked.
  const MAX_ACTIVE_NFC_PER_PERSON = input.personId === "MIE-T001" ? 2 : 1;
  for (const prev of db.nfcCards) {
    if (
      prev.personId === input.personId &&
      prev.status === "Active" &&
      prev.cardUid === normalizedUid
    ) {
      prev.status = "Revoked";
      prev.revokedAt = nowIso;
    }
  }
  const activeForPerson = db.nfcCards.filter(
    (c) => c.personId === input.personId && c.status === "Active",
  );
  // db.nfcCards is newest-first; keep the newest (cap - 1), revoke the rest
  for (const prev of activeForPerson.slice(MAX_ACTIVE_NFC_PER_PERSON - 1)) {
    prev.status = "Revoked";
    prev.revokedAt = nowIso;
  }

  const nfcCard: NfcCardBinding = {
    nfcCardId: `NFC-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
    cardUid: normalizedUid,
    tokenValue: qrToken.tokenValue,
    personId: input.personId,
    personName: profile.personName,
    personType: input.personType,
    cardType: input.cardType || "MIFARE_CLASSIC_1K",
    writeVerified: Boolean(input.writeVerified),
    status: "Active",
    label: input.label?.trim() || "MIFARE Classic 1K ID Card",
    linkedAt: nowIso,
    linkedBy: actor.userId,
  };
  db.nfcCards.unshift(nfcCard);

  addAudit(
    db,
    actor,
    "NFC_CARD_LINKED",
    "NfcCardBinding",
    nfcCard.nfcCardId,
    requestId,
    undefined,
    {
      personId: nfcCard.personId,
      personType: nfcCard.personType,
      cardUid: nfcCard.cardUid,
      cardType: nfcCard.cardType,
      writeVerified: nfcCard.writeVerified,
      reassignedFrom,
    },
  );

  return { nfcCard, qrToken, reassignedFrom };
}

function resolveActiveAppsScriptUrl(db: MmsDatabaseSchema): {
  url: string;
  viaEnv: boolean;
} {
  const saved = (db.systemSettings.appsScriptWebAppUrl || "").trim();
  if (saved) return { url: saved, viaEnv: false };
  const fromEnv = (process.env.MMS_APPS_SCRIPT_URL || "").trim();
  if (fromEnv) return { url: fromEnv, viaEnv: true };
  return { url: "", viaEnv: false };
}

function addAudit(
  db: MmsDatabaseSchema,
  actor: PublicUser,
  actionType: string,
  affectedEntity: string,
  affectedRecordId: string,
  requestId: string,
  previousValue?: unknown,
  updatedValue?: unknown,
  metadata?: Record<string, unknown>,
): AuditLog {
  const entry: AuditLog = {
    auditId: `AUD-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
    userId: actor.userId,
    userName: actor.fullName,
    userRole: actor.role,
    actionType,
    affectedEntity,
    affectedRecordId,
    previousValue,
    updatedValue,
    timestamp: new Date().toISOString(),
    requestId,
    metadata,
  };
  db.auditLogs.unshift(entry);
  return entry;
}

function generateOpaqueQrToken(
  personId: string,
  personType: "STUDENT" | "TEACHER" | "STAFF",
  issuedBy: string,
): QRToken {
  const prefix =
    personType === "STUDENT" ? "S" : personType === "TEACHER" ? "T" : "ST";
  return {
    qrTokenId: `QRT-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
    tokenValue: `MIEQR-${prefix}-${crypto.randomBytes(8).toString("hex").toUpperCase()}`,
    personId,
    personType,
    status: "Active",
    issuedAt: new Date().toISOString(),
    issuedBy,
  };
}

function recalcObligationInPlace(
  obl: FeeObligation,
  evaluationDateDhaka: string,
  dailyRate: number,
  transitionYear: number = PREPAID_TRANSITION_YEAR,
) {
  const calc = calculateMonthlyFineAndStatus({
    billingYear: obl.billingYear,
    billingMonth: obl.billingMonth,
    netPrincipal: obl.netPrincipal,
    paidPrincipal: obl.paidPrincipal,
    paidFine: obl.paidFine,
    evaluationDateDhaka,
    principalCompletedDateDhaka: obl.principalCompletedDate,
    applicationSubmitted: obl.applicationSubmitted,
    applicationStatus: obl.applicationStatus,
    fineExemptionStatus: obl.fineExemptionStatus,
    approvedExemptionAmount: obl.approvedExemption,
    dailyRate,
    transitionYear,
  });

  obl.paymentWindowStart = calc.paymentWindowStart;
  obl.dueDate = calc.dueDate;
  obl.chargeableLateDays = calc.chargeableLateDays;
  obl.originalFine = calc.originalFine;
  obl.approvedExemption = calc.approvedExemption;
  obl.finalFine = calc.finalFine;
  obl.fineProvisional = calc.fineProvisional;
  obl.outstandingPrincipal = calc.outstandingPrincipal;
  obl.totalOutstanding = calc.totalOutstanding;
  obl.paymentStatus = calc.paymentStatus;
  obl.lastFineCalculatedDate = evaluationDateDhaka;
  obl.updatedAt = new Date().toISOString();
}

function appError(message: string, code: string, status: number) {
  return Object.assign(new Error(message), { code, status });
}

// ======================= GUARDIAN SMS (GREENWEB) — WEBSITE SCAN PATH =======================
// NFC ডিভাইসের ট্যাপে SMS পাঠায় Apps Script-এর GreenwebSms.gs; কিন্তু ওয়েবসাইটের
// QR স্ক্যান সেই পথে যায় না (সরাসরি এই সার্ভিসে আসে) — তাই এখানে একই নিয়মের
// TypeScript সংস্করণ, যাতে কারেন্ট না থাকলে ফোন দিয়ে QR স্ক্যান হলেও অভিভাবক
// SMS পান। সেটিংস Netlify environment variable থেকে আসে: GREENWEB_TOKEN না থাকলে
// ওয়েবসাইট পথে SMS চুপচাপ বন্ধ (ডিভাইসের পথে কোনো প্রভাব নেই); SMS_NOTIFY=ALL
// হলে ENTRY+EXIT দুটোতেই যাবে, না হলে শুধু ENTRY। SMS ব্যর্থ হলেও হাজিরা কখনো
// আটকায় না — সবকিছু try/catch-এর ভেতরে, ভুল হলে শুধু function log-এ থাকে।
const GREENWEB_API_URL_ = "https://api.greenweb.com.bd/api.php?json";

// --- বাংলা সংখ্যায় বদলানো: 09:02 -> ০৯:০২ ---
function toBanglaDigitsSms_(value: string): string {
  const bnDigits = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
  return value.replace(/[0-9]/g, (d) => bnDigits[Number(d)]);
}

// --- নম্বর ঠিক করা: +8801... / 8801... / 01... (GreenwebSms.gs-এর normalizeBdPhone_-এর মতোই) ---
function normalizeBdPhoneSms_(phone: string): string {
  const p = String(phone || "").replace(/[\s\-()]/g, "");
  if (p.startsWith("+880")) return p;
  if (p.startsWith("880")) return "+" + p;
  if (p.startsWith("01")) return "+880" + p.slice(1);
  return p;
}

// --- সময় 12-ঘণ্টা ফরম্যাটে, দিনের অংশসহ: 16:05 -> "বিকাল ৪:০৫", 09:02 -> "সকাল ৯:০২" ---
// (অভিভাবকদের অনেকেই 24-ঘণ্টা ফরম্যাট বোঝেন না — Saleh-এর সিদ্ধান্ত 2026-12-08;
//  GreenwebSms.gs-এর formatTimeBn12_-এর হুবহু একই নিয়ম)
function formatTimeBnSms_(tapDate: Date): string {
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
  return `${part} ${toBanglaDigitsSms_(`${h12}:${mm}`)}`;
}

// --- মেসেজ বানানো — GreenwebSms.gs-এর buildAttendanceSms_-এর হুবহু একই লেখা ---
// নাম: নিকনেম থাকলে সেটাই, না থাকলে ভালো নামের প্রথম শব্দ। সবসময় ১ সেগমেন্ট (৭০ অক্ষর)।
function buildAttendanceSmsText_(
  student: { fullName?: string; nickname?: string },
  eventType: string,
  tapDate: Date,
): string {
  const nickname = (student.nickname || "").trim();
  const name =
    nickname || (student.fullName || "").trim().split(/\s+/)[0] || "";
  const timeBn = formatTimeBnSms_(tapDate);
  return eventType === "EXIT"
    ? `Mentorium: ${name} আজ ${timeBn}-এ চলে গেছে।`
    : `Mentorium: ${name} আজ ${timeBn}-এ উপস্থিত হয়েছে।`;
}

// --- স্ক্যানের পর অভিভাবককে SMS — কখনো throw করে না, স্ক্যানের জবাব বদলায় না ---
async function notifyGuardianSmsForScan_(
  student:
    | { fullName?: string; nickname?: string; guardianPhone?: string }
    | undefined,
  eventType: string,
  tapDate: Date,
): Promise<void> {
  try {
    const token = (process.env.GREENWEB_TOKEN || "").trim();
    if (!token) return; // টোকেন নেই = ওয়েবসাইট পথে SMS বন্ধ (এটাই অফ সুইচ)
    if (!student) return;
    if (eventType === "DUPLICATE") return;
    const notifyAll =
      (process.env.SMS_NOTIFY || "").trim().toUpperCase() === "ALL";
    if (!notifyAll && eventType !== "ENTRY") return;
    const guardianPhone = (student.guardianPhone || "").trim();
    if (!guardianPhone) return;

    const message = buildAttendanceSmsText_(student, eventType, tapDate);
    const to = normalizeBdPhoneSms_(guardianPhone);
    const response = await fetch(GREENWEB_API_URL_, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token, to, message }).toString(),
      signal: AbortSignal.timeout(5000),
    });
    const text = await response.text();
    if (text.includes("SENT") || text.trim().startsWith("Ok:")) {
      console.log(`[GuardianSMS] ${eventType} SMS sent to ${to}: ${message}`);
    } else {
      console.error(
        `[GuardianSMS] Greenweb did not confirm send: ${text.slice(0, 200)}`,
      );
    }
  } catch (err) {
    console.error("[GuardianSMS] Failed (attendance unaffected):", err);
  }
}

export const mmsService = {
  // ======================= DASHBOARD =======================
  getDashboard(actor: PublicUser): DashboardSummary {
    const db = mmsRepository.load();
    const todayDhaka = getDhakaDateString();
    const [yStr, mStr] = todayDhaka.split("-");
    const currentYear = Number(yStr);
    const currentMonth = Number(mStr);
    const prevMonth = currentMonth === 1 ? 12 : currentMonth - 1;
    const prevYear = currentMonth === 1 ? currentYear - 1 : currentYear;

    const activeStudents = db.students.filter((s) => s.status === "Active");
    const newAdmissionsThisMonth = db.students.filter((s) =>
      s.admissionDate.startsWith(`${yStr}-${mStr}`),
    ).length;

    const completedPayments = db.payments.filter(
      (p) => p.status === "Completed",
    );
    const monthlyCollection = completedPayments
      .filter(
        (p) => p.billingYear === currentYear && p.billingMonth === currentMonth,
      )
      .reduce((sum, p) => sum + p.totalAmount, 0);

    const previousMonthCollection = completedPayments
      .filter((p) => p.billingYear === prevYear && p.billingMonth === prevMonth)
      .reduce((sum, p) => sum + p.totalAmount, 0);

    const unpaidObligations = db.feeObligations.filter(
      (o) => o.outstandingPrincipal > 0,
    );
    const outstandingPrincipal = unpaidObligations.reduce(
      (s, o) => s + o.outstandingPrincipal,
      0,
    );
    const studentsWithOutstanding = new Set(
      unpaidObligations.map((o) => o.studentId),
    ).size;

    const totalLateFines = db.feeObligations.reduce(
      (sum, o) => sum + Math.max(0, o.finalFine - o.paidFine),
      0,
    );

    const todaySessions = db.attendanceSessions.filter(
      (a) => a.date === todayDhaka && a.personType === "STUDENT",
    );
    const todayPresentStudents = todaySessions.filter(
      (a) =>
        a.status === "Present" ||
        a.status === "Late" ||
        a.status === "Incomplete Session",
    ).length;
    const todayAttendancePercent =
      activeStudents.length > 0
        ? Math.round((todayPresentStudents / activeStudents.length) * 100)
        : 0;

    const todayEvents = db.attendanceEvents.filter((e) =>
      e.eventTimestamp.startsWith(todayDhaka),
    );
    const todayEntryEvents = todayEvents.filter(
      (e) => e.eventType === "ENTRY",
    ).length;
    const todayExitEvents = todayEvents.filter(
      (e) => e.eventType === "EXIT",
    ).length;

    const pendingFeeApplications = db.paymentApplications.filter(
      (a) =>
        a.reviewStatus === "Submitted" || a.reviewStatus === "Under Review",
    ).length;

    const pendingFineExemptions = db.feeObligations.filter(
      (o) => o.fineExemptionStatus === "Pending",
    ).length;

    const charityBalance = db.charityLedger.reduce(
      (sum, c) => sum + c.amount,
      0,
    );
    const teacherSettlementDue = db.teacherSettlements
      .filter((s) => s.status === "Pending" || s.status === "Partially Settled")
      .reduce((sum, s) => sum + s.currentPayable, 0);

    // Build 6-month Financial Overview from actual records
    const monthLabels = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ];
    const financialOverview: DashboardSummary["financialOverview"] = [];
    for (let offset = 3; offset >= 0; offset--) {
      const d = new Date(Date.UTC(currentYear, currentMonth - 1 - offset, 1));
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth() + 1;
      const key = `${y}-${String(m).padStart(2, "0")}`;
      const obls = db.feeObligations.filter(
        (o) => o.billingYear === y && o.billingMonth === m,
      );
      const pays = completedPayments.filter(
        (p) => p.billingYear === y && p.billingMonth === m,
      );
      financialOverview.push({
        month: key,
        label: `${monthLabels[m - 1]} ${y}`,
        collectedPrincipal: pays.reduce((s, p) => s + p.principalPaid, 0),
        outstandingPrincipal: obls.reduce(
          (s, o) => s + o.outstandingPrincipal,
          0,
        ),
        lateFineCollected: pays.reduce((s, p) => s + p.finePaid, 0),
      });
    }

    // Revenue distribution strictly from eligible RevenueAllocations (reconciled 66/33/1)
    const revTotals = db.revenueAllocations.reduce(
      (acc, r) => ({
        eligibleRevenue: acc.eligibleRevenue + r.eligibleRevenue,
        teacherShare: acc.teacherShare + r.teacherShare,
        mentoriumShare: acc.mentoriumShare + r.mentoriumShare,
        charityShare: acc.charityShare + r.charityShare,
      }),
      {
        eligibleRevenue: 0,
        teacherShare: 0,
        mentoriumShare: 0,
        charityShare: 0,
      },
    );

    // 7-day attendance trend
    const sevenDayTrend: DashboardSummary["attendanceOverview"]["sevenDayTrend"] =
      [];
    for (let d = 6; d >= 0; d--) {
      const dt = new Date(Date.now() - d * 24 * 60 * 60 * 1000);
      const ymd = getDhakaDateString(dt);
      const dayPresent = db.attendanceSessions.filter(
        (a) =>
          a.date === ymd &&
          a.personType === "STUDENT" &&
          (a.status === "Present" ||
            a.status === "Late" ||
            a.status === "Incomplete Session"),
      ).length;
      const absent = Math.max(0, activeStudents.length - dayPresent);
      sevenDayTrend.push({
        date: ymd,
        label: ymd.slice(5),
        present: dayPresent,
        absent,
        rate:
          activeStudents.length > 0
            ? Math.round((dayPresent / activeStudents.length) * 100)
            : 0,
      });
    }

    const recentActivities = db.auditLogs.slice(0, 8).map((log) => ({
      id: log.auditId,
      type: log.actionType,
      title: log.actionType.replace(/_/g, " "),
      entity: `${log.affectedEntity} · ${log.affectedRecordId}`,
      actor: log.userName,
      timestamp: log.timestamp,
    }));

    const failedSyncCount = db.googleSyncLogs.filter(
      (s) => s.status === "Failed",
    ).length;
    const pendingSettlementsCount = db.teacherSettlements.filter(
      (s) => s.status === "Pending" || s.status === "Partially Settled",
    ).length;

    const pendingActions: DashboardSummary["pendingActions"] = [
      {
        id: "act-apps",
        category: "applications",
        count: pendingFeeApplications,
        route: "/mms-administration/fee-applications",
        severity: pendingFeeApplications > 0 ? "warning" : "info",
      },
      {
        id: "act-exemptions",
        category: "exemptions",
        count: pendingFineExemptions,
        route: "/mms-administration/fine-exemptions",
        severity: pendingFineExemptions > 0 ? "warning" : "info",
      },
      {
        id: "act-obligations",
        category: "obligations",
        count: unpaidObligations.length,
        route: "/mms-administration/obligations",
        severity: unpaidObligations.length > 0 ? "danger" : "info",
      },
      {
        id: "act-sync",
        category: "sync",
        count: failedSyncCount,
        route: "/mms-administration/system/google-sheets",
        severity: failedSyncCount > 0 ? "danger" : "info",
      },
      {
        id: "act-settlements",
        category: "settlements",
        count: pendingSettlementsCount,
        route: "/mms-administration/teacher-settlements",
        severity: pendingSettlementsCount > 0 ? "warning" : "info",
      },
    ];

    // Mask financial totals if role somehow lacks finance.read
    const canSeeFinance = actor.permissions.includes("finance.read");

    const testingStatus = mmsRepository.getTestingModeStatus();

    return {
      demoData: db.systemSettings.demoMode,
      testingMode: testingStatus.enabled,
      testingModeActivatedAt: testingStatus.activatedAt,
      currentDateDhaka: todayDhaka,
      kpis: {
        totalStudents: db.students.length,
        activeStudents: activeStudents.length,
        newAdmissionsThisMonth,
        monthlyCollection: canSeeFinance ? monthlyCollection : 0,
        previousMonthCollection: canSeeFinance ? previousMonthCollection : 0,
        outstandingPrincipal: canSeeFinance ? outstandingPrincipal : 0,
        studentsWithOutstanding: canSeeFinance ? studentsWithOutstanding : 0,
        todayPresentStudents,
        todayAttendancePercent,
        todayEntryEvents,
        todayExitEvents,
        totalTeachers: db.teachers.filter((t) => t.status === "Active").length,
        totalStaff: db.staff.filter((st) => st.status === "Active").length,
        pendingFeeApplications: canSeeFinance ? pendingFeeApplications : 0,
        pendingFineExemptions: canSeeFinance ? pendingFineExemptions : 0,
        totalLateFines: canSeeFinance ? totalLateFines : 0,
        charityBalance: canSeeFinance
          ? Math.round(charityBalance * 100) / 100
          : 0,
        teacherSettlementDue: canSeeFinance
          ? Math.round(teacherSettlementDue * 100) / 100
          : 0,
      },
      financialOverview: canSeeFinance ? financialOverview : [],
      revenueDistribution: canSeeFinance
        ? {
            eligibleRevenue: Math.round(revTotals.eligibleRevenue * 100) / 100,
            teacherShare: Math.round(revTotals.teacherShare * 100) / 100,
            mentoriumShare: Math.round(revTotals.mentoriumShare * 100) / 100,
            charityShare: Math.round(revTotals.charityShare * 100) / 100,
          }
        : {
            eligibleRevenue: 0,
            teacherShare: 0,
            mentoriumShare: 0,
            charityShare: 0,
          },
      attendanceOverview: {
        presentToday: todayPresentStudents,
        absentToday: Math.max(0, activeStudents.length - todayPresentStudents),
        lateToday: todaySessions.filter((a) => a.status === "Late").length,
        incompleteSessions: todaySessions.filter(
          (a) => a.status === "Incomplete Session",
        ).length,
        entryCount: todayEntryEvents,
        exitCount: todayExitEvents,
        sevenDayTrend,
      },
      recentActivities,
      pendingActions,
    };
  },

  // ======================= STUDENTS =======================
  listStudents(
    actor: PublicUser,
    filters: {
      search?: string;
      className?: string;
      batchId?: string;
      status?: string;
    },
  ) {
    const db = mmsRepository.load();
    const allowPrivate = canAccessPrivateBatch(actor.role);
    const privateBatchIds = new Set(
      db.batches
        .filter((b) => b.visibility === "PRIVATE")
        .map((b) => b.batchId),
    );

    const q = filters.search?.trim().toLowerCase() ?? "";
    return db.students
      .filter((s) => {
        if (
          filters.status &&
          filters.status !== "ALL" &&
          s.status !== filters.status
        )
          return false;
        if (
          filters.className &&
          filters.className !== "ALL" &&
          s.currentClass !== filters.className
        )
          return false;
        if (filters.batchId && filters.batchId !== "ALL") {
          if (!allowPrivate && privateBatchIds.has(filters.batchId))
            return false;
          if (!s.batchIds.includes(filters.batchId)) return false;
        }
        if (q) {
          const hit =
            s.studentId.toLowerCase().includes(q) ||
            s.fullName.toLowerCase().includes(q) ||
            (s.guardianPhone || "").toLowerCase().includes(q) ||
            (s.guardianName || "").toLowerCase().includes(q) ||
            (s.institution || "").toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .map((s) => {
        const visibleBatchIds = allowPrivate
          ? s.batchIds
          : s.batchIds.filter((bid) => !privateBatchIds.has(bid));
        const studentObls = db.feeObligations.filter(
          (o) => o.studentId === s.studentId,
        );
        const latestObl = studentObls.sort((a, b) =>
          `${b.billingYear}-${String(b.billingMonth).padStart(2, "0")}`.localeCompare(
            `${a.billingYear}-${String(a.billingMonth).padStart(2, "0")}`,
          ),
        )[0];
        const qr = db.qrTokens.find(
          (t) => t.personId === s.studentId && t.status === "Active",
        );
        return {
          ...s,
          batchIds: visibleBatchIds,
          latestPaymentStatus: latestObl?.paymentStatus ?? "Unpaid",
          totalOutstanding: studentObls.reduce(
            (sum, o) => sum + o.totalOutstanding,
            0,
          ),
          activeQrToken: qr?.tokenValue,
        };
      });
  },

  getStudentDetail(actor: PublicUser, studentId: string) {
    const db = mmsRepository.load();
    const student = db.students.find((s) => s.studentId === studentId);
    if (!student)
      throw appError("Student record not found.", "RECORD_NOT_FOUND", 404);
    const allowPrivate = canAccessPrivateBatch(actor.role);
    const privateBatchIds = new Set(
      db.batches
        .filter((b) => b.visibility === "PRIVATE")
        .map((b) => b.batchId),
    );

    const visibleBatchIds = allowPrivate
      ? student.batchIds
      : student.batchIds.filter((bid) => !privateBatchIds.has(bid));

    return {
      student: { ...student, batchIds: visibleBatchIds },
      batches: db.batches.filter((b) => visibleBatchIds.includes(b.batchId)),
      subjects: db.subjects.filter((sub) =>
        student.subjectIds.includes(sub.subjectId),
      ),
      obligations: db.feeObligations.filter((o) => o.studentId === studentId),
      payments: db.payments.filter((p) => p.studentId === studentId),
      ledger: db.financialLedger.filter((l) => l.studentId === studentId),
      fines: db.lateFines.filter((f) => f.studentId === studentId),
      applications: db.paymentApplications.filter(
        (a) => a.studentId === studentId,
      ),
      attendance: db.attendanceSessions.filter((a) => a.personId === studentId),
      qrToken:
        db.qrTokens.find(
          (q) => q.personId === studentId && q.status === "Active",
        ) ?? null,
      portalAccount: authService.getStudentPortalAccountSummary(studentId),
      auditLogs: db.auditLogs
        .filter((l) => l.affectedRecordId === studentId)
        .slice(0, 20),
    };
  },

  async createStudent(
    actor: PublicUser,
    input: Omit<
      Student,
      "internalId" | "studentId" | "qrTokenId" | "createdAt" | "updatedAt"
    > & {
      portalPassword?: string;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      db.idCounters.student += 1;
      const studentId = formatInstitutionalId("STUDENT", db.idCounters.student);
      if (db.students.some((s) => s.studentId === studentId)) {
        throw appError(
          "Duplicate student ID conflict.",
          "DUPLICATE_RECORD",
          409,
        );
      }
      const nowIso = new Date().toISOString();
      const qr = generateOpaqueQrToken(studentId, "STUDENT", actor.userId);
      db.qrTokens.push(qr);

      const { portalPassword, ...studentFields } = input;
      const student: Student = {
        ...studentFields,
        internalId: crypto.randomUUID(),
        studentId,
        qrTokenId: qr.qrTokenId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.students.unshift(student);

      // Automatically provision a Student Portal Account with salted scrypt password
      const trimmedPortalPwd = portalPassword?.trim();
      const issuedPortalPassword =
        trimmedPortalPwd && trimmedPortalPwd.length >= 6
          ? trimmedPortalPwd
          : generateReadableTempPassword();
      const { hash, salt } = hashPassword(issuedPortalPassword);
      db.studentAccounts.push({
        studentId,
        passwordHash: hash,
        passwordSalt: salt,
        status: "Active",
        mustChangePassword: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      // Record batch enrollments
      student.batchIds.forEach((batchId) => {
        db.enrollments.push({
          enrollmentId: `ENR-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
          studentId,
          batchId,
          sessionId:
            student.sessionId ||
            db.academicSessions[0]?.sessionId ||
            "SES-2026",
          enrolledAt: student.admissionDate || getDhakaDateString(),
          status: "Active",
        });
      });

      addAudit(
        db,
        actor,
        "STUDENT_CREATED",
        "Student",
        studentId,
        requestId,
        undefined,
        {
          fullName: student.fullName,
          currentClass: student.currentClass,
          batchIds: student.batchIds,
          portalAccountCreated: true,
        },
      );

      return { student, qrToken: qr, issuedPortalPassword };
    });
  },

  async updateStudent(
    actor: PublicUser,
    studentId: string,
    patch: Partial<Omit<Student, "internalId" | "studentId" | "createdAt">>,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const target = db.students.find((s) => s.studentId === studentId);
      if (!target)
        throw appError("Student not found.", "RECORD_NOT_FOUND", 404);
      const prev = { ...target };
      Object.assign(target, patch, {
        studentId: prev.studentId, // Institutional ID is permanent and immutable
        internalId: prev.internalId,
        updatedAt: new Date().toISOString(),
      });

      const feePolicyTouched =
        "discountType" in patch ||
        "discountValue" in patch ||
        "waiverAmount" in patch ||
        "monthlyFeeOverride" in patch ||
        "subjectIds" in patch ||
        "enrollmentMode" in patch ||
        "batchIds" in patch;

      const synced = feePolicyTouched
        ? syncStudentUnpaidObligationsInPlace(db, target, actor.fullName)
        : { updatedCount: 0, updatedObligationIds: [] };

      addAudit(
        db,
        actor,
        "STUDENT_UPDATED",
        "Student",
        studentId,
        requestId,
        {
          fullName: prev.fullName,
          currentClass: prev.currentClass,
          guardianPhone: prev.guardianPhone,
          status: prev.status,
          batchIds: prev.batchIds,
        },
        {
          fullName: target.fullName,
          currentClass: target.currentClass,
          guardianPhone: target.guardianPhone,
          status: target.status,
          batchIds: target.batchIds,
          syncedUnpaidObligations: synced.updatedObligationIds,
        },
      );
      return target;
    });
  },

  async updateStudentStatus(
    actor: PublicUser,
    studentId: string,
    status: StudentStatus,
    requestId: string,
  ) {
    return this.updateStudent(actor, studentId, { status }, requestId);
  },

  // ======================= TEACHERS & STAFF =======================
  listTeachersAndStaff() {
    const db = mmsRepository.load();
    const teachers = db.teachers.map((t) => {
      const allocs = db.revenueAllocations.filter(
        (a) => a.teacherId === t.teacherId,
      );
      const totalEarnedShare = allocs.reduce((s, a) => s + a.teacherShare, 0);
      const settlements = db.teacherSettlements.filter(
        (st) => st.teacherId === t.teacherId,
      );
      const pendingSettlement = settlements
        .filter(
          (st) => st.status === "Pending" || st.status === "Partially Settled",
        )
        .reduce((s, st) => s + st.currentPayable, 0);
      const qr = db.qrTokens.find(
        (q) => q.personId === t.teacherId && q.status === "Active",
      );
      return {
        ...t,
        totalEarnedShare: Math.round(totalEarnedShare * 100) / 100,
        pendingSettlement: Math.round(pendingSettlement * 100) / 100,
        activeQrToken: qr?.tokenValue,
      };
    });
    const staff = db.staff.map((st) => ({
      ...st,
      activeQrToken: db.qrTokens.find(
        (q) => q.personId === st.staffId && q.status === "Active",
      )?.tokenValue,
    }));
    return {
      teachers,
      staff,
      salaries: db.teacherSalaries,
      assignments: db.teacherAssignments,
    };
  },

  async createTeacher(
    actor: PublicUser,
    input: Omit<
      Teacher,
      "internalId" | "teacherId" | "qrTokenId" | "createdAt" | "updatedAt"
    >,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      db.idCounters.teacher += 1;
      const teacherId = formatInstitutionalId("TEACHER", db.idCounters.teacher);
      if (db.teachers.some((t) => t.teacherId === teacherId)) {
        throw appError(
          "Duplicate teacher ID conflict.",
          "DUPLICATE_RECORD",
          409,
        );
      }
      const nowIso = new Date().toISOString();
      const qr = generateOpaqueQrToken(teacherId, "TEACHER", actor.userId);
      db.qrTokens.push(qr);

      const isRevShare = input.compensationCategory === "REVENUE_SHARING";
      const teacher: Teacher = {
        ...input,
        internalId: crypto.randomUUID(),
        teacherId,
        courseIds: input.courseIds ?? [],
        batchIds: input.batchIds ?? [],
        revenueSharePercent: isRevShare ? 66 : 0,
        mentoriumSharePercent: isRevShare ? 33 : 100,
        charitySharePercent: isRevShare ? 1 : 0,
        fixedSalary: isRevShare ? 0 : Math.max(0, input.fixedSalary),
        qrTokenId: qr.qrTokenId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.teachers.unshift(teacher);

      // Sync initial course assignments if provided
      for (const courseId of teacher.courseIds ?? []) {
        const course = db.courses.find((c) => c.courseId === courseId);
        if (course) {
          syncCourseTeacherLinks({
            course,
            nextTeacherIds: addId(course.teacherIds, teacherId),
            teachers: db.teachers,
          });
        }
      }

      // Sync initial batch assignments if provided
      for (const batchId of teacher.batchIds) {
        const batch = db.batches.find((b) => b.batchId === batchId);
        if (
          batch &&
          (batch.visibility !== "PRIVATE" || canAccessPrivateBatch(actor.role))
        ) {
          syncBatchTeacherLinks({
            batch,
            nextTeacherIds: addId(batch.teacherIds, teacherId),
            teachers: db.teachers,
            teacherAssignments: db.teacherAssignments,
            effectiveDate: teacher.effectiveDate,
          });
        }
      }

      addAudit(
        db,
        actor,
        "TEACHER_CREATED",
        "Teacher",
        teacherId,
        requestId,
        undefined,
        {
          fullName: teacher.fullName,
          compensationCategory: teacher.compensationCategory,
        },
      );
      return { teacher, qrToken: qr };
    });
  },

  getTeacherDetail(actor: PublicUser, teacherId: string) {
    const db = mmsRepository.load();
    const teacher = db.teachers.find((t) => t.teacherId === teacherId);
    if (!teacher)
      throw appError("Teacher record not found.", "RECORD_NOT_FOUND", 404);

    const allowPrivate = canAccessPrivateBatch(actor.role);
    const visibleBatchesAll = db.batches
      .filter((b) => allowPrivate || b.visibility !== "PRIVATE")
      .map((b) => ({
        ...b,
        studentCount: db.students.filter(
          (s) => s.status === "Active" && s.batchIds.includes(b.batchId),
        ).length,
      }));

    const assignedBatches = visibleBatchesAll.filter(
      (b) =>
        b.teacherIds.includes(teacherId) ||
        teacher.batchIds.includes(b.batchId) ||
        b.revenueTeacherId === teacherId,
    );
    const assignedBatchIds = new Set(assignedBatches.map((b) => b.batchId));

    const assignedCourses = db.courses.filter(
      (c) =>
        (c.teacherIds ?? []).includes(teacherId) ||
        (teacher.courseIds ?? []).includes(c.courseId),
    );

    const uniqueStudentsTaught = new Set<string>();
    for (const st of db.students) {
      if (
        st.status === "Active" &&
        st.batchIds.some((bid) => assignedBatchIds.has(bid))
      ) {
        uniqueStudentsTaught.add(st.studentId);
      }
    }

    const salaries = db.teacherSalaries.filter(
      (s) => s.teacherId === teacherId,
    );
    const settlements = db.teacherSettlements.filter(
      (st) => st.teacherId === teacherId,
    );
    const revenueAllocations = db.revenueAllocations.filter(
      (a) => a.teacherId === teacherId,
    );
    const attendance = db.attendanceSessions.filter(
      (a) => a.personId === teacherId,
    );
    const qrToken =
      db.qrTokens.find(
        (q) => q.personId === teacherId && q.status === "Active",
      ) ?? null;
    const auditLogs = db.auditLogs
      .filter((l) => l.affectedRecordId === teacherId)
      .slice(0, 25);

    const totalEarnedShare =
      Math.round(
        revenueAllocations.reduce((sum, a) => sum + a.teacherShare, 0) * 100,
      ) / 100;
    const totalSalaryPaid =
      teacher.compensationCategory === "FIXED_SALARY"
        ? salaries.reduce((sum, s) => sum + s.paidAmount, 0)
        : Math.round(
            settlements.reduce((sum, s) => sum + s.paidAmount, 0) * 100,
          ) / 100;
    const pendingPayable =
      teacher.compensationCategory === "FIXED_SALARY"
        ? salaries.reduce((sum, s) => sum + s.outstandingAmount, 0)
        : Math.round(
            settlements
              .filter(
                (s) =>
                  s.status === "Pending" || s.status === "Partially Settled",
              )
              .reduce((sum, s) => sum + s.currentPayable, 0) * 100,
          ) / 100;

    return {
      teacher: {
        ...teacher,
        courseIds: assignedCourses.map((c) => c.courseId),
        batchIds: assignedBatches.map((b) => b.batchId),
      },
      courses: assignedCourses,
      batches: assignedBatches,
      allCourses: db.courses,
      allBatches: visibleBatchesAll,
      subjects: db.subjects.filter((sub) =>
        teacher.subjectIds.includes(sub.subjectId),
      ),
      salaries,
      settlements,
      revenueAllocations,
      attendance,
      qrToken,
      auditLogs,
      stats: {
        totalStudentsTaught: uniqueStudentsTaught.size,
        totalEarnedShare,
        totalSalaryPaid,
        pendingPayable,
      },
    };
  },

  async updateTeacher(
    actor: PublicUser,
    teacherId: string,
    patch: Partial<Omit<Teacher, "internalId" | "teacherId" | "createdAt">>,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const target = db.teachers.find((t) => t.teacherId === teacherId);
      if (!target)
        throw appError("Teacher not found.", "RECORD_NOT_FOUND", 404);
      const prev = { ...target };

      const nextCompCategory =
        patch.compensationCategory ?? target.compensationCategory;
      const isRevShare = nextCompCategory === "REVENUE_SHARING";

      Object.assign(target, patch, {
        teacherId: prev.teacherId,
        internalId: prev.internalId,
        compensationCategory: nextCompCategory,
        revenueSharePercent: isRevShare ? 66 : 0,
        mentoriumSharePercent: isRevShare ? 33 : 100,
        charitySharePercent: isRevShare ? 1 : 0,
        fixedSalary: isRevShare
          ? 0
          : Math.max(0, patch.fixedSalary ?? target.fixedSalary),
        updatedAt: new Date().toISOString(),
      });

      addAudit(
        db,
        actor,
        "TEACHER_UPDATED",
        "Teacher",
        teacherId,
        requestId,
        {
          fullName: prev.fullName,
          status: prev.status,
          compensationCategory: prev.compensationCategory,
        },
        {
          fullName: target.fullName,
          status: target.status,
          compensationCategory: target.compensationCategory,
        },
      );
      return target;
    });
  },

  async updateTeacherStatus(
    actor: PublicUser,
    teacherId: string,
    status: TeacherStatus,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const target = db.teachers.find((t) => t.teacherId === teacherId);
      if (!target)
        throw appError("Teacher not found.", "RECORD_NOT_FOUND", 404);
      const prevStatus = target.status;
      target.status = status;
      target.updatedAt = new Date().toISOString();
      addAudit(
        db,
        actor,
        "TEACHER_STATUS_CHANGED",
        "Teacher",
        teacherId,
        requestId,
        { status: prevStatus },
        { status: target.status },
      );
      return target;
    });
  },

  async createStaff(
    actor: PublicUser,
    input: Omit<
      StaffMember,
      "internalId" | "staffId" | "qrTokenId" | "createdAt" | "updatedAt"
    >,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      db.idCounters.staff += 1;
      const staffId = formatInstitutionalId("STAFF", db.idCounters.staff);
      const nowIso = new Date().toISOString();
      const qr = generateOpaqueQrToken(staffId, "STAFF", actor.userId);
      db.qrTokens.push(qr);
      const member: StaffMember = {
        ...input,
        internalId: crypto.randomUUID(),
        staffId,
        qrTokenId: qr.qrTokenId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.staff.unshift(member);
      addAudit(
        db,
        actor,
        "STAFF_CREATED",
        "Staff",
        staffId,
        requestId,
        undefined,
        {
          fullName: member.fullName,
          designation: member.designation,
        },
      );
      return { staff: member, qrToken: qr };
    });
  },

  async updateStaffStatus(
    actor: PublicUser,
    staffId: string,
    status: StaffStatus,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const target = db.staff.find((s) => s.staffId === staffId);
      if (!target)
        throw appError("Staff member not found.", "RECORD_NOT_FOUND", 404);
      const prevStatus = target.status;
      target.status = status;
      target.updatedAt = new Date().toISOString();
      addAudit(
        db,
        actor,
        "STAFF_STATUS_CHANGED",
        "Staff",
        staffId,
        requestId,
        { status: prevStatus },
        { status: target.status },
      );
      return target;
    });
  },

  async recordTeacherSalaryPayment(
    actor: PublicUser,
    input: {
      teacherId: string;
      period: string;
      amount: number;
      paymentMethod?: PaymentMethod;
      referenceNo?: string;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const teacher = db.teachers.find((t) => t.teacherId === input.teacherId);
      if (!teacher)
        throw appError("Teacher not found.", "RECORD_NOT_FOUND", 404);
      const nowIso = new Date().toISOString();
      const existing = db.teacherSalaries.find(
        (s) => s.teacherId === input.teacherId && s.period === input.period,
      );
      if (existing) {
        existing.paidAmount += input.amount;
        existing.lastPaymentAmount = input.amount;
        existing.outstandingAmount = Math.max(
          0,
          existing.baseSalary - existing.paidAmount,
        );
        existing.paymentDate = getDhakaDateString();
        existing.paymentMethod =
          input.paymentMethod || existing.paymentMethod || "Bank Transfer";
        existing.referenceNo = input.referenceNo || existing.referenceNo;
        existing.receiptNumber =
          existing.receiptNumber || `RCP-${existing.salaryId}`;
        existing.status = existing.outstandingAmount === 0 ? "Paid" : "Partial";
        addAudit(
          db,
          actor,
          "TEACHER_SALARY_PAID",
          "TeacherSalary",
          existing.salaryId,
          requestId,
          undefined,
          existing,
        );
        return existing;
      }
      const salaryId = `SAL-${Date.now()}`;
      const record: TeacherSalaryRecord = {
        salaryId,
        receiptNumber: `RCP-${salaryId}`,
        teacherId: input.teacherId,
        period: input.period,
        baseSalary: teacher.fixedSalary,
        paidAmount: input.amount,
        lastPaymentAmount: input.amount,
        outstandingAmount: Math.max(0, teacher.fixedSalary - input.amount),
        paymentDate: getDhakaDateString(),
        paymentMethod: input.paymentMethod || "Bank Transfer",
        referenceNo: input.referenceNo,
        status: input.amount >= teacher.fixedSalary ? "Paid" : "Partial",
        processedBy: actor.fullName,
        createdAt: nowIso,
      };
      db.teacherSalaries.unshift(record);
      addAudit(
        db,
        actor,
        "TEACHER_SALARY_PAID",
        "TeacherSalary",
        record.salaryId,
        requestId,
        undefined,
        record,
      );
      return record;
    });
  },

  // ======================= ACADEMICS (COURSES, SUBJECTS, BATCHES, ENROLLMENTS) =======================
  getAcademics(actor: PublicUser) {
    const db = mmsRepository.load();
    const allowPrivate = canAccessPrivateBatch(actor.role);
    const visibleBatches = db.batches
      .filter((b) => allowPrivate || b.visibility !== "PRIVATE")
      .map((b) => ({
        ...b,
        studentCount: db.students.filter(
          (s) => s.status === "Active" && s.batchIds.includes(b.batchId),
        ).length,
      }));
    const visibleBatchIds = new Set(visibleBatches.map((b) => b.batchId));
    return {
      courses: db.courses,
      subjects: db.subjects,
      sessions: db.academicSessions,
      batches: visibleBatches,
      enrollments: db.enrollments.filter((e) => visibleBatchIds.has(e.batchId)),
      teacherAssignments: db.teacherAssignments.filter((ta) =>
        visibleBatchIds.has(ta.batchId),
      ),
    };
  },

  async createCourse(
    actor: PublicUser,
    input: Omit<Course, "courseId" | "createdAt">,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const maxNum = db.courses.reduce((m, c) => {
        const n = Number(c.courseId.replace(/\D/g, ""));
        return Number.isFinite(n) ? Math.max(m, n) : m;
      }, 0);
      const course: Course = {
        ...input,
        teacherIds: input.teacherIds ?? [],
        courseId: `CRS-${String(maxNum + 1).padStart(3, "0")}`,
        createdAt: new Date().toISOString(),
      };
      db.courses.push(course);
      if (course.teacherIds && course.teacherIds.length > 0) {
        syncCourseTeacherLinks({
          course,
          nextTeacherIds: course.teacherIds,
          teachers: db.teachers,
        });
      }
      addAudit(
        db,
        actor,
        "COURSE_CREATED",
        "Course",
        course.courseId,
        requestId,
        undefined,
        course,
      );
      return course;
    });
  },

  async updateCourse(
    actor: PublicUser,
    courseId: string,
    patch: Partial<Omit<Course, "courseId" | "createdAt">>,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const course = db.courses.find((c) => c.courseId === courseId);
      if (!course) throw appError("Course not found.", "RECORD_NOT_FOUND", 404);
      const prev = { ...course };

      const { teacherIds, ...rest } = patch;
      Object.assign(course, rest, { courseId: prev.courseId });

      if (teacherIds !== undefined) {
        syncCourseTeacherLinks({
          course,
          nextTeacherIds: teacherIds,
          teachers: db.teachers,
        });
      }

      addAudit(
        db,
        actor,
        "COURSE_UPDATED",
        "Course",
        courseId,
        requestId,
        prev,
        course,
      );
      return course;
    });
  },

  async deleteCourse(actor: PublicUser, courseId: string, requestId: string) {
    return mmsRepository.withWriteLock((db) => {
      const idx = db.courses.findIndex((c) => c.courseId === courseId);
      if (idx === -1)
        throw appError("Course not found.", "RECORD_NOT_FOUND", 404);
      const [removed] = db.courses.splice(idx, 1);

      const summary = cleanupDeletedCourseReferences({
        courseId,
        students: db.students,
        teachers: db.teachers,
        batches: db.batches,
        subjects: db.subjects,
      });

      addAudit(
        db,
        actor,
        "COURSE_DELETED",
        "Course",
        courseId,
        requestId,
        removed,
        summary,
      );
      return { deletedCourseId: courseId, ...summary };
    });
  },

  async assignTeacherToCourse(
    actor: PublicUser,
    courseId: string,
    teacherId: string,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const course = db.courses.find((c) => c.courseId === courseId);
      const teacher = db.teachers.find((t) => t.teacherId === teacherId);
      if (!course || !teacher)
        throw appError("Course or teacher not found.", "RECORD_NOT_FOUND", 404);

      syncCourseTeacherLinks({
        course,
        nextTeacherIds: addId(course.teacherIds, teacherId),
        teachers: db.teachers,
      });

      addAudit(
        db,
        actor,
        "COURSE_TEACHER_ASSIGNED",
        "Course",
        courseId,
        requestId,
        undefined,
        {
          courseId,
          teacherId,
          teacherName: teacher.fullName,
        },
      );
      return course;
    });
  },

  async removeTeacherFromCourse(
    actor: PublicUser,
    courseId: string,
    teacherId: string,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const course = db.courses.find((c) => c.courseId === courseId);
      if (!course) throw appError("Course not found.", "RECORD_NOT_FOUND", 404);

      syncCourseTeacherLinks({
        course,
        nextTeacherIds: removeId(course.teacherIds, teacherId),
        teachers: db.teachers,
      });

      addAudit(
        db,
        actor,
        "COURSE_TEACHER_REMOVED",
        "Course",
        courseId,
        requestId,
        undefined,
        {
          courseId,
          teacherId,
        },
      );
      return course;
    });
  },

  async createSubject(
    actor: PublicUser,
    input: Omit<Subject, "subjectId">,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const normalizedCode = input.code.trim().toUpperCase();
      if (
        db.subjects.some((s) => s.code.trim().toUpperCase() === normalizedCode)
      ) {
        throw appError(
          `Subject code "${normalizedCode}" already exists.`,
          "DUPLICATE_SUBJECT_CODE",
          409,
        );
      }
      const maxNum = db.subjects.reduce((m, s) => {
        const n = Number(s.subjectId.replace(/\D/g, ""));
        return Number.isFinite(n) ? Math.max(m, n) : m;
      }, 0);
      const normalizedClass =
        input.className?.trim() ||
        input.academicLevels?.[0]?.trim() ||
        "All Classes";
      const subject: Subject = {
        ...input,
        code: normalizedCode,
        name: input.name.trim(),
        className: normalizedClass,
        academicLevels: input.academicLevels?.length
          ? input.academicLevels
          : [normalizedClass],
        category: input.category.trim(),
        subjectId: `SUB-${String(maxNum + 1).padStart(3, "0")}`,
      };
      db.subjects.push(subject);
      addAudit(
        db,
        actor,
        "SUBJECT_CREATED",
        "Subject",
        subject.subjectId,
        requestId,
        undefined,
        subject,
      );
      return subject;
    });
  },

  async createSubjectsBulk(
    actor: PublicUser,
    inputs: Array<Omit<Subject, "subjectId">>,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const existingCodes = new Set(
        db.subjects.map((s) => s.code.trim().toUpperCase()),
      );
      let maxNum = db.subjects.reduce((m, s) => {
        const n = Number(s.subjectId.replace(/\D/g, ""));
        return Number.isFinite(n) ? Math.max(m, n) : m;
      }, 0);

      const created: Subject[] = [];
      const skippedCodes: string[] = [];

      for (const input of inputs) {
        const normalizedCode = input.code.trim().toUpperCase();
        if (!normalizedCode || existingCodes.has(normalizedCode)) {
          skippedCodes.push(normalizedCode || input.name);
          continue;
        }
        maxNum += 1;
        const normalizedClass =
          input.className?.trim() ||
          input.academicLevels?.[0]?.trim() ||
          "All Classes";
        const subject: Subject = {
          ...input,
          code: normalizedCode,
          name: input.name.trim(),
          className: normalizedClass,
          academicLevels: input.academicLevels?.length
            ? input.academicLevels
            : [normalizedClass],
          category: input.category.trim(),
          subjectId: `SUB-${String(maxNum).padStart(3, "0")}`,
        };
        db.subjects.push(subject);
        existingCodes.add(normalizedCode);
        created.push(subject);
      }

      if (created.length === 0) {
        throw appError(
          "All selected subject codes already exist in the catalog.",
          "DUPLICATE_SUBJECT_CODE",
          409,
        );
      }

      addAudit(
        db,
        actor,
        "SUBJECTS_BULK_CREATED",
        "Subject",
        "BULK",
        requestId,
        undefined,
        {
          createdCount: created.length,
          skippedCodes,
          codes: created.map((s) => s.code),
        },
      );

      return { created, skippedCodes };
    });
  },

  async updateSubject(
    actor: PublicUser,
    subjectId: string,
    patch: Partial<Omit<Subject, "subjectId">>,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const subject = db.subjects.find((s) => s.subjectId === subjectId);
      if (!subject)
        throw appError("Subject not found.", "RECORD_NOT_FOUND", 404);
      const prev = { ...subject };

      const nextPatch: Partial<Omit<Subject, "subjectId">> = { ...patch };
      if (nextPatch.code !== undefined) {
        const normalizedCode = nextPatch.code.trim().toUpperCase();
        if (
          db.subjects.some(
            (s) =>
              s.subjectId !== subjectId &&
              s.code.trim().toUpperCase() === normalizedCode,
          )
        ) {
          throw appError(
            `Subject code "${normalizedCode}" already exists.`,
            "DUPLICATE_SUBJECT_CODE",
            409,
          );
        }
        nextPatch.code = normalizedCode;
      }
      if (nextPatch.name !== undefined) nextPatch.name = nextPatch.name.trim();
      if (nextPatch.category !== undefined)
        nextPatch.category = nextPatch.category.trim();
      if (nextPatch.className !== undefined) {
        const cls = nextPatch.className.trim() || "All Classes";
        nextPatch.className = cls;
        if (!nextPatch.academicLevels) nextPatch.academicLevels = [cls];
      }

      Object.assign(subject, nextPatch, { subjectId: prev.subjectId });
      addAudit(
        db,
        actor,
        "SUBJECT_UPDATED",
        "Subject",
        subjectId,
        requestId,
        prev,
        subject,
      );
      return subject;
    });
  },

  async deleteSubject(actor: PublicUser, subjectId: string, requestId: string) {
    return mmsRepository.withWriteLock((db) => {
      const idx = db.subjects.findIndex((s) => s.subjectId === subjectId);
      if (idx === -1)
        throw appError("Subject not found.", "RECORD_NOT_FOUND", 404);
      const [removed] = db.subjects.splice(idx, 1);

      const summary = cleanupDeletedSubjectReferences({
        subjectId,
        students: db.students,
        teachers: db.teachers,
        courses: db.courses,
        batches: db.batches,
        teacherAssignments: db.teacherAssignments,
      });

      addAudit(
        db,
        actor,
        "SUBJECT_DELETED",
        "Subject",
        subjectId,
        requestId,
        removed,
        summary,
      );
      return { deletedSubjectId: subjectId, ...summary };
    });
  },

  async createBatch(
    actor: PublicUser,
    input: Omit<Batch, "batchId" | "createdAt">,
    requestId: string,
  ) {
    if (input.visibility === "PRIVATE" && !canAccessPrivateBatch(actor.role)) {
      throw appError(
        "Insufficient permission to create private batches.",
        "ACCESS_DENIED",
        403,
      );
    }
    return mmsRepository.withWriteLock((db) => {
      const maxNum = db.batches.reduce((m, b) => {
        const n = Number(b.batchId.replace(/\D/g, ""));
        return Number.isFinite(n) ? Math.max(m, n) : m;
      }, 0);
      const normalizedConfigs = input.subjectConfigs
        ? normalizeBatchSubjectConfigs(input.subjectConfigs, input.subjectIds)
        : undefined;
      const mergedSubjectIds = normalizedConfigs
        ? Array.from(
            new Set([
              ...(input.subjectIds || []),
              ...normalizedConfigs.map((c) => c.subjectId),
            ]),
          )
        : input.subjectIds;

      const batch: Batch = {
        ...input,
        subjectIds: mergedSubjectIds,
        subjectConfigs: normalizedConfigs,
        batchId: `BAT-${String(maxNum + 1).padStart(3, "0")}`,
        createdAt: new Date().toISOString(),
      };
      db.batches.push(batch);
      syncBatchTeacherLinks({
        batch,
        nextTeacherIds: batch.teacherIds,
        teachers: db.teachers,
        teacherAssignments: db.teacherAssignments,
        effectiveDate: batch.startDate || getDhakaDateString(),
      });
      addAudit(
        db,
        actor,
        "BATCH_CREATED",
        "Batch",
        batch.batchId,
        requestId,
        undefined,
        batch,
      );
      return batch;
    });
  },

  async updateBatch(
    actor: PublicUser,
    batchId: string,
    patch: Partial<Omit<Batch, "batchId" | "createdAt">>,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const batch = db.batches.find((b) => b.batchId === batchId);
      if (!batch) throw appError("Batch not found.", "RECORD_NOT_FOUND", 404);
      if (
        (batch.visibility === "PRIVATE" || patch.visibility === "PRIVATE") &&
        !canAccessPrivateBatch(actor.role)
      ) {
        throw appError(
          "Insufficient permission to modify private batches.",
          "ACCESS_DENIED",
          403,
        );
      }

      const prev = { ...batch };
      const { teacherIds, subjectConfigs, ...rest } = patch;
      Object.assign(batch, rest, { batchId: prev.batchId });

      if (subjectConfigs !== undefined) {
        const normalized = normalizeBatchSubjectConfigs(subjectConfigs, []);
        batch.subjectConfigs = normalized;
        batch.subjectIds = Array.from(
          new Set(normalized.map((c) => c.subjectId)),
        );
      }

      if (!batch.revenueSharingEnabled) {
        batch.revenueTeacherId = undefined;
      }

      if (patch.customRevenueShareEnabled === false) {
        batch.customRevenueShareEnabled = false;
        batch.teacherSharePercent = undefined;
        batch.mentoriumSharePercent = undefined;
        batch.charitySharePercent = undefined;
      }

      if (
        teacherIds !== undefined ||
        subjectConfigs !== undefined ||
        patch.revenueTeacherId !== undefined ||
        patch.revenueSharingEnabled !== undefined ||
        patch.customRevenueShareEnabled !== undefined ||
        patch.teacherSharePercent !== undefined ||
        patch.mentoriumSharePercent !== undefined ||
        patch.charitySharePercent !== undefined
      ) {
        syncBatchTeacherLinks({
          batch,
          nextTeacherIds: teacherIds ?? batch.teacherIds,
          teachers: db.teachers,
          teacherAssignments: db.teacherAssignments,
          effectiveDate: getDhakaDateString(),
        });
      }

      addAudit(
        db,
        actor,
        "BATCH_UPDATED",
        "Batch",
        batchId,
        requestId,
        prev,
        batch,
      );
      return batch;
    });
  },

  async deleteBatch(actor: PublicUser, batchId: string, requestId: string) {
    return mmsRepository.withWriteLock((db) => {
      const idx = db.batches.findIndex((b) => b.batchId === batchId);
      if (idx === -1)
        throw appError("Batch not found.", "RECORD_NOT_FOUND", 404);
      const batch = db.batches[idx];
      if (
        batch.visibility === "PRIVATE" &&
        !canAccessPrivateBatch(actor.role)
      ) {
        throw appError(
          "Insufficient permission to delete private batches.",
          "ACCESS_DENIED",
          403,
        );
      }

      const [removed] = db.batches.splice(idx, 1);
      const summary = cleanupDeletedBatchReferences({
        batchId,
        students: db.students,
        teachers: db.teachers,
        enrollments: db.enrollments,
        teacherAssignments: db.teacherAssignments,
        removedDate: getDhakaDateString(),
      });

      addAudit(
        db,
        actor,
        "BATCH_DELETED",
        "Batch",
        batchId,
        requestId,
        removed,
        summary,
      );
      return { deletedBatchId: batchId, ...summary };
    });
  },

  async assignTeacherToBatch(
    actor: PublicUser,
    batchId: string,
    teacherId: string,
    setAsRevenueTeacher: boolean,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const batch = db.batches.find((b) => b.batchId === batchId);
      const teacher = db.teachers.find((t) => t.teacherId === teacherId);
      if (!batch || !teacher)
        throw appError("Batch or teacher not found.", "RECORD_NOT_FOUND", 404);
      if (
        batch.visibility === "PRIVATE" &&
        !canAccessPrivateBatch(actor.role)
      ) {
        throw appError("Private batch access denied.", "ACCESS_DENIED", 403);
      }

      if (teacher.compensationCategory === "REVENUE_SHARING") {
        batch.revenueSharingEnabled = true;
        const hasSubjectTeachers = (batch.subjectConfigs || []).some((c) =>
          Boolean(c.teacherId),
        );
        if (
          setAsRevenueTeacher ||
          (!batch.revenueTeacherId && !hasSubjectTeachers)
        ) {
          batch.revenueTeacherId = teacherId;
        }
      }

      syncBatchTeacherLinks({
        batch,
        nextTeacherIds: addId(batch.teacherIds, teacherId),
        teachers: db.teachers,
        teacherAssignments: db.teacherAssignments,
        effectiveDate: getDhakaDateString(),
      });

      addAudit(
        db,
        actor,
        "BATCH_TEACHER_ASSIGNED",
        "Batch",
        batchId,
        requestId,
        undefined,
        {
          batchId,
          teacherId,
          teacherName: teacher.fullName,
          setAsRevenueTeacher,
        },
      );
      return batch;
    });
  },

  async removeTeacherFromBatch(
    actor: PublicUser,
    batchId: string,
    teacherId: string,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const batch = db.batches.find((b) => b.batchId === batchId);
      if (!batch) throw appError("Batch not found.", "RECORD_NOT_FOUND", 404);
      if (
        batch.visibility === "PRIVATE" &&
        !canAccessPrivateBatch(actor.role)
      ) {
        throw appError("Private batch access denied.", "ACCESS_DENIED", 403);
      }

      if (batch.revenueTeacherId === teacherId) {
        batch.revenueTeacherId = undefined;
      }

      syncBatchTeacherLinks({
        batch,
        nextTeacherIds: removeId(batch.teacherIds, teacherId),
        teachers: db.teachers,
        teacherAssignments: db.teacherAssignments,
        effectiveDate: getDhakaDateString(),
      });

      addAudit(
        db,
        actor,
        "BATCH_TEACHER_REMOVED",
        "Batch",
        batchId,
        requestId,
        undefined,
        {
          batchId,
          teacherId,
        },
      );
      return batch;
    });
  },

  async assignStudentToBatch(
    actor: PublicUser,
    input: {
      studentId: string;
      batchId: string;
      transferFromBatchId?: string;
      enrollmentMode?: EnrollmentMode;
      subjectIds?: string[];
      customFeeAmount?: number | null;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const student = db.students.find((s) => s.studentId === input.studentId);
      const batch = db.batches.find((b) => b.batchId === input.batchId);
      if (!student || !batch)
        throw appError("Student or batch not found.", "RECORD_NOT_FOUND", 404);
      if (
        batch.visibility === "PRIVATE" &&
        !canAccessPrivateBatch(actor.role)
      ) {
        throw appError("Private batch access denied.", "ACCESS_DENIED", 403);
      }

      const mode: EnrollmentMode = input.enrollmentMode || "COMPLETE_BATCH";
      if (
        mode === "SUBJECT_WISE" &&
        (!input.subjectIds || input.subjectIds.length === 0)
      ) {
        throw appError(
          "Select at least 1 subject for subject-wise enrollment.",
          "VALIDATION_ERROR",
          400,
        );
      }

      const policy = resolveEnrollmentFeePolicy({
        enrollmentMode: mode,
        selectedSubjectIds: input.subjectIds,
        customFeeAmount: input.customFeeAmount,
        batch,
        subjects: db.subjects,
        teacherAssignments: db.teacherAssignments,
      });

      if (input.transferFromBatchId) {
        student.batchIds = student.batchIds.filter(
          (id) => id !== input.transferFromBatchId,
        );
        const oldEnr = db.enrollments.find(
          (e) =>
            e.studentId === student.studentId &&
            e.batchId === input.transferFromBatchId &&
            e.status === "Active",
        );
        if (oldEnr) {
          oldEnr.status = "Transferred";
          oldEnr.removedAt = getDhakaDateString();
        }
      }

      if (!student.batchIds.includes(batch.batchId)) {
        student.batchIds.push(batch.batchId);
      }

      student.enrollmentMode = policy.enrollmentMode;
      student.subjectIds = policy.effectiveSubjectIds;
      student.monthlyFeeOverride = policy.monthlyFeeOverrideToStore;
      student.updatedAt = new Date().toISOString();

      // End any previous active enrollment for this exact same student+batch so the latest policy wins cleanly
      const existingSameBatch = db.enrollments.find(
        (e) =>
          e.studentId === student.studentId &&
          e.batchId === batch.batchId &&
          e.status === "Active",
      );
      if (existingSameBatch) {
        existingSameBatch.status = "Transferred";
        existingSameBatch.removedAt = getDhakaDateString();
      }

      const enrollment: Enrollment = {
        enrollmentId: `ENR-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
        studentId: student.studentId,
        batchId: batch.batchId,
        sessionId: batch.sessionId,
        enrollmentMode: policy.enrollmentMode,
        subjectIds: policy.effectiveSubjectIds,
        monthlyFee: policy.grossMonthlyFee,
        customFeeAmount: policy.monthlyFeeOverrideToStore,
        enrolledAt: getDhakaDateString(),
        transferredFromBatchId: input.transferFromBatchId,
        status: "Active",
      };
      db.enrollments.unshift(enrollment);
      syncStudentUnpaidObligationsInPlace(db, student, actor.fullName);
      addAudit(
        db,
        actor,
        "ENROLLMENT_UPDATED",
        "Enrollment",
        enrollment.enrollmentId,
        requestId,
        undefined,
        {
          ...enrollment,
          feeRuleLabel: policy.feeRuleLabel,
        },
      );
      return enrollment;
    });
  },

  async bulkEnrollStudents(
    actor: PublicUser,
    input: {
      batchId: string;
      entries: Array<{
        studentId: string;
        enrollmentMode: EnrollmentMode;
        subjectIds?: string[];
        customFeeAmount?: number | null;
      }>;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const batch = db.batches.find((b) => b.batchId === input.batchId);
      if (!batch)
        throw appError("Target batch not found.", "RECORD_NOT_FOUND", 404);
      if (
        batch.visibility === "PRIVATE" &&
        !canAccessPrivateBatch(actor.role)
      ) {
        throw appError("Private batch access denied.", "ACCESS_DENIED", 403);
      }

      const enrolled: Enrollment[] = [];
      const skippedStudentIds: string[] = [];
      const seenStudentIds = new Set<string>();
      const today = getDhakaDateString();
      const nowIso = new Date().toISOString();

      for (const entry of input.entries) {
        if (!entry.studentId || seenStudentIds.has(entry.studentId)) continue;
        seenStudentIds.add(entry.studentId);

        const student = db.students.find(
          (s) => s.studentId === entry.studentId,
        );
        if (!student) {
          skippedStudentIds.push(entry.studentId);
          continue;
        }

        const alreadyActive =
          student.batchIds.includes(batch.batchId) &&
          db.enrollments.some(
            (e) =>
              e.studentId === student.studentId &&
              e.batchId === batch.batchId &&
              e.status === "Active",
          );
        if (alreadyActive) {
          skippedStudentIds.push(student.studentId);
          continue;
        }

        const mode: EnrollmentMode = entry.enrollmentMode || "COMPLETE_BATCH";
        if (
          mode === "SUBJECT_WISE" &&
          (!entry.subjectIds || entry.subjectIds.length === 0)
        ) {
          throw appError(
            `Select at least 1 subject for subject-wise enrollment (${student.studentId}).`,
            "VALIDATION_ERROR",
            400,
          );
        }

        const policy = resolveEnrollmentFeePolicy({
          enrollmentMode: mode,
          selectedSubjectIds: entry.subjectIds,
          customFeeAmount: entry.customFeeAmount,
          batch,
          subjects: db.subjects,
          teacherAssignments: db.teacherAssignments,
        });

        if (!student.batchIds.includes(batch.batchId)) {
          student.batchIds.push(batch.batchId);
        }
        student.enrollmentMode = policy.enrollmentMode;
        student.subjectIds = policy.effectiveSubjectIds;
        student.monthlyFeeOverride = policy.monthlyFeeOverrideToStore;
        student.updatedAt = nowIso;

        const enrollment: Enrollment = {
          enrollmentId: `ENR-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
          studentId: student.studentId,
          batchId: batch.batchId,
          sessionId: batch.sessionId,
          enrollmentMode: policy.enrollmentMode,
          subjectIds: policy.effectiveSubjectIds,
          monthlyFee: policy.grossMonthlyFee,
          customFeeAmount: policy.monthlyFeeOverrideToStore,
          enrolledAt: today,
          status: "Active",
        };
        db.enrollments.unshift(enrollment);
        syncStudentUnpaidObligationsInPlace(db, student, actor.fullName);
        enrolled.push(enrollment);
      }

      if (enrolled.length === 0) {
        throw appError(
          "All selected students are already actively enrolled in this batch.",
          "DUPLICATE_RECORD",
          409,
        );
      }

      addAudit(
        db,
        actor,
        "ENROLLMENTS_BULK_CREATED",
        "Enrollment",
        batch.batchId,
        requestId,
        undefined,
        {
          batchId: batch.batchId,
          batchName: batch.name,
          enrolledCount: enrolled.length,
          skippedStudentIds,
          studentIds: enrolled.map((e) => e.studentId),
        },
      );

      return { enrolled, skippedStudentIds };
    });
  },

  // ======================= FINANCE, FEES, OBLIGATIONS, PAYMENTS, FINES =======================
  getFinanceOverview() {
    const db = mmsRepository.load();
    return {
      feeStructures: db.feeStructures,
      discounts: db.discounts,
      obligations: db.feeObligations,
      payments: db.payments,
      ledger: db.financialLedger,
      lateFines: db.lateFines,
      applications: db.paymentApplications,
      exemptions: db.fineExemptions,
      revenueAllocations: db.revenueAllocations,
      settlements: db.teacherSettlements,
      teacherSalaries: db.teacherSalaries,
      teacherAssignments: db.teacherAssignments,
      charityLedger: db.charityLedger,
      expenses: db.expenses,
      staff: db.staff.map((st) => ({
        staffId: st.staffId,
        fullName: st.fullName,
        designation: st.designation,
        monthlySalary: st.monthlySalary,
        status: st.status,
      })),
      settings: {
        revenueShareTeacherPct: db.systemSettings.revenueShareTeacherPct,
        revenueShareMentoriumPct: db.systemSettings.revenueShareMentoriumPct,
        revenueShareCharityPct: db.systemSettings.revenueShareCharityPct,
        ownerTeacherId: db.systemSettings.ownerTeacherId,
      },
      students: db.students.map((s) => ({
        studentId: s.studentId,
        fullName: s.fullName,
        currentClass: s.currentClass,
        status: s.status,
        batchIds: s.batchIds,
        subjectIds: s.subjectIds,
        enrollmentMode: s.enrollmentMode,
        guardianName: s.guardianName,
        guardianPhone: s.guardianPhone,
        guardianWhatsapp: s.guardianWhatsapp,
        monthlyFeeOverride: s.monthlyFeeOverride,
        discountType: s.discountType,
        discountValue: s.discountValue,
        waiverAmount: s.waiverAmount,
        scholarshipInfo: s.scholarshipInfo,
      })),
      teachers: db.teachers.map((t) => ({
        teacherId: t.teacherId,
        fullName: t.fullName,
        specialization: t.specialization,
        phone: t.phone,
        status: t.status,
        compensationCategory: t.compensationCategory,
        fixedSalary: t.fixedSalary,
        revenueSharePercent: t.revenueSharePercent,
        mentoriumSharePercent: t.mentoriumSharePercent,
        charitySharePercent: t.charitySharePercent,
        batchIds: t.batchIds,
        subjectIds: t.subjectIds,
      })),
      batches: db.batches.map((b) => ({
        batchId: b.batchId,
        name: b.name,
        className: b.className,
        monthlyFee: b.monthlyFee,
        revenueSharingEnabled: b.revenueSharingEnabled,
        revenueTeacherId: b.revenueTeacherId,
        customRevenueShareEnabled: b.customRevenueShareEnabled,
        teacherSharePercent: b.teacherSharePercent,
        mentoriumSharePercent: b.mentoriumSharePercent,
        charitySharePercent: b.charitySharePercent,
        teacherIds: b.teacherIds,
        subjectIds: b.subjectIds,
        subjectConfigs: b.subjectConfigs,
      })),
      subjects: db.subjects.map((sub) => ({
        subjectId: sub.subjectId,
        code: sub.code,
        name: sub.name,
        category: sub.category,
        defaultSubjectFee: sub.defaultSubjectFee,
      })),
      studentPaymentRequests: db.studentPaymentRequests,
    };
  },

  async createFeeStructure(
    actor: PublicUser,
    input: Omit<FeeStructure, "feeStructureId" | "createdAt">,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const maxNum = db.feeStructures.reduce((max, fs) => {
        const num = Number(fs.feeStructureId.replace(/^FST-/i, ""));
        return Number.isFinite(num) ? Math.max(max, num) : max;
      }, 0);
      const fsRecord: FeeStructure = {
        ...input,
        feeStructureId: `FST-${String(maxNum + 1).padStart(3, "0")}`,
        createdAt: new Date().toISOString(),
      };
      db.feeStructures.unshift(fsRecord);
      addAudit(
        db,
        actor,
        "FEE_STRUCTURE_CREATED",
        "FeeStructure",
        fsRecord.feeStructureId,
        requestId,
        undefined,
        fsRecord,
      );
      return fsRecord;
    });
  },

  async updateFeeStructure(
    actor: PublicUser,
    feeStructureId: string,
    patch: Partial<Omit<FeeStructure, "feeStructureId" | "createdAt">>,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const target = db.feeStructures.find(
        (fs) => fs.feeStructureId === feeStructureId,
      );
      if (!target)
        throw appError("Fee structure not found.", "RECORD_NOT_FOUND", 404);
      const prev = { ...target };
      Object.assign(target, patch, {
        feeStructureId: prev.feeStructureId,
        createdAt: prev.createdAt,
      });
      addAudit(
        db,
        actor,
        "FEE_STRUCTURE_UPDATED",
        "FeeStructure",
        feeStructureId,
        requestId,
        {
          name: prev.name,
          amount: prev.amount,
          feeType: prev.feeType,
          scope: prev.scope,
          status: prev.status,
        },
        {
          name: target.name,
          amount: target.amount,
          feeType: target.feeType,
          scope: target.scope,
          status: target.status,
        },
      );
      return target;
    });
  },

  async deleteFeeStructure(
    actor: PublicUser,
    feeStructureId: string,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const idx = db.feeStructures.findIndex(
        (fs) => fs.feeStructureId === feeStructureId,
      );
      if (idx === -1)
        throw appError("Fee structure not found.", "RECORD_NOT_FOUND", 404);
      const [removed] = db.feeStructures.splice(idx, 1);
      for (const s of db.students) {
        if (s.feeStructureId === feeStructureId) {
          s.feeStructureId = undefined;
        }
      }
      addAudit(
        db,
        actor,
        "FEE_STRUCTURE_DELETED",
        "FeeStructure",
        feeStructureId,
        requestId,
        removed,
        undefined,
      );
      return { deletedFeeStructureId: feeStructureId };
    });
  },

  async updateFeeObligation(
    actor: PublicUser,
    obligationId: string,
    input: {
      principalAmount: number;
      discountAmount: number;
      waiverAmount: number;
      reason: string;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const obl = db.feeObligations.find(
        (o) => o.obligationId === obligationId,
      );
      if (!obl)
        throw appError("Fee obligation not found.", "RECORD_NOT_FOUND", 404);

      const prevSnapshot = {
        principalAmount: obl.principalAmount,
        discountAmount: obl.discountAmount,
        waiverAmount: obl.waiverAmount,
        netPrincipal: obl.netPrincipal,
        totalOutstanding: obl.totalOutstanding,
        paymentStatus: obl.paymentStatus,
      };

      const calc = computeObligationFeeAdjustment({
        previousNetPrincipal: obl.netPrincipal,
        paidPrincipal: obl.paidPrincipal,
        principalAmount: input.principalAmount,
        discountAmount: input.discountAmount,
        waiverAmount: input.waiverAmount,
      });

      if (!calc.valid) {
        throw appError(
          calc.error || "Invalid fee adjustment.",
          "VALIDATION_ERROR",
          400,
        );
      }

      obl.principalAmount = calc.principalAmount;
      obl.discountAmount = calc.discountAmount;
      obl.waiverAmount = calc.waiverAmount;
      obl.netPrincipal = calc.netPrincipal;

      if (
        obl.netPrincipal <= obl.paidPrincipal &&
        !obl.principalCompletedDate
      ) {
        obl.principalCompletedDate = getDhakaDateString();
      } else if (obl.netPrincipal > obl.paidPrincipal) {
        obl.principalCompletedDate = undefined;
      }

      recalcObligationInPlace(
        obl,
        getDhakaDateString(),
        db.systemSettings.dailyLateFineBdt,
      );

      if (calc.delta !== 0) {
        const lastStudentEntry = db.financialLedger.find(
          (l) => l.studentId === obl.studentId,
        );
        const opening = lastStudentEntry
          ? lastStudentEntry.closingBalance
          : prevSnapshot.totalOutstanding;
        const debit = calc.delta > 0 ? calc.delta : 0;
        const credit = calc.delta < 0 ? Math.abs(calc.delta) : 0;
        const closing = Math.max(0, opening + debit - credit);

        db.financialLedger.unshift({
          ledgerId: `LDG-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
          studentId: obl.studentId,
          obligationId: obl.obligationId,
          entryType: "ADJUSTMENT",
          debit,
          credit,
          openingBalance: opening,
          closingBalance: closing,
          description: `Fee adjusted (${obl.billingYear}-${String(obl.billingMonth).padStart(2, "0")}): ${input.reason}`,
          referenceId: obl.obligationId,
          actorId: actor.fullName,
          createdAt: new Date().toISOString(),
        });
      }

      addAudit(
        db,
        actor,
        "FEE_OBLIGATION_ADJUSTED",
        "FeeObligation",
        obligationId,
        requestId,
        prevSnapshot,
        {
          principalAmount: obl.principalAmount,
          discountAmount: obl.discountAmount,
          waiverAmount: obl.waiverAmount,
          netPrincipal: obl.netPrincipal,
          totalOutstanding: obl.totalOutstanding,
          paymentStatus: obl.paymentStatus,
          reason: input.reason,
        },
      );

      return obl;
    });
  },

  async deleteFeeObligation(
    actor: PublicUser,
    obligationId: string,
    requestId: string,
  ) {
    if (actor.role !== "SUPER_ADMIN") {
      throw appError(
        "Only Super Administrator can delete monthly fee obligations.",
        "ACCESS_DENIED",
        403,
      );
    }
    return mmsRepository.withWriteLock((db) => {
      const removed = deleteFeeObligationInPlace(db, obligationId);
      if (!removed)
        throw appError("Fee obligation not found.", "RECORD_NOT_FOUND", 404);
      addAudit(
        db,
        actor,
        "FEE_OBLIGATION_DELETED",
        "FeeObligation",
        obligationId,
        requestId,
        removed,
        undefined,
      );
      return removed;
    });
  },

  async deleteObligationsByPeriod(
    actor: PublicUser,
    input: { billingMonth: number; billingYear: number; includePaid?: boolean },
    requestId: string,
  ) {
    if (actor.role !== "SUPER_ADMIN") {
      throw appError(
        "Only Super Administrator can delete monthly fee obligation periods.",
        "ACCESS_DENIED",
        403,
      );
    }
    return mmsRepository.withWriteLock((db) => {
      const result = deleteObligationsByPeriodInPlace(db, input);
      if (result.deletedCount === 0 && result.skippedPaidCount === 0) {
        throw appError(
          "No obligations found for the selected billing month and year.",
          "RECORD_NOT_FOUND",
          404,
        );
      }
      addAudit(
        db,
        actor,
        "FEE_OBLIGATION_PERIOD_DELETED",
        "FeeObligation",
        `${input.billingYear}-${String(input.billingMonth).padStart(2, "0")}`,
        requestId,
        undefined,
        result,
      );
      return result;
    });
  },

  async deletePayment(actor: PublicUser, paymentId: string, requestId: string) {
    if (actor.role !== "SUPER_ADMIN") {
      throw appError(
        "Only Super Administrator can permanently delete payment records.",
        "ACCESS_DENIED",
        403,
      );
    }
    return mmsRepository.withWriteLock((db) => {
      const removed = deletePaymentInPlace(db, paymentId);
      if (!removed)
        throw appError("Payment record not found.", "RECORD_NOT_FOUND", 404);
      addAudit(
        db,
        actor,
        "PAYMENT_DELETED",
        "Payment",
        paymentId,
        requestId,
        removed,
        undefined,
      );
      return removed;
    });
  },

  async deleteStudentPaymentRequest(
    actor: PublicUser,
    targetRequestId: string,
    requestId: string,
  ) {
    if (actor.role !== "SUPER_ADMIN") {
      throw appError(
        "Only Super Administrator can delete student payment submissions.",
        "ACCESS_DENIED",
        403,
      );
    }
    return mmsRepository.withWriteLock((db) => {
      const removed = deleteStudentPaymentRequestInPlace(db, targetRequestId);
      if (!removed)
        throw appError(
          "Student payment request not found.",
          "RECORD_NOT_FOUND",
          404,
        );
      addAudit(
        db,
        actor,
        "STUDENT_PAYMENT_REQUEST_DELETED",
        "StudentPaymentRequest",
        targetRequestId,
        requestId,
        removed,
        undefined,
      );
      return removed;
    });
  },

  async deletePaymentApplication(
    actor: PublicUser,
    applicationId: string,
    requestId: string,
  ) {
    if (actor.role !== "SUPER_ADMIN") {
      throw appError(
        "Only Super Administrator can delete fee delay applications.",
        "ACCESS_DENIED",
        403,
      );
    }
    return mmsRepository.withWriteLock((db) => {
      const removed = deletePaymentApplicationInPlace(db, applicationId);
      if (!removed)
        throw appError(
          "Fee delay application not found.",
          "RECORD_NOT_FOUND",
          404,
        );
      addAudit(
        db,
        actor,
        "PAYMENT_APPLICATION_DELETED",
        "PaymentApplication",
        applicationId,
        requestId,
        removed,
        undefined,
      );
      return removed;
    });
  },

  async deleteFineExemption(
    actor: PublicUser,
    exemptionId: string,
    requestId: string,
  ) {
    if (actor.role !== "SUPER_ADMIN") {
      throw appError(
        "Only Super Administrator can delete fine exemption records.",
        "ACCESS_DENIED",
        403,
      );
    }
    return mmsRepository.withWriteLock((db) => {
      const removed = deleteFineExemptionInPlace(db, exemptionId);
      if (!removed)
        throw appError(
          "Fine exemption record not found.",
          "RECORD_NOT_FOUND",
          404,
        );
      addAudit(
        db,
        actor,
        "FINE_EXEMPTION_DELETED",
        "FineExemption",
        exemptionId,
        requestId,
        removed,
        undefined,
      );
      return removed;
    });
  },

  async deleteAttendanceSession(
    actor: PublicUser,
    attendanceId: string,
    requestId: string,
  ) {
    if (actor.role !== "SUPER_ADMIN") {
      throw appError(
        "Only Super Administrator can delete attendance records.",
        "ACCESS_DENIED",
        403,
      );
    }
    return mmsRepository.withWriteLock((db) => {
      const removed = deleteAttendanceSessionInPlace(db, attendanceId);
      if (!removed)
        throw appError("Attendance record not found.", "RECORD_NOT_FOUND", 404);
      addAudit(
        db,
        actor,
        "ATTENDANCE_SESSION_DELETED",
        "AttendanceSession",
        attendanceId,
        requestId,
        removed,
        undefined,
      );
      return removed;
    });
  },

  /**
   * Idempotent Monthly Fee Obligation Generator (SRS §9.6 & §10.2).
   * Prevents duplicate obligations for the same student + billingMonth + billingYear.
   */
  async generateMonthlyObligations(
    actor: PublicUser,
    input: { billingMonth: number; billingYear: number },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const todayDhaka = getDhakaDateString();
      const activeStudents = db.students.filter((s) => s.status === "Active");
      const created: FeeObligation[] = [];
      let skipped = 0;
      let refreshedCount = 0;

      for (const student of activeStudents) {
        const exists = db.feeObligations.some(
          (o) =>
            o.studentId === student.studentId &&
            o.billingMonth === input.billingMonth &&
            o.billingYear === input.billingYear,
        );
        if (exists) {
          const synced = syncStudentUnpaidObligationsInPlace(
            db,
            student,
            actor.fullName,
            {
              onlyBillingMonth: input.billingMonth,
              onlyBillingYear: input.billingYear,
              evaluationDateDhaka: todayDhaka,
            },
          );
          if (synced.updatedCount > 0) {
            refreshedCount += synced.updatedCount;
          } else {
            skipped += 1;
          }
          continue;
        }

        const primaryBatch = db.batches.find((b) =>
          student.batchIds.includes(b.batchId),
        );
        const { grossFee: grossMonthlyFee } = resolveStudentMonthlyGrossFee({
          monthlyFeeOverride: student.monthlyFeeOverride,
          enrollmentMode: student.enrollmentMode,
          studentSubjectIds: student.subjectIds,
          batch: primaryBatch,
          subjects: db.subjects,
          teacherAssignments: db.teacherAssignments,
        });
        // December rule (every year): students are charged for 10 days
        // only — fee / 30 * 10, rounded — classes after 10 Dec are free.
        const originalFee = applyDecemberFeeProrate(
          grossMonthlyFee,
          input.billingMonth,
        );
        const { discountAmount, waiverAmount, netPrincipal } =
          calculateNetMonthlyFee({
            originalFee,
            discountType: student.discountType,
            discountValue: student.discountValue,
            waiverAmount: student.waiverAmount,
          });

        db.idCounters.obligation += 1;
        const obligationId = `OBL-${String(db.idCounters.obligation).padStart(3, "0")}`;
        const nowIso = new Date().toISOString();

        const schedule = resolveBillingSchedule(
          input.billingYear,
          input.billingMonth,
          {
            transitionYear:
              db.systemSettings.prepaidTransitionYear ??
              PREPAID_TRANSITION_YEAR,
          },
        );

        const obl: FeeObligation = {
          obligationId,
          studentId: student.studentId,
          batchId: primaryBatch?.batchId,
          billingMonth: input.billingMonth,
          billingYear: input.billingYear,
          principalAmount: originalFee,
          discountAmount,
          waiverAmount,
          netPrincipal,
          paidPrincipal: 0,
          paidFine: 0,
          outstandingPrincipal: netPrincipal,
          paymentWindowStart: schedule.paymentWindowStart,
          dueDate: schedule.dueDate,
          chargeableLateDays: 0,
          originalFine: 0,
          approvedExemption: 0,
          finalFine: 0,
          fineProvisional: false,
          totalOutstanding: netPrincipal,
          paymentStatus: netPrincipal === 0 ? "Waived" : "Unpaid",
          applicationSubmitted: false,
          applicationStatus: "Not Submitted",
          fineExemptionStatus: "Not Applicable",
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        recalcObligationInPlace(
          obl,
          todayDhaka,
          db.systemSettings.dailyLateFineBdt,
          db.systemSettings.prepaidTransitionYear ?? PREPAID_TRANSITION_YEAR,
        );
        db.feeObligations.unshift(obl);

        db.financialLedger.unshift({
          ledgerId: `LDG-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
          studentId: student.studentId,
          obligationId,
          entryType: "MONTHLY_FEE",
          debit: netPrincipal,
          credit: 0,
          openingBalance: 0,
          closingBalance: netPrincipal,
          description: `Monthly fee generated for ${input.billingYear}-${String(input.billingMonth).padStart(2, "0")}`,
          referenceId: obligationId,
          actorId: actor.fullName,
          createdAt: nowIso,
        });

        created.push(obl);
      }

      addAudit(
        db,
        actor,
        "MONTHLY_OBLIGATIONS_GENERATED",
        "FeeObligation",
        `${input.billingYear}-${input.billingMonth}`,
        requestId,
        undefined,
        {
          createdCount: created.length,
          refreshedCount,
          skippedCount: skipped,
        },
      );

      return {
        createdCount: created.length,
        refreshedCount,
        skippedCount: skipped,
        created,
      };
    });
  },

  /**
   * Authoritative Payment Collection Workflow (Tech Arch §10.4 + SRS §8 & §9.10).
   */
  async recordPayment(
    actor: PublicUser,
    input: {
      obligationId: string;
      principalPaid: number;
      finePaid: number;
      paymentDate: string;
      paymentMethod: PaymentMethod;
      referenceNo?: string;
      remarks?: string;
      idempotencyKey?: string;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      if (
        input.idempotencyKey &&
        db.payments.some((p) => p.idempotencyKey === input.idempotencyKey)
      ) {
        throw appError(
          "Duplicate payment request detected and prevented.",
          "DUPLICATE_RECORD",
          409,
        );
      }
      const obl = db.feeObligations.find(
        (o) => o.obligationId === input.obligationId,
      );
      if (!obl)
        throw appError("Fee obligation not found.", "RECORD_NOT_FOUND", 404);

      const principalPaid = Math.max(0, Math.round(input.principalPaid));
      const finePaid = Math.max(0, Math.round(input.finePaid));
      const totalAmount = principalPaid + finePaid;
      if (totalAmount <= 0) {
        throw appError(
          "Payment amount must be greater than zero.",
          "VALIDATION_ERROR",
          400,
        );
      }
      if (principalPaid > obl.outstandingPrincipal) {
        throw appError(
          `Principal payment (৳${principalPaid}) exceeds outstanding principal (৳${obl.outstandingPrincipal}).`,
          "VALIDATION_ERROR",
          400,
        );
      }
      const remainingFine = Math.max(0, obl.finalFine - obl.paidFine);
      if (finePaid > remainingFine) {
        throw appError(
          `Fine payment (৳${finePaid}) exceeds remaining payable fine (৳${remainingFine}).`,
          "VALIDATION_ERROR",
          400,
        );
      }

      db.idCounters.payment += 1;
      const paymentId = `PAY-${String(db.idCounters.payment).padStart(3, "0")}`;
      const nowIso = new Date().toISOString();

      const payment: Payment = {
        paymentId,
        receiptNumber: `RCP-${paymentId}`,
        idempotencyKey: input.idempotencyKey,
        obligationId: obl.obligationId,
        studentId: obl.studentId,
        batchId: obl.batchId,
        billingMonth: obl.billingMonth,
        billingYear: obl.billingYear,
        principalPaid,
        finePaid,
        totalAmount,
        paymentDate: input.paymentDate || getDhakaDateString(),
        paymentMethod: input.paymentMethod,
        referenceNo: input.referenceNo,
        receivedBy: actor.fullName,
        remarks: input.remarks,
        status: "Completed",
        createdAt: nowIso,
      };
      db.payments.unshift(payment);

      const prevBalance = obl.totalOutstanding;
      obl.paidPrincipal += principalPaid;
      obl.paidFine += finePaid;
      if (
        obl.paidPrincipal >= obl.netPrincipal &&
        !obl.principalCompletedDate
      ) {
        obl.principalCompletedDate = payment.paymentDate;
      }

      recalcObligationInPlace(
        obl,
        getDhakaDateString(),
        db.systemSettings.dailyLateFineBdt,
      );

      // Immutable financial ledger record
      db.financialLedger.unshift({
        ledgerId: `LDG-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
        studentId: obl.studentId,
        obligationId: obl.obligationId,
        paymentId,
        entryType: "PAYMENT",
        debit: 0,
        credit: totalAmount,
        openingBalance: prevBalance,
        closingBalance: obl.totalOutstanding,
        description: `Payment ${paymentId} via ${payment.paymentMethod} (Principal ৳${principalPaid}, Fine ৳${finePaid})`,
        referenceId: paymentId,
        actorId: actor.fullName,
        createdAt: nowIso,
      });

      // Eligible Revenue Allocation (66% Teacher / 33% Mentorium / 1% Charity) ONLY on eligible collected principal,
      // split proportionally across the student's taken subjects (so batch discounts cut proportionally across all subjects).
      const allocations: RevenueAllocation[] = [];
      const student = db.students.find((s) => s.studentId === obl.studentId);
      const resolvedBatchId = obl.batchId || student?.batchIds?.[0];
      const batch = resolvedBatchId
        ? db.batches.find((b) => b.batchId === resolvedBatchId)
        : undefined;

      if (principalPaid > 0 && batch) {
        const slices = allocatePaymentAcrossSubjects({
          principalPaid,
          studentSubjectIds: student?.subjectIds || [],
          enrollmentMode: student?.enrollmentMode,
          batch,
          subjects: db.subjects,
          teachers: db.teachers,
          teacherAssignments: db.teacherAssignments,
          defaultPercents: {
            teacherPct: db.systemSettings.revenueShareTeacherPct,
            mentoriumPct: db.systemSettings.revenueShareMentoriumPct,
            charityPct: db.systemSettings.revenueShareCharityPct,
          },
        });

        const period = `${obl.billingYear}-${String(obl.billingMonth).padStart(2, "0")}`;
        const subjectMap = new Map(
          db.subjects.map((sub) => [sub.subjectId, sub.name]),
        );

        for (const slice of slices) {
          const allocation: RevenueAllocation = {
            allocationId: `REV-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
            paymentId,
            studentId: obl.studentId,
            batchId: batch.batchId,
            subjectId: slice.subjectId,
            teacherId: slice.teacherId,
            allocationPeriod: period,
            eligibleRevenue: slice.eligibleRevenue,
            teacherPercent: slice.teacherPercent,
            mentoriumPercent: slice.mentoriumPercent,
            charityPercent: slice.charityPercent,
            teacherShare: slice.teacherShare,
            mentoriumShare: slice.mentoriumShare,
            charityShare: slice.charityShare,
            isReversal: false,
            createdAt: nowIso,
          };
          db.revenueAllocations.unshift(allocation);
          allocations.push(allocation);

          const subjectLabel = slice.subjectId
            ? ` · ${subjectMap.get(slice.subjectId) || slice.subjectId}`
            : "";

          // Separate Charity Ledger credit (respects batch custom charity % or default 1%)
          if (slice.charityShare > 0) {
            const currentCharityBal = db.charityLedger.reduce(
              (s, c) => s + c.amount,
              0,
            );
            const newCharityBal =
              Math.round((currentCharityBal + slice.charityShare) * 100) / 100;
            db.charityLedger.unshift({
              charityId: `CHR-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
              entryType: "ALLOCATION",
              sourcePaymentId: paymentId,
              sourceAllocationId: allocation.allocationId,
              amount: slice.charityShare,
              balanceAfter: newCharityBal,
              purpose: `${slice.charityPercent}% charity share from ${paymentId} (${obl.studentId}${subjectLabel})`,
              date: payment.paymentDate,
              recordedBy: actor.fullName,
              createdAt: nowIso,
            });
          }

          // Update or create Teacher Settlement for this teacher & period
          const existingSet = db.teacherSettlements.find(
            (st) => st.teacherId === slice.teacherId && st.period === period,
          );
          if (existingSet) {
            if (!existingSet.batchIds.includes(batch.batchId)) {
              existingSet.batchIds.push(batch.batchId);
            }
            existingSet.eligibleCollectedRevenue =
              Math.round(
                (existingSet.eligibleCollectedRevenue + slice.eligibleRevenue) *
                  100,
              ) / 100;
            existingSet.teacherShare =
              Math.round(
                (existingSet.teacherShare + slice.teacherShare) * 100,
              ) / 100;
            existingSet.currentPayable = Math.max(
              0,
              Math.round(
                (existingSet.teacherShare +
                  existingSet.previousOutstanding -
                  existingSet.paidAmount) *
                  100,
              ) / 100,
            );
            existingSet.status =
              existingSet.currentPayable === 0
                ? "Settled"
                : existingSet.paidAmount > 0
                  ? "Partially Settled"
                  : "Pending";
            existingSet.updatedAt = nowIso;
          } else {
            db.teacherSettlements.unshift({
              settlementId: `SET-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
              teacherId: slice.teacherId,
              period,
              batchIds: [batch.batchId],
              eligibleCollectedRevenue: slice.eligibleRevenue,
              teacherShare: slice.teacherShare,
              previousOutstanding: 0,
              paidAmount: 0,
              currentPayable: slice.teacherShare,
              status: "Pending",
              processedBy: actor.fullName,
              createdAt: nowIso,
              updatedAt: nowIso,
            });
          }
        }
      }

      addAudit(
        db,
        actor,
        "PAYMENT_RECORDED",
        "Payment",
        paymentId,
        requestId,
        undefined,
        {
          obligationId: obl.obligationId,
          studentId: obl.studentId,
          principalPaid,
          finePaid,
          allocationCount: allocations.length,
        },
      );

      return {
        payment,
        obligation: obl,
        allocation: allocations[0] ?? null,
        allocations,
      };
    });
  },

  /**
   * Auditable Payment Reversal (SRS §8.8 & §9.10): NEVER deletes original payment or ledger records.
   */
  async reversePayment(
    actor: PublicUser,
    paymentId: string,
    reason: string,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const payment = db.payments.find((p) => p.paymentId === paymentId);
      if (!payment)
        throw appError("Payment record not found.", "RECORD_NOT_FOUND", 404);
      if (payment.status === "Reversed") {
        throw appError(
          "This payment has already been reversed.",
          "CONFLICT_ERROR",
          409,
        );
      }
      const obl = db.feeObligations.find(
        (o) => o.obligationId === payment.obligationId,
      );
      if (!obl)
        throw appError(
          "Linked fee obligation not found.",
          "RECORD_NOT_FOUND",
          404,
        );

      const nowIso = new Date().toISOString();
      payment.status = "Reversed";
      payment.reversalReason = reason;

      const prevBalance = obl.totalOutstanding;
      obl.paidPrincipal = Math.max(
        0,
        obl.paidPrincipal - payment.principalPaid,
      );
      obl.paidFine = Math.max(0, obl.paidFine - payment.finePaid);
      if (obl.paidPrincipal < obl.netPrincipal) {
        obl.principalCompletedDate = undefined;
      }
      recalcObligationInPlace(
        obl,
        getDhakaDateString(),
        db.systemSettings.dailyLateFineBdt,
      );

      db.financialLedger.unshift({
        ledgerId: `LDG-REV-${Date.now()}`,
        studentId: obl.studentId,
        obligationId: obl.obligationId,
        paymentId: payment.paymentId,
        entryType: "REVERSAL",
        debit: payment.totalAmount,
        credit: 0,
        openingBalance: prevBalance,
        closingBalance: obl.totalOutstanding,
        description: `Reversal of ${payment.paymentId}: ${reason}`,
        referenceId: payment.paymentId,
        actorId: actor.fullName,
        createdAt: nowIso,
      });

      // Reverse ALL associated per-subject revenue allocations, charity credits, and teacher settlements
      const origAllocs = db.revenueAllocations.filter(
        (a) => a.paymentId === payment.paymentId && !a.isReversal,
      );
      for (const origAlloc of origAllocs) {
        const revAlloc: RevenueAllocation = {
          ...origAlloc,
          allocationId: `REV-R-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
          eligibleRevenue: -origAlloc.eligibleRevenue,
          teacherShare: -origAlloc.teacherShare,
          mentoriumShare: -origAlloc.mentoriumShare,
          charityShare: -origAlloc.charityShare,
          isReversal: true,
          reversesAllocationId: origAlloc.allocationId,
          createdAt: nowIso,
        };
        db.revenueAllocations.unshift(revAlloc);

        const curBal = db.charityLedger.reduce((s, c) => s + c.amount, 0);
        const nextBal =
          Math.round((curBal - origAlloc.charityShare) * 100) / 100;
        db.charityLedger.unshift({
          charityId: `CHR-R-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
          entryType: "REVERSAL",
          sourcePaymentId: payment.paymentId,
          sourceAllocationId: revAlloc.allocationId,
          amount: -origAlloc.charityShare,
          balanceAfter: nextBal,
          purpose: `Charity reversal for reversed payment ${payment.paymentId}: ${reason}`,
          date: getDhakaDateString(),
          recordedBy: actor.fullName,
          createdAt: nowIso,
        });

        const settlement = db.teacherSettlements.find(
          (st) =>
            st.teacherId === origAlloc.teacherId &&
            st.period === origAlloc.allocationPeriod,
        );
        if (settlement) {
          settlement.eligibleCollectedRevenue = Math.max(
            0,
            Math.round(
              (settlement.eligibleCollectedRevenue -
                origAlloc.eligibleRevenue) *
                100,
            ) / 100,
          );
          settlement.teacherShare = Math.max(
            0,
            Math.round(
              (settlement.teacherShare - origAlloc.teacherShare) * 100,
            ) / 100,
          );
          settlement.currentPayable = Math.max(
            0,
            Math.round(
              (settlement.teacherShare +
                settlement.previousOutstanding -
                settlement.paidAmount) *
                100,
            ) / 100,
          );
          settlement.status =
            settlement.currentPayable === 0
              ? "Settled"
              : settlement.paidAmount > 0
                ? "Partially Settled"
                : "Pending";
          settlement.updatedAt = nowIso;
        }
      }

      addAudit(
        db,
        actor,
        "PAYMENT_REVERSED",
        "Payment",
        paymentId,
        requestId,
        { status: "Completed" },
        { status: "Reversed", reason },
      );
      return { payment, obligation: obl };
    });
  },

  /**
   * Idempotent Daily Late Fine Recalculation (SRS §10.4 & §10.16 #13).
   */
  async recalculateDailyFines(
    actor: PublicUser,
    evaluationDateDhaka: string | undefined,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const targetDate = evaluationDateDhaka || getDhakaDateString();
      let updatedCount = 0;
      let newFineEntries = 0;
      let duplicatesPrevented = 0;

      for (const obl of db.feeObligations) {
        recalcObligationInPlace(
          obl,
          targetDate,
          db.systemSettings.dailyLateFineBdt,
          db.systemSettings.prepaidTransitionYear ?? PREPAID_TRANSITION_YEAR,
        );
        updatedCount += 1;

        if (obl.originalFine > 0) {
          if (
            hasFineRecordForDate(db.lateFines, obl.obligationId, targetDate)
          ) {
            duplicatesPrevented += 1;
          } else {
            db.lateFines.unshift({
              fineId: `FIN-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
              studentId: obl.studentId,
              obligationId: obl.obligationId,
              billingPeriod: `${obl.billingYear}-${String(obl.billingMonth).padStart(2, "0")}`,
              fineDate: targetDate,
              dailyRate: db.systemSettings.dailyLateFineBdt,
              chargeableDayCount: obl.chargeableLateDays,
              calculatedAmount: obl.originalFine,
              exemptedAmount: obl.approvedExemption,
              finalAmount: obl.finalFine,
              fineStatus: obl.fineProvisional
                ? "Provisional"
                : obl.approvedExemption > 0 && obl.finalFine === 0
                  ? "Exempted"
                  : obl.approvedExemption > 0
                    ? "Partially Exempted"
                    : "Applicable",
              calculationTimestamp: new Date().toISOString(),
            });
            newFineEntries += 1;
          }
        }
      }

      addAudit(
        db,
        actor,
        "DAILY_FINES_RECALCULATED",
        "LateFine",
        targetDate,
        requestId,
        undefined,
        {
          updatedCount,
          newFineEntries,
          duplicatesPrevented,
        },
      );

      return {
        evaluationDate: targetDate,
        updatedCount,
        newFineEntries,
        duplicatesPrevented,
      };
    });
  },

  // ======================= PAYMENT APPLICATIONS & FINE EXEMPTIONS =======================
  async submitPaymentApplication(
    actor: PublicUser,
    input: {
      obligationId: string;
      referenceNumber?: string;
      reason: string;
      submissionDate?: string;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const obl = db.feeObligations.find(
        (o) => o.obligationId === input.obligationId,
      );
      if (!obl)
        throw appError("Fee obligation not found.", "RECORD_NOT_FOUND", 404);

      const nowIso = new Date().toISOString();
      const app: PaymentApplication = {
        applicationId: `APP-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
        studentId: obl.studentId,
        obligationId: obl.obligationId,
        billingMonth: obl.billingMonth,
        billingYear: obl.billingYear,
        submitted: true,
        submissionDate: input.submissionDate || getDhakaDateString(),
        referenceNumber: input.referenceNumber,
        reason: input.reason,
        reviewStatus: "Submitted",
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.paymentApplications.unshift(app);

      // Submitting an application NEVER automatically removes a fine; sets provisional pending state
      obl.applicationSubmitted = true;
      obl.applicationStatus = "Submitted";
      if (obl.fineExemptionStatus === "Not Applicable") {
        obl.fineExemptionStatus = "Pending";
      }
      recalcObligationInPlace(
        obl,
        getDhakaDateString(),
        db.systemSettings.dailyLateFineBdt,
      );

      addAudit(
        db,
        actor,
        "APPLICATION_SUBMITTED",
        "PaymentApplication",
        app.applicationId,
        requestId,
        undefined,
        app,
      );
      return { application: app, obligation: obl };
    });
  },

  async reviewPaymentApplication(
    actor: PublicUser,
    applicationId: string,
    input: { reviewStatus: ApplicationStatus; adminComments?: string },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const app = db.paymentApplications.find(
        (a) => a.applicationId === applicationId,
      );
      if (!app)
        throw appError("Application not found.", "RECORD_NOT_FOUND", 404);
      const obl = db.feeObligations.find(
        (o) => o.obligationId === app.obligationId,
      );
      if (!obl)
        throw appError("Obligation not found.", "RECORD_NOT_FOUND", 404);

      const prevStatus = app.reviewStatus;
      app.reviewStatus = input.reviewStatus;
      app.reviewedBy = actor.fullName;
      app.reviewDate = getDhakaDateString();
      app.adminComments = input.adminComments;
      app.updatedAt = new Date().toISOString();

      obl.applicationStatus = input.reviewStatus;
      if (input.reviewStatus === "Rejected") {
        obl.fineExemptionStatus = "Rejected";
        obl.approvedExemption = 0;
      } else if (input.reviewStatus === "Not Submitted") {
        obl.applicationSubmitted = false;
        obl.fineExemptionStatus = "Not Applicable";
      }
      recalcObligationInPlace(
        obl,
        getDhakaDateString(),
        db.systemSettings.dailyLateFineBdt,
      );

      addAudit(
        db,
        actor,
        "APPLICATION_REVIEWED",
        "PaymentApplication",
        applicationId,
        requestId,
        { reviewStatus: prevStatus },
        {
          reviewStatus: input.reviewStatus,
          adminComments: input.adminComments,
        },
      );
      return { application: app, obligation: obl };
    });
  },

  async decideFineExemption(
    actor: PublicUser,
    input: {
      obligationId: string;
      applicationId?: string;
      decision: "APPROVE_FULL" | "APPROVE_PARTIAL" | "REJECT";
      exemptionAmount?: number;
      approvedPeriod?: string;
      reason: string;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const obl = db.feeObligations.find(
        (o) => o.obligationId === input.obligationId,
      );
      if (!obl)
        throw appError("Fee obligation not found.", "RECORD_NOT_FOUND", 404);

      recalcObligationInPlace(
        obl,
        getDhakaDateString(),
        db.systemSettings.dailyLateFineBdt,
      );
      const nowIso = new Date().toISOString();

      let exemptionAmount = 0;
      let exemptionType: "FULL" | "PARTIAL" = "FULL";
      if (input.decision === "APPROVE_FULL") {
        exemptionAmount = obl.originalFine;
        exemptionType = "FULL";
        obl.fineExemptionStatus = "Approved";
        obl.applicationStatus = obl.applicationSubmitted
          ? "Approved"
          : obl.applicationStatus;
      } else if (input.decision === "APPROVE_PARTIAL") {
        const requested = Math.round(input.exemptionAmount ?? 0);
        if (requested <= 0 || requested > obl.originalFine) {
          throw appError(
            `Partial exemption must be between ৳1 and the original fine (৳${obl.originalFine}).`,
            "VALIDATION_ERROR",
            400,
          );
        }
        exemptionAmount = requested;
        exemptionType = "PARTIAL";
        obl.fineExemptionStatus = "Approved";
        obl.applicationStatus = obl.applicationSubmitted
          ? "Approved"
          : obl.applicationStatus;
      } else {
        exemptionAmount = 0;
        obl.fineExemptionStatus = "Rejected";
        if (obl.applicationSubmitted) obl.applicationStatus = "Rejected";
      }

      const prevFine = obl.finalFine;
      obl.approvedExemption = exemptionAmount;
      recalcObligationInPlace(
        obl,
        getDhakaDateString(),
        db.systemSettings.dailyLateFineBdt,
      );

      const exemption: FineExemption = {
        exemptionId: `EXM-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
        studentId: obl.studentId,
        obligationId: obl.obligationId,
        applicationId: input.applicationId,
        exemptionType,
        originalFineSnapshot: obl.originalFine,
        exemptionAmount,
        finalFineAfterExemption: obl.finalFine,
        approvedPeriod: input.approvedPeriod,
        reason: input.reason,
        approvedBy: actor.fullName,
        approvedDate: getDhakaDateString(),
        status: input.decision === "REJECT" ? "Rejected" : "Approved",
        createdAt: nowIso,
      };
      db.fineExemptions.unshift(exemption);

      if (input.applicationId) {
        const app = db.paymentApplications.find(
          (a) => a.applicationId === input.applicationId,
        );
        if (app) {
          app.reviewStatus =
            input.decision === "REJECT" ? "Rejected" : "Approved";
          app.reviewedBy = actor.fullName;
          app.reviewDate = getDhakaDateString();
          app.adminComments = input.reason;
          app.updatedAt = nowIso;
        }
      }

      if (exemptionAmount > 0) {
        db.financialLedger.unshift({
          ledgerId: `LDG-EXM-${Date.now()}`,
          studentId: obl.studentId,
          obligationId: obl.obligationId,
          entryType: "FINE_EXEMPTION",
          debit: 0,
          credit: exemptionAmount,
          openingBalance: obl.outstandingPrincipal + prevFine,
          closingBalance: obl.totalOutstanding,
          description: `${exemptionType} fine exemption approved (${exemption.exemptionId}): ${input.reason}`,
          referenceId: exemption.exemptionId,
          actorId: actor.fullName,
          createdAt: nowIso,
        });
      }

      addAudit(
        db,
        actor,
        input.decision === "REJECT"
          ? "FINE_EXEMPTION_REJECTED"
          : "FINE_EXEMPTION_APPROVED",
        "FineExemption",
        exemption.exemptionId,
        requestId,
        { finalFine: prevFine },
        {
          originalFine: obl.originalFine,
          approvedExemption: exemptionAmount,
          finalFine: obl.finalFine,
        },
      );

      return { exemption, obligation: obl };
    });
  },

  // ======================= SETTLEMENTS & CHARITY =======================
  async payTeacherSettlement(
    actor: PublicUser,
    settlementId: string,
    input: {
      amount: number;
      paymentMethod: PaymentMethod;
      referenceNo?: string;
      remarks?: string;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const settlement = db.teacherSettlements.find(
        (s) => s.settlementId === settlementId,
      );
      if (!settlement)
        throw appError(
          "Teacher settlement record not found.",
          "RECORD_NOT_FOUND",
          404,
        );
      if (
        !Number.isFinite(input.amount) ||
        input.amount <= 0 ||
        input.amount > settlement.currentPayable
      ) {
        throw appError(
          `Settlement payment must be between ৳1 and current payable (৳${settlement.currentPayable}).`,
          "VALIDATION_ERROR",
          400,
        );
      }
      const prevPaid = settlement.paidAmount;
      settlement.paidAmount =
        Math.round((settlement.paidAmount + input.amount) * 100) / 100;
      settlement.lastPaymentAmount = input.amount;
      settlement.receiptNumber =
        settlement.receiptNumber || `RCP-${settlement.settlementId}`;
      settlement.currentPayable = Math.max(
        0,
        Math.round(
          (settlement.teacherShare +
            settlement.previousOutstanding -
            settlement.paidAmount) *
            100,
        ) / 100,
      );
      settlement.settlementDate = getDhakaDateString();
      settlement.paymentMethod = input.paymentMethod;
      settlement.referenceNo = input.referenceNo;
      settlement.remarks = input.remarks;
      settlement.status =
        settlement.currentPayable === 0 ? "Settled" : "Partially Settled";
      settlement.updatedAt = new Date().toISOString();
      // Keep every partial/full withdrawal as its own history entry, so
      // installment payments (e.g. ৳200/400/500 at a time) stay traceable
      // instead of only the last payment surviving.
      settlement.payments = [
        ...(settlement.payments || []),
        {
          paymentId: `PAY-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
          date: settlement.settlementDate || getDhakaDateString(),
          amount: Math.round(input.amount * 100) / 100,
          paymentMethod: input.paymentMethod,
          referenceNo: input.referenceNo,
          note: input.remarks,
          balanceAfter: settlement.currentPayable,
          processedBy: actor.fullName,
          recordedAt: settlement.updatedAt,
        },
      ];

      addAudit(
        db,
        actor,
        "TEACHER_SETTLEMENT_PAID",
        "TeacherSettlement",
        settlementId,
        requestId,
        { paidAmount: prevPaid },
        { paidAmount: settlement.paidAmount, status: settlement.status },
      );
      return settlement;
    });
  },

  async generateMonthlyTeacherPayroll(
    actor: PublicUser,
    input: { billingMonth: number; billingYear: number },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const result = generateMonthlyTeacherPayrollInPlace(db, {
        billingMonth: input.billingMonth,
        billingYear: input.billingYear,
        actorName: actor.fullName,
      });
      addAudit(
        db,
        actor,
        "TEACHER_PAYROLL_GENERATED",
        "TeacherPayroll",
        result.period,
        requestId,
        undefined,
        result,
      );
      return result;
    });
  },

  async payTeacherSalaryById(
    actor: PublicUser,
    salaryId: string,
    input: {
      amount: number;
      paymentMethod: PaymentMethod;
      referenceNo?: string;
      remarks?: string;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const salary = db.teacherSalaries.find((s) => s.salaryId === salaryId);
      if (!salary)
        throw appError(
          "Teacher salary record not found.",
          "RECORD_NOT_FOUND",
          404,
        );
      if (
        !Number.isFinite(input.amount) ||
        input.amount <= 0 ||
        input.amount > salary.outstandingAmount
      ) {
        throw appError(
          `Salary payment must be between ৳1 and remaining payable (৳${salary.outstandingAmount}).`,
          "VALIDATION_ERROR",
          400,
        );
      }
      const prevPaid = salary.paidAmount;
      salary.paidAmount =
        Math.round((salary.paidAmount + input.amount) * 100) / 100;
      salary.lastPaymentAmount = Math.round(input.amount * 100) / 100;
      salary.receiptNumber = salary.receiptNumber || `RCP-${salary.salaryId}`;
      salary.outstandingAmount = Math.max(
        0,
        Math.round((salary.baseSalary - salary.paidAmount) * 100) / 100,
      );
      salary.paymentDate = getDhakaDateString();
      salary.paymentMethod = input.paymentMethod;
      salary.referenceNo = input.referenceNo;
      salary.processedBy = actor.fullName;
      salary.status = salary.outstandingAmount === 0 ? "Paid" : "Partial";
      // Keep every partial/full withdrawal as its own history entry (see
      // payTeacherSettlement) so installment salary payments stay traceable.
      salary.payments = [
        ...(salary.payments || []),
        {
          paymentId: `PAY-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
          date: salary.paymentDate || getDhakaDateString(),
          amount: Math.round(input.amount * 100) / 100,
          paymentMethod: input.paymentMethod,
          referenceNo: input.referenceNo,
          note: input.remarks,
          balanceAfter: salary.outstandingAmount,
          processedBy: actor.fullName,
          recordedAt: new Date().toISOString(),
        },
      ];

      addAudit(
        db,
        actor,
        "TEACHER_SALARY_PAID",
        "TeacherSalaryRecord",
        salaryId,
        requestId,
        { paidAmount: prevPaid },
        {
          paidAmount: salary.paidAmount,
          outstandingAmount: salary.outstandingAmount,
          status: salary.status,
          remarks: input.remarks,
        },
      );
      return salary;
    });
  },

  async deleteTeacherSalary(
    actor: PublicUser,
    salaryId: string,
    requestId: string,
  ) {
    if (actor.role !== "SUPER_ADMIN") {
      throw appError(
        "Only Super Admin can delete teacher salary records.",
        "FORBIDDEN",
        403,
      );
    }
    return mmsRepository.withWriteLock((db) => {
      const result = deleteTeacherSalaryInPlace(db, salaryId);
      if (!result)
        throw appError(
          "Teacher salary record not found.",
          "RECORD_NOT_FOUND",
          404,
        );
      addAudit(
        db,
        actor,
        "TEACHER_SALARY_DELETED",
        "TeacherSalaryRecord",
        salaryId,
        requestId,
        result,
        undefined,
      );
      return result;
    });
  },

  async deleteTeacherSettlement(
    actor: PublicUser,
    settlementId: string,
    requestId: string,
  ) {
    if (actor.role !== "SUPER_ADMIN") {
      throw appError(
        "Only Super Admin can delete teacher settlement records.",
        "FORBIDDEN",
        403,
      );
    }
    return mmsRepository.withWriteLock((db) => {
      const result = deleteTeacherSettlementInPlace(db, settlementId);
      if (!result)
        throw appError(
          "Teacher settlement record not found.",
          "RECORD_NOT_FOUND",
          404,
        );
      addAudit(
        db,
        actor,
        "TEACHER_SETTLEMENT_DELETED",
        "TeacherSettlement",
        settlementId,
        requestId,
        result,
        undefined,
      );
      return result;
    });
  },

  async deleteTeacherPayrollByPeriod(
    actor: PublicUser,
    input: { billingMonth: number; billingYear: number; includePaid?: boolean },
    requestId: string,
  ) {
    if (actor.role !== "SUPER_ADMIN") {
      throw appError(
        "Only Super Admin can bulk delete monthly teacher payroll records.",
        "FORBIDDEN",
        403,
      );
    }
    return mmsRepository.withWriteLock((db) => {
      const result = deleteTeacherPayrollByPeriodInPlace(db, input);
      addAudit(
        db,
        actor,
        "TEACHER_PAYROLL_PERIOD_DELETED",
        "TeacherPayroll",
        result.period,
        requestId,
        input,
        result,
      );
      return result;
    });
  },

  listExpenses(filters?: {
    billingMonth?: number;
    billingYear?: number;
    category?: string;
  }): ExpenseRecord[] {
    const db = mmsRepository.load();
    return (db.expenses || [])
      .filter((e) => {
        if (filters?.billingMonth && e.billingMonth !== filters.billingMonth)
          return false;
        if (filters?.billingYear && e.billingYear !== filters.billingYear)
          return false;
        if (
          filters?.category &&
          filters.category !== "ALL" &&
          e.category !== filters.category
        )
          return false;
        return true;
      })
      .map(normalizeExpenseRecord)
      .sort(
        (a, b) =>
          b.expenseDate.localeCompare(a.expenseDate) ||
          b.createdAt.localeCompare(a.createdAt),
      );
  },

  async createExpense(
    actor: PublicUser,
    input: {
      title: string;
      category: ExpenseCategory;
      amount: number;
      paidAmount?: number;
      expenseDate: string;
      billingMonth: number;
      billingYear: number;
      paymentMethod: PaymentMethod;
      paidTo?: string;
      referenceNo?: string;
      notes?: string;
    },
    requestId: string,
  ): Promise<ExpenseRecord> {
    return mmsRepository.withWriteLock((db) => {
      if (!Array.isArray(db.expenses)) db.expenses = [];
      const amount = roundExpense2(input.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw appError(
          "Expense total amount must be greater than zero.",
          "VALIDATION_ERROR",
          400,
        );
      }

      const rawPaid =
        input.paidAmount === undefined
          ? amount
          : roundExpense2(input.paidAmount);
      if (
        !Number.isFinite(rawPaid) ||
        rawPaid < 0 ||
        rawPaid > amount + 0.005
      ) {
        throw appError(
          `Paid amount must be between ৳0 and total expense amount (৳${amount}).`,
          "VALIDATION_ERROR",
          400,
        );
      }
      const paidAmount = roundExpense2(Math.min(rawPaid, amount));
      const dueAmount = roundExpense2(Math.max(0, amount - paidAmount));
      const paymentStatus = deriveExpensePaymentStatus(amount, paidAmount);

      const seq =
        db.expenses.reduce((max, e) => {
          const m = /^EXP-(\d+)$/.exec(e.expenseId);
          return m ? Math.max(max, Number(m[1])) : max;
        }, 0) + 1;
      const nowIso = new Date().toISOString();
      const expenseId = `EXP-${String(seq).padStart(4, "0")}`;
      const paymentHistory =
        paidAmount > 0
          ? [
              {
                paymentId: `EXPPAY-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
                amount: paidAmount,
                paymentDate: input.expenseDate,
                paymentMethod: input.paymentMethod,
                referenceNo: input.referenceNo?.trim() || undefined,
                notes:
                  dueAmount > 0
                    ? "Initial partial payment at purchase"
                    : "Full payment at purchase",
                recordedBy: actor.fullName,
                recordedAt: nowIso,
              },
            ]
          : [];

      const expense: ExpenseRecord = {
        expenseId,
        title: input.title.trim(),
        category: input.category,
        amount,
        paidAmount,
        dueAmount,
        paymentStatus,
        lastPaymentDate: paidAmount > 0 ? input.expenseDate : undefined,
        paymentHistory,
        expenseDate: input.expenseDate,
        billingMonth: input.billingMonth,
        billingYear: input.billingYear,
        paymentMethod: input.paymentMethod,
        paidTo: input.paidTo?.trim() || undefined,
        referenceNo: input.referenceNo?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
        recordedBy: actor.fullName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.expenses.unshift(expense);
      addAudit(
        db,
        actor,
        "EXPENSE_CREATED",
        "ExpenseRecord",
        expense.expenseId,
        requestId,
        undefined,
        expense,
      );
      return expense;
    });
  },

  async updateExpense(
    actor: PublicUser,
    expenseId: string,
    input: Partial<{
      title: string;
      category: ExpenseCategory;
      amount: number;
      paidAmount: number;
      expenseDate: string;
      billingMonth: number;
      billingYear: number;
      paymentMethod: PaymentMethod;
      paidTo?: string;
      referenceNo?: string;
      notes?: string;
    }>,
    requestId: string,
  ): Promise<ExpenseRecord> {
    return mmsRepository.withWriteLock((db) => {
      if (!Array.isArray(db.expenses)) db.expenses = [];
      const idx = db.expenses.findIndex((e) => e.expenseId === expenseId);
      if (idx === -1)
        throw appError("Expense record not found.", "RECORD_NOT_FOUND", 404);
      const prev = normalizeExpenseRecord(db.expenses[idx]);

      const nextAmount =
        input.amount !== undefined ? roundExpense2(input.amount) : prev.amount;
      if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
        throw appError(
          "Expense total amount must be greater than zero.",
          "VALIDATION_ERROR",
          400,
        );
      }

      const nextPaidRaw =
        input.paidAmount !== undefined
          ? roundExpense2(input.paidAmount)
          : prev.paidAmount;
      if (
        !Number.isFinite(nextPaidRaw) ||
        nextPaidRaw < 0 ||
        nextPaidRaw > nextAmount + 0.005
      ) {
        throw appError(
          `Paid amount (৳${nextPaidRaw}) must be between ৳0 and total expense amount (৳${nextAmount}).`,
          "VALIDATION_ERROR",
          400,
        );
      }
      const nextPaid = roundExpense2(Math.min(nextPaidRaw, nextAmount));
      const nextDue = roundExpense2(Math.max(0, nextAmount - nextPaid));
      const nextStatus = deriveExpensePaymentStatus(nextAmount, nextPaid);
      const nowIso = new Date().toISOString();

      const updated: ExpenseRecord = {
        ...prev,
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        amount: nextAmount,
        paidAmount: nextPaid,
        dueAmount: nextDue,
        paymentStatus: nextStatus,
        lastPaymentDate:
          nextPaid > 0
            ? prev.lastPaymentDate || input.expenseDate || prev.expenseDate
            : undefined,
        ...(input.expenseDate !== undefined
          ? { expenseDate: input.expenseDate }
          : {}),
        ...(input.billingMonth !== undefined
          ? { billingMonth: input.billingMonth }
          : {}),
        ...(input.billingYear !== undefined
          ? { billingYear: input.billingYear }
          : {}),
        ...(input.paymentMethod !== undefined
          ? { paymentMethod: input.paymentMethod }
          : {}),
        ...(input.paidTo !== undefined
          ? { paidTo: input.paidTo.trim() || undefined }
          : {}),
        ...(input.referenceNo !== undefined
          ? { referenceNo: input.referenceNo.trim() || undefined }
          : {}),
        ...(input.notes !== undefined
          ? { notes: input.notes.trim() || undefined }
          : {}),
        updatedAt: nowIso,
      };
      db.expenses[idx] = updated;
      addAudit(
        db,
        actor,
        "EXPENSE_UPDATED",
        "ExpenseRecord",
        expenseId,
        requestId,
        prev,
        updated,
      );
      return updated;
    });
  },

  async recordExpenseDuePayment(
    actor: PublicUser,
    expenseId: string,
    input: {
      amount: number;
      paymentDate: string;
      paymentMethod: PaymentMethod;
      referenceNo?: string;
      notes?: string;
    },
    requestId: string,
  ): Promise<{
    expense: ExpenseRecord;
    paymentEntryId: string;
    appliedAmount: number;
  }> {
    return mmsRepository.withWriteLock((db) => {
      if (!Array.isArray(db.expenses)) db.expenses = [];
      const idx = db.expenses.findIndex((e) => e.expenseId === expenseId);
      if (idx === -1)
        throw appError("Expense record not found.", "RECORD_NOT_FOUND", 404);
      const prev = normalizeExpenseRecord(db.expenses[idx]);

      let result;
      try {
        result = applyExpenseDuePayment(prev, {
          amount: input.amount,
          paymentDate: input.paymentDate,
          paymentMethod: input.paymentMethod,
          referenceNo: input.referenceNo,
          notes: input.notes,
          recordedBy: actor.fullName,
          paymentId: `EXPPAY-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
        });
      } catch (err) {
        throw appError(
          err instanceof Error ? err.message : "Invalid expense due payment.",
          "VALIDATION_ERROR",
          400,
        );
      }

      db.expenses[idx] = result.updated;
      addAudit(
        db,
        actor,
        "EXPENSE_DUE_PAYMENT_RECORDED",
        "ExpenseRecord",
        expenseId,
        requestId,
        {
          paidAmount: prev.paidAmount,
          dueAmount: prev.dueAmount,
          paymentStatus: prev.paymentStatus,
        },
        {
          paidAmount: result.updated.paidAmount,
          dueAmount: result.updated.dueAmount,
          paymentStatus: result.updated.paymentStatus,
          paymentEntry: result.entry,
        },
      );

      return {
        expense: result.updated,
        paymentEntryId: result.entry.paymentId,
        appliedAmount: result.entry.amount,
      };
    });
  },

  async deleteExpense(
    actor: PublicUser,
    expenseId: string,
    requestId: string,
  ): Promise<{ deletedExpenseId: string; title: string; amount: number }> {
    return mmsRepository.withWriteLock((db) => {
      if (!Array.isArray(db.expenses)) db.expenses = [];
      const idx = db.expenses.findIndex((e) => e.expenseId === expenseId);
      if (idx === -1)
        throw appError("Expense record not found.", "RECORD_NOT_FOUND", 404);
      const [removed] = db.expenses.splice(idx, 1);
      addAudit(
        db,
        actor,
        "EXPENSE_DELETED",
        "ExpenseRecord",
        expenseId,
        requestId,
        removed,
        undefined,
      );
      return {
        deletedExpenseId: removed.expenseId,
        title: removed.title,
        amount: removed.amount,
      };
    });
  },

  async recordCharityDisbursement(
    actor: PublicUser,
    input: {
      amount: number;
      beneficiary: string;
      purpose: string;
      date?: string;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const currentBal =
        Math.round(db.charityLedger.reduce((s, c) => s + c.amount, 0) * 100) /
        100;
      if (input.amount <= 0 || input.amount > currentBal) {
        throw appError(
          `Disbursement must be between ৳1 and available charity balance (৳${currentBal}).`,
          "VALIDATION_ERROR",
          400,
        );
      }
      const nextBal = Math.round((currentBal - input.amount) * 100) / 100;
      const entry: CharityLedgerEntry = {
        charityId: `CHR-DIS-${Date.now()}`,
        entryType: "DISBURSEMENT",
        amount: -input.amount,
        balanceAfter: nextBal,
        beneficiary: input.beneficiary,
        purpose: input.purpose,
        date: input.date || getDhakaDateString(),
        recordedBy: actor.fullName,
        createdAt: new Date().toISOString(),
      };
      db.charityLedger.unshift(entry);
      addAudit(
        db,
        actor,
        "CHARITY_DISBURSED",
        "CharityLedger",
        entry.charityId,
        requestId,
        { balance: currentBal },
        { balance: nextBal, amount: input.amount },
      );
      return entry;
    });
  },

  // ======================= QR + NFC UNIFIED ATTENDANCE =======================
  getAttendanceData(dateFilter?: string) {
    const db = mmsRepository.load();
    const targetDate = dateFilter || getDhakaDateString();
    return {
      date: targetDate,
      dailySessions: db.attendanceSessions.filter((a) => a.date === targetDate),
      allSessions: db.attendanceSessions.slice(0, 200),
      recentEvents: db.attendanceEvents.slice(0, 50),
      qrTokens: db.qrTokens.filter((t) => t.status === "Active"),
      nfcCards: (db.nfcCards || []).filter((c) => c.status === "Active"),
      students: db.students.map((s) => ({
        studentId: s.studentId,
        fullName: s.fullName,
        batchIds: s.batchIds,
        currentClass: s.currentClass,
        status: s.status,
      })),
      teachers: db.teachers.map((t) => ({
        teacherId: t.teacherId,
        fullName: t.fullName,
        specialization: t.specialization,
        status: t.status,
      })),
      staff: db.staff.map((st) => ({
        staffId: st.staffId,
        fullName: st.fullName,
        designation: st.designation,
        attendanceEligible: st.attendanceEligible,
        status: st.status,
      })),
    };
  },

  async scanQrAttendance(
    actor: PublicUser,
    input: {
      tokenValue?: string;
      cardUid?: string;
      eventType: RequestedScanMode;
      scanMethod?: ScanMethod;
      deviceReference?: string;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock(
      (db) => {
        if (!Array.isArray(db.nfcCards)) db.nfcCards = [];

        const rawToken = (input.tokenValue || "").trim();
        const rawUid = (input.cardUid || "").trim();
        if (!rawToken && !rawUid) {
          throw appError(
            "Please provide a valid QR token or NFC card tap.",
            "VALIDATION_ERROR",
            400,
          );
        }

        let tokenRecord: QRToken | undefined;
        let matchedNfcCard: NfcCardBinding | undefined;
        let resolvedMethod: ScanMethod = input.scanMethod || "QR";

        // 1. If a hardware NFC UID was explicitly passed (e.g., Samsung S24 Web NFC serialNumber)
        if (rawUid) {
          const normalizedUid = normalizeNfcUid(rawUid);
          const activeCard = db.nfcCards.find(
            (c) => c.cardUid === normalizedUid && c.status === "Active",
          );
          if (activeCard) {
            matchedNfcCard = activeCard;
            resolvedMethod = input.scanMethod || "NFC";
            tokenRecord = db.qrTokens.find(
              (q) =>
                q.personId === activeCard.personId && q.status === "Active",
            );
          } else {
            // Check if the UID belongs to a revoked card and no valid active token overrides it
            const revokedCard = db.nfcCards.find(
              (c) => c.cardUid === normalizedUid && c.status === "Revoked",
            );
            if (revokedCard && !rawToken) {
              throw appError(
                `This NFC card (${normalizedUid}) was revoked. Please tap an active card or re-link it.`,
                "INVALID_TRANSITION",
                409,
              );
            }
          }
        }

        // 2. Parse raw tokenValue (supports raw QR token, "MIE-NFC:<token>", or USB RFID UID pasted into input!)
        if (!tokenRecord && rawToken) {
          const parsed = parseAttendanceIdentifier(rawToken, input.scanMethod);
          resolvedMethod = input.scanMethod || parsed.inferredMethod;

          if (parsed.kind === "NFC_UID") {
            const activeCard = db.nfcCards.find(
              (c) => c.cardUid === parsed.value && c.status === "Active",
            );
            if (activeCard) {
              matchedNfcCard = activeCard;
              resolvedMethod = "NFC";
              tokenRecord = db.qrTokens.find(
                (q) =>
                  q.personId === activeCard.personId && q.status === "Active",
              );
            } else {
              const revokedCard = db.nfcCards.find(
                (c) => c.cardUid === parsed.value && c.status === "Revoked",
              );
              if (revokedCard) {
                throw appError(
                  `This NFC card (${parsed.value}) has been revoked. Please link a new card.`,
                  "INVALID_TRANSITION",
                  409,
                );
              }
            }
          }

          if (!tokenRecord) {
            tokenRecord = db.qrTokens.find(
              (q) => q.tokenValue === parsed.value,
            );
            // Fallback: user may have scanned a non-hex USB RFID card ID into the token input
            if (!tokenRecord) {
              const fallbackUid = normalizeNfcUid(rawToken);
              const fallbackCard = db.nfcCards.find(
                (c) => c.cardUid === fallbackUid && c.status === "Active",
              );
              if (fallbackCard) {
                matchedNfcCard = fallbackCard;
                resolvedMethod = "NFC";
                tokenRecord = db.qrTokens.find(
                  (q) =>
                    q.personId === fallbackCard.personId &&
                    q.status === "Active",
                );
              }
            }
          }
        }

        if (!tokenRecord) {
          throw appError(
            rawUid
              ? `Unregistered NFC card (${normalizeNfcUid(rawUid)}). Link it to a student from their QR / NFC card modal first.`
              : "Invalid QR token or unregistered NFC card: no matching institutional profile found.",
            "RECORD_NOT_FOUND",
            404,
          );
        }

        if (tokenRecord.status !== "Active") {
          throw appError(
            "This QR/NFC token has been revoked. Please use the newly issued QR code or re-link the NFC card.",
            "INVALID_TRANSITION",
            409,
          );
        }

        const teacherAuth = canRoleTakeAttendanceForPerson(
          actor.role,
          tokenRecord.personType,
        );
        if (!teacherAuth.allowed) {
          throw appError(
            teacherAuth.message ||
              "Only Super Administrator can record teacher attendance.",
            "FORBIDDEN",
            403,
          );
        }

        const profile = resolvePersonProfile(
          db,
          tokenRecord.personId,
          tokenRecord.personType,
        );
        if (!profile.exists || !profile.personActive) {
          throw appError(
            `Attendance blocked: ${profile.personName || tokenRecord.personId} is not currently active/eligible for attendance.`,
            "INVALID_TRANSITION",
            409,
          );
        }

        const todayDhaka = getDhakaDateString();
        const existingSession = db.attendanceSessions.find(
          (a) => a.personId === tokenRecord!.personId && a.date === todayDhaka,
        );

        const todayEventsForPerson = db.attendanceEvents.filter(
          (ev) =>
            ev.personId === tokenRecord!.personId &&
            ev.attendanceId === existingSession?.attendanceId,
        );

        const decision = evaluateZeroConflictScan({
          requestedMode: input.eventType,
          existingSession,
          recentPersonEvents: todayEventsForPerson,
        });

        // Safe rapid double-tap protection: return 200 without duplicating events or corrupting state
        if (decision.outcome === "DUPLICATE_IGNORED" && existingSession) {
          return {
            session: existingSession,
            event: todayEventsForPerson[0] || null,
            syncJob: null,
            duplicateIgnored: true,
            resolvedEventType: decision.resolvedEventType || "ENTRY",
            scanMethod: resolvedMethod,
            notice: decision.message,
          };
        }

        if (decision.outcome === "CONFLICT" || !decision.resolvedEventType) {
          // Also keep exact SRS transition check message parity
          const codeMap =
            decision.code === "DUPLICATE_ENTRY"
              ? "DUPLICATE_ENTRY"
              : "INVALID_TRANSITION";
          throw appError(decision.message, codeMap, 409);
        }

        const resolvedEventType = decision.resolvedEventType;

        // Cross-check SRS transition rules for explicit ENTRY/EXIT when no Absent override is happening
        if (
          !(
            resolvedEventType === "ENTRY" &&
            existingSession &&
            !existingSession.entryTimestamp &&
            (existingSession.status === "Absent" ||
              existingSession.status === "Excused")
          )
        ) {
          const validation = validateAttendanceTransition({
            eventType: resolvedEventType,
            existingSessionForDate: existingSession,
            tokenStatus: tokenRecord.status,
            personActive: profile.personActive,
          });
          if (!validation.valid) {
            throw appError(validation.message, validation.code, 409);
          }
        }

        const nowIso = new Date().toISOString();
        let session: AttendanceSession;

        if (resolvedEventType === "ENTRY") {
          if (existingSession && !existingSession.entryTimestamp) {
            // Upgrade an Absent/Excused placeholder seamlessly without duplicate rows
            session = existingSession;
            session.entryTimestamp = nowIso;
            session.entryMethod = resolvedMethod;
            session.entryOperatorId = actor.userId;
            session.status = "Incomplete Session";
            session.qrTokenId = tokenRecord.qrTokenId;
            session.updatedAt = nowIso;
          } else {
            session = {
              attendanceId: `ATT-${todayDhaka.replace(/-/g, "")}-${tokenRecord.personId}`,
              personId: tokenRecord.personId,
              personName: profile.personName,
              personType: tokenRecord.personType,
              batchId: profile.batchId,
              date: todayDhaka,
              entryTimestamp: nowIso,
              entryMethod: resolvedMethod,
              status: "Incomplete Session",
              entryOperatorId: actor.userId,
              qrTokenId: tokenRecord.qrTokenId,
              createdAt: nowIso,
              updatedAt: nowIso,
            };
            db.attendanceSessions.unshift(session);
          }
        } else {
          session = existingSession!;
          session.exitTimestamp = nowIso;
          session.exitMethod = resolvedMethod;
          session.exitOperatorId = actor.userId;
          session.durationMinutes = session.entryTimestamp
            ? computeDurationMinutes(session.entryTimestamp, nowIso)
            : 0;
          session.status = "Present";
          session.updatedAt = nowIso;
        }

        const event: AttendanceEvent = {
          attendanceEventId: `AEV-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
          attendanceId: session.attendanceId,
          personId: tokenRecord.personId,
          personType: tokenRecord.personType,
          qrTokenId: tokenRecord.qrTokenId,
          eventType: resolvedEventType,
          scanMethod: resolvedMethod,
          nfcCardUid: matchedNfcCard?.cardUid,
          eventTimestamp: nowIso,
          operatorId: actor.userId,
          deviceReference:
            input.deviceReference ||
            (resolvedMethod === "NFC"
              ? "Samsung S24 Web NFC"
              : "Web QR Scanner"),
          status: "Recorded",
          createdAt: nowIso,
        };
        db.attendanceEvents.unshift(event);

        // Enqueue Google Sheets sync job (attendance remains valid regardless of Sheets availability — SRS §13.5)
        const dest: GoogleSyncLog["destination"] =
          tokenRecord.personType === "STUDENT"
            ? "StudentAttendance"
            : tokenRecord.personType === "TEACHER"
              ? "TeacherAttendance"
              : "StaffAttendance";

        const syncJob: GoogleSyncLog = {
          syncLogId: `SYN-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
          sourceRecordId: session.attendanceId,
          destination: dest,
          operationType: resolvedEventType === "ENTRY" ? "CREATE" : "UPDATE",
          status: db.systemSettings.googleSheetsConnected
            ? "Pending"
            : "Retry Scheduled",
          attemptCount: 0,
          payloadSummary: `${tokenRecord.personId} ${resolvedEventType} via ${resolvedMethod} (${todayDhaka})`,
          errorCode: db.systemSettings.googleSheetsConnected
            ? undefined
            : "SHEETS_AWAITING_DEPLOYMENT",
          errorMessage: db.systemSettings.googleSheetsConnected
            ? undefined
            : "Queued locally; deploy Apps Script workbook to complete live sync.",
          createdAt: nowIso,
        };
        db.googleSyncLogs.unshift(syncJob);

        addAudit(
          db,
          actor,
          `ATTENDANCE_${resolvedEventType}`,
          "AttendanceSession",
          session.attendanceId,
          requestId,
          undefined,
          {
            personId: tokenRecord.personId,
            eventType: resolvedEventType,
            scanMethod: resolvedMethod,
            nfcCardUid: matchedNfcCard?.cardUid,
            status: session.status,
          },
        );

        // [SMS 2026-12-08] ওয়েবসাইট স্ক্যানেও অভিভাবককে SMS — NFC পথের
        // GreenwebSms.gs-এর মতোই। fire-and-forget: স্ক্যানের জবাব SMS-এর জন্য
        // অপেক্ষা করে না, SMS ব্যর্থ হলেও রেকর্ড করা হাজিরা অপরিবর্তিত থাকে।
        // (DUPLICATE স্ক্যান আগেই return করে যায় — এই লাইনে পৌঁছায় না।)
        if (tokenRecord.personType === "STUDENT") {
          const smsStudent = db.students.find(
            (st) => st.studentId === tokenRecord.personId,
          );
          void notifyGuardianSmsForScan_(
            smsStudent,
            resolvedEventType,
            new Date(nowIso),
          ).catch((smsErr) =>
            console.error("[GuardianSMS] Unexpected failure:", smsErr),
          );
        }

        return {
          session,
          event,
          syncJob,
          duplicateIgnored: false,
          resolvedEventType,
          scanMethod: resolvedMethod,
        };
      },
      { skipSheetTables: true },
    );
  },
  // mmsService অবজেক্টের ভেতরে যুক্ত করার জন্য:
  async scanHardwareTerminalAttendance(
    actor: PublicUser,
    input: HardwareScanInput,
    requestId: string,
  ) {
    const normalizedUid = normalizeNfcUid(input.cardUid || "");
    if (!isValidNfcUid(normalizedUid)) {
      throw appError(
        "Invalid NFC card UID received from hardware terminal.",
        "VALIDATION_ERROR",
        400,
      );
    }

    return this.scanQrAttendance(
      actor,
      {
        cardUid: normalizedUid,
        eventType: input.eventType || "AUTO",
        scanMethod: "NFC",
        deviceReference:
          input.deviceReference ||
          (input.terminalId
            ? `ESP32-${input.terminalId}`
            : "ESP32 PN532 Terminal"),
      },
      requestId,
    );
  },

  // ======================= NFC CARD & MOBILE COMPANION BRIDGE =======================
  recordNfcCompanionHeartbeat(
    actor: PublicUser,
    input: { deviceLabel?: string; webNfcReady?: boolean },
  ) {
    pruneCompanionHeartbeats();
    const deviceLabel = (input.deviceLabel || "Mobile NFC Companion")
      .trim()
      .slice(0, 80);
    const deviceKey = `${actor.userId}:${deviceLabel}`;
    companionHeartbeats.set(deviceKey, {
      deviceKey,
      deviceLabel,
      userId: actor.userId,
      userName: actor.fullName,
      webNfcReady: Boolean(input.webNfcReady),
      lastSeenAt: Date.now(),
    });
    return this.getNfcCompanionStatus();
  },

  getNfcCompanionStatus() {
    pruneCompanionHeartbeats();
    const db = mmsRepository.load();
    expireStalePairingRequests(db);
    const activeDevices = Array.from(companionHeartbeats.values())
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
      .map((d) => ({
        deviceLabel: d.deviceLabel,
        userName: d.userName,
        webNfcReady: d.webNfcReady,
        lastSeenAt: new Date(d.lastSeenAt).toISOString(),
      }));
    const activePairing =
      (db.nfcPairingRequests || []).find((r) => r.status === "WAITING") || null;
    return {
      online: activeDevices.length > 0,
      activeDevices,
      activePairing,
    };
  },

  listNfcCards(personId?: string) {
    const db = mmsRepository.load();
    const all = db.nfcCards || [];
    if (personId) {
      return all.filter((c) => c.personId === personId);
    }
    return all;
  },

  async linkNfcCard(
    actor: PublicUser,
    input: {
      personId: string;
      personType: "STUDENT" | "TEACHER" | "STAFF";
      cardUid: string;
      cardType?: NfcCardType;
      writeVerified?: boolean;
      label?: string;
      forceReassign?: boolean;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) =>
      bindNfcCardInDb(db, actor, input, requestId),
    );
  },

  async revokeNfcCard(actor: PublicUser, nfcCardId: string, requestId: string) {
    return mmsRepository.withWriteLock((db) => {
      const cards = db.nfcCards || [];
      const card = cards.find((c) => c.nfcCardId === nfcCardId);
      if (!card) {
        throw appError("NFC card binding not found.", "RECORD_NOT_FOUND", 404);
      }
      const teacherAuth = canRoleTakeAttendanceForPerson(
        actor.role,
        card.personType,
      );
      if (!teacherAuth.allowed) {
        throw appError(
          teacherAuth.message ||
            "Only Super Administrator can unlink Teacher NFC cards.",
          "FORBIDDEN",
          403,
        );
      }
      if (card.status === "Revoked") return card;
      card.status = "Revoked";
      card.revokedAt = new Date().toISOString();
      addAudit(
        db,
        actor,
        "NFC_CARD_REVOKED",
        "NfcCardBinding",
        card.nfcCardId,
        requestId,
        { status: "Active", cardUid: card.cardUid },
        { status: "Revoked", personId: card.personId },
      );
      return card;
    });
  },

  async createNfcPairingRequest(
    actor: PublicUser,
    input: {
      personId: string;
      personType: "STUDENT" | "TEACHER" | "STAFF";
      subtitle?: string;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      if (!Array.isArray(db.nfcPairingRequests)) db.nfcPairingRequests = [];
      expireStalePairingRequests(db);

      const teacherAuth = canRoleTakeAttendanceForPerson(
        actor.role,
        input.personType,
      );
      if (!teacherAuth.allowed) {
        throw appError(
          teacherAuth.message ||
            "Only Super Administrator can connect Teacher NFC cards.",
          "FORBIDDEN",
          403,
        );
      }

      const profile = resolvePersonProfile(
        db,
        input.personId,
        input.personType,
      );
      if (!profile.exists) {
        throw appError(
          `No ${input.personType.toLowerCase()} record found for ${input.personId}.`,
          "RECORD_NOT_FOUND",
          404,
        );
      }

      let qrToken = db.qrTokens.find(
        (q) => q.personId === input.personId && q.status === "Active",
      );
      if (!qrToken) {
        qrToken = generateOpaqueQrToken(
          input.personId,
          input.personType,
          actor.userId,
        );
        db.qrTokens.unshift(qrToken);
      }

      // Cancel older waiting requests so the Samsung S24 always focuses on the latest Connect click
      for (const req of db.nfcPairingRequests) {
        if (req.status === "WAITING") {
          req.status = "CANCELLED";
        }
      }

      const nowMs = Date.now();
      const pairing: NfcPairingRequest = {
        pairingId: `NPR-${nowMs}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
        personId: input.personId,
        personName: profile.personName,
        personType: input.personType,
        subtitle: input.subtitle?.trim() || profile.subtitle,
        tokenValue: qrToken.tokenValue,
        requestedBy: actor.userId,
        requestedByName: actor.fullName,
        status: "WAITING",
        createdAt: new Date(nowMs).toISOString(),
        expiresAt: new Date(nowMs + PAIRING_REQUEST_TTL_MS).toISOString(),
      };
      db.nfcPairingRequests.unshift(pairing);
      if (db.nfcPairingRequests.length > 25) {
        db.nfcPairingRequests = db.nfcPairingRequests.slice(0, 25);
      }

      addAudit(
        db,
        actor,
        "NFC_PAIRING_REQUESTED",
        "NfcPairingRequest",
        pairing.pairingId,
        requestId,
        undefined,
        {
          personId: pairing.personId,
          personType: pairing.personType,
        },
      );

      return {
        pairing,
        companionStatus: this.getNfcCompanionStatus(),
      };
    });
  },

  getPendingNfcPairingRequests() {
    const db = mmsRepository.load();
    expireStalePairingRequests(db);
    const list = db.nfcPairingRequests || [];
    const active = list.find((r) => r.status === "WAITING") || null;
    return {
      activeRequest: active,
      recentRequests: list.slice(0, 6),
    };
  },

  getNfcPairingRequestStatus(pairingId: string) {
    const db = mmsRepository.load();
    expireStalePairingRequests(db);
    const pairing =
      (db.nfcPairingRequests || []).find((r) => r.pairingId === pairingId) ||
      null;
    const activeCard = pairing
      ? (db.nfcCards || []).find(
          (c) => c.personId === pairing.personId && c.status === "Active",
        ) || null
      : null;
    return {
      pairing,
      activeCard,
      companionStatus: this.getNfcCompanionStatus(),
    };
  },

  async completeNfcPairingRequest(
    actor: PublicUser,
    pairingId: string,
    input: {
      cardUid: string;
      cardType?: NfcCardType;
      writeVerified?: boolean;
      forceReassign?: boolean;
      note?: string;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      if (!Array.isArray(db.nfcPairingRequests)) db.nfcPairingRequests = [];
      expireStalePairingRequests(db);

      const pairing = db.nfcPairingRequests.find(
        (r) => r.pairingId === pairingId,
      );
      if (!pairing) {
        throw appError(
          'Pairing request not found. Click "Connect NFC Card" on PC again.',
          "RECORD_NOT_FOUND",
          404,
        );
      }
      if (pairing.status === "CANCELLED") {
        throw appError(
          "This NFC pairing request was cancelled from PC.",
          "INVALID_TRANSITION",
          409,
        );
      }
      if (pairing.status === "EXPIRED") {
        throw appError(
          'This NFC pairing request expired. Click "Connect NFC Card" on PC to start a new one.',
          "INVALID_TRANSITION",
          409,
        );
      }
      if (pairing.status === "COMPLETED") {
        const existingCard = (db.nfcCards || []).find(
          (c) => c.personId === pairing.personId && c.status === "Active",
        );
        return {
          pairing,
          nfcCard: existingCard || null,
          alreadyCompleted: true,
        };
      }

      const { nfcCard, reassignedFrom } = bindNfcCardInDb(
        db,
        actor,
        {
          personId: pairing.personId,
          personType: pairing.personType,
          cardUid: input.cardUid,
          cardType: input.cardType || "MIFARE_CLASSIC_1K",
          writeVerified: input.writeVerified,
          forceReassign: input.forceReassign,
        },
        requestId,
      );

      pairing.status = "COMPLETED";
      pairing.completedAt = new Date().toISOString();
      pairing.completedCardUid = nfcCard.cardUid;
      pairing.completedWriteVerified = nfcCard.writeVerified;
      pairing.note =
        input.note ||
        (reassignedFrom ? `Reassigned from ${reassignedFrom}` : undefined);

      return { pairing, nfcCard, reassignedFrom, alreadyCompleted: false };
    });
  },

  async cancelNfcPairingRequest(
    actor: PublicUser,
    pairingId: string,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const pairing = (db.nfcPairingRequests || []).find(
        (r) => r.pairingId === pairingId,
      );
      if (!pairing) {
        throw appError("Pairing request not found.", "RECORD_NOT_FOUND", 404);
      }
      if (pairing.status === "WAITING") {
        pairing.status = "CANCELLED";
        addAudit(
          db,
          actor,
          "NFC_PAIRING_CANCELLED",
          "NfcPairingRequest",
          pairing.pairingId,
          requestId,
          undefined,
          {
            personId: pairing.personId,
          },
        );
      }
      return pairing;
    });
  },

  async regenerateQrToken(
    actor: PublicUser,
    personId: string,
    personType: "STUDENT" | "TEACHER" | "STAFF",
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const nowIso = new Date().toISOString();
      db.qrTokens.forEach((t) => {
        if (t.personId === personId && t.status === "Active") {
          t.status = "Revoked";
          t.revokedAt = nowIso;
        }
      });
      const fresh = generateOpaqueQrToken(personId, personType, actor.userId);
      db.qrTokens.unshift(fresh);
      addAudit(
        db,
        actor,
        "QR_TOKEN_REGENERATED",
        "QRToken",
        fresh.qrTokenId,
        requestId,
        undefined,
        { personId },
      );
      return fresh;
    });
  },

  async recordCustomAttendance(
    actor: PublicUser,
    input: {
      personType: "STUDENT" | "TEACHER" | "STAFF";
      personId: string;
      date: string;
      entryTime?: string;
      exitTime?: string;
      status: AttendanceSession["status"];
      reason: string;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const auth = canRolePerformCustomAttendance(actor.role);
      if (!auth.allowed) {
        throw appError(
          auth.message ||
            "Only Super Administrator can record custom attendance.",
          "FORBIDDEN",
          403,
        );
      }

      const cleanPersonId = input.personId.trim();
      let personName = "";
      let batchId: string | undefined;

      if (input.personType === "STUDENT") {
        const s = db.students.find((st) => st.studentId === cleanPersonId);
        if (!s)
          throw appError(
            `Student ${cleanPersonId} not found.`,
            "RECORD_NOT_FOUND",
            404,
          );
        personName = s.fullName;
        batchId = s.batchIds[0];
      } else if (input.personType === "TEACHER") {
        const t = db.teachers.find((tc) => tc.teacherId === cleanPersonId);
        if (!t)
          throw appError(
            `Teacher ${cleanPersonId} not found.`,
            "RECORD_NOT_FOUND",
            404,
          );
        personName = t.fullName;
        batchId = t.batchIds[0];
      } else {
        const sf = db.staff.find((st) => st.staffId === cleanPersonId);
        if (!sf)
          throw appError(
            `Staff member ${cleanPersonId} not found.`,
            "RECORD_NOT_FOUND",
            404,
          );
        personName = sf.fullName;
      }

      const validated = validateCustomAttendanceTimes({
        date: input.date,
        status: input.status,
        entryTime: input.entryTime,
        exitTime: input.exitTime,
      });
      if (!validated.valid) {
        throw appError(
          validated.message || "Invalid custom attendance date or time.",
          "VALIDATION_ERROR",
          400,
        );
      }

      const cleanDate = input.date.trim();
      const nowIso = new Date().toISOString();
      const existing = db.attendanceSessions.find(
        (a) => a.personId === cleanPersonId && a.date === cleanDate,
      );

      const prevSnapshot = existing
        ? {
            status: existing.status,
            entryTimestamp: existing.entryTimestamp,
            exitTimestamp: existing.exitTimestamp,
            durationMinutes: existing.durationMinutes,
          }
        : undefined;

      let session: AttendanceSession;
      if (existing) {
        existing.status = input.status;
        existing.entryTimestamp = validated.entryTimestamp;
        existing.exitTimestamp = validated.exitTimestamp;
        existing.durationMinutes = validated.durationMinutes;
        existing.entryOperatorId = existing.entryOperatorId || actor.userId;
        if (validated.exitTimestamp) {
          existing.exitOperatorId = actor.userId;
        } else {
          existing.exitOperatorId = undefined;
        }
        existing.correctionReason = input.reason.trim();
        existing.correctedBy = actor.fullName;
        existing.updatedAt = nowIso;
        session = existing;
      } else {
        const activeToken = db.qrTokens.find(
          (tk) => tk.personId === cleanPersonId && tk.status === "Active",
        );
        session = {
          attendanceId: `ATT-${cleanDate.replace(/-/g, "")}-${cleanPersonId}`,
          personId: cleanPersonId,
          personName,
          personType: input.personType,
          batchId,
          date: cleanDate,
          entryTimestamp: validated.entryTimestamp,
          exitTimestamp: validated.exitTimestamp,
          durationMinutes: validated.durationMinutes,
          status: input.status,
          entryOperatorId: actor.userId,
          exitOperatorId: validated.exitTimestamp ? actor.userId : undefined,
          qrTokenId: activeToken?.qrTokenId || "MANUAL-SUPER-ADMIN",
          correctionReason: input.reason.trim(),
          correctedBy: actor.fullName,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        db.attendanceSessions.unshift(session);
        db.attendanceSessions.sort((a, b) => {
          if (b.date !== a.date) return b.date.localeCompare(a.date);
          return (b.updatedAt || b.createdAt).localeCompare(
            a.updatedAt || a.createdAt,
          );
        });
      }

      if (validated.entryTimestamp) {
        db.attendanceEvents.unshift({
          attendanceEventId: `AEV-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
          attendanceId: session.attendanceId,
          personId: cleanPersonId,
          personType: input.personType,
          qrTokenId: session.qrTokenId || "MANUAL-SUPER-ADMIN",
          eventType: "ENTRY",
          eventTimestamp: validated.entryTimestamp,
          operatorId: actor.userId,
          deviceReference: "Super Admin Manual Entry",
          status: "Recorded",
          createdAt: nowIso,
        });
      }
      if (validated.exitTimestamp) {
        db.attendanceEvents.unshift({
          attendanceEventId: `AEV-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
          attendanceId: session.attendanceId,
          personId: cleanPersonId,
          personType: input.personType,
          qrTokenId: session.qrTokenId || "MANUAL-SUPER-ADMIN",
          eventType: "EXIT",
          eventTimestamp: validated.exitTimestamp,
          operatorId: actor.userId,
          deviceReference: "Super Admin Manual Entry",
          status: "Recorded",
          createdAt: nowIso,
        });
      }

      const dest: GoogleSyncLog["destination"] =
        input.personType === "STUDENT"
          ? "StudentAttendance"
          : input.personType === "TEACHER"
            ? "TeacherAttendance"
            : "StaffAttendance";

      db.googleSyncLogs.unshift({
        syncLogId: `SYN-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
        sourceRecordId: session.attendanceId,
        destination: dest,
        operationType: existing ? "UPDATE" : "CREATE",
        status: db.systemSettings.googleSheetsConnected
          ? "Pending"
          : "Retry Scheduled",
        attemptCount: 0,
        payloadSummary: `${cleanPersonId} MANUAL (${cleanDate}) · ${input.status}`,
        errorCode: db.systemSettings.googleSheetsConnected
          ? undefined
          : "SHEETS_AWAITING_DEPLOYMENT",
        errorMessage: db.systemSettings.googleSheetsConnected
          ? undefined
          : "Queued locally; deploy Apps Script workbook to complete live sync.",
        createdAt: nowIso,
      });

      addAudit(
        db,
        actor,
        existing ? "ATTENDANCE_MANUAL_UPDATED" : "ATTENDANCE_MANUAL_RECORDED",
        "AttendanceSession",
        session.attendanceId,
        requestId,
        prevSnapshot,
        {
          personId: cleanPersonId,
          date: cleanDate,
          status: session.status,
          entryTimestamp: session.entryTimestamp,
          exitTimestamp: session.exitTimestamp,
          durationMinutes: session.durationMinutes,
          reason: input.reason.trim(),
        },
      );

      return { session, updatedExisting: Boolean(existing) };
    });
  },

  async correctAttendanceSession(
    actor: PublicUser,
    attendanceId: string,
    input: {
      status: AttendanceSession["status"];
      entryTime?: string;
      exitTime?: string;
      clearExit?: boolean;
      exitTimestamp?: string;
      correctionReason: string;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const session = db.attendanceSessions.find(
        (a) => a.attendanceId === attendanceId,
      );
      if (!session)
        throw appError(
          "Attendance session not found.",
          "RECORD_NOT_FOUND",
          404,
        );
      const teacherAuth = canRoleTakeAttendanceForPerson(
        actor.role,
        session.personType,
      );
      if (!teacherAuth.allowed) {
        throw appError(
          teacherAuth.message ||
            "Only Super Administrator can modify teacher attendance records.",
          "FORBIDDEN",
          403,
        );
      }

      const modifyingTimes =
        input.entryTime !== undefined ||
        input.exitTime !== undefined ||
        input.clearExit === true ||
        input.exitTimestamp !== undefined;

      if (modifyingTimes) {
        const customAuth = canRolePerformCustomAttendance(actor.role);
        if (!customAuth.allowed) {
          throw appError(
            customAuth.message ||
              "Only Super Administrator can edit check-in or check-out times.",
            "FORBIDDEN",
            403,
          );
        }
      }

      const prev = {
        status: session.status,
        entryTimestamp: session.entryTimestamp,
        exitTimestamp: session.exitTimestamp,
        durationMinutes: session.durationMinutes,
      };

      session.status = input.status;

      if (
        input.entryTime !== undefined ||
        input.exitTime !== undefined ||
        input.clearExit
      ) {
        const effectiveEntry =
          input.entryTime !== undefined
            ? input.entryTime.trim()
            : extractDhakaTimeHHmm(session.entryTimestamp);
        const effectiveExit = input.clearExit
          ? ""
          : input.exitTime !== undefined
            ? input.exitTime.trim()
            : extractDhakaTimeHHmm(session.exitTimestamp);

        const validated = validateCustomAttendanceTimes({
          date: session.date,
          status: input.status,
          entryTime: effectiveEntry,
          exitTime: effectiveExit,
        });
        if (!validated.valid) {
          throw appError(
            validated.message || "Invalid check-in or check-out time.",
            "VALIDATION_ERROR",
            400,
          );
        }

        session.entryTimestamp = validated.entryTimestamp;
        session.exitTimestamp = validated.exitTimestamp;
        session.durationMinutes = validated.durationMinutes;
        if (validated.exitTimestamp) {
          session.exitOperatorId = actor.userId;
        } else {
          session.exitOperatorId = undefined;
        }
      } else if (input.exitTimestamp) {
        session.exitTimestamp = input.exitTimestamp;
        if (session.entryTimestamp) {
          session.durationMinutes = computeDurationMinutes(
            session.entryTimestamp,
            input.exitTimestamp,
          );
        }
      }

      session.correctionReason = input.correctionReason.trim();
      session.correctedBy = actor.fullName;
      session.updatedAt = new Date().toISOString();
      addAudit(
        db,
        actor,
        "ATTENDANCE_CORRECTED",
        "AttendanceSession",
        attendanceId,
        requestId,
        prev,
        {
          status: session.status,
          entryTimestamp: session.entryTimestamp,
          exitTimestamp: session.exitTimestamp,
          durationMinutes: session.durationMinutes,
          correctionReason: input.correctionReason.trim(),
        },
      );
      return session;
    });
  },

  // ======================= SYSTEM, SYNC, SETTINGS, AUDIT, BACKUPS =======================
  getGoogleSyncStatus() {
    const db = mmsRepository.load();
    const active = resolveActiveAppsScriptUrl(db);
    const masked = active.url
      ? validateAppsScriptWebAppUrl(active.url).maskedUrl || ""
      : "";
    return {
      connected: db.systemSettings.googleSheetsConnected && Boolean(active.url),
      mode: db.systemSettings.googleIntegrationMode,
      spreadsheetMaskedId: db.systemSettings.spreadsheetMaskedId,
      appsScriptWebAppUrl: active.url,
      maskedWebAppUrl: masked,
      configuredViaEnv: active.viaEnv,
      serverlessMode: isServerlessRuntime(),
      secretConfigured: Boolean(
        (process.env.MMS_APPS_SCRIPT_SECRET || "").trim(),
      ),
      connectedGoogleEmail: db.systemSettings.connectedGoogleEmail || "",
      connectedSpreadsheetName:
        db.systemSettings.connectedSpreadsheetName || "",
      connectedSpreadsheetUrl: db.systemSettings.connectedSpreadsheetUrl || "",
      lastGoogleSyncAt: db.systemSettings.lastGoogleSyncAt || "",
      lastDriveBackupAt: db.systemSettings.lastDriveBackupAt || "",
      autoSyncEnabled: Boolean(db.systemSettings.autoSyncEnabled),
      logs: db.googleSyncLogs,
      summary: {
        total: db.googleSyncLogs.length,
        synced: db.googleSyncLogs.filter((l) => l.status === "Synced").length,
        pending: db.googleSyncLogs.filter(
          (l) => l.status === "Pending" || l.status === "Retry Scheduled",
        ).length,
        failed: db.googleSyncLogs.filter((l) => l.status === "Failed").length,
      },
    };
  },

  getAppsScriptTemplate() {
    const projectRoot = path.resolve(process.cwd());
    const scriptPath = path.resolve(
      projectRoot,
      "apps-script",
      "src",
      "Code.gs",
    );
    if (!scriptPath.startsWith(projectRoot + path.sep)) {
      throw appError("Invalid script template path.", "INTERNAL_ERROR", 500);
    }
    const code = fs.readFileSync(scriptPath, "utf8");
    return {
      fileName: "Code.gs",
      code,
    };
  },

  async saveGoogleSyncConfig(
    actor: PublicUser,
    input: {
      webAppUrl?: string;
      autoSyncEnabled?: boolean;
      disconnect?: boolean;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      if (input.disconnect) {
        const prev = {
          connected: db.systemSettings.googleSheetsConnected,
          mode: db.systemSettings.googleIntegrationMode,
        };
        db.systemSettings.appsScriptWebAppUrl = "";
        db.systemSettings.googleSheetsConnected = false;
        db.systemSettings.googleIntegrationMode = "LOCAL_STORAGE_ADAPTER";
        db.systemSettings.connectedGoogleEmail = "";
        db.systemSettings.connectedSpreadsheetName = "";
        db.systemSettings.connectedSpreadsheetUrl = "";
        db.systemSettings.spreadsheetMaskedId =
          "Not connected — deploy apps-script/ first";
        db.systemSettings.autoSyncEnabled = false;
        addAudit(
          db,
          actor,
          "GOOGLE_SHEETS_DISCONNECTED",
          "SystemSettings",
          "GOOGLE_SYNC",
          requestId,
          prev,
          {
            connected: false,
          },
        );
        return this.getGoogleSyncStatus();
      }

      if (typeof input.webAppUrl === "string") {
        const trimmed = input.webAppUrl.trim();
        if (!trimmed) {
          db.systemSettings.appsScriptWebAppUrl = "";
          db.systemSettings.googleSheetsConnected = false;
          db.systemSettings.googleIntegrationMode = "LOCAL_STORAGE_ADAPTER";
        } else {
          const check = validateAppsScriptWebAppUrl(trimmed);
          if (!check.valid || !check.normalizedUrl) {
            throw appError(
              check.error || "Invalid Google Apps Script Web App URL.",
              "VALIDATION_ERROR",
              400,
            );
          }
          const urlChanged =
            db.systemSettings.appsScriptWebAppUrl !== check.normalizedUrl;
          db.systemSettings.appsScriptWebAppUrl = check.normalizedUrl;
          db.systemSettings.googleIntegrationMode = "APPS_SCRIPT_WEB_APP";
          if (urlChanged) {
            db.systemSettings.googleSheetsConnected = false;
            db.systemSettings.connectedGoogleEmail = "";
            db.systemSettings.connectedSpreadsheetName = "";
            db.systemSettings.connectedSpreadsheetUrl = "";
          }
        }
      }

      if (typeof input.autoSyncEnabled === "boolean") {
        db.systemSettings.autoSyncEnabled = input.autoSyncEnabled;
      }

      const masked = db.systemSettings.appsScriptWebAppUrl
        ? validateAppsScriptWebAppUrl(db.systemSettings.appsScriptWebAppUrl)
            .maskedUrl
        : "none";
      addAudit(
        db,
        actor,
        "GOOGLE_SHEETS_CONFIG_UPDATED",
        "SystemSettings",
        "GOOGLE_SYNC",
        requestId,
        undefined,
        {
          maskedWebAppUrl: masked,
          autoSyncEnabled: db.systemSettings.autoSyncEnabled,
        },
      );

      return this.getGoogleSyncStatus();
    });
  },

  async testGoogleSyncConnection(
    actor: PublicUser,
    overrideUrl: string | undefined,
    requestId: string,
  ) {
    const dbSnapshot = mmsRepository.load();
    const targetUrl =
      (overrideUrl || "").trim() || resolveActiveAppsScriptUrl(dbSnapshot).url;
    if (!targetUrl) {
      throw appError(
        "Please paste your Google Apps Script Web App URL (https://script.google.com/macros/s/.../exec) first.",
        "VALIDATION_ERROR",
        400,
      );
    }

    const check = validateAppsScriptWebAppUrl(targetUrl);
    if (!check.valid || !check.normalizedUrl) {
      throw appError(
        check.error || "Invalid Google Apps Script Web App URL.",
        "VALIDATION_ERROR",
        400,
      );
    }

    let pingRes: Awaited<
      ReturnType<typeof invokeAppsScript<AppsScriptPingData>>
    >;
    try {
      pingRes = await invokeAppsScript<AppsScriptPingData>(
        check.normalizedUrl,
        "system.ping",
        {},
        actor.fullName,
      );
    } catch (err) {
      await mmsRepository.withWriteLock((db) => {
        db.systemSettings.appsScriptWebAppUrl = check.normalizedUrl;
        db.systemSettings.googleIntegrationMode = "APPS_SCRIPT_WEB_APP";
        db.systemSettings.googleSheetsConnected = false;
      });
      throw appError(
        err instanceof Error
          ? err.message
          : "Unable to reach your Google Apps Script Web App.",
        "EXTERNAL_SERVICE_ERROR",
        502,
      );
    }

    const pingData = pingRes.data;
    return mmsRepository.withWriteLock((db) => {
      db.systemSettings.appsScriptWebAppUrl = check.normalizedUrl;
      db.systemSettings.googleIntegrationMode = "APPS_SCRIPT_WEB_APP";
      db.systemSettings.googleSheetsConnected = true;
      db.systemSettings.connectedGoogleEmail =
        pingData?.ownerEmail || "Connected Institutional Google Account";
      db.systemSettings.connectedSpreadsheetName =
        pingData?.spreadsheetName || "Mentorium MMS Sheet";
      db.systemSettings.connectedSpreadsheetUrl =
        pingData?.spreadsheetUrl || "";
      db.systemSettings.spreadsheetMaskedId =
        pingData?.spreadsheetMaskedId || check.maskedUrl || "Connected";

      addAudit(
        db,
        actor,
        "GOOGLE_SHEETS_CONNECTED",
        "SystemSettings",
        "GOOGLE_SYNC",
        requestId,
        undefined,
        {
          spreadsheetName: db.systemSettings.connectedSpreadsheetName,
          ownerEmail: db.systemSettings.connectedGoogleEmail,
          worksheetCount: pingData?.worksheetCount ?? 0,
        },
      );

      return {
        ping: pingData,
        status: this.getGoogleSyncStatus(),
      };
    });
  },

  async pushFullSnapshotToGoogleSheets(actor: PublicUser, requestId: string) {
    if (mmsRepository.isTestingMode()) {
      throw appError(
        'Google Sheets sync is paused while Testing Mode is active so sandbox "_Demo" data never overwrites your live spreadsheet. Exit Testing Mode first.',
        "CONFLICT_ERROR",
        409,
      );
    }
    const dbRead = mmsRepository.load();
    const { url } = resolveActiveAppsScriptUrl(dbRead);
    if (!url) {
      throw appError(
        "No Google Apps Script Web App URL is configured yet. Paste your URL and test connection first.",
        "VALIDATION_ERROR",
        400,
      );
    }

    const snapshot = buildWorkbookSnapshotPayload(dbRead);
    const nowIso = new Date().toISOString();

    try {
      const remote = await invokeAppsScript<AppsScriptSnapshotData>(
        url,
        "sync.snapshot",
        snapshot,
        actor.fullName,
      );
      const remoteData = remote.data;

      // Also save recoverable chunked state (_MMS_State) for Netlify serverless cold starts
      await mmsRepository.pushRemoteState(url, actor.fullName);

      return await mmsRepository.withWriteLock(
        (db) => {
          db.systemSettings.googleSheetsConnected = true;
          db.systemSettings.googleIntegrationMode = "APPS_SCRIPT_WEB_APP";
          db.systemSettings.lastGoogleSyncAt = remoteData?.syncedAt || nowIso;
          if (remoteData?.spreadsheetName)
            db.systemSettings.connectedSpreadsheetName =
              remoteData.spreadsheetName;
          if (remoteData?.spreadsheetUrl)
            db.systemSettings.connectedSpreadsheetUrl =
              remoteData.spreadsheetUrl;
          if (remoteData?.ownerEmail)
            db.systemSettings.connectedGoogleEmail = remoteData.ownerEmail;

          // Mark pending attendance/ledger jobs synced since full workbook snapshot now includes all current rows
          db.googleSyncLogs.forEach((job) => {
            if (job.status === "Pending" || job.status === "Retry Scheduled") {
              job.status = "Synced";
              job.attemptCount += 1;
              job.lastAttemptAt = nowIso;
              job.errorCode = undefined;
              job.errorMessage = undefined;
            }
          });

          const logEntry: GoogleSyncLog = {
            syncLogId: `SYN-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
            sourceRecordId: `SNAP-${getDhakaDateString()}`,
            destination: "FullWorkbook",
            operationType: "UPDATE",
            status: "Synced",
            attemptCount: 1,
            lastAttemptAt: nowIso,
            payloadSummary: `Full sync: ${remoteData?.syncedSheets ?? Object.keys(snapshot.sheets).length} sheets · ${remoteData?.totalRows ?? snapshot.totalRows} rows (+ recovery state)`,
            createdAt: nowIso,
          };
          db.googleSyncLogs.unshift(logEntry);

          addAudit(
            db,
            actor,
            "GOOGLE_SHEETS_FULL_SYNC",
            "GoogleSyncLog",
            logEntry.syncLogId,
            requestId,
            undefined,
            {
              syncedSheets:
                remoteData?.syncedSheets ?? Object.keys(snapshot.sheets).length,
              totalRows: remoteData?.totalRows ?? snapshot.totalRows,
            },
          );

          return {
            sync: remoteData,
            status: this.getGoogleSyncStatus(),
          };
        },
        { skipSheetTables: true, skipRemoteRefresh: true },
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Failed to push workbook snapshot to Google Sheets.";
      await mmsRepository.withWriteLock(
        (db) => {
          db.googleSyncLogs.unshift({
            syncLogId: `SYN-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
            sourceRecordId: `SNAP-${getDhakaDateString()}`,
            destination: "FullWorkbook",
            operationType: "UPDATE",
            status: "Failed",
            attemptCount: 1,
            lastAttemptAt: nowIso,
            errorCode: "SYNC_PUSH_FAILED",
            errorMessage: message,
            payloadSummary: `Full workbook sync failed (${snapshot.totalRows} rows)`,
            createdAt: nowIso,
          });
        },
        { skipSheetTables: true },
      );
      throw appError(message, "EXTERNAL_SERVICE_ERROR", 502);
    }
  },

  async pullStateFromGoogleSheets(actor: PublicUser, requestId: string) {
    if (mmsRepository.isTestingMode()) {
      throw appError(
        "Exit Testing Mode before restoring live data from Google Sheets.",
        "CONFLICT_ERROR",
        409,
      );
    }
    const dbRead = mmsRepository.load();
    const { url } = resolveActiveAppsScriptUrl(dbRead);
    if (!url) {
      throw appError(
        "No Google Apps Script Web App URL is configured yet. Connect your Google Sheet first.",
        "VALIDATION_ERROR",
        400,
      );
    }

    try {
      // Create a local pre-restore safety snapshot before overwriting state
      mmsRepository.createBackupFile(
        `${actor.fullName} (Pre-Google-Pull Safety Copy)`,
      );
      const pulled = await mmsRepository.pullRemoteState(url, actor.fullName);
      return await mmsRepository.withWriteLock(
        (db) => {
          addAudit(
            db,
            actor,
            "GOOGLE_SHEETS_STATE_PULLED",
            "SystemSettings",
            "GOOGLE_SYNC",
            requestId,
            undefined,
            {
              savedAt: pulled.savedAt,
              studentCount: pulled.studentCount,
              paymentCount: pulled.paymentCount,
            },
          );
          return {
            pulled,
            status: this.getGoogleSyncStatus(),
          };
        },
        { skipSheetTables: true, skipRemoteRefresh: true },
      );
    } catch (err) {
      throw appError(
        err instanceof Error
          ? err.message
          : "Unable to pull saved state from Google Sheet.",
        "EXTERNAL_SERVICE_ERROR",
        502,
      );
    }
  },

  async createGoogleDriveBackup(actor: PublicUser, requestId: string) {
    if (mmsRepository.isTestingMode()) {
      throw appError(
        "Exit Testing Mode before saving a live Google Drive backup.",
        "CONFLICT_ERROR",
        409,
      );
    }
    const dbRead = mmsRepository.load();
    const { url } = resolveActiveAppsScriptUrl(dbRead);
    if (!url) {
      throw appError(
        "Connect your Google Apps Script Web App URL first before creating a Google Drive backup.",
        "VALIDATION_ERROR",
        400,
      );
    }

    const nowIso = new Date().toISOString();
    try {
      const remote = await invokeAppsScript<AppsScriptBackupData>(
        url,
        "system.backup",
        {},
        actor.fullName,
      );
      const b = remote.data;
      if (!b)
        throw new Error("Apps Script did not return Drive backup metadata.");

      return await mmsRepository.withWriteLock((db) => {
        db.systemSettings.lastDriveBackupAt = b.createdAt || nowIso;
        const recordCount =
          db.students.length +
          db.teachers.length +
          db.payments.length +
          db.feeObligations.length +
          db.attendanceSessions.length;

        const backupRecord = {
          backupId: b.backupId || `DRV-${Date.now()}`,
          timestamp: b.createdAt || nowIso,
          source: `Google Drive (${b.folderName || "MMS_Backups"})`,
          fileName: b.fileName,
          recordCount,
          status: "Verified" as const,
          verificationResult: `Saved to ${b.ownerEmail || db.systemSettings.connectedGoogleEmail || "connected Google Drive"}`,
          createdBy: actor.fullName,
          externalUrl: b.fileUrl,
        };
        db.backups.unshift(backupRecord);

        db.googleSyncLogs.unshift({
          syncLogId: `SYN-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
          sourceRecordId: backupRecord.backupId,
          destination: "DriveBackup",
          operationType: "CREATE",
          status: "Synced",
          attemptCount: 1,
          lastAttemptAt: nowIso,
          payloadSummary: `Google Drive backup: ${b.fileName} (${b.folderName || "MMS_Backups"})`,
          createdAt: nowIso,
        });

        addAudit(
          db,
          actor,
          "GOOGLE_DRIVE_BACKUP_CREATED",
          "Backup",
          backupRecord.backupId,
          requestId,
          undefined,
          {
            fileName: b.fileName,
            folderName: b.folderName,
          },
        );

        return {
          backup: backupRecord,
          status: this.getGoogleSyncStatus(),
        };
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Google Drive backup failed.";
      throw appError(message, "EXTERNAL_SERVICE_ERROR", 502);
    }
  },

  async retryGoogleSync(
    actor: PublicUser,
    syncLogId: string | undefined,
    requestId: string,
  ) {
    const dbRead = mmsRepository.load();
    const { url } = resolveActiveAppsScriptUrl(dbRead);

    const pendingTargets = (
      syncLogId
        ? dbRead.googleSyncLogs.filter((l) => l.syncLogId === syncLogId)
        : dbRead.googleSyncLogs.filter(
            (l) =>
              l.status === "Failed" ||
              l.status === "Pending" ||
              l.status === "Retry Scheduled",
          )
    ).map((j) => ({ ...j }));

    if (!url) {
      return mmsRepository.withWriteLock((db) => {
        const targets = syncLogId
          ? db.googleSyncLogs.filter((l) => l.syncLogId === syncLogId)
          : db.googleSyncLogs.filter(
              (l) =>
                l.status === "Failed" ||
                l.status === "Pending" ||
                l.status === "Retry Scheduled",
            );
        const nowIso = new Date().toISOString();
        targets.forEach((job) => {
          job.attemptCount += 1;
          job.lastAttemptAt = nowIso;
          job.status = "Retry Scheduled";
          job.errorCode = "APPS_SCRIPT_NOT_CONNECTED";
          job.errorMessage =
            'Paste your Google Apps Script Web App URL above and click "Save & Test Connection" to enable live sync.';
        });
        addAudit(
          db,
          actor,
          "GOOGLE_SYNC_RETRY",
          "GoogleSyncLog",
          syncLogId || "ALL_PENDING",
          requestId,
          undefined,
          {
            retriedCount: targets.length,
            liveConnected: false,
          },
        );
        return {
          retriedCount: targets.length,
          syncedCount: 0,
          liveConnected: false,
          logs: db.googleSyncLogs,
        };
      });
    }

    // Genuine live dispatch to the user's connected Apps Script Web App
    let syncedCount = 0;
    const outcomes = new Map<string, { ok: boolean; error?: string }>();
    for (const job of pendingTargets) {
      try {
        await invokeAppsScript(url, "sync.append", job, actor.fullName);
        outcomes.set(job.syncLogId, { ok: true });
        syncedCount += 1;
      } catch (err) {
        outcomes.set(job.syncLogId, {
          ok: false,
          error: err instanceof Error ? err.message : "Remote sync failed.",
        });
      }
    }

    return mmsRepository.withWriteLock((db) => {
      const nowIso = new Date().toISOString();
      db.googleSyncLogs.forEach((job) => {
        const outcome = outcomes.get(job.syncLogId);
        if (!outcome) return;
        job.attemptCount += 1;
        job.lastAttemptAt = nowIso;
        if (outcome.ok) {
          job.status = "Synced";
          job.errorCode = undefined;
          job.errorMessage = undefined;
        } else {
          job.status = "Failed";
          job.errorCode = "REMOTE_SYNC_ERROR";
          job.errorMessage = outcome.error;
        }
      });

      if (syncedCount > 0) {
        db.systemSettings.googleSheetsConnected = true;
        db.systemSettings.lastGoogleSyncAt = nowIso;
      }

      addAudit(
        db,
        actor,
        "GOOGLE_SYNC_RETRY",
        "GoogleSyncLog",
        syncLogId || "ALL_PENDING",
        requestId,
        undefined,
        {
          retriedCount: pendingTargets.length,
          syncedCount,
          liveConnected: db.systemSettings.googleSheetsConnected,
        },
      );

      return {
        retriedCount: pendingTargets.length,
        syncedCount,
        liveConnected: db.systemSettings.googleSheetsConnected,
        logs: db.googleSyncLogs,
      };
    });
  },

  getSettingsAndSystem() {
    const db = mmsRepository.load();
    return {
      settings: db.systemSettings,
      testingMode: mmsRepository.getTestingModeStatus(),
      backups: db.backups,
      auditLogs: db.auditLogs.slice(0, 150),
    };
  },

  getTestingModeStatus() {
    return mmsRepository.getTestingModeStatus();
  },

  async setTestingMode(actor: PublicUser, enabled: boolean, requestId: string) {
    if (actor.role !== "SUPER_ADMIN") {
      throw appError(
        "Only Super Administrator can switch Testing Mode.",
        "ACCESS_DENIED",
        403,
      );
    }
    const status = await mmsRepository.setTestingMode(enabled, actor.fullName);
    const activeDb = mmsRepository.load();
    addAudit(
      activeDb,
      actor,
      enabled ? "TESTING_MODE_ENABLED" : "TESTING_MODE_DISABLED",
      "SystemSettings",
      "TESTING_MODE",
      requestId,
      { enabled: !enabled },
      status,
    );
    return status;
  },

  async resetTestingModeSandbox(actor: PublicUser, requestId: string) {
    if (actor.role !== "SUPER_ADMIN") {
      throw appError(
        "Only Super Administrator can reset Testing Mode data.",
        "ACCESS_DENIED",
        403,
      );
    }
    const status = await mmsRepository.resetTestingModeSandbox();
    const activeDb = mmsRepository.load();
    addAudit(
      activeDb,
      actor,
      "TESTING_MODE_SANDBOX_RESET",
      "SystemSettings",
      "TESTING_MODE",
      requestId,
      undefined,
      status,
    );
    return status;
  },

  async updateSettings(
    actor: PublicUser,
    patch: Partial<SystemSettings>,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const prev = { ...db.systemSettings };
      Object.assign(db.systemSettings, patch);
      addAudit(
        db,
        actor,
        "SETTINGS_UPDATED",
        "SystemSettings",
        "GLOBAL",
        requestId,
        prev,
        db.systemSettings,
      );
      return db.systemSettings;
    });
  },

  async clearDemoData(actor: PublicUser, requestId: string) {
    if (mmsRepository.isTestingMode()) {
      throw appError(
        "Exit Testing Mode before clearing live production data.",
        "CONFLICT_ERROR",
        409,
      );
    }
    // Always preserve a verified safety backup before clearing demo records
    const safetyBackup = mmsRepository.createBackupFile(
      `${actor.fullName} (Pre-Go-Live Safety Copy)`,
    );

    const year =
      Number(getDhakaDateString().split("-")[0]) || new Date().getFullYear();
    const result = await mmsRepository.withWriteLock(
      (db) => {
        const summary = clearDemoRecordsInPlace(db, year);
        addAudit(
          db,
          actor,
          "DEMO_DATA_CLEARED",
          "SystemSettings",
          "GO_LIVE_RESET",
          requestId,
          { demoMode: true },
          {
            demoMode: false,
            safetyBackupId: safetyBackup.backupId,
            ...summary,
          },
        );
        return {
          summary,
          safetyBackupId: safetyBackup.backupId,
          remoteUrl: resolveActiveAppsScriptUrl(db).url,
          settings: db.systemSettings,
        };
      },
      { skipSheetTables: true },
    );

    // If Google Sheets is connected, also push the clean empty production workbook & _MMS_State
    let googleSheetsCleared = false;
    if (
      result.remoteUrl &&
      validateAppsScriptWebAppUrl(result.remoteUrl).valid
    ) {
      try {
        const cleanDb = mmsRepository.load();
        const snapshot = buildWorkbookSnapshotPayload(cleanDb);
        await invokeAppsScript<AppsScriptSnapshotData>(
          result.remoteUrl,
          "sync.snapshot",
          snapshot,
          actor.fullName,
        );
        await mmsRepository.pushRemoteState(result.remoteUrl, actor.fullName);
        googleSheetsCleared = true;
      } catch (err) {
        console.warn(
          "[MMS] Clean Google Sheet sync skipped after demo clear:",
          err instanceof Error ? err.message : String(err),
        );
      }
    }

    return {
      ...result.summary,
      safetyBackupId: result.safetyBackupId,
      googleSheetsCleared,
      settings: result.settings,
    };
  },

  createBackup(actor: PublicUser, requestId: string) {
    if (mmsRepository.isTestingMode()) {
      throw appError(
        "Exit Testing Mode before creating a live institutional backup.",
        "CONFLICT_ERROR",
        409,
      );
    }
    const record = mmsRepository.createBackupFile(actor.fullName);
    const db = mmsRepository.load();
    addAudit(
      db,
      actor,
      "BACKUP_CREATED",
      "Backup",
      record.backupId,
      requestId,
      undefined,
      record,
    );
    return record;
  },

  restoreBackup(actor: PublicUser, backupId: string, requestId: string) {
    if (mmsRepository.isTestingMode()) {
      throw appError(
        "Exit Testing Mode before restoring a live institutional backup.",
        "CONFLICT_ERROR",
        409,
      );
    }
    const result = mmsRepository.restoreBackupFile(backupId, actor.fullName);
    const db = mmsRepository.load();
    addAudit(
      db,
      actor,
      "BACKUP_RESTORED",
      "Backup",
      backupId,
      requestId,
      undefined,
      result,
    );
    return result;
  },

  async reorderStudents(
    actor: PublicUser,
    orderedIds: string[],
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const nowIso = new Date().toISOString();
      const result = applyStudentReorderAndRenumberInPlace(
        db,
        orderedIds,
        (personId, personType) =>
          generateOpaqueQrToken(personId, personType, actor.userId),
        nowIso,
      );
      addAudit(
        db,
        actor,
        "STUDENTS_REORDERED",
        "Student",
        "BULK_SERIAL",
        requestId,
        undefined,
        {
          renumberedCount: result.renumberedCount,
          regeneratedQrCount: result.regeneratedQrCount,
          idMapping: result.idMapping,
        },
      );
      return result;
    });
  },

  async reorderTeachers(
    actor: PublicUser,
    orderedIds: string[],
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const nowIso = new Date().toISOString();
      const result = applyTeacherReorderAndRenumberInPlace(
        db,
        orderedIds,
        (personId, personType) =>
          generateOpaqueQrToken(personId, personType, actor.userId),
        nowIso,
      );
      addAudit(
        db,
        actor,
        "TEACHERS_REORDERED",
        "Teacher",
        "BULK_SERIAL",
        requestId,
        undefined,
        {
          renumberedCount: result.renumberedCount,
          regeneratedQrCount: result.regeneratedQrCount,
          idMapping: result.idMapping,
        },
      );
      return result;
    });
  },

  async reorderStaff(
    actor: PublicUser,
    orderedIds: string[],
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const nowIso = new Date().toISOString();
      const result = applyStaffReorderAndRenumberInPlace(
        db,
        orderedIds,
        (personId, personType) =>
          generateOpaqueQrToken(personId, personType, actor.userId),
        nowIso,
      );
      addAudit(
        db,
        actor,
        "STAFF_REORDERED",
        "StaffMember",
        "BULK_SERIAL",
        requestId,
        undefined,
        {
          renumberedCount: result.renumberedCount,
          regeneratedQrCount: result.regeneratedQrCount,
          idMapping: result.idMapping,
        },
      );
      return result;
    });
  },

  async reorderCollection(
    actor: PublicUser,
    entity:
      | "courses"
      | "subjects"
      | "batches"
      | "enrollments"
      | "feeStructures",
    orderedIds: string[],
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      if (entity === "courses") {
        db.courses = reorderSubsetById(
          db.courses,
          orderedIds,
          (c) => c.courseId,
        );
      } else if (entity === "subjects") {
        db.subjects = reorderSubsetById(
          db.subjects,
          orderedIds,
          (s) => s.subjectId,
        );
      } else if (entity === "batches") {
        db.batches = reorderSubsetById(
          db.batches,
          orderedIds,
          (b) => b.batchId,
        );
      } else if (entity === "enrollments") {
        db.enrollments = reorderSubsetById(
          db.enrollments,
          orderedIds,
          (e) => e.enrollmentId,
        );
      } else if (entity === "feeStructures") {
        db.feeStructures = reorderSubsetById(
          db.feeStructures,
          orderedIds,
          (f) => f.feeStructureId,
        );
      }
      addAudit(
        db,
        actor,
        `${entity.toUpperCase()}_REORDERED`,
        entity,
        "BULK_ORDER",
        requestId,
        undefined,
        {
          count: orderedIds.length,
        },
      );
      return { entity, count: orderedIds.length };
    });
  },

  // ======================= ACADEMIC REPORT GENERATOR & EXAMS =======================
  getAcademicReportsData(actor: PublicUser) {
    const db = mmsRepository.load();
    const allowPrivate = canAccessPrivateBatch(actor.role);
    const visibleBatches = db.batches.filter(
      (b) => allowPrivate || b.visibility !== "PRIVATE",
    );
    const visibleBatchIds = new Set(visibleBatches.map((b) => b.batchId));
    const exams = db.exams
      .filter((e) => !e.batchId || visibleBatchIds.has(e.batchId))
      .sort((a, b) => b.examDate.localeCompare(a.examDate));
    const visibleExamIds = new Set(exams.map((e) => e.examId));

    return {
      exams,
      examScores: db.examScores.filter((sc) => visibleExamIds.has(sc.examId)),
      students: db.students.map((s) => ({
        studentId: s.studentId,
        fullName: s.fullName,
        currentClass: s.currentClass,
        academicGroup: s.academicGroup,
        academicLevel: s.academicLevel,
        institution: s.institution,
        guardianName: s.guardianName,
        guardianPhone: s.guardianPhone,
        admissionDate: s.admissionDate,
        status: s.status,
        batchIds: allowPrivate
          ? s.batchIds
          : s.batchIds.filter((bid) => visibleBatchIds.has(bid)),
        subjectIds: s.subjectIds,
      })),
      batches: visibleBatches.map((b) => ({
        batchId: b.batchId,
        name: b.name,
        className: b.className,
        subjectIds: b.subjectIds,
      })),
      subjects: db.subjects.map((sub) => ({
        subjectId: sub.subjectId,
        code: sub.code,
        name: sub.name,
        className: sub.className,
      })),
      attendanceSessions: db.attendanceSessions
        .filter((a) => a.personType === "STUDENT")
        .map((a) => ({
          personId: a.personId,
          personType: a.personType,
          date: a.date,
          status: a.status,
        })),
      institution: {
        nameEn: db.systemSettings.institutionNameEn,
        nameBn: db.systemSettings.institutionNameBn,
        address: db.websiteSettings?.addressEn,
        phone: db.websiteSettings?.helplinePhone,
        email: db.websiteSettings?.email,
      },
    };
  },

  async createExam(
    actor: PublicUser,
    input: {
      title: string;
      examType: ExamType;
      className: string;
      batchId?: string;
      subjectId?: string;
      examDate: string;
      totalMarks: number;
      passMarks?: number;
      remarks?: string;
    },
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const maxNum = db.exams.reduce((m, e) => {
        const n = Number(e.examId.replace(/\D/g, ""));
        return Number.isFinite(n) ? Math.max(m, n) : m;
      }, 0);
      const totalMarks = Math.max(1, Number(input.totalMarks));
      const passMarks =
        input.passMarks !== undefined
          ? Math.max(0, Math.min(totalMarks, Number(input.passMarks)))
          : Math.ceil(totalMarks * 0.33);
      const nowIso = new Date().toISOString();
      const exam: ExamRecord = {
        examId: `EXM-${String(maxNum + 1).padStart(3, "0")}`,
        title: input.title.trim(),
        examType: input.examType,
        className: input.className.trim(),
        batchId: input.batchId || undefined,
        subjectId: input.subjectId || undefined,
        examDate: input.examDate,
        totalMarks,
        passMarks,
        remarks: input.remarks?.trim() || undefined,
        createdBy: actor.userId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.exams.unshift(exam);
      addAudit(
        db,
        actor,
        "EXAM_CREATED",
        "ExamRecord",
        exam.examId,
        requestId,
        undefined,
        exam,
      );
      return exam;
    });
  },

  async updateExam(
    actor: PublicUser,
    examId: string,
    patch: Partial<{
      title: string;
      examType: ExamType;
      className: string;
      batchId?: string;
      subjectId?: string;
      examDate: string;
      totalMarks: number;
      passMarks: number;
      remarks?: string;
    }>,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const target = db.exams.find((e) => e.examId === examId);
      if (!target)
        throw appError("Exam record not found.", "RECORD_NOT_FOUND", 404);
      const prev = { ...target };
      if (patch.title !== undefined) target.title = patch.title.trim();
      if (patch.examType !== undefined) target.examType = patch.examType;
      if (patch.className !== undefined)
        target.className = patch.className.trim();
      if (patch.batchId !== undefined)
        target.batchId = patch.batchId || undefined;
      if (patch.subjectId !== undefined)
        target.subjectId = patch.subjectId || undefined;
      if (patch.examDate !== undefined) target.examDate = patch.examDate;
      if (patch.totalMarks !== undefined)
        target.totalMarks = Math.max(1, Number(patch.totalMarks));
      if (patch.passMarks !== undefined) {
        target.passMarks = Math.max(
          0,
          Math.min(target.totalMarks, Number(patch.passMarks)),
        );
      }
      if (patch.remarks !== undefined)
        target.remarks = patch.remarks.trim() || undefined;
      target.updatedAt = new Date().toISOString();
      addAudit(
        db,
        actor,
        "EXAM_UPDATED",
        "ExamRecord",
        examId,
        requestId,
        prev,
        target,
      );
      return target;
    });
  },

  async deleteExam(actor: PublicUser, examId: string, requestId: string) {
    return mmsRepository.withWriteLock((db) => {
      const idx = db.exams.findIndex((e) => e.examId === examId);
      if (idx === -1)
        throw appError("Exam record not found.", "RECORD_NOT_FOUND", 404);
      const [removed] = db.exams.splice(idx, 1);
      const beforeScores = db.examScores.length;
      db.examScores = db.examScores.filter((sc) => sc.examId !== examId);
      addAudit(
        db,
        actor,
        "EXAM_DELETED",
        "ExamRecord",
        examId,
        requestId,
        removed,
        {
          removedScores: beforeScores - db.examScores.length,
        },
      );
      return {
        deletedExamId: examId,
        removedScores: beforeScores - db.examScores.length,
      };
    });
  },

  async saveExamScores(
    actor: PublicUser,
    examId: string,
    entries: Array<{
      studentId: string;
      obtainedMarks: number;
      absent?: boolean;
      remarks?: string;
    }>,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const exam = db.exams.find((e) => e.examId === examId);
      if (!exam)
        throw appError("Exam record not found.", "RECORD_NOT_FOUND", 404);

      const validStudentIds = new Set(db.students.map((s) => s.studentId));
      const nowIso = new Date().toISOString();
      let maxNum = db.examScores.reduce((m, sc) => {
        const n = Number(sc.scoreId.replace(/\D/g, ""));
        return Number.isFinite(n) ? Math.max(m, n) : m;
      }, 0);

      const saved: ExamScore[] = [];
      for (const entry of entries) {
        if (!validStudentIds.has(entry.studentId)) {
          throw appError(
            `Unknown student ID: ${entry.studentId}`,
            "VALIDATION_ERROR",
            400,
          );
        }
        const absent = Boolean(entry.absent);
        const marks = absent ? 0 : Number(entry.obtainedMarks);
        if (
          !absent &&
          (!Number.isFinite(marks) || marks < 0 || marks > exam.totalMarks)
        ) {
          throw appError(
            `Marks for ${entry.studentId} must be between 0 and ${exam.totalMarks}.`,
            "VALIDATION_ERROR",
            400,
          );
        }

        const existing = db.examScores.find(
          (sc) => sc.examId === examId && sc.studentId === entry.studentId,
        );
        if (existing) {
          existing.obtainedMarks = marks;
          existing.absent = absent;
          existing.remarks = entry.remarks?.trim() || undefined;
          existing.recordedBy = actor.fullName;
          existing.recordedAt = nowIso;
          saved.push(existing);
        } else {
          maxNum += 1;
          const score: ExamScore = {
            scoreId: `SCR-${String(maxNum).padStart(3, "0")}`,
            examId,
            studentId: entry.studentId,
            obtainedMarks: marks,
            absent,
            remarks: entry.remarks?.trim() || undefined,
            recordedBy: actor.fullName,
            recordedAt: nowIso,
          };
          db.examScores.push(score);
          saved.push(score);
        }
      }

      exam.updatedAt = nowIso;
      addAudit(
        db,
        actor,
        "EXAM_SCORES_SAVED",
        "ExamRecord",
        examId,
        requestId,
        undefined,
        {
          examTitle: exam.title,
          studentCount: saved.length,
        },
      );

      return {
        exam,
        scores: db.examScores.filter((sc) => sc.examId === examId),
      };
    });
  },

  // ======================= CLASS ROUTINE BUILDER =======================
  getClassRoutines(actor: PublicUser) {
    const db = mmsRepository.load();
    const allowPrivate = canAccessPrivateBatch(actor.role);
    const visibleBatches = db.batches.filter(
      (b) => allowPrivate || b.visibility !== "PRIVATE",
    );
    const visibleBatchIds = new Set(visibleBatches.map((b) => b.batchId));
    const batchMap = new Map(visibleBatches.map((b) => [b.batchId, b]));
    const routines = sortRoutineSlots(
      db.classRoutines
        .filter((slot) => visibleBatchIds.has(slot.batchId))
        .map((slot) => {
          if (allowPrivate || !slot.mergedBatchIds?.length) return slot;
          const safeMergedIds = slot.mergedBatchIds.filter((bid) =>
            visibleBatchIds.has(bid),
          );
          const safeMergedClasses = Array.from(
            new Set(
              safeMergedIds
                .map((bid) => batchMap.get(bid)?.className)
                .filter((cn): cn is string => Boolean(cn)),
            ),
          );
          return {
            ...slot,
            mergedBatchIds:
              safeMergedIds.length > 0 ? safeMergedIds : undefined,
            mergedClassNames:
              safeMergedClasses.length > 0 ? safeMergedClasses : undefined,
          };
        }),
    );
    return {
      routines,
      batches: visibleBatches.map((b) => ({
        batchId: b.batchId,
        name: b.name,
        className: b.className,
        schedule: b.schedule,
        subjectIds: b.subjectIds,
        subjectConfigs: b.subjectConfigs,
        teacherIds: b.teacherIds,
      })),
      subjects: db.subjects.map((s) => ({
        subjectId: s.subjectId,
        code: s.code,
        name: s.name,
        className: s.className,
      })),
      teachers: db.teachers.map((t) => ({
        teacherId: t.teacherId,
        fullName: t.fullName,
        specialization: t.specialization,
      })),
      institution: {
        nameEn: db.systemSettings.institutionNameEn,
        nameBn: db.systemSettings.institutionNameBn,
      },
    };
  },

  async createRoutineSlot(
    actor: PublicUser,
    input: {
      batchId: string;
      className?: string;
      subjectMode?: RoutineSubjectMode;
      subjectId?: string;
      teacherId?: string;
      substituteForTeacherId?: string;
      isMergedClass?: boolean;
      mergedBatchIds?: string[];
      dayOfWeek: DayOfWeek;
      startTime: string;
      endTime: string;
      room?: string;
      notes?: string;
    },
    requestId: string,
  ) {
    const rangeCheck = validateRoutineTimeRange(input.startTime, input.endTime);
    if (!rangeCheck.valid) {
      throw appError(
        rangeCheck.error || "Invalid class time range.",
        "VALIDATION_ERROR",
        400,
      );
    }
    return mmsRepository.withWriteLock((db) => {
      const batch = db.batches.find((b) => b.batchId === input.batchId);
      if (!batch)
        throw appError("Selected batch not found.", "RECORD_NOT_FOUND", 404);
      if (
        batch.visibility === "PRIVATE" &&
        !canAccessPrivateBatch(actor.role)
      ) {
        throw appError(
          "Access denied for private batch.",
          "ACCESS_DENIED",
          403,
        );
      }

      const resolvedClassName = (input.className || batch.className).trim();
      const subjectCheck = validateRoutineSubjectSelection({
        className: resolvedClassName,
        subjectMode: input.subjectMode,
        subjectId: input.subjectId,
      });
      if (!subjectCheck.valid) {
        throw appError(
          subjectCheck.error || "Invalid subject selection.",
          "VALIDATION_ERROR",
          400,
        );
      }

      let resolvedSubjectId = "";
      if (subjectCheck.effectiveMode === "SUBJECT_WISE") {
        const subject = db.subjects.find(
          (s) => s.subjectId === input.subjectId,
        );
        if (!subject)
          throw appError(
            "Selected subject not found.",
            "RECORD_NOT_FOUND",
            404,
          );
        resolvedSubjectId = subject.subjectId;
      }

      const resolvedTeacherId = input.teacherId?.trim() || undefined;
      if (
        resolvedTeacherId &&
        !db.teachers.some((t) => t.teacherId === resolvedTeacherId)
      ) {
        throw appError("Assigned teacher not found.", "RECORD_NOT_FOUND", 404);
      }

      let resolvedSubstituteId =
        input.substituteForTeacherId?.trim() || undefined;
      if (resolvedSubstituteId) {
        if (!db.teachers.some((t) => t.teacherId === resolvedSubstituteId)) {
          throw appError("Covered teacher not found.", "RECORD_NOT_FOUND", 404);
        }
        if (resolvedSubstituteId === resolvedTeacherId) {
          resolvedSubstituteId = undefined;
        }
      }

      const allowPrivate = canAccessPrivateBatch(actor.role);
      const uniqueMergedBatchIds = Array.from(
        new Set(
          (input.mergedBatchIds || [])
            .map((id) => id.trim())
            .filter((id) => id && id !== batch.batchId),
        ),
      );
      const mergedBatches: Batch[] = [];
      for (const bid of uniqueMergedBatchIds) {
        const mb = db.batches.find((b) => b.batchId === bid);
        if (!mb)
          throw appError(
            `Merged batch "${bid}" not found.`,
            "RECORD_NOT_FOUND",
            404,
          );
        if (mb.visibility === "PRIVATE" && !allowPrivate) {
          throw appError(
            "Access denied for private merged batch.",
            "ACCESS_DENIED",
            403,
          );
        }
        mergedBatches.push(mb);
      }
      const mergedClassNames = Array.from(
        new Set(mergedBatches.map((mb) => mb.className.trim()).filter(Boolean)),
      );
      const isMergedClass =
        Boolean(input.isMergedClass) ||
        mergedBatches.length > 0 ||
        Boolean(resolvedSubstituteId);

      const maxNum = db.classRoutines.reduce((m, r) => {
        const n = Number(r.slotId.replace(/\D/g, ""));
        return Number.isFinite(n) ? Math.max(m, n) : m;
      }, 0);
      const nowIso = new Date().toISOString();
      const slot: ClassRoutineSlot = {
        slotId: `RTN-${String(maxNum + 1).padStart(3, "0")}`,
        batchId: batch.batchId,
        className: resolvedClassName,
        subjectMode: subjectCheck.effectiveMode,
        subjectId: resolvedSubjectId,
        teacherId: resolvedTeacherId,
        substituteForTeacherId: isMergedClass
          ? resolvedSubstituteId
          : undefined,
        isMergedClass,
        mergedBatchIds:
          isMergedClass && uniqueMergedBatchIds.length > 0
            ? uniqueMergedBatchIds
            : undefined,
        mergedClassNames:
          isMergedClass && mergedClassNames.length > 0
            ? mergedClassNames
            : undefined,
        dayOfWeek: input.dayOfWeek,
        startTime: input.startTime.trim(),
        endTime: input.endTime.trim(),
        room: input.room?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const conflicts = detectRoutineConflicts(slot, db.classRoutines);
      db.classRoutines.push(slot);
      addAudit(
        db,
        actor,
        "CLASS_ROUTINE_CREATED",
        "ClassRoutineSlot",
        slot.slotId,
        requestId,
        undefined,
        slot,
      );
      return { slot, conflicts };
    });
  },

  async updateRoutineSlot(
    actor: PublicUser,
    slotId: string,
    patch: Partial<{
      batchId: string;
      className: string;
      subjectMode: RoutineSubjectMode;
      subjectId: string;
      teacherId?: string;
      substituteForTeacherId?: string;
      isMergedClass?: boolean;
      mergedBatchIds?: string[];
      dayOfWeek: DayOfWeek;
      startTime: string;
      endTime: string;
      room?: string;
      notes?: string;
    }>,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const target = db.classRoutines.find((r) => r.slotId === slotId);
      if (!target)
        throw appError("Routine slot not found.", "RECORD_NOT_FOUND", 404);

      const allowPrivate = canAccessPrivateBatch(actor.role);
      const existingBatch = db.batches.find(
        (b) => b.batchId === target.batchId,
      );
      if (existingBatch?.visibility === "PRIVATE" && !allowPrivate) {
        throw appError(
          "Access denied for private batch.",
          "ACCESS_DENIED",
          403,
        );
      }

      const nextStart =
        patch.startTime !== undefined
          ? patch.startTime.trim()
          : target.startTime;
      const nextEnd =
        patch.endTime !== undefined ? patch.endTime.trim() : target.endTime;
      const rangeCheck = validateRoutineTimeRange(nextStart, nextEnd);
      if (!rangeCheck.valid) {
        throw appError(
          rangeCheck.error || "Invalid class time range.",
          "VALIDATION_ERROR",
          400,
        );
      }

      let nextBatchId = target.batchId;
      let nextClassName = target.className;
      if (patch.batchId !== undefined) {
        const batch = db.batches.find((b) => b.batchId === patch.batchId);
        if (!batch)
          throw appError("Selected batch not found.", "RECORD_NOT_FOUND", 404);
        if (batch.visibility === "PRIVATE" && !allowPrivate) {
          throw appError(
            "Access denied for private batch.",
            "ACCESS_DENIED",
            403,
          );
        }
        nextBatchId = batch.batchId;
        if (patch.className === undefined) nextClassName = batch.className;
      }
      if (patch.className !== undefined) {
        nextClassName = patch.className.trim();
      }

      const nextSubjectMode: RoutineSubjectMode =
        patch.subjectMode !== undefined
          ? patch.subjectMode
          : target.subjectMode || "SUBJECT_WISE";
      const nextSubjectIdInput =
        patch.subjectId !== undefined
          ? patch.subjectId.trim()
          : target.subjectId;

      const subjectCheck = validateRoutineSubjectSelection({
        className: nextClassName,
        subjectMode: nextSubjectMode,
        subjectId: nextSubjectIdInput,
      });
      if (!subjectCheck.valid) {
        throw appError(
          subjectCheck.error || "Invalid subject selection.",
          "VALIDATION_ERROR",
          400,
        );
      }

      let resolvedSubjectId = "";
      if (subjectCheck.effectiveMode === "SUBJECT_WISE") {
        const subject = db.subjects.find(
          (s) => s.subjectId === nextSubjectIdInput,
        );
        if (!subject)
          throw appError(
            "Selected subject not found.",
            "RECORD_NOT_FOUND",
            404,
          );
        resolvedSubjectId = subject.subjectId;
      }

      const nextTeacherId =
        patch.teacherId !== undefined
          ? patch.teacherId.trim() || undefined
          : target.teacherId;
      if (
        nextTeacherId &&
        !db.teachers.some((t) => t.teacherId === nextTeacherId)
      ) {
        throw appError("Assigned teacher not found.", "RECORD_NOT_FOUND", 404);
      }

      let nextSubstituteId =
        patch.substituteForTeacherId !== undefined
          ? patch.substituteForTeacherId.trim() || undefined
          : target.substituteForTeacherId;
      if (nextSubstituteId) {
        if (!db.teachers.some((t) => t.teacherId === nextSubstituteId)) {
          throw appError("Covered teacher not found.", "RECORD_NOT_FOUND", 404);
        }
        if (nextSubstituteId === nextTeacherId) {
          nextSubstituteId = undefined;
        }
      }

      const rawMergedIds =
        patch.mergedBatchIds !== undefined
          ? patch.mergedBatchIds
          : target.mergedBatchIds || [];
      const uniqueMergedBatchIds = Array.from(
        new Set(
          rawMergedIds
            .map((id) => id.trim())
            .filter((id) => id && id !== nextBatchId),
        ),
      );
      const mergedBatches: Batch[] = [];
      for (const bid of uniqueMergedBatchIds) {
        const mb = db.batches.find((b) => b.batchId === bid);
        if (!mb)
          throw appError(
            `Merged batch "${bid}" not found.`,
            "RECORD_NOT_FOUND",
            404,
          );
        if (mb.visibility === "PRIVATE" && !allowPrivate) {
          throw appError(
            "Access denied for private merged batch.",
            "ACCESS_DENIED",
            403,
          );
        }
        mergedBatches.push(mb);
      }
      const mergedClassNames = Array.from(
        new Set(mergedBatches.map((mb) => mb.className.trim()).filter(Boolean)),
      );

      let nextIsMerged =
        patch.isMergedClass !== undefined
          ? Boolean(patch.isMergedClass)
          : Boolean(target.isMergedClass);
      if (patch.isMergedClass === false) {
        // Explicit toggle off clears merged batches & substitute metadata
        nextIsMerged = false;
      } else if (mergedBatches.length > 0 || Boolean(nextSubstituteId)) {
        nextIsMerged = true;
      }

      const prev = { ...target };
      target.batchId = nextBatchId;
      target.className = nextClassName;
      target.subjectMode = subjectCheck.effectiveMode;
      target.subjectId = resolvedSubjectId;
      target.teacherId = nextTeacherId;
      target.isMergedClass = nextIsMerged;
      target.substituteForTeacherId = nextIsMerged
        ? nextSubstituteId
        : undefined;
      target.mergedBatchIds =
        nextIsMerged && uniqueMergedBatchIds.length > 0
          ? uniqueMergedBatchIds
          : undefined;
      target.mergedClassNames =
        nextIsMerged && mergedClassNames.length > 0
          ? mergedClassNames
          : undefined;
      if (patch.dayOfWeek !== undefined) target.dayOfWeek = patch.dayOfWeek;
      target.startTime = nextStart;
      target.endTime = nextEnd;
      if (patch.room !== undefined)
        target.room = patch.room.trim() || undefined;
      if (patch.notes !== undefined)
        target.notes = patch.notes.trim() || undefined;
      target.updatedAt = new Date().toISOString();

      const conflicts = detectRoutineConflicts(target, db.classRoutines);
      addAudit(
        db,
        actor,
        "CLASS_ROUTINE_UPDATED",
        "ClassRoutineSlot",
        slotId,
        requestId,
        prev,
        target,
      );
      return { slot: target, conflicts };
    });
  },

  async deleteRoutineSlot(
    actor: PublicUser,
    slotId: string,
    requestId: string,
  ) {
    return mmsRepository.withWriteLock((db) => {
      const idx = db.classRoutines.findIndex((r) => r.slotId === slotId);
      if (idx === -1)
        throw appError("Routine slot not found.", "RECORD_NOT_FOUND", 404);
      const [removed] = db.classRoutines.splice(idx, 1);
      addAudit(
        db,
        actor,
        "CLASS_ROUTINE_DELETED",
        "ClassRoutineSlot",
        slotId,
        requestId,
        removed,
      );
      return { deletedSlotId: slotId };
    });
  },

  // ======================= STUDENT PORTAL (STRICTLY SELF-SCOPED) =======================
  getStudentPortalDashboard(studentUser: PublicUser) {
    if (studentUser.role !== "STUDENT" || !studentUser.studentId) {
      throw appError("Student portal access required.", "ACCESS_DENIED", 403);
    }
    const db = mmsRepository.load();
    const studentId = studentUser.studentId;
    const student = db.students.find((s) => s.studentId === studentId);
    if (!student)
      throw appError("Student profile not found.", "RECORD_NOT_FOUND", 404);

    const todayDhaka = getDhakaDateString();
    const [yStr, mStr] = todayDhaka.split("-");
    const currentYear = Number(yStr);
    const currentMonth = Number(mStr);

    const enrolledBatches = db.batches.filter((b) =>
      student.batchIds.includes(b.batchId),
    );
    const enrolledCourseIds = new Set<string>([
      ...student.courseIds,
      ...enrolledBatches.map((b) => b.courseId).filter(Boolean),
    ]);
    const enrolledCourses = db.courses
      .filter((c) => enrolledCourseIds.has(c.courseId))
      .map((c) => ({
        courseId: c.courseId,
        name: c.name,
        category: c.category,
        academicLevel: c.academicLevel,
        defaultFee: c.defaultFee,
        description: c.description,
      }));

    const subjectMap = new Map(db.subjects.map((s) => [s.subjectId, s]));
    const teacherNameMap = new Map(
      db.teachers.map((t) => [t.teacherId, t.fullName]),
    );

    const enrolledSubjects = student.subjectIds
      .map((sid) => subjectMap.get(sid))
      .filter((s): s is Subject => Boolean(s))
      .map((s) => ({
        subjectId: s.subjectId,
        code: s.code,
        name: s.name,
        className: s.className,
        defaultSubjectFee: s.defaultSubjectFee,
      }));

    // Enrich batches with subject-wise vs package fee comparison (no private teacher financial info!)
    const batches = enrolledBatches.map((b) => {
      const normalizedConfigs = normalizeBatchSubjectConfigs(
        b.subjectConfigs,
        b.subjectIds,
      );
      const subjectWiseTotal = normalizedConfigs.reduce((sum, cfg) => {
        const sub = subjectMap.get(cfg.subjectId);
        return sum + (cfg.monthlyFee ?? sub?.defaultSubjectFee ?? 0);
      }, 0);
      const packageSavings = Math.max(0, subjectWiseTotal - b.monthlyFee);
      const packageDiscountPct =
        subjectWiseTotal > 0 && packageSavings > 0
          ? Math.round((packageSavings / subjectWiseTotal) * 100)
          : 0;

      return {
        batchId: b.batchId,
        name: b.name,
        category: b.category,
        className: b.className,
        schedule: b.schedule,
        monthlyFee: b.monthlyFee,
        subjectWiseTotal,
        packageSavings,
        packageDiscountPct,
        subjects: normalizedConfigs.map((cfg) => {
          const sub = subjectMap.get(cfg.subjectId);
          const fallbackAssignment = !cfg.teacherId
            ? db.teacherAssignments.find(
                (ta) =>
                  ta.status === "Active" &&
                  ta.batchId === b.batchId &&
                  ta.subjectId === cfg.subjectId,
              )
            : undefined;
          const resolvedTeacherId =
            cfg.teacherId || fallbackAssignment?.teacherId;
          return {
            subjectId: cfg.subjectId,
            code: sub?.code || cfg.subjectId,
            name: sub?.name || cfg.subjectId,
            teacherName: resolvedTeacherId
              ? teacherNameMap.get(resolvedTeacherId) || "Assigned Faculty"
              : "Faculty",
            monthlyFee: cfg.monthlyFee ?? sub?.defaultSubjectFee ?? 0,
          };
        }),
      };
    });

    const allBatchMap = new Map(db.batches.map((b) => [b.batchId, b]));
    const personalRoutines = sortRoutineSlots(
      db.classRoutines.filter(
        (r) =>
          student.batchIds.includes(r.batchId) ||
          (r.mergedBatchIds || []).some((bid) =>
            student.batchIds.includes(bid),
          ),
      ),
    ).map((r) => {
      const batch = allBatchMap.get(r.batchId);
      const sub = r.subjectId ? subjectMap.get(r.subjectId) : undefined;
      const mergedBatchNames = (r.mergedBatchIds || []).map((bid) => {
        const mb = allBatchMap.get(bid);
        return mb ? `${mb.name} (${mb.className})` : bid;
      });
      return {
        ...r,
        batchName: batch?.name || r.batchId,
        subjectName:
          r.subjectMode === "AS_PER_REQUIRED"
            ? "As per required"
            : sub
              ? `${sub.name} (${sub.code})`
              : r.subjectId || "Subject TBA",
        teacherName: r.teacherId
          ? teacherNameMap.get(r.teacherId) || "Faculty"
          : "Faculty",
        mergedBatchNames:
          mergedBatchNames.length > 0 ? mergedBatchNames : undefined,
        substituteForTeacherName: r.substituteForTeacherId
          ? teacherNameMap.get(r.substituteForTeacherId) || undefined
          : undefined,
      };
    });

    const obligations = db.feeObligations
      .filter((o) => o.studentId === studentId)
      .sort((a, b) =>
        `${b.billingYear}-${String(b.billingMonth).padStart(2, "0")}`.localeCompare(
          `${a.billingYear}-${String(a.billingMonth).padStart(2, "0")}`,
        ),
      );
    const payments = db.payments
      .filter((p) => p.studentId === studentId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const paymentRequests = db.studentPaymentRequests
      .filter((r) => r.studentId === studentId)
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    const fines = db.lateFines.filter((f) => f.studentId === studentId);
    const discounts = db.discounts.filter((d) => d.studentId === studentId);
    const attendance = db.attendanceSessions
      .filter((a) => a.personType === "STUDENT" && a.personId === studentId)
      .sort((a, b) => b.date.localeCompare(a.date));
    const qrToken =
      db.qrTokens.find(
        (q) => q.personId === studentId && q.status === "Active",
      ) ?? null;

    // Minimal public student directory for leaderboard computation (ZERO PII!)
    const publicStudentsForRanks = db.students.map((s) => ({
      studentId: s.studentId,
      fullName: s.fullName,
      currentClass: s.currentClass,
      status: s.status,
    }));

    const reportCard = buildStudentReportCard({
      student,
      exams: db.exams,
      scores: db.examScores,
      subjects: db.subjects,
      attendanceSessions: db.attendanceSessions,
      allStudents: publicStudentsForRanks,
    });

    const classLeaderboard = computeClassLeaderboard({
      exams: db.exams,
      scores: db.examScores,
      students: publicStudentsForRanks,
      className: student.currentClass,
    });

    const studentOfTheMonth = computeStudentOfTheMonth(
      db.exams,
      db.examScores,
      publicStudentsForRanks,
      currentYear,
      currentMonth,
    );

    const studentOfTheYear = computeStudentOfTheYear(
      db.exams,
      db.examScores,
      publicStudentsForRanks,
      currentYear,
    );

    const primaryBatch = enrolledBatches[0];
    const grossResolution = resolveStudentMonthlyGrossFee({
      monthlyFeeOverride: student.monthlyFeeOverride,
      enrollmentMode: student.enrollmentMode,
      studentSubjectIds: student.subjectIds,
      batch: primaryBatch,
      subjects: db.subjects,
      teacherAssignments: db.teacherAssignments,
    });
    const feeBreakdown = calculateNetMonthlyFee({
      originalFee: grossResolution.grossFee,
      discountType: student.discountType,
      discountValue: student.discountValue,
      waiverAmount: student.waiverAmount,
    });

    return {
      student: {
        studentId: student.studentId,
        fullName: student.fullName,
        dateOfBirth: student.dateOfBirth,
        gender: student.gender,
        bloodGroup: student.bloodGroup,
        presentAddress: student.presentAddress,
        institution: student.institution,
        academicLevel: student.academicLevel,
        currentClass: student.currentClass,
        sessionId: student.sessionId,
        academicGroup: student.academicGroup,
        guardianName: student.guardianName,
        guardianRelationship: student.guardianRelationship,
        guardianPhone: student.guardianPhone,
        admissionDate: student.admissionDate,
        status: student.status,
        enrollmentMode: student.enrollmentMode ?? "COMPLETE_BATCH",
        discountType: student.discountType ?? "NONE",
        discountValue: student.discountValue ?? 0,
        waiverAmount: student.waiverAmount ?? 0,
        scholarshipInfo: student.scholarshipInfo,
      },
      feeSummary: {
        grossMonthlyFee: grossResolution.grossFee,
        discountAmount: feeBreakdown.discountAmount,
        waiverAmount: feeBreakdown.waiverAmount,
        netMonthlyFee: feeBreakdown.netPrincipal,
        totalOutstandingPrincipal: obligations.reduce(
          (s, o) => s + o.outstandingPrincipal,
          0,
        ),
        totalOutstandingFine: obligations.reduce(
          (s, o) => s + Math.max(0, o.finalFine - o.paidFine),
          0,
        ),
        totalOutstanding: obligations.reduce(
          (s, o) => s + o.totalOutstanding,
          0,
        ),
        totalPaidLifetime: payments
          .filter((p) => p.status === "Completed")
          .reduce((s, p) => s + p.totalAmount, 0),
      },
      qrToken: qrToken
        ? {
            tokenValue: qrToken.tokenValue,
            issuedAt: qrToken.issuedAt,
            status: qrToken.status,
          }
        : null,
      courses: enrolledCourses,
      batches,
      subjects: enrolledSubjects,
      discounts,
      obligations,
      payments,
      paymentRequests,
      fines,
      attendance,
      routines: personalRoutines,
      reportCard,
      classLeaderboard,
      studentOfTheMonth,
      studentOfTheYear,
      institution: {
        nameEn: db.systemSettings.institutionNameEn,
        nameBn: db.systemSettings.institutionNameBn,
        address: db.websiteSettings?.addressEn,
        phone: db.websiteSettings?.helplinePhone,
        email: db.websiteSettings?.email,
        dailyLateFineBdt: db.systemSettings.dailyLateFineBdt,
        paymentWindowStartDay: db.systemSettings.paymentWindowStartDay,
        paymentWindowEndDay: db.systemSettings.paymentWindowEndDay,
        postpaidPaymentWindowStartDay:
          db.systemSettings.postpaidPaymentWindowStartDay ??
          POSTPAID_PAYMENT_WINDOW_START_DAY,
        postpaidPaymentWindowEndDay:
          db.systemSettings.postpaidPaymentWindowEndDay ??
          POSTPAID_PAYMENT_WINDOW_END_DAY,
        postpaidLateFineStartDay:
          db.systemSettings.postpaidLateFineStartDay ??
          POSTPAID_LATE_FINE_START_DAY,
        prepaidTransitionYear:
          db.systemSettings.prepaidTransitionYear ?? PREPAID_TRANSITION_YEAR,
      },
    };
  },

  async submitStudentPaymentRequest(
    studentUser: PublicUser,
    input: {
      obligationId: string;
      amount: number;
      paymentMethod: PaymentMethod;
      providerName?: string;
      senderAccount?: string;
      transactionId: string;
      note?: string;
    },
    requestId: string,
  ) {
    if (studentUser.role !== "STUDENT" || !studentUser.studentId) {
      throw appError("Student authentication required.", "ACCESS_DENIED", 403);
    }
    const studentId = studentUser.studentId;
    return mmsRepository.withWriteLock((db) => {
      const obl = db.feeObligations.find(
        (o) => o.obligationId === input.obligationId,
      );
      if (!obl)
        throw appError("Fee obligation not found.", "RECORD_NOT_FOUND", 404);
      if (obl.studentId !== studentId) {
        throw appError(
          "You can only submit payments for your own fee obligations.",
          "ACCESS_DENIED",
          403,
        );
      }

      const amount = Math.round(Number(input.amount));
      if (!Number.isFinite(amount) || amount <= 0) {
        throw appError(
          "Payment amount must be greater than zero.",
          "VALIDATION_ERROR",
          400,
        );
      }
      if (amount > obl.totalOutstanding) {
        throw appError(
          `Submitted amount (৳${amount}) exceeds total outstanding balance (৳${obl.totalOutstanding}).`,
          "VALIDATION_ERROR",
          400,
        );
      }

      const trxId = input.transactionId.trim();
      if (trxId.length < 4) {
        throw appError(
          "Please enter a valid Transaction / Reference ID.",
          "VALIDATION_ERROR",
          400,
        );
      }

      const principalPortion = Math.min(amount, obl.outstandingPrincipal);
      const remainingFine = Math.max(0, obl.finalFine - obl.paidFine);
      const finePortion = Math.min(
        Math.max(0, amount - principalPortion),
        remainingFine,
      );

      const maxNum = db.studentPaymentRequests.reduce((m, r) => {
        const n = Number(r.requestId.replace(/\D/g, ""));
        return Number.isFinite(n) ? Math.max(m, n) : m;
      }, 0);
      const nowIso = new Date().toISOString();
      const record: StudentPaymentRequest = {
        requestId: `SPR-${String(maxNum + 1).padStart(3, "0")}`,
        studentId,
        obligationId: obl.obligationId,
        billingMonth: obl.billingMonth,
        billingYear: obl.billingYear,
        amount: principalPortion + finePortion,
        principalPortion,
        finePortion,
        paymentMethod: input.paymentMethod,
        providerName: input.providerName?.trim() || undefined,
        senderAccount: input.senderAccount?.trim() || undefined,
        transactionId: trxId,
        note: input.note?.trim() || undefined,
        status: "Pending",
        submittedAt: nowIso,
      };
      db.studentPaymentRequests.unshift(record);
      addAudit(
        db,
        studentUser,
        "STUDENT_PAYMENT_REQUEST_SUBMITTED",
        "StudentPaymentRequest",
        record.requestId,
        requestId,
        undefined,
        record,
      );
      return record;
    });
  },

  async reviewStudentPaymentRequest(
    actor: PublicUser,
    paymentRequestId: string,
    input: { decision: "APPROVE" | "REJECT"; reviewNote?: string },
    requestId: string,
  ) {
    const dbSnapshot = mmsRepository.load();
    const existing = dbSnapshot.studentPaymentRequests.find(
      (r) => r.requestId === paymentRequestId,
    );
    if (!existing)
      throw appError(
        "Student payment request not found.",
        "RECORD_NOT_FOUND",
        404,
      );
    if (existing.status !== "Pending") {
      throw appError(
        `Payment request ${paymentRequestId} has already been ${existing.status}.`,
        "CONFLICT_ERROR",
        409,
      );
    }

    let createdPaymentId: string | undefined;
    if (input.decision === "APPROVE") {
      const paymentResult = await this.recordPayment(
        actor,
        {
          obligationId: existing.obligationId,
          principalPaid: existing.principalPortion,
          finePaid: existing.finePortion,
          paymentDate: getDhakaDateString(),
          paymentMethod: existing.paymentMethod,
          referenceNo: existing.providerName
            ? `${existing.providerName}:${existing.transactionId}`
            : existing.transactionId,
          remarks: `Verified student portal payment (${existing.requestId})${input.reviewNote ? ` — ${input.reviewNote}` : ""}`,
          idempotencyKey: `SPR-APPROVE-${existing.requestId}`,
        },
        requestId,
      );
      createdPaymentId = paymentResult.payment.paymentId;
    }

    return mmsRepository.withWriteLock((db) => {
      const target = db.studentPaymentRequests.find(
        (r) => r.requestId === paymentRequestId,
      );
      if (!target)
        throw appError(
          "Student payment request not found.",
          "RECORD_NOT_FOUND",
          404,
        );
      target.status = input.decision === "APPROVE" ? "Approved" : "Rejected";
      target.reviewedBy = actor.fullName;
      target.reviewedAt = new Date().toISOString();
      target.reviewNote = input.reviewNote?.trim() || undefined;
      if (createdPaymentId) target.paymentId = createdPaymentId;

      addAudit(
        db,
        actor,
        input.decision === "APPROVE"
          ? "STUDENT_PAYMENT_REQUEST_APPROVED"
          : "STUDENT_PAYMENT_REQUEST_REJECTED",
        "StudentPaymentRequest",
        paymentRequestId,
        requestId,
        { status: "Pending" },
        {
          status: target.status,
          paymentId: createdPaymentId,
          reviewNote: target.reviewNote,
        },
      );
      return target;
    });
  },

  // ======================= PUBLIC WEBSITE & ADMISSION INQUIRIES =======================
  getPublicWebsiteData(): PublicWebsitePayload {
    // Always read live institutional data for public visitors so Testing Mode _Demo never leaks publicly
    const db = mmsRepository.loadLive();
    return buildPublicWebsitePayload({
      systemSettings: db.systemSettings,
      websiteSettings: db.websiteSettings,
      courses: db.courses,
      batches: db.batches,
      subjects: db.subjects,
      testingMode: false,
      includeDefaultOffers: Boolean(db.systemSettings.demoMode),
    });
  },

  async submitPublicInquiry(input: {
    studentName: string;
    studentClass: string;
    phone: string;
    courseInterest?: string;
    batchInterest?: string;
    message?: string;
    companyTrap?: string;
  }): Promise<AdmissionInquiry> {
    const validated = validateAdmissionInquiryInput(input);
    if (!validated.valid || !validated.sanitized) {
      throw appError(
        validated.error || "Please check the inquiry form fields.",
        "VALIDATION_ERROR",
        400,
      );
    }
    const clean = validated.sanitized;

    return mmsRepository.withWriteLock((db) => {
      if (!Array.isArray(db.admissionInquiries)) db.admissionInquiries = [];
      const seq =
        db.admissionInquiries.reduce((max, item) => {
          const m = /^INQ-(\d+)$/.exec(item.inquiryId);
          return m ? Math.max(max, Number(m[1])) : max;
        }, 0) + 1;
      const nowIso = new Date().toISOString();
      const record: AdmissionInquiry = {
        inquiryId: `INQ-${String(seq).padStart(4, "0")}`,
        studentName: clean.studentName,
        studentClass: clean.studentClass,
        phone: clean.phone,
        courseInterest: clean.courseInterest,
        batchInterest: clean.batchInterest,
        message: clean.message,
        status: "New",
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.admissionInquiries.unshift(record);
      return record;
    });
  },

  getWebsiteSettings(): WebsiteSettings {
    const db = mmsRepository.load();
    return normalizeWebsiteSettings(db.websiteSettings, {
      includeDefaultOffers: Boolean(db.systemSettings.demoMode),
    });
  },

  async updateWebsiteSettings(
    actor: PublicUser,
    input: Partial<Omit<WebsiteSettings, "offers">> & {
      offers?: Array<
        Omit<AdmissionOffer, "offerId" | "createdAt"> & {
          offerId?: string;
          createdAt?: string;
        }
      >;
    },
    requestId: string,
  ): Promise<WebsiteSettings> {
    return mmsRepository.withWriteLock((db) => {
      const includeDefaultOffers = Boolean(db.systemSettings.demoMode);
      const prev = normalizeWebsiteSettings(db.websiteSettings, {
        includeDefaultOffers,
      });
      const nextOffers: AdmissionOffer[] = Array.isArray(input.offers)
        ? input.offers.map((o, idx) => ({
            offerId:
              (o.offerId || "").trim() ||
              `OFR-${String(idx + 1).padStart(3, "0")}-${Date.now().toString().slice(-3)}`,
            titleEn: String(o.titleEn || "").trim(),
            titleBn: String(o.titleBn || "").trim(),
            descriptionEn: String(o.descriptionEn || "").trim(),
            descriptionBn: String(o.descriptionBn || "").trim(),
            labelEn: o.labelEn ? String(o.labelEn).trim() : undefined,
            labelBn: o.labelBn ? String(o.labelBn).trim() : undefined,
            validUntil: o.validUntil ? String(o.validUntil).trim() : undefined,
            active: Boolean(o.active),
            createdAt: o.createdAt || new Date().toISOString(),
          }))
        : prev.offers;

      const updated = normalizeWebsiteSettings(
        {
          ...prev,
          ...(input.taglineEn !== undefined
            ? { taglineEn: input.taglineEn }
            : {}),
          ...(input.taglineBn !== undefined
            ? { taglineBn: input.taglineBn }
            : {}),
          ...(input.aboutEn !== undefined ? { aboutEn: input.aboutEn } : {}),
          ...(input.aboutBn !== undefined ? { aboutBn: input.aboutBn } : {}),
          ...(input.helplinePhone !== undefined
            ? { helplinePhone: input.helplinePhone }
            : {}),
          ...(input.secondaryPhone !== undefined
            ? { secondaryPhone: input.secondaryPhone }
            : {}),
          ...(input.whatsappNumber !== undefined
            ? { whatsappNumber: input.whatsappNumber }
            : {}),
          ...(input.email !== undefined ? { email: input.email } : {}),
          ...(input.addressEn !== undefined
            ? { addressEn: input.addressEn }
            : {}),
          ...(input.addressBn !== undefined
            ? { addressBn: input.addressBn }
            : {}),
          ...(input.officeHoursEn !== undefined
            ? { officeHoursEn: input.officeHoursEn }
            : {}),
          ...(input.officeHoursBn !== undefined
            ? { officeHoursBn: input.officeHoursBn }
            : {}),
          ...(input.noticeBannerEnabled !== undefined
            ? { noticeBannerEnabled: input.noticeBannerEnabled }
            : {}),
          ...(input.noticeBannerEn !== undefined
            ? { noticeBannerEn: input.noticeBannerEn }
            : {}),
          ...(input.noticeBannerBn !== undefined
            ? { noticeBannerBn: input.noticeBannerBn }
            : {}),
          offers: nextOffers,
          updatedAt: new Date().toISOString(),
        },
        { includeDefaultOffers },
      );

      db.websiteSettings = updated;
      addAudit(
        db,
        actor,
        "WEBSITE_SETTINGS_UPDATED",
        "WebsiteSettings",
        "PUBLIC_SITE",
        requestId,
        prev,
        updated,
      );
      return updated;
    });
  },

  listAdmissionInquiries(filters?: {
    status?: string;
    search?: string;
  }): AdmissionInquiry[] {
    const db = mmsRepository.load();
    const list = Array.isArray(db.admissionInquiries)
      ? db.admissionInquiries
      : [];
    const q = (filters?.search || "").trim().toLowerCase();
    return list
      .filter((item) => {
        if (
          filters?.status &&
          filters.status !== "ALL" &&
          item.status !== filters.status
        ) {
          return false;
        }
        if (q) {
          const hay = [
            item.inquiryId,
            item.studentName,
            item.studentClass,
            item.phone,
            item.courseInterest || "",
            item.batchInterest || "",
            item.message || "",
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async updateAdmissionInquiry(
    actor: PublicUser,
    inquiryId: string,
    input: { status?: AdmissionInquiryStatus; notes?: string },
    requestId: string,
  ): Promise<AdmissionInquiry> {
    return mmsRepository.withWriteLock((db) => {
      if (!Array.isArray(db.admissionInquiries)) db.admissionInquiries = [];
      const idx = db.admissionInquiries.findIndex(
        (i) => i.inquiryId === inquiryId,
      );
      if (idx === -1)
        throw appError("Admission inquiry not found.", "RECORD_NOT_FOUND", 404);
      const prev = { ...db.admissionInquiries[idx] };
      const updated: AdmissionInquiry = {
        ...prev,
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.notes !== undefined
          ? { notes: input.notes.trim() || undefined }
          : {}),
        updatedAt: new Date().toISOString(),
      };
      db.admissionInquiries[idx] = updated;
      addAudit(
        db,
        actor,
        "ADMISSION_INQUIRY_UPDATED",
        "AdmissionInquiry",
        inquiryId,
        requestId,
        prev,
        updated,
      );
      return updated;
    });
  },

  async deleteAdmissionInquiry(
    actor: PublicUser,
    inquiryId: string,
    requestId: string,
  ): Promise<{ deletedInquiryId: string; studentName: string }> {
    return mmsRepository.withWriteLock((db) => {
      if (!Array.isArray(db.admissionInquiries)) db.admissionInquiries = [];
      const idx = db.admissionInquiries.findIndex(
        (i) => i.inquiryId === inquiryId,
      );
      if (idx === -1)
        throw appError("Admission inquiry not found.", "RECORD_NOT_FOUND", 404);
      const [removed] = db.admissionInquiries.splice(idx, 1);
      addAudit(
        db,
        actor,
        "ADMISSION_INQUIRY_DELETED",
        "AdmissionInquiry",
        inquiryId,
        requestId,
        removed,
        undefined,
      );
      return {
        deletedInquiryId: removed.inquiryId,
        studentName: removed.studentName,
      };
    });
  },
};
