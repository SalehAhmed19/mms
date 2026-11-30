import type {
  ApplicationStatus,
  AttendanceEvent,
  AttendanceSession,
  FineExemptionStatus,
  PaymentStatus,
  Permission,
  UserRole,
} from '../types/mms';

/**
 * Pure, deterministic institutional business rules for Mentorium Management System (MMS).
 * Strictly enforces SRS v2.1 Section 8, 9, 10, 12, 22.3, and 27.
 */

export const INSTITUTION_TIMEZONE = 'Asia/Dhaka';
export const PAYMENT_WINDOW_START_DAY = 5;
export const PAYMENT_WINDOW_END_DAY = 15;
export const LATE_FINE_START_DAY = 16;
export const DAILY_LATE_FINE_BDT = 50;

export const REVENUE_TEACHER_PCT = 66;
export const REVENUE_MENTORIUM_PCT = 33;
export const REVENUE_CHARITY_PCT = 1;

/**
 * Format an instant (or current time) into YYYY-MM-DD in Asia/Dhaka timezone.
 */
export function getDhakaDateString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: INSTITUTION_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function getDhakaDateTimeString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: INSTITUTION_TIMEZONE,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Institutional ID formatter:
 * Students: MIE-S001, MIE-S002, ...
 * Teachers: MIE-T001, MIE-T002, ...
 * Staff: MIE-ST001, MIE-ST002, ...
 */
export function formatInstitutionalId(
  type: 'STUDENT' | 'TEACHER' | 'STAFF',
  sequenceNumber: number
): string {
  if (!Number.isInteger(sequenceNumber) || sequenceNumber < 1) {
    throw new Error('Sequence number must be a positive integer');
  }
  const padded = String(sequenceNumber).padStart(3, '0');
  if (type === 'STUDENT') return `MIE-S${padded}`;
  if (type === 'TEACHER') return `MIE-T${padded}`;
  return `MIE-ST${padded}`;
}

/**
 * Calculate net monthly fee (SRS §9.5):
 * Net Monthly Fee = max(0, Original Fee - Approved Discounts - Approved Waivers)
 */
export function calculateNetMonthlyFee(params: {
  originalFee: number;
  discountType?: 'NONE' | 'FIXED' | 'PERCENTAGE';
  discountValue?: number;
  waiverAmount?: number;
}): { discountAmount: number; waiverAmount: number; netPrincipal: number } {
  const original = Math.max(0, Math.round(params.originalFee));
  const rawDiscountVal = Math.max(0, params.discountValue ?? 0);
  let discountAmount = 0;

  if (params.discountType === 'FIXED') {
    discountAmount = Math.min(original, Math.round(rawDiscountVal));
  } else if (params.discountType === 'PERCENTAGE') {
    const pct = Math.min(100, rawDiscountVal);
    discountAmount = Math.round((original * pct) / 100);
  }

  const afterDiscount = Math.max(0, original - discountAmount);
  const waiverAmount = Math.min(afterDiscount, Math.max(0, Math.round(params.waiverAmount ?? 0)));
  const netPrincipal = Math.max(0, original - discountAmount - waiverAmount);

  return { discountAmount, waiverAmount, netPrincipal };
}

/**
 * Pure calculation for editing an existing FeeObligation's principal/discount/waiver.
 * Enforces non-negative net principal and ensures net principal cannot drop below already paid principal.
 */
export function computeObligationFeeAdjustment(params: {
  previousNetPrincipal: number;
  paidPrincipal: number;
  principalAmount: number;
  discountAmount: number;
  waiverAmount: number;
}): {
  principalAmount: number;
  discountAmount: number;
  waiverAmount: number;
  netPrincipal: number;
  delta: number;
  valid: boolean;
  error?: string;
} {
  const principalAmount = Math.max(0, Math.round(params.principalAmount));
  const discountAmount = Math.min(principalAmount, Math.max(0, Math.round(params.discountAmount)));
  const afterDiscount = Math.max(0, principalAmount - discountAmount);
  const waiverAmount = Math.min(afterDiscount, Math.max(0, Math.round(params.waiverAmount)));
  const netPrincipal = Math.max(0, principalAmount - discountAmount - waiverAmount);
  const paidPrincipal = Math.max(0, Math.round(params.paidPrincipal));

  if (netPrincipal < paidPrincipal) {
    return {
      principalAmount,
      discountAmount,
      waiverAmount,
      netPrincipal,
      delta: netPrincipal - params.previousNetPrincipal,
      valid: false,
      error: `Adjusted net principal (৳${netPrincipal}) cannot be less than already paid principal (৳${paidPrincipal}).`,
    };
  }

  return {
    principalAmount,
    discountAmount,
    waiverAmount,
    netPrincipal,
    delta: netPrincipal - params.previousNetPrincipal,
    valid: true,
  };
}

