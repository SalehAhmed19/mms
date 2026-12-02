import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessTab,
  getDefaultMmsRoute,
  MMS_TAB_DEFINITIONS,
  resolveEffectivePermissions,
  sanitizeAllowedTabs,
} from '../src/lib/tabAccess';
import {
  applyExpenseDuePayment,
  deriveExpensePaymentStatus,
  normalizeExpenseRecord,
  summarizeExpenses,
} from '../src/lib/expenseAccounting';
import { computeMonthlyFinancialSnapshot } from '../src/lib/financialCalculator';
import type { ExpenseRecord, FeeObligation, PublicUser, Subject, Teacher } from '../src/types/mms';

describe('Granular per-user MMS tab access control', () => {
  it('restricts an expenses-only custom user strictly to expenses permissions and tab', () => {
    const allowedTabs = sanitizeAllowedTabs('ADMIN', ['expenses', 'invalid-tab-id', 'expenses']);
    assert.deepEqual(allowedTabs, ['expenses']);

    const perms = resolveEffectivePermissions({ role: 'ADMIN', allowedTabs });
    assert.deepEqual(perms, ['expenses.read', 'expenses.write']);
    assert.equal(perms.includes('finance.read'), false);
    assert.equal(perms.includes('students.read'), false);
    assert.equal(perms.includes('users.manage'), false);
    assert.equal(perms.includes('dashboard.view'), false);

    const user: PublicUser = {
      userId: 'USR-EXP-1',
      email: 'expense@mentorium.edu.bd',
      fullName: 'Expense Clerk',
      role: 'ADMIN',
      status: 'Active',
      preferredLanguage: 'en',
      allowedTabs,
      permissions: perms,
      createdAt: '2026-11-01T00:00:00Z',
    };

    assert.equal(canAccessTab(user, 'expenses'), true);
    assert.equal(canAccessTab(user, 'dashboard'), false);
    assert.equal(canAccessTab(user, 'students'), false);
    assert.equal(canAccessTab(user, 'payments'), false);
    assert.equal(canAccessTab(user, 'users'), false);
    assert.equal(getDefaultMmsRoute(user), '/mms-administration/expenses');
  });

  it('always preserves full permissions and all tabs for SUPER_ADMIN even if allowedTabs is passed', () => {
    const sanitized = sanitizeAllowedTabs('SUPER_ADMIN', ['expenses']);
    assert.equal(sanitized, undefined);

    const perms = resolveEffectivePermissions({ role: 'SUPER_ADMIN', allowedTabs: ['expenses'] });
    assert.equal(perms.includes('users.manage'), true);
    assert.equal(perms.includes('expenses.write'), true);
    assert.equal(perms.includes('dashboard.view'), true);

    const superUser: PublicUser = {
      userId: 'USR-SUPER-1',
      email: 'admin@mentorium.edu.bd',
      fullName: 'Super Admin',
      role: 'SUPER_ADMIN',
      status: 'Active',
      preferredLanguage: 'en',
      permissions: perms,
      createdAt: '2026-11-01T00:00:00Z',
    };

    for (const def of MMS_TAB_DEFINITIONS) {
      assert.equal(canAccessTab(superUser, def.id), true, `Expected SUPER_ADMIN access to ${def.id}`);
    }
    assert.equal(getDefaultMmsRoute(superUser), '/mms-administration');
  });

  it('keeps backward-compatible standard role defaults when allowedTabs is undefined or empty', () => {
    const adminPerms = resolveEffectivePermissions({ role: 'ADMIN', allowedTabs: undefined });
    assert.equal(adminPerms.includes('dashboard.view'), true);
    assert.equal(adminPerms.includes('students.read'), true);
    assert.equal(adminPerms.includes('expenses.write'), true);
    assert.equal(adminPerms.includes('users.manage'), false);

    const opPerms = resolveEffectivePermissions({ role: 'ATTENDANCE_OPERATOR', allowedTabs: [] });
    assert.deepEqual(opPerms, ['attendance.scan', 'attendance.read', 'reports.attendance']);
  });
});

