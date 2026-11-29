import type {
  Batch,
  BatchSubjectConfig,
  EnrollmentMode,
  RevenueAllocation,
  Student,
  Subject,
  Teacher,
  TeacherAssignment,
} from '../types/mms';
import { calculateNetMonthlyFee, calculateRevenueDistribution } from './businessRules';

type DiscountType = Student['discountType'];

export interface ResolvedBatchSubject {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  monthlyFee: number;
  teacherId?: string;
}

export interface SubjectFeeLineItem {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  teacherId?: string;
  baseFee: number;
  allocatedGross: number;
  allocatedDiscount: number;
  allocatedNet: number;
}

export interface SubjectFeeBreakdown {
  grossTotal: number;
  discountAmount: number;
  waiverAmount: number;
  netPrincipal: number;
  items: SubjectFeeLineItem[];
}

export interface SubjectAllocationSlice {
  subjectId?: string;
  teacherId: string;
  eligibleRevenue: number;
  teacherPercent: number;
  mentoriumPercent: number;
  charityPercent: number;
  teacherShare: number;
  mentoriumShare: number;
  charityShare: number;
}

export interface TeacherSubjectEarningRow {
  key: string;
  period: string;
  teacherId: string;
  batchId: string;
  subjectId?: string;
  studentIds: string[];
  studentCount: number;
  eligibleRevenue: number;
  teacherShare: number;
  mentoriumShare: number;
  charityShare: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Normalizes and deduplicates BatchSubjectConfig rows for a batch.
 */
export function normalizeBatchSubjectConfigs(
  subjectConfigs: BatchSubjectConfig[] | undefined,
  fallbackSubjectIds: string[] = []
): BatchSubjectConfig[] {
  const map = new Map<string, BatchSubjectConfig>();

  for (const cfg of subjectConfigs || []) {
    if (!cfg.subjectId || !cfg.subjectId.trim()) continue;
    const subjectId = cfg.subjectId.trim();
    map.set(subjectId, {
      subjectId,
      teacherId: cfg.teacherId?.trim() || undefined,
      monthlyFee:
        cfg.monthlyFee !== undefined && Number.isFinite(cfg.monthlyFee) && cfg.monthlyFee >= 0
          ? Math.round(cfg.monthlyFee)
          : undefined,
    });
  }

  for (const sid of fallbackSubjectIds) {
    const subjectId = sid.trim();
    if (!subjectId || map.has(subjectId)) continue;
    map.set(subjectId, { subjectId });
  }

  return Array.from(map.values());
}

/**
 * Resolves all subjects configured on a batch along with their effective per-subject fee
 * and assigned teacher (Batch.subjectConfigs takes priority, then active subject-level TeacherAssignment).
 */
export function resolveBatchSubjects(params: {
  batch: Pick<Batch, 'batchId' | 'subjectIds' | 'subjectConfigs'>;
  subjects: Pick<Subject, 'subjectId' | 'code' | 'name' | 'defaultSubjectFee'>[];
  teacherAssignments?: Pick<TeacherAssignment, 'batchId' | 'subjectId' | 'teacherId' | 'status'>[];
}): ResolvedBatchSubject[] {
  const { batch, subjects, teacherAssignments = [] } = params;
  const subjectMap = new Map(subjects.map((s) => [s.subjectId, s]));
  const configs = normalizeBatchSubjectConfigs(batch.subjectConfigs, batch.subjectIds);

  return configs.map((cfg) => {
    const sub = subjectMap.get(cfg.subjectId);
    const activeAssign = teacherAssignments.find(
      (ta) => ta.batchId === batch.batchId && ta.subjectId === cfg.subjectId && ta.status === 'Active'
    );
    return {
      subjectId: cfg.subjectId,
      subjectCode: sub?.code || cfg.subjectId,
      subjectName: sub?.name || cfg.subjectId,
      monthlyFee: cfg.monthlyFee !== undefined ? cfg.monthlyFee : (sub?.defaultSubjectFee ?? 0),
      teacherId: cfg.teacherId || activeAssign?.teacherId || undefined,
    };
  });
}

/**
 * Resolves which subjects a specific student is taking inside a batch.
 * - If the student explicitly selected subjects (`studentSubjectIds`), intersects with the batch's
 *   subjects (or resolves directly from the subject catalog if the batch has no subject list).
 * - If `studentSubjectIds` is empty, defaults to all subjects configured on the batch.
 */
export function resolveStudentBatchSubjects(params: {
  studentSubjectIds: string[];
  batch: Pick<Batch, 'batchId' | 'subjectIds' | 'subjectConfigs'>;
  subjects: Pick<Subject, 'subjectId' | 'code' | 'name' | 'defaultSubjectFee'>[];
  teacherAssignments?: Pick<TeacherAssignment, 'batchId' | 'subjectId' | 'teacherId' | 'status'>[];
}): ResolvedBatchSubject[] {
  const { studentSubjectIds, batch, subjects, teacherAssignments = [] } = params;
  const batchSubjects = resolveBatchSubjects({ batch, subjects, teacherAssignments });
  const chosenSet = new Set((studentSubjectIds || []).filter(Boolean));

  if (chosenSet.size === 0) {
    return batchSubjects;
  }

  if (batchSubjects.length > 0) {
    const intersection = batchSubjects.filter((bs) => chosenSet.has(bs.subjectId));
    if (intersection.length > 0) {
      return intersection;
    }
  }

  const subjectMap = new Map(subjects.map((s) => [s.subjectId, s]));
  const direct: ResolvedBatchSubject[] = [];
  for (const sid of chosenSet) {
    const sub = subjectMap.get(sid);
    const activeAssign = teacherAssignments.find(
      (ta) => ta.batchId === batch.batchId && ta.subjectId === sid && ta.status === 'Active'
    );
    direct.push({
      subjectId: sid,
      subjectCode: sub?.code || sid,
      subjectName: sub?.name || sid,
      monthlyFee: sub?.defaultSubjectFee ?? 0,
      teacherId: activeAssign?.teacherId || undefined,
    });
  }
  return direct;
}

export interface BatchPackagePricing {
  subjectCount: number;
  subjectWiseTotal: number;
  packageFee: number;
  hasPackageDiscount: boolean;
  savingsAmount: number;
  discountPercent: number;
  discountPercentLabel: string;
}

/**
 * Compares the sum of individual per-subject fees on a batch against the batch's
 * full-batch package fee (`batch.monthlyFee`) to compute savings and discount %.
 * Example: 3 subjects × ৳750 = ৳2,250 vs package fee ৳2,000 -> Save ৳250 (11.1% OFF).
 */
export function calculateBatchPackagePricing(params: {
  batch: Pick<Batch, 'batchId' | 'monthlyFee' | 'subjectIds' | 'subjectConfigs'>;
  subjects: Pick<Subject, 'subjectId' | 'code' | 'name' | 'defaultSubjectFee'>[];
  teacherAssignments?: Pick<TeacherAssignment, 'batchId' | 'subjectId' | 'teacherId' | 'status'>[];
}): BatchPackagePricing {
  const resolvedSubs = resolveBatchSubjects({
    batch: params.batch,
    subjects: params.subjects,
    teacherAssignments: params.teacherAssignments,
  });
  const subjectWiseTotal = Math.round(
    resolvedSubs.reduce((sum, s) => sum + Math.max(0, Number(s.monthlyFee) || 0), 0)
  );
  const packageFee = Math.max(0, Math.round(Number(params.batch.monthlyFee) || 0));
  const hasPackageDiscount = subjectWiseTotal > 0 && packageFee < subjectWiseTotal;
  const savingsAmount = hasPackageDiscount ? Math.round((subjectWiseTotal - packageFee) * 100) / 100 : 0;
  const discountPercent = hasPackageDiscount
    ? Math.round(((subjectWiseTotal - packageFee) / subjectWiseTotal) * 1000) / 10
    : 0;
  const discountPercentLabel = Number.isInteger(discountPercent)
    ? `${discountPercent}%`
    : `${discountPercent.toFixed(1)}%`;

  return {
    subjectCount: resolvedSubs.length,
    subjectWiseTotal,
    packageFee,
    hasPackageDiscount,
    savingsAmount,
    discountPercent,
    discountPercentLabel,
  };
}

export interface EnrollmentFeePolicyResult {
  enrollmentMode: EnrollmentMode;
  effectiveSubjectIds: string[];
  takenSubjects: ResolvedBatchSubject[];
  subjectSum: number;
  batchFee: number;
  customFeeAllowed: boolean;
  grossMonthlyFee: number;
  monthlyFeeOverrideToStore: number | undefined;
  feeRuleLabel: string;
}

/**
 * Authoritative coaching-center enrollment fee policy:
 * 1. COMPLETE_BATCH: student enrolls in all subjects of the batch and pays the batch's official monthly fee.
 * 2. SUBJECT_WISE (1 or 2 subjects): strictly pays the sum of the selected per-subject fees
 *    (e.g., 1 subject = ৳750; 2 subjects = ৳750 + ৳750 = ৳1,500). Custom fee override is NOT allowed.
 * 3. SUBJECT_WISE (3 or more subjects): defaults to sum of selected per-subject fees, AND unlocks
 *    optional custom fee setting (`customFeeAmount`) by the admin.
 */
export function resolveEnrollmentFeePolicy(params: {
  enrollmentMode: EnrollmentMode;
  selectedSubjectIds?: string[];
  customFeeAmount?: number | null;
  batch: Pick<Batch, 'batchId' | 'monthlyFee' | 'subjectIds' | 'subjectConfigs'>;
  subjects: Pick<Subject, 'subjectId' | 'code' | 'name' | 'defaultSubjectFee'>[];
  teacherAssignments?: Pick<TeacherAssignment, 'batchId' | 'subjectId' | 'teacherId' | 'status'>[];
}): EnrollmentFeePolicyResult {
  const {
    enrollmentMode,
    selectedSubjectIds = [],
    customFeeAmount,
    batch,
    subjects,
    teacherAssignments = [],
  } = params;

  const allBatchSubjects = resolveBatchSubjects({ batch, subjects, teacherAssignments });
  const batchFee = Math.max(0, Math.round(batch.monthlyFee || 0));

  if (enrollmentMode === 'COMPLETE_BATCH') {
    const subjectSum = Math.round(allBatchSubjects.reduce((s, item) => s + Math.max(0, item.monthlyFee), 0));
    const grossMonthlyFee = batchFee > 0 ? batchFee : subjectSum;
    return {
      enrollmentMode: 'COMPLETE_BATCH',
      effectiveSubjectIds: allBatchSubjects.map((s) => s.subjectId),
      takenSubjects: allBatchSubjects,
      subjectSum,
      batchFee,
      customFeeAllowed: false,
      grossMonthlyFee,
      monthlyFeeOverrideToStore: undefined,
      feeRuleLabel: 'Complete Batch Fee',
    };
  }

  // SUBJECT_WISE
  const uniqueSelected = Array.from(new Set(selectedSubjectIds.filter(Boolean)));
  const takenSubjects =
    uniqueSelected.length > 0
      ? resolveStudentBatchSubjects({
          studentSubjectIds: uniqueSelected,
          batch,
          subjects,
          teacherAssignments,
        })
      : [];

  const subjectSum = Math.round(takenSubjects.reduce((s, item) => s + Math.max(0, item.monthlyFee), 0));
  const customFeeAllowed = takenSubjects.length >= 3;
  const hasValidCustomFee =
    customFeeAllowed &&
    customFeeAmount !== undefined &&
    customFeeAmount !== null &&
    Number.isFinite(customFeeAmount) &&
    customFeeAmount >= 0;

  const grossMonthlyFee = hasValidCustomFee ? Math.round(customFeeAmount!) : subjectSum;
  const monthlyFeeOverrideToStore = hasValidCustomFee ? Math.round(customFeeAmount!) : undefined;

  let feeRuleLabel = 'Per-Subject Fee';
  if (takenSubjects.length === 1) {
    feeRuleLabel = 'Strict Per-Subject (1 subject)';
  } else if (takenSubjects.length === 2) {
    feeRuleLabel = 'Strict Per-Subject (2 subjects)';
  } else if (takenSubjects.length >= 3) {
    feeRuleLabel = hasValidCustomFee
      ? `Custom Package (${takenSubjects.length} subjects)`
      : `Per-Subject Sum (${takenSubjects.length} subjects)`;
  }

  return {
    enrollmentMode: 'SUBJECT_WISE',
    effectiveSubjectIds: takenSubjects.map((s) => s.subjectId),
    takenSubjects,
    subjectSum,
    batchFee,
    customFeeAllowed,
    grossMonthlyFee,
    monthlyFeeOverrideToStore,
    feeRuleLabel,
  };
}

/**
 * Determines the gross monthly fee for a student in a batch:
 * 1. Explicit `monthlyFeeOverride` wins if provided (e.g., custom fee for 3+ subjects or manual override).
 * 2. If `enrollmentMode === 'COMPLETE_BATCH'`, uses `batch.monthlyFee` (falling back to subject sum if 0).
 * 3. If `enrollmentMode === 'SUBJECT_WISE'` (or student takes a subset of batch subjects, or batch is PER_SUBJECT),
 *    sums the student's taken subject fees.
 * 4. Otherwise falls back to `batch.monthlyFee` (or default 1500 if no batch).
 */
export function resolveStudentMonthlyGrossFee(params: {
  monthlyFeeOverride?: number;
  enrollmentMode?: EnrollmentMode;
  studentSubjectIds: string[];
  batch?: Pick<Batch, 'batchId' | 'feeType' | 'monthlyFee' | 'subjectIds' | 'subjectConfigs'>;
  subjects: Pick<Subject, 'subjectId' | 'code' | 'name' | 'defaultSubjectFee'>[];
  teacherAssignments?: Pick<TeacherAssignment, 'batchId' | 'subjectId' | 'teacherId' | 'status'>[];
}): {
  grossFee: number;
  source: 'OVERRIDE' | 'SUBJECT_SUM' | 'BATCH_FEE' | 'DEFAULT';
  takenSubjects: ResolvedBatchSubject[];
} {
  const {
    monthlyFeeOverride,
    enrollmentMode,
    studentSubjectIds,
    batch,
    subjects,
    teacherAssignments = [],
  } = params;

  const takenSubjects = batch
    ? resolveStudentBatchSubjects({ studentSubjectIds, batch, subjects, teacherAssignments })
    : [];

  if (monthlyFeeOverride !== undefined && Number.isFinite(monthlyFeeOverride) && monthlyFeeOverride >= 0) {
    return { grossFee: Math.round(monthlyFeeOverride), source: 'OVERRIDE', takenSubjects };
  }

  if (batch) {
    const allBatchSubjects = resolveBatchSubjects({ batch, subjects, teacherAssignments });
    const subjectSum = Math.round(takenSubjects.reduce((sum, s) => sum + Math.max(0, s.monthlyFee), 0));

    if (enrollmentMode === 'COMPLETE_BATCH') {
      if (batch.monthlyFee > 0) {
        return { grossFee: Math.round(batch.monthlyFee), source: 'BATCH_FEE', takenSubjects: allBatchSubjects };
      }
      if (subjectSum > 0) {
        return { grossFee: subjectSum, source: 'SUBJECT_SUM', takenSubjects: allBatchSubjects };
      }
    }

    const isPartialSubjectEnrollment =
      allBatchSubjects.length > 0 && takenSubjects.length > 0 && takenSubjects.length < allBatchSubjects.length;

    if (
      takenSubjects.length > 0 &&
      subjectSum > 0 &&
      (enrollmentMode === 'SUBJECT_WISE' ||
        batch.feeType === 'PER_SUBJECT' ||
        isPartialSubjectEnrollment ||
        batch.monthlyFee <= 0)
    ) {
      return { grossFee: subjectSum, source: 'SUBJECT_SUM', takenSubjects };
    }

    if (batch.monthlyFee > 0) {
      return { grossFee: Math.round(batch.monthlyFee), source: 'BATCH_FEE', takenSubjects };
    }

    if (subjectSum > 0) {
      return { grossFee: subjectSum, source: 'SUBJECT_SUM', takenSubjects };
    }
  }

  return { grossFee: 1500, source: 'DEFAULT', takenSubjects };
}

/**
 * Splits a student's gross monthly fee, batch-level discount, and waiver proportionally across
 * all subjects the student is taking (weighted by each subject's monthlyFee, with deterministic
 * paisa remainder reconciliation on the last subject).
 */
export function calculateSubjectFeeBreakdown(params: {
  takenSubjects: ResolvedBatchSubject[];
  grossOverride?: number;
  discountType: DiscountType;
  discountValue: number;
  waiverAmount: number;
}): SubjectFeeBreakdown {
  const { takenSubjects, grossOverride, discountType, discountValue, waiverAmount } = params;
  const rawSum = takenSubjects.reduce((s, item) => s + Math.max(0, item.monthlyFee), 0);
  const grossTotal = Math.max(0, round2(grossOverride !== undefined ? grossOverride : rawSum));

  const netCalc = calculateNetMonthlyFee({
    originalFee: grossTotal,
    discountType,
    discountValue,
    waiverAmount,
  });

  if (takenSubjects.length === 0) {
    return {
      grossTotal,
      discountAmount: netCalc.discountAmount,
      waiverAmount: netCalc.waiverAmount,
      netPrincipal: netCalc.netPrincipal,
      items: [],
    };
  }

  const allZeroFees = takenSubjects.every((s) => s.monthlyFee <= 0);
  const weights = takenSubjects.map((s) => (allZeroFees ? 1 : Math.max(0, s.monthlyFee)));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || takenSubjects.length;

  let runningGross = 0;
  let runningNet = 0;

  const items: SubjectFeeLineItem[] = takenSubjects.map((sub, idx) => {
    const isLast = idx === takenSubjects.length - 1;
    const allocatedGross = isLast
      ? round2(grossTotal - runningGross)
      : round2((grossTotal * weights[idx]) / totalWeight);
    const allocatedNet = isLast
      ? round2(netCalc.netPrincipal - runningNet)
      : round2((netCalc.netPrincipal * weights[idx]) / totalWeight);
    runningGross = round2(runningGross + allocatedGross);
    runningNet = round2(runningNet + allocatedNet);

    return {
      subjectId: sub.subjectId,
      subjectCode: sub.subjectCode,
      subjectName: sub.subjectName,
      teacherId: sub.teacherId,
      baseFee: sub.monthlyFee,
      allocatedGross,
      allocatedDiscount: round2(Math.max(0, allocatedGross - allocatedNet)),
      allocatedNet,
    };
  });

  return {
    grossTotal,
    discountAmount: netCalc.discountAmount,
    waiverAmount: netCalc.waiverAmount,
    netPrincipal: netCalc.netPrincipal,
    items,
  };
}

/**
 * Allocates collected principal across the student's taken subjects in a batch,
 * then applies 66:33:1 revenue sharing ONLY to slices taught by REVENUE_SHARING teachers.
 *
 * - Batch-level discounts & partial payments naturally reduce each subject proportionally
 *   because `principalPaid` is split by subject fee weights.
 * - Fixed-salary subject teachers receive no 66% allocation slice (100% stays with Mentorium).
 * - Backward-compatible: if a revenue-sharing batch has NO subject-teacher mappings configured,
 *   falls back to `batch.revenueTeacherId`.
 */
export function allocatePaymentAcrossSubjects(params: {
  principalPaid: number;
  studentSubjectIds: string[];
  batch?: Pick<
    Batch,
    'batchId' | 'subjectIds' | 'subjectConfigs' | 'revenueSharingEnabled' | 'revenueTeacherId'
  >;
  subjects: Pick<Subject, 'subjectId' | 'code' | 'name' | 'defaultSubjectFee'>[];
  teachers: Pick<
    Teacher,
    'teacherId' | 'compensationCategory' | 'revenueSharePercent' | 'mentoriumSharePercent' | 'charitySharePercent'
  >[];
  teacherAssignments?: Pick<TeacherAssignment, 'batchId' | 'subjectId' | 'teacherId' | 'status'>[];
  defaultPercents?: {
    teacherPct?: number;
    mentoriumPct?: number;
    charityPct?: number;
  };
}): SubjectAllocationSlice[] {
  const {
    principalPaid,
    studentSubjectIds,
    batch,
    subjects,
    teachers,
    teacherAssignments = [],
    defaultPercents,
  } = params;

  if (!batch || !batch.revenueSharingEnabled || principalPaid <= 0) {
    return [];
  }

  const teacherMap = new Map(teachers.map((t) => [t.teacherId, t]));
  const takenSubjects = resolveStudentBatchSubjects({
    studentSubjectIds,
    batch,
    subjects,
    teacherAssignments,
  });

  const hasSubjectTeacherMapping = takenSubjects.some((s) => Boolean(s.teacherId));

  // Mode 1: Subject-wise teacher revenue sharing
  if (hasSubjectTeacherMapping) {
    const allZeroFees = takenSubjects.every((s) => s.monthlyFee <= 0);
    const weights = takenSubjects.map((s) => (allZeroFees ? 1 : Math.max(0, s.monthlyFee)));
    const totalWeight = weights.reduce((a, b) => a + b, 0) || takenSubjects.length;

    let runningPrincipal = 0;
    const slices: SubjectAllocationSlice[] = [];

    takenSubjects.forEach((sub, idx) => {
      const isLast = idx === takenSubjects.length - 1;
      const slicePrincipal = isLast
        ? round2(principalPaid - runningPrincipal)
        : round2((principalPaid * weights[idx]) / totalWeight);
      runningPrincipal = round2(runningPrincipal + slicePrincipal);

      if (slicePrincipal <= 0 || !sub.teacherId) return;

      const teacher = teacherMap.get(sub.teacherId);
      if (!teacher || teacher.compensationCategory !== 'REVENUE_SHARING') {
        return; // Fixed salary teacher: 100% stays with Mentorium
      }

      const dist = calculateRevenueDistribution(slicePrincipal, {
        teacherPct: teacher.revenueSharePercent || defaultPercents?.teacherPct || 66,
        mentoriumPct: teacher.mentoriumSharePercent || defaultPercents?.mentoriumPct || 33,
        charityPct: teacher.charitySharePercent || defaultPercents?.charityPct || 1,
      });

      slices.push({
        subjectId: sub.subjectId,
        teacherId: teacher.teacherId,
        eligibleRevenue: dist.eligibleRevenue,
        teacherPercent: dist.teacherPercent,
        mentoriumPercent: dist.mentoriumPercent,
        charityPercent: dist.charityPercent,
        teacherShare: dist.teacherShare,
        mentoriumShare: dist.mentoriumShare,
        charityShare: dist.charityShare,
      });
    });

    return slices;
  }

  // Mode 2: Legacy batch-level single revenueTeacherId fallback
  if (batch.revenueTeacherId) {
    const teacher = teacherMap.get(batch.revenueTeacherId);
    if (teacher && teacher.compensationCategory !== 'REVENUE_SHARING') {
      return [];
    }
    const dist = calculateRevenueDistribution(principalPaid, {
      teacherPct: teacher?.revenueSharePercent || defaultPercents?.teacherPct || 66,
      mentoriumPct: teacher?.mentoriumSharePercent || defaultPercents?.mentoriumPct || 33,
      charityPct: teacher?.charitySharePercent || defaultPercents?.charityPct || 1,
    });
    return [
      {
        subjectId: takenSubjects.length === 1 ? takenSubjects[0].subjectId : undefined,
        teacherId: batch.revenueTeacherId,
        eligibleRevenue: dist.eligibleRevenue,
        teacherPercent: dist.teacherPercent,
        mentoriumPercent: dist.mentoriumPercent,
        charityPercent: dist.charityPercent,
        teacherShare: dist.teacherShare,
        mentoriumShare: dist.mentoriumShare,
        charityShare: dist.charityShare,
      },
    ];
  }

  return [];
}

/**
 * Summarizes revenue allocations by (Period, Teacher, Batch, Subject) with net student count
 * (students whose payments were fully reversed are excluded from the active paid count).
 */
export function summarizeTeacherSubjectEarnings(
  allocations: Pick<
    RevenueAllocation,
    | 'allocationPeriod'
    | 'teacherId'
    | 'batchId'
    | 'subjectId'
    | 'studentId'
    | 'eligibleRevenue'
    | 'teacherShare'
    | 'mentoriumShare'
    | 'charityShare'
  >[]
): TeacherSubjectEarningRow[] {
  const groups = new Map<
    string,
    {
      period: string;
      teacherId: string;
      batchId: string;
      subjectId?: string;
      studentNetRevenue: Map<string, number>;
      eligibleRevenue: number;
      teacherShare: number;
      mentoriumShare: number;
      charityShare: number;
    }
  >();

  for (const alloc of allocations) {
    const key = `${alloc.allocationPeriod}|${alloc.teacherId}|${alloc.batchId}|${alloc.subjectId || '__BATCH__'}`;
    let entry = groups.get(key);
    if (!entry) {
      entry = {
        period: alloc.allocationPeriod,
        teacherId: alloc.teacherId,
        batchId: alloc.batchId,
        subjectId: alloc.subjectId || undefined,
        studentNetRevenue: new Map(),
        eligibleRevenue: 0,
        teacherShare: 0,
        mentoriumShare: 0,
        charityShare: 0,
      };
      groups.set(key, entry);
    }

    entry.eligibleRevenue = round2(entry.eligibleRevenue + alloc.eligibleRevenue);
    entry.teacherShare = round2(entry.teacherShare + alloc.teacherShare);
    entry.mentoriumShare = round2(entry.mentoriumShare + alloc.mentoriumShare);
    entry.charityShare = round2(entry.charityShare + alloc.charityShare);

    const prevStudentRev = entry.studentNetRevenue.get(alloc.studentId) ?? 0;
    entry.studentNetRevenue.set(alloc.studentId, round2(prevStudentRev + alloc.eligibleRevenue));
  }

  const rows: TeacherSubjectEarningRow[] = [];
  for (const [key, g] of groups.entries()) {
    const activeStudents = Array.from(g.studentNetRevenue.entries())
      .filter(([, rev]) => rev > 0.005)
      .map(([sid]) => sid);

    if (Math.abs(g.eligibleRevenue) < 0.005 && activeStudents.length === 0) {
      continue;
    }

    rows.push({
      key,
      period: g.period,
      teacherId: g.teacherId,
      batchId: g.batchId,
      subjectId: g.subjectId,
      studentIds: activeStudents,
      studentCount: activeStudents.length,
      eligibleRevenue: g.eligibleRevenue,
      teacherShare: g.teacherShare,
      mentoriumShare: g.mentoriumShare,
      charityShare: g.charityShare,
    });
  }

  return rows.sort((a, b) => {
    if (a.period !== b.period) return b.period.localeCompare(a.period);
    if (a.teacherId !== b.teacherId) return a.teacherId.localeCompare(b.teacherId);
    if (a.batchId !== b.batchId) return a.batchId.localeCompare(b.batchId);
    return (a.subjectId || '').localeCompare(b.subjectId || '');
  });
}
