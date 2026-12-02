import type { AcademicSession, SystemSettings } from '../types/mms';

export interface ResettableStoreSlice {
  students: unknown[];
  teachers: unknown[];
  staff: unknown[];
  courses: unknown[];
  subjects: unknown[];
  academicSessions: AcademicSession[];
  batches: unknown[];
  enrollments: unknown[];
  teacherAssignments: unknown[];
  feeStructures: unknown[];
  discounts: unknown[];
  feeObligations: unknown[];
  payments: unknown[];
  financialLedger: unknown[];
  lateFines: unknown[];
  paymentApplications: unknown[];
  fineExemptions: unknown[];
  revenueAllocations: unknown[];
  teacherSettlements: unknown[];
  teacherSalaries: unknown[];
  charityLedger: unknown[];
  qrTokens: unknown[];
  attendanceSessions: unknown[];
  attendanceEvents: unknown[];
  googleSyncLogs: unknown[];
  exams?: unknown[];
  examScores?: unknown[];
  classRoutines?: unknown[];
  studentAccounts?: unknown[];
  studentPaymentRequests?: unknown[];
  expenses?: unknown[];
  admissionInquiries?: unknown[];
  idCounters: {
    student: number;
    teacher: number;
    staff: number;
    payment: number;
    obligation: number;
  };
  systemSettings: SystemSettings;
}

export interface ClearDemoSummary {
  clearedStudents: number;
  clearedTeachers: number;
  clearedPayments: number;
  activeSessionId: string;
}

/**
 * Pure production reset helper: clears all synthetic demo records and resets
 * sequential institutional ID counters back to 0 (so the first real student is MIE-S001),
 * while preserving user accounts, system settings, Google Sheets connection,
 * backups, audit history, and a single active current academic session.
 */
export function clearDemoRecordsInPlace(
  db: ResettableStoreSlice,
  currentYear: number = new Date().getFullYear()
): ClearDemoSummary {
  const clearedStudents = db.students.length;
  const clearedTeachers = db.teachers.length;
  const clearedPayments = db.payments.length;

  db.students = [];
  db.teachers = [];
  db.staff = [];
  db.courses = [];
  db.subjects = [];
  db.batches = [];
  db.enrollments = [];
  db.teacherAssignments = [];
  db.feeStructures = [];
  db.discounts = [];
  db.feeObligations = [];
  db.payments = [];
  db.financialLedger = [];
  db.lateFines = [];
  db.paymentApplications = [];
  db.fineExemptions = [];
  db.revenueAllocations = [];
  db.teacherSettlements = [];
  db.teacherSalaries = [];
  db.charityLedger = [];
  db.qrTokens = [];
  db.attendanceSessions = [];
  db.attendanceEvents = [];
  db.googleSyncLogs = [];
  if (db.exams) db.exams = [];
  if (db.examScores) db.examScores = [];
  if (db.classRoutines) db.classRoutines = [];
  if (db.studentAccounts) db.studentAccounts = [];
  if (db.studentPaymentRequests) db.studentPaymentRequests = [];
  if (db.expenses) db.expenses = [];
  if (db.admissionInquiries) db.admissionInquiries = [];

  const existingCurrent = db.academicSessions.find((s) => s.isCurrent && s.status === 'Active');
  const activeSession: AcademicSession = existingCurrent
    ? { ...existingCurrent }
    : {
        sessionId: `SES-${currentYear}`,
        name: `Academic Session ${currentYear}`,
        startDate: `${currentYear}-01-01`,
        endDate: `${currentYear}-12-31`,
        isCurrent: true,
        status: 'Active',
      };
  db.academicSessions = [activeSession];

  db.idCounters = {
    student: 0,
    teacher: 0,
    staff: 0,
    payment: 0,
    obligation: 0,
  };

  db.systemSettings.demoMode = false;

  return {
    clearedStudents,
    clearedTeachers,
    clearedPayments,
    activeSessionId: activeSession.sessionId,
  };
}
