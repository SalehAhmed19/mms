import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  allocatePaymentAcrossSubjects,
  resolveBatchRevenuePercents,
} from '../src/lib/subjectRevenue';
import {
  computeTeacherMonthlyBreakdown,
  generateMonthlyTeacherPayrollInPlace,
} from '../src/lib/teacherPayroll';
import {
  computeMonthlyFinancialSnapshot,
  resolveOwnerTeacher,
} from '../src/lib/financialCalculator';
import { buildDemoSeed } from '../server/repositories/mmsRepository';
import type { Batch, ExpenseRecord, FeeObligation, Payment, Subject, Teacher } from '../src/types/mms';

const makeTeacher = (overrides: Partial<Teacher>): Teacher => ({
  internalId: 'INT-T1',
  teacherId: 'MIE-T001',
  fullName: 'Saleh Ahmed Mahin',
  phone: '01700000000',
  whatsapp: '01700000000',
  email: 'mahin@mentorium.edu.bd',
  specialization: 'ICT & Math',
  qualification: 'B.Sc. in CSE',
  joiningDate: '2026-01-01',
  status: 'Active',
  compensationCategory: 'REVENUE_SHARING',
  fixedSalary: 0,
  revenueSharePercent: 66,
  mentoriumSharePercent: 33,
  charitySharePercent: 1,
  effectiveDate: '2026-01-01',
  courseIds: [],
  batchIds: [],
  subjectIds: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...overrides,
});

const subjects: Subject[] = [
  {
    subjectId: 'SUB-01',
    code: 'MATH-C8',
    name: 'Mathematics',
    className: 'Class 8',
    category: 'General',
    academicLevels: ['Class 8'],
    courseIds: [],
    defaultSubjectFee: 1000,
    status: 'Active',
  },
  {
    subjectId: 'SUB-02',
    code: 'SCI-C8',
    name: 'Science',
    className: 'Class 8',
    category: 'Science',
    academicLevels: ['Class 8'],
    courseIds: [],
    defaultSubjectFee: 1000,
    status: 'Active',
  },
];

const makeObligation = (overrides: Partial<FeeObligation>): FeeObligation => ({
  obligationId: 'OBL-1',
  studentId: 'S1',
  batchId: 'BAT-1',
  billingMonth: 11,
  billingYear: 2026,
  principalAmount: 2000,
  discountAmount: 0,
  waiverAmount: 0,
  netPrincipal: 2000,
  paidPrincipal: 0,
  paidFine: 0,
  outstandingPrincipal: 2000,
  paymentWindowStart: '2026-12-01',
  dueDate: '2026-12-10',
  chargeableLateDays: 0,
  originalFine: 0,
  approvedExemption: 0,
  finalFine: 0,
  fineProvisional: false,
  totalOutstanding: 2000,
  paymentStatus: 'Unpaid',
  applicationSubmitted: false,
  applicationStatus: 'Not Submitted',
  fineExemptionStatus: 'Not Applicable',
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
  ...overrides,
});

