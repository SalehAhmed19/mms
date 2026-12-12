import type {
  AcademicSession,
  AdmissionInquiry,
  AttendanceEvent,
  AttendanceSession,
  AuditLog,
  Batch,
  CharityLedgerEntry,
  Course,
  DiscountRecord,
  Enrollment,
  ExpenseRecord,
  FeeObligation,
  FeeStructure,
  FinancialLedgerEntry,
  FineExemption,
  GoogleSyncLog,
  LateFineRecord,
  Payment,
  PaymentApplication,
  QRToken,
  RevenueAllocation,
  StaffMember,
  Student,
  Subject,
  SystemSettings,
  Teacher,
  TeacherAssignment,
  TeacherSalaryRecord,
  TeacherSettlement,
  UserRecord,
  WebsiteSettings,
} from "../types/mms";
import { normalizeExpenseRecord } from "./expenseAccounting";

export interface AppsScriptUrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  maskedUrl?: string;
  error?: string;
}

const APPS_SCRIPT_EXEC_PATH_RE =
  /^\/macros\/(?:u\/\d+\/)?s\/([A-Za-z0-9_-]{15,})\/exec$/;

/**
 * Strictly validates a Google Apps Script Web App deployment URL.
 * Blocks non-HTTPS schemes, non-script.google.com hosts, embedded credentials,
 * loopback/private IPs, /dev test URLs, and arbitrary query parameters.
 */
export function validateAppsScriptWebAppUrl(
  rawUrl: string,
): AppsScriptUrlValidationResult {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    return {
      valid: false,
      error: "Google Apps Script Web App URL is required.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error:
        "Invalid URL format. Paste the full https://script.google.com/macros/s/.../exec URL.",
    };
  }

  if (parsed.protocol !== "https:") {
    return { valid: false, error: "Web App URL must use HTTPS." };
  }
  if (parsed.username || parsed.password) {
    return {
      valid: false,
      error: "Web App URL must not contain embedded credentials.",
    };
  }
  if (parsed.hostname.toLowerCase() !== "script.google.com") {
    return {
      valid: false,
      error:
        "Only official Google Apps Script URLs (https://script.google.com/macros/s/.../exec) are allowed.",
    };
  }
  if (parsed.port && parsed.port !== "443") {
    return {
      valid: false,
      error: "Unexpected port in Google Apps Script URL.",
    };
  }
  if (parsed.search || parsed.hash) {
    return {
      valid: false,
      error: "Remove query strings or fragments from the Web App URL.",
    };
  }

  const match = APPS_SCRIPT_EXEC_PATH_RE.exec(parsed.pathname);
  if (!match) {
    return {
      valid: false,
      error:
        "URL must be a deployed Apps Script Web App endpoint ending with /exec (not /dev or /edit).",
    };
  }

  const deploymentId = match[1];
  const normalizedUrl = `https://script.google.com${parsed.pathname}`;
  const maskedId =
    deploymentId.length > 12
      ? `${deploymentId.slice(0, 6)}...${deploymentId.slice(-4)}`
      : `${deploymentId.slice(0, 4)}...`;

  return {
    valid: true,
    normalizedUrl,
    maskedUrl: `https://script.google.com/macros/s/${maskedId}/exec`,
  };
}

/**
 * Validates redirect targets returned by Google Apps Script Web App POST responses
 * (Google Apps Script issues 302 redirects to script.googleusercontent.com).
 */
export function isAllowedAppsScriptRedirectUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === "script.google.com" || host === "script.googleusercontent.com"
    );
  } catch {
    return false;
  }
}

/**
 * Ensures any spreadsheet or Drive backup URL rendered in UI links belongs strictly
 * to Google Docs or Google Drive over HTTPS.
 */
export function isSafeGoogleDriveUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "docs.google.com" || host === "drive.google.com";
  } catch {
    return false;
  }
}

/**
 * Splits a serialized JSON string into cell-safe chunks (<= 40,000 chars each,
 * safely under Google Sheets' 50,000-character cell limit) for serverless state storage.
 */
export function chunkString(
  text: string,
  maxChunkSize: number = 40000,
): string[] {
  if (!text) return [];
  const size = Math.max(1, Math.floor(maxChunkSize));
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += size) {
    chunks.push(text.slice(i, i + size));
  }
  return chunks;
}

