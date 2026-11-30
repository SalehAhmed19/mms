import test from 'node:test';
import assert from 'node:assert/strict';
import { appendDemoSuffix, cloneDatabaseForTestingMode, DEMO_SUFFIX } from '../src/lib/testingMode';
import {
  deleteAttendanceSessionInPlace,
  deleteFeeObligationInPlace,
  deleteFineExemptionInPlace,
  deleteObligationsByPeriodInPlace,
  deletePaymentApplicationInPlace,
  deletePaymentInPlace,
  deleteStudentPaymentRequestInPlace,
} from '../src/lib/recordDeletion';
import { buildDemoSeed } from '../server/repositories/mmsRepository';

test('appendDemoSuffix tags names cleanly without double suffixes', () => {
  assert.equal(appendDemoSuffix('Arafat Rahman'), 'Arafat Rahman_Demo');
  assert.equal(appendDemoSuffix('Arafat Rahman_Demo'), 'Arafat Rahman_Demo');
  assert.equal(appendDemoSuffix('Arafat Rahman (Demo)'), 'Arafat Rahman_Demo');
  assert.equal(appendDemoSuffix('  Dr. Mahmudul Hasan (demo)  '), 'Dr. Mahmudul Hasan_Demo');
  assert.equal(appendDemoSuffix(''), '');
  assert.equal(appendDemoSuffix(undefined), '');
  assert.equal(DEMO_SUFFIX, '_Demo');
});

test('cloneDatabaseForTestingMode deep-clones live data with _Demo suffix and preserves isolation', () => {
  const liveDb = buildDemoSeed();
  const originalFirstStudentName = liveDb.students[0].fullName;
  const originalFirstStudentId = liveDb.students[0].studentId;
  const originalInstitution = liveDb.systemSettings.institutionNameEn;

  const sandbox = cloneDatabaseForTestingMode(liveDb, '2026-11-30T10:00:00.000Z');

  // Names receive _Demo suffix while IDs remain identical for relational integrity
  assert.equal(sandbox.students[0].studentId, originalFirstStudentId);
  assert.ok(sandbox.students[0].fullName.endsWith('_Demo'));
  assert.ok(!sandbox.students[0].fullName.endsWith('_Demo_Demo'));
  assert.ok(sandbox.teachers[0].fullName.endsWith('_Demo'));
  assert.ok(sandbox.batches[0].name.endsWith('_Demo'));
  assert.ok(sandbox.courses[0].name.endsWith('_Demo'));
  assert.ok(sandbox.subjects[0].name.endsWith('_Demo'));
  assert.ok(sandbox.systemSettings.institutionNameEn.endsWith('_Demo'));
  assert.equal(sandbox.systemSettings.testingModeEnabled, true);
  assert.equal(sandbox.systemSettings.demoMode, false);

  // Mutating sandbox must NEVER affect liveDb
  sandbox.students[0].fullName = 'MUTATED_SANDBOX_ONLY';
  sandbox.feeObligations.splice(0, sandbox.feeObligations.length);

  assert.equal(liveDb.students[0].fullName, originalFirstStudentName);
  assert.equal(liveDb.systemSettings.institutionNameEn, originalInstitution);
  assert.ok(liveDb.feeObligations.length > 0);
});

test('cloneDatabaseForTestingMode seeds minimal _Demo starter records when live DB is empty', () => {
  const emptyLive = buildDemoSeed();
  emptyLive.students = [];
  emptyLive.teachers = [];
  emptyLive.batches = [];
  emptyLive.courses = [];
  emptyLive.subjects = [];
  emptyLive.enrollments = [];
  emptyLive.feeObligations = [];
  emptyLive.payments = [];
  emptyLive.qrTokens = [];
  emptyLive.studentAccounts = [];

  const sandbox = cloneDatabaseForTestingMode(emptyLive, '2026-11-30T10:00:00.000Z');
  assert.ok(sandbox.students.length >= 2);
  assert.ok(sandbox.teachers.length >= 1);
  assert.ok(sandbox.batches.length >= 1);
  assert.ok(sandbox.feeObligations.length >= 2);
  assert.ok(sandbox.students.every((s) => s.fullName.endsWith('_Demo')));
  assert.equal(emptyLive.students.length, 0);
});

