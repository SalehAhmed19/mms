import type {
  Batch,
  EnrollmentMode,
  ExpenseCategory,
  ExpenseRecord,
  FeeObligation,
  Payment,
  RevenueAllocation,
  StaffMember,
  Subject,
  Teacher,
  TeacherAssignment,
  TeacherSalaryRecord,
  TeacherSettlement,
} from '../types/mms';
import { allocatePaymentAcrossSubjects, resolveBatchRevenuePercents } from './subjectRevenue';
import { formatPayrollPeriod } from './teacherPayroll';
import { normalizeExpenseRecord, type NormalizedExpenseRecord } from './expenseAccounting';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Rent',
  'Utilities',
  'Internet',
  'Printing & Stationery',
  'Marketing',
  'Maintenance',
  'Staff Welfare',
  'Equipment',
  'Other',
];

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export interface BatchFinancialRow {
  batchId: string;
  batchName: string;
  className: string;
  shareRatioLabel: string;
  isCustomBatchSplit: boolean;
  studentCount: number;
  billedPrincipal: number;
  collectedPrincipal: number;
  projectedTeacherShare: number;
  projectedInstitutionShare: number;
  projectedCharityShare: number;
  collectedTeacherShare: number;
  collectedInstitutionShare: number;
  collectedCharityShare: number;
}

export interface TeacherPayoutSummaryRow {
  teacherId: string;
  teacherName: string;
  compensationCategory: Teacher['compensationCategory'];
  isOwner: boolean;
  studentCount: number;
  projectedPayout: number;
  collectedPayout: number;
  alreadyPaid: number;
  remainingProjected: number;
  remainingCollected: number;
}

export interface StaffPayoutSummaryRow {
  staffId: string;
  fullName: string;
  designation: string;
  monthlySalary: number;
}

export interface WaterfallTotals {
  totalStudentTuition: number;
  lateFinesIncluded: number;
  totalRevenueTeacherPayouts: number;
  totalCharityReserve: number;
  institutionGrossTuitionShare: number;
  institutionGrossIncome: number;
  totalFixedTeacherSalaries: number;
  totalStaffSalaries: number;
  totalAllPayouts: number;
  institutionAfterPayroll: number;
  /** Total incurred/billed monthly expenses (paid + unpaid due) */
  totalExpenses: number;
  /** Cash actually paid out for monthly expenses so far */
  totalExpensesPaid: number;
  /** Remaining unpaid vendor due across monthly expenses */
  totalExpensesDue: number;
  extraSimulatedExpense: number;
  institutionFinalNetIncome: number;
}

export interface OwnerIncomeVaultSummary {
  ownerTeacherId: string | null;
  ownerTeacherName: string;
  ownerCompensationCategory: Teacher['compensationCategory'] | null;
  ownerTeacherEarningsCollected: number;
  ownerTeacherEarningsProjected: number;
  institutionFinalNetCollected: number;
  institutionFinalNetProjected: number;
  ownerOverallTotalCollected: number;
  ownerOverallTotalProjected: number;
}

export interface MonthlyFinancialSnapshot {
  period: string;
  billingMonth: number;
  billingYear: number;
  billedObligationCount: number;
  paidObligationCount: number;
  projected: WaterfallTotals;
  collected: WaterfallTotals;
  batchRows: BatchFinancialRow[];
  teacherRows: TeacherPayoutSummaryRow[];
  staffRows: StaffPayoutSummaryRow[];
  monthlyExpenses: NormalizedExpenseRecord[];
  expensesByCategory: Array<{ category: ExpenseCategory; total: number; paid: number; due: number; count: number }>;
  ownerVault: OwnerIncomeVaultSummary;
}

/**
 * Resolves the coaching owner's teacher profile for the private Owner Overall Income Vault.
 * Priority:
 * 1. Explicit ownerTeacherId (if configured in SystemSettings or selector)
 * 2. Name match for "Saleh Ahmed Mahin" (or "Mahin")
 * 3. First active REVENUE_SHARING teacher (e.g. MIE-T001)
 */
export function resolveOwnerTeacher<
  T extends Pick<Teacher, 'teacherId' | 'fullName' | 'compensationCategory'> & { status: string }
