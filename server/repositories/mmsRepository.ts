import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  AcademicSession,
  AdmissionInquiry,
  AttendanceEvent,
  AttendanceSession,
  AuditLog,
  BackupRecord,
  Batch,
  CharityLedgerEntry,
  ClassRoutineSlot,
  Course,
  DiscountRecord,
  Enrollment,
  ExamRecord,
  ExamScore,
  ExpenseRecord,
  FeeObligation,
  FeeStructure,
  FinancialLedgerEntry,
  FineExemption,
  GoogleSyncLog,
  LateFineRecord,
  NfcCardBinding,
  NfcPairingRequest,
  Payment,
  PaymentApplication,
  QRToken,
  RevenueAllocation,
  StaffMember,
  Student,
  StudentPaymentRequest,
  StudentPortalAccount,
  Subject,
  SystemSettings,
  Teacher,
  TeacherAssignment,
  TeacherSalaryRecord,
  TeacherSettlement,
  UserRecord,
  WebsiteSettings,
} from "../../src/types/mms";
import {
  DEFAULT_WEBSITE_SETTINGS,
  normalizeWebsiteSettings,
  shouldAcceptRemoteSnapshot,
} from "../../src/lib/publicWebsite";
import { normalizeExpenseRecord } from "../../src/lib/expenseAccounting";
import type { QuizLeaderboardEntry } from "../../src/lib/academicQuizEngine";
import {
  calculateMonthlyFineAndStatus,
  calculateRevenueDistribution,
  getDhakaDateString,
  POSTPAID_LATE_FINE_START_DAY,
  POSTPAID_PAYMENT_WINDOW_END_DAY,
  POSTPAID_PAYMENT_WINDOW_START_DAY,
  PREPAID_TRANSITION_YEAR,
  resolveBillingSchedule,
} from "../../src/lib/businessRules";
import {
  buildWorkbookSnapshotPayload,
  chunkString,
  diffChangedWorkbookSheets,
  reassembleChunks,
  validateAppsScriptWebAppUrl,
  type WorkbookSnapshotPayload,
} from "../../src/lib/googleSheetsSync";
import { invokeAppsScript } from "../services/googleAppsScriptClient";
import { cloneDatabaseForTestingMode } from "../../src/lib/testingMode";

export function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.NETLIFY ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.LAMBDA_TASK_ROOT,
  );
}

interface RemoteStateLoadData {
  exists: boolean;
  chunks: string[];
  savedAt: string;
  spreadsheetName?: string;
  spreadsheetUrl?: string;
  ownerEmail?: string;
}

interface RemoteStateSaveData {
  savedAt: string;
  chunkCount: number;
  spreadsheetName?: string;
  spreadsheetUrl?: string;
  ownerEmail?: string;
}

export interface MmsDatabaseSchema {
  version: number;
  stateVersion?: number;
  bootstrapped: boolean;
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
  discounts: DiscountRecord[];
  feeObligations: FeeObligation[];
  payments: Payment[];
  financialLedger: FinancialLedgerEntry[];
  lateFines: LateFineRecord[];
  paymentApplications: PaymentApplication[];
  fineExemptions: FineExemption[];
  revenueAllocations: RevenueAllocation[];
  teacherSettlements: TeacherSettlement[];
  teacherSalaries: TeacherSalaryRecord[];
  charityLedger: CharityLedgerEntry[];
  expenses: ExpenseRecord[];
  qrTokens: QRToken[];
  nfcCards?: NfcCardBinding[];
  nfcPairingRequests?: NfcPairingRequest[];
  attendanceSessions: AttendanceSession[];
  attendanceEvents: AttendanceEvent[];
  googleSyncLogs: GoogleSyncLog[];
  exams: ExamRecord[];
  examScores: ExamScore[];
  classRoutines: ClassRoutineSlot[];
  studentAccounts: StudentPortalAccount[];
  studentPaymentRequests: StudentPaymentRequest[];
  idCounters: {
    student: number;
    teacher: number;
    staff: number;
    payment: number;
    obligation: number;
  };
  auditLogs: AuditLog[];
  systemSettings: SystemSettings;
  websiteSettings: WebsiteSettings;
  admissionInquiries: AdmissionInquiry[];
  quizLeaderboard?: QuizLeaderboardEntry[];
  publicVisitorHashes?: string[];
  backups: BackupRecord[];
}

const DATA_DIR = isServerlessRuntime()
  ? path.join(os.tmpdir(), "mms-data")
  : path.resolve(process.cwd(), "data");
const STORE_PATH = path.join(DATA_DIR, "mms-store.json");
const TEST_STORE_PATH = path.join(DATA_DIR, "mms-test-store.json");
const BACKUP_DIR = path.join(DATA_DIR, "backups");

function daysAgoDhaka(days: number, baseDate: Date = new Date()): string {
  const d = new Date(baseDate.getTime() - days * 24 * 60 * 60 * 1000);
  return getDhakaDateString(d);
}