describe('Teacher revenue-sharing accuracy & custom batch splits', () => {
  it('allocates teacher revenue even when legacy batch had revenueSharingEnabled=false if assigned to a REVENUE_SHARING teacher', () => {
    const owner = makeTeacher({ batchIds: ['BAT-001', 'BAT-002'] });
    const legacyBatch: Batch = {
      batchId: 'BAT-001',
      name: 'Class 8 Batch 1',
      category: 'Regular Batch',
      courseId: 'CRS-001',
      sessionId: 'SES-2026',
      className: 'Class 8',
      schedule: 'Sat-Thu 4 PM',
      startDate: '2026-01-01',
      feeType: 'BATCH_BASED',
      monthlyFee: 2000,
      visibility: 'PUBLIC',
      status: 'Active',
      revenueSharingEnabled: false,
      teacherIds: ['MIE-T001'],
      subjectIds: ['SUB-01', 'SUB-02'],
      createdAt: '2026-01-01T00:00:00Z',
    };

    const slices = allocatePaymentAcrossSubjects({
      principalPaid: 2000,
      studentSubjectIds: [],
      enrollmentMode: 'COMPLETE_BATCH',
      batch: legacyBatch,
      subjects,
      teachers: [owner],
    });

    assert.ok(slices.length > 0, 'Expected non-empty slices for legacy batch assigned to revenue-sharing teacher');
    const teacherTotal = slices.reduce((s, x) => s + x.teacherShare, 0);
    const mentoriumTotal = slices.reduce((s, x) => s + x.mentoriumShare, 0);
    const charityTotal = slices.reduce((s, x) => s + x.charityShare, 0);
    assert.equal(teacherTotal, 1320); // 66% of 2000
    assert.equal(mentoriumTotal, 660); // 33% of 2000
    assert.equal(charityTotal, 20); // 1% of 2000
  });

  it('falls back to batch revenue teacher for unmapped subjects when subjectConfigs is partial', () => {
    const owner = makeTeacher({ batchIds: ['BAT-PARTIAL'] });
    const partialBatch: Batch = {
      batchId: 'BAT-PARTIAL',
      name: 'Class 8 Partial Map',
      category: 'Regular Batch',
      courseId: 'CRS-001',
      sessionId: 'SES-2026',
      className: 'Class 8',
      schedule: 'Sat-Thu 5 PM',
      startDate: '2026-01-01',
      feeType: 'PER_SUBJECT',
      monthlyFee: 2000,
      visibility: 'PUBLIC',
      status: 'Active',
      revenueSharingEnabled: true,
      revenueTeacherId: 'MIE-T001',
      teacherIds: ['MIE-T001'],
      subjectIds: ['SUB-01', 'SUB-02'],
      subjectConfigs: [
        { subjectId: 'SUB-01', teacherId: 'MIE-T001', monthlyFee: 1000 },
        { subjectId: 'SUB-02', monthlyFee: 1000 }, // unmapped teacherId
      ],
      createdAt: '2026-01-01T00:00:00Z',
    };

    const slices = allocatePaymentAcrossSubjects({
      principalPaid: 2000,
      studentSubjectIds: ['SUB-01', 'SUB-02'],
      enrollmentMode: 'SUBJECT_WISE',
      batch: partialBatch,
      subjects,
      teachers: [owner],
    });

    assert.equal(slices.length, 2);
    const totalEligible = slices.reduce((s, x) => s + x.eligibleRevenue, 0);
    const totalTeacher = slices.reduce((s, x) => s + x.teacherShare, 0);
    assert.equal(totalEligible, 2000);
    assert.equal(totalTeacher, 1320);
  });

  it('applies batch-level custom revenue share percentages (e.g. 70:28:2) over default 66:33:1', () => {
    const owner = makeTeacher({ batchIds: ['BAT-CUSTOM'] });
    const customBatch: Batch = {
      batchId: 'BAT-CUSTOM',
      name: 'HSC Custom Split Batch',
      category: 'Specialized Batch',
      courseId: 'CRS-001',
      sessionId: 'SES-2026',
      className: 'HSC 1st Year',
      schedule: 'Sun-Tue 6 PM',
      startDate: '2026-01-01',
      feeType: 'BATCH_BASED',
      monthlyFee: 3000,
      visibility: 'PUBLIC',
      status: 'Active',
      revenueSharingEnabled: true,
      revenueTeacherId: 'MIE-T001',
      customRevenueShareEnabled: true,
      teacherSharePercent: 70,
      mentoriumSharePercent: 28,
      charitySharePercent: 2,
      teacherIds: ['MIE-T001'],
      subjectIds: ['SUB-01'],
      createdAt: '2026-01-01T00:00:00Z',
    };

    const resolved = resolveBatchRevenuePercents({ batch: customBatch, teacher: owner });
    assert.equal(resolved.isCustomBatchSplit, true);
    assert.equal(resolved.teacherPct, 70);
    assert.equal(resolved.mentoriumPct, 28);
    assert.equal(resolved.charityPct, 2);

    const slices = allocatePaymentAcrossSubjects({
      principalPaid: 3000,
      studentSubjectIds: ['SUB-01'],
      batch: customBatch,
      subjects,
      teachers: [owner],
    });

    assert.equal(slices.length, 1);
    assert.equal(slices[0].teacherShare, 2100);
    assert.equal(slices[0].mentoriumShare, 840);
    assert.equal(slices[0].charityShare, 60);
  });

  it('counts all assigned batches and students in computeTeacherMonthlyBreakdown with custom and default splits', () => {
    const owner = makeTeacher({ batchIds: ['BAT-DEF', 'BAT-CUS'] });
    const batches = [
      {
        batchId: 'BAT-DEF',
        name: 'Default Batch',
        className: 'Class 8',
        monthlyFee: 2000,
        revenueSharingEnabled: true,
        teacherIds: ['MIE-T001'],
        subjectIds: ['SUB-01'],
      },
      {
        batchId: 'BAT-CUS',
        name: 'Custom Batch',
        className: 'Class 9',
        monthlyFee: 3000,
        revenueSharingEnabled: true,
        customRevenueShareEnabled: true,
        teacherSharePercent: 75,
        mentoriumSharePercent: 24,
        charitySharePercent: 1,
        teacherIds: ['MIE-T001'],
        subjectIds: ['SUB-01'],
      },
    ];
    const students = [
      { studentId: 'S1', fullName: 'Student One', batchIds: ['BAT-DEF'], subjectIds: [], status: 'Active' },
      { studentId: 'S2', fullName: 'Student Two', batchIds: ['BAT-CUS'], subjectIds: [], status: 'Active' },
    ];
    const obligations: FeeObligation[] = [
      makeObligation({ obligationId: 'OBL-1', studentId: 'S1', batchId: 'BAT-DEF', principalAmount: 2000, netPrincipal: 2000, outstandingPrincipal: 2000, totalOutstanding: 2000 }),
      makeObligation({ obligationId: 'OBL-2', studentId: 'S2', batchId: 'BAT-CUS', principalAmount: 3000, netPrincipal: 3000, outstandingPrincipal: 3000, totalOutstanding: 3000 }),
    ];

    const bd = computeTeacherMonthlyBreakdown({
      teacher: owner,
      period: '2026-11',
      obligations,
      revenueAllocations: [],
      students,
      batches,
      subjects,
      teachers: [owner],
    });

    assert.equal(bd.studentRows.length, 2);
    // 66% of 2000 = 1320, 75% of 3000 = 2250 -> total 3570
    assert.equal(bd.projectedTeacherShare, 3570);
    const cusRow = bd.studentRows.find((r) => r.studentId === 'S2');
    assert.equal(cusRow?.isCustomBatchSplit, true);
    assert.equal(cusRow?.shareRatioLabel, '75:24:1');
  });

  it('backfills missing RevenueAllocations during generateMonthlyTeacherPayrollInPlace', () => {
    const db = buildDemoSeed();
    const revTeacher = db.teachers.find((t) => t.compensationCategory === 'REVENUE_SHARING')!;
    const batch = db.batches[0];
    batch.revenueSharingEnabled = false; // simulate legacy flag
    batch.teacherIds = [revTeacher.teacherId];
    batch.revenueTeacherId = revTeacher.teacherId;

    // Clear allocations and inject a completed payment with 0 existing allocations
    db.revenueAllocations = [];
    db.teacherSettlements = [];
    db.payments = [
      {
        paymentId: 'PAY-BACKFILL-1',
        receiptNumber: 'RCP-BF-1',
        obligationId: 'OBL-BF-1',
        studentId: db.students[0].studentId,
        batchId: batch.batchId,
        billingMonth: 11,
        billingYear: 2026,
        principalPaid: 1000,
        finePaid: 0,
        totalAmount: 1000,
        paymentDate: '2026-12-03',
        paymentMethod: 'Cash',
        status: 'Completed',
        receivedBy: 'Admin',
        createdAt: '2026-12-03T10:00:00Z',
      },
    ];

    generateMonthlyTeacherPayrollInPlace(db, {
      billingMonth: 11,
      billingYear: 2026,
      actorName: 'Super Admin',
    });

    const periodAllocs = db.revenueAllocations.filter((a) => a.paymentId === 'PAY-BACKFILL-1');
    assert.ok(periodAllocs.length > 0, 'Expected backfilled revenue allocations');
    const st = db.teacherSettlements.find(
      (s) => s.teacherId === revTeacher.teacherId && s.period === '2026-11'
    );
    assert.ok(st, 'Expected generated settlement for revenue teacher');
    assert.ok(Math.abs(st!.teacherShare - 660) <= 0.02, `Expected ~660, got ${st!.teacherShare}`);
  });
});

