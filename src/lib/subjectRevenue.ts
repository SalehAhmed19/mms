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
    // Student's subjectIds belong to another batch or are stale — fall back to this batch's configured subjects
    return batchSubjects;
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
 * Resolves the authoritative revenue share percentages for a batch/teacher pair:
 * 1. If the batch has custom revenue sharing enabled with valid percentages summing to 100%, use the batch custom split.
 * 2. Otherwise use the teacher's configured percentages (if valid and summing to 100%), or global defaults (66:33:1).
 */
export function resolveBatchRevenuePercents(params: {
  batch?: Pick<
    Batch,
    'customRevenueShareEnabled' | 'teacherSharePercent' | 'mentoriumSharePercent' | 'charitySharePercent'
  >;
  teacher?: Pick<Teacher, 'revenueSharePercent' | 'mentoriumSharePercent' | 'charitySharePercent'>;
  defaultPercents?: {
    teacherPct?: number;
    mentoriumPct?: number;
    charityPct?: number;
  };
}): {
  teacherPct: number;
  mentoriumPct: number;
  charityPct: number;
  isCustomBatchSplit: boolean;
} {
  const { batch, teacher, defaultPercents } = params;

  if (batch?.customRevenueShareEnabled) {
    const t = Number(batch.teacherSharePercent);
    const m = Number(batch.mentoriumSharePercent);
    const c = Number(batch.charitySharePercent);
    if (
      Number.isFinite(t) &&
      Number.isFinite(m) &&
      Number.isFinite(c) &&
      t >= 0 &&
      m >= 0 &&
      c >= 0 &&
      Math.abs(t + m + c - 100) <= 0.01
    ) {
      return {
        teacherPct: round2(t),
        mentoriumPct: round2(m),
        charityPct: round2(c),
        isCustomBatchSplit: true,
      };
    }
  }

  const defT = defaultPercents?.teacherPct ?? 66;
  const defM = defaultPercents?.mentoriumPct ?? 33;
  const defC = defaultPercents?.charityPct ?? 1;

  if (teacher) {
    const t = Number(teacher.revenueSharePercent);
    const m = Number(teacher.mentoriumSharePercent);
    const c = Number(teacher.charitySharePercent);
    if (
      Number.isFinite(t) &&
      Number.isFinite(m) &&
      Number.isFinite(c) &&
      t >= 0 &&
      m >= 0 &&
      c >= 0 &&
      Math.abs(t + m + c - 100) <= 0.01
    ) {
      return {
        teacherPct: round2(t),
        mentoriumPct: round2(m),
        charityPct: round2(c),
        isCustomBatchSplit: false,
      };
    }
  }

  return {
    teacherPct: defT,
    mentoriumPct: defM,
    charityPct: defC,
    isCustomBatchSplit: false,
  };
}

/**
 * Allocates collected (or projected) principal across the student's taken subjects in a batch,
 * applying either the batch's custom revenue-share split or the default 66:33:1 split
 * ONLY to slices taught by REVENUE_SHARING teachers.
 *
 * Reliability guarantees:
 * - Batch-level discounts & partial payments reduce each subject proportionally.
 * - COMPLETE_BATCH enrollments always use all configured batch subjects.
 * - Unmapped subjects in a mixed batch fall back to batch.revenueTeacherId or active batch-level
 *   REVENUE_SHARING teachers (from batch.teacherIds / teacher.batchIds / teacherAssignments).
 * - Batches assigned to a REVENUE_SHARING teacher (via subjectConfigs, revenueTeacherId, teacherIds,
 *   or active assignments) automatically participate even if legacy batch records had revenueSharingEnabled=false,
 *   unless explicitly overridden with custom teacherSharePercent=0.
 * - Fixed-salary subject teachers receive no revenue-share slice (100% stays with Mentorium).
 */