test('deleteFeeObligationInPlace cascades linked payments, allocations, charity balances, apps, exemptions, and requests', () => {
  const db = buildDemoSeed();
  const targetPayment = db.payments.find((p) => p.status === 'Completed');
  assert.ok(targetPayment, 'Expected seeded completed payment');

  const targetOblId = targetPayment.obligationId;
  const initialOblCount = db.feeObligations.length;

  // Attach a student payment request to the same obligation to verify cascade
  db.studentPaymentRequests.push({
    requestId: 'SPR-TEST-1',
    studentId: targetPayment.studentId,
    obligationId: targetOblId,
    billingMonth: 11,
    billingYear: 2026,
    amount: 2500,
    principalPortion: 2500,
    finePortion: 0,
    paymentMethod: 'Mobile Financial Services',
    providerName: 'bKash',
    transactionId: 'TRX-DEL-001',
    status: 'Approved',
    paymentId: targetPayment.paymentId,
    submittedAt: '2026-11-05T10:00:00.000Z',
  });

  const res = deleteFeeObligationInPlace(db, targetOblId);
  assert.ok(res);
  assert.equal(res.deletedObligationId, targetOblId);
  assert.ok(res.removedPayments >= 1);
  assert.equal(res.removedPaymentRequests, 1);
  assert.equal(db.feeObligations.length, initialOblCount - 1);
  assert.equal(
    db.payments.some((p) => p.obligationId === targetOblId),
    false
  );
  assert.equal(
    db.revenueAllocations.some((a) => a.paymentId === targetPayment.paymentId),
    false
  );
  assert.equal(
    db.charityLedger.some((c) => c.sourcePaymentId === targetPayment.paymentId),
    false
  );
  assert.equal(
    db.financialLedger.some((l) => l.obligationId === targetOblId),
    false
  );
  assert.equal(
    db.studentPaymentRequests.some((r) => r.requestId === 'SPR-TEST-1'),
    false
  );

  // Charity running balance must remain consistent chronologically
  const chronological = [...db.charityLedger].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  let expectedRunning = 0;
  for (const entry of chronological) {
    expectedRunning = Math.round((expectedRunning + entry.amount) * 100) / 100;
    assert.equal(entry.balanceAfter, expectedRunning);
  }
});

test('deleteObligationsByPeriodInPlace skips paid obligations by default and deletes all when includePaid is true', () => {
  const db = buildDemoSeed();
  const sample = db.feeObligations[0];
  const testMonth = 1;
  const testYear = 2027;

  // Insert one unpaid and one paid obligation for Jan 2027
  db.feeObligations.push(
    {
      ...sample,
      obligationId: 'OBL-JAN27-UNPAID',
      billingMonth: testMonth,
      billingYear: testYear,
      paidPrincipal: 0,
      paidFine: 0,
      outstandingPrincipal: sample.netPrincipal,
      totalOutstanding: sample.netPrincipal,
      paymentStatus: 'Unpaid',
    },
    {
      ...sample,
      obligationId: 'OBL-JAN27-PAID',
      billingMonth: testMonth,
      billingYear: testYear,
      paidPrincipal: sample.netPrincipal,
      paidFine: 0,
      outstandingPrincipal: 0,
      totalOutstanding: 0,
      paymentStatus: 'Paid',
    }
  );

  const firstPass = deleteObligationsByPeriodInPlace(db, {
    billingMonth: testMonth,
    billingYear: testYear,
    includePaid: false,
  });
  assert.equal(firstPass.deletedCount, 1);
  assert.equal(firstPass.skippedPaidCount, 1);
  assert.deepEqual(firstPass.deletedObligationIds, ['OBL-JAN27-UNPAID']);
  assert.equal(
    db.feeObligations.some((o) => o.obligationId === 'OBL-JAN27-PAID'),
    true
  );

  const secondPass = deleteObligationsByPeriodInPlace(db, {
    billingMonth: testMonth,
    billingYear: testYear,
    includePaid: true,
  });
  assert.equal(secondPass.deletedCount, 1);
  assert.equal(secondPass.skippedPaidCount, 0);
  assert.deepEqual(secondPass.deletedObligationIds, ['OBL-JAN27-PAID']);
});