export function reassembleChunks(chunks: string[]): string {
  return Array.isArray(chunks) ? chunks.join("") : "";
}

export interface SheetTablePayload {
  headers: string[];
  rows: Array<Array<string | number | boolean>>;
}

export interface WorkbookSnapshotPayload {
  generatedAt: string;
  institutionName: string;
  sheets: Record<string, SheetTablePayload>;
  totalRows: number;
}

export interface SnapshotSourceData {
  users: UserRecord[];
  students: Student[];
  teachers: Teacher[];
  staff: StaffMember[];
  courses: Course[];
  subjects: Subject[];
  academicSessions: AcademicSession[];
  batches: Batch[];
  enrollments: Enrollment[];
  teacherAssignments: TeacherAssignment[];
  feeStructures: FeeStructure[];
  feeObligations: FeeObligation[];
  discounts: DiscountRecord[];
  payments: Payment[];
  financialLedger: FinancialLedgerEntry[];
  lateFines: LateFineRecord[];
  paymentApplications: PaymentApplication[];
  fineExemptions: FineExemption[];
  revenueAllocations: RevenueAllocation[];
  teacherSettlements: TeacherSettlement[];
  teacherSalaries: TeacherSalaryRecord[];
  expenses?: ExpenseRecord[];
  charityLedger: CharityLedgerEntry[];
  qrTokens: QRToken[];
  attendanceSessions: AttendanceSession[];
  attendanceEvents: AttendanceEvent[];
  googleSyncLogs: GoogleSyncLog[];
  auditLogs: AuditLog[];
  systemSettings: SystemSettings;
  websiteSettings?: WebsiteSettings;
  admissionInquiries?: AdmissionInquiry[];
}