function parseYMD(ymd: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date string: ${ymd}`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function daysBetweenUTC(startYmd: string, endYmd: string): number {
  const s = parseYMD(startYmd);
  const e = parseYMD(endYmd);
  const utcStart = Date.UTC(s.year, s.month - 1, s.day);
  const utcEnd = Date.UTC(e.year, e.month - 1, e.day);
  return Math.floor((utcEnd - utcStart) / (24 * 60 * 60 * 1000));
}

export interface FineCalculationInput {
  billingYear: number;
  billingMonth: number; // 1-12
  netPrincipal: number;
  paidPrincipal: number;
  paidFine?: number;
  evaluationDateDhaka: string; // YYYY-MM-DD in Asia/Dhaka
  principalCompletedDateDhaka?: string; // YYYY-MM-DD when principal reached 0
  applicationSubmitted: boolean;
  applicationStatus: ApplicationStatus;
  fineExemptionStatus: FineExemptionStatus;
  approvedExemptionAmount: number;
  dailyRate?: number;
}

export interface FineCalculationResult {
  paymentWindowStart: string;
  dueDate: string;
  chargeableLateDays: number;
  originalFine: number;
  approvedExemption: number;
  finalFine: number;
  fineProvisional: boolean;
  outstandingPrincipal: number;
  outstandingFine: number;
  totalOutstanding: number;
  paymentStatus: PaymentStatus;
}

/**
 * Authoritative Monthly Fee & Late Fine calculation engine (SRS §10 & §22.3).
 *
 * Rules:
 * - Payment window: 5th–15th inclusive.
 * - First chargeable late day: 16th of the billing month.
 * - Daily fine: BDT 50 per chargeable day (inclusive of the 16th through evaluation/completion date).
 *   Example: 15th => 0 days (৳0), 16th => 1 day (৳50), 20th => 5 days (৳250), 25th => 10 days (৳500).
 * - Partial payment does NOT stop fine accumulation while principal remains unpaid.
 * - Completed principal payment freezes fine accumulation on principalCompletedDateDhaka.
 * - Submitting an application does NOT waive a fine; fine becomes provisional while Submitted / Under Review.
 * - Fine exemption requires administrative approval (Approved status):
 *   Final Fine = max(0, Original Fine - Approved Exemption).
 * - Previous month's unpaid fine remains recorded based on the last day of that billing month (or current date if uncompleted).
 */
export function calculateMonthlyFineAndStatus(input: FineCalculationInput): FineCalculationResult {
  const dailyRate = input.dailyRate ?? DAILY_LATE_FINE_BDT;
  const mm = String(input.billingMonth).padStart(2, '0');
  const paymentWindowStart = `${input.billingYear}-${mm}-05`;
  const dueDate = `${input.billingYear}-${mm}-15`;
  const firstLateDate = `${input.billingYear}-${mm}-16`;

  const netPrincipal = Math.max(0, Math.round(input.netPrincipal));
  const paidPrincipal = Math.max(0, Math.round(input.paidPrincipal));
  const paidFine = Math.max(0, Math.round(input.paidFine ?? 0));
  const outstandingPrincipal = Math.max(0, netPrincipal - paidPrincipal);

  // If net principal is 0 (fully waived), no fine applies
  if (netPrincipal === 0) {
    return {
      paymentWindowStart,
      dueDate,
      chargeableLateDays: 0,
      originalFine: 0,
      approvedExemption: 0,
      finalFine: 0,
      fineProvisional: false,
      outstandingPrincipal: 0,
      outstandingFine: 0,
      totalOutstanding: 0,
      paymentStatus: 'Waived',
    };
  }

  // Determine effective stop date for fine accumulation:
  // If principal is fully settled, fine stops accumulating at principalCompletedDateDhaka.
  // Otherwise, fine accumulates through evaluationDateDhaka (capped at the billing month end
  // if we want per-month isolation, OR up to evaluation date—Wait: SRS §10.3 & §22.3 Test 14:
  // "Previous month remains unpaid -> Previous month's fine remains recorded" and
  // "Payment on 25th -> 10 days (16th-25th)"). For previous months where evaluationDate is in a later month,
  // capping per billing month at the last calendar day of that billing month keeps each monthly obligation
  // bounded to its billing month's calendar while preserving its unpaid fine! Let's check:
  // Within the billing month: daysBetween(16th, effectiveDate) + 1.
  // In a subsequent month: if still unpaid, cap at last day of that billing month (16th through end of month)
  // so previous month's recorded fine stays stable and doesn't double-charge alongside the next month's fine.
  const effectiveDate =
    outstandingPrincipal === 0 && input.principalCompletedDateDhaka
      ? input.principalCompletedDateDhaka
      : input.evaluationDateDhaka;

  const lastDayOfBillingMonth = new Date(Date.UTC(input.billingYear, input.billingMonth, 0))
    .toISOString()
    .slice(0, 10);

  const boundedDate = effectiveDate > lastDayOfBillingMonth ? lastDayOfBillingMonth : effectiveDate;

  let chargeableLateDays = 0;
  if (boundedDate >= firstLateDate) {
    chargeableLateDays = Math.max(0, daysBetweenUTC(firstLateDate, boundedDate) + 1);
  }

  const originalFine = chargeableLateDays * dailyRate;

  // Determine fine exemption & provisional state
  const isProvisional =
    input.applicationSubmitted &&
    (input.applicationStatus === 'Submitted' || input.applicationStatus === 'Under Review') &&
    input.fineExemptionStatus !== 'Approved' &&
    input.fineExemptionStatus !== 'Rejected' &&
    originalFine > 0;

  let approvedExemption = 0;
  if (input.fineExemptionStatus === 'Approved') {
    approvedExemption = Math.min(originalFine, Math.max(0, Math.round(input.approvedExemptionAmount)));
  }

  const finalFine = Math.max(0, originalFine - approvedExemption);
  const outstandingFine = Math.max(0, finalFine - paidFine);
  const totalOutstanding = outstandingPrincipal + outstandingFine;

  let paymentStatus: PaymentStatus;
  if (outstandingPrincipal === 0 && outstandingFine === 0) {
    paymentStatus = 'Paid';
  } else if (paidPrincipal > 0 && outstandingPrincipal > 0) {
    paymentStatus = 'Partial';
  } else if (outstandingPrincipal > 0 && input.evaluationDateDhaka > dueDate) {
    paymentStatus = 'Overdue';
  } else if (outstandingPrincipal === 0 && outstandingFine > 0) {
    paymentStatus = 'Partial';
  } else {
    paymentStatus = 'Unpaid';
  }

  return {
    paymentWindowStart,
    dueDate,
    chargeableLateDays,
    originalFine,
    approvedExemption,
    finalFine,
    fineProvisional: isProvisional,
    outstandingPrincipal,
    outstandingFine,
    totalOutstanding,
    paymentStatus,
  };
}

/**
 * Authoritative Revenue Distribution Engine (SRS §8 & Tech Arch §10.5):
 * Teacher: 66%, Mentorium: 33%, Charity: 1% = 100%.
 * Guarantees deterministic reconciliation so teacherShare + mentoriumShare + charityShare === eligibleRevenue.
 */
export function calculateRevenueDistribution(
  eligibleRevenue: number,
  percentages: {
    teacherPct?: number;
    mentoriumPct?: number;
    charityPct?: number;
  } = {}
): {
  eligibleRevenue: number;
  teacherPercent: number;
  mentoriumPercent: number;
  charityPercent: number;
  teacherShare: number;
  mentoriumShare: number;
  charityShare: number;
} {
  const teacherPercent = percentages.teacherPct ?? REVENUE_TEACHER_PCT;
  const mentoriumPercent = percentages.mentoriumPct ?? REVENUE_MENTORIUM_PCT;
  const charityPercent = percentages.charityPct ?? REVENUE_CHARITY_PCT;

  if (Math.abs(teacherPercent + mentoriumPercent + charityPercent - 100) > 0.0001) {
    throw new Error('Revenue distribution percentages must total exactly 100%');
  }

  const revenue = Math.round(eligibleRevenue * 100) / 100;
  if (revenue <= 0) {
    return {
      eligibleRevenue: 0,
      teacherPercent,
      mentoriumPercent,
      charityPercent,
      teacherShare: 0,
      mentoriumShare: 0,
      charityShare: 0,
    };
  }

  // Calculate to 2 decimal places (paisa precision) and reconcile remainder deterministically
  const teacherShare = Math.round(revenue * teacherPercent) / 100;
  const charityShare = Math.round(revenue * charityPercent) / 100;
  const mentoriumShare = Math.round((revenue - teacherShare - charityShare) * 100) / 100;

  return {
    eligibleRevenue: revenue,
    teacherPercent,
    mentoriumPercent,
    charityPercent,
    teacherShare,
    mentoriumShare,
    charityShare,
  };
}

/**
 * QR Attendance Transition Validator (SRS §12.4 & §12.6):
 * - Manual ENTRY / EXIT mode only (never auto-alternates).
 * - Duplicate ENTRY rejected.
 * - EXIT without prior valid ENTRY rejected.
 * - Duplicate EXIT rejected.
 */
export function validateAttendanceTransition(params: {
  eventType: 'ENTRY' | 'EXIT';
  existingSessionForDate?: AttendanceSession | null;
  tokenStatus: 'Active' | 'Revoked';
  personActive: boolean;
}): { valid: true } | { valid: false; code: string; message: string } {
  if (params.tokenStatus !== 'Active') {
    return {
      valid: false,
      code: 'CONFLICT_ERROR',
      message: 'QR token has been revoked and cannot be used for attendance.',
    };
  }
  if (!params.personActive) {
    return {
      valid: false,
      code: 'CONFLICT_ERROR',
      message: 'This institutional profile is inactive and cannot record attendance.',
    };
  }

  const session = params.existingSessionForDate;

  if (params.eventType === 'ENTRY') {
    if (session && session.entryTimestamp && !session.exitTimestamp) {
      return {
        valid: false,
        code: 'DUPLICATE_RECORD',
        message: 'Duplicate ENTRY rejected: an active ENTRY session already exists for today.',
      };
    }
    if (session && session.entryTimestamp && session.exitTimestamp) {
      return {
        valid: false,
        code: 'DUPLICATE_RECORD',
        message: 'Duplicate ENTRY rejected: today’s attendance session is already completed.',
      };
    }
    return { valid: true };
  }

  // EXIT transition
  if (!session || !session.entryTimestamp) {
    return {
      valid: false,
      code: 'CONFLICT_ERROR',
      message: 'EXIT rejected: no valid ENTRY record found for today.',
    };
  }
  if (session.exitTimestamp) {
    return {
      valid: false,
      code: 'DUPLICATE_RECORD',
      message: 'Duplicate EXIT rejected: EXIT has already been recorded for today.',
    };
  }

  return { valid: true };
}

/**
 * Idempotency helper for daily fine log deduplication (SRS §10.16 #13)
 */
export function hasFineRecordForDate(
  existingFines: Array<{ obligationId: string; fineDate: string }>,
  obligationId: string,
  fineDate: string
): boolean {
  return existingFines.some(
    (f) => f.obligationId === obligationId && f.fineDate === fineDate
  );
}

/**
 * Authoritative Role-Based Access Control (RBAC) Matrix (SRS §4.5)
 */
export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  SUPER_ADMIN: [
    'dashboard.view',
    'students.read',
    'students.write',
    'teachers.read',
    'teachers.write',
    'staff.read',
    'staff.write',
    'academics.read',
    'academics.write',
    'batches.private',
    'finance.read',
    'finance.write',
    'payments.collect',
    'payments.reverse',
    'fines.manage',
    'applications.review',
    'exemptions.approve',
    'revenue.manage',
    'settlements.manage',
    'charity.manage',
    'attendance.scan',
    'attendance.read',
    'attendance.correct',
    'communication.manage',
    'reports.academic',
    'reports.financial',
    'reports.attendance',
    'users.manage',
    'roles.view',
    'audit.read',
    'sheets.manage',
    'settings.manage',
    'backups.manage',
  ],
  ADMIN: [
    'dashboard.view',
    'students.read',
    'students.write',
    'teachers.read',
    'teachers.write',
    'staff.read',
    'staff.write',
    'academics.read',
    'academics.write',
    'finance.read',
    'finance.write',
    'payments.collect',
    'fines.manage',
    'applications.review',
    'exemptions.approve',
    'revenue.manage',
    'settlements.manage',
    'attendance.scan',
    'attendance.read',
    'attendance.correct',
    'communication.manage',
    'reports.academic',
    'reports.financial',
    'reports.attendance',
    'roles.view',
    'sheets.manage',
  ],
  ATTENDANCE_OPERATOR: [
    'attendance.scan',
    'attendance.read',
    'reports.attendance',
  ],
  STUDENT: ['student.portal'],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function canAccessPrivateBatch(role: UserRole): boolean {
  return hasPermission(role, 'batches.private');
}

export function computeDurationMinutes(entryIso: string, exitIso: string): number {
  const diffMs = new Date(exitIso).getTime() - new Date(entryIso).getTime();
  return Math.max(0, Math.round(diffMs / 60000));
}

export function summarizeAttendanceEvents(events: AttendanceEvent[], datePrefix: string) {
  const dayEvents = events.filter((e) => e.eventTimestamp.startsWith(datePrefix));
  return {
    entryCount: dayEvents.filter((e) => e.eventType === 'ENTRY').length,
    exitCount: dayEvents.filter((e) => e.eventType === 'EXIT').length,
  };
}