describe('Credit / partial-payment expenses & subsequent due settlement', () => {
  const baseExpense: ExpenseRecord = {
    expenseId: 'EXP-0100',
    title: 'Whiteboard & Markers Purchase',
    category: 'Equipment',
    amount: 5000,
    paidAmount: 2000,
    expenseDate: '2026-11-05',
    billingMonth: 11,
    billingYear: 2026,
    paymentMethod: 'Cash',
    paidTo: 'Stationery Mart',
    recordedBy: 'Expense Clerk',
    createdAt: '2026-11-05T10:00:00Z',
    updatedAt: '2026-11-05T10:00:00Z',
  };

  it('normalizes legacy expenses (no paidAmount) as fully Paid and credit/partial expenses accurately', () => {
    const legacy: ExpenseRecord = {
      expenseId: 'EXP-LEG',
      title: 'Legacy Rent',
      category: 'Rent',
      amount: 10000,
      expenseDate: '2026-11-01',
      billingMonth: 11,
      billingYear: 2026,
      paymentMethod: 'Bank Transfer',
      recordedBy: 'Admin',
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    };
    const normLegacy = normalizeExpenseRecord(legacy);
    assert.equal(normLegacy.paidAmount, 10000);
    assert.equal(normLegacy.dueAmount, 0);
    assert.equal(normLegacy.paymentStatus, 'Paid');

    const normPartial = normalizeExpenseRecord(baseExpense);
    assert.equal(normPartial.paidAmount, 2000);
    assert.equal(normPartial.dueAmount, 3000);
    assert.equal(normPartial.paymentStatus, 'Partial');

    const normUnpaid = normalizeExpenseRecord({ ...baseExpense, paidAmount: 0 });
    assert.equal(normUnpaid.paidAmount, 0);
    assert.equal(normUnpaid.dueAmount, 5000);
    assert.equal(normUnpaid.paymentStatus, 'Unpaid');
    assert.equal(deriveExpensePaymentStatus(5000, 0), 'Unpaid');
  });

  it('settles partial due payments sequentially until Paid and rejects overpayment', () => {
    // First due payment: 1,000 BDT
    const step1 = applyExpenseDuePayment(baseExpense, {
      amount: 1000,
      paymentDate: '2026-11-10',
      paymentMethod: 'Cash',
      notes: '2nd installment',
      recordedBy: 'Expense Clerk',
    });
    assert.equal(step1.updated.paidAmount, 3000);
    assert.equal(step1.updated.dueAmount, 2000);
    assert.equal(step1.updated.paymentStatus, 'Partial');
    assert.equal(step1.updated.lastPaymentDate, '2026-11-10');
    assert.equal(step1.updated.paymentHistory.length, 2); // initial 2000 + new 1000

    // Reject overpayment above remaining 2,000
    assert.throws(
      () =>
        applyExpenseDuePayment(step1.updated, {
          amount: 2500,
          paymentDate: '2026-11-15',
          paymentMethod: 'Cash',
          recordedBy: 'Expense Clerk',
        }),
      /cannot exceed remaining due/i
    );

    // Clear remaining 2,000
    const step2 = applyExpenseDuePayment(step1.updated, {
      amount: 2000,
      paymentDate: '2026-11-20',
      paymentMethod: 'Mobile Financial Services',
      referenceNo: 'BKASH-9988',
      recordedBy: 'Expense Clerk',
    });
    assert.equal(step2.updated.paidAmount, 5000);
    assert.equal(step2.updated.dueAmount, 0);
    assert.equal(step2.updated.paymentStatus, 'Paid');
    assert.equal(step2.updated.paymentHistory.length, 3);

    // Reject further payment once fully Paid
    assert.throws(
      () =>
        applyExpenseDuePayment(step2.updated, {
          amount: 100,
          paymentDate: '2026-11-21',
          paymentMethod: 'Cash',
          recordedBy: 'Expense Clerk',
        }),
      /no remaining due/i
    );
  });

  it('summarizes billed, paid, and due totals and updates financial snapshot cash vs projected net income accurately', () => {
    const expenses: ExpenseRecord[] = [
      { ...baseExpense, expenseId: 'EXP-1', amount: 5000, paidAmount: 2000 }, // partial: 2k paid, 3k due
      { ...baseExpense, expenseId: 'EXP-2', amount: 3000, paidAmount: 0 }, // unpaid: 0 paid, 3k due
      { ...baseExpense, expenseId: 'EXP-3', amount: 2000, paidAmount: 2000 }, // paid: 2k paid, 0 due
    ];
    const summary = summarizeExpenses(expenses);
    assert.equal(summary.totalBilled, 10000);
    assert.equal(summary.totalPaid, 4000);
    assert.equal(summary.totalDue, 6000);
    assert.equal(summary.paidCount, 1);
    assert.equal(summary.partialCount, 1);
    assert.equal(summary.unpaidCount, 1);
    assert.equal(summary.withDueCount, 2);

    const fixedTeacher: Teacher = {
      internalId: 'INT-T1',
      teacherId: 'MIE-T001',
      fullName: 'Teacher One',
      phone: '01700000000',
      whatsapp: '01700000000',
      email: 't1@mentorium.edu.bd',
      specialization: 'Math',
      qualification: 'M.Sc.',
      joiningDate: '2026-01-01',
      status: 'Active',
      compensationCategory: 'FIXED_SALARY',
      fixedSalary: 0,
      revenueSharePercent: 0,
      mentoriumSharePercent: 100,
      charitySharePercent: 0,
      effectiveDate: '2026-01-01',
      courseIds: [],
      batchIds: ['BAT-1'],
      subjectIds: ['SUB-1'],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const subjects: Subject[] = [
      {
        subjectId: 'SUB-1',
        code: 'M1',
        name: 'Math',
        className: 'Class 8',
        category: 'General',
        academicLevels: ['Class 8'],
        courseIds: [],
        defaultSubjectFee: 20000,
        status: 'Active',
      },
    ];
    const obligations: FeeObligation[] = [
      {
        obligationId: 'OBL-1',
        studentId: 'S1',
        batchId: 'BAT-1',
        billingMonth: 11,
        billingYear: 2026,
        principalAmount: 20000,
        discountAmount: 0,
        waiverAmount: 0,
        netPrincipal: 20000,
        paidPrincipal: 20000,
        paidFine: 0,
        outstandingPrincipal: 0,
        paymentWindowStart: '2026-12-01',
        dueDate: '2026-12-10',
        chargeableLateDays: 0,
        originalFine: 0,
        approvedExemption: 0,
        finalFine: 0,
        fineProvisional: false,
        totalOutstanding: 0,
        paymentStatus: 'Paid',
        applicationSubmitted: false,
        applicationStatus: 'Not Submitted',
        fineExemptionStatus: 'Not Applicable',
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
    ];

    const snapBefore = computeMonthlyFinancialSnapshot({
      billingMonth: 11,
      billingYear: 2026,
      obligations,
      payments: [],
      revenueAllocations: [],
      students: [{ studentId: 'S1', fullName: 'Student A', batchIds: ['BAT-1'], subjectIds: ['SUB-1'], status: 'Active' }],
      batches: [{ batchId: 'BAT-1', name: 'Batch 1', className: 'Class 8', monthlyFee: 20000, revenueSharingEnabled: false, teacherIds: ['MIE-T001'], subjectIds: ['SUB-1'] }],
      subjects,
      teachers: [fixedTeacher],
      staff: [],
      expenses,
    });

    // Projected deducts total incurred expenses (10,000) -> 20,000 - 10,000 = 10,000
    assert.equal(snapBefore.projected.totalExpenses, 10000);
    assert.equal(snapBefore.projected.totalExpensesPaid, 4000);
    assert.equal(snapBefore.projected.totalExpensesDue, 6000);
    assert.equal(snapBefore.projected.institutionFinalNetIncome, 10000);

    // Collected (cash-basis) deducts only cash paid so far (4,000) -> 20,000 - 4,000 = 16,000
    assert.equal(snapBefore.collected.totalExpensesPaid, 4000);
    assert.equal(snapBefore.collected.totalExpensesDue, 6000);
    assert.equal(snapBefore.collected.institutionFinalNetIncome, 16000);

    // Now clear the 3,000 due on EXP-1 -> cash paid becomes 7,000, due becomes 3,000
    const settledExp1 = applyExpenseDuePayment(expenses[0], {
      amount: 3000,
      paymentDate: '2026-11-18',
      paymentMethod: 'Cash',
      recordedBy: 'Admin',
    }).updated;
    const snapAfter = computeMonthlyFinancialSnapshot({
      billingMonth: 11,
      billingYear: 2026,
      obligations,
      payments: [],
      revenueAllocations: [],
      students: [{ studentId: 'S1', fullName: 'Student A', batchIds: ['BAT-1'], subjectIds: ['SUB-1'], status: 'Active' }],
      batches: [{ batchId: 'BAT-1', name: 'Batch 1', className: 'Class 8', monthlyFee: 20000, revenueSharingEnabled: false, teacherIds: ['MIE-T001'], subjectIds: ['SUB-1'] }],
      subjects,
      teachers: [fixedTeacher],
      staff: [],
      expenses: [settledExp1, expenses[1], expenses[2]],
    });

    assert.equal(snapAfter.collected.totalExpensesPaid, 7000);
    assert.equal(snapAfter.collected.totalExpensesDue, 3000);
    assert.equal(snapAfter.collected.institutionFinalNetIncome, 13000);
    // Projected stays 10,000 because total incurred expense remained 10,000
    assert.equal(snapAfter.projected.institutionFinalNetIncome, 10000);
  });
});
