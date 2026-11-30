import type {
  AttendanceEvent,
  AttendanceSession,
  Batch,
  ClassRoutineSlot,
  Course,
  DiscountRecord,
  Enrollment,
  ExamScore,
  FeeObligation,
  FeeStructure,
  FinancialLedgerEntry,
  FineExemption,
  LateFineRecord,
  Payment,
  PaymentApplication,
  QRToken,
  RevenueAllocation,
  StaffMember,
  Student,
  StudentPaymentRequest,
  StudentPortalAccount,
  Teacher,
  TeacherAssignment,
  TeacherSalaryRecord,
  TeacherSettlement,
} from '../types/mms';
import { formatInstitutionalId } from './businessRules';

/**
 * Reorders items matching `orderedSubsetIds` into that exact relative order at the
 * slot indices they currently occupy, while preserving all other items in place.
 * Works identically for both full-list drags and filtered-view drags.
 */
export function reorderSubsetById<T>(
  items: T[],
  orderedSubsetIds: string[],
  getId: (item: T) => string
): T[] {
  if (items.length <= 1 || orderedSubsetIds.length <= 1) return [...items];

  const uniqueRequested = Array.from(new Set(orderedSubsetIds.filter(Boolean)));
  const itemById = new Map(items.map((item) => [getId(item), item]));
  const validRequested = uniqueRequested.filter((id) => itemById.has(id));
  if (validRequested.length <= 1) return [...items];

  const requestedSet = new Set(validRequested);
  const slotIndices: number[] = [];
  items.forEach((item, index) => {
    if (requestedSet.has(getId(item))) {
      slotIndices.push(index);
    }
  });

  if (slotIndices.length !== validRequested.length) {
    return [...items];
  }

  const next = [...items];
  slotIndices.forEach((slotIdx, i) => {
    next[slotIdx] = itemById.get(validRequested[i])!;
  });
  return next;
}

/**
 * Moves a single item (`fromId`) to the position of `toId` inside `items`.
 */