test('deletePaymentInPlace removes payment and recomputes parent obligation balances cleanly', () => {
  const db = buildDemoSeed();
  const targetPayment = db.payments.find((p) => p.status === 'Completed' && p.principalPaid > 0);
  assert.ok(targetPayment, 'Expected completed payment with principalPaid > 0');

  const oblBefore = db.feeObligations.find((o) => o.obligationId === targetPayment.obligationId);
  assert.ok(oblBefore);
  const paidBefore = oblBefore.paidPrincipal;

  const res = deletePaymentInPlace(db, targetPayment.paymentId);
  assert.ok(res);
  assert.equal(res.deletedPaymentId, targetPayment.paymentId);

  const oblAfter = db.feeObligations.find((o) => o.obligationId === targetPayment.obligationId);
  assert.ok(oblAfter);
  assert.equal(oblAfter.paidPrincipal, paidBefore - targetPayment.principalPaid);
  assert.equal(oblAfter.outstandingPrincipal, Math.max(0, oblAfter.netPrincipal - oblAfter.paidPrincipal));
  assert.equal(
    db.revenueAllocations.some((a) => a.paymentId === targetPayment.paymentId),
    false
  );
});

test('deletePaymentApplicationInPlace, deleteFineExemptionInPlace, deleteStudentPaymentRequestInPlace, and deleteAttendanceSessionInPlace clean up cleanly', () => {
  const db = buildDemoSeed();

  // Application delete
  const app = db.paymentApplications[0];
  assert.ok(app, 'Expected seeded payment application');
  const appRes = deletePaymentApplicationInPlace(db, app.applicationId);
  assert.ok(appRes);
  assert.equal(appRes.deletedApplicationId, app.applicationId);
  assert.equal(
    db.paymentApplications.some((a) => a.applicationId === app.applicationId),
    false
  );

  // Exemption delete
  const ex = db.fineExemptions[0];
  if (ex) {
    const exRes = deleteFineExemptionInPlace(db, ex.exemptionId);
    assert.ok(exRes);
    assert.equal(exRes.deletedExemptionId, ex.exemptionId);
    const parentObl = db.feeObligations.find((o) => o.obligationId === ex.obligationId);
    assert.ok(parentObl);
    assert.equal(parentObl.approvedExemption, 0);
  }

  // Student payment request delete
  db.studentPaymentRequests.push({
    requestId: 'SPR-DEL-ONLY',
    studentId: db.students[0].studentId,
    obligationId: db.feeObligations[0].obligationId,
    billingMonth: 11,
    billingYear: 2026,
    amount: 1000,
    principalPortion: 1000,
    finePortion: 0,
    paymentMethod: 'Mobile Financial Services',
    providerName: 'Nagad',
    transactionId: 'TRX-DEL-002',
    status: 'Pending',
    submittedAt: '2026-11-10T10:00:00.000Z',
  });
  const reqRes = deleteStudentPaymentRequestInPlace(db, 'SPR-DEL-ONLY');
  assert.ok(reqRes);
  assert.equal(reqRes.deletedRequestId, 'SPR-DEL-ONLY');
  assert.equal(
    db.studentPaymentRequests.some((r) => r.requestId === 'SPR-DEL-ONLY'),
    false
  );

  // Attendance session delete
  const att = db.attendanceSessions[0];
  assert.ok(att, 'Expected seeded attendance session');
  const attRes = deleteAttendanceSessionInPlace(db, att.attendanceId);
  assert.ok(attRes);
  assert.equal(attRes.deletedAttendanceId, att.attendanceId);
  assert.equal(
    db.attendanceSessions.some((s) => s.attendanceId === att.attendanceId),
    false
  );
  assert.equal(
    db.attendanceEvents.some((ev) => ev.attendanceId === att.attendanceId),
    false
  );
});