>(teachers: T[], explicitOwnerTeacherId?: string): T | null {
  if (explicitOwnerTeacherId) {
    const exact = teachers.find((t) => t.teacherId === explicitOwnerTeacherId);
    if (exact) return exact;
  }
  const byFullName = teachers.find((t) => /saleh\s+ahmed\s+mahin/i.test(t.fullName));
  if (byFullName) return byFullName;

  const byMahin = teachers.find((t) => /\bmahin\b/i.test(t.fullName));
  if (byMahin) return byMahin;

  const byFirstId = teachers.find((t) => t.teacherId === 'MIE-T001');
  if (byFirstId) return byFirstId;

  return (
    teachers.find((t) => t.status === 'Active' && t.compensationCategory === 'REVENUE_SHARING') ||
    teachers[0] ||
    null
  );
}

/**
 * Computes a complete monthly pre-payout & net institutional income snapshot:
 * - Aggregates all student tuition (both Billed/Projected and Collected)
 * - Splits every batch according to its Custom Revenue Share or default 66:33:1
 * - Deducts Revenue-Sharing Teacher shares, Fixed Teacher Salaries, Staff Salaries, Charity Reserve, and Institutional Expenses
 * - Computes the Owner's Overall Total Income (Owner's Teaching Share + Institution Final Net Income)
 */