export function buildDemoSeed(): MmsDatabaseSchema {
  const now = new Date();
  const todayDhaka = getDhakaDateString(now);
  const [yearStr, monthStr] = todayDhaka.split("-");
  const currentYear = Number(yearStr);
  const currentMonth = Number(monthStr);
  const prevMonth = currentMonth === 1 ? 12 : currentMonth - 1;
  const prevYear = currentMonth === 1 ? currentYear - 1 : currentYear;
  const prev2Month = prevMonth === 1 ? 12 : prevMonth - 1;
  const prev2Year = prevMonth === 1 ? prevYear - 1 : prevYear;

  const isoNow = now.toISOString();
  const currentMonthStr = String(currentMonth).padStart(2, "0");
  const prevMonthStr = String(prevMonth).padStart(2, "0");
  const prev2MonthStr = String(prev2Month).padStart(2, "0");

  const academicSessions: AcademicSession[] = [
    {
      sessionId: "SES-2026",
      name: "Academic Session 2026",
      startDate: "2026-01-01",
      endDate: "2026-12-31",
      isCurrent: true,
      status: "Active",
    },
    {
      sessionId: "SES-2025",
      name: "Academic Session 2025",
      startDate: "2025-01-01",
      endDate: "2025-12-31",
      isCurrent: false,
      status: "Closed",
    },
  ];

  const subjects: Subject[] = [
    {
      subjectId: "SUB-001",
      code: "MATH",
      name: "General Mathematics",
      category: "Core Science",
      academicLevels: ["Class 9-10", "SSC"],
      courseIds: ["CRS-001", "CRS-003"],
      defaultSubjectFee: 800,
      status: "Active",
    },
    {
      subjectId: "SUB-002",
      code: "PHY",
      name: "Physics",
      category: "Core Science",
      academicLevels: ["Class 9-10", "Class 11-12"],
      courseIds: ["CRS-001", "CRS-003"],
      defaultSubjectFee: 900,
      status: "Active",
    },
    {
      subjectId: "SUB-003",
      code: "CHEM",
      name: "Chemistry",
      category: "Core Science",
      academicLevels: ["Class 9-10", "Class 11-12"],
      courseIds: ["CRS-001"],
      defaultSubjectFee: 900,
      status: "Active",
    },
    {
      subjectId: "SUB-004",
      code: "ICT",
      name: "HSC ICT",
      category: "Technology",
      academicLevels: ["Class 11-12", "HSC"],
      courseIds: ["CRS-002"],
      defaultSubjectFee: 1200,
      status: "Active",
    },
    {
      subjectId: "SUB-005",
      code: "ENG",
      name: "English 1st & 2nd Paper",
      category: "Language",
      academicLevels: ["Class 6-8", "Class 9-10", "Class 11-12"],
      courseIds: ["CRS-001", "CRS-004"],
      defaultSubjectFee: 750,
      status: "Active",
    },
  ];

  const courses: Course[] = [
    {
      courseId: "CRS-001",
      name: "Class 9–10 Science Comprehensive",
      category: "Class 9–10",
      academicLevel: "Secondary",
      defaultFee: 2500,
      subjectIds: ["SUB-001", "SUB-002", "SUB-003", "SUB-005"],
      teacherIds: ["MIE-T001", "MIE-T003"],
      description:
        "Complete board curriculum coverage with weekly model tests.",
      status: "Active",
      createdAt: "2026-01-05T04:00:00.000Z",
    },
    {
      courseId: "CRS-002",
      name: "HSC ICT Intensive Program",
      category: "HSC ICT",
      academicLevel: "Higher Secondary",
      defaultFee: 1500,
      subjectIds: ["SUB-004"],
      teacherIds: ["MIE-T002"],
      description: "C programming, HTML, database, and digital logic mastery.",
      status: "Active",
      createdAt: "2026-01-06T04:00:00.000Z",
    },
    {
      courseId: "CRS-003",
      name: "SSC Special Preparation Cohort",
      category: "SSC Special Preparation",
      academicLevel: "Secondary",
      defaultFee: 3000,
      subjectIds: ["SUB-001", "SUB-002"],
      teacherIds: ["MIE-T001"],
      description:
        "Exam-focused revision and past paper drills for SSC candidates.",
      status: "Active",
      createdAt: "2026-01-08T04:00:00.000Z",
    },
    {
      courseId: "CRS-004",
      name: "Class 6–8 Foundation Track",
      category: "Class 6–8",
      academicLevel: "Junior Secondary",
      defaultFee: 1800,
      subjectIds: ["SUB-001", "SUB-005"],
      teacherIds: ["MIE-T003"],
      description: "Strong conceptual foundation in Mathematics and English.",
      status: "Active",
      createdAt: "2026-01-10T04:00:00.000Z",
    },
  ];

  const teachers: Teacher[] = [
    {
      internalId: "tch-uuid-001",
      teacherId: "MIE-T001",
      fullName: "Dr. Mahmudul Hasan (Demo)",
      phone: "01700001001",
      whatsapp: "01700001001",
      email: "mahmudul.demo@mentorium.example",
      qualification: "M.Sc in Physics, University of Dhaka",
      specialization: "Physics & General Math",
      subjectIds: ["SUB-001", "SUB-002"],
      courseIds: ["CRS-001", "CRS-003"],
      batchIds: ["BAT-001", "BAT-003"],
      joiningDate: "2025-01-15",
      status: "Active",
      compensationCategory: "REVENUE_SHARING",
      fixedSalary: 0,
      revenueSharePercent: 66,
      mentoriumSharePercent: 33,
      charitySharePercent: 1,
      effectiveDate: "2026-01-01",
      qrTokenId: "QRT-T001",
      createdAt: "2026-01-01T04:00:00.000Z",
      updatedAt: isoNow,
    },
    {
      internalId: "tch-uuid-002",
      teacherId: "MIE-T002",
      fullName: "Farzana Yasmin (Demo)",
      phone: "01700001002",
      whatsapp: "01700001002",
      email: "farzana.demo@mentorium.example",
      qualification: "B.Sc in CSE, BUET",
      specialization: "HSC ICT & Programming",
      subjectIds: ["SUB-004"],
      courseIds: ["CRS-002"],
      batchIds: ["BAT-002"],
      joiningDate: "2025-06-01",
      status: "Active",
      compensationCategory: "REVENUE_SHARING",
      fixedSalary: 0,
      revenueSharePercent: 66,
      mentoriumSharePercent: 33,
      charitySharePercent: 1,
      effectiveDate: "2026-01-01",
      qrTokenId: "QRT-T002",
      createdAt: "2026-01-01T04:00:00.000Z",
      updatedAt: isoNow,
    },
    {
      internalId: "tch-uuid-003",
      teacherId: "MIE-T003",
      fullName: "Kamrul Islam Chowdhury (Demo)",
      phone: "01700001003",
      whatsapp: "01700001003",
      email: "kamrul.demo@mentorium.example",
      qualification: "M.A in English Literature",
      specialization: "English Grammar & Composition",
      subjectIds: ["SUB-005", "SUB-003"],
      courseIds: ["CRS-001", "CRS-004"],
      batchIds: ["BAT-001", "BAT-004"],
      joiningDate: "2025-03-10",
      status: "Active",
      compensationCategory: "FIXED_SALARY",
      fixedSalary: 28000,
      revenueSharePercent: 0,
      mentoriumSharePercent: 100,
      charitySharePercent: 0,
      effectiveDate: "2026-01-01",
      qrTokenId: "QRT-T003",
      createdAt: "2026-01-01T04:00:00.000Z",
      updatedAt: isoNow,
    },
  ];

  const staff: StaffMember[] = [
    {
      internalId: "stf-uuid-001",
      staffId: "MIE-ST001",
      fullName: "Rafiqul Alam (Demo)",
      phone: "01700002001",
      designation: "Front Desk & Attendance Operator",
      joiningDate: "2025-02-01",
      status: "Active",
      monthlySalary: 14000,
      attendanceEligible: true,
      qrTokenId: "QRT-ST001",
      createdAt: "2026-01-01T04:00:00.000Z",
      updatedAt: isoNow,
    },
    {
      internalId: "stf-uuid-002",
      staffId: "MIE-ST002",
      fullName: "Nusrat Jahan Office Coordinator (Demo)",
      phone: "01700002002",
      designation: "Academic Coordinator",
      joiningDate: "2025-04-15",
      status: "Active",
      monthlySalary: 18000,
      attendanceEligible: true,
      qrTokenId: "QRT-ST002",
      createdAt: "2026-01-01T04:00:00.000Z",
      updatedAt: isoNow,
    },
  ];

  const batches: Batch[] = [
    {
      batchId: "BAT-001",
      name: "SSC-27 Morning Science A",
      category: "Regular Batch",
      sessionId: "SES-2026",
      courseId: "CRS-001",
      className: "Class 10",
      subjectIds: ["SUB-001", "SUB-002", "SUB-003"],
      teacherIds: ["MIE-T001", "MIE-T003"],
      schedule: "Sun, Tue, Thu · 08:00 AM – 10:00 AM",
      startDate: "2026-01-10",
      feeType: "BATCH_BASED",
      monthlyFee: 2500,
      visibility: "PUBLIC",
      revenueSharingEnabled: true,
      revenueTeacherId: "MIE-T001",
      status: "Active",
      createdAt: "2026-01-05T04:00:00.000Z",
    },
    {
      batchId: "BAT-002",
      name: "HSC-26 ICT Afternoon Pro",
      category: "Subject-Specific Batch",
      sessionId: "SES-2026",
      courseId: "CRS-002",
      className: "Class 12",
      subjectIds: ["SUB-004"],
      teacherIds: ["MIE-T002"],
      schedule: "Sat, Mon, Wed · 04:00 PM – 05:30 PM",
      startDate: "2026-01-15",
      feeType: "PER_SUBJECT",
      monthlyFee: 1500,
      visibility: "PUBLIC",
      revenueSharingEnabled: true,
      revenueTeacherId: "MIE-T002",
      status: "Active",
      createdAt: "2026-01-06T04:00:00.000Z",
    },
    {
      batchId: "BAT-003",
      name: "SSC Executive Private Mentorship",
      category: "Private Batch",
      sessionId: "SES-2026",
      courseId: "CRS-003",
      className: "Class 10",
      subjectIds: ["SUB-001", "SUB-002"],
      teacherIds: ["MIE-T001"],
      schedule: "Fri, Sat · 06:30 PM – 08:30 PM",
      startDate: "2026-02-01",
      feeType: "CUSTOM",
      monthlyFee: 4000,
      visibility: "PRIVATE",
      revenueSharingEnabled: true,
      revenueTeacherId: "MIE-T001",
      status: "Active",
      createdAt: "2026-01-20T04:00:00.000Z",
    },
    {
      batchId: "BAT-004",
      name: "Class 8 Foundation Evening",
      category: "Regular Batch",
      sessionId: "SES-2026",
      courseId: "CRS-004",
      className: "Class 8",
      subjectIds: ["SUB-001", "SUB-005"],
      teacherIds: ["MIE-T003"],
      schedule: "Sun, Tue, Thu · 03:30 PM – 05:00 PM",
      startDate: "2026-01-12",
      feeType: "FLAT_MONTHLY",
      monthlyFee: 1800,
      visibility: "PUBLIC",
      revenueSharingEnabled: false,
      status: "Active",
      createdAt: "2026-01-08T04:00:00.000Z",
    },
  ];

  const teacherAssignments: TeacherAssignment[] = [
    {
      assignmentId: "TAS-001",
      teacherId: "MIE-T001",
      batchId: "BAT-001",
      subjectId: "SUB-002",
      revenueEligible: true,
      teacherSharePercent: 66,
      mentoriumSharePercent: 33,
      charitySharePercent: 1,
      effectiveDate: "2026-01-10",
      status: "Active",
    },
    {
      assignmentId: "TAS-002",
      teacherId: "MIE-T002",
      batchId: "BAT-002",
      subjectId: "SUB-004",
      revenueEligible: true,
      teacherSharePercent: 66,
      mentoriumSharePercent: 33,
      charitySharePercent: 1,
      effectiveDate: "2026-01-15",
      status: "Active",
    },
    {
      assignmentId: "TAS-003",
      teacherId: "MIE-T001",
      batchId: "BAT-003",
      subjectId: "SUB-001",
      revenueEligible: true,
      teacherSharePercent: 66,
      mentoriumSharePercent: 33,
      charitySharePercent: 1,
      effectiveDate: "2026-02-01",
      status: "Active",
    },
    {
      assignmentId: "TAS-004",
      teacherId: "MIE-T003",
      batchId: "BAT-004",
      subjectId: "SUB-005",
      revenueEligible: false,
      teacherSharePercent: 0,
      mentoriumSharePercent: 100,
      charitySharePercent: 0,
      effectiveDate: "2026-01-12",
      status: "Active",
    },
  ];

  const students: Student[] = [
    {
      internalId: "std-uuid-001",
      studentId: "MIE-S001",
      fullName: "Arafat Rahman (Demo)",
      dateOfBirth: "2010-04-12",
      gender: "Male",
      bloodGroup: "B+",
      presentAddress: "House 14, Road 6, Dhanmondi, Dhaka",
      institution: "Dhaka Residential Model College",
      academicLevel: "Secondary",
      currentClass: "Class 10",
      sessionId: "SES-2026",
      academicGroup: "Science",
      courseIds: ["CRS-001"],
      subjectIds: ["SUB-001", "SUB-002", "SUB-003"],
      batchIds: ["BAT-001"],
      guardianName: "Mizanur Rahman",
      guardianRelationship: "Father",
      guardianPhone: "01700000001",
      guardianWhatsapp: "01700000001",
      admissionDate: "2026-01-10",
      status: "Active",
      monthlyFeeOverride: 2500,
      discountType: "NONE",
      discountValue: 0,
      waiverAmount: 0,
      qrTokenId: "QRT-S001",
      createdAt: "2026-01-10T04:00:00.000Z",
      updatedAt: isoNow,
    },
    {
      internalId: "std-uuid-002",
      studentId: "MIE-S002",
      fullName: "Tasnim Tabassum (Demo)",
      dateOfBirth: "2008-08-21",
      gender: "Female",
      bloodGroup: "O+",
      presentAddress: "Sector 7, Uttara, Dhaka",
      institution: "Viqarunnisa Noon School & College",
      academicLevel: "Higher Secondary",
      currentClass: "Class 12",
      sessionId: "SES-2026",
      academicGroup: "Science",
      courseIds: ["CRS-002"],
      subjectIds: ["SUB-004"],
      batchIds: ["BAT-002"],
      guardianName: "Salma Begum",
      guardianRelationship: "Mother",
      guardianPhone: "01700000002",
      guardianWhatsapp: "01700000002",
      admissionDate: "2026-01-15",
      status: "Active",
      monthlyFeeOverride: 1500,
      discountType: "NONE",
      discountValue: 0,
      waiverAmount: 0,
      qrTokenId: "QRT-S002",
      createdAt: "2026-01-15T04:00:00.000Z",
      updatedAt: isoNow,
    },
    {
      internalId: "std-uuid-003",
      studentId: "MIE-S003",
      fullName: "Nafis Iqbal (Demo)",
      dateOfBirth: "2010-11-03",
      gender: "Male",
      bloodGroup: "A+",
      presentAddress: "Block C, Lalmatia, Dhaka",
      institution: "Ideal School and College",
      academicLevel: "Secondary",
      currentClass: "Class 10",
      sessionId: "SES-2026",
      academicGroup: "Science",
      courseIds: ["CRS-001", "CRS-003"],
      subjectIds: ["SUB-001", "SUB-002", "SUB-003"],
      batchIds: ["BAT-001", "BAT-003"],
      guardianName: "Tariqul Iqbal",
      guardianRelationship: "Father",
      guardianPhone: "01700000003",
      guardianWhatsapp: "01700000003",
      admissionDate: "2026-02-02",
      status: "Active",
      monthlyFeeOverride: 3000,
      discountType: "FIXED",
      discountValue: 500,
      waiverAmount: 0,
      scholarshipInfo: "Merit Top-3 Discount",
      qrTokenId: "QRT-S003",
      createdAt: "2026-02-02T04:00:00.000Z",
      updatedAt: isoNow,
    },
    {
      internalId: "std-uuid-004",
      studentId: "MIE-S004",
      fullName: "Maliha Chowdhury (Demo)",
      dateOfBirth: "2008-02-17",
      gender: "Female",
      bloodGroup: "AB+",
      presentAddress: "Mirpur DOHS, Dhaka",
      institution: "Holy Cross College",
      academicLevel: "Higher Secondary",
      currentClass: "Class 12",
      sessionId: "SES-2026",
      academicGroup: "Science",
      courseIds: ["CRS-002"],
      subjectIds: ["SUB-004"],
      batchIds: ["BAT-002"],
      guardianName: "Ashraf Chowdhury",
      guardianRelationship: "Father",
      guardianPhone: "01700000004",
      guardianWhatsapp: "01700000004",
      admissionDate: "2026-03-04",
      status: "Active",
      monthlyFeeOverride: 1500,
      discountType: "NONE",
      discountValue: 0,
      waiverAmount: 0,
      qrTokenId: "QRT-S004",
      createdAt: "2026-03-04T04:00:00.000Z",
      updatedAt: isoNow,
    },
    {
      internalId: "std-uuid-005",
      studentId: "MIE-S005",
      fullName: "Tahmidul Karim (Demo)",
      dateOfBirth: "2012-06-19",
      gender: "Male",
      bloodGroup: "O+",
      presentAddress: "Banani, Road 11, Dhaka",
      institution: "Scholastica Senior Campus",
      academicLevel: "Junior Secondary",
      currentClass: "Class 8",
      sessionId: "SES-2026",
      academicGroup: "General",
      courseIds: ["CRS-004"],
      subjectIds: ["SUB-001", "SUB-005"],
      batchIds: ["BAT-004"],
      guardianName: "Rezaul Karim",
      guardianRelationship: "Father",
      guardianPhone: "01700000005",
      guardianWhatsapp: "01700000005",
      admissionDate: `${currentYear}-${currentMonthStr}-02`,
      status: "Active",
      monthlyFeeOverride: 1800,
      discountType: "NONE",
      discountValue: 0,
      waiverAmount: 0,
      qrTokenId: "QRT-S005",
      createdAt: `${currentYear}-${currentMonthStr}-02T05:00:00.000Z`,
      updatedAt: isoNow,
    },
    {
      internalId: "std-uuid-006",
      studentId: "MIE-S006",
      fullName: "Sadia Afrin (Demo)",
      dateOfBirth: "2010-09-25",
      gender: "Female",
      bloodGroup: "B+",
      presentAddress: "Mohammadpur, Tajmahal Road, Dhaka",
      institution: "St. Francis Xavier Greenherald",
      academicLevel: "Secondary",
      currentClass: "Class 10",
      sessionId: "SES-2026",
      academicGroup: "Science",
      courseIds: ["CRS-001"],
      subjectIds: ["SUB-001", "SUB-002", "SUB-003"],
      batchIds: ["BAT-001"],
      guardianName: "Nazma Akter",
      guardianRelationship: "Mother",
      guardianPhone: "01700000006",
      guardianWhatsapp: "01700000006",
      admissionDate: `${currentYear}-${currentMonthStr}-04`,
      status: "Active",
      monthlyFeeOverride: 2500,
      discountType: "PERCENTAGE",
      discountValue: 20,
      waiverAmount: 0,
      scholarshipInfo: "Sibling 20% Concession",
      qrTokenId: "QRT-S006",
      createdAt: `${currentYear}-${currentMonthStr}-04T05:00:00.000Z`,
      updatedAt: isoNow,
    },
  ];

  const enrollments: Enrollment[] = [
    {
      enrollmentId: "ENR-001",
      studentId: "MIE-S001",
      batchId: "BAT-001",
      sessionId: "SES-2026",
      enrolledAt: "2026-01-10",
      status: "Active",
    },
    {
      enrollmentId: "ENR-002",
      studentId: "MIE-S002",
      batchId: "BAT-002",
      sessionId: "SES-2026",
      enrolledAt: "2026-01-15",
      status: "Active",
    },
    {
      enrollmentId: "ENR-003",
      studentId: "MIE-S003",
      batchId: "BAT-001",
      sessionId: "SES-2026",
      enrolledAt: "2026-02-02",
      status: "Active",
    },
    {
      enrollmentId: "ENR-004",
      studentId: "MIE-S003",
      batchId: "BAT-003",
      sessionId: "SES-2026",
      enrolledAt: "2026-02-02",
      status: "Active",
    },
    {
      enrollmentId: "ENR-005",
      studentId: "MIE-S004",
      batchId: "BAT-002",
      sessionId: "SES-2026",
      enrolledAt: "2026-03-04",
      status: "Active",
    },
    {
      enrollmentId: "ENR-006",
      studentId: "MIE-S005",
      batchId: "BAT-004",
      sessionId: "SES-2026",
      enrolledAt: `${currentYear}-${currentMonthStr}-02`,
      status: "Active",
    },
    {
      enrollmentId: "ENR-007",
      studentId: "MIE-S006",
      batchId: "BAT-001",
      sessionId: "SES-2026",
      enrolledAt: `${currentYear}-${currentMonthStr}-04`,
      status: "Active",
    },
  ];

  const feeStructures: FeeStructure[] = [
    {
      feeStructureId: "FST-001",
      name: "Class 9–10 Science Monthly Tuition",
      feeType: "BATCH_BASED",
      scope: "BATCH",
      targetId: "BAT-001",
      amount: 2500,
      description: "Standard monthly fee for Class 9–10 Science cohort",
      status: "Active",
      createdAt: "2026-01-01T04:00:00.000Z",
    },
    {
      feeStructureId: "FST-002",
      name: "HSC ICT Per-Subject Tuition",
      feeType: "PER_SUBJECT",
      scope: "BATCH",
      targetId: "BAT-002",
      amount: 1500,
      description: "Per-subject monthly fee for HSC ICT",
      status: "Active",
      createdAt: "2026-01-01T04:00:00.000Z",
    },
    {
      feeStructureId: "FST-003",
      name: "Executive Private Mentorship Fee",
      feeType: "CUSTOM",
      scope: "BATCH",
      targetId: "BAT-003",
      amount: 4000,
      description: "Custom restricted batch tuition",
      status: "Active",
      createdAt: "2026-01-15T04:00:00.000Z",
    },
    {
      feeStructureId: "FST-004",
      name: "Class 6–8 Flat Monthly Tuition",
      feeType: "FLAT_MONTHLY",
      scope: "COURSE",
      targetId: "CRS-004",
      amount: 1800,
      description: "Flat monthly foundation fee",
      status: "Active",
      createdAt: "2026-01-08T04:00:00.000Z",
    },
  ];

  const discounts: DiscountRecord[] = [
    {
      discountId: "DSC-001",
      studentId: "MIE-S003",
      feeType: "Monthly Tuition",
      discountType: "FIXED",
      discountValue: 500,
      reason: "Merit Top-3 Board Scholarship",
      effectiveDate: "2026-02-01",
      approvedBy: "USR-SUPER-001",
      createdAt: "2026-02-02T04:00:00.000Z",
    },
    {
      discountId: "DSC-002",
      studentId: "MIE-S006",
      feeType: "Monthly Tuition",
      discountType: "PERCENTAGE",
      discountValue: 20,
      reason: "Sibling Concession Policy",
      effectiveDate: `${currentYear}-${currentMonthStr}-01`,
      approvedBy: "USR-SUPER-001",
      createdAt: `${currentYear}-${currentMonthStr}-04T05:00:00.000Z`,
    },
  ];

  // Construct deterministic obligations across current month and previous 2 months
  const evalDate = todayDhaka;
  const makeObl = (params: {
    id: string;
    studentId: string;
    batchId: string;
    year: number;
    month: number;
    principal: number;
    discount: number;
    waiver: number;
    paidPrincipal: number;
    paidFine: number;
    principalCompletedDate?: string;
    appSubmitted: boolean;
    appStatus: FeeObligation["applicationStatus"];
    exStatus: FeeObligation["fineExemptionStatus"];
    approvedExemption: number;
  }): FeeObligation => {
    const net = Math.max(0, params.principal - params.discount - params.waiver);
    const calc = calculateMonthlyFineAndStatus({
      billingYear: params.year,
      billingMonth: params.month,
      netPrincipal: net,
      paidPrincipal: params.paidPrincipal,
      paidFine: params.paidFine,
      evaluationDateDhaka: evalDate,
      principalCompletedDateDhaka: params.principalCompletedDate,
      applicationSubmitted: params.appSubmitted,
      applicationStatus: params.appStatus,
      fineExemptionStatus: params.exStatus,
      approvedExemptionAmount: params.approvedExemption,
    });
    return {
      obligationId: params.id,
      studentId: params.studentId,
      batchId: params.batchId,
      billingMonth: params.month,
      billingYear: params.year,
      principalAmount: params.principal,
      discountAmount: params.discount,
      waiverAmount: params.waiver,
      netPrincipal: net,
      paidPrincipal: params.paidPrincipal,
      paidFine: params.paidFine,
      outstandingPrincipal: calc.outstandingPrincipal,
      paymentWindowStart: calc.paymentWindowStart,
      dueDate: calc.dueDate,
      chargeableLateDays: calc.chargeableLateDays,
      originalFine: calc.originalFine,
      approvedExemption: calc.approvedExemption,
      finalFine: calc.finalFine,
      fineProvisional: calc.fineProvisional,
      totalOutstanding: calc.totalOutstanding,
      paymentStatus: calc.paymentStatus,
      applicationSubmitted: params.appSubmitted,
      applicationStatus: params.appStatus,
      fineExemptionStatus: params.exStatus,
      principalCompletedDate: params.principalCompletedDate,
      lastFineCalculatedDate: evalDate,
      createdAt: `${params.year}-${String(params.month).padStart(2, "0")}-01T00:05:00.000Z`,
      updatedAt: isoNow,
    };
  };

  const feeObligations: FeeObligation[] = [
    // Current month obligations (demonstrating every SRS scenario)
    // 1. Paid on time (by 12th) -> 0 fine
    makeObl({
      id: "OBL-001",
      studentId: "MIE-S001",
      batchId: "BAT-001",
      year: currentYear,
      month: currentMonth,
      principal: 2500,
      discount: 0,
      waiver: 0,
      paidPrincipal: 2500,
      paidFine: 0,
      principalCompletedDate: `${currentYear}-${currentMonthStr}-12`,
      appSubmitted: false,
      appStatus: "Not Submitted",
      exStatus: "Not Applicable",
      approvedExemption: 0,
    }),
    // 2. Paid late on 19th (4 days = ৳200 fine) with partial exemption (৳100 approved, ৳100 paid)
    makeObl({
      id: "OBL-002",
      studentId: "MIE-S002",
      batchId: "BAT-002",
      year: currentYear,
      month: currentMonth,
      principal: 1500,
      discount: 0,
      waiver: 0,
      paidPrincipal: 1500,
      paidFine: 100,
      principalCompletedDate: `${currentYear}-${currentMonthStr}-19`,
      appSubmitted: true,
      appStatus: "Approved",
      exStatus: "Approved",
      approvedExemption: 100,
    }),
    // 3. Partial payment after 15th (৳1500 paid of ৳2500 net) -> fine continues while principal unpaid!
    makeObl({
      id: "OBL-003",
      studentId: "MIE-S003",
      batchId: "BAT-001",
      year: currentYear,
      month: currentMonth,
      principal: 3000,
      discount: 500,
      waiver: 0,
      paidPrincipal: 1500,
      paidFine: 0,
      appSubmitted: false,
      appStatus: "Not Submitted",
      exStatus: "Not Applicable",
      approvedExemption: 0,
    }),
    // 4. Unpaid with Application Submitted (Under Review) -> Provisional fine!
    makeObl({
      id: "OBL-004",
      studentId: "MIE-S004",
      batchId: "BAT-002",
      year: currentYear,
      month: currentMonth,
      principal: 1500,
      discount: 0,
      waiver: 0,
      paidPrincipal: 0,
      paidFine: 0,
      appSubmitted: true,
      appStatus: "Under Review",
      exStatus: "Pending",
      approvedExemption: 0,
    }),
    // 5. Overdue without application -> full ৳50/day fine applies!
    makeObl({
      id: "OBL-005",
      studentId: "MIE-S005",
      batchId: "BAT-004",
      year: currentYear,
      month: currentMonth,
      principal: 1800,
      discount: 0,
      waiver: 0,
      paidPrincipal: 0,
      paidFine: 0,
      appSubmitted: false,
      appStatus: "Not Submitted",
      exStatus: "Not Applicable",
      approvedExemption: 0,
    }),
    // 6. Paid on time (by 14th) with 20% sibling discount
    makeObl({
      id: "OBL-006",
      studentId: "MIE-S006",
      batchId: "BAT-001",
      year: currentYear,
      month: currentMonth,
      principal: 2500,
      discount: 500,
      waiver: 0,
      paidPrincipal: 2000,
      paidFine: 0,
      principalCompletedDate: `${currentYear}-${currentMonthStr}-14`,
      appSubmitted: false,
      appStatus: "Not Submitted",
      exStatus: "Not Applicable",
      approvedExemption: 0,
    }),
    // Previous month obligations (for historical chart & unpaid previous-month fine persistence)
    makeObl({
      id: "OBL-007",
      studentId: "MIE-S001",
      batchId: "BAT-001",
      year: prevYear,
      month: prevMonth,
      principal: 2500,
      discount: 0,
      waiver: 0,
      paidPrincipal: 2500,
      paidFine: 0,
      principalCompletedDate: `${prevYear}-${prevMonthStr}-10`,
      appSubmitted: false,
      appStatus: "Not Submitted",
      exStatus: "Not Applicable",
      approvedExemption: 0,
    }),
    makeObl({
      id: "OBL-008",
      studentId: "MIE-S002",
      batchId: "BAT-002",
      year: prevYear,
      month: prevMonth,
      principal: 1500,
      discount: 0,
      waiver: 0,
      paidPrincipal: 1500,
      paidFine: 250,
      principalCompletedDate: `${prevYear}-${prevMonthStr}-20`,
      appSubmitted: false,
      appStatus: "Not Submitted",
      exStatus: "Not Applicable",
      approvedExemption: 0,
    }),
    makeObl({
      id: "OBL-009",
      studentId: "MIE-S003",
      batchId: "BAT-001",
      year: prevYear,
      month: prevMonth,
      principal: 3000,
      discount: 500,
      waiver: 0,
      paidPrincipal: 2500,
      paidFine: 0,
      principalCompletedDate: `${prevYear}-${prevMonthStr}-15`,
      appSubmitted: false,
      appStatus: "Not Submitted",
      exStatus: "Not Applicable",
      approvedExemption: 0,
    }),
    makeObl({
      id: "OBL-010",
      studentId: "MIE-S004",
      batchId: "BAT-002",
      year: prevYear,
      month: prevMonth,
      principal: 1500,
      discount: 0,
      waiver: 0,
      paidPrincipal: 500,
      paidFine: 0,
      appSubmitted: true,
      appStatus: "Rejected",
      exStatus: "Rejected",
      approvedExemption: 0,
    }),
    // Two months ago obligations (for clean multi-month financial chart)
    makeObl({
      id: "OBL-011",
      studentId: "MIE-S001",
      batchId: "BAT-001",
      year: prev2Year,
      month: prev2Month,
      principal: 2500,
      discount: 0,
      waiver: 0,
      paidPrincipal: 2500,
      paidFine: 0,
      principalCompletedDate: `${prev2Year}-${prev2MonthStr}-11`,
      appSubmitted: false,
      appStatus: "Not Submitted",
      exStatus: "Not Applicable",
      approvedExemption: 0,
    }),
    makeObl({
      id: "OBL-012",
      studentId: "MIE-S002",
      batchId: "BAT-002",
      year: prev2Year,
      month: prev2Month,
      principal: 1500,
      discount: 0,
      waiver: 0,
      paidPrincipal: 1500,
      paidFine: 0,
      principalCompletedDate: `${prev2Year}-${prev2MonthStr}-14`,
      appSubmitted: false,
      appStatus: "Not Submitted",
      exStatus: "Not Applicable",
      approvedExemption: 0,
    }),
  ];

  const payments: Payment[] = [
    {
      paymentId: "PAY-001",
      obligationId: "OBL-001",
      studentId: "MIE-S001",
      batchId: "BAT-001",
      billingMonth: currentMonth,
      billingYear: currentYear,
      principalPaid: 2500,
      finePaid: 0,
      totalAmount: 2500,
      paymentDate: `${currentYear}-${currentMonthStr}-12`,
      paymentMethod: "Mobile Financial Services",
      referenceNo: "BKASH-88412A",
      receivedBy: "Super Administrator",
      remarks: "Paid within 5th–15th window",
      status: "Completed",
      createdAt: `${currentYear}-${currentMonthStr}-12T06:15:00.000Z`,
    },
    {
      paymentId: "PAY-002",
      obligationId: "OBL-002",
      studentId: "MIE-S002",
      batchId: "BAT-002",
      billingMonth: currentMonth,
      billingYear: currentYear,
      principalPaid: 1500,
      finePaid: 100,
      totalAmount: 1600,
      paymentDate: `${currentYear}-${currentMonthStr}-19`,
      paymentMethod: "Cash",
      referenceNo: "RCPT-2026-019",
      receivedBy: "Super Administrator",
      remarks: "Paid after partial exemption approval (৳100 waived, ৳100 paid)",
      status: "Completed",
      createdAt: `${currentYear}-${currentMonthStr}-19T08:40:00.000Z`,
    },
    {
      paymentId: "PAY-003",
      obligationId: "OBL-003",
      studentId: "MIE-S003",
      batchId: "BAT-001",
      billingMonth: currentMonth,
      billingYear: currentYear,
      principalPaid: 1500,
      finePaid: 0,
      totalAmount: 1500,
      paymentDate: `${currentYear}-${currentMonthStr}-14`,
      paymentMethod: "Bank Transfer",
      referenceNo: "EFT-90441",
      receivedBy: "Super Administrator",
      remarks: "Partial principal payment; remaining ৳1,000 overdue",
      status: "Completed",
      createdAt: `${currentYear}-${currentMonthStr}-14T09:10:00.000Z`,
    },
    {
      paymentId: "PAY-004",
      obligationId: "OBL-006",
      studentId: "MIE-S006",
      batchId: "BAT-001",
      billingMonth: currentMonth,
      billingYear: currentYear,
      principalPaid: 2000,
      finePaid: 0,
      totalAmount: 2000,
      paymentDate: `${currentYear}-${currentMonthStr}-14`,
      paymentMethod: "Cash",
      referenceNo: "RCPT-2026-014",
      receivedBy: "Super Administrator",
      remarks: "Paid on time with 20% sibling discount",
      status: "Completed",
      createdAt: `${currentYear}-${currentMonthStr}-14T11:25:00.000Z`,
    },
    {
      paymentId: "PAY-005",
      obligationId: "OBL-007",
      studentId: "MIE-S001",
      batchId: "BAT-001",
      billingMonth: prevMonth,
      billingYear: prevYear,
      principalPaid: 2500,
      finePaid: 0,
      totalAmount: 2500,
      paymentDate: `${prevYear}-${prevMonthStr}-10`,
      paymentMethod: "Cash",
      receivedBy: "Super Administrator",
      status: "Completed",
      createdAt: `${prevYear}-${prevMonthStr}-10T06:00:00.000Z`,
    },
    {
      paymentId: "PAY-006",
      obligationId: "OBL-008",
      studentId: "MIE-S002",
      batchId: "BAT-002",
      billingMonth: prevMonth,
      billingYear: prevYear,
      principalPaid: 1500,
      finePaid: 250,
      totalAmount: 1750,
      paymentDate: `${prevYear}-${prevMonthStr}-20`,
      paymentMethod: "Mobile Financial Services",
      referenceNo: "NAGAD-55120",
      receivedBy: "Super Administrator",
      remarks: "5 chargeable late days (16th–20th) × ৳50 = ৳250 fine",
      status: "Completed",
      createdAt: `${prevYear}-${prevMonthStr}-20T10:00:00.000Z`,
    },
    {
      paymentId: "PAY-007",
      obligationId: "OBL-009",
      studentId: "MIE-S003",
      batchId: "BAT-001",
      billingMonth: prevMonth,
      billingYear: prevYear,
      principalPaid: 2500,
      finePaid: 0,
      totalAmount: 2500,
      paymentDate: `${prevYear}-${prevMonthStr}-15`,
      paymentMethod: "Cash",
      receivedBy: "Super Administrator",
      status: "Completed",
      createdAt: `${prevYear}-${prevMonthStr}-15T07:30:00.000Z`,
    },
    {
      paymentId: "PAY-008",
      obligationId: "OBL-010",
      studentId: "MIE-S004",
      batchId: "BAT-002",
      billingMonth: prevMonth,
      billingYear: prevYear,
      principalPaid: 500,
      finePaid: 0,
      totalAmount: 500,
      paymentDate: `${prevYear}-${prevMonthStr}-12`,
      paymentMethod: "Cash",
      receivedBy: "Super Administrator",
      remarks: "Partial payment before 15th; balance remained unpaid",
      status: "Completed",
      createdAt: `${prevYear}-${prevMonthStr}-12T08:00:00.000Z`,
    },
    {
      paymentId: "PAY-009",
      obligationId: "OBL-011",
      studentId: "MIE-S001",
      batchId: "BAT-001",
      billingMonth: prev2Month,
      billingYear: prev2Year,
      principalPaid: 2500,
      finePaid: 0,
      totalAmount: 2500,
      paymentDate: `${prev2Year}-${prev2MonthStr}-11`,
      paymentMethod: "Cash",
      receivedBy: "Super Administrator",
      status: "Completed",
      createdAt: `${prev2Year}-${prev2MonthStr}-11T06:00:00.000Z`,
    },
    {
      paymentId: "PAY-010",
      obligationId: "OBL-012",
      studentId: "MIE-S002",
      batchId: "BAT-002",
      billingMonth: prev2Month,
      billingYear: prev2Year,
      principalPaid: 1500,
      finePaid: 0,
      totalAmount: 1500,
      paymentDate: `${prev2Year}-${prev2MonthStr}-14`,
      paymentMethod: "Cash",
      receivedBy: "Super Administrator",
      status: "Completed",
      createdAt: `${prev2Year}-${prev2MonthStr}-14T06:00:00.000Z`,
    },
  ];

  // Build authoritative 66:33:1 Revenue Allocations ONLY for eligible collected principal from revenue-sharing batches
  const revenueAllocations: RevenueAllocation[] = [];
  const charityLedger: CharityLedgerEntry[] = [];
  let charityRunningBalance = 0;

  payments.forEach((pay, idx) => {
    const batch = batches.find((b) => b.batchId === pay.batchId);
    if (!batch || !batch.revenueSharingEnabled || !batch.revenueTeacherId)
      return;
    const dist = calculateRevenueDistribution(pay.principalPaid);
    const allocId = `REV-${String(idx + 1).padStart(3, "0")}`;
    const period = `${pay.billingYear}-${String(pay.billingMonth).padStart(2, "0")}`;
    revenueAllocations.push({
      allocationId: allocId,
      paymentId: pay.paymentId,
      studentId: pay.studentId,
      batchId: batch.batchId,
      teacherId: batch.revenueTeacherId,
      allocationPeriod: period,
      eligibleRevenue: dist.eligibleRevenue,
      teacherPercent: dist.teacherPercent,
      mentoriumPercent: dist.mentoriumPercent,
      charityPercent: dist.charityPercent,
      teacherShare: dist.teacherShare,
      mentoriumShare: dist.mentoriumShare,
      charityShare: dist.charityShare,
      isReversal: false,
      createdAt: pay.createdAt,
    });

    charityRunningBalance =
      Math.round((charityRunningBalance + dist.charityShare) * 100) / 100;
    charityLedger.push({
      charityId: `CHR-${String(charityLedger.length + 1).padStart(3, "0")}`,
      entryType: "ALLOCATION",
      sourcePaymentId: pay.paymentId,
      sourceAllocationId: allocId,
      amount: dist.charityShare,
      balanceAfter: charityRunningBalance,
      purpose: `1% charity allocation from ${pay.paymentId} (${pay.studentId})`,
      date: pay.paymentDate,
      recordedBy: "System Revenue Engine",
      createdAt: pay.createdAt,
    });
  });

  // Add one verified Charity disbursement entry
  if (charityRunningBalance >= 100) {
    charityRunningBalance =
      Math.round((charityRunningBalance - 100) * 100) / 100;
    charityLedger.push({
      charityId: `CHR-${String(charityLedger.length + 1).padStart(3, "0")}`,
      entryType: "DISBURSEMENT",
      amount: -100,
      balanceAfter: charityRunningBalance,
      beneficiary: "Student Textbook Assistance Grant (Demo)",
      purpose: "SSC Model Test workbook support for underprivileged learner",
      date: `${currentYear}-${currentMonthStr}-18`,
      recordedBy: "Super Administrator",
      createdAt: `${currentYear}-${currentMonthStr}-18T10:00:00.000Z`,
    });
  }

  // Build Teacher Settlements from allocations
  const curPeriod = `${currentYear}-${currentMonthStr}`;
  const prevPeriod = `${prevYear}-${prevMonthStr}`;

  const sumAlloc = (teacherId: string, period: string) =>
    revenueAllocations
      .filter((a) => a.teacherId === teacherId && a.allocationPeriod === period)
      .reduce(
        (acc, a) => ({
          rev: acc.rev + a.eligibleRevenue,
          share: acc.share + a.teacherShare,
        }),
        { rev: 0, share: 0 },
      );

  const t1Prev = sumAlloc("MIE-T001", prevPeriod);
  const t1Cur = sumAlloc("MIE-T001", curPeriod);
  const t2Cur = sumAlloc("MIE-T002", curPeriod);

  const teacherSettlements: TeacherSettlement[] = [
    {
      settlementId: "SET-001",
      teacherId: "MIE-T001",
      period: prevPeriod,
      batchIds: ["BAT-001"],
      eligibleCollectedRevenue: t1Prev.rev,
      teacherShare: t1Prev.share,
      previousOutstanding: 0,
      paidAmount: t1Prev.share,
      currentPayable: 0,
      settlementDate: `${prevYear}-${prevMonthStr}-28`,
      paymentMethod: "Bank Transfer",
      referenceNo: "STL-PREV-001",
      status: "Settled",
      remarks: "Previous month 66% cohort settlement completed",
      processedBy: "Super Administrator",
      createdAt: `${prevYear}-${prevMonthStr}-28T11:00:00.000Z`,
      updatedAt: `${prevYear}-${prevMonthStr}-28T11:00:00.000Z`,
    },
    {
      settlementId: "SET-002",
      teacherId: "MIE-T001",
      period: curPeriod,
      batchIds: ["BAT-001", "BAT-003"],
      eligibleCollectedRevenue: t1Cur.rev,
      teacherShare: t1Cur.share,
      previousOutstanding: 0,
      paidAmount: 2000,
      currentPayable: Math.max(0, t1Cur.share - 2000),
      settlementDate: `${currentYear}-${currentMonthStr}-20`,
      paymentMethod: "Bank Transfer",
      referenceNo: "STL-CUR-001",
      status: t1Cur.share > 2000 ? "Partially Settled" : "Settled",
      remarks: "Partial advance settlement paid",
      processedBy: "Super Administrator",
      createdAt: `${currentYear}-${currentMonthStr}-20T10:00:00.000Z`,
      updatedAt: isoNow,
    },
    {
      settlementId: "SET-003",
      teacherId: "MIE-T002",
      period: curPeriod,
      batchIds: ["BAT-002"],
      eligibleCollectedRevenue: t2Cur.rev,
      teacherShare: t2Cur.share,
      previousOutstanding: 0,
      paidAmount: 0,
      currentPayable: t2Cur.share,
      status: "Pending",
      remarks: "Awaiting month-end settlement disbursement",
      processedBy: "Super Administrator",
      createdAt: `${currentYear}-${currentMonthStr}-20T10:15:00.000Z`,
      updatedAt: isoNow,
    },
  ];

  const teacherSalaries: TeacherSalaryRecord[] = [
    {
      salaryId: "SAL-001",
      teacherId: "MIE-T003",
      period: prevPeriod,
      baseSalary: 28000,
      paidAmount: 28000,
      outstandingAmount: 0,
      paymentDate: `${prevYear}-${prevMonthStr}-29`,
      status: "Paid",
      processedBy: "Super Administrator",
      createdAt: `${prevYear}-${prevMonthStr}-29T09:00:00.000Z`,
    },
    {
      salaryId: "SAL-002",
      teacherId: "MIE-T003",
      period: curPeriod,
      baseSalary: 28000,
      paidAmount: 0,
      outstandingAmount: 28000,
      status: "Pending",
      processedBy: "Super Administrator",
      createdAt: `${currentYear}-${currentMonthStr}-01T09:00:00.000Z`,
    },
  ];

  const paymentApplications: PaymentApplication[] = [
    {
      applicationId: "APP-001",
      studentId: "MIE-S002",
      obligationId: "OBL-002",
      billingMonth: currentMonth,
      billingYear: currentYear,
      submitted: true,
      submissionDate: `${currentYear}-${currentMonthStr}-16`,
      referenceNumber: "MIE-APP-2026-001",
      reason: "Guardian medical travel; requested partial late fine exemption.",
      reviewStatus: "Approved",
      reviewedBy: "Super Administrator",
      reviewDate: `${currentYear}-${currentMonthStr}-18`,
      adminComments:
        "Approved ৳100 partial exemption after reviewing written request.",
      createdAt: `${currentYear}-${currentMonthStr}-16T06:00:00.000Z`,
      updatedAt: `${currentYear}-${currentMonthStr}-18T08:00:00.000Z`,
    },
    {
      applicationId: "APP-002",
      studentId: "MIE-S004",
      obligationId: "OBL-004",
      billingMonth: currentMonth,
      billingYear: currentYear,
      submitted: true,
      submissionDate: `${currentYear}-${currentMonthStr}-17`,
      referenceNumber: "MIE-APP-2026-002",
      reason:
        "Salary disbursement delay at guardian workplace; requested extension.",
      reviewStatus: "Under Review",
      adminComments:
        "Pending administrative decision; fine remains provisional.",
      createdAt: `${currentYear}-${currentMonthStr}-17T07:00:00.000Z`,
      updatedAt: isoNow,
    },
    {
      applicationId: "APP-003",
      studentId: "MIE-S004",
      obligationId: "OBL-010",
      billingMonth: prevMonth,
      billingYear: prevYear,
      submitted: true,
      submissionDate: `${prevYear}-${prevMonthStr}-22`,
      referenceNumber: "MIE-APP-2026-000",
      reason: "Verbal delay request submitted after 7 days overdue.",
      reviewStatus: "Rejected",
      reviewedBy: "Super Administrator",
      reviewDate: `${prevYear}-${prevMonthStr}-24`,
      adminComments:
        "Submitted past acceptable window without supporting note; fine applies.",
      createdAt: `${prevYear}-${prevMonthStr}-22T07:00:00.000Z`,
      updatedAt: `${prevYear}-${prevMonthStr}-24T07:00:00.000Z`,
    },
  ];

  const fineExemptions: FineExemption[] = [
    {
      exemptionId: "EXM-001",
      studentId: "MIE-S002",
      obligationId: "OBL-002",
      applicationId: "APP-001",
      exemptionType: "PARTIAL",
      originalFineSnapshot: 200,
      exemptionAmount: 100,
      finalFineAfterExemption: 100,
      approvedPeriod: `${currentYear}-${currentMonthStr}-16 to ${currentYear}-${currentMonthStr}-17`,
      reason: "Verified guardian medical emergency; 2 days exempted.",
      approvedBy: "Super Administrator",
      approvedDate: `${currentYear}-${currentMonthStr}-18`,
      status: "Approved",
      createdAt: `${currentYear}-${currentMonthStr}-18T08:05:00.000Z`,
    },
  ];

  const lateFines: LateFineRecord[] = feeObligations
    .filter((o) => o.originalFine > 0)
    .map((o, idx) => ({
      fineId: `FIN-${String(idx + 1).padStart(3, "0")}`,
      studentId: o.studentId,
      obligationId: o.obligationId,
      billingPeriod: `${o.billingYear}-${String(o.billingMonth).padStart(2, "0")}`,
      fineDate: evalDate,
      dailyRate: 50,
      chargeableDayCount: o.chargeableLateDays,
      calculatedAmount: o.originalFine,
      exemptedAmount: o.approvedExemption,
      finalAmount: o.finalFine,
      fineStatus: o.fineProvisional
        ? "Provisional"
        : o.approvedExemption > 0 && o.finalFine === 0
          ? "Exempted"
          : o.approvedExemption > 0
            ? "Partially Exempted"
            : o.paidFine >= o.finalFine && o.finalFine > 0
              ? "Paid"
              : "Applicable",
      calculationTimestamp: isoNow,
      remarks: o.fineProvisional
        ? "Application under review — provisional fine retained until admin decision."
        : undefined,
    }));

  const financialLedger: FinancialLedgerEntry[] = [];
  feeObligations.forEach((o, idx) => {
    financialLedger.push({
      ledgerId: `LDG-OBL-${String(idx + 1).padStart(3, "0")}`,
      studentId: o.studentId,
      obligationId: o.obligationId,
      entryType: "MONTHLY_FEE",
      debit: o.netPrincipal,
      credit: 0,
      openingBalance: 0,
      closingBalance: o.netPrincipal,
      description: `Monthly fee obligation (${o.billingYear}-${String(o.billingMonth).padStart(2, "0")})`,
      referenceId: o.obligationId,
      actorId: "System Billing Engine",
      createdAt: o.createdAt,
    });
  });
  payments.forEach((p, idx) => {
    financialLedger.push({
      ledgerId: `LDG-PAY-${String(idx + 1).padStart(3, "0")}`,
      studentId: p.studentId,
      obligationId: p.obligationId,
      paymentId: p.paymentId,
      entryType: "PAYMENT",
      debit: 0,
      credit: p.totalAmount,
      openingBalance: p.totalAmount,
      closingBalance: 0,
      description: `Payment received via ${p.paymentMethod} (Principal ৳${p.principalPaid}, Fine ৳${p.finePaid})`,
      referenceId: p.paymentId,
      actorId: p.receivedBy,
      createdAt: p.createdAt,
    });
  });

  // Opaque QR tokens (zero PII inside token value)
  const qrTokens: QRToken[] = [
    ...students.map((s, i) => ({
      qrTokenId: `QRT-S00${i + 1}`,
      tokenValue: `MIEQR-S${i + 1}-${crypto.createHash("sha256").update(`demo-seed-${s.studentId}`).digest("hex").slice(0, 12).toUpperCase()}`,
      personId: s.studentId,
      personType: "STUDENT" as const,
      status: "Active" as const,
      issuedAt: s.createdAt,
      issuedBy: "USR-SUPER-001",
    })),
    ...teachers.map((t, i) => ({
      qrTokenId: `QRT-T00${i + 1}`,
      tokenValue: `MIEQR-T${i + 1}-${crypto.createHash("sha256").update(`demo-seed-${t.teacherId}`).digest("hex").slice(0, 12).toUpperCase()}`,
      personId: t.teacherId,
      personType: "TEACHER" as const,
      status: "Active" as const,
      issuedAt: t.createdAt,
      issuedBy: "USR-SUPER-001",
    })),
    ...staff.map((st, i) => ({
      qrTokenId: `QRT-ST00${i + 1}`,
      tokenValue: `MIEQR-ST${i + 1}-${crypto.createHash("sha256").update(`demo-seed-${st.staffId}`).digest("hex").slice(0, 12).toUpperCase()}`,
      personId: st.staffId,
      personType: "STAFF" as const,
      status: "Active" as const,
      issuedAt: st.createdAt,
      issuedBy: "USR-SUPER-001",
    })),
  ];

  // 7-day attendance sessions & events (including today)
  const attendanceSessions: AttendanceSession[] = [];
  const attendanceEvents: AttendanceEvent[] = [];

  for (let d = 6; d >= 0; d--) {
    const dateStr = daysAgoDhaka(d, now);
    const presentCount = d === 0 ? 4 : d % 2 === 0 ? 5 : 4;
    students.slice(0, presentCount).forEach((s, idx) => {
      const attId = `ATT-${dateStr.replace(/-/g, "")}-${s.studentId}`;
      const entryIso = `${dateStr}T02:0${idx}:00.000Z`; // 08:0x AM Asia/Dhaka
      const isIncompleteToday = d === 0 && idx === presentCount - 1;
      const exitIso = isIncompleteToday
        ? undefined
        : `${dateStr}T04:0${idx}:00.000Z`;
      attendanceSessions.push({
        attendanceId: attId,
        personId: s.studentId,
        personName: s.fullName,
        personType: "STUDENT",
        batchId: s.batchIds[0],
        date: dateStr,
        entryTimestamp: entryIso,
        exitTimestamp: exitIso,
        durationMinutes: exitIso ? 120 : undefined,
        status: isIncompleteToday
          ? "Incomplete Session"
          : idx === 2
            ? "Late"
            : "Present",
        entryOperatorId: "MIE-ST001",
        exitOperatorId: exitIso ? "MIE-ST001" : undefined,
        qrTokenId: s.qrTokenId ?? "QRT-S001",
        createdAt: entryIso,
        updatedAt: exitIso ?? entryIso,
      });
      attendanceEvents.push({
        attendanceEventId: `AEV-${attId}-IN`,
        attendanceId: attId,
        personId: s.studentId,
        personType: "STUDENT",
        qrTokenId: s.qrTokenId ?? "QRT-S001",
        eventType: "ENTRY",
        eventTimestamp: entryIso,
        operatorId: "MIE-ST001",
        deviceReference: "Reception Gate Tablet",
        status: "Recorded",
        createdAt: entryIso,
      });
      if (exitIso) {
        attendanceEvents.push({
          attendanceEventId: `AEV-${attId}-OUT`,
          attendanceId: attId,
          personId: s.studentId,
          personType: "STUDENT",
          qrTokenId: s.qrTokenId ?? "QRT-S001",
          eventType: "EXIT",
          eventTimestamp: exitIso,
          operatorId: "MIE-ST001",
          deviceReference: "Reception Gate Tablet",
          status: "Recorded",
          createdAt: exitIso,
        });
      }
    });
  }

  // Add today's teacher attendance
  const tAttId = `ATT-${todayDhaka.replace(/-/g, "")}-MIE-T001`;
  attendanceSessions.push({
    attendanceId: tAttId,
    personId: "MIE-T001",
    personName: teachers[0].fullName,
    personType: "TEACHER",
    batchId: "BAT-001",
    date: todayDhaka,
    entryTimestamp: `${todayDhaka}T01:50:00.000Z`,
    status: "Incomplete Session",
    entryOperatorId: "MIE-ST001",
    qrTokenId: "QRT-T001",
    createdAt: `${todayDhaka}T01:50:00.000Z`,
    updatedAt: `${todayDhaka}T01:50:00.000Z`,
  });

  const googleSyncLogs: GoogleSyncLog[] = [
    {
      syncLogId: "SYN-001",
      sourceRecordId:
        attendanceSessions[attendanceSessions.length - 1]?.attendanceId ??
        "ATT-001",
      destination: "TeacherAttendance",
      operationType: "CREATE",
      status: "Synced",
      attemptCount: 1,
      lastAttemptAt: isoNow,
      payloadSummary: "MIE-T001 ENTRY recorded",
      createdAt: isoNow,
    },
    {
      syncLogId: "SYN-002",
      sourceRecordId: `ATT-${todayDhaka.replace(/-/g, "")}-MIE-S001`,
      destination: "StudentAttendance",
      operationType: "UPDATE",
      status: "Synced",
      attemptCount: 1,
      lastAttemptAt: isoNow,
      payloadSummary: "MIE-S001 ENTRY/EXIT session synced",
      createdAt: isoNow,
    },
    {
      syncLogId: "SYN-003",
      sourceRecordId: `ATT-${todayDhaka.replace(/-/g, "")}-MIE-S004`,
      destination: "StudentAttendance",
      operationType: "CREATE",
      status: "Failed",
      attemptCount: 2,
      lastAttemptAt: isoNow,
      errorCode: "APPS_SCRIPT_NOT_DEPLOYED",
      errorMessage:
        "Awaiting institutional Google Apps Script deployment URL configuration.",
      payloadSummary: "MIE-S004 ENTRY queued for Google Sheets sync",
      createdAt: isoNow,
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      auditId: "AUD-001",
      userId: "USR-SUPER-001",
      userName: "Super Administrator",
      userRole: "SUPER_ADMIN",
      actionType: "EXEMPTION_APPROVED",
      affectedEntity: "FineExemption",
      affectedRecordId: "EXM-001",
      previousValue: { finalFine: 200 },
      updatedValue: { approvedExemption: 100, finalFine: 100 },
      timestamp: `${currentYear}-${currentMonthStr}-18T08:05:00.000Z`,
      requestId: "req-seed-001",
    },
    {
      auditId: "AUD-002",
      userId: "USR-SUPER-001",
      userName: "Super Administrator",
      userRole: "SUPER_ADMIN",
      actionType: "PAYMENT_RECORDED",
      affectedEntity: "Payment",
      affectedRecordId: "PAY-002",
      updatedValue: {
        studentId: "MIE-S002",
        principalPaid: 1500,
        finePaid: 100,
      },
      timestamp: `${currentYear}-${currentMonthStr}-19T08:40:00.000Z`,
      requestId: "req-seed-002",
    },
    {
      auditId: "AUD-003",
      userId: "USR-SUPER-001",
      userName: "Super Administrator",
      userRole: "SUPER_ADMIN",
      actionType: "SETTLEMENT_UPDATED",
      affectedEntity: "TeacherSettlement",
      affectedRecordId: "SET-002",
      updatedValue: { teacherId: "MIE-T001", paidAmount: 2000 },
      timestamp: `${currentYear}-${currentMonthStr}-20T10:00:00.000Z`,
      requestId: "req-seed-003",
    },
  ];

  // Academic Exams (Weekly, Monthly, Model Tests) for Leaderboards & Report Cards
  const exams: ExamRecord[] = [
    {
      examId: "EXM-001",
      title: "Weekly Quiz 01 — Physics & Motion",
      examType: "WEEKLY",
      className: "Class 10",
      batchId: "BAT-001",
      subjectId: "SUB-001",
      examDate: `${currentYear}-${currentMonthStr}-06`,
      totalMarks: 50,
      passMarks: 17,
      createdBy: "USR-SUPER-001",
      createdAt: `${currentYear}-${currentMonthStr}-06T10:00:00.000Z`,
      updatedAt: `${currentYear}-${currentMonthStr}-06T10:00:00.000Z`,
    },
    {
      examId: "EXM-002",
      title: "Weekly Quiz 02 — General Mathematics",
      examType: "WEEKLY",
      className: "Class 10",
      batchId: "BAT-001",
      subjectId: "SUB-003",
      examDate: `${currentYear}-${currentMonthStr}-13`,
      totalMarks: 50,
      passMarks: 17,
      createdBy: "USR-SUPER-001",
      createdAt: `${currentYear}-${currentMonthStr}-13T10:00:00.000Z`,
      updatedAt: `${currentYear}-${currentMonthStr}-13T10:00:00.000Z`,
    },
    {
      examId: "EXM-003",
      title: "Monthly Evaluation — Chemistry",
      examType: "MONTHLY",
      className: "Class 10",
      batchId: "BAT-001",
      subjectId: "SUB-002",
      examDate: `${currentYear}-${currentMonthStr}-18`,
      totalMarks: 100,
      passMarks: 33,
      createdBy: "USR-SUPER-001",
      createdAt: `${currentYear}-${currentMonthStr}-18T10:00:00.000Z`,
      updatedAt: `${currentYear}-${currentMonthStr}-18T10:00:00.000Z`,
    },
    {
      examId: "EXM-004",
      title: "SSC Full Model Test 01",
      examType: "MODEL_TEST",
      className: "Class 10",
      batchId: "BAT-001",
      subjectId: "SUB-001",
      examDate: `${prevYear}-${prevMonthStr}-24`,
      totalMarks: 100,
      passMarks: 33,
      createdBy: "USR-SUPER-001",
      createdAt: `${prevYear}-${prevMonthStr}-24T10:00:00.000Z`,
      updatedAt: `${prevYear}-${prevMonthStr}-24T10:00:00.000Z`,
    },
    {
      examId: "EXM-005",
      title: "Weekly Quiz — HSC ICT Logic Gates",
      examType: "WEEKLY",
      className: "Class 12",
      batchId: "BAT-002",
      subjectId: "SUB-004",
      examDate: `${currentYear}-${currentMonthStr}-09`,
      totalMarks: 50,
      passMarks: 17,
      createdBy: "USR-SUPER-001",
      createdAt: `${currentYear}-${currentMonthStr}-09T10:00:00.000Z`,
      updatedAt: `${currentYear}-${currentMonthStr}-09T10:00:00.000Z`,
    },
    {
      examId: "EXM-006",
      title: "Monthly Exam — HSC ICT Programming",
      examType: "MONTHLY",
      className: "Class 12",
      batchId: "BAT-002",
      subjectId: "SUB-004",
      examDate: `${currentYear}-${currentMonthStr}-17`,
      totalMarks: 100,
      passMarks: 33,
      createdBy: "USR-SUPER-001",
      createdAt: `${currentYear}-${currentMonthStr}-17T10:00:00.000Z`,
      updatedAt: `${currentYear}-${currentMonthStr}-17T10:00:00.000Z`,
    },
    {
      examId: "EXM-007",
      title: "HSC Pre-Board Model Test",
      examType: "MODEL_TEST",
      className: "Class 12",
      batchId: "BAT-002",
      subjectId: "SUB-004",
      examDate: `${prevYear}-${prevMonthStr}-22`,
      totalMarks: 100,
      passMarks: 33,
      createdBy: "USR-SUPER-001",
      createdAt: `${prevYear}-${prevMonthStr}-22T10:00:00.000Z`,
      updatedAt: `${prevYear}-${prevMonthStr}-22T10:00:00.000Z`,
    },
    {
      examId: "EXM-008",
      title: "Monthly Assessment — English Foundation",
      examType: "MONTHLY",
      className: "Class 8",
      batchId: "BAT-004",
      subjectId: "SUB-005",
      examDate: `${currentYear}-${currentMonthStr}-15`,
      totalMarks: 100,
      passMarks: 33,
      createdBy: "USR-SUPER-001",
      createdAt: `${currentYear}-${currentMonthStr}-15T10:00:00.000Z`,
      updatedAt: `${currentYear}-${currentMonthStr}-15T10:00:00.000Z`,
    },
  ];

  const examScores: ExamScore[] = [
    // EXM-001 (Class 10 Weekly Physics / 50) -> S001 1st
    {
      scoreId: "SCR-001",
      examId: "EXM-001",
      studentId: "MIE-S001",
      obtainedMarks: 47,
      remarks: "Outstanding accuracy",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    {
      scoreId: "SCR-002",
      examId: "EXM-001",
      studentId: "MIE-S003",
      obtainedMarks: 44,
      remarks: "Strong analytical steps",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    {
      scoreId: "SCR-003",
      examId: "EXM-001",
      studentId: "MIE-S006",
      obtainedMarks: 39,
      remarks: "Good effort",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    // EXM-002 (Class 10 Weekly Math / 50) -> S001 1st
    {
      scoreId: "SCR-004",
      examId: "EXM-002",
      studentId: "MIE-S001",
      obtainedMarks: 48,
      remarks: "Top scorer",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    {
      scoreId: "SCR-005",
      examId: "EXM-002",
      studentId: "MIE-S003",
      obtainedMarks: 46,
      remarks: "Very good",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    {
      scoreId: "SCR-006",
      examId: "EXM-002",
      studentId: "MIE-S006",
      obtainedMarks: 41,
      remarks: "Steady improvement",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    // EXM-003 (Class 10 Monthly Chemistry / 100) -> S003 1st
    {
      scoreId: "SCR-007",
      examId: "EXM-003",
      studentId: "MIE-S001",
      obtainedMarks: 89,
      remarks: "Excellent",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    {
      scoreId: "SCR-008",
      examId: "EXM-003",
      studentId: "MIE-S003",
      obtainedMarks: 93,
      remarks: "Highest in Chemistry",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    {
      scoreId: "SCR-009",
      examId: "EXM-003",
      studentId: "MIE-S006",
      obtainedMarks: 78,
      remarks: "Revise organic reactions",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    // EXM-004 (Class 10 Prev Month Model Test / 100) -> S001 1st
    {
      scoreId: "SCR-010",
      examId: "EXM-004",
      studentId: "MIE-S001",
      obtainedMarks: 94,
      remarks: "Board-ready performance",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    {
      scoreId: "SCR-011",
      examId: "EXM-004",
      studentId: "MIE-S003",
      obtainedMarks: 88,
      remarks: "Strong overall",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    {
      scoreId: "SCR-012",
      examId: "EXM-004",
      studentId: "MIE-S006",
      obtainedMarks: 80,
      remarks: "Consistent A+",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    // EXM-005 (Class 12 Weekly ICT / 50) -> S002 1st
    {
      scoreId: "SCR-013",
      examId: "EXM-005",
      studentId: "MIE-S002",
      obtainedMarks: 46,
      remarks: "Clean circuit diagrams",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    {
      scoreId: "SCR-014",
      examId: "EXM-005",
      studentId: "MIE-S004",
      obtainedMarks: 41,
      remarks: "Good grasp of Boolean algebra",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    // EXM-006 (Class 12 Monthly ICT / 100) -> S002 1st
    {
      scoreId: "SCR-015",
      examId: "EXM-006",
      studentId: "MIE-S002",
      obtainedMarks: 91,
      remarks: "Excellent C programming logic",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    {
      scoreId: "SCR-016",
      examId: "EXM-006",
      studentId: "MIE-S004",
      obtainedMarks: 82,
      remarks: "Good improvement",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    // EXM-007 (Class 12 Prev Month Model Test / 100) -> S004 1st
    {
      scoreId: "SCR-017",
      examId: "EXM-007",
      studentId: "MIE-S002",
      obtainedMarks: 85,
      remarks: "Strong MCQ score",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    {
      scoreId: "SCR-018",
      examId: "EXM-007",
      studentId: "MIE-S004",
      obtainedMarks: 89,
      remarks: "Top in pre-board test",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
    // EXM-008 (Class 8 Monthly English / 100) -> S005 1st
    {
      scoreId: "SCR-019",
      examId: "EXM-008",
      studentId: "MIE-S005",
      obtainedMarks: 87,
      remarks: "Great writing fluency",
      recordedBy: "Super Administrator",
      recordedAt: isoNow,
    },
  ];

  // Weekly Class Routine Slots
  const classRoutines: ClassRoutineSlot[] = [
    {
      slotId: "RTN-001",
      batchId: "BAT-001",
      className: "Class 10",
      subjectId: "SUB-001",
      teacherId: "MIE-T001",
      dayOfWeek: "Saturday",
      startTime: "16:00",
      endTime: "17:15",
      room: "Room 201",
      notes: "Physics Theory & Numericals",
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      slotId: "RTN-002",
      batchId: "BAT-001",
      className: "Class 10",
      subjectId: "SUB-003",
      teacherId: "MIE-T001",
      dayOfWeek: "Monday",
      startTime: "16:00",
      endTime: "17:15",
      room: "Room 201",
      notes: "General & Higher Mathematics",
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      slotId: "RTN-003",
      batchId: "BAT-001",
      className: "Class 10",
      subjectId: "SUB-002",
      teacherId: "MIE-T003",
      dayOfWeek: "Wednesday",
      startTime: "16:00",
      endTime: "17:15",
      room: "Room 201",
      notes: "Chemistry Concepts & Equations",
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      slotId: "RTN-004",
      batchId: "BAT-002",
      className: "Class 12",
      subjectId: "SUB-004",
      teacherId: "MIE-T002",
      dayOfWeek: "Sunday",
      startTime: "18:00",
      endTime: "19:30",
      room: "ICT Lab 01",
      notes: "Digital Logic & C Programming",
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      slotId: "RTN-005",
      batchId: "BAT-002",
      className: "Class 12",
      subjectId: "SUB-004",
      teacherId: "MIE-T002",
      dayOfWeek: "Tuesday",
      startTime: "18:00",
      endTime: "19:30",
      room: "ICT Lab 01",
      notes: "Web Design & HTML/SQL Practice",
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      slotId: "RTN-006",
      batchId: "BAT-002",
      className: "Class 12",
      subjectId: "SUB-004",
      teacherId: "MIE-T002",
      dayOfWeek: "Thursday",
      startTime: "18:00",
      endTime: "19:30",
      room: "ICT Lab 01",
      notes: "Board Question Solving & Quiz",
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      slotId: "RTN-007",
      batchId: "BAT-004",
      className: "Class 8",
      subjectId: "SUB-005",
      teacherId: "MIE-T003",
      dayOfWeek: "Saturday",
      startTime: "14:30",
      endTime: "15:45",
      room: "Room 104",
      notes: "English Grammar & Composition",
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      slotId: "RTN-008",
      batchId: "BAT-004",
      className: "Class 8",
      subjectId: "SUB-003",
      teacherId: "MIE-T001",
      dayOfWeek: "Tuesday",
      startTime: "14:30",
      endTime: "15:45",
      room: "Room 104",
      notes: "Junior Mathematics Foundation",
      createdAt: isoNow,
      updatedAt: isoNow,
    },
  ];

  // Auto-provision salted scrypt Student Portal accounts for all seeded students
  const studentAccounts: StudentPortalAccount[] = students.map((s) => {
    const salt = crypto.randomBytes(16).toString("hex");
    const randomInitial = crypto.randomBytes(12).toString("hex");
    const hash = crypto.scryptSync(randomInitial, salt, 64).toString("hex");
    return {
      studentId: s.studentId,
      passwordHash: hash,
      passwordSalt: salt,
      status: "Active",
      mustChangePassword: true,
      createdAt: s.createdAt,
      updatedAt: isoNow,
    };
  });

  const studentPaymentRequests: StudentPaymentRequest[] = [
    {
      requestId: "SPR-001",
      studentId: "MIE-S003",
      obligationId: "OBL-003",
      billingMonth: currentMonth,
      billingYear: currentYear,
      amount: 1000,
      principalPortion: 1000,
      finePortion: 0,
      paymentMethod: "Mobile Financial Services",
      providerName: "bKash",
      senderAccount: "01733-567890",
      transactionId: "BKS9X4421M",
      note: "Remaining balance for current month tuition",
      status: "Pending",
      submittedAt: isoNow,
    },
  ];

  return {
    version: 1,
    stateVersion: 1,
    bootstrapped: false,
    users: [],
    students,
    teachers,
    staff,
    courses,
    subjects,
    academicSessions,
    batches,
    enrollments,
    teacherAssignments,
    feeStructures,
    discounts,
    feeObligations,
    payments,
    financialLedger,
    lateFines,
    paymentApplications,
    fineExemptions,
    revenueAllocations,
    teacherSettlements,
    teacherSalaries,
    charityLedger,
    expenses: [
      {
        expenseId: "EXP-001",
        title: "Coaching Center Monthly Rent (Demo)",
        category: "Rent",
        amount: 6000,
        expenseDate: `${currentYear}-${currentMonthStr}-02`,
        billingMonth: currentMonth,
        billingYear: currentYear,
        paymentMethod: "Bank Transfer",
        paidTo: "Building Landlord",
        referenceNo: "RENT-DEMO-01",
        notes: "Monthly classroom floor rent",
        recordedBy: "System Demo",
        createdAt: isoNow,
        updatedAt: isoNow,
      },
      {
        expenseId: "EXP-002",
        title: "Electricity & Broadband Internet (Demo)",
        category: "Utilities",
        amount: 1800,
        expenseDate: `${currentYear}-${currentMonthStr}-04`,
        billingMonth: currentMonth,
        billingYear: currentYear,
        paymentMethod: "Mobile Financial Services",
        paidTo: "DESCO / ISP",
        referenceNo: "UTIL-DEMO-02",
        notes: "Classroom AC, lights & Wi-Fi",
        recordedBy: "System Demo",
        createdAt: isoNow,
        updatedAt: isoNow,
      },
      {
        expenseId: "EXP-003",
        title: "Question Paper & Sheet Printing (Demo)",
        category: "Printing & Stationery",
        amount: 750,
        expenseDate: `${prevYear}-${prevMonthStr}-18`,
        billingMonth: prevMonth,
        billingYear: prevYear,
        paymentMethod: "Cash",
        paidTo: "Campus Print Corner",
        notes: "Weekly test question sheets & markers",
        recordedBy: "System Demo",
        createdAt: isoNow,
        updatedAt: isoNow,
      },
    ],
    qrTokens,
    attendanceSessions,
    attendanceEvents,
    googleSyncLogs,
    exams,
    examScores,
    classRoutines,
    studentAccounts,
    studentPaymentRequests,
    idCounters: {
      student: students.length,
      teacher: teachers.length,
      staff: staff.length,
      payment: payments.length,
      obligation: feeObligations.length,
    },
    auditLogs,
    systemSettings: {
      institutionNameEn: "Mentorium: Institute of Excellence",
      institutionNameBn: "মেন্টোরিয়াম: ইনস্টিটিউট অফ এক্সিলেন্স",
      currency: "BDT",
      currencySymbol: "৳",
      timezone: "Asia/Dhaka",
      defaultLanguage: "en",
      paymentWindowStartDay: 5,
      paymentWindowEndDay: 15,
      lateFineStartDay: 16,
      postpaidPaymentWindowStartDay: POSTPAID_PAYMENT_WINDOW_START_DAY,
      postpaidPaymentWindowEndDay: POSTPAID_PAYMENT_WINDOW_END_DAY,
      postpaidLateFineStartDay: POSTPAID_LATE_FINE_START_DAY,
      prepaidTransitionYear: PREPAID_TRANSITION_YEAR,
      dailyLateFineBdt: 50,
      revenueShareTeacherPct: 66,
      revenueShareMentoriumPct: 33,
      revenueShareCharityPct: 1,
      googleSheetsConnected: false,
      googleIntegrationMode: "LOCAL_STORAGE_ADAPTER",
      spreadsheetMaskedId: "Not connected — deploy apps-script/ first",
      demoMode: true,
    },
    websiteSettings: normalizeWebsiteSettings(DEFAULT_WEBSITE_SETTINGS),
    admissionInquiries: [
      {
        inquiryId: "INQ-0001",
        studentName: "Tanvir Ahmed (Demo)",
        studentClass: "Class 10",
        phone: "01711-000111",
        courseInterest: "Class 9–10 Science Comprehensive",
        batchInterest: "SSC-27 Morning Science A",
        message:
          "Interested in morning science batch schedule and monthly fee details.",
        status: "New",
        createdAt: new Date(Date.now() - 86_400_000).toISOString(),
        updatedAt: new Date(Date.now() - 86_400_000).toISOString(),
      },
      {
        inquiryId: "INQ-0002",
        studentName: "Nadia Sultana (Demo)",
        studentClass: "Class 12",
        phone: "01812-000222",
        courseInterest: "HSC ICT Intensive Program",
        batchInterest: "HSC-26 ICT Afternoon Pro",
        message:
          "Guardian requested callback regarding sibling discount and ICT lab timing.",
        status: "Contacted",
        notes: "Spoke with guardian; scheduled campus visit for Saturday.",
        createdAt: new Date(Date.now() - 172_800_000).toISOString(),
        updatedAt: new Date(Date.now() - 86_400_000).toISOString(),
      },
    ],
    quizLeaderboard: [],
    publicVisitorHashes: [],
    backups: [],
  };
}

/**
 * Ensures older JSON stores or remote Google Sheet snapshots seamlessly receive new collections
 * and auto-provision Student Portal accounts for any existing students missing one.
 */
function normalizeDatabaseSchema(db: MmsDatabaseSchema): MmsDatabaseSchema {
  if (!Array.isArray(db.exams)) db.exams = [];
  if (!Array.isArray(db.examScores)) db.examScores = [];
  if (!Array.isArray(db.classRoutines)) db.classRoutines = [];
  if (!Array.isArray(db.studentAccounts)) db.studentAccounts = [];
  if (!Array.isArray(db.studentPaymentRequests)) db.studentPaymentRequests = [];
  if (!Array.isArray(db.expenses)) db.expenses = [];
  else db.expenses = db.expenses.map((e) => normalizeExpenseRecord(e));
  if (!Array.isArray(db.admissionInquiries)) db.admissionInquiries = [];
  if (!Array.isArray(db.quizLeaderboard)) db.quizLeaderboard = [];
  if (!Array.isArray(db.publicVisitorHashes)) db.publicVisitorHashes = [];
  if (!Array.isArray(db.nfcCards)) db.nfcCards = [];
  if (!Array.isArray(db.nfcPairingRequests)) db.nfcPairingRequests = [];
  db.websiteSettings = normalizeWebsiteSettings(db.websiteSettings, {
    includeDefaultOffers: Boolean(db.systemSettings?.demoMode),
  });

  if (Array.isArray(db.batches)) {
    for (const b of db.batches) {
      if (b && b.visibility !== "PUBLIC" && b.visibility !== "PRIVATE") {
        b.visibility = "PUBLIC";
      }
    }
  }

  const existingIds = new Set(db.studentAccounts.map((a) => a.studentId));
  const nowIso = new Date().toISOString();
  for (const st of db.students) {
    if (!existingIds.has(st.studentId)) {
      const salt = crypto.randomBytes(16).toString("hex");
      const hash = crypto
        .scryptSync(crypto.randomBytes(12).toString("hex"), salt, 64)
        .toString("hex");
      db.studentAccounts.push({
        studentId: st.studentId,
        passwordHash: hash,
        passwordSalt: salt,
        status: "Active",
        mustChangePassword: true,
        createdAt: st.createdAt || nowIso,
        updatedAt: nowIso,
      });
      existingIds.add(st.studentId);
    }
  }

  // Ensure dual-phase billing policy fields exist (2026 Postpaid 1st–10th next month -> Jan 2027+ Same-Month 5th–15th)
  if (db.systemSettings) {
    if (db.systemSettings.postpaidPaymentWindowStartDay == null) {
      db.systemSettings.postpaidPaymentWindowStartDay =
        POSTPAID_PAYMENT_WINDOW_START_DAY;
    }
    if (db.systemSettings.postpaidPaymentWindowEndDay == null) {
      db.systemSettings.postpaidPaymentWindowEndDay =
        POSTPAID_PAYMENT_WINDOW_END_DAY;
    }
    if (db.systemSettings.postpaidLateFineStartDay == null) {
      db.systemSettings.postpaidLateFineStartDay = POSTPAID_LATE_FINE_START_DAY;
    }
    if (db.systemSettings.prepaidTransitionYear == null) {
      db.systemSettings.prepaidTransitionYear = PREPAID_TRANSITION_YEAR;
    }
  }

  // Seamlessly align any legacy stored obligations whose window/due dates predate the 2026 Postpaid policy
  const transitionYear =
    db.systemSettings?.prepaidTransitionYear ?? PREPAID_TRANSITION_YEAR;
  const dailyRate = db.systemSettings?.dailyLateFineBdt ?? 50;
  const todayDhaka = getDhakaDateString();
  if (Array.isArray(db.feeObligations)) {
    for (const obl of db.feeObligations) {
      const expected = resolveBillingSchedule(
        obl.billingYear,
        obl.billingMonth,
        { transitionYear },
      );
      if (
        obl.paymentWindowStart !== expected.paymentWindowStart ||
        obl.dueDate !== expected.dueDate
      ) {
        const calc = calculateMonthlyFineAndStatus({
          billingYear: obl.billingYear,
          billingMonth: obl.billingMonth,
          netPrincipal: obl.netPrincipal,
          paidPrincipal: obl.paidPrincipal,
          paidFine: obl.paidFine,
          evaluationDateDhaka: obl.lastFineCalculatedDate || todayDhaka,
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
      }
    }
  }

  return db;
}

class MmsRepository {
  private db: MmsDatabaseSchema | null = null;
  private testDb: MmsDatabaseSchema | null = null;
  private writeQueue: Promise<void> = Promise.resolve();
  private hydrationPromise: Promise<void> | null = null;
  private hydratedFromRemote = false;
  private lastRemoteLoadAt = 0;

  private ensureDirs() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(BACKUP_DIR))
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }

  private getConfiguredRemoteUrl(db?: MmsDatabaseSchema | null): string {
    const saved = (db?.systemSettings?.appsScriptWebAppUrl || "").trim();
    if (saved) return saved;
    return (process.env.MMS_APPS_SCRIPT_URL || "").trim();
  }

  public getStateVersion(): number {
    return this.load().stateVersion ?? 0;
  }

  private async fetchAndApplyRemoteState(remoteUrl: string): Promise<void> {
    const localDb = this.loadLive();
    const res = await invokeAppsScript<RemoteStateLoadData>(
      remoteUrl,
      "state.load",
      {},
      "MMS Serverless Hydrator",
    );
    if (
      res.data?.exists &&
      Array.isArray(res.data.chunks) &&
      res.data.chunks.length > 0
    ) {
      const rawJson = reassembleChunks(res.data.chunks);
      const parsed = JSON.parse(rawJson) as MmsDatabaseSchema;
      if (
        parsed &&
        Array.isArray(parsed.students) &&
        Array.isArray(parsed.users)
      ) {
        const remoteVer =
          typeof parsed.stateVersion === "number" ? parsed.stateVersion : 1;
        const localVer =
          typeof localDb.stateVersion === "number" ? localDb.stateVersion : 0;
        const replacingLocalDemoWithReal =
          Boolean(localDb.systemSettings?.demoMode) &&
          !Boolean(parsed.systemSettings?.demoMode);

        // Never overwrite a newer local mutation with a stale remote snapshot
        if (
          !replacingLocalDemoWithReal &&
          !shouldAcceptRemoteSnapshot({
            hasHydratedBefore: this.hydratedFromRemote,
            localStateVersion: localVer,
            remoteStateVersion: remoteVer,
            localWebsiteUpdatedAt: localDb.websiteSettings?.updatedAt,
            remoteWebsiteUpdatedAt: parsed.websiteSettings?.updatedAt,
          })
        ) {
          this.lastRemoteLoadAt = Date.now();
          return;
        }

        // Preserve newer local websiteSettings if remote snapshot lags behind a recent CMS save
        const localSiteUpdatedAt = localDb.websiteSettings?.updatedAt || "";
        const remoteSiteUpdatedAt = parsed.websiteSettings?.updatedAt || "";
        if (
          localSiteUpdatedAt &&
          (!remoteSiteUpdatedAt || localSiteUpdatedAt > remoteSiteUpdatedAt)
        ) {
          parsed.websiteSettings = localDb.websiteSettings;
        }

        parsed.systemSettings = {
          ...localDb.systemSettings,
          ...parsed.systemSettings,
          appsScriptWebAppUrl: remoteUrl,
          googleSheetsConnected: true,
          googleIntegrationMode: "APPS_SCRIPT_WEB_APP",
          ...(res.data.spreadsheetName
            ? { connectedSpreadsheetName: res.data.spreadsheetName }
            : {}),
          ...(res.data.spreadsheetUrl
            ? { connectedSpreadsheetUrl: res.data.spreadsheetUrl }
            : {}),
          ...(res.data.ownerEmail
            ? { connectedGoogleEmail: res.data.ownerEmail }
            : {}),
        };
        parsed.stateVersion = Math.max(remoteVer, localVer);
        this.db = normalizeDatabaseSchema(parsed);
        this.persistSync();
      }
    }
    this.lastRemoteLoadAt = Date.now();
  }

  /**
   * Hydrates repository state from the user's connected Google Sheet (_MMS_State).
   * On serverless runtimes (Netlify Functions), keeps warm Lambda containers consistent by:
   * - Refreshing immediately whenever `force` is true (always before writes)
   * - Refreshing immediately whenever the caller's `minVersion` exceeds cached `stateVersion`
   * - Refreshing reads automatically when cached state is older than 4 seconds
   */
  public async ensureHydrated(options?: {
    force?: boolean;
    minVersion?: number;
    allowDuringTestingMode?: boolean;
  }): Promise<void> {
    if (this.isTestingMode() && !options?.allowDuringTestingMode) {
      return;
    }
    const force = Boolean(options?.force);
    const minVersion =
      typeof options?.minVersion === "number" && options.minVersion > 0
        ? options.minVersion
        : 0;

    const localDb = this.loadLive();
    const remoteUrl = this.getConfiguredRemoteUrl(localDb);
    if (!remoteUrl || !validateAppsScriptWebAppUrl(remoteUrl).valid) {
      this.hydratedFromRemote = true;
      return;
    }

    const currentVersion = localDb.stateVersion ?? 0;
    const staleThresholdMs = isServerlessRuntime() ? 4000 : 15000;
    const isStaleRemote =
      minVersion > currentVersion ||
      Date.now() - this.lastRemoteLoadAt > staleThresholdMs;

    if (!force && this.hydratedFromRemote && !isStaleRemote) {
      return;
    }

    // If a refresh is already running:
    // - Non-forced callers coalesce onto it.
    // - Forced callers (writes) wait for it to finish, then run a fresh read so writes never see stale state.
    if (this.hydrationPromise) {
      await this.hydrationPromise;
      if (!force) {
        const refreshedVersion = this.db?.stateVersion ?? 0;
        if (minVersion <= refreshedVersion) return;
      }
    }

    const runRefresh = (async () => {
      try {
        await this.fetchAndApplyRemoteState(remoteUrl);
      } catch (err) {
        console.warn(
          "[MMS] Remote Google Sheet hydration skipped:",
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        this.hydratedFromRemote = true;
      }
    })();

    this.hydrationPromise = runRefresh;
    try {
      await runRefresh;
    } finally {
      if (this.hydrationPromise === runRefresh) {
        this.hydrationPromise = null;
      }
    }
  }

  public async pushRemoteState(
    remoteUrl: string,
    actorName: string,
  ): Promise<RemoteStateSaveData | undefined> {
    const db = this.load();
    const chunks = chunkString(JSON.stringify(db), 40000);
    const res = await invokeAppsScript<RemoteStateSaveData>(
      remoteUrl,
      "state.save",
      { chunks },
      actorName,
    );
    this.hydratedFromRemote = true;
    this.lastRemoteLoadAt = Date.now();
    return res.data;
  }

  public async pullRemoteState(
    remoteUrl: string,
    actorName: string,
  ): Promise<{
    restored: boolean;
    savedAt: string;
    studentCount: number;
    paymentCount: number;
  }> {
    const res = await invokeAppsScript<RemoteStateLoadData>(
      remoteUrl,
      "state.load",
      {},
      actorName,
    );
    if (
      !res.data?.exists ||
      !Array.isArray(res.data.chunks) ||
      res.data.chunks.length === 0
    ) {
      throw new Error(
        'No saved MMS state snapshot was found in your Google Sheet yet. Click "Sync All Data to Sheet" first.',
      );
    }
    const rawJson = reassembleChunks(res.data.chunks);
    const parsed = JSON.parse(rawJson) as MmsDatabaseSchema;
    if (
      !parsed ||
      !Array.isArray(parsed.students) ||
      !Array.isArray(parsed.users)
    ) {
      throw new Error("Saved Google Sheet state snapshot is malformed.");
    }

    const current = this.load();
    // Preserve current active admin accounts if the remote snapshot has no users
    if (parsed.users.length === 0) {
      parsed.users = current.users;
      parsed.bootstrapped = current.bootstrapped;
    }
    parsed.systemSettings = {
      ...current.systemSettings,
      ...parsed.systemSettings,
      appsScriptWebAppUrl: remoteUrl,
      googleSheetsConnected: true,
      googleIntegrationMode: "APPS_SCRIPT_WEB_APP",
      ...(res.data.spreadsheetName
        ? { connectedSpreadsheetName: res.data.spreadsheetName }
        : {}),
      ...(res.data.spreadsheetUrl
        ? { connectedSpreadsheetUrl: res.data.spreadsheetUrl }
        : {}),
      ...(res.data.ownerEmail
        ? { connectedGoogleEmail: res.data.ownerEmail }
        : {}),
    };
    this.db = normalizeDatabaseSchema(parsed);
    this.hydratedFromRemote = true;
    this.lastRemoteLoadAt = Date.now();
    this.persistSync();
    return {
      restored: true,
      savedAt: res.data.savedAt || new Date().toISOString(),
      studentCount: parsed.students.length,
      paymentCount: parsed.payments.length,
    };
  }

  public loadLive(): MmsDatabaseSchema {
    if (this.db) return this.db;
    this.ensureDirs();
    if (fs.existsSync(STORE_PATH)) {
      try {
        const raw = fs.readFileSync(STORE_PATH, "utf8");
        this.db = normalizeDatabaseSchema(JSON.parse(raw) as MmsDatabaseSchema);
        return this.db;
      } catch {
        // Fallback to fresh seed if store was corrupted
      }
    }
    this.db = normalizeDatabaseSchema(buildDemoSeed());
    this.persistSync();
    return this.db;
  }

  public isTestingMode(): boolean {
    return this.loadLive().systemSettings.testingModeEnabled === true;
  }

  public getTestingModeStatus(): {
    enabled: boolean;
    activatedAt?: string;
    liveStudentCount: number;
    sandboxStudentCount: number;
  } {
    const live = this.loadLive();
    const enabled = live.systemSettings.testingModeEnabled === true;
    const active = enabled ? this.load() : live;
    return {
      enabled,
      activatedAt: live.systemSettings.testingModeActivatedAt,
      liveStudentCount: live.students.length,
      sandboxStudentCount: enabled ? active.students.length : 0,
    };
  }

  public load(): MmsDatabaseSchema {
    const live = this.loadLive();
    if (live.systemSettings.testingModeEnabled !== true) {
      return live;
    }
    if (!this.testDb) {
      this.ensureDirs();
      if (fs.existsSync(TEST_STORE_PATH)) {
        try {
          const raw = fs.readFileSync(TEST_STORE_PATH, "utf8");
          this.testDb = normalizeDatabaseSchema(
            JSON.parse(raw) as MmsDatabaseSchema,
          );
        } catch {
          this.testDb = null;
        }
      }
      if (!this.testDb) {
        this.testDb = cloneDatabaseForTestingMode(
          live,
          live.systemSettings.testingModeActivatedAt ||
            new Date().toISOString(),
        );
        this.persistTestSync();
      }
    }
    // Always keep authentication accounts synced with live store so toggling never breaks active sessions
    this.testDb.users = live.users;
    this.testDb.bootstrapped = live.bootstrapped;
    return this.testDb;
  }

  private persistSync() {
    if (!this.db) return;
    this.ensureDirs();
    const tmpPath = `${STORE_PATH}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.db, null, 2), "utf8");
    fs.renameSync(tmpPath, STORE_PATH);
  }

  private persistTestSync() {
    if (!this.testDb) return;
    this.ensureDirs();
    const tmpPath = `${TEST_STORE_PATH}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.testDb, null, 2), "utf8");
    fs.renameSync(tmpPath, TEST_STORE_PATH);
  }

  public async setTestingMode(
    enabled: boolean,
    actorName: string,
  ): Promise<{
    enabled: boolean;
    activatedAt?: string;
    liveStudentCount: number;
    sandboxStudentCount: number;
  }> {
    let release!: () => void;
    const prev = this.writeQueue;
    this.writeQueue = new Promise<void>((res) => {
      release = res;
    });
    await prev;
    try {
      const live = this.loadLive();
      const nowIso = new Date().toISOString();

      if (enabled) {
        live.systemSettings.testingModeEnabled = true;
        live.systemSettings.testingModeActivatedAt = nowIso;
        live.stateVersion = (live.stateVersion ?? 0) + 1;
        this.persistSync();

        this.testDb = cloneDatabaseForTestingMode(live, nowIso);
        this.testDb.users = live.users;
        this.testDb.bootstrapped = live.bootstrapped;
        this.persistTestSync();
      } else {
        live.systemSettings.testingModeEnabled = false;
        live.systemSettings.testingModeActivatedAt = undefined;
        live.stateVersion = (live.stateVersion ?? 0) + 1;
        this.testDb = null;
        if (fs.existsSync(TEST_STORE_PATH)) {
          try {
            fs.unlinkSync(TEST_STORE_PATH);
          } catch {
            // ignore cleanup errors
          }
        }
        this.persistSync();
      }

      // Sync ONLY the live _MMS_State mode flag on serverless so cold starts stay consistent,
      // while NEVER pushing sandbox _Demo records to live Google Sheets tabs.
      const remoteUrl = this.getConfiguredRemoteUrl(live);
      if (
        isServerlessRuntime() &&
        remoteUrl &&
        validateAppsScriptWebAppUrl(remoteUrl).valid
      ) {
        try {
          const chunks = chunkString(JSON.stringify(live), 40000);
          await invokeAppsScript<RemoteStateSaveData>(
            remoteUrl,
            "state.save",
            { chunks },
            `${actorName} (Testing Mode ${enabled ? "ON" : "OFF"})`,
          );
          this.lastRemoteLoadAt = Date.now();
        } catch (err) {
          console.warn(
            "[MMS] Remote testing mode flag sync warning:",
            err instanceof Error ? err.message : String(err),
          );
        }
      }

      return {
        enabled,
        activatedAt: live.systemSettings.testingModeActivatedAt,
        liveStudentCount: live.students.length,
        sandboxStudentCount:
          enabled && this.testDb ? this.testDb.students.length : 0,
      };
    } finally {
      release();
    }
  }

  public async resetTestingModeSandbox(): Promise<{
    enabled: boolean;
    activatedAt?: string;
    liveStudentCount: number;
    sandboxStudentCount: number;
  }> {
    let release!: () => void;
    const prev = this.writeQueue;
    this.writeQueue = new Promise<void>((res) => {
      release = res;
    });
    await prev;
    try {
      const live = this.loadLive();
      if (live.systemSettings.testingModeEnabled !== true) {
        throw Object.assign(
          new Error("Testing Mode is not currently active."),
          {
            code: "CONFLICT_ERROR",
            status: 409,
          },
        );
      }
      const nowIso = new Date().toISOString();
      live.systemSettings.testingModeActivatedAt = nowIso;
      this.persistSync();

      this.testDb = cloneDatabaseForTestingMode(live, nowIso);
      this.testDb.users = live.users;
      this.testDb.bootstrapped = live.bootstrapped;
      this.persistTestSync();

      return {
        enabled: true,
        activatedAt: nowIso,
        liveStudentCount: live.students.length,
        sandboxStudentCount: this.testDb.students.length,
      };
    } finally {
      release();
    }
  }

  /**
   * Serialized write lock (analogous to Apps Script LockService.getScriptLock())
   * to prevent concurrent ID counter collisions, duplicate payments, and torn updates.
   *
   * When Testing Mode is active, all writes target ONLY the isolated sandbox store
   * (`mms-test-store.json`) and NEVER touch live production data or Google Sheets.
   */
  public async withWriteLock<T>(
    fn: (db: MmsDatabaseSchema) => T | Promise<T>,
    options?: { skipSheetTables?: boolean; skipRemoteRefresh?: boolean },
  ): Promise<T> {
    let release!: () => void;
    const prev = this.writeQueue;
    this.writeQueue = new Promise<void>((res) => {
      release = res;
    });
    await prev;
    try {
      if (this.isTestingMode()) {
        const sandboxDb = this.load();
        const result = await fn(sandboxDb);
        sandboxDb.stateVersion = (sandboxDb.stateVersion ?? 0) + 1;
        this.persistTestSync();
        return result;
      }

      if (isServerlessRuntime() && !options?.skipRemoteRefresh) {
        // The Netlify middleware already hydrated at the start of this same
        // request. Forcing a second full state.load here doubles the Apps
        // Script round trips inside one request and pushes attendance scans
        // past Netlify's 10s function limit (502 Bad Gateway). Only force a
        // refresh when the last remote load is no longer fresh.
        const REMOTE_REFRESH_FRESH_MS = 15000;
        if (Date.now() - this.lastRemoteLoadAt > REMOTE_REFRESH_FRESH_MS) {
          await this.ensureHydrated({ force: true });
        }
      }

      const db = this.loadLive();
      const preRemoteUrl = this.getConfiguredRemoteUrl(db);
      const shouldAutoSyncTables =
        !options?.skipSheetTables &&
        Boolean(
          preRemoteUrl && validateAppsScriptWebAppUrl(preRemoteUrl).valid,
        ) &&
        (isServerlessRuntime() || db.systemSettings.googleSheetsConnected);

      const beforeSnapshot: WorkbookSnapshotPayload | null =
        shouldAutoSyncTables ? buildWorkbookSnapshotPayload(db) : null;

      const result = await fn(db);
      db.stateVersion = (db.stateVersion ?? 0) + 1;
      this.persistSync();

      const remoteUrl = this.getConfiguredRemoteUrl(db);
      const remoteEnabled = Boolean(
        remoteUrl && validateAppsScriptWebAppUrl(remoteUrl).valid,
      );

      if (remoteEnabled && remoteUrl) {
        try {
          await this.pushRemoteState(remoteUrl, "MMS Auto-Sync");
        } catch (err) {
          console.warn(
            "[MMS] Remote state save warning:",
            err instanceof Error ? err.message : String(err),
          );
        }

        if (!options?.skipSheetTables && beforeSnapshot) {
          try {
            const afterSnapshot = buildWorkbookSnapshotPayload(db);
            const changedPayload = diffChangedWorkbookSheets(
              beforeSnapshot,
              afterSnapshot,
            );
            if (Object.keys(changedPayload.sheets).length > 0) {
              await invokeAppsScript(
                remoteUrl,
                "sync.snapshot",
                changedPayload,
                "MMS Auto-Sync",
              );
              db.systemSettings.lastGoogleSyncAt = new Date().toISOString();
              this.persistSync();
            }
          } catch (err) {
            console.warn(
              "[MMS] Live Google Sheet table sync warning:",
              err instanceof Error ? err.message : String(err),
            );
          }
        }
      }

      return result;
    } finally {
      release();
    }
  }

  public createBackupFile(createdBy: string): BackupRecord {
    this.ensureDirs();
    const db = this.load();
    const backupId = `BKP-${Date.now()}`;
    const safeFileName = `mms-backup-${backupId}.json`;
    const targetPath = path.resolve(BACKUP_DIR, safeFileName);
    if (!targetPath.startsWith(BACKUP_DIR + path.sep)) {
      throw new Error("Invalid backup path");
    }
    const payload = JSON.stringify(db, null, 2);
    fs.writeFileSync(targetPath, payload, "utf8");

    // Verify integrity by re-parsing
    const parsed = JSON.parse(
      fs.readFileSync(targetPath, "utf8"),
    ) as MmsDatabaseSchema;
    const totalRecords =
      parsed.students.length +
      parsed.teachers.length +
      parsed.feeObligations.length +
      parsed.payments.length +
      parsed.attendanceSessions.length;

    const record: BackupRecord = {
      backupId,
      timestamp: new Date().toISOString(),
      source: "MMS Primary Store (Local Adapter)",
      fileName: safeFileName,
      recordCount: totalRecords,
      status: "Verified",
      verificationResult: `Verified JSON integrity (${parsed.students.length} students, ${parsed.payments.length} payments, ${parsed.financialLedger.length} ledger entries)`,
      createdBy,
    };
    db.backups.unshift(record);
    this.persistSync();
    return record;
  }

  public restoreBackupFile(
    backupId: string,
    actor: string,
  ): { safetyBackupId: string; restoredBackupId: string } {
    const db = this.load();
    const target = db.backups.find((b) => b.backupId === backupId);
    if (!target) {
      throw new Error("Backup record not found");
    }
    const safeFileName = path.basename(target.fileName);
    const targetPath = path.resolve(BACKUP_DIR, safeFileName);
    if (
      !targetPath.startsWith(BACKUP_DIR + path.sep) ||
      !fs.existsSync(targetPath)
    ) {
      throw new Error("Backup file unavailable");
    }

    // Never overwrite original workbook without retaining a recovery copy (Tech Arch §15.2)
    const safety = this.createBackupFile(`${actor} (Pre-Restore Safety Copy)`);
    const existingUsers = db.users;
    const existingBootstrapped = db.bootstrapped;
    const existingBackups = db.backups;

    const restored = JSON.parse(
      fs.readFileSync(targetPath, "utf8"),
    ) as MmsDatabaseSchema;
    restored.users = existingUsers;
    restored.bootstrapped = existingBootstrapped;
    restored.backups = existingBackups;
    this.db = normalizeDatabaseSchema(restored);
    this.persistSync();

    return { safetyBackupId: safety.backupId, restoredBackupId: backupId };
  }
}

export const mmsRepository = new MmsRepository();
