import type { MmsDatabaseSchema } from '../../server/repositories/mmsRepository';
import { calculateMonthlyFineAndStatus, getDhakaDateString, PREPAID_TRANSITION_YEAR } from './businessRules';
import type { FeeObligation } from '../types/mms';

function recalculateCharityBalancesInPlace(db: MmsDatabaseSchema): void {
  // Charity ledger is stored newest-first or chronological; sort chronologically by createdAt to recompute running balance cleanly
  const chronological = [...db.charityLedger].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  let running = 0;
  for (const entry of chronological) {
    running = Math.round((running + entry.amount) * 100) / 100;
    entry.balanceAfter = running;
  }
}

function recalculateObligationAfterMutation(db: MmsDatabaseSchema, obl: FeeObligation): void {
  const dailyRate = db.systemSettings?.dailyLateFineBdt ?? 50;
  const transitionYear = db.systemSettings?.prepaidTransitionYear ?? PREPAID_TRANSITION_YEAR;
  const evalDate = getDhakaDateString();

  const calc = calculateMonthlyFineAndStatus({
    billingYear: obl.billingYear,
    billingMonth: obl.billingMonth,
    netPrincipal: obl.netPrincipal,
    paidPrincipal: obl.paidPrincipal,
    paidFine: obl.paidFine,
    evaluationDateDhaka: evalDate,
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
  obl.lastFineCalculatedDate = evalDate;
  obl.updatedAt = new Date().toISOString();
}

export interface DeleteObligationResult {
  deletedObligationId: string;
  studentId: string;
  billingMonth: number;
  billingYear: number;
  removedPayments: number;
  removedApplications: number;
  removedExemptions: number;
  removedLateFines: number;
  removedLedgerEntries: number;
  removedPaymentRequests: number;
}

/**
 * Cleanly deletes a single FeeObligation and cascades removal of all linked
 * test/accidental payments, late fines, delay applications, exemptions,
 * revenue allocations, charity allocations, ledger entries, and student payment requests.
 */
export function deleteFeeObligationInPlace(
  db: MmsDatabaseSchema,
  obligationId: string
): DeleteObligationResult | null {
  const idx = db.feeObligations.findIndex((o) => o.obligationId === obligationId);
  if (idx === -1) return null;

  const [removed] = db.feeObligations.splice(idx, 1);

  const linkedPaymentIds = new Set(
    db.payments.filter((p) => p.obligationId === obligationId).map((p) => p.paymentId)
  );

  const prevPaymentsLen = db.payments.length;
  db.payments = db.payments.filter((p) => p.obligationId !== obligationId);

  const prevAppsLen = db.paymentApplications.length;
  db.paymentApplications = db.paymentApplications.filter((a) => a.obligationId !== obligationId);

  const prevExemptionsLen = db.fineExemptions.length;
  db.fineExemptions = db.fineExemptions.filter((e) => e.obligationId !== obligationId);

  const prevFinesLen = db.lateFines.length;
  db.lateFines = db.lateFines.filter((f) => f.obligationId !== obligationId);

  const prevLedgerLen = db.financialLedger.length;
  db.financialLedger = db.financialLedger.filter(
    (l) => l.obligationId !== obligationId && !(l.paymentId && linkedPaymentIds.has(l.paymentId))
  );

  const prevReqLen = (db.studentPaymentRequests || []).length;
  db.studentPaymentRequests = (db.studentPaymentRequests || []).filter(
    (r) => r.obligationId !== obligationId
  );

  if (linkedPaymentIds.size > 0) {
    db.revenueAllocations = db.revenueAllocations.filter((a) => !linkedPaymentIds.has(a.paymentId));
    db.charityLedger = db.charityLedger.filter(
      (c) => !(c.sourcePaymentId && linkedPaymentIds.has(c.sourcePaymentId))
    );
    recalculateCharityBalancesInPlace(db);
  }

  return {
    deletedObligationId: removed.obligationId,
    studentId: removed.studentId,
    billingMonth: removed.billingMonth,
    billingYear: removed.billingYear,
    removedPayments: prevPaymentsLen - db.payments.length,
    removedApplications: prevAppsLen - db.paymentApplications.length,
    removedExemptions: prevExemptionsLen - db.fineExemptions.length,
    removedLateFines: prevFinesLen - db.lateFines.length,
    removedLedgerEntries: prevLedgerLen - db.financialLedger.length,
    removedPaymentRequests: prevReqLen - db.studentPaymentRequests.length,
  };
}

export interface DeletePeriodObligationsResult {
  billingMonth: number;
  billingYear: number;
  deletedCount: number;
  skippedPaidCount: number;
  deletedObligationIds: string[];
  removedPayments: number;
}

/**
 * Bulk deletes monthly fee obligations for a specific billingMonth + billingYear
 * (ideal for cleaning up an accidentally generated test billing cycle).
 */
export function deleteObligationsByPeriodInPlace(
  db: MmsDatabaseSchema,
  input: { billingMonth: number; billingYear: number; includePaid?: boolean }
): DeletePeriodObligationsResult {
  const matching = db.feeObligations.filter(
    (o) => o.billingMonth === input.billingMonth && o.billingYear === input.billingYear
  );
  const deletedObligationIds: string[] = [];
  let skippedPaidCount = 0;
  let removedPayments = 0;

  for (const obl of matching) {
    const hasPayments = obl.paidPrincipal > 0 || obl.paidFine > 0 || obl.paymentStatus === 'Paid';
    if (hasPayments && !input.includePaid) {
      skippedPaidCount += 1;
      continue;
    }
    const res = deleteFeeObligationInPlace(db, obl.obligationId);
    if (res) {
      deletedObligationIds.push(res.deletedObligationId);
      removedPayments += res.removedPayments;
    }
  }

  return {
    billingMonth: input.billingMonth,
    billingYear: input.billingYear,
    deletedCount: deletedObligationIds.length,
    skippedPaidCount,
    deletedObligationIds,
    removedPayments,
  };
}

export interface DeletePaymentResult {
  deletedPaymentId: string;
  obligationId: string;
  studentId: string;
  amountRemoved: number;
}

/**
 * Permanently deletes a test/erroneous payment transaction, removes its linked
 * revenue/charity/ledger records, and recalculates the parent obligation's paid & due amounts.
 */
export function deletePaymentInPlace(
  db: MmsDatabaseSchema,
  paymentId: string
): DeletePaymentResult | null {
  const idx = db.payments.findIndex((p) => p.paymentId === paymentId);
  if (idx === -1) return null;

  const [removed] = db.payments.splice(idx, 1);

  db.revenueAllocations = db.revenueAllocations.filter((a) => a.paymentId !== paymentId);
  db.charityLedger = db.charityLedger.filter((c) => c.sourcePaymentId !== paymentId);
  db.financialLedger = db.financialLedger.filter((l) => l.paymentId !== paymentId);
  recalculateCharityBalancesInPlace(db);

  // Unlink any student payment request pointing to this payment
  for (const req of db.studentPaymentRequests || []) {
    if (req.paymentId === paymentId) {
      req.paymentId = undefined;
    }
  }

  // Recompute parent obligation from remaining completed payments
  const obl = db.feeObligations.find((o) => o.obligationId === removed.obligationId);
  if (obl) {
    const remainingCompleted = db.payments
      .filter((p) => p.obligationId === obl.obligationId && p.status === 'Completed')
      .sort((a, b) => a.paymentDate.localeCompare(b.paymentDate));

    obl.paidPrincipal = remainingCompleted.reduce((sum, p) => sum + p.principalPaid, 0);
    obl.paidFine = remainingCompleted.reduce((sum, p) => sum + p.finePaid, 0);

    if (obl.paidPrincipal >= obl.netPrincipal && obl.netPrincipal > 0) {
      let cumulative = 0;
      let completedDate: string | undefined;
      for (const p of remainingCompleted) {
        cumulative += p.principalPaid;
        if (cumulative >= obl.netPrincipal) {
          completedDate = p.paymentDate;
          break;
        }
      }
      obl.principalCompletedDate = completedDate;
    } else {
      obl.principalCompletedDate = undefined;
    }

    recalculateObligationAfterMutation(db, obl);
  }

  return {
    deletedPaymentId: removed.paymentId,
    obligationId: removed.obligationId,
    studentId: removed.studentId,
    amountRemoved: removed.totalAmount,
  };
}

export function deleteStudentPaymentRequestInPlace(
  db: MmsDatabaseSchema,
  requestId: string
): { deletedRequestId: string; studentId: string } | null {
  const list = db.studentPaymentRequests || [];
  const idx = list.findIndex((r) => r.requestId === requestId);
  if (idx === -1) return null;
  const [removed] = list.splice(idx, 1);
  return { deletedRequestId: removed.requestId, studentId: removed.studentId };
}

export function deletePaymentApplicationInPlace(
  db: MmsDatabaseSchema,
  applicationId: string
): { deletedApplicationId: string; obligationId: string } | null {
  const idx = db.paymentApplications.findIndex((a) => a.applicationId === applicationId);
  if (idx === -1) return null;
  const [removed] = db.paymentApplications.splice(idx, 1);

  const obl = db.feeObligations.find((o) => o.obligationId === removed.obligationId);
  if (obl) {
    const remainingForObl = db.paymentApplications.filter((a) => a.obligationId === obl.obligationId);
    if (remainingForObl.length === 0) {
      obl.applicationSubmitted = false;
      obl.applicationStatus = 'Not Submitted';
    } else {
      obl.applicationSubmitted = true;
      obl.applicationStatus = remainingForObl[0].reviewStatus;
    }
    recalculateObligationAfterMutation(db, obl);
  }

  return { deletedApplicationId: removed.applicationId, obligationId: removed.obligationId };
}

export function deleteFineExemptionInPlace(
  db: MmsDatabaseSchema,
  exemptionId: string
): { deletedExemptionId: string; obligationId: string } | null {
  const idx = db.fineExemptions.findIndex((e) => e.exemptionId === exemptionId);
  if (idx === -1) return null;
  const [removed] = db.fineExemptions.splice(idx, 1);

  const obl = db.feeObligations.find((o) => o.obligationId === removed.obligationId);
  if (obl) {
    const remainingApproved = db.fineExemptions.filter(
      (e) => e.obligationId === obl.obligationId && e.status === 'Approved'
    );
    if (remainingApproved.length > 0) {
      const latest = remainingApproved[0];
      obl.approvedExemption = latest.exemptionAmount;
      obl.fineExemptionStatus = 'Approved';
    } else {
      obl.approvedExemption = 0;
      obl.fineExemptionStatus = obl.applicationSubmitted ? 'Pending' : 'Not Applicable';
    }
    recalculateObligationAfterMutation(db, obl);
  }

  return { deletedExemptionId: removed.exemptionId, obligationId: removed.obligationId };
}

export function deleteAttendanceSessionInPlace(
  db: MmsDatabaseSchema,
  attendanceId: string
): { deletedAttendanceId: string; personId: string; date: string; removedEvents: number } | null {
  const idx = db.attendanceSessions.findIndex((s) => s.attendanceId === attendanceId);
  if (idx === -1) return null;
  const [removed] = db.attendanceSessions.splice(idx, 1);

  const prevEvents = db.attendanceEvents.length;
  db.attendanceEvents = db.attendanceEvents.filter((ev) => ev.attendanceId !== attendanceId);

  return {
    deletedAttendanceId: removed.attendanceId,
    personId: removed.personId,
    date: removed.date,
    removedEvents: prevEvents - db.attendanceEvents.length,
  };
}
