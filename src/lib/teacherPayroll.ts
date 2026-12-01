import type { MmsDatabaseSchema } from '../../server/repositories/mmsRepository';
import type {
  Batch,
  EnrollmentMode,
  FeeObligation,
  RevenueAllocation,
  Student,
  Subject,
  Teacher,
  TeacherAssignment,
  TeacherSalaryRecord,
  TeacherSettlement,
} from '../types/mms';
import {
  allocatePaymentAcrossSubjects,
  resolveBatchRevenuePercents,
  summarizeTeacherSubjectEarnings,
} from './subjectRevenue';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function formatPayrollPeriod(billingYear: number, billingMonth: number): string {
  return `${billingYear}-${String(billingMonth).padStart(2, '0')}`;
}

export function parsePayrollPeriod(period: string): { billingYear: number; billingMonth: number } | null {
  const m = /^(\d{4})-(\d{2})$/.exec((period || '').trim());
  if (!m) return null;
  const billingYear = Number(m[1]);
  const billingMonth = Number(m[2]);
  if (!Number.isInteger(billingYear) || !Number.isInteger(billingMonth) || billingMonth < 1 || billingMonth > 12) {
    return null;
  }
  return { billingYear, billingMonth };
}

export interface GenerateTeacherPayrollResult {
  period: string;
  billingMonth: number;
  billingYear: number;
  totalActiveTeachers: number;
  fixedSalaryCreated: number;
  fixedSalaryRefreshed: number;
  revenueSettlementCreated: number;
  revenueSettlementRefreshed: number;
  skippedFixedExisting: number;
}

/**
 * Idempotently generates/refreshes monthly teacher payroll statements for a chosen
 * billing month & year:
 * 1. FIXED_SALARY active teachers -> generates TeacherSalaryRecord (Pending/Paid) if absent,
 *    or syncs baseSalary if still completely unpaid.
 * 2. REVENUE_SHARING active teachers -> aggregates all 66:33:1 RevenueAllocation entries for
 *    that YYYY-MM period (net of reversals) and creates or refreshes their TeacherSettlement.
 */
