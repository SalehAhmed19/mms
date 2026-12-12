import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoSeed } from '../server/repositories/mmsRepository';
import { syncStudentUnpaidObligationsInPlace } from '../src/lib/obligationSync';

describe('Student fee/discount auto-sync on unpaid FeeObligations', () => {
  it('updates stale unpaid obligations (e.g. 1,500 -> 800) when a student discount is applied later', () => {
    const db = buildDemoSeed();
    const student = db.students[0];
    const batch = db.batches.find((b) => student.batchIds.includes(b.batchId))!;
    batch.monthlyFee = 1500;

    // Simulate an already-generated unpaid November 2026 bill before the ৳700 discount was added
    db.feeObligations = [
      {
        obligationId: 'OBL-STALE-1',
        studentId: student.studentId,
        batchId: batch.batchId,
        billingMonth: 11,
        billingYear: 2026,
        principalAmount: 1500,
        discountAmount: 0,
        waiverAmount: 0,
        netPrincipal: 1500,
        paidPrincipal: 0,
        paidFine: 0,
        outstandingPrincipal: 1500,
        paymentWindowStart: '2026-12-01',
        dueDate: '2026-12-10',
        chargeableLateDays: 0,
        originalFine: 0,
        approvedExemption: 0,
        finalFine: 0,
        fineProvisional: false,
        totalOutstanding: 1500,
        paymentStatus: 'Unpaid',
        applicationSubmitted: false,
        applicationStatus: 'Not Submitted',
        fineExemptionStatus: 'Not Applicable',
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
    ];

    // Admin now sets Complete Batch + Fixed ৳700 discount -> net ৳800
    student.enrollmentMode = 'COMPLETE_BATCH';
    student.monthlyFeeOverride = undefined;
    student.discountType = 'FIXED';
    student.discountValue = 700;
    student.waiverAmount = 0;

    // Evaluate on Dec 5, 2026 (within Dec 1-10 payment window -> 0 late fine)
    const res = syncStudentUnpaidObligationsInPlace(db, student, 'Super Admin', {
      evaluationDateDhaka: '2026-12-05',
    });

    assert.equal(res.updatedCount, 1);
    const updated = db.feeObligations[0];
    assert.equal(updated.principalAmount, 1500);
    assert.equal(updated.discountAmount, 700);
    assert.equal(updated.netPrincipal, 800);
    assert.equal(updated.outstandingPrincipal, 800);
    assert.equal(updated.finalFine, 0);
    assert.equal(updated.totalOutstanding, 800);
  });

  it('shows exact ৳800 principal + ৳500 late fine = ৳1,300 when 10 days overdue at ৳50/day, without touching paid obligations', () => {
    const db = buildDemoSeed();
    db.systemSettings.dailyLateFineBdt = 50;
    const student = db.students[0];
    const batch = db.batches.find((b) => student.batchIds.includes(b.batchId))!;
    batch.monthlyFee = 1500;

    student.enrollmentMode = 'COMPLETE_BATCH';
    student.monthlyFeeOverride = undefined;
    student.discountType = 'FIXED';
    student.discountValue = 700;
    student.waiverAmount = 0;

    db.feeObligations = [
      // Unpaid October 2026 bill (postpaid due Nov 10 -> on Nov 20 it is 10 days overdue = ৳500 fine)
      {
        obligationId: 'OBL-OCT-OVERDUE',
        studentId: student.studentId,
        batchId: batch.batchId,
        billingMonth: 10,
        billingYear: 2026,
        principalAmount: 1500,
        discountAmount: 0,
        waiverAmount: 0,
        netPrincipal: 1500,
        paidPrincipal: 0,
        paidFine: 0,
        outstandingPrincipal: 1500,
        paymentWindowStart: '2026-11-01',
        dueDate: '2026-11-10',
        chargeableLateDays: 10,
        originalFine: 500,
        approvedExemption: 0,
        finalFine: 500,
        fineProvisional: false,
        totalOutstanding: 2000,
        paymentStatus: 'Overdue',
        applicationSubmitted: false,
        applicationStatus: 'Not Submitted',
        fineExemptionStatus: 'Not Applicable',
        createdAt: '2026-10-01T00:00:00Z',
        updatedAt: '2026-11-20T00:00:00Z',
      },
      // Already Paid September 2026 bill — MUST remain untouched
      {
        obligationId: 'OBL-SEP-PAID',
        studentId: student.studentId,
        batchId: batch.batchId,
        billingMonth: 9,
        billingYear: 2026,
        principalAmount: 1500,
        discountAmount: 0,
        waiverAmount: 0,
        netPrincipal: 1500,
        paidPrincipal: 1500,
        paidFine: 0,
        outstandingPrincipal: 0,
        paymentWindowStart: '2026-10-01',
        dueDate: '2026-10-10',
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
        createdAt: '2026-09-01T00:00:00Z',
        updatedAt: '2026-10-05T00:00:00Z',
      },
    ];

    const res = syncStudentUnpaidObligationsInPlace(db, student, 'Super Admin', {
      evaluationDateDhaka: '2026-11-20',
    });

    assert.equal(res.updatedCount, 1);
    const oct = db.feeObligations.find((o) => o.obligationId === 'OBL-OCT-OVERDUE')!;
    const sep = db.feeObligations.find((o) => o.obligationId === 'OBL-SEP-PAID')!;
    assert.equal(oct.netPrincipal, 800);
    assert.equal(oct.chargeableLateDays, 10);
    assert.equal(oct.finalFine, 500);
    assert.equal(oct.totalOutstanding, 1300); // 800 principal + 500 fine
    assert.equal(sep.netPrincipal, 1500); // historical paid bill preserved
  });
});