export function moveItemInList<T>(
  items: T[],
  fromId: string,
  toId: string,
  getId: (item: T) => string
): T[] {
  if (!fromId || !toId || fromId === toId) return [...items];
  const fromIndex = items.findIndex((item) => getId(item) === fromId);
  const toIndex = items.findIndex((item) => getId(item) === toId);
  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return [...items];

  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export interface StudentReorderDbSlice {
  students: Student[];
  enrollments: Enrollment[];
  feeStructures: FeeStructure[];
  discounts: DiscountRecord[];
  feeObligations: FeeObligation[];
  payments: Payment[];
  financialLedger: FinancialLedgerEntry[];
  lateFines: LateFineRecord[];
  paymentApplications: PaymentApplication[];
  fineExemptions: FineExemption[];
  revenueAllocations: RevenueAllocation[];
  attendanceSessions: AttendanceSession[];
  attendanceEvents: AttendanceEvent[];
  qrTokens: QRToken[];
  examScores?: ExamScore[];
  studentAccounts?: StudentPortalAccount[];
  studentPaymentRequests?: StudentPaymentRequest[];
  idCounters: { student: number; teacher: number; staff: number; payment: number; obligation: number };
}

export interface TeacherReorderDbSlice {
  teachers: Teacher[];
  courses: Course[];
  batches: Batch[];
  teacherAssignments: TeacherAssignment[];
  revenueAllocations: RevenueAllocation[];
  teacherSettlements: TeacherSettlement[];
  teacherSalaries: TeacherSalaryRecord[];
  attendanceSessions: AttendanceSession[];
  attendanceEvents: AttendanceEvent[];
  qrTokens: QRToken[];
  classRoutines?: ClassRoutineSlot[];
  idCounters: { student: number; teacher: number; staff: number; payment: number; obligation: number };
}

export interface StaffReorderDbSlice {
  staff: StaffMember[];
  attendanceSessions: AttendanceSession[];
  attendanceEvents: AttendanceEvent[];
  qrTokens: QRToken[];
  idCounters: { student: number; teacher: number; staff: number; payment: number; obligation: number };
}

export type QrTokenFactory = (
  personId: string,
  personType: 'STUDENT' | 'TEACHER' | 'STAFF'
) => QRToken;

export interface ReorderRenumberResult {
  renumberedCount: number;
  regeneratedQrCount: number;
  idMapping: Record<string, string>;
}

/**
 * Atomically reorders students, assigns sequential IDs (MIE-S001..N) matching the new serial,
 * cascades every studentId/personId foreign key simultaneously (collision-free), and regenerates
 * Active QR tokens for every student whose ID changed.
 */
export function applyStudentReorderAndRenumberInPlace(
  db: StudentReorderDbSlice,
  orderedStudentIds: string[],
  createFreshQrToken: QrTokenFactory,
  nowIso: string = new Date().toISOString()
): ReorderRenumberResult {
  const reordered = reorderSubsetById(db.students, orderedStudentIds, (s) => s.studentId);
  db.students = reordered;

  const idMap = new Map<string, string>();
  const changedNewIds = new Set<string>();

  reordered.forEach((student, idx) => {
    const oldId = student.studentId;
    const newId = formatInstitutionalId('STUDENT', idx + 1);
    idMap.set(oldId, newId);
    if (oldId !== newId) {
      changedNewIds.add(newId);
    }
  });

  const remap = (id: string): string => idMap.get(id) ?? id;

  // 1. Update student records
  reordered.forEach((student) => {
    const nextId = remap(student.studentId);
    if (student.studentId !== nextId) {
      student.studentId = nextId;
      student.updatedAt = nowIso;
    }
  });

  // 2. Simultaneously cascade all foreign keys
  db.enrollments.forEach((e) => {
    e.studentId = remap(e.studentId);
  });
  db.feeStructures.forEach((fs) => {
    if (fs.scope === 'STUDENT' && fs.targetId) {
      fs.targetId = remap(fs.targetId);
    }
  });
  db.discounts.forEach((d) => {
    d.studentId = remap(d.studentId);
  });
  db.feeObligations.forEach((o) => {
    o.studentId = remap(o.studentId);
  });
  db.payments.forEach((p) => {
    p.studentId = remap(p.studentId);
  });
  db.financialLedger.forEach((l) => {
    l.studentId = remap(l.studentId);
  });
  db.lateFines.forEach((f) => {
    f.studentId = remap(f.studentId);
  });
  db.paymentApplications.forEach((a) => {
    a.studentId = remap(a.studentId);
  });
  db.fineExemptions.forEach((e) => {
    e.studentId = remap(e.studentId);
  });
  db.revenueAllocations.forEach((r) => {
    r.studentId = remap(r.studentId);
  });
  db.attendanceSessions.forEach((s) => {
    if (s.personType === 'STUDENT') {
      s.personId = remap(s.personId);
    }
  });
  db.attendanceEvents.forEach((e) => {
    if (e.personType === 'STUDENT') {
      e.personId = remap(e.personId);
    }
  });
  db.examScores?.forEach((sc) => {
    sc.studentId = remap(sc.studentId);
  });
  db.studentAccounts?.forEach((acc) => {
    acc.studentId = remap(acc.studentId);
  });
  db.studentPaymentRequests?.forEach((req) => {
    req.studentId = remap(req.studentId);
  });

  // 3. Remap QR tokens & automatically regenerate active QR tokens for changed student IDs
  db.qrTokens.forEach((qr) => {
    if (qr.personType === 'STUDENT') {
      qr.personId = remap(qr.personId);
    }
  });

  let regeneratedQrCount = 0;
  for (const newId of changedNewIds) {
    db.qrTokens.forEach((qr) => {
      if (qr.personType === 'STUDENT' && qr.personId === newId && qr.status === 'Active') {
        qr.status = 'Revoked';
        qr.revokedAt = nowIso;
      }
    });
    const fresh = createFreshQrToken(newId, 'STUDENT');
    db.qrTokens.unshift(fresh);
    const student = db.students.find((s) => s.studentId === newId);
    if (student) {
      student.qrTokenId = fresh.qrTokenId;
    }
    regeneratedQrCount += 1;
  }

  db.idCounters.student = db.students.length;

  const idMapping: Record<string, string> = {};
  idMap.forEach((newId, oldId) => {
    if (oldId !== newId) idMapping[oldId] = newId;
  });

  return {
    renumberedCount: changedNewIds.size,
    regeneratedQrCount,
    idMapping,
  };
}

/**
 * Atomically reorders teachers, assigns sequential IDs (MIE-T001..N) matching the new serial,
 * cascades every teacherId/personId foreign key simultaneously (collision-free), and regenerates
 * Active QR tokens for every teacher whose ID changed.
 */
export function applyTeacherReorderAndRenumberInPlace(
  db: TeacherReorderDbSlice,
  orderedTeacherIds: string[],
  createFreshQrToken: QrTokenFactory,
  nowIso: string = new Date().toISOString()
): ReorderRenumberResult {
  const reordered = reorderSubsetById(db.teachers, orderedTeacherIds, (t) => t.teacherId);
  db.teachers = reordered;

  const idMap = new Map<string, string>();
  const changedNewIds = new Set<string>();

  reordered.forEach((teacher, idx) => {
    const oldId = teacher.teacherId;
    const newId = formatInstitutionalId('TEACHER', idx + 1);
    idMap.set(oldId, newId);
    if (oldId !== newId) {
      changedNewIds.add(newId);
    }
  });

  const remap = (id: string): string => idMap.get(id) ?? id;

  // 1. Update teacher records
  reordered.forEach((teacher) => {
    const nextId = remap(teacher.teacherId);
    if (teacher.teacherId !== nextId) {
      teacher.teacherId = nextId;
      teacher.updatedAt = nowIso;
    }
  });

  // 2. Simultaneously cascade all teacher foreign keys
  db.courses.forEach((course) => {
    if (course.teacherIds) {
      course.teacherIds = course.teacherIds.map(remap);
    }
  });
  db.batches.forEach((batch) => {
    batch.teacherIds = (batch.teacherIds || []).map(remap);
    if (batch.revenueTeacherId) {
      batch.revenueTeacherId = remap(batch.revenueTeacherId);
    }
    if (batch.subjectConfigs) {
      batch.subjectConfigs.forEach((cfg) => {
        if (cfg.teacherId) {
          cfg.teacherId = remap(cfg.teacherId);
        }
      });
    }
  });
  db.teacherAssignments.forEach((ta) => {
    ta.teacherId = remap(ta.teacherId);
  });
  db.revenueAllocations.forEach((ra) => {
    ra.teacherId = remap(ra.teacherId);
  });
  db.teacherSettlements.forEach((ts) => {
    ts.teacherId = remap(ts.teacherId);
  });
  db.teacherSalaries.forEach((sal) => {
    sal.teacherId = remap(sal.teacherId);
  });
  db.attendanceSessions.forEach((s) => {
    if (s.personType === 'TEACHER') {
      s.personId = remap(s.personId);
    }
  });
  db.attendanceEvents.forEach((e) => {
    if (e.personType === 'TEACHER') {
      e.personId = remap(e.personId);
    }
  });
  db.classRoutines?.forEach((slot) => {
    if (slot.teacherId) {
      slot.teacherId = remap(slot.teacherId);
    }
  });

  // 3. Remap QR tokens & automatically regenerate active QR tokens for changed teacher IDs
  db.qrTokens.forEach((qr) => {
    if (qr.personType === 'TEACHER') {
      qr.personId = remap(qr.personId);
    }
  });

  let regeneratedQrCount = 0;
  for (const newId of changedNewIds) {
    db.qrTokens.forEach((qr) => {
      if (qr.personType === 'TEACHER' && qr.personId === newId && qr.status === 'Active') {
        qr.status = 'Revoked';
        qr.revokedAt = nowIso;
      }
    });
    const fresh = createFreshQrToken(newId, 'TEACHER');
    db.qrTokens.unshift(fresh);
    const teacher = db.teachers.find((t) => t.teacherId === newId);
    if (teacher) {
      teacher.qrTokenId = fresh.qrTokenId;
    }
    regeneratedQrCount += 1;
  }

  db.idCounters.teacher = db.teachers.length;

  const idMapping: Record<string, string> = {};
  idMap.forEach((newId, oldId) => {
    if (oldId !== newId) idMapping[oldId] = newId;
  });

  return {
    renumberedCount: changedNewIds.size,
    regeneratedQrCount,
    idMapping,
  };
}

/**
 * Atomically reorders staff, assigns sequential IDs (MIE-ST001..N), cascades attendance & QR
 * references simultaneously, and regenerates Active QR tokens for every staff member whose ID changed.
 */
export function applyStaffReorderAndRenumberInPlace(
  db: StaffReorderDbSlice,
  orderedStaffIds: string[],
  createFreshQrToken: QrTokenFactory,
  nowIso: string = new Date().toISOString()
): ReorderRenumberResult {
  const reordered = reorderSubsetById(db.staff, orderedStaffIds, (s) => s.staffId);
  db.staff = reordered;

  const idMap = new Map<string, string>();
  const changedNewIds = new Set<string>();

  reordered.forEach((member, idx) => {
    const oldId = member.staffId;
    const newId = formatInstitutionalId('STAFF', idx + 1);
    idMap.set(oldId, newId);
    if (oldId !== newId) {
      changedNewIds.add(newId);
    }
  });

  const remap = (id: string): string => idMap.get(id) ?? id;

  reordered.forEach((member) => {
    const nextId = remap(member.staffId);
    if (member.staffId !== nextId) {
      member.staffId = nextId;
      member.updatedAt = nowIso;
    }
  });

  db.attendanceSessions.forEach((s) => {
    if (s.personType === 'STAFF') {
      s.personId = remap(s.personId);
    }
  });
  db.attendanceEvents.forEach((e) => {
    if (e.personType === 'STAFF') {
      e.personId = remap(e.personId);
    }
  });

  db.qrTokens.forEach((qr) => {
    if (qr.personType === 'STAFF') {
      qr.personId = remap(qr.personId);
    }
  });

  let regeneratedQrCount = 0;
  for (const newId of changedNewIds) {
    db.qrTokens.forEach((qr) => {
      if (qr.personType === 'STAFF' && qr.personId === newId && qr.status === 'Active') {
        qr.status = 'Revoked';
        qr.revokedAt = nowIso;
      }
    });
    const fresh = createFreshQrToken(newId, 'STAFF');
    db.qrTokens.unshift(fresh);
    const member = db.staff.find((s) => s.staffId === newId);
    if (member) {
      member.qrTokenId = fresh.qrTokenId;
    }
    regeneratedQrCount += 1;
  }

  db.idCounters.staff = db.staff.length;

  const idMapping: Record<string, string> = {};
  idMap.forEach((newId, oldId) => {
    if (oldId !== newId) idMapping[oldId] = newId;
  });

  return {
    renumberedCount: changedNewIds.size,
    regeneratedQrCount,
    idMapping,
  };
}