export function generateMonthlyTeacherPayrollInPlace(
  db: MmsDatabaseSchema,
  input: {
    billingMonth: number;
    billingYear: number;
    actorName: string;
    nowIso?: string;
  }
): GenerateTeacherPayrollResult {
  const period = formatPayrollPeriod(input.billingYear, input.billingMonth);
  const nowIso = input.nowIso ?? new Date().toISOString();
  const activeTeachers = db.teachers.filter((t) => t.status === 'Active');

  // Auto-backfill missing RevenueAllocations for completed payments in this period
  // (heals payments recorded before a batch/teacher mapping or custom split was configured)
  const periodPayments = db.payments.filter(
    (p) =>
      p.status === 'Completed' &&
      p.principalPaid > 0 &&
      p.billingYear === input.billingYear &&
      p.billingMonth === input.billingMonth
  );
  const subjectNameMap = new Map(db.subjects.map((s) => [s.subjectId, s.name]));
  let backfillIdx = 1;
  for (const payment of periodPayments) {
    const hasAlloc = db.revenueAllocations.some(
      (a) => a.paymentId === payment.paymentId && !a.isReversal
    );
    if (hasAlloc) continue;

    const student = db.students.find((s) => s.studentId === payment.studentId);
    const batchId = payment.batchId || student?.batchIds?.[0];
    const batch = batchId ? db.batches.find((b) => b.batchId === batchId) : undefined;
    if (!batch) continue;

    const slices = allocatePaymentAcrossSubjects({
      principalPaid: payment.principalPaid,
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

    for (const slice of slices) {
      const allocationId = `REV-SYNC-${input.billingYear}${String(input.billingMonth).padStart(2, '0')}-${backfillIdx++}`;
      const allocation: RevenueAllocation = {
        allocationId,
        paymentId: payment.paymentId,
        studentId: payment.studentId,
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

      if (slice.charityShare > 0) {
        const currentCharityBal = db.charityLedger.reduce((s, c) => s + c.amount, 0);
        const newCharityBal = round2(currentCharityBal + slice.charityShare);
        const subjectLabel = slice.subjectId ? ` · ${subjectNameMap.get(slice.subjectId) || slice.subjectId}` : '';
        db.charityLedger.unshift({
          charityId: `CHR-SYNC-${input.billingYear}${String(input.billingMonth).padStart(2, '0')}-${backfillIdx++}`,
          entryType: 'ALLOCATION',
          sourcePaymentId: payment.paymentId,
          sourceAllocationId: allocationId,
          amount: slice.charityShare,
          balanceAfter: newCharityBal,
          purpose: `${slice.charityPercent}% charity share from ${payment.paymentId} (${payment.studentId}${subjectLabel})`,
          date: payment.paymentDate,
          recordedBy: input.actorName,
          createdAt: nowIso,
        });
      }
    }
  }

  let fixedSalaryCreated = 0;
  let fixedSalaryRefreshed = 0;
  let skippedFixedExisting = 0;
  let revenueSettlementCreated = 0;
  let revenueSettlementRefreshed = 0;

  let seqOffset = 1;

  for (const teacher of activeTeachers) {
    if (teacher.compensationCategory === 'FIXED_SALARY') {
      const existing = db.teacherSalaries.find(
        (s) => s.teacherId === teacher.teacherId && s.period === period
      );
      const baseSalary = Math.max(0, Math.round(teacher.fixedSalary || 0));

      if (existing) {
        if (existing.paidAmount === 0 && existing.baseSalary !== baseSalary) {
          existing.baseSalary = baseSalary;
          existing.outstandingAmount = baseSalary;
          existing.status = baseSalary === 0 ? 'Paid' : 'Pending';
          fixedSalaryRefreshed += 1;
        } else {
          skippedFixedExisting += 1;
        }
        continue;
      }

      const salaryId = `SAL-${input.billingYear}${String(input.billingMonth).padStart(2, '0')}-${teacher.teacherId.replace(/[^A-Z0-9]/gi, '')}-${seqOffset++}`;
      const record: TeacherSalaryRecord = {
        salaryId,
        receiptNumber: `RCP-${salaryId}`,
        teacherId: teacher.teacherId,
        period,
        baseSalary,
        paidAmount: 0,
        outstandingAmount: baseSalary,
        status: baseSalary === 0 ? 'Paid' : 'Pending',
        processedBy: input.actorName,
        createdAt: nowIso,
      };
      db.teacherSalaries.unshift(record);
      fixedSalaryCreated += 1;
      continue;
    }

    // REVENUE_SHARING teacher (66% share from eligible collected revenue)
    const periodAllocs = db.revenueAllocations.filter(
      (a) => a.teacherId === teacher.teacherId && a.allocationPeriod === period
    );
    const eligibleCollectedRevenue = Math.max(
      0,
      round2(periodAllocs.reduce((sum, a) => sum + a.eligibleRevenue, 0))
    );
    const teacherShare = Math.max(
      0,
      round2(periodAllocs.reduce((sum, a) => sum + a.teacherShare, 0))
    );
    const allocBatchIds = Array.from(
      new Set([...periodAllocs.map((a) => a.batchId), ...(teacher.batchIds || [])].filter(Boolean))
    );

    const existingSettlement = db.teacherSettlements.find(
      (s) => s.teacherId === teacher.teacherId && s.period === period
    );

    if (existingSettlement) {
      existingSettlement.batchIds = allocBatchIds;
      existingSettlement.eligibleCollectedRevenue = eligibleCollectedRevenue;
      existingSettlement.teacherShare = teacherShare;
      existingSettlement.currentPayable = Math.max(
        0,
        round2(teacherShare + existingSettlement.previousOutstanding - existingSettlement.paidAmount)
      );
      existingSettlement.status =
        existingSettlement.currentPayable === 0 &&
        (existingSettlement.paidAmount > 0 || teacherShare === 0)
          ? existingSettlement.paidAmount > 0
            ? 'Settled'
            : 'Pending'
          : existingSettlement.paidAmount > 0
            ? 'Partially Settled'
            : 'Pending';
      existingSettlement.updatedAt = nowIso;
      revenueSettlementRefreshed += 1;
      continue;
    }

    const settlementId = `SET-${input.billingYear}${String(input.billingMonth).padStart(2, '0')}-${teacher.teacherId.replace(/[^A-Z0-9]/gi, '')}-${seqOffset++}`;
    const settlement: TeacherSettlement = {
      settlementId,
      receiptNumber: `RCP-${settlementId}`,
      teacherId: teacher.teacherId,
      period,
      batchIds: allocBatchIds,
      eligibleCollectedRevenue,
      teacherShare,
      previousOutstanding: 0,
      paidAmount: 0,
      currentPayable: teacherShare,
      status: 'Pending',
      processedBy: input.actorName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.teacherSettlements.unshift(settlement);
    revenueSettlementCreated += 1;
  }

  return {
    period,
    billingMonth: input.billingMonth,
    billingYear: input.billingYear,
    totalActiveTeachers: activeTeachers.length,
    fixedSalaryCreated,
    fixedSalaryRefreshed,
    revenueSettlementCreated,
    revenueSettlementRefreshed,
    skippedFixedExisting,
  };
}

export interface TeacherStudentShareRow {
  studentId: string;
  studentName: string;
  batchId: string;
  batchName: string;
  subjectNames: string[];
  shareRatioLabel: string;
  isCustomBatchSplit: boolean;
  teacherPercent: number;
  paymentStatus: string;
  billedPrincipal: number;
  paidPrincipal: number;
  eligibleCollected: number;
  teacherShareCollected: number;
  projectedEligible: number;
  projectedTeacherShare: number;
  pendingTeacherShare: number;
  mentoriumShare: number;
  charityShare: number;
}

export interface TeacherMonthlyBreakdown {
  teacherId: string;
  teacherName: string;
  compensationCategory: Teacher['compensationCategory'];
  period: string;
  teacherPercent: number;
  mentoriumPercent: number;
  charityPercent: number;
  fixedSalary: number;
  collectedEligibleRevenue: number;
  collectedTeacherShare: number;
  collectedMentoriumShare: number;
  collectedCharityShare: number;
  projectedEligibleRevenue: number;
  projectedTeacherShare: number;
  projectedMentoriumShare: number;
  projectedCharityShare: number;
  pendingTeacherShare: number;
  paidStudentCount: number;
  totalBilledStudentCount: number;
  studentRows: TeacherStudentShareRow[];
  subjectRows: ReturnType<typeof summarizeTeacherSubjectEarnings>;
  assignedBatches: Array<{
    batchId: string;
    batchName: string;
    className?: string;
    studentCount: number;
    shareRatioLabel: string;
    isCustomBatchSplit: boolean;
  }>;
}

/**
 * Computes a complete monthly earnings & student-by-student breakdown for a teacher in a YYYY-MM period.
 * - Shows actual earned 66% share from collected fees (RevenueAllocation records)
 * - ALSO computes expected/projected 66% share from all student FeeObligations billed for that month
 *   so admins can clearly see: Earned so far vs Pending from unpaid student fees!
 */
export function computeTeacherMonthlyBreakdown(params: {
  teacher: Pick<
    Teacher,
    | 'teacherId'
    | 'fullName'
    | 'compensationCategory'
    | 'fixedSalary'
    | 'revenueSharePercent'
    | 'mentoriumSharePercent'
    | 'charitySharePercent'
    | 'batchIds'
  >;
  period: string;
  obligations: Pick<
    FeeObligation,
    'obligationId' | 'studentId' | 'batchId' | 'billingMonth' | 'billingYear' | 'netPrincipal' | 'paidPrincipal' | 'paymentStatus'
  >[];
  revenueAllocations: RevenueAllocation[];
  students: Array<{
    studentId: string;
    fullName: string;
    batchIds: string[];
    subjectIds?: string[];
    enrollmentMode?: EnrollmentMode;
    status: string;
  }>;
  batches: Array<{
    batchId: string;
    name: string;
    className?: string;
    monthlyFee: number;
    revenueSharingEnabled: boolean;
    revenueTeacherId?: string;
    customRevenueShareEnabled?: boolean;
    teacherSharePercent?: number;
    mentoriumSharePercent?: number;
    charitySharePercent?: number;
    teacherIds?: string[];
    subjectIds?: string[];
    subjectConfigs?: Batch['subjectConfigs'];
  }>;
  subjects: Pick<Subject, 'subjectId' | 'code' | 'name' | 'defaultSubjectFee'>[];
  teachers: Array<
    Pick<
      Teacher,
      'teacherId' | 'compensationCategory' | 'revenueSharePercent' | 'mentoriumSharePercent' | 'charitySharePercent'
    > & {
      batchIds?: string[];
    }
  >;
  teacherAssignments?: Pick<TeacherAssignment, 'batchId' | 'subjectId' | 'teacherId' | 'status'>[];
}): TeacherMonthlyBreakdown {
  const {
    teacher,
    period,
    obligations,
    revenueAllocations,
    students,
    batches,
    subjects,
    teachers,
    teacherAssignments = [],
  } = params;

  const parsed = parsePayrollPeriod(period);
  const studentMap = new Map(students.map((s) => [s.studentId, s]));
  const batchMap = new Map(batches.map((b) => [b.batchId, b]));
  const subjectMap = new Map(subjects.map((s) => [s.subjectId, s]));

  // Assigned batches for context
  const teacherBatchIdSet = new Set<string>(teacher.batchIds || []);
  for (const b of batches) {
    if (b.revenueTeacherId === teacher.teacherId) teacherBatchIdSet.add(b.batchId);
    if ((b.teacherIds || []).includes(teacher.teacherId)) teacherBatchIdSet.add(b.batchId);
    for (const cfg of b.subjectConfigs || []) {
      if (cfg.teacherId === teacher.teacherId) teacherBatchIdSet.add(b.batchId);
    }
  }
  for (const ta of teacherAssignments) {
    if (ta.teacherId === teacher.teacherId && ta.status === 'Active') {
      teacherBatchIdSet.add(ta.batchId);
    }
  }

  const assignedBatches = Array.from(teacherBatchIdSet)
    .map((bid) => {
      const b = batchMap.get(bid);
      if (!b) return null;
      const studentCount = students.filter(
        (s) => s.status === 'Active' && (s.batchIds || []).includes(bid)
      ).length;
      const pcts = resolveBatchRevenuePercents({ batch: b, teacher });
      return {
        batchId: bid,
        batchName: b.name,
        className: b.className,
        studentCount,
        shareRatioLabel: `${pcts.teacherPct}:${pcts.mentoriumPct}:${pcts.charityPct}`,
        isCustomBatchSplit: pcts.isCustomBatchSplit,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const periodAllocs = revenueAllocations.filter(
    (a) => a.teacherId === teacher.teacherId && a.allocationPeriod === period
  );

  const collectedEligibleRevenue = Math.max(
    0,
    round2(periodAllocs.reduce((sum, a) => sum + a.eligibleRevenue, 0))
  );
  const collectedTeacherShare = Math.max(
    0,
    round2(periodAllocs.reduce((sum, a) => sum + a.teacherShare, 0))
  );
  const collectedMentoriumShare = Math.max(
    0,
    round2(periodAllocs.reduce((sum, a) => sum + a.mentoriumShare, 0))
  );
  const collectedCharityShare = Math.max(
    0,
    round2(periodAllocs.reduce((sum, a) => sum + a.charityShare, 0))
  );

  const subjectRows = summarizeTeacherSubjectEarnings(periodAllocs);

  // Build per-student map combining collected allocations + projected shares from period obligations
  const studentRowMap = new Map<
    string,
    {
      studentId: string;
      studentName: string;
      batchId: string;
      batchName: string;
      subjectNamesSet: Set<string>;
      shareRatioLabel: string;
      isCustomBatchSplit: boolean;
      teacherPercent: number;
      paymentStatus: string;
      billedPrincipal: number;
      paidPrincipal: number;
      eligibleCollected: number;
      teacherShareCollected: number;
      projectedEligible: number;
      projectedTeacherShare: number;
      projectedMentoriumShare: number;
      projectedCharityShare: number;
      mentoriumShare: number;
      charityShare: number;
    }
  >();

  const ensureStudentRow = (studentId: string, batchId: string) => {
    const key = `${studentId}|${batchId}`;
    let row = studentRowMap.get(key);
    if (!row) {
      const st = studentMap.get(studentId);
      const b = batchMap.get(batchId);
      const pcts = resolveBatchRevenuePercents({ batch: b, teacher });
      row = {
        studentId,
        studentName: st?.fullName || studentId,
        batchId,
        batchName: b?.name || batchId || '—',
        subjectNamesSet: new Set<string>(),
        shareRatioLabel: `${pcts.teacherPct}:${pcts.mentoriumPct}:${pcts.charityPct}`,
        isCustomBatchSplit: pcts.isCustomBatchSplit,
        teacherPercent: pcts.teacherPct,
        paymentStatus: 'Unpaid',
        billedPrincipal: 0,
        paidPrincipal: 0,
        eligibleCollected: 0,
        teacherShareCollected: 0,
        projectedEligible: 0,
        projectedTeacherShare: 0,
        projectedMentoriumShare: 0,
        projectedCharityShare: 0,
        mentoriumShare: 0,
        charityShare: 0,
      };
      studentRowMap.set(key, row);
    }
    return row;
  };

  // 1. Add collected revenue allocations
  for (const a of periodAllocs) {
    const row = ensureStudentRow(a.studentId, a.batchId);
    row.eligibleCollected = round2(row.eligibleCollected + a.eligibleRevenue);
    row.teacherShareCollected = round2(row.teacherShareCollected + a.teacherShare);
    row.mentoriumShare = round2(row.mentoriumShare + a.mentoriumShare);
    row.charityShare = round2(row.charityShare + a.charityShare);
    if (a.subjectId) {
      const sub = subjectMap.get(a.subjectId);
      row.subjectNamesSet.add(sub?.name || a.subjectId);
    } else if (row.subjectNamesSet.size === 0) {
      row.subjectNamesSet.add('Whole Batch');
    }
  }

  // 2. Project expected teacher share from all FeeObligations matching this billingMonth/billingYear
  if (parsed && teacher.compensationCategory === 'REVENUE_SHARING') {
    const periodObls = obligations.filter(
      (o) => o.billingYear === parsed.billingYear && o.billingMonth === parsed.billingMonth
    );

    for (const obl of periodObls) {
      const st = studentMap.get(obl.studentId);
      const candidateBatchIds = Array.from(
        new Set([obl.batchId, ...(st?.batchIds || [])].filter((bid): bid is string => Boolean(bid)))
      );
      // Prefer obl.batchId when present, otherwise evaluate student's primary batch
      const targetBatchId = obl.batchId || candidateBatchIds[0] || '';
      const batch = targetBatchId ? batchMap.get(targetBatchId) : undefined;
      if (!batch) continue;

      const slices = allocatePaymentAcrossSubjects({
        principalPaid: obl.netPrincipal,
        studentSubjectIds: st?.subjectIds || [],
        enrollmentMode: st?.enrollmentMode,
        batch: { ...batch, subjectIds: batch.subjectIds || [] },
        subjects,
        teachers,
        teacherAssignments,
      }).filter((sl) => sl.teacherId === teacher.teacherId);

      if (slices.length === 0) continue;

      const row = ensureStudentRow(obl.studentId, batch.batchId);
      row.billedPrincipal = round2(row.billedPrincipal + obl.netPrincipal);
      row.paidPrincipal = round2(row.paidPrincipal + obl.paidPrincipal);
      row.paymentStatus = obl.paymentStatus;

      for (const sl of slices) {
        row.projectedEligible = round2(row.projectedEligible + sl.eligibleRevenue);
        row.projectedTeacherShare = round2(row.projectedTeacherShare + sl.teacherShare);
        row.projectedMentoriumShare = round2(row.projectedMentoriumShare + sl.mentoriumShare);
        row.projectedCharityShare = round2(row.projectedCharityShare + sl.charityShare);
        row.teacherPercent = sl.teacherPercent;
        row.shareRatioLabel = `${sl.teacherPercent}:${sl.mentoriumPercent}:${sl.charityPercent}`;
        if (sl.subjectId) {
          const sub = subjectMap.get(sl.subjectId);
          row.subjectNamesSet.add(sub?.name || sl.subjectId);
        } else if (row.subjectNamesSet.size === 0) {
          row.subjectNamesSet.add('Whole Batch');
        }
      }
    }
  }

  // Attach obligation paymentStatus for any collected rows that didn't have a matching obligation
  if (parsed) {
    for (const row of studentRowMap.values()) {
      if (row.billedPrincipal === 0 && row.eligibleCollected > 0) {
        const obl = obligations.find(
          (o) =>
            o.studentId === row.studentId &&
            o.billingYear === parsed.billingYear &&
            o.billingMonth === parsed.billingMonth
        );
        if (obl) {
          row.billedPrincipal = obl.netPrincipal;
          row.paidPrincipal = obl.paidPrincipal;
          row.paymentStatus = obl.paymentStatus;
        } else {
          row.paymentStatus = 'Paid';
        }
      }
      if (row.projectedEligible < row.eligibleCollected) {
        row.projectedEligible = row.eligibleCollected;
      }
      if (row.projectedTeacherShare < row.teacherShareCollected) {
        row.projectedTeacherShare = row.teacherShareCollected;
      }
      if (row.projectedMentoriumShare < row.mentoriumShare) {
        row.projectedMentoriumShare = row.mentoriumShare;
      }
      if (row.projectedCharityShare < row.charityShare) {
        row.projectedCharityShare = row.charityShare;
      }
    }
  }

  const studentRows: TeacherStudentShareRow[] = Array.from(studentRowMap.values())
    .filter((r) => r.projectedEligible > 0.005 || r.eligibleCollected > 0.005)
    .map((r) => {
      const rawSubjects = Array.from(r.subjectNamesSet);
      const subjectNames =
        rawSubjects.length > 1 ? rawSubjects.filter((name) => name !== 'Whole Batch') : rawSubjects;
      return {
        studentId: r.studentId,
        studentName: r.studentName,
        batchId: r.batchId,
        batchName: r.batchName,
        subjectNames,
        shareRatioLabel: r.shareRatioLabel,
        isCustomBatchSplit: r.isCustomBatchSplit,
        teacherPercent: r.teacherPercent,
        paymentStatus: r.paymentStatus,
        billedPrincipal: r.billedPrincipal,
        paidPrincipal: r.paidPrincipal,
        eligibleCollected: Math.max(0, r.eligibleCollected),
        teacherShareCollected: Math.max(0, r.teacherShareCollected),
        projectedEligible: Math.max(0, r.projectedEligible),
        projectedTeacherShare: Math.max(0, r.projectedTeacherShare),
        pendingTeacherShare: Math.max(0, round2(r.projectedTeacherShare - r.teacherShareCollected)),
        mentoriumShare: Math.max(0, r.mentoriumShare),
        charityShare: Math.max(0, r.charityShare),
      };
    })
    .sort((a, b) => b.projectedTeacherShare - a.projectedTeacherShare || a.studentId.localeCompare(b.studentId));

  const projectedEligibleRevenue = round2(
    studentRows.reduce((sum, r) => sum + r.projectedEligible, 0)
  );
  const projectedTeacherShare = round2(
    studentRows.reduce((sum, r) => sum + r.projectedTeacherShare, 0)
  );
  const projectedMentoriumShare = round2(
    Array.from(studentRowMap.values()).reduce((sum, r) => sum + Math.max(0, r.projectedMentoriumShare), 0)
  );
  const projectedCharityShare = round2(
    Array.from(studentRowMap.values()).reduce((sum, r) => sum + Math.max(0, r.projectedCharityShare), 0)
  );
  const pendingTeacherShare = Math.max(0, round2(projectedTeacherShare - collectedTeacherShare));

  const paidStudentCount = studentRows.filter((r) => r.eligibleCollected > 0.005).length;

  return {
    teacherId: teacher.teacherId,
    teacherName: teacher.fullName,
    compensationCategory: teacher.compensationCategory,
    period,
    teacherPercent: teacher.revenueSharePercent || 66,
    mentoriumPercent: teacher.mentoriumSharePercent || 33,
    charityPercent: teacher.charitySharePercent || 1,
    fixedSalary: teacher.fixedSalary || 0,
    collectedEligibleRevenue,
    collectedTeacherShare,
    collectedMentoriumShare,
    collectedCharityShare,
    projectedEligibleRevenue,
    projectedTeacherShare,
    projectedMentoriumShare,
    projectedCharityShare,
    pendingTeacherShare,
    paidStudentCount,
    totalBilledStudentCount: studentRows.length,
    studentRows,
    subjectRows,
    assignedBatches,
  };
}

export function deleteTeacherSalaryInPlace(
  db: MmsDatabaseSchema,
  salaryId: string
): { deletedSalaryId: string; teacherId: string; period: string } | null {
  const idx = db.teacherSalaries.findIndex((s) => s.salaryId === salaryId);
  if (idx === -1) return null;
  const [removed] = db.teacherSalaries.splice(idx, 1);
  return { deletedSalaryId: removed.salaryId, teacherId: removed.teacherId, period: removed.period };
}

export function deleteTeacherSettlementInPlace(
  db: MmsDatabaseSchema,
  settlementId: string
): { deletedSettlementId: string; teacherId: string; period: string } | null {
  const idx = db.teacherSettlements.findIndex((s) => s.settlementId === settlementId);
  if (idx === -1) return null;
  const [removed] = db.teacherSettlements.splice(idx, 1);
  return {
    deletedSettlementId: removed.settlementId,
    teacherId: removed.teacherId,
    period: removed.period,
  };
}

export function deleteTeacherPayrollByPeriodInPlace(
  db: MmsDatabaseSchema,
  input: { billingMonth: number; billingYear: number; includePaid?: boolean }
): {
  period: string;
  deletedSalaries: number;
  deletedSettlements: number;
  skippedPaid: number;
} {
  const period = formatPayrollPeriod(input.billingYear, input.billingMonth);
  let deletedSalaries = 0;
  let deletedSettlements = 0;
  let skippedPaid = 0;

  db.teacherSalaries = db.teacherSalaries.filter((s) => {
    if (s.period !== period) return true;
    const hasPaid = s.paidAmount > 0 || s.status === 'Paid';
    if (hasPaid && !input.includePaid) {
      skippedPaid += 1;
      return true;
    }
    deletedSalaries += 1;
    return false;
  });

  db.teacherSettlements = db.teacherSettlements.filter((st) => {
    if (st.period !== period) return true;
    const hasPaid = st.paidAmount > 0 || st.status === 'Settled';
    if (hasPaid && !input.includePaid) {
      skippedPaid += 1;
      return true;
    }
    deletedSettlements += 1;
    return false;
  });

  return { period, deletedSalaries, deletedSettlements, skippedPaid };
}
