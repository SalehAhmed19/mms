export type UserRole =
  | "SUPER_ADMIN"
  | "ADMIN"
  | "ATTENDANCE_OPERATOR"
  | "STUDENT";

export type Permission =
  | "dashboard.view"
  | "students.read"
  | "students.write"
  | "teachers.read"
  | "teachers.write"
  | "staff.read"
  | "staff.write"
  | "academics.read"
  | "academics.write"
  | "batches.private"
  | "finance.read"
  | "finance.write"
  | "expenses.read"
  | "expenses.write"
  | "payments.collect"
  | "payments.reverse"
  | "fines.manage"
  | "applications.review"
  | "exemptions.approve"
  | "revenue.manage"
  | "settlements.manage"
  | "charity.manage"
  | "attendance.scan"
  | "attendance.read"
  | "attendance.correct"
  | "communication.manage"
  | "reports.academic"
  | "reports.financial"
  | "reports.attendance"
  | "users.manage"
  | "roles.view"
  | "audit.read"
  | "sheets.manage"
  | "settings.manage"
  | "backups.manage"
  | "student.portal";

export interface ApiMeta {
  requestId: string;
  timestamp: string;
  demoData?: boolean;
  testingMode?: boolean;
  stateVersion?: number;
}

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data?: T;
  error?: {
    code:
      | "AUTH_REQUIRED"
      | "ACCESS_DENIED"
      | "VALIDATION_ERROR"
      | "RECORD_NOT_FOUND"
      | "DUPLICATE_RECORD"
      | "CONFLICT_ERROR"
      | "RATE_LIMITED"
      | "QUOTA_EXCEEDED"
      | "STORAGE_ERROR"
      | "INTERNAL_ERROR";
    details?: ApiErrorDetail[];
  };
  meta: ApiMeta;
}

export interface UserRecord {
  userId: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: "Active" | "Inactive";
  passwordHash: string;
  passwordSalt: string;
  preferredLanguage: "en" | "bn";
  /** Optional Super-Admin-assigned subset of MMS navigation tab IDs for non-SUPER_ADMIN users */
  allowedTabs?: string[];
  createdAt: string;
  lastLoginAt?: string;
}

export type PublicUser = Omit<UserRecord, "passwordHash" | "passwordSalt"> & {
  permissions: Permission[];
  studentId?: string;
};

export type StudentStatus =
  | "Active"
  | "Inactive"
  | "Suspended"
  | "Completed"
  | "Withdrawn";
export type EnrollmentMode = "COMPLETE_BATCH" | "SUBJECT_WISE";

export interface Student {
  internalId: string;
  studentId: string; // Permanent MIE-S001
  fullName: string;
  nickname?: string; // বাসায় ডাকা নাম (বাংলা) — guardian SMS-এ এটাই ব্যবহার হয়
  nicknameEn?: string; // English nickname — ESP32 LCD display-তে এটাই দেখায় (LCD বাংলা পারে না)
  dateOfBirth: string;
  gender?: "Male" | "Female" | "Other";
  bloodGroup?: string;
  presentAddress: string;
  permanentAddress?: string;
  institution: string;
  academicLevel: string;
  currentClass: string;
  sessionId: string;
  academicGroup: "Science" | "Commerce" | "Humanities" | "General";
  courseIds: string[];
  subjectIds: string[];
  batchIds: string[];
  guardianName: string;
  guardianRelationship: string;
  guardianPhone: string;
  guardianSecondaryPhone?: string;
  guardianWhatsapp: string;
  emergencyContact?: string;
  admissionDate: string;
  status: StudentStatus;
  feeStructureId?: string;
  enrollmentMode?: EnrollmentMode;
  monthlyFeeOverride?: number;
  discountType?: "NONE" | "FIXED" | "PERCENTAGE";
  discountValue?: number;
  waiverAmount?: number;
  scholarshipInfo?: string;
  remarks?: string;
  qrTokenId?: string;
  createdAt: string;
  updatedAt: string;
}

export type CompensationCategory = "FIXED_SALARY" | "REVENUE_SHARING";

export type TeacherStatus =
  | "Active"
  | "Inactive"
  | "Suspended"
  | "Resigned"
  | "Archived";

