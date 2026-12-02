import type {
  ExpensePaymentEntry,
  ExpensePaymentStatus,
  ExpenseRecord,
  PaymentMethod,
} from '../types/mms';

export interface NormalizedExpenseRecord extends ExpenseRecord {
  amount: number;
  paidAmount: number;
  dueAmount: number;
  paymentStatus: ExpensePaymentStatus;
  paymentHistory: ExpensePaymentEntry[];
}

export interface ExpenseSummaryTotals {
  count: number;
  totalBilled: number;
  totalPaid: number;
  totalDue: number;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
  withDueCount: number;
}

export interface ExpenseDuePaymentInput {
  amount: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  referenceNo?: string;
  notes?: string;
  recordedBy: string;
  paymentId?: string;
  recordedAt?: string;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function deriveExpensePaymentStatus(
  totalAmount: number,
  paidAmount: number
): ExpensePaymentStatus {
  const safeTotal = Math.max(0, round2(totalAmount));
  const safePaid = round2(Math.min(Math.max(0, paidAmount), safeTotal));
  const due = round2(Math.max(0, safeTotal - safePaid));

  if (due <= 0) return 'Paid';
  if (safePaid <= 0) return 'Unpaid';
  return 'Partial';
}

/**
 * Normalizes any ExpenseRecord (including legacy records that lacked paidAmount/dueAmount)
 * into a consistent record where paidAmount + dueAmount === amount.
 */
export function normalizeExpenseRecord(exp: ExpenseRecord): NormalizedExpenseRecord {
  const amount = Math.max(0, round2(Number(exp.amount) || 0));
  const hasExplicitPaid =
    exp.paidAmount !== undefined &&
    exp.paidAmount !== null &&
    Number.isFinite(Number(exp.paidAmount));

  // Backward compatibility: legacy expenses recorded before credit/due tracking were 100% paid
  const rawPaid = hasExplicitPaid ? Number(exp.paidAmount) : amount;
  const paidAmount = round2(Math.min(Math.max(0, rawPaid), amount));
  const dueAmount = round2(Math.max(0, amount - paidAmount));
  const paymentStatus = deriveExpensePaymentStatus(amount, paidAmount);
  const paymentHistory = Array.isArray(exp.paymentHistory) ? [...exp.paymentHistory] : [];

  return {
    ...exp,
    amount,
    paidAmount,
    dueAmount,
    paymentStatus,
    lastPaymentDate:
      exp.lastPaymentDate || (paidAmount > 0 ? exp.expenseDate : undefined),
    paymentHistory,
  };
}

/**
 * Validates and computes the updated ExpenseRecord after applying a partial or full due settlement.
 */
export function applyExpenseDuePayment(
  expense: ExpenseRecord,
  input: ExpenseDuePaymentInput
): { updated: NormalizedExpenseRecord; entry: ExpensePaymentEntry } {
  const current = normalizeExpenseRecord(expense);
  if (current.dueAmount <= 0) {
    throw new Error('This expense has no remaining due balance to settle.');
  }

  const rawPayment = Number(input.amount);
  if (!Number.isFinite(rawPayment) || rawPayment <= 0) {
    throw new Error('Payment amount must be greater than zero.');
  }

  const paymentAmount = round2(rawPayment);
  if (paymentAmount > current.dueAmount + 0.005) {
    throw new Error(
      `Payment amount (৳${paymentAmount}) cannot exceed remaining due (৳${current.dueAmount}).`
    );
  }

  const applied = round2(Math.min(paymentAmount, current.dueAmount));
  const nowIso = input.recordedAt || new Date().toISOString();
  const nextPaid = round2(Math.min(current.amount, current.paidAmount + applied));
  const nextDue = round2(Math.max(0, current.amount - nextPaid));
  const nextStatus = deriveExpensePaymentStatus(current.amount, nextPaid);

  const history: ExpensePaymentEntry[] = [...current.paymentHistory];
  // If an earlier paid amount existed without a history entry, preserve an initial entry for full audit clarity
  if (history.length === 0 && current.paidAmount > 0) {
    history.push({
      paymentId: `EXPPAY-INIT-${current.expenseId}`,
      amount: current.paidAmount,
      paymentDate: current.expenseDate,
      paymentMethod: current.paymentMethod,
      referenceNo: current.referenceNo,
      notes: 'Initial payment at expense entry',
      recordedBy: current.recordedBy,
      recordedAt: current.createdAt,
    });
  }

  const entry: ExpensePaymentEntry = {
    paymentId:
      input.paymentId ||
      `EXPPAY-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    amount: applied,
    paymentDate: input.paymentDate,
    paymentMethod: input.paymentMethod,
    referenceNo: input.referenceNo?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    recordedBy: input.recordedBy,
    recordedAt: nowIso,
  };
  history.push(entry);

  const updated: NormalizedExpenseRecord = {
    ...current,
    paidAmount: nextPaid,
    dueAmount: nextDue,
    paymentStatus: nextStatus,
    lastPaymentDate: input.paymentDate,
    paymentHistory: history,
    updatedAt: nowIso,
  };

  return { updated, entry };
}

export function summarizeExpenses(expenses: ExpenseRecord[]): ExpenseSummaryTotals {
  let totalBilled = 0;
  let totalPaid = 0;
  let totalDue = 0;
  let paidCount = 0;
  let partialCount = 0;
  let unpaidCount = 0;

  for (const raw of expenses) {
    const e = normalizeExpenseRecord(raw);
    totalBilled += e.amount;
    totalPaid += e.paidAmount;
    totalDue += e.dueAmount;
    if (e.paymentStatus === 'Paid') paidCount += 1;
    else if (e.paymentStatus === 'Partial') partialCount += 1;
    else unpaidCount += 1;
  }

  return {
    count: expenses.length,
    totalBilled: round2(totalBilled),
    totalPaid: round2(totalPaid),
    totalDue: round2(totalDue),
    paidCount,
    partialCount,
    unpaidCount,
    withDueCount: partialCount + unpaidCount,
  };
}