function cell(v: unknown): string | number | boolean {
  if (v === null || v === undefined) return "";
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/**
 * Builds a complete, credential-free workbook snapshot ready to push to the user's
 * Google Sheet via Apps Script. Explicitly omits password hashes and private URLs.
 */
export function buildWorkbookSnapshotPayload(
  data: SnapshotSourceData,
): WorkbookSnapshotPayload {
  const sheets: Record<string, SheetTablePayload> = {
    Users: {
      headers: [
        "userId",
        "email",
        "fullName",
        "role",
        "allowedTabs",
        "status",
        "preferredLanguage",
        "createdAt",
      ],
      rows: data.users.map((u) => [
        cell(u.userId),
        cell(u.email),
        cell(u.fullName),
        cell(u.role),
        cell(
          u.allowedTabs && u.allowedTabs.length > 0
            ? u.allowedTabs
            : "ROLE_DEFAULT",
        ),
        cell(u.status),
        cell(u.preferredLanguage),
        cell(u.createdAt),
      ]),
    },
    Students: {
      headers: [
        "studentId",
        "internalId",
        "fullName",
        "currentClass",
        "institution",
        "guardianName",
        "guardianPhone",
        "guardianWhatsapp",
        "admissionDate",
        "status",
        "monthlyFeeOverride",
        "discountType",
        "discountValue",
        "waiverAmount",
        "qrTokenId",
        "createdAt",
        "nickname",
        "nicknameEn",
      ],
      rows: data.students.map((s) => [
        cell(s.studentId),
        cell(s.internalId),
        cell(s.fullName),
        cell(s.currentClass),
        cell(s.institution),
        cell(s.guardianName),
        cell(s.guardianPhone),
        cell(s.guardianWhatsapp),
        cell(s.admissionDate),
        cell(s.status),
        cell(s.monthlyFeeOverride ?? 0),
        cell(s.discountType),
        cell(s.discountValue),
        cell(s.waiverAmount),
        cell(s.qrTokenId),
        cell(s.createdAt),
        cell(s.nickname),
        cell(s.nicknameEn),
      ]),
    },
    Teachers: {
      headers: [
        "teacherId",
        "internalId",
        "fullName",
        "phone",
        "email",
        "qualification",
        "compensationCategory",
        "fixedSalary",
        "revenueSharePercent",
        "status",
        "createdAt",
      ],
      rows: data.teachers.map((t) => [
        cell(t.teacherId),
        cell(t.internalId),
        cell(t.fullName),
        cell(t.phone),
        cell(t.email),
        cell(t.qualification),
        cell(t.compensationCategory),
        cell(t.fixedSalary),
        cell(t.revenueSharePercent),
        cell(t.status),
        cell(t.createdAt),
      ]),
    },
    Staff: {
      headers: [
        "staffId",
        "internalId",
        "fullName",
        "phone",
        "designation",
        "monthlySalary",
        "attendanceEligible",
        "status",
        "createdAt",
      ],
      rows: data.staff.map((st) => [
        cell(st.staffId),
        cell(st.internalId),
        cell(st.fullName),
        cell(st.phone),
        cell(st.designation),
        cell(st.monthlySalary),
        cell(st.attendanceEligible),
        cell(st.status),
        cell(st.createdAt),
      ]),
    },
    Courses: {
      headers: [
        "courseId",
        "name",
        "category",
        "academicLevel",
        "defaultFee",
        "teacherIds",
        "status",
        "createdAt",
      ],
      rows: data.courses.map((c) => [
        cell(c.courseId),
        cell(c.name),
        cell(c.category),
        cell(c.academicLevel),
        cell(c.defaultFee),
        cell(c.teacherIds),
        cell(c.status),
        cell(c.createdAt),
      ]),
    },
    Subjects: {
      headers: [
        "subjectId",
        "code",
        "name",
        "category",
        "defaultSubjectFee",
        "status",
      ],
      rows: data.subjects.map((sub) => [
        cell(sub.subjectId),
        cell(sub.code),
        cell(sub.name),
        cell(sub.category),
        cell(sub.defaultSubjectFee),
        cell(sub.status),
      ]),
    },
    AcademicSessions: {
      headers: [
        "sessionId",
        "name",
        "startDate",
        "endDate",
        "isCurrent",
        "status",
      ],
      rows: data.academicSessions.map((ses) => [
        cell(ses.sessionId),
        cell(ses.name),
        cell(ses.startDate),
        cell(ses.endDate),
        cell(ses.isCurrent),
        cell(ses.status),
      ]),
    },
    Batches: {
      headers: [
        "batchId",
        "name",
        "category",
        "sessionId",
        "courseId",
        "className",
        "schedule",
        "monthlyFee",
        "visibility",
        "revenueSharingEnabled",
        "revenueTeacherId",
        "customRevenueShareEnabled",
        "teacherSharePercent",
        "mentoriumSharePercent",
        "charitySharePercent",
        "teacherIds",
        "status",
      ],
      rows: data.batches.map((b) => [
        cell(b.batchId),
        cell(b.name),
        cell(b.category),
        cell(b.sessionId),
        cell(b.courseId),
        cell(b.className),
        cell(b.schedule),
        cell(b.monthlyFee),
        cell(b.visibility),
        cell(b.revenueSharingEnabled),
        cell(b.revenueTeacherId),
        cell(b.customRevenueShareEnabled),
        cell(b.teacherSharePercent),
        cell(b.mentoriumSharePercent),
        cell(b.charitySharePercent),
        cell(b.teacherIds),
        cell(b.status),
      ]),
    },
    Enrollments: {
      headers: [
        "enrollmentId",
        "studentId",
        "batchId",
        "sessionId",
        "enrolledAt",
        "status",
      ],
      rows: data.enrollments.map((e) => [
        cell(e.enrollmentId),
        cell(e.studentId),
        cell(e.batchId),
        cell(e.sessionId),
        cell(e.enrolledAt),
        cell(e.status),
      ]),
    },
    TeacherAssignments: {
      headers: [
        "assignmentId",
        "teacherId",
        "batchId",
        "subjectId",
        "revenueEligible",
        "teacherSharePercent",
        "effectiveDate",
        "status",
      ],
      rows: data.teacherAssignments.map((a) => [
        cell(a.assignmentId),
        cell(a.teacherId),
        cell(a.batchId),
        cell(a.subjectId),
        cell(a.revenueEligible),
        cell(a.teacherSharePercent),
        cell(a.effectiveDate),
        cell(a.status),
      ]),
    },
    FeeStructures: {
      headers: [
        "feeStructureId",
        "name",
        "feeType",
        "scope",
        "targetId",
        "amount",
        "description",
        "status",
        "createdAt",
      ],
      rows: data.feeStructures.map((f) => [
        cell(f.feeStructureId),
        cell(f.name),
        cell(f.feeType),
        cell(f.scope),
        cell(f.targetId),
        cell(f.amount),
        cell(f.description),
        cell(f.status),
        cell(f.createdAt),
      ]),
    },
    FeeObligations: {
      headers: [
        "obligationId",
        "studentId",
        "batchId",
        "billingMonth",
        "billingYear",
        "principalAmount",
        "discountAmount",
        "waiverAmount",
        "netPrincipal",
        "paidPrincipal",
        "paidFine",
        "dueDate",
        "originalFine",
        "approvedExemption",
        "finalFine",
        "totalOutstanding",
        "paymentStatus",
        "applicationStatus",
        "fineExemptionStatus",
        "updatedAt",
      ],
      rows: data.feeObligations.map((o) => [
        cell(o.obligationId),
        cell(o.studentId),
        cell(o.batchId),
        cell(o.billingMonth),
        cell(o.billingYear),
        cell(o.principalAmount),
        cell(o.discountAmount),
        cell(o.waiverAmount),
        cell(o.netPrincipal),
        cell(o.paidPrincipal),
        cell(o.paidFine),
        cell(o.dueDate),
        cell(o.originalFine),
        cell(o.approvedExemption),
        cell(o.finalFine),
        cell(o.totalOutstanding),
        cell(o.paymentStatus),
        cell(o.applicationStatus),
        cell(o.fineExemptionStatus),
        cell(o.updatedAt),
      ]),
    },
    Discounts: {
      headers: [
        "discountId",
        "studentId",
        "discountType",
        "discountValue",
        "reason",
        "effectiveDate",
        "approvedBy",
        "createdAt",
      ],
      rows: data.discounts.map((d) => [
        cell(d.discountId),
        cell(d.studentId),
        cell(d.discountType),
        cell(d.discountValue),
        cell(d.reason),
        cell(d.effectiveDate),
        cell(d.approvedBy),
        cell(d.createdAt),
      ]),
    },
    Payments: {
      headers: [
        "paymentId",
        "receiptNumber",
        "obligationId",
        "studentId",
        "billingMonth",
        "billingYear",
        "principalPaid",
        "finePaid",
        "totalAmount",
        "paymentDate",
        "paymentMethod",
        "receivedBy",
        "status",
        "createdAt",
      ],
      rows: data.payments.map((p) => [
        cell(p.paymentId),
        cell(p.receiptNumber),
        cell(p.obligationId),
        cell(p.studentId),
        cell(p.billingMonth),
        cell(p.billingYear),
        cell(p.principalPaid),
        cell(p.finePaid),
        cell(p.totalAmount),
        cell(p.paymentDate),
        cell(p.paymentMethod),
        cell(p.receivedBy),
        cell(p.status),
        cell(p.createdAt),
      ]),
    },
    FinancialLedger: {
      headers: [
        "ledgerId",
        "studentId",
        "obligationId",
        "paymentId",
        "entryType",
        "debit",
        "credit",
        "openingBalance",
        "closingBalance",
        "description",
        "referenceId",
        "actorId",
        "createdAt",
      ],
      rows: data.financialLedger.map((l) => [
        cell(l.ledgerId),
        cell(l.studentId),
        cell(l.obligationId),
        cell(l.paymentId),
        cell(l.entryType),
        cell(l.debit),
        cell(l.credit),
        cell(l.openingBalance),
        cell(l.closingBalance),
        cell(l.description),
        cell(l.referenceId),
        cell(l.actorId),
        cell(l.createdAt),
      ]),
    },
    LateFines: {
      headers: [
        "fineId",
        "studentId",
        "obligationId",
        "billingPeriod",
        "fineDate",
        "dailyRate",
        "chargeableDayCount",
        "calculatedAmount",
        "exemptedAmount",
        "finalAmount",
        "fineStatus",
        "calculationTimestamp",
      ],
      rows: data.lateFines.map((lf) => [
        cell(lf.fineId),
        cell(lf.studentId),
        cell(lf.obligationId),
        cell(lf.billingPeriod),
        cell(lf.fineDate),
        cell(lf.dailyRate),
        cell(lf.chargeableDayCount),
        cell(lf.calculatedAmount),
        cell(lf.exemptedAmount),
        cell(lf.finalAmount),
        cell(lf.fineStatus),
        cell(lf.calculationTimestamp),
      ]),
    },
    PaymentApplications: {
      headers: [
        "applicationId",
        "studentId",
        "obligationId",
        "billingMonth",
        "billingYear",
        "submitted",
        "submissionDate",
        "referenceNumber",
        "reason",
        "reviewStatus",
        "reviewedBy",
        "reviewDate",
      ],
      rows: data.paymentApplications.map((pa) => [
        cell(pa.applicationId),
        cell(pa.studentId),
        cell(pa.obligationId),
        cell(pa.billingMonth),
        cell(pa.billingYear),
        cell(pa.submitted),
        cell(pa.submissionDate),
        cell(pa.referenceNumber),
        cell(pa.reason),
        cell(pa.reviewStatus),
        cell(pa.reviewedBy),
        cell(pa.reviewDate),
      ]),
    },
    FineExemptions: {
      headers: [
        "exemptionId",
        "studentId",
        "obligationId",
        "applicationId",
        "exemptionType",
        "originalFineSnapshot",
        "exemptionAmount",
        "finalFineAfterExemption",
        "reason",
        "approvedBy",
        "approvedDate",
        "status",
      ],
      rows: data.fineExemptions.map((fe) => [
        cell(fe.exemptionId),
        cell(fe.studentId),
        cell(fe.obligationId),
        cell(fe.applicationId),
        cell(fe.exemptionType),
        cell(fe.originalFineSnapshot),
        cell(fe.exemptionAmount),
        cell(fe.finalFineAfterExemption),
        cell(fe.reason),
        cell(fe.approvedBy),
        cell(fe.approvedDate),
        cell(fe.status),
      ]),
    },
    RevenueAllocations: {
      headers: [
        "allocationId",
        "paymentId",
        "studentId",
        "batchId",
        "subjectId",
        "teacherId",
        "allocationPeriod",
        "eligibleRevenue",
        "teacherPercent",
        "mentoriumPercent",
        "charityPercent",
        "teacherShare",
        "mentoriumShare",
        "charityShare",
        "isReversal",
        "createdAt",
      ],
      rows: data.revenueAllocations.map((ra) => [
        cell(ra.allocationId),
        cell(ra.paymentId),
        cell(ra.studentId),
        cell(ra.batchId),
        cell(ra.subjectId),
        cell(ra.teacherId),
        cell(ra.allocationPeriod),
        cell(ra.eligibleRevenue),
        cell(ra.teacherPercent),
        cell(ra.mentoriumPercent),
        cell(ra.charityPercent),
        cell(ra.teacherShare),
        cell(ra.mentoriumShare),
        cell(ra.charityShare),
        cell(ra.isReversal),
        cell(ra.createdAt),
      ]),
    },
    TeacherSettlements: {
      headers: [
        "settlementId",
        "receiptNumber",
        "teacherId",
        "period",
        "eligibleCollectedRevenue",
        "teacherShare",
        "paidAmount",
        "currentPayable",
        "settlementDate",
        "status",
        "processedBy",
      ],
      rows: data.teacherSettlements.map((ts) => [
        cell(ts.settlementId),
        cell(ts.receiptNumber),
        cell(ts.teacherId),
        cell(ts.period),
        cell(ts.eligibleCollectedRevenue),
        cell(ts.teacherShare),
        cell(ts.paidAmount),
        cell(ts.currentPayable),
        cell(ts.settlementDate),
        cell(ts.status),
        cell(ts.processedBy),
      ]),
    },
    TeacherSalaries: {
      headers: [
        "salaryId",
        "receiptNumber",
        "teacherId",
        "period",
        "baseSalary",
        "paidAmount",
        "outstandingAmount",
        "paymentDate",
        "status",
        "processedBy",
      ],
      rows: data.teacherSalaries.map((sal) => [
        cell(sal.salaryId),
        cell(sal.receiptNumber),
        cell(sal.teacherId),
        cell(sal.period),
        cell(sal.baseSalary),
        cell(sal.paidAmount),
        cell(sal.outstandingAmount),
        cell(sal.paymentDate),
        cell(sal.status),
        cell(sal.processedBy),
      ]),
    },
    CharityLedger: {
      headers: [
        "charityId",
        "entryType",
        "sourcePaymentId",
        "amount",
        "balanceAfter",
        "beneficiary",
        "purpose",
        "date",
        "recordedBy",
        "createdAt",
      ],
      rows: data.charityLedger.map((c) => [
        cell(c.charityId),
        cell(c.entryType),
        cell(c.sourcePaymentId),
        cell(c.amount),
        cell(c.balanceAfter),
        cell(c.beneficiary),
        cell(c.purpose),
        cell(c.date),
        cell(c.recordedBy),
        cell(c.createdAt),
      ]),
    },
    Expenses: {
      headers: [
        "expenseId",
        "title",
        "category",
        "amount",
        "paidAmount",
        "dueAmount",
        "paymentStatus",
        "expenseDate",
        "lastPaymentDate",
        "billingMonth",
        "billingYear",
        "paymentMethod",
        "paidTo",
        "referenceNo",
        "notes",
        "recordedBy",
        "updatedAt",
      ],
      rows: (data.expenses || []).map((raw) => {
        const e = normalizeExpenseRecord(raw);
        return [
          cell(e.expenseId),
          cell(e.title),
          cell(e.category),
          cell(e.amount),
          cell(e.paidAmount),
          cell(e.dueAmount),
          cell(e.paymentStatus),
          cell(e.expenseDate),
          cell(e.lastPaymentDate),
          cell(e.billingMonth),
          cell(e.billingYear),
          cell(e.paymentMethod),
          cell(e.paidTo),
          cell(e.referenceNo),
          cell(e.notes),
          cell(e.recordedBy),
          cell(e.updatedAt),
        ];
      }),
    },
    QRTokens: {
      headers: [
        "qrTokenId",
        "personId",
        "personType",
        "status",
        "issuedAt",
        "revokedAt",
      ],
      rows: data.qrTokens.map((q) => [
        cell(q.qrTokenId),
        cell(q.personId),
        cell(q.personType),
        cell(q.status),
        cell(q.issuedAt),
        cell(q.revokedAt),
      ]),
    },
    AttendanceSessions: {
      headers: [
        "attendanceId",
        "personId",
        "personName",
        "personType",
        "date",
        "entryTimestamp",
        "exitTimestamp",
        "durationMinutes",
        "status",
        "entryOperatorId",
        "exitOperatorId",
        "qrTokenId",
      ],
      rows: data.attendanceSessions.map((a) => [
        cell(a.attendanceId),
        cell(a.personId),
        cell(a.personName),
        cell(a.personType),
        cell(a.date),
        cell(a.entryTimestamp),
        cell(a.exitTimestamp),
        cell(a.durationMinutes),
        cell(a.status),
        cell(a.entryOperatorId),
        cell(a.exitOperatorId),
        cell(a.qrTokenId),
      ]),
    },
    AttendanceEvents: {
      headers: [
        "attendanceEventId",
        "attendanceId",
        "personId",
        "personType",
        "qrTokenId",
        "eventType",
        "eventTimestamp",
        "operatorId",
        "status",
      ],
      rows: data.attendanceEvents.map((ae) => [
        cell(ae.attendanceEventId),
        cell(ae.attendanceId),
        cell(ae.personId),
        cell(ae.personType),
        cell(ae.qrTokenId),
        cell(ae.eventType),
        cell(ae.eventTimestamp),
        cell(ae.operatorId),
        cell(ae.status),
      ]),
    },
    AuditLogs: {
      headers: [
        "auditId",
        "userId",
        "userRole",
        "actionType",
        "affectedEntity",
        "affectedRecordId",
        "timestamp",
        "requestId",
      ],
      rows: data.auditLogs
        .slice(0, 300)
        .map((al) => [
          cell(al.auditId),
          cell(al.userId),
          cell(al.userRole),
          cell(al.actionType),
          cell(al.affectedEntity),
          cell(al.affectedRecordId),
          cell(al.timestamp),
          cell(al.requestId),
        ]),
    },
    SystemSettings: {
      headers: ["settingKey", "settingValue", "updatedAt"],
      rows: [
        [
          "institutionNameEn",
          data.systemSettings.institutionNameEn,
          new Date().toISOString(),
        ],
        [
          "institutionNameBn",
          data.systemSettings.institutionNameBn,
          new Date().toISOString(),
        ],
        ["currency", data.systemSettings.currency, new Date().toISOString()],
        ["timezone", data.systemSettings.timezone, new Date().toISOString()],
        [
          "paymentWindow",
          `${data.systemSettings.paymentWindowStartDay}-${data.systemSettings.paymentWindowEndDay}`,
          new Date().toISOString(),
        ],
        [
          "dailyLateFineBdt",
          data.systemSettings.dailyLateFineBdt,
          new Date().toISOString(),
        ],
        [
          "revenueShareSplit",
          `${data.systemSettings.revenueShareTeacherPct}:${data.systemSettings.revenueShareMentoriumPct}:${data.systemSettings.revenueShareCharityPct}`,
          new Date().toISOString(),
        ],
      ],
    },
    AdmissionInquiries: {
      headers: [
        "inquiryId",
        "studentName",
        "studentClass",
        "phone",
        "courseInterest",
        "batchInterest",
        "message",
        "status",
        "notes",
        "createdAt",
        "updatedAt",
      ],
      rows: (data.admissionInquiries || []).map((inq) => [
        cell(inq.inquiryId),
        cell(inq.studentName),
        cell(inq.studentClass),
        cell(inq.phone),
        cell(inq.courseInterest),
        cell(inq.batchInterest),
        cell(inq.message),
        cell(inq.status),
        cell(inq.notes),
        cell(inq.createdAt),
        cell(inq.updatedAt),
      ]),
    },
    ...(data.websiteSettings
      ? {
          WebsiteSettings: {
            headers: ["field", "value"],
            rows: [
              ["helplinePhone", cell(data.websiteSettings.helplinePhone)],
              ["secondaryPhone", cell(data.websiteSettings.secondaryPhone)],
              ["whatsappNumber", cell(data.websiteSettings.whatsappNumber)],
              ["email", cell(data.websiteSettings.email)],
              ["addressBn", cell(data.websiteSettings.addressBn)],
              ["addressEn", cell(data.websiteSettings.addressEn)],
              ["officeHoursBn", cell(data.websiteSettings.officeHoursBn)],
              ["officeHoursEn", cell(data.websiteSettings.officeHoursEn)],
              [
                "noticeBannerEnabled",
                cell(data.websiteSettings.noticeBannerEnabled),
              ],
              ["noticeBannerBn", cell(data.websiteSettings.noticeBannerBn)],
              ["noticeBannerEn", cell(data.websiteSettings.noticeBannerEn)],
              ["offersCount", cell((data.websiteSettings.offers || []).length)],
            ],
          },
        }
      : {}),
  };

  const totalRows = Object.values(sheets).reduce(
    (sum, s) => sum + s.rows.length,
    0,
  );
  return {
    generatedAt: new Date().toISOString(),
    institutionName: data.systemSettings.institutionNameEn,
    sheets,
    totalRows,
  };
}

/**
 * Computes the minimal subset of Google Sheet tabs that actually changed between
 * two workbook snapshots, keeping per-mutation live Google Sheet sync fast (~1s)
 * and 100% compatible with existing deployed Apps Script sync.snapshot handlers.
 */
export function diffChangedWorkbookSheets(
  before: WorkbookSnapshotPayload,
  after: WorkbookSnapshotPayload,
): WorkbookSnapshotPayload {
  const changedSheets: Record<string, SheetTablePayload> = {};
  let totalRows = 0;

  for (const [sheetName, afterTable] of Object.entries(after.sheets)) {
    const beforeTable = before.sheets[sheetName];
    let isChanged = false;
    if (!beforeTable) {
      isChanged = true;
    } else if (sheetName === "SystemSettings") {
      // Ignore generated timestamp column (index 2) when comparing SystemSettings rows
      const beforePairs = beforeTable.rows.map((r) => [r[0], r[1]]);
      const afterPairs = afterTable.rows.map((r) => [r[0], r[1]]);
      isChanged = JSON.stringify(beforePairs) !== JSON.stringify(afterPairs);
    } else {
      isChanged = JSON.stringify(beforeTable) !== JSON.stringify(afterTable);
    }

    if (isChanged) {
      changedSheets[sheetName] = afterTable;
      totalRows += afterTable.rows.length;
    }
  }

  return {
    generatedAt: after.generatedAt,
    institutionName: after.institutionName,
    sheets: changedSheets,
    totalRows,
  };
}