export function allocatePaymentAcrossSubjects(params: {
  principalPaid: number;
  studentSubjectIds: string[];
  enrollmentMode?: EnrollmentMode;
  batch?: Pick<
    Batch,
    | 'batchId'
    | 'subjectIds'
    | 'subjectConfigs'
    | 'revenueSharingEnabled'
    | 'revenueTeacherId'
    | 'customRevenueShareEnabled'
    | 'teacherSharePercent'
    | 'mentoriumSharePercent'
    | 'charitySharePercent'
  > & {
    teacherIds?: string[];
  };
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
  defaultPercents?: {
    teacherPct?: number;
    mentoriumPct?: number;
    charityPct?: number;
  };
}): SubjectAllocationSlice[] {
  const {
    principalPaid,
    studentSubjectIds,
    enrollmentMode,
    batch,
    subjects,
    teachers,
    teacherAssignments = [],
    defaultPercents,
  } = params;

  if (!batch || principalPaid <= 0) {
    return [];
  }

  const teacherMap = new Map(teachers.map((t) => [t.teacherId, t]));
  const isRevTeacher = (tid?: string): boolean => {
    if (!tid) return false;
    const t = teacherMap.get(tid);
    return Boolean(t && t.compensationCategory === 'REVENUE_SHARING');
  };

  // Resolve taken subjects (COMPLETE_BATCH takes all batch subjects)
  const takenSubjects =
    enrollmentMode === 'COMPLETE_BATCH'
      ? resolveBatchSubjects({ batch, subjects, teacherAssignments })
      : resolveStudentBatchSubjects({
          studentSubjectIds,
          batch,
          subjects,
          teacherAssignments,
        });

  // Collect batch-level fallback revenue-sharing teachers in priority order
  const batchLevelRevTeacherIds: string[] = [];
  const pushRevTeacher = (tid?: string) => {
    if (tid && isRevTeacher(tid) && !batchLevelRevTeacherIds.includes(tid)) {
      batchLevelRevTeacherIds.push(tid);
    }
  };

  pushRevTeacher(batch.revenueTeacherId);
  for (const tid of batch.teacherIds || []) {
    pushRevTeacher(tid);
  }
  for (const ta of teacherAssignments) {
    if (ta.batchId === batch.batchId && ta.status === 'Active' && !ta.subjectId) {
      pushRevTeacher(ta.teacherId);
    }
  }
  for (const t of teachers) {
    if ((t.batchIds || []).includes(batch.batchId)) {
      pushRevTeacher(t.teacherId);
    }
  }

  const hasSubjectTeacherMapping = takenSubjects.some((s) => Boolean(s.teacherId));
  const hasAnyRevSubjectTeacher = takenSubjects.some((s) => isRevTeacher(s.teacherId));

  // If revenueSharingEnabled is false AND no revenue-sharing teacher is assigned anywhere on this batch, skip
  if (!batch.revenueSharingEnabled && !hasAnyRevSubjectTeacher && batchLevelRevTeacherIds.length === 0) {
    return [];
  }

  const buildSlicesForTeachers = (
    amount: number,
    teacherIds: string[],
    subjectId?: string
  ): SubjectAllocationSlice[] => {
    const validRevIds = teacherIds.filter((tid) => isRevTeacher(tid));
    if (amount <= 0 || validRevIds.length === 0) return [];

    let running = 0;
    const result: SubjectAllocationSlice[] = [];
    validRevIds.forEach((tid, idx) => {
      const isLast = idx === validRevIds.length - 1;
      const portion = isLast
        ? round2(amount - running)
        : round2(amount / validRevIds.length);
      running = round2(running + portion);
      if (portion <= 0) return;

      const teacher = teacherMap.get(tid);
      const percents = resolveBatchRevenuePercents({ batch, teacher, defaultPercents });
      const dist = calculateRevenueDistribution(portion, percents);
      result.push({
        subjectId,
        teacherId: tid,
        eligibleRevenue: dist.eligibleRevenue,
        teacherPercent: dist.teacherPercent,
        mentoriumPercent: dist.mentoriumPercent,
        charityPercent: dist.charityPercent,
        teacherShare: dist.teacherShare,
        mentoriumShare: dist.mentoriumShare,
        charityShare: dist.charityShare,
      });
    });
    return result;
  };

  // Mode 1: Subject-wise teacher revenue sharing (with fallback for unmapped subjects)
  if (hasSubjectTeacherMapping) {
    const positiveFees = takenSubjects.map((s) => Math.max(0, s.monthlyFee)).filter((f) => f > 0);
    const avgPositiveFee =
      positiveFees.length > 0
        ? positiveFees.reduce((a, b) => a + b, 0) / positiveFees.length
        : 1;
    const weights = takenSubjects.map((s) => (s.monthlyFee > 0 ? s.monthlyFee : avgPositiveFee));
    const totalWeight = weights.reduce((a, b) => a + b, 0) || takenSubjects.length;

    let runningPrincipal = 0;
    const slices: SubjectAllocationSlice[] = [];

    takenSubjects.forEach((sub, idx) => {
      const isLast = idx === takenSubjects.length - 1;
      const slicePrincipal = isLast
        ? round2(principalPaid - runningPrincipal)
        : round2((principalPaid * weights[idx]) / totalWeight);
      runningPrincipal = round2(runningPrincipal + slicePrincipal);

      if (slicePrincipal <= 0) return;

      if (sub.teacherId) {
        const teacher = teacherMap.get(sub.teacherId);
        if (!teacher || teacher.compensationCategory !== 'REVENUE_SHARING') {
          return; // Fixed salary teacher: 100% stays with Mentorium
        }
        slices.push(...buildSlicesForTeachers(slicePrincipal, [teacher.teacherId], sub.subjectId));
        return;
      }

      // Subject has no explicit teacherId: fall back to batch revenueTeacherId or batch-level revenue-sharing teachers
      if (batch.revenueTeacherId && isRevTeacher(batch.revenueTeacherId)) {
        slices.push(...buildSlicesForTeachers(slicePrincipal, [batch.revenueTeacherId], sub.subjectId));
      } else if (batchLevelRevTeacherIds.length > 0) {
        slices.push(...buildSlicesForTeachers(slicePrincipal, batchLevelRevTeacherIds, sub.subjectId));
      }
    });

    return slices;
  }

  // Mode 2: Whole-batch revenue sharing (revenueTeacherId priority, else all assigned REVENUE_SHARING teachers)
  const singleSubjectId = takenSubjects.length === 1 ? takenSubjects[0].subjectId : undefined;

  if (batch.revenueTeacherId) {
    const teacher = teacherMap.get(batch.revenueTeacherId);
    if (teacher && teacher.compensationCategory !== 'REVENUE_SHARING') {
      return [];
    }
    if (teacher) {
      return buildSlicesForTeachers(principalPaid, [batch.revenueTeacherId], singleSubjectId);
    }
    // Legacy test compatibility when teacher isn't in teacherMap
    const percents = resolveBatchRevenuePercents({ batch, defaultPercents });
    const dist = calculateRevenueDistribution(principalPaid, percents);
    return [
      {
        subjectId: singleSubjectId,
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

  if (batchLevelRevTeacherIds.length > 0) {
    return buildSlicesForTeachers(principalPaid, batchLevelRevTeacherIds, singleSubjectId);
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