export interface Teacher {
  internalId: string;
  teacherId: string; // Permanent MIE-T001
  fullName: string;
  dateOfBirth?: string;
  phone: string;
  whatsapp: string;
  email?: string;
  address?: string;
  qualification: string;
  specialization: string;
  subjectIds: string[];
  courseIds?: string[];
  batchIds: string[];
  joiningDate: string;
  status: TeacherStatus;
  compensationCategory: CompensationCategory;
  fixedSalary: number;
  revenueSharePercent: number; // Default 66 for revenue-sharing
  mentoriumSharePercent: number; // Default 33
  charitySharePercent: number; // Default 1
  effectiveDate: string;
  remarks?: string;
  qrTokenId?: string;
  createdAt: string;
  updatedAt: string;
}

export type StaffStatus = "Active" | "Inactive" | "Suspended" | "Resigned";

export interface StaffMember {
  internalId: string;
  staffId: string; // MIE-ST001
  fullName: string;
  phone: string;
  designation: string;
  joiningDate: string;
  status: StaffStatus;
  monthlySalary: number;
  attendanceEligible: boolean;
  qrTokenId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AcademicSession {
  sessionId: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  status: "Active" | "Closed";
}

export interface Course {
  courseId: string;
  name: string;
  category: string;
  academicLevel: string;
  defaultFee: number;
  subjectIds: string[];
  teacherIds?: string[];
  description?: string;
  status: "Active" | "Inactive";
  createdAt: string;
}

export interface Subject {
  subjectId: string;
  code: string;
  name: string;
  className?: string;
  category: string;
  academicLevels: string[];
  courseIds: string[];
  defaultSubjectFee: number;
  status: "Active" | "Inactive";
}

export type BatchCategory =
  | "Regular Batch"
  | "Specialized Batch"
  | "Subject-Specific Batch"
  | "Examination Preparation Batch"
  | "Private Batch"
  | "Custom Batch";

export type FeeType =
  | "FLAT_MONTHLY"
  | "PER_SUBJECT"
  | "BATCH_BASED"
  | "COURSE_BASED"
  | "CUSTOM"
  | "ONE_TIME";

export interface BatchSubjectConfig {
  subjectId: string;
  teacherId?: string;
  monthlyFee?: number;
}

export interface Batch {
  batchId: string;
  name: string;
  category: BatchCategory;
  sessionId: string;
  courseId: string;
  className: string;
  subjectIds: string[];
  subjectConfigs?: BatchSubjectConfig[];
  teacherIds: string[];
  schedule: string;
  startDate: string;
  endDate?: string;
  feeType: FeeType;
  monthlyFee: number;
  visibility: "PUBLIC" | "PRIVATE";
  revenueSharingEnabled: boolean;
  revenueTeacherId?: string;
  customRevenueShareEnabled?: boolean;
  teacherSharePercent?: number;
  mentoriumSharePercent?: number;
  charitySharePercent?: number;
  status: "Active" | "Inactive" | "Completed";
  createdAt: string;
}

export interface Enrollment {
  enrollmentId: string;
  studentId: string;
  batchId: string;
  sessionId: string;
  enrollmentMode?: EnrollmentMode;
  subjectIds?: string[];
  monthlyFee?: number;
  customFeeAmount?: number;
  enrolledAt: string;
  removedAt?: string;
  transferredFromBatchId?: string;
  status: "Active" | "Transferred" | "Removed" | "Completed";
}

export interface TeacherAssignment {
  assignmentId: string;
  teacherId: string;
  batchId: string;
  subjectId?: string;
  revenueEligible: boolean;
  teacherSharePercent: number; // Default 66
  mentoriumSharePercent: number; // Default 33
  charitySharePercent: number; // Default 1
  effectiveDate: string;
  status: "Active" | "Ended";
}

export interface FeeStructure {
  feeStructureId: string;
  name: string;
  feeType: FeeType;
  scope: "STUDENT" | "BATCH" | "SUBJECT" | "COURSE" | "SESSION";
  targetId?: string;
  amount: number;
  description?: string;
  status: "Active" | "Inactive";
  createdAt: string;
}

export interface DiscountRecord {
  discountId: string;
  studentId: string;
  feeType: string;
  discountType:
    | "FIXED"
    | "PERCENTAGE"
    | "FULL_WAIVER"
    | "PARTIAL_WAIVER"
    | "SCHOLARSHIP";
  discountValue: number;
  reason: string;
  effectiveDate: string;
  expiryDate?: string;
  approvedBy: string;
  createdAt: string;
}

export type PaymentStatus =
  | "Paid"
  | "Partial"
  | "Unpaid"
  | "Overdue"
  | "Waived"
  | "Refunded";
export type ApplicationStatus =
  | "Not Submitted"
  | "Submitted"
  | "Under Review"
  | "Approved"
  | "Rejected";
export type FineExemptionStatus =
  | "Not Applicable"
  | "Pending"
  | "Approved"
  | "Rejected";
export type BillingScheduleMode = "POSTPAID_NEXT_MONTH" | "PREPAID_SAME_MONTH";

export interface FeeObligation {
  obligationId: string;
  studentId: string;
  batchId?: string;
  billingMonth: number; // 1-12
  billingYear: number;
  principalAmount: number;
  discountAmount: number;
  waiverAmount: number;
  netPrincipal: number;
  paidPrincipal: number;
  paidFine: number;
  outstandingPrincipal: number;
  paymentWindowStart: string; // Postpaid (<=2026): next month 01; Same-month (>=2027): billing month 05
  dueDate: string; // Postpaid (<=2026): next month 10; Same-month (>=2027): billing month 15
  chargeableLateDays: number;
  originalFine: number;
  approvedExemption: number;
  finalFine: number;
  fineProvisional: boolean;
  totalOutstanding: number;
  paymentStatus: PaymentStatus;
  applicationSubmitted: boolean;
  applicationStatus: ApplicationStatus;
  fineExemptionStatus: FineExemptionStatus;
  principalCompletedDate?: string; // YYYY-MM-DD (Asia/Dhaka)
  lastFineCalculatedDate?: string; // YYYY-MM-DD (Asia/Dhaka)
  createdAt: string;
  updatedAt: string;
}

export type PaymentMethod =
  | "Cash"
  | "Bank Transfer"
  | "Mobile Financial Services"
  | "Other";

export interface Payment {
  paymentId: string;
  receiptNumber?: string;
  idempotencyKey?: string;
  obligationId: string;
  studentId: string;
  batchId?: string;
  billingMonth: number;
  billingYear: number;
  principalPaid: number;
  finePaid: number;
  totalAmount: number;
  paymentDate: string; // YYYY-MM-DD (Asia/Dhaka)
  paymentMethod: PaymentMethod;
  referenceNo?: string;
  receivedBy: string;
  remarks?: string;
  status: "Completed" | "Reversed";
  reversedByPaymentId?: string;
  reversalReason?: string;
  createdAt: string;
}

export interface FinancialLedgerEntry {
  ledgerId: string;
  studentId: string;
  obligationId?: string;
  paymentId?: string;
  entryType:
    | "MONTHLY_FEE"
    | "DISCOUNT"
    | "WAIVER"
    | "PAYMENT"
    | "LATE_FINE"
    | "FINE_EXEMPTION"
    | "REFUND"
    | "REVERSAL"
    | "ADJUSTMENT";
  debit: number;
  credit: number;
  openingBalance: number;
  closingBalance: number;
  description: string;
  referenceId: string;
  actorId: string;
  createdAt: string;
}

export interface LateFineRecord {
  fineId: string;
  studentId: string;
  obligationId: string;
  billingPeriod: string; // YYYY-MM
  fineDate: string; // YYYY-MM-DD (unique per obligationId + fineDate)
  dailyRate: number; // 50
  chargeableDayCount: number;
  calculatedAmount: number;
  exemptedAmount: number;
  finalAmount: number;
  fineStatus:
    | "Applicable"
    | "Provisional"
    | "Exempted"
    | "Partially Exempted"
    | "Paid"
    | "Adjusted";
  administrativeDecision?: string;
  decisionTimestamp?: string;
  administratorId?: string;
  remarks?: string;
  calculationTimestamp: string;
}

export interface PaymentApplication {
  applicationId: string;
  studentId: string;
  obligationId: string;
  billingMonth: number;
  billingYear: number;
  submitted: boolean;
  submissionDate: string;
  referenceNumber?: string;
  documentName?: string;
  reason: string;
  reviewStatus: ApplicationStatus;
  reviewedBy?: string;
  reviewDate?: string;
  adminComments?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FineExemption {
  exemptionId: string;
  studentId: string;
  obligationId: string;
  applicationId?: string;
  exemptionType: "FULL" | "PARTIAL";
  originalFineSnapshot: number;
  exemptionAmount: number;
  finalFineAfterExemption: number;
  approvedPeriod?: string;
  reason: string;
  approvedBy: string;
  approvedDate: string;
  status: "Approved" | "Rejected" | "Reversed";
  reversedBy?: string;
  reversalReason?: string;
  createdAt: string;
}

export interface RevenueAllocation {
  allocationId: string;
  paymentId: string;
  studentId: string;
  enrollmentId?: string;
  batchId: string;
  subjectId?: string;
  teacherId: string;
  allocationPeriod: string; // YYYY-MM
  eligibleRevenue: number;
  teacherPercent: number; // 66
  mentoriumPercent: number; // 33
  charityPercent: number; // 1
  teacherShare: number;
  mentoriumShare: number;
  charityShare: number;
  isReversal: boolean;
  reversesAllocationId?: string;
  createdAt: string;
}

export type SettlementStatus =
  | "Pending"
  | "Partially Settled"
  | "Settled"
  | "Adjusted"
  | "Reversed";

/**
 * One partial/full withdrawal (installment) against a teacher settlement or
 * fixed-salary record. Teachers often take their pay in parts (e.g. ৳200/400/500
 * at a time); every installment is kept here so the full history survives.
 * Optional on the parent record: records created before this field existed
 * simply have no `payments` array and still load normally.
 */
export interface TeacherPaymentEntry {
  paymentId: string;
  date: string; // YYYY-MM-DD (Asia/Dhaka)
  amount: number;
  paymentMethod?: PaymentMethod;
  referenceNo?: string;
  note?: string;
  /** Outstanding balance remaining right after this installment */
  balanceAfter: number;
  processedBy: string;
  recordedAt: string; // ISO timestamp
}

export interface TeacherSettlement {
  settlementId: string;
  receiptNumber?: string;
  teacherId: string;
  period: string; // YYYY-MM
  batchIds: string[];
  eligibleCollectedRevenue: number;
  teacherShare: number;
  previousOutstanding: number;
  paidAmount: number;
  lastPaymentAmount?: number;
  currentPayable: number;
  settlementDate?: string;
  paymentMethod?: PaymentMethod;
  referenceNo?: string;
  status: SettlementStatus;
  /** Installment history — one entry per partial/full withdrawal */
  payments?: TeacherPaymentEntry[];
  remarks?: string;
  processedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface TeacherSalaryRecord {
  salaryId: string;
  receiptNumber?: string;
  teacherId: string;
  period: string; // YYYY-MM
  baseSalary: number;
  paidAmount: number;
  lastPaymentAmount?: number;
  outstandingAmount: number;
  paymentDate?: string;
  paymentMethod?: PaymentMethod;
  referenceNo?: string;
  status: "Paid" | "Partial" | "Pending";
  /** Installment history — one entry per partial/full withdrawal */
  payments?: TeacherPaymentEntry[];
  processedBy: string;
  createdAt: string;
}

export interface CharityLedgerEntry {
  charityId: string;
  entryType: "ALLOCATION" | "DISBURSEMENT" | "REVERSAL";
  sourcePaymentId?: string;
  sourceAllocationId?: string;
  amount: number; // positive for allocation, negative for disbursement/reversal
  balanceAfter: number;
  beneficiary?: string;
  purpose: string;
  date: string;
  recordedBy: string;
  createdAt: string;
}

export type ExpenseCategory =
  | "Rent"
  | "Utilities"
  | "Internet"
  | "Printing & Stationery"
  | "Marketing"
  | "Maintenance"
  | "Staff Welfare"
  | "Equipment"
  | "Other";

export type ExpensePaymentStatus = "Paid" | "Partial" | "Unpaid";

export interface ExpensePaymentEntry {
  paymentId: string;
  amount: number;
  paymentDate: string; // YYYY-MM-DD (Asia/Dhaka)
  paymentMethod: PaymentMethod;
  referenceNo?: string;
  notes?: string;
  recordedBy: string;
  recordedAt: string;
}

export interface ExpenseRecord {
  expenseId: string;
  title: string;
  category: ExpenseCategory;
  /** Total billed / incurred expense amount (BDT) */
  amount: number;
  /** Cash paid so far toward this expense (defaults to amount for legacy records) */
  paidAmount?: number;
  /** Remaining payable vendor due = max(0, amount - paidAmount) */
  dueAmount?: number;
  /** Derived status: Paid | Partial | Unpaid */
  paymentStatus?: ExpensePaymentStatus;
  /** Date of the most recent payment / due settlement */
  lastPaymentDate?: string;
  /** History of initial payment and subsequent due-settlement installments */
  paymentHistory?: ExpensePaymentEntry[];
  expenseDate: string; // YYYY-MM-DD (Asia/Dhaka)
  billingMonth: number; // 1-12
  billingYear: number;
  paymentMethod: PaymentMethod;
  paidTo?: string;
  referenceNo?: string;
  notes?: string;
  recordedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface QRToken {
  qrTokenId: string;
  tokenValue: string; // Opaque random token, zero PII
  personId: string; // MIE-S001, MIE-T001, MIE-ST001
  personType: "STUDENT" | "TEACHER" | "STAFF";
  status: "Active" | "Revoked";
  issuedAt: string;
  revokedAt?: string;
  issuedBy: string;
}

export type AttendanceStatus =
  | "Present"
  | "Absent"
  | "Late"
  | "Left Early"
  | "Incomplete Session"
  | "Excused";

export type ScanMethod = "QR" | "NFC" | "MANUAL";
export type NfcCardType = "MIFARE_CLASSIC_1K" | "NTAG" | "USB_RFID" | "OTHER";

export interface NfcCardBinding {
  nfcCardId: string;
  cardUid: string; // Normalized hardware UID (e.g. 04:A1:2B:3C)
  tokenValue: string; // Linked opaque QR/NFC token value (zero PII)
  personId: string;
  personName: string;
  personType: "STUDENT" | "TEACHER" | "STAFF";
  cardType: NfcCardType;
  writeVerified: boolean; // True when NDEF token was written to chip
  status: "Active" | "Revoked";
  label?: string;
  linkedAt: string;
  linkedBy: string;
  revokedAt?: string;
}

export interface NfcPairingRequest {
  pairingId: string;
  personId: string;
  personName: string;
  personType: "STUDENT" | "TEACHER" | "STAFF";
  subtitle?: string;
  tokenValue: string;
  requestedBy: string;
  requestedByName: string;
  status: "WAITING" | "COMPLETED" | "CANCELLED" | "EXPIRED";
  createdAt: string;
  expiresAt: string;
  completedAt?: string;
  completedCardUid?: string;
  completedWriteVerified?: boolean;
  note?: string;
}

export interface AttendanceSession {
  attendanceId: string;
  personId: string;
  personName: string;
  personType: "STUDENT" | "TEACHER" | "STAFF";
  batchId?: string;
  date: string; // YYYY-MM-DD (Asia/Dhaka)
  entryTimestamp?: string;
  exitTimestamp?: string;
  entryMethod?: ScanMethod;
  exitMethod?: ScanMethod;
  durationMinutes?: number;
  status: AttendanceStatus;
  entryOperatorId?: string;
  exitOperatorId?: string;
  qrTokenId: string;
  correctionReason?: string;
  correctedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceEvent {
  attendanceEventId: string;
  attendanceId: string;
  personId: string;
  personType: "STUDENT" | "TEACHER" | "STAFF";
  qrTokenId: string;
  eventType: "ENTRY" | "EXIT";
  scanMethod?: ScanMethod;
  nfcCardUid?: string;
  eventTimestamp: string;
  operatorId: string;
  deviceReference: string;
  status: "Recorded" | "Corrected";
  createdAt: string;
}

export type SyncStatus =
  | "Pending"
  | "Processing"
  | "Synced"
  | "Failed"
  | "Retry Scheduled";

export interface GoogleSyncLog {
  syncLogId: string;
  sourceRecordId: string;
  destination:
    | "StudentAttendance"
    | "TeacherAttendance"
    | "StaffAttendance"
    | "AttendanceEvents"
    | "FinancialLedger"
    | "FullWorkbook"
    | "DriveBackup";
  operationType: "CREATE" | "UPDATE";
  status: SyncStatus;
  attemptCount: number;
  lastAttemptAt?: string;
  errorCode?: string;
  errorMessage?: string;
  payloadSummary: string;
  createdAt: string;
}

export interface AuditLog {
  auditId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  actionType: string;
  affectedEntity: string;
  affectedRecordId: string;
  previousValue?: unknown;
  updatedValue?: unknown;
  timestamp: string;
  requestId: string;
  metadata?: Record<string, unknown>;
}

export interface BackupRecord {
  backupId: string;
  timestamp: string;
  source: string;
  fileName: string;
  recordCount: number;
  status: "Verified" | "Created" | "Failed";
  verificationResult: string;
  createdBy: string;
  externalUrl?: string;
}

export interface SystemSettings {
  institutionNameEn: string;
  institutionNameBn: string;
  currency: "BDT";
  currencySymbol: "৳";
  timezone: "Asia/Dhaka";
  defaultLanguage: "en" | "bn";
  paymentWindowStartDay: number; // 5 (Same-month starting Jan 2027)
  paymentWindowEndDay: number; // 15 (Same-month starting Jan 2027)
  lateFineStartDay: number; // 16 (Same-month starting Jan 2027)
  postpaidPaymentWindowStartDay?: number; // 1 (Postpaid through 2026 — next month)
  postpaidPaymentWindowEndDay?: number; // 10 (Postpaid through 2026 — next month)
  postpaidLateFineStartDay?: number; // 11 (Postpaid through 2026 — next month)
  prepaidTransitionYear?: number; // 2027 (Auto-switches from Jan 2027)
  dailyLateFineBdt: number; // 50
  revenueShareTeacherPct: number; // 66
  revenueShareMentoriumPct: number; // 33
  revenueShareCharityPct: number; // 1
  ownerTeacherId?: string;
  googleSheetsConnected: boolean;
  googleIntegrationMode:
    | "LOCAL_STORAGE_ADAPTER"
    | "APPS_SCRIPT_HTML_SERVICE"
    | "APPS_SCRIPT_WEB_APP";
  spreadsheetMaskedId: string;
  appsScriptWebAppUrl?: string;
  connectedGoogleEmail?: string;
  connectedSpreadsheetName?: string;
  connectedSpreadsheetUrl?: string;
  lastGoogleSyncAt?: string;
  lastDriveBackupAt?: string;
  autoSyncEnabled?: boolean;
  demoMode: boolean;
  testingModeEnabled?: boolean;
  testingModeActivatedAt?: string;
}

export interface DashboardSummary {
  demoData: boolean;
  testingMode?: boolean;
  testingModeActivatedAt?: string;
  currentDateDhaka: string;
  kpis: {
    totalStudents: number;
    activeStudents: number;
    newAdmissionsThisMonth: number;
    monthlyCollection: number;
    previousMonthCollection: number;
    outstandingPrincipal: number;
    studentsWithOutstanding: number;
    todayPresentStudents: number;
    todayAttendancePercent: number;
    todayEntryEvents: number;
    todayExitEvents: number;
    totalTeachers: number;
    totalStaff: number;
    pendingFeeApplications: number;
    pendingFineExemptions: number;
    totalLateFines: number;
    charityBalance: number;
    teacherSettlementDue: number;
  };
  financialOverview: Array<{
    month: string;
    label: string;
    collectedPrincipal: number;
    outstandingPrincipal: number;
    lateFineCollected: number;
  }>;
  revenueDistribution: {
    eligibleRevenue: number;
    teacherShare: number;
    mentoriumShare: number;
    charityShare: number;
  };
  attendanceOverview: {
    presentToday: number;
    absentToday: number;
    lateToday: number;
    incompleteSessions: number;
    entryCount: number;
    exitCount: number;
    sevenDayTrend: Array<{
      date: string;
      label: string;
      present: number;
      absent: number;
      rate: number;
    }>;
  };
  recentActivities: Array<{
    id: string;
    type: string;
    title: string;
    entity: string;
    actor: string;
    timestamp: string;
  }>;
  pendingActions: Array<{
    id: string;
    category:
      | "applications"
      | "exemptions"
      | "obligations"
      | "sync"
      | "settlements";
    count: number;
    route: string;
    severity: "warning" | "danger" | "info";
  }>;
}

// ======================= ACADEMIC EXAMS & LEADERBOARDS =======================

export type ExamType = "WEEKLY" | "MONTHLY" | "MODEL_TEST";

export interface ExamRecord {
  examId: string;
  title: string;
  examType: ExamType;
  className: string;
  batchId?: string;
  subjectId?: string;
  examDate: string; // YYYY-MM-DD (Asia/Dhaka)
  totalMarks: number;
  passMarks: number;
  remarks?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExamScore {
  scoreId: string;
  examId: string;
  studentId: string;
  obtainedMarks: number;
  absent?: boolean;
  remarks?: string;
  recordedBy: string;
  recordedAt: string;
}

// ======================= CLASS ROUTINE =======================

export type DayOfWeek =
  | "Saturday"
  | "Sunday"
  | "Monday"
  | "Tuesday"
  | "Wednesday"
  | "Thursday"
  | "Friday";

export type RoutineSubjectMode = "SUBJECT_WISE" | "AS_PER_REQUIRED";

export interface ClassRoutineSlot {
  slotId: string;
  batchId: string;
  className: string;
  subjectId: string; // Empty string when subjectMode === 'AS_PER_REQUIRED' (Class 1-5 only)
  subjectMode?: RoutineSubjectMode;
  teacherId?: string;
  substituteForTeacherId?: string;
  isMergedClass?: boolean;
  mergedBatchIds?: string[];
  mergedClassNames?: string[];
  dayOfWeek: DayOfWeek;
  startTime: string; // HH:mm 24-hour
  endTime: string; // HH:mm 24-hour
  room?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

// ======================= STUDENT PORTAL ACCOUNTS & PAYMENTS =======================

export interface StudentPortalAccount {
  studentId: string;
  passwordHash: string;
  passwordSalt: string;
  status: "Active" | "Disabled";
  mustChangePassword?: boolean;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudentPortalAccountSummary {
  studentId: string;
  hasAccount: boolean;
  status: "Active" | "Disabled";
  mustChangePassword?: boolean;
  lastLoginAt?: string;
  updatedAt?: string;
}

export type StudentPaymentRequestStatus = "Pending" | "Approved" | "Rejected";

export interface StudentPaymentRequest {
  requestId: string;
  studentId: string;
  obligationId: string;
  billingMonth: number;
  billingYear: number;
  amount: number;
  principalPortion: number;
  finePortion: number;
  paymentMethod: PaymentMethod;
  providerName?: string; // e.g. bKash, Nagad, Rocket, Bank
  senderAccount?: string;
  transactionId: string;
  note?: string;
  status: StudentPaymentRequestStatus;
  submittedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
  paymentId?: string;
}

// ======================= PUBLIC INSTITUTIONAL WEBSITE & ADMISSION INQUIRIES =======================

export interface AdmissionOffer {
  offerId: string;
  titleEn: string;
  titleBn: string;
  descriptionEn: string;
  descriptionBn: string;
  labelEn?: string;
  labelBn?: string;
  validUntil?: string;
  active: boolean;
  createdAt: string;
}

export interface WebsiteSettings {
  taglineEn: string;
  taglineBn: string;
  aboutEn: string;
  aboutBn: string;
  helplinePhone: string;
  secondaryPhone?: string;
  whatsappNumber: string;
  email?: string;
  addressEn: string;
  addressBn: string;
  officeHoursEn: string;
  officeHoursBn: string;
  noticeBannerEnabled: boolean;
  noticeBannerEn: string;
  noticeBannerBn: string;
  offers: AdmissionOffer[];
  updatedAt?: string;
}

export type AdmissionInquiryStatus =
  | "New"
  | "Contacted"
  | "Visited"
  | "Admitted"
  | "Closed";

export interface AdmissionInquiry {
  inquiryId: string;
  studentName: string;
  studentClass: string;
  phone: string;
  courseInterest?: string;
  batchInterest?: string;
  message?: string;
  status: AdmissionInquiryStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicWebsiteCourse {
  courseId: string;
  name: string;
  category: string;
  academicLevel: string;
  description?: string;
  subjectNames: string[];
  activeBatchCount: number;
}

export interface PublicWebsiteBatch {
  batchId: string;
  name: string;
  category: BatchCategory;
  className: string;
  courseId: string;
  courseName: string;
  schedule: string;
  startDate: string;
  subjectNames: string[];
}

export interface PublicWebsitePayload {
  institutionNameEn: string;
  institutionNameBn: string;
  testingMode: boolean;
  website: WebsiteSettings;
  courses: PublicWebsiteCourse[];
  batches: PublicWebsiteBatch[];
  availableClasses: string[];
}