export function computeMonthlyFinancialSnapshot(params: {
  billingMonth: number;
  billingYear: number;
  obligations: Pick<
    FeeObligation,
    'obligationId' | 'studentId' | 'batchId' | 'billingMonth' | 'billingYear' | 'netPrincipal' | 'paidPrincipal' | 'paidFine' | 'paymentStatus'
  >[];
  payments: Pick<
    Payment,
    'paymentId' | 'studentId' | 'batchId' | 'billingMonth' | 'billingYear' | 'principalPaid' | 'finePaid' | 'status'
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
      | 'teacherId'
      | 'fullName'
      | 'compensationCategory'
      | 'fixedSalary'
      | 'revenueSharePercent'
      | 'mentoriumSharePercent'
      | 'charitySharePercent'
      | 'batchIds'
    > & { status: string }
  >;
  teacherAssignments?: Pick<TeacherAssignment, 'batchId' | 'subjectId' | 'teacherId' | 'status'>[];
  teacherSalaries?: Pick<TeacherSalaryRecord, 'teacherId' | 'period' | 'baseSalary' | 'paidAmount'>[];
  teacherSettlements?: Pick<TeacherSettlement, 'teacherId' | 'period' | 'paidAmount'>[];
  staff?: Pick<StaffMember, 'staffId' | 'fullName' | 'designation' | 'monthlySalary' | 'status'>[];
  expenses: ExpenseRecord[];
  defaultPercents?: {
    teacherPct?: number;
    mentoriumPct?: number;
    charityPct?: number;
  };
  ownerTeacherId?: string;
  simulation?: {
    includeStaffSalaries?: boolean;
    includeLateFines?: boolean;
    extraExpense?: number;
    excludedTeacherIds?: string[];
  };
}): MonthlyFinancialSnapshot {
  const {
    billingMonth,
    billingYear,
    obligations,
    payments,
    revenueAllocations,
    students,
    batches,
    subjects,
    teachers,
    teacherAssignments = [],
    teacherSalaries = [],
    teacherSettlements = [],
    staff = [],
    expenses,
    defaultPercents,
    ownerTeacherId,
    simulation,
  } = params;

  const period = formatPayrollPeriod(billingYear, billingMonth);
  const includeStaffSalaries = simulation?.includeStaffSalaries ?? true;
  const includeLateFines = simulation?.includeLateFines ?? true;
  const extraSimulatedExpense = Math.max(0, round2(simulation?.extraExpense ?? 0));
  const excludedSet = new Set(simulation?.excludedTeacherIds ?? []);

  const studentMap = new Map(students.map((s) => [s.studentId, s]));
  const batchMap = new Map(batches.map((b) => [b.batchId, b]));
  const ownerTeacher = resolveOwnerTeacher(teachers, ownerTeacherId);

  const periodObls = obligations.filter(
    (o) => o.billingYear === billingYear && o.billingMonth === billingMonth
  );
  const periodPayments = payments.filter(
    (p) => p.status === 'Completed' && p.billingYear === billingYear && p.billingMonth === billingMonth
  );
  const periodAllocs = revenueAllocations.filter((a) => a.allocationPeriod === period);

  const lateFinesCollected = round2(
    periodPayments.reduce((sum, p) => sum + Math.max(0, p.finePaid || 0), 0)
  );

  // Batch aggregation buckets
  const batchBuckets = new Map<
    string,
    {
      batchId: string;
      batchName: string;
      className: string;
      shareRatioLabel: string;
      isCustomBatchSplit: boolean;
      studentIds: Set<string>;
      billedPrincipal: number;
      collectedPrincipal: number;
      projectedTeacherShare: number;
      projectedCharityShare: number;
      collectedTeacherShare: number;
      collectedCharityShare: number;
    }
  >();

  const ensureBatchBucket = (batchId: string) => {
    const key = batchId || '__UNASSIGNED__';
    let b = batchBuckets.get(key);
    if (!b) {
      const batchObj = batchId ? batchMap.get(batchId) : undefined;
      const pcts = resolveBatchRevenuePercents({ batch: batchObj, defaultPercents });
      b = {
        batchId: key,
        batchName: batchObj?.name || 'Unassigned / General Batch',
        className: batchObj?.className || '—',
        shareRatioLabel: `${pcts.teacherPct}:${pcts.mentoriumPct}:${pcts.charityPct}`,
        isCustomBatchSplit: pcts.isCustomBatchSplit,
        studentIds: new Set<string>(),
        billedPrincipal: 0,
        collectedPrincipal: 0,
        projectedTeacherShare: 0,
        projectedCharityShare: 0,
        collectedTeacherShare: 0,
        collectedCharityShare: 0,
      };
      batchBuckets.set(key, b);
    }
    return b;
  };

  // Per-teacher earnings accumulators
  const teacherProjectedShare = new Map<string, number>();
  const teacherCollectedShare = new Map<string, number>();
  const teacherStudents = new Map<string, Set<string>>();

  const addTeacherStudent = (teacherId: string, studentId: string) => {
    let set = teacherStudents.get(teacherId);
    if (!set) {
      set = new Set<string>();
      teacherStudents.set(teacherId, set);
    }
    set.add(studentId);
  };

  // Track which obligations already have explicit revenue allocations for collected cash
  const allocsByStudentBatch = new Map<string, RevenueAllocation[]>();
  for (const a of periodAllocs) {
    const key = `${a.studentId}|${a.batchId}`;
    const list = allocsByStudentBatch.get(key) || [];
    list.push(a);
    allocsByStudentBatch.set(key, list);
  }

  // Evaluate every obligation in the period
  for (const obl of periodObls) {
    const st = studentMap.get(obl.studentId);
    const batchId = obl.batchId || st?.batchIds?.[0] || '';
    const batch = batchId ? batchMap.get(batchId) : undefined;
    const bucket = ensureBatchBucket(batchId);
    bucket.studentIds.add(obl.studentId);
    bucket.billedPrincipal = round2(bucket.billedPrincipal + Math.max(0, obl.netPrincipal));
    bucket.collectedPrincipal = round2(bucket.collectedPrincipal + Math.max(0, obl.paidPrincipal));

    if (batch && obl.netPrincipal > 0) {
      const projSlices = allocatePaymentAcrossSubjects({
        principalPaid: obl.netPrincipal,
        studentSubjectIds: st?.subjectIds || [],
        enrollmentMode: st?.enrollmentMode,
        batch: { ...batch, subjectIds: batch.subjectIds || [] },
        subjects,
        teachers,
        teacherAssignments,
        defaultPercents,
      });

      for (const sl of projSlices) {
        if (excludedSet.has(sl.teacherId)) continue;
        bucket.projectedTeacherShare = round2(bucket.projectedTeacherShare + sl.teacherShare);
        bucket.projectedCharityShare = round2(bucket.projectedCharityShare + sl.charityShare);
        teacherProjectedShare.set(
          sl.teacherId,
          round2((teacherProjectedShare.get(sl.teacherId) || 0) + sl.teacherShare)
        );
        addTeacherStudent(sl.teacherId, obl.studentId);
      }
    }

    // For collected principal: use recorded RevenueAllocations if present, else compute dynamically from paidPrincipal
    const existingAllocs = allocsByStudentBatch.get(`${obl.studentId}|${batchId}`) || [];
    const netAllocRevenue = round2(existingAllocs.reduce((s, a) => s + a.eligibleRevenue, 0));

    if (existingAllocs.length > 0 && netAllocRevenue > 0.005) {
      for (const a of existingAllocs) {
        if (excludedSet.has(a.teacherId)) continue;
        bucket.collectedTeacherShare = round2(bucket.collectedTeacherShare + a.teacherShare);
        bucket.collectedCharityShare = round2(bucket.collectedCharityShare + a.charityShare);
        teacherCollectedShare.set(
          a.teacherId,
          round2((teacherCollectedShare.get(a.teacherId) || 0) + a.teacherShare)
        );
        addTeacherStudent(a.teacherId, obl.studentId);
      }
      allocsByStudentBatch.delete(`${obl.studentId}|${batchId}`);
    } else if (batch && obl.paidPrincipal > 0) {
      const colSlices = allocatePaymentAcrossSubjects({
        principalPaid: obl.paidPrincipal,
        studentSubjectIds: st?.subjectIds || [],
        enrollmentMode: st?.enrollmentMode,
        batch: { ...batch, subjectIds: batch.subjectIds || [] },
        subjects,
        teachers,
        teacherAssignments,
        defaultPercents,
      });
      for (const sl of colSlices) {
        if (excludedSet.has(sl.teacherId)) continue;
        bucket.collectedTeacherShare = round2(bucket.collectedTeacherShare + sl.teacherShare);
        bucket.collectedCharityShare = round2(bucket.collectedCharityShare + sl.charityShare);
        teacherCollectedShare.set(
          sl.teacherId,
          round2((teacherCollectedShare.get(sl.teacherId) || 0) + sl.teacherShare)
        );
        addTeacherStudent(sl.teacherId, obl.studentId);
      }
    }
  }

  // Include any leftover revenueAllocations whose obligation wasn't in periodObls
  for (const leftoverAllocs of allocsByStudentBatch.values()) {
    for (const a of leftoverAllocs) {
      if (excludedSet.has(a.teacherId)) continue;
      const bucket = ensureBatchBucket(a.batchId);
      bucket.studentIds.add(a.studentId);
      bucket.collectedPrincipal = round2(bucket.collectedPrincipal + a.eligibleRevenue);
      bucket.billedPrincipal = Math.max(bucket.billedPrincipal, bucket.collectedPrincipal);
      bucket.collectedTeacherShare = round2(bucket.collectedTeacherShare + a.teacherShare);
      bucket.collectedCharityShare = round2(bucket.collectedCharityShare + a.charityShare);
      bucket.projectedTeacherShare = round2(bucket.projectedTeacherShare + a.teacherShare);
      bucket.projectedCharityShare = round2(bucket.projectedCharityShare + a.charityShare);
      teacherCollectedShare.set(
        a.teacherId,
        round2((teacherCollectedShare.get(a.teacherId) || 0) + a.teacherShare)
      );
      teacherProjectedShare.set(
        a.teacherId,
        round2((teacherProjectedShare.get(a.teacherId) || 0) + a.teacherShare)
      );
      addTeacherStudent(a.teacherId, a.studentId);
    }
  }

  const batchRows: BatchFinancialRow[] = Array.from(batchBuckets.values())
    .map((b) => {
      const projectedTeacherShare = Math.max(0, round2(b.projectedTeacherShare));
      const projectedCharityShare = Math.max(0, round2(b.projectedCharityShare));
      const projectedInstitutionShare = round2(
        b.billedPrincipal - projectedTeacherShare - projectedCharityShare
      );
      const collectedTeacherShare = Math.max(0, round2(b.collectedTeacherShare));
      const collectedCharityShare = Math.max(0, round2(b.collectedCharityShare));
      const collectedInstitutionShare = round2(
        b.collectedPrincipal - collectedTeacherShare - collectedCharityShare
      );

      return {
        batchId: b.batchId,
        batchName: b.batchName,
        className: b.className,
        shareRatioLabel: b.shareRatioLabel,
        isCustomBatchSplit: b.isCustomBatchSplit,
        studentCount: b.studentIds.size,
        billedPrincipal: round2(b.billedPrincipal),
        collectedPrincipal: round2(b.collectedPrincipal),
        projectedTeacherShare,
        projectedInstitutionShare,
        projectedCharityShare,
        collectedTeacherShare,
        collectedInstitutionShare,
        collectedCharityShare,
      };
    })
    .sort((a, b) => b.billedPrincipal - a.billedPrincipal || a.batchName.localeCompare(b.batchName));

  // Build teacher payout rows for all active teachers (and any teacher with shares in this period)
  const relevantTeachers = teachers.filter(
    (t) =>
      t.status === 'Active' ||
      (teacherProjectedShare.get(t.teacherId) || 0) > 0 ||
      (teacherCollectedShare.get(t.teacherId) || 0) > 0
  );

  const teacherRows: TeacherPayoutSummaryRow[] = relevantTeachers
    .map((t) => {
      const isExcluded = excludedSet.has(t.teacherId);
      const isOwner = ownerTeacher?.teacherId === t.teacherId;
      if (t.compensationCategory === 'FIXED_SALARY') {
        const salRec = teacherSalaries.find(
          (s) => s.teacherId === t.teacherId && s.period === period
        );
        const baseSalary = isExcluded ? 0 : Math.max(0, round2(salRec?.baseSalary ?? t.fixedSalary ?? 0));
        const alreadyPaid = Math.max(0, round2(salRec?.paidAmount ?? 0));
        return {
          teacherId: t.teacherId,
          teacherName: t.fullName,
          compensationCategory: t.compensationCategory,
          isOwner,
          studentCount: students.filter(
            (s) => s.status === 'Active' && (s.batchIds || []).some((bid) => (t.batchIds || []).includes(bid))
          ).length,
          projectedPayout: baseSalary,
          collectedPayout: baseSalary,
          alreadyPaid,
          remainingProjected: Math.max(0, round2(baseSalary - alreadyPaid)),
          remainingCollected: Math.max(0, round2(baseSalary - alreadyPaid)),
        };
      }

      const setRec = teacherSettlements.find(
        (s) => s.teacherId === t.teacherId && s.period === period
      );
      const projectedPayout = isExcluded ? 0 : Math.max(0, round2(teacherProjectedShare.get(t.teacherId) || 0));
      const collectedPayout = isExcluded ? 0 : Math.max(0, round2(teacherCollectedShare.get(t.teacherId) || 0));
      const alreadyPaid = Math.max(0, round2(setRec?.paidAmount ?? 0));
      return {
        teacherId: t.teacherId,
        teacherName: t.fullName,
        compensationCategory: t.compensationCategory,
        isOwner,
        studentCount: teacherStudents.get(t.teacherId)?.size || 0,
        projectedPayout,
        collectedPayout,
        alreadyPaid,
        remainingProjected: Math.max(0, round2(projectedPayout - alreadyPaid)),
        remainingCollected: Math.max(0, round2(collectedPayout - alreadyPaid)),
      };
    })
    .sort((a, b) => b.projectedPayout - a.projectedPayout || a.teacherName.localeCompare(b.teacherName));

  // Active staff salaries
  const staffRows: StaffPayoutSummaryRow[] = staff
    .filter((s) => s.status === 'Active')
    .map((s) => ({
      staffId: s.staffId,
      fullName: s.fullName,
      designation: s.designation,
      monthlySalary: Math.max(0, round2(s.monthlySalary || 0)),
    }));

  // Monthly expenses (normalized for paid/partial/unpaid tracking)
  const monthlyExpenses: NormalizedExpenseRecord[] = expenses
    .filter((e) => e.billingYear === billingYear && e.billingMonth === billingMonth)
    .map(normalizeExpenseRecord)
    .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.createdAt.localeCompare(a.createdAt));

  const totalExpenses = round2(monthlyExpenses.reduce((s, e) => s + Math.max(0, e.amount), 0));
  const totalExpensesPaid = round2(monthlyExpenses.reduce((s, e) => s + Math.max(0, e.paidAmount), 0));
  const totalExpensesDue = round2(monthlyExpenses.reduce((s, e) => s + Math.max(0, e.dueAmount), 0));

  const catMap = new Map<ExpenseCategory, { total: number; paid: number; due: number; count: number }>();
  for (const e of monthlyExpenses) {
    const prev = catMap.get(e.category) || { total: 0, paid: 0, due: 0, count: 0 };
    catMap.set(e.category, {
      total: round2(prev.total + e.amount),
      paid: round2(prev.paid + e.paidAmount),
      due: round2(prev.due + e.dueAmount),
      count: prev.count + 1,
    });
  }
  const expensesByCategory = Array.from(catMap.entries())
    .map(([category, info]) => ({ category, ...info }))
    .sort((a, b) => b.total - a.total);

  // Waterfall calculations
  const totalFixedTeacherSalaries = round2(
    teacherRows
      .filter((t) => t.compensationCategory === 'FIXED_SALARY')
      .reduce((s, t) => s + t.projectedPayout, 0)
  );
  const totalStaffSalaries = includeStaffSalaries
    ? round2(staffRows.reduce((s, st) => s + st.monthlySalary, 0))
    : 0;

  const buildWaterfall = (kind: 'projected' | 'collected'): WaterfallTotals => {
    const totalStudentTuition = round2(
      batchRows.reduce((s, b) => s + (kind === 'projected' ? b.billedPrincipal : b.collectedPrincipal), 0)
    );
    const totalRevenueTeacherPayouts = round2(
      batchRows.reduce(
        (s, b) => s + (kind === 'projected' ? b.projectedTeacherShare : b.collectedTeacherShare),
        0
      )
    );
    const totalCharityReserve = round2(
      batchRows.reduce(
        (s, b) => s + (kind === 'projected' ? b.projectedCharityShare : b.collectedCharityShare),
        0
      )
    );
    const institutionGrossTuitionShare = round2(
      totalStudentTuition - totalRevenueTeacherPayouts - totalCharityReserve
    );
    const lateFinesIncluded = includeLateFines ? lateFinesCollected : 0;
    const institutionGrossIncome = round2(institutionGrossTuitionShare + lateFinesIncluded);
    const totalAllPayouts = round2(
      totalRevenueTeacherPayouts + totalFixedTeacherSalaries + totalStaffSalaries
    );
    const institutionAfterPayroll = round2(
      institutionGrossIncome - totalFixedTeacherSalaries - totalStaffSalaries
    );
    // Projected reflects accrual net after all incurred expenses (paid + due);
    // Collected reflects cash-basis net after actual cash expenses paid out so far.
    const expenseDeduction = kind === 'projected' ? totalExpenses : totalExpensesPaid;
    const institutionFinalNetIncome = round2(
      institutionAfterPayroll - expenseDeduction - extraSimulatedExpense
    );

    return {
      totalStudentTuition,
      lateFinesIncluded,
      totalRevenueTeacherPayouts,
      totalCharityReserve,
      institutionGrossTuitionShare,
      institutionGrossIncome,
      totalFixedTeacherSalaries,
      totalStaffSalaries,
      totalAllPayouts,
      institutionAfterPayroll,
      totalExpenses,
      totalExpensesPaid,
      totalExpensesDue,
      extraSimulatedExpense,
      institutionFinalNetIncome,
    };
  };

  const projected = buildWaterfall('projected');
  const collected = buildWaterfall('collected');

  // Owner Overall Income Vault (Saleh Ahmed Mahin's teaching earnings + Institution Final Net)
  const ownerRow = ownerTeacher ? teacherRows.find((t) => t.teacherId === ownerTeacher.teacherId) : undefined;
  const ownerTeacherEarningsCollected = ownerRow?.collectedPayout ?? 0;
  const ownerTeacherEarningsProjected = ownerRow?.projectedPayout ?? 0;

  const ownerVault: OwnerIncomeVaultSummary = {
    ownerTeacherId: ownerTeacher?.teacherId ?? null,
    ownerTeacherName: ownerTeacher?.fullName ?? 'Saleh Ahmed Mahin',
    ownerCompensationCategory: ownerTeacher?.compensationCategory ?? null,
    ownerTeacherEarningsCollected,
    ownerTeacherEarningsProjected,
    institutionFinalNetCollected: collected.institutionFinalNetIncome,
    institutionFinalNetProjected: projected.institutionFinalNetIncome,
    ownerOverallTotalCollected: round2(ownerTeacherEarningsCollected + collected.institutionFinalNetIncome),
    ownerOverallTotalProjected: round2(ownerTeacherEarningsProjected + projected.institutionFinalNetIncome),
  };

  return {
    period,
    billingMonth,
    billingYear,
    billedObligationCount: periodObls.length,
    paidObligationCount: periodObls.filter((o) => o.paidPrincipal > 0).length,
    projected,
    collected,
    batchRows,
    teacherRows,
    staffRows,
    monthlyExpenses,
    expensesByCategory,
    ownerVault,
  };
}