describe('Institutional expenses auto-deduction, pre-payout calculator & owner vault', () => {
  it('auto-deducts revenue shares, charity, fixed salaries, staff salaries, and monthly expenses, and computes Owner Overall Income', () => {
    const owner = makeTeacher({
      teacherId: 'MIE-T001',
      fullName: 'Saleh Ahmed Mahin',
      compensationCategory: 'REVENUE_SHARING',
      batchIds: ['BAT-1', 'BAT-2'],
    });
    const fixedTeacher = makeTeacher({
      teacherId: 'MIE-T002',
      fullName: 'Fixed Salary Teacher',
      compensationCategory: 'FIXED_SALARY',
      fixedSalary: 3000,
      revenueSharePercent: 0,
      mentoriumSharePercent: 100,
      charitySharePercent: 0,
      batchIds: ['BAT-FIXED'],
    });

    const batches = [
      {
        batchId: 'BAT-1',
        name: 'Default Split Batch',
        className: 'Class 8',
        monthlyFee: 10000,
        revenueSharingEnabled: true,
        revenueTeacherId: 'MIE-T001',
        teacherIds: ['MIE-T001'],
        subjectIds: ['SUB-01'],
      },
      {
        batchId: 'BAT-2',
        name: 'Custom 70:28:2 Batch',
        className: 'Class 10',
        monthlyFee: 10000,
        revenueSharingEnabled: true,
        revenueTeacherId: 'MIE-T001',
        customRevenueShareEnabled: true,
        teacherSharePercent: 70,
        mentoriumSharePercent: 28,
        charitySharePercent: 2,
        teacherIds: ['MIE-T001'],
        subjectIds: ['SUB-01'],
      },
      {
        batchId: 'BAT-FIXED',
        name: 'Fixed Teacher Batch',
        className: 'Class 7',
        monthlyFee: 10000,
        revenueSharingEnabled: false,
        teacherIds: ['MIE-T002'],
        subjectIds: ['SUB-01'],
      },
    ];

    const students = [
      { studentId: 'S1', fullName: 'A', batchIds: ['BAT-1'], subjectIds: ['SUB-01'], status: 'Active' },
      { studentId: 'S2', fullName: 'B', batchIds: ['BAT-2'], subjectIds: ['SUB-01'], status: 'Active' },
      { studentId: 'S3', fullName: 'C', batchIds: ['BAT-FIXED'], subjectIds: ['SUB-01'], status: 'Active' },
    ];

    const obligations: FeeObligation[] = [
      makeObligation({
        obligationId: 'O1',
        studentId: 'S1',
        batchId: 'BAT-1',
        principalAmount: 10000,
        netPrincipal: 10000,
        paidPrincipal: 10000,
        outstandingPrincipal: 0,
        totalOutstanding: 0,
        paymentStatus: 'Paid',
      }),
      makeObligation({
        obligationId: 'O2',
        studentId: 'S2',
        batchId: 'BAT-2',
        principalAmount: 10000,
        netPrincipal: 10000,
        paidPrincipal: 5000,
        outstandingPrincipal: 5000,
        totalOutstanding: 5000,
        paymentStatus: 'Partial',
      }),
      makeObligation({
        obligationId: 'O3',
        studentId: 'S3',
        batchId: 'BAT-FIXED',
        principalAmount: 10000,
        netPrincipal: 10000,
        paidPrincipal: 10000,
        outstandingPrincipal: 0,
        totalOutstanding: 0,
        paymentStatus: 'Paid',
      }),
    ];

    const payments: Payment[] = [
      {
        paymentId: 'P1',
        receiptNumber: 'R1',
        obligationId: 'O1',
        studentId: 'S1',
        batchId: 'BAT-1',
        billingMonth: 11,
        billingYear: 2026,
        principalPaid: 10000,
        finePaid: 200,
        totalAmount: 10200,
        paymentDate: '2026-12-12',
        paymentMethod: 'Cash',
        status: 'Completed',
        receivedBy: 'Admin',
        createdAt: '2026-12-12T00:00:00Z',
      },
    ];

    const expenses: ExpenseRecord[] = [
      {
        expenseId: 'EXP-0001',
        title: 'Coaching Center Rent',
        category: 'Rent',
        amount: 5000,
        expenseDate: '2026-11-05',
        billingMonth: 11,
        billingYear: 2026,
        paymentMethod: 'Bank Transfer',
        recordedBy: 'Admin',
        createdAt: '2026-11-05T00:00:00Z',
        updatedAt: '2026-11-05T00:00:00Z',
      },
      {
        expenseId: 'EXP-0002',
        title: 'Electricity Bill',
        category: 'Utilities',
        amount: 1200,
        expenseDate: '2026-11-10',
        billingMonth: 11,
        billingYear: 2026,
        paymentMethod: 'Cash',
        recordedBy: 'Admin',
        createdAt: '2026-11-10T00:00:00Z',
        updatedAt: '2026-11-10T00:00:00Z',
      },
    ];

    const staff = [
      {
        staffId: 'STF-01',
        fullName: 'Office Coordinator',
        designation: 'Admin Staff',
        monthlySalary: 2000,
        status: 'Active' as const,
      },
    ];

    assert.equal(resolveOwnerTeacher([fixedTeacher, owner])?.teacherId, 'MIE-T001');

    const snap = computeMonthlyFinancialSnapshot({
      billingMonth: 11,
      billingYear: 2026,
      obligations,
      payments,
      revenueAllocations: [],
      students,
      batches,
      subjects,
      teachers: [owner, fixedTeacher],
      staff,
      expenses,
    });

    // Projected math:
    // Total tuition = 30,000
    // BAT-1 (66:33:1 on 10k): Teacher 6,600 | Inst 3,300 | Charity 100
    // BAT-2 (70:28:2 on 10k): Teacher 7,000 | Inst 2,800 | Charity 200
    // BAT-FIXED (100% inst on 10k): Teacher 0 | Inst 10,000 | Charity 0
    // Revenue Teacher Payouts = 13,600 (all to Saleh Ahmed Mahin)
    // Charity = 300
    // Inst Gross Tuition = 16,100 + 200 late fines = 16,300
    // Less Fixed Teacher (3,000) & Staff (2,000) = 11,300 after payroll
    // Less Monthly Expenses (6,200) = 5,100 Institution Final Net Income
    assert.equal(snap.projected.totalStudentTuition, 30000);
    assert.equal(snap.projected.totalRevenueTeacherPayouts, 13600);
    assert.equal(snap.projected.totalCharityReserve, 300);
    assert.equal(snap.projected.institutionGrossIncome, 16300);
    assert.equal(snap.projected.institutionAfterPayroll, 11300);
    assert.equal(snap.projected.totalExpenses, 6200);
    assert.equal(snap.projected.institutionFinalNetIncome, 5100);

    // Owner Vault (Projected): 13,600 (Mahin teaching) + 5,100 (Institution Net) = 18,700
    assert.equal(snap.ownerVault.ownerTeacherId, 'MIE-T001');
    assert.equal(snap.ownerVault.ownerTeacherEarningsProjected, 13600);
    assert.equal(snap.ownerVault.institutionFinalNetProjected, 5100);
    assert.equal(snap.ownerVault.ownerOverallTotalProjected, 18700);

    // Collected math:
    // BAT-1 paid 10k -> Teacher 6,600 | Inst 3,300 | Charity 100
    // BAT-2 paid 5k -> Teacher 3,500 | Inst 1,400 | Charity 100
    // BAT-FIXED paid 10k -> Inst 10,000
    // Inst Gross = 14,700 + 200 fine = 14,900
    // Less 5,000 payroll - 6,200 expenses = 3,700
    // Owner Collected = 10,100 + 3,700 = 13,800
    assert.equal(snap.collected.totalRevenueTeacherPayouts, 10100);
    assert.equal(snap.collected.institutionFinalNetIncome, 3700);
    assert.equal(snap.ownerVault.ownerOverallTotalCollected, 13800);
  });
});
