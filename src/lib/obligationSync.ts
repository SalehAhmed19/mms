import type { MmsDatabaseSchema } from "../../server/repositories/mmsRepository";
import type { FeeObligation, Student } from "../types/mms";
import {
  PREPAID_TRANSITION_YEAR,
  calculateMonthlyFineAndStatus,
  calculateNetMonthlyFee,
  getDhakaDateString,
} from "./businessRules";
import { resolveStudentMonthlyGrossFee } from "./subjectRevenue";

/**
 * Mentorium December fee rule (set by Saleh, 2026-12-08):
 * EVERY December, student fees are charged for 10 days only, because
 * classes after 10 December are taught free of charge.
 * December fee = round(monthlyFee / 30 * 10). All other months unchanged.
 */
export function applyDecemberFeeProrate(
  monthlyFee: number,
  billingMonth: number,
): number {
  if (billingMonth !== 12) return monthlyFee;
  return Math.round((monthlyFee / 30) * 10);
}

export interface SyncStudentObligationsResult {
  updatedCount: number;
  updatedObligationIds: string[];
}

function applyFineAndStatusRecalc(
  obl: FeeObligation,
  evaluationDateDhaka: string,
  dailyRate: number,
  transitionYear: number,
) {
  const calc = calculateMonthlyFineAndStatus({
    billingYear: obl.billingYear,
    billingMonth: obl.billingMonth,
    netPrincipal: obl.netPrincipal,
    paidPrincipal: obl.paidPrincipal,
    paidFine: obl.paidFine,
    evaluationDateDhaka,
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
  obl.lastFineCalculatedDate = evaluationDateDhaka;
  obl.updatedAt = new Date().toISOString();
}

/**
 * Syncs completely unpaid FeeObligations for a student whenever their fee override,
 * discount, waiver, subjects, or batch enrollment changes.
 *
 * Paid or partially-paid obligations are never modified so historical receipts stay immutable.
 */
export function syncStudentUnpaidObligationsInPlace(
  db: MmsDatabaseSchema,
  student: Student,
  actorName: string,
  options?: {
    onlyBillingMonth?: number;
    onlyBillingYear?: number;
    evaluationDateDhaka?: string;
  },
): SyncStudentObligationsResult {
  const evaluationDateDhaka =
    options?.evaluationDateDhaka ?? getDhakaDateString();
  const dailyRate = db.systemSettings.dailyLateFineBdt ?? 50;
  const transitionYear =
    db.systemSettings.prepaidTransitionYear ?? PREPAID_TRANSITION_YEAR;
  const primaryBatch = db.batches.find((b) =>
    student.batchIds.includes(b.batchId),
  );

  const { grossFee: grossMonthlyFee } = resolveStudentMonthlyGrossFee({
    monthlyFeeOverride: student.monthlyFeeOverride,
    enrollmentMode: student.enrollmentMode,
    studentSubjectIds: student.subjectIds,
    batch: primaryBatch,
    subjects: db.subjects,
    teacherAssignments: db.teacherAssignments,
  });

  const updatedObligationIds: string[] = [];
  const nowIso = new Date().toISOString();

  for (const obl of db.feeObligations) {
    if (obl.studentId !== student.studentId) continue;
    if (
      options?.onlyBillingMonth !== undefined &&
      options?.onlyBillingYear !== undefined &&
      (obl.billingMonth !== options.onlyBillingMonth ||
        obl.billingYear !== options.onlyBillingYear)
    ) {
      continue;
    }

    // Never mutate obligations that already have recorded payments or are finalized as Paid/Refunded
    if (
      obl.paidPrincipal > 0 ||
      obl.paidFine > 0 ||
      obl.paymentStatus === "Paid" ||
      obl.paymentStatus === "Refunded"
    ) {
      continue;
    }

    // December rule is per-obligation: each bill keeps its own month's rate.
    const originalFee = applyDecemberFeeProrate(
      grossMonthlyFee,
      obl.billingMonth,
    );
    const { discountAmount, waiverAmount, netPrincipal } =
      calculateNetMonthlyFee({
        originalFee,
        discountType: student.discountType,
        discountValue: student.discountValue,
        waiverAmount: student.waiverAmount,
      });

    const nextBatchId = primaryBatch?.batchId ?? obl.batchId;
    const changed =
      obl.principalAmount !== originalFee ||
      obl.discountAmount !== discountAmount ||
      obl.waiverAmount !== waiverAmount ||
      obl.netPrincipal !== netPrincipal ||
      obl.batchId !== nextBatchId;

    if (!changed) continue;

    const prevNet = obl.netPrincipal;
    const prevTotal = obl.totalOutstanding;

    obl.batchId = nextBatchId;
    obl.principalAmount = originalFee;
    obl.discountAmount = discountAmount;
    obl.waiverAmount = waiverAmount;
    obl.netPrincipal = netPrincipal;
    obl.outstandingPrincipal = netPrincipal;

    applyFineAndStatusRecalc(
      obl,
      evaluationDateDhaka,
      dailyRate,
      transitionYear,
    );

    const delta = netPrincipal - prevNet;
    if (delta !== 0) {
      db.financialLedger.unshift({
        ledgerId: `LDG-SYNC-${Date.now()}-${updatedObligationIds.length + 1}`,
        studentId: student.studentId,
        obligationId: obl.obligationId,
        entryType: delta > 0 ? "ADJUSTMENT" : "DISCOUNT",
        debit: delta > 0 ? delta : 0,
        credit: delta < 0 ? Math.abs(delta) : 0,
        openingBalance: prevTotal,
        closingBalance: obl.totalOutstanding,
        description: `Auto-synced unpaid bill (${obl.billingYear}-${String(obl.billingMonth).padStart(2, "0")}) to updated student fee/discount (৳${prevNet} → ৳${netPrincipal})`,
        referenceId: obl.obligationId,
        actorId: actorName,
        createdAt: nowIso,
      });
    }

    updatedObligationIds.push(obl.obligationId);
  }

  return {
    updatedCount: updatedObligationIds.length,
    updatedObligationIds,
  };
}
