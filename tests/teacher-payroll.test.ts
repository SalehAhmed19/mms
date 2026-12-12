import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoSeed } from '../server/repositories/mmsRepository';
import {
  computeTeacherMonthlyBreakdown,
  deleteTeacherPayrollByPeriodInPlace,
  deleteTeacherSalaryInPlace,
  deleteTeacherSettlementInPlace,
  formatPayrollPeriod,
  generateMonthlyTeacherPayrollInPlace,
  parsePayrollPeriod,
} from '../src/lib/teacherPayroll';

test('formatPayrollPeriod and parsePayrollPeriod round-trip cleanly', () => {
  assert.equal(formatPayrollPeriod(2026, 3), '2026-03');
  assert.deepEqual(parsePayrollPeriod('2026-03'), { billingYear: 2026, billingMonth: 3 });
  assert.equal(parsePayrollPeriod('2026-13'), null);
  assert.equal(parsePayrollPeriod('invalid'), null);
});

test('generateMonthlyTeacherPayrollInPlace creates fixed salary and 66% revenue settlements idempotently', () => {
  const db = buildDemoSeed();
  const activeFixed = db.teachers.filter((t) => t.status === 'Active' && t.compensationCategory === 'FIXED_SALARY');
  const activeRevenue = db.teachers.filter((t) => t.status === 'Active' && t.compensationCategory === 'REVENUE_SHARING');
  assert.ok(activeFixed.length > 0, 'Seed DB should have at least one active fixed-salary teacher');
  assert.ok(activeRevenue.length > 0, 'Seed DB should have at least one active revenue-sharing teacher');

  const firstRun = generateMonthlyTeacherPayrollInPlace(db, {
    billingMonth: 5,
    billingYear: 2027,
    actorName: 'Super Admin',
  });

  assert.equal(firstRun.period, '2027-05');
  assert.equal(firstRun.fixedSalaryCreated, activeFixed.length);
  assert.equal(firstRun.revenueSettlementCreated, activeRevenue.length);

  // Simulate partial payment on first fixed-salary record
  const sal = db.teacherSalaries.find((s) => s.period === '2027-05')!;
  sal.paidAmount = 5000;
  sal.outstandingAmount = Math.max(0, sal.baseSalary - 5000);
  sal.status = 'Partial';

  // Second run must be idempotent and preserve existing paidAmount
  const secondRun = generateMonthlyTeacherPayrollInPlace(db, {
    billingMonth: 5,
    billingYear: 2027,
    actorName: 'Super Admin',
  });

  assert.equal(secondRun.fixedSalaryCreated, 0);
  assert.equal(secondRun.revenueSettlementCreated, 0);
  assert.equal(secondRun.skippedFixedExisting, activeFixed.length);
  assert.equal(secondRun.revenueSettlementRefreshed, activeRevenue.length);

  const salAfter = db.teacherSalaries.find((s) => s.salaryId === sal.salaryId)!;
  assert.equal(salAfter.paidAmount, 5000);
  assert.equal(salAfter.status, 'Partial');
});

test('computeTeacherMonthlyBreakdown calculates collected, expected, and pending 66% student shares', () => {
  const db = buildDemoSeed();
  const revTeacher = db.teachers.find((t) => t.compensationCategory === 'REVENUE_SHARING' && t.status === 'Active')!;

  // Find a period with seeded obligations for this teacher's batch
  const sampleObl = db.feeObligations[0];
  assert.ok(sampleObl, 'Seed DB should have obligations');
  const period = formatPayrollPeriod(sampleObl.billingYear, sampleObl.billingMonth);

  const breakdown = computeTeacherMonthlyBreakdown({
    teacher: revTeacher,
    period,
    obligations: db.feeObligations,
    revenueAllocations: db.revenueAllocations,
    students: db.students,
    batches: db.batches,
    subjects: db.subjects,
    teachers: db.teachers,
    teacherAssignments: db.teacherAssignments,
  });

  assert.equal(breakdown.teacherId, revTeacher.teacherId);
  assert.equal(breakdown.compensationCategory, 'REVENUE_SHARING');
  assert.ok(breakdown.projectedTeacherShare >= breakdown.collectedTeacherShare);
  assert.equal(
    Math.round((breakdown.projectedTeacherShare - breakdown.collectedTeacherShare) * 100) / 100,
    breakdown.pendingTeacherShare
  );

  // Verify fixed-salary teacher breakdown returns assigned batches & agreed salary
  const fixedTeacher = db.teachers.find((t) => t.compensationCategory === 'FIXED_SALARY' && t.status === 'Active')!;
  const fixedBreakdown = computeTeacherMonthlyBreakdown({
    teacher: fixedTeacher,
    period,
    obligations: db.feeObligations,
    revenueAllocations: db.revenueAllocations,
    students: db.students,
    batches: db.batches,
    subjects: db.subjects,
    teachers: db.teachers,
    teacherAssignments: db.teacherAssignments,
  });
  assert.equal(fixedBreakdown.compensationCategory, 'FIXED_SALARY');
  assert.equal(fixedBreakdown.fixedSalary, fixedTeacher.fixedSalary);
});

test('deleteTeacherSalaryInPlace, deleteTeacherSettlementInPlace, and deleteTeacherPayrollByPeriodInPlace respect paid guard', () => {
  const db = buildDemoSeed();
  generateMonthlyTeacherPayrollInPlace(db, {
    billingMonth: 6,
    billingYear: 2027,
    actorName: 'Super Admin',
  });

  const periodSalaries = db.teacherSalaries.filter((s) => s.period === '2027-06');
  const periodSettlements = db.teacherSettlements.filter((s) => s.period === '2027-06');
  assert.ok(periodSalaries.length > 0 && periodSettlements.length > 0);

  // Mark one salary as paid
  periodSalaries[0].paidAmount = periodSalaries[0].baseSalary;
  periodSalaries[0].outstandingAmount = 0;
  periodSalaries[0].status = 'Paid';

  // Period delete without includePaid keeps the paid salary
  const safeDelete = deleteTeacherPayrollByPeriodInPlace(db, {
    billingMonth: 6,
    billingYear: 2027,
    includePaid: false,
  });
  assert.equal(safeDelete.skippedPaid, 1);
  assert.equal(safeDelete.deletedSettlements, periodSettlements.length);
  assert.equal(db.teacherSalaries.filter((s) => s.period === '2027-06').length, 1);

  // Period delete with includePaid removes the remaining paid salary
  const forceDelete = deleteTeacherPayrollByPeriodInPlace(db, {
    billingMonth: 6,
    billingYear: 2027,
    includePaid: true,
  });
  assert.equal(forceDelete.deletedSalaries, 1);
  assert.equal(db.teacherSalaries.filter((s) => s.period === '2027-06').length, 0);

  // Single deletes return removed metadata and null on repeat
  generateMonthlyTeacherPayrollInPlace(db, {
    billingMonth: 7,
    billingYear: 2027,
    actorName: 'Super Admin',
  });
  const salId = db.teacherSalaries.find((s) => s.period === '2027-07')!.salaryId;
  const setId = db.teacherSettlements.find((s) => s.period === '2027-07')!.settlementId;

  assert.equal(deleteTeacherSalaryInPlace(db, salId)?.deletedSalaryId, salId);
  assert.equal(deleteTeacherSalaryInPlace(db, salId), null);
  assert.equal(deleteTeacherSettlementInPlace(db, setId)?.deletedSettlementId, setId);
  assert.equal(deleteTeacherSettlementInPlace(db, setId), null);
});
