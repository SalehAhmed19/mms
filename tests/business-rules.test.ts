import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateMonthlyFineAndStatus,
  calculateNetMonthlyFee,
  calculateRevenueDistribution,
  canAccessPrivateBatch,
  computeObligationFeeAdjustment,
  formatInstitutionalId,
  getActiveBillingPolicySummary,
  hasFineRecordForDate,
  hasPermission,
  resolveBillingSchedule,
  validateAttendanceTransition,
} from "../src/lib/businessRules";
import {
  buildStudentPaymentReceipt,
  buildTeacherSalaryReceipt,
  buildTeacherSettlementReceipt,
  formatReceiptNumber,
} from "../src/lib/receiptBuilder";
import {
  TEACHER_STATUSES,
  cleanupDeletedBatchReferences,
  cleanupDeletedCourseReferences,
  cleanupDeletedSubjectReferences,
  filterTeachers,
  isTeacherActive,
  syncBatchTeacherLinks,
  syncCourseTeacherLinks,
} from "../src/lib/academicHelpers";
import {
  buildBulkSubjectDrafts,
  generateSubjectCode,
  resolveSubjectClassName,
} from "../src/lib/subjectCatalogHelpers";
import {
  buildWorkbookSnapshotPayload,
  chunkString,
  diffChangedWorkbookSheets,
  isAllowedAppsScriptRedirectUrl,
  isSafeGoogleDriveUrl,
  reassembleChunks,
  validateAppsScriptWebAppUrl,
} from "../src/lib/googleSheetsSync";
import {
  buildSessionCookieHeader,
  isValidCookieCsrfRequest,
  parseCookieHeader,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifySessionToken,
} from "../server/services/sessionToken";
import { clearDemoRecordsInPlace } from "../src/lib/productionReset";
import {
  allocatePaymentAcrossSubjects,
  calculateBatchPackagePricing,
  calculateSubjectFeeBreakdown,
  resolveEnrollmentFeePolicy,
  resolveStudentMonthlyGrossFee,
  summarizeTeacherSubjectEarnings,
} from "../src/lib/subjectRevenue";
import {
  buildStudentReportCard,
  calculateLetterGrade,
  computeClassLeaderboard,
  computeOverallCoachingLeaderboard,
  computeStudentOfTheMonth,
  computeStudentOfTheYear,
} from "../src/lib/academicReports";
import {
  detectRoutineConflicts,
  doesSlotMatchFilters,
  formatRoutineSubjectLabel,
  formatTimeRange12h,
  isPrimaryClassLevel,
  sortRoutineSlots,
  validateRoutineSubjectSelection,
  validateRoutineTimeRange,
} from "../src/lib/classRoutine";
import {
  buildDhakaTimestamp,
  canRolePerformCustomAttendance,
  canRoleTakeAttendanceForPerson,
  computeDailyAbsentList,
  extractDhakaTimeHHmm,
  validateCustomAttendanceTimes,
} from "../src/lib/attendanceHelpers";
import {
  applyStudentReorderAndRenumberInPlace,
  applyTeacherReorderAndRenumberInPlace,
  reorderSubsetById,
} from "../src/lib/reorderHelpers";
import type {
  AttendanceSession,
  Batch,
  ClassRoutineSlot,
  Course,
  Enrollment,
  QRToken,
  RevenueAllocation,
  Student,
  Subject,
  Teacher,
  TeacherAssignment,
} from "../src/types/mms";

test("ID Generation: MIE-S001, MIE-T001, MIE-ST001 formats sequentially", () => {
  assert.equal(formatInstitutionalId("STUDENT", 1), "MIE-S001");
  assert.equal(formatInstitutionalId("STUDENT", 42), "MIE-S042");
  assert.equal(formatInstitutionalId("STUDENT", 1005), "MIE-S1005");
  assert.equal(formatInstitutionalId("TEACHER", 1), "MIE-T001");
  assert.equal(formatInstitutionalId("STAFF", 3), "MIE-ST003");
  assert.throws(() => formatInstitutionalId("STUDENT", 0));
});

test("Fee Calculation: Discounts and waivers never produce negative fee", () => {
  assert.deepEqual(
    calculateNetMonthlyFee({
      originalFee: 2500,
      discountType: "FIXED",
      discountValue: 500,
      waiverAmount: 200,
    }),
    { discountAmount: 500, waiverAmount: 200, netPrincipal: 1800 },
  );
  assert.deepEqual(
    calculateNetMonthlyFee({
      originalFee: 2000,
      discountType: "PERCENTAGE",
      discountValue: 20,
      waiverAmount: 0,
    }),
    { discountAmount: 400, waiverAmount: 0, netPrincipal: 1600 },
  );
  assert.deepEqual(
    calculateNetMonthlyFee({
      originalFee: 1000,
      discountType: "FIXED",
      discountValue: 2000,
      waiverAmount: 500,
    }),
    { discountAmount: 1000, waiverAmount: 0, netPrincipal: 0 },
  );
});

// SRS §22.3 Mandatory 14 Fine Calculation Test Cases (2027+ Same-Month 5th–15th / 16th policy)
test("SRS §22.3 Test 01: Full payment on 15th -> No fine", () => {
  const res = calculateMonthlyFineAndStatus({
    billingYear: 2027,
    billingMonth: 11,
    netPrincipal: 1000,
    paidPrincipal: 1000,
    evaluationDateDhaka: "2027-11-25",
    principalCompletedDateDhaka: "2027-11-15",
    applicationSubmitted: false,
    applicationStatus: "Not Submitted",
    fineExemptionStatus: "Not Applicable",
    approvedExemptionAmount: 0,
  });
  assert.equal(res.chargeableLateDays, 0);
  assert.equal(res.originalFine, 0);
  assert.equal(res.finalFine, 0);
  assert.equal(res.paymentStatus, "Paid");
});

test("SRS §22.3 Test 02: Full payment on 16th, no application -> ৳50 fine", () => {
  const res = calculateMonthlyFineAndStatus({
    billingYear: 2027,
    billingMonth: 11,
    netPrincipal: 1000,
    paidPrincipal: 1000,
    evaluationDateDhaka: "2027-11-25",
    principalCompletedDateDhaka: "2027-11-16",
    applicationSubmitted: false,
    applicationStatus: "Not Submitted",
    fineExemptionStatus: "Not Applicable",
    approvedExemptionAmount: 0,
  });
  assert.equal(res.chargeableLateDays, 1);
  assert.equal(res.originalFine, 50);
  assert.equal(res.finalFine, 50);
});

test("SRS §22.3 Test 03: Full payment on 20th, no application -> ৳250 fine", () => {
  const res = calculateMonthlyFineAndStatus({
    billingYear: 2027,
    billingMonth: 11,
    netPrincipal: 1000,
    paidPrincipal: 1000,
    evaluationDateDhaka: "2027-11-25",
    principalCompletedDateDhaka: "2027-11-20",
    applicationSubmitted: false,
    applicationStatus: "Not Submitted",
    fineExemptionStatus: "Not Applicable",
    approvedExemptionAmount: 0,
  });
  assert.equal(res.chargeableLateDays, 5);
  assert.equal(res.originalFine, 250);
  assert.equal(res.finalFine, 250);
});

test("SRS §22.3 Test 04: Full payment on 25th, no application -> ৳500 fine", () => {
  const res = calculateMonthlyFineAndStatus({
    billingYear: 2027,
    billingMonth: 11,
    netPrincipal: 1000,
    paidPrincipal: 1000,
    evaluationDateDhaka: "2027-11-25",
    principalCompletedDateDhaka: "2027-11-25",
    applicationSubmitted: false,
    applicationStatus: "Not Submitted",
    fineExemptionStatus: "Not Applicable",
    approvedExemptionAmount: 0,
  });
  assert.equal(res.chargeableLateDays, 10);
  assert.equal(res.originalFine, 500);
  assert.equal(res.finalFine, 500);
});

test("SRS §22.3 Test 05-07: Application pending (provisional), full exemption waived, rejected payable", () => {
  const pending = calculateMonthlyFineAndStatus({
    billingYear: 2027,
    billingMonth: 11,
    netPrincipal: 1000,
    paidPrincipal: 0,
    evaluationDateDhaka: "2027-11-20",
    applicationSubmitted: true,
    applicationStatus: "Under Review",
    fineExemptionStatus: "Pending",
    approvedExemptionAmount: 0,
  });
  assert.equal(pending.fineProvisional, true);
  assert.equal(pending.originalFine, 250);
  assert.equal(pending.finalFine, 250);

  const fullExempt = calculateMonthlyFineAndStatus({
    billingYear: 2027,
    billingMonth: 11,
    netPrincipal: 1000,
    paidPrincipal: 0,
    evaluationDateDhaka: "2027-11-20",
    applicationSubmitted: true,
    applicationStatus: "Approved",
    fineExemptionStatus: "Approved",
    approvedExemptionAmount: 250,
  });
  assert.equal(fullExempt.fineProvisional, false);
  assert.equal(fullExempt.originalFine, 250);
  assert.equal(fullExempt.approvedExemption, 250);
  assert.equal(fullExempt.finalFine, 0);

  const partialExempt = calculateMonthlyFineAndStatus({
    billingYear: 2027,
    billingMonth: 11,
    netPrincipal: 1000,
    paidPrincipal: 0,
    evaluationDateDhaka: "2027-11-20",
    applicationSubmitted: true,
    applicationStatus: "Approved",
    fineExemptionStatus: "Approved",
    approvedExemptionAmount: 100,
  });
  assert.equal(partialExempt.finalFine, 150);

  const rejected = calculateMonthlyFineAndStatus({
    billingYear: 2027,
    billingMonth: 11,
    netPrincipal: 1000,
    paidPrincipal: 0,
    evaluationDateDhaka: "2027-11-20",
    applicationSubmitted: true,
    applicationStatus: "Rejected",
    fineExemptionStatus: "Rejected",
    approvedExemptionAmount: 0,
  });
  assert.equal(rejected.fineProvisional, false);
  assert.equal(rejected.finalFine, 250);
});

test("SRS §22.3 Test 09-14: Partial payments, duplicate fine check, and previous month persistence", () => {
  const partialBefore15 = calculateMonthlyFineAndStatus({
    billingYear: 2027,
    billingMonth: 11,
    netPrincipal: 1000,
    paidPrincipal: 500,
    evaluationDateDhaka: "2027-11-12",
    applicationSubmitted: false,
    applicationStatus: "Not Submitted",
    fineExemptionStatus: "Not Applicable",
    approvedExemptionAmount: 0,
  });
  assert.equal(partialBefore15.outstandingPrincipal, 500);
  assert.equal(partialBefore15.originalFine, 0);
  assert.equal(partialBefore15.paymentStatus, "Partial");

  const partialAfter15 = calculateMonthlyFineAndStatus({
    billingYear: 2027,
    billingMonth: 11,
    netPrincipal: 1000,
    paidPrincipal: 500,
    evaluationDateDhaka: "2027-11-20",
    applicationSubmitted: false,
    applicationStatus: "Not Submitted",
    fineExemptionStatus: "Not Applicable",
    approvedExemptionAmount: 0,
  });
  assert.equal(partialAfter15.outstandingPrincipal, 500);
  assert.equal(partialAfter15.originalFine, 250);
  assert.equal(partialAfter15.totalOutstanding, 750);

  // Duplicate fine check for same obligation and date
  const fines = [{ obligationId: "OBL-001", fineDate: "2027-11-20" }];
  assert.equal(hasFineRecordForDate(fines, "OBL-001", "2027-11-20"), true);
  assert.equal(hasFineRecordForDate(fines, "OBL-001", "2027-11-21"), false);

  // Previous month unpaid retains full month fine (October has 31 days: 16..31 = 16 days = ৳800)
  const prevMonth = calculateMonthlyFineAndStatus({
    billingYear: 2027,
    billingMonth: 10,
    netPrincipal: 1500,
    paidPrincipal: 0,
    evaluationDateDhaka: "2027-11-28",
    applicationSubmitted: false,
    applicationStatus: "Not Submitted",
    fineExemptionStatus: "Not Applicable",
    approvedExemptionAmount: 0,
  });
  assert.equal(prevMonth.chargeableLateDays, 16);
  assert.equal(prevMonth.originalFine, 800);
});

test("SRS §8 Revenue Sharing: 66% Teacher, 33% Mentorium, 1% Charity reconciles to 100%", () => {
  const exact = calculateRevenueDistribution(10000);
  assert.equal(exact.teacherShare, 6600);
  assert.equal(exact.mentoriumShare, 3300);
  assert.equal(exact.charityShare, 100);
  assert.equal(
    exact.teacherShare + exact.mentoriumShare + exact.charityShare,
    10000,
  );

  // Odd amount rounding reconciliation check
  const odd = calculateRevenueDistribution(1333);
  const sum =
    Math.round(
      (odd.teacherShare + odd.mentoriumShare + odd.charityShare) * 100,
    ) / 100;
  assert.equal(sum, 1333);
});

test("SRS §12 QR Attendance State Machine: Manual ENTRY/EXIT & duplicate/revoked protection", () => {
  // Fresh ENTRY allowed
  assert.equal(
    validateAttendanceTransition({
      eventType: "ENTRY",
      existingSessionForDate: null,
      tokenStatus: "Active",
      personActive: true,
    }).valid,
    true,
  );

  // EXIT without ENTRY rejected
  const exitNoEntry = validateAttendanceTransition({
    eventType: "EXIT",
    existingSessionForDate: null,
    tokenStatus: "Active",
    personActive: true,
  });
  assert.equal(exitNoEntry.valid, false);

  const openSession: AttendanceSession = {
    attendanceId: "ATT-1",
    personId: "MIE-S001",
    personName: "Demo",
    personType: "STUDENT",
    date: "2026-11-28",
    entryTimestamp: "2026-11-28T02:00:00.000Z",
    status: "Incomplete Session",
    qrTokenId: "QRT-1",
    createdAt: "2026-11-28T02:00:00.000Z",
    updatedAt: "2026-11-28T02:00:00.000Z",
  };

  // Duplicate ENTRY rejected
  assert.equal(
    validateAttendanceTransition({
      eventType: "ENTRY",
      existingSessionForDate: openSession,
      tokenStatus: "Active",
      personActive: true,
    }).valid,
    false,
  );

  // Valid EXIT allowed
  assert.equal(
    validateAttendanceTransition({
      eventType: "EXIT",
      existingSessionForDate: openSession,
      tokenStatus: "Active",
      personActive: true,
    }).valid,
    true,
  );

  // Duplicate EXIT rejected
  assert.equal(
    validateAttendanceTransition({
      eventType: "EXIT",
      existingSessionForDate: {
        ...openSession,
        exitTimestamp: "2026-11-28T04:00:00.000Z",
      },
      tokenStatus: "Active",
      personActive: true,
    }).valid,
    false,
  );

  // Revoked QR token rejected
  assert.equal(
    validateAttendanceTransition({
      eventType: "ENTRY",
      existingSessionForDate: null,
      tokenStatus: "Revoked",
      personActive: true,
    }).valid,
    false,
  );
});

test("SRS §4 RBAC Matrix & Private Batch Access Control", () => {
  assert.equal(hasPermission("SUPER_ADMIN", "users.manage"), true);
  assert.equal(hasPermission("SUPER_ADMIN", "payments.reverse"), true);
  assert.equal(canAccessPrivateBatch("SUPER_ADMIN"), true);

  assert.equal(hasPermission("ADMIN", "payments.collect"), true);
  assert.equal(hasPermission("ADMIN", "users.manage"), false);
  assert.equal(canAccessPrivateBatch("ADMIN"), false);

  assert.equal(hasPermission("ATTENDANCE_OPERATOR", "attendance.scan"), true);
  assert.equal(hasPermission("ATTENDANCE_OPERATOR", "finance.read"), false);
  assert.equal(hasPermission("ATTENDANCE_OPERATOR", "students.read"), false);
  assert.equal(canAccessPrivateBatch("ATTENDANCE_OPERATOR"), false);
});

test("Auto-Generated Receipts: Deterministic numbering & Student Payment Receipt breakdown", () => {
  assert.equal(formatReceiptNumber("PAY", "PAY-001"), "RCP-PAY-001");
  assert.equal(
    formatReceiptNumber("SAL", "SAL-1732700000"),
    "RCP-SAL-1732700000",
  );
  assert.equal(formatReceiptNumber("SET", "SET-001"), "RCP-SET-001");
  assert.equal(formatReceiptNumber("PAY", "RCP-PAY-001"), "RCP-PAY-001");
  assert.equal(formatReceiptNumber("PAY", "0042"), "RCP-PAY-0042");

  const receipt = buildStudentPaymentReceipt({
    payment: {
      paymentId: "PAY-009",
      receiptNumber: "RCP-PAY-009",
      studentId: "MIE-S003",
      obligationId: "OBL-003",
      billingYear: 2026,
      billingMonth: 11,
      principalPaid: 2000,
      finePaid: 250,
      totalAmount: 2250,
      paymentDate: "2026-11-20",
      paymentMethod: "Mobile Financial Services",
      referenceNo: "BKX-88412",
      receivedBy: "Super Admin",
      status: "Completed",
      createdAt: "2026-11-20T06:00:00.000Z",
    },
    obligation: {
      obligationId: "OBL-003",
      studentId: "MIE-S003",
      batchId: "BAT-001",
      billingYear: 2026,
      billingMonth: 11,
      paymentWindowStart: "2026-11-05",
      dueDate: "2026-11-15",
      principalAmount: 2500,
      discountAmount: 0,
      waiverAmount: 0,
      netPrincipal: 2500,
      paidPrincipal: 2000,
      outstandingPrincipal: 500,
      chargeableLateDays: 5,
      originalFine: 250,
      approvedExemption: 0,
      finalFine: 250,
      paidFine: 250,
      fineProvisional: false,
      totalOutstanding: 500,
      paymentStatus: "Partial",
      applicationSubmitted: false,
      applicationStatus: "Not Submitted",
      fineExemptionStatus: "Not Applicable",
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-20T06:00:00.000Z",
    },
    student: {
      studentId: "MIE-S003",
      fullName: "Nusrat Jahan",
      currentClass: "HSC 2nd Year",
      guardianName: "Kamrul Hasan",
      guardianPhone: "01711000003",
    },
    batchName: "HSC Physics Morning A",
  });

  assert.equal(receipt.kind, "STUDENT_PAYMENT");
  assert.equal(receipt.receiptNumber, "RCP-PAY-009");
  assert.equal(receipt.billingPeriodLabel, "November 2026");
  assert.equal(receipt.items.length, 2);
  assert.equal(receipt.items[0].amount, 2000);
  assert.equal(receipt.items[1].amount, 250);
  assert.equal(receipt.totalPaid, 2250);
  assert.equal(receipt.remainingPrincipal, 500);
  assert.equal(receipt.remainingFine, 0);
  assert.equal(receipt.totalOutstandingAfter, 500);
});

test("Auto-Generated Receipts: Teacher Fixed Salary & 66:33:1 Settlement Receipt calculations", () => {
  const fixedReceipt = buildTeacherSalaryReceipt({
    salary: {
      salaryId: "SAL-2026-11-T002",
      receiptNumber: "RCP-SAL-2026-11-T002",
      teacherId: "MIE-T002",
      period: "2026-11",
      baseSalary: 35000,
      paidAmount: 25000,
      lastPaymentAmount: 15000,
      outstandingAmount: 10000,
      paymentDate: "2026-11-28",
      paymentMethod: "Bank Transfer",
      referenceNo: "EFT-9091",
      status: "Partial",
      processedBy: "Super Admin",
      createdAt: "2026-11-28T05:00:00.000Z",
    },
    teacher: {
      teacherId: "MIE-T002",
      fullName: "Farhana Yasmin",
      specialization: "Higher Mathematics",
      phone: "01811000002",
    },
  });

  assert.equal(fixedReceipt.kind, "TEACHER_SALARY");
  assert.equal(fixedReceipt.receiptNumber, "RCP-SAL-2026-11-T002");
  assert.equal(fixedReceipt.currentPaymentAmount, 15000);
  assert.equal(fixedReceipt.totalPaidForPeriod, 25000);
  assert.equal(fixedReceipt.remainingPayable, 10000);
  assert.equal(fixedReceipt.paymentMethod, "Bank Transfer");

  const settlementReceipt = buildTeacherSettlementReceipt({
    settlement: {
      settlementId: "SET-001",
      teacherId: "MIE-T001",
      period: "2026-11",
      batchIds: ["BAT-001"],
      eligibleCollectedRevenue: 10000,
      teacherShare: 6600,
      previousOutstanding: 0,
      paidAmount: 6600,
      lastPaymentAmount: 3600,
      currentPayable: 0,
      status: "Settled",
      settlementDate: "2026-11-28",
      paymentMethod: "Mobile Financial Services",
      referenceNo: "BK-SET-552",
      processedBy: "Super Admin",
      createdAt: "2026-11-28T05:00:00.000Z",
      updatedAt: "2026-11-28T06:00:00.000Z",
    },
    teacher: {
      teacherId: "MIE-T001",
      fullName: "Dr. Mahmudul Hasan",
      specialization: "Physics",
      phone: "01711000001",
    },
  });

  assert.equal(settlementReceipt.kind, "TEACHER_SETTLEMENT");
  assert.equal(settlementReceipt.receiptNumber, "RCP-SET-001");
  assert.equal(settlementReceipt.currentPaymentAmount, 3600);
  assert.equal(settlementReceipt.totalPaidForPeriod, 6600);
  assert.equal(settlementReceipt.remainingPayable, 0);
  assert.equal(settlementReceipt.items.length, 3);
  assert.equal(settlementReceipt.items[1].amount, 6600);
});

test("Academic Helpers: Course & Batch Teacher Assignment sync + Safe Deletion cleanup", () => {
  const teachers: Teacher[] = [
    {
      internalId: "t1",
      teacherId: "MIE-T001",
      fullName: "Dr. Mahmudul Hasan",
      phone: "01711111111",
      whatsapp: "01711111111",
      qualification: "M.Sc",
      specialization: "Physics",
      subjectIds: [],
      courseIds: [],
      batchIds: [],
      joiningDate: "2026-01-01",
      status: "Active",
      compensationCategory: "REVENUE_SHARING",
      fixedSalary: 0,
      revenueSharePercent: 66,
      mentoriumSharePercent: 33,
      charitySharePercent: 1,
      effectiveDate: "2026-01-01",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      internalId: "t2",
      teacherId: "MIE-T002",
      fullName: "Kamrul Islam",
      phone: "01722222222",
      whatsapp: "01722222222",
      qualification: "M.A",
      specialization: "English",
      subjectIds: [],
      courseIds: [],
      batchIds: [],
      joiningDate: "2026-01-01",
      status: "Active",
      compensationCategory: "FIXED_SALARY",
      fixedSalary: 28000,
      revenueSharePercent: 0,
      mentoriumSharePercent: 100,
      charitySharePercent: 0,
      effectiveDate: "2026-01-01",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ];

  const course: Course = {
    courseId: "CRS-001",
    name: "SSC Science",
    category: "Secondary",
    academicLevel: "Class 9-10",
    defaultFee: 2500,
    subjectIds: [],
    teacherIds: [],
    status: "Active",
    createdAt: "2026-01-01T00:00:00.000Z",
  };

  // Assign both teachers to course
  syncCourseTeacherLinks({
    course,
    nextTeacherIds: ["MIE-T001", "MIE-T002", "INVALID"],
    teachers,
  });
  assert.deepEqual(course.teacherIds, ["MIE-T001", "MIE-T002"]);
  assert.deepEqual(teachers[0].courseIds, ["CRS-001"]);
  assert.deepEqual(teachers[1].courseIds, ["CRS-001"]);

  // Remove MIE-T002 from course
  syncCourseTeacherLinks({ course, nextTeacherIds: ["MIE-T001"], teachers });
  assert.deepEqual(course.teacherIds, ["MIE-T001"]);
  assert.deepEqual(teachers[1].courseIds, []);

  // Batch teacher sync + revenueTeacherId auto-inclusion and cleanup
  const batch: Batch = {
    batchId: "BAT-001",
    name: "SSC Morning A",
    category: "Regular Batch",
    sessionId: "SES-2026",
    courseId: "CRS-001",
    className: "Class 10",
    subjectIds: [],
    teacherIds: [],
    schedule: "Sun, Tue, Thu",
    startDate: "2026-01-01",
    feeType: "BATCH_BASED",
    monthlyFee: 2500,
    visibility: "PUBLIC",
    revenueSharingEnabled: true,
    revenueTeacherId: "MIE-T001",
    status: "Active",
    createdAt: "2026-01-01T00:00:00.000Z",
  };
  const assignments: TeacherAssignment[] = [];

  syncBatchTeacherLinks({
    batch,
    nextTeacherIds: ["MIE-T002"],
    teachers,
    teacherAssignments: assignments,
    effectiveDate: "2026-11-28",
  });
  // Revenue lead MIE-T001 is automatically included in batch.teacherIds
  assert.deepEqual(batch.teacherIds, ["MIE-T002", "MIE-T001"]);
  assert.equal(assignments.filter((a) => a.status === "Active").length, 2);

  // Removing MIE-T002 ends their TeacherAssignment and detaches from teacher.batchIds
  syncBatchTeacherLinks({
    batch,
    nextTeacherIds: ["MIE-T001"],
    teachers,
    teacherAssignments: assignments,
    effectiveDate: "2026-11-28",
  });
  assert.deepEqual(teachers[1].batchIds, []);
  assert.equal(
    assignments.find((a) => a.teacherId === "MIE-T002")?.status,
    "Ended",
  );

  // Safe batch deletion cleans up students, teachers, enrollments, assignments
  const students: Student[] = [
    {
      internalId: "s1",
      studentId: "MIE-S001",
      fullName: "Arafat",
      dateOfBirth: "2010-01-01",
      presentAddress: "Dhaka",
      institution: "Demo School",
      academicLevel: "Secondary",
      currentClass: "Class 10",
      sessionId: "SES-2026",
      academicGroup: "Science",
      courseIds: ["CRS-001"],
      subjectIds: [],
      batchIds: ["BAT-001"],
      guardianName: "Guardian",
      guardianRelationship: "Father",
      guardianPhone: "01700000001",
      guardianWhatsapp: "01700000001",
      admissionDate: "2026-01-01",
      status: "Active",
      discountType: "NONE",
      discountValue: 0,
      waiverAmount: 0,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ];
  const enrollments: Enrollment[] = [
    {
      enrollmentId: "ENR-1",
      studentId: "MIE-S001",
      batchId: "BAT-001",
      sessionId: "SES-2026",
      enrolledAt: "2026-01-01",
      status: "Active",
    },
  ];

  const batchCleanup = cleanupDeletedBatchReferences({
    batchId: "BAT-001",
    students,
    teachers,
    enrollments,
    teacherAssignments: assignments,
    removedDate: "2026-11-28",
  });
  assert.equal(batchCleanup.affectedStudents, 1);
  assert.equal(batchCleanup.affectedTeachers, 1);
  assert.equal(batchCleanup.endedEnrollments, 1);
  assert.deepEqual(students[0].batchIds, []);
  assert.deepEqual(teachers[0].batchIds, []);
  assert.equal(enrollments[0].status, "Removed");

  // Safe course deletion unlinks batches, teachers, students, and subjects
  const subjects = [{ courseIds: ["CRS-001"] }];
  const courseCleanup = cleanupDeletedCourseReferences({
    courseId: "CRS-001",
    students,
    teachers,
    batches: [batch],
    subjects,
  });
  assert.equal(courseCleanup.affectedBatches, 1);
  assert.equal(courseCleanup.affectedTeachers, 1);
  assert.equal(batch.courseId, "");
  assert.deepEqual(teachers[0].courseIds, []);
  assert.deepEqual(subjects[0].courseIds, []);
});

test("Teacher Lifecycle Statuses: Active eligibility & directory filtering across Active/Inactive/Suspended/Resigned/Archived", () => {
  assert.deepEqual(TEACHER_STATUSES, [
    "Active",
    "Inactive",
    "Suspended",
    "Resigned",
    "Archived",
  ]);
  assert.equal(isTeacherActive("Active"), true);
  assert.equal(isTeacherActive("Inactive"), false);
  assert.equal(isTeacherActive("Suspended"), false);
  assert.equal(isTeacherActive("Resigned"), false);
  assert.equal(isTeacherActive("Archived"), false);

  const sample = [
    {
      teacherId: "MIE-T001",
      fullName: "Dr. Mahmudul Hasan",
      phone: "01711000001",
      specialization: "Physics",
      qualification: "PhD",
      status: "Active" as const,
      compensationCategory: "REVENUE_SHARING" as const,
    },
    {
      teacherId: "MIE-T002",
      fullName: "Farhana Yasmin",
      phone: "01811000002",
      specialization: "Mathematics",
      qualification: "M.Sc.",
      status: "Inactive" as const,
      compensationCategory: "FIXED_SALARY" as const,
    },
    {
      teacherId: "MIE-T003",
      fullName: "Tanvir Ahmed",
      phone: "01911000003",
      specialization: "Chemistry",
      qualification: "M.Sc.",
      status: "Suspended" as const,
      compensationCategory: "REVENUE_SHARING" as const,
    },
    {
      teacherId: "MIE-T004",
      fullName: "Sadia Islam",
      phone: "01611000004",
      specialization: "Biology",
      qualification: "M.Sc.",
      status: "Resigned" as const,
      compensationCategory: "FIXED_SALARY" as const,
    },
  ];

  assert.equal(filterTeachers(sample, { status: "ALL" }).length, 4);
  assert.deepEqual(
    filterTeachers(sample, { status: "Inactive" }).map((t) => t.teacherId),
    ["MIE-T002"],
  );
  assert.deepEqual(
    filterTeachers(sample, { status: "Suspended" }).map((t) => t.teacherId),
    ["MIE-T003"],
  );
  assert.deepEqual(
    filterTeachers(sample, { status: "Resigned" }).map((t) => t.teacherId),
    ["MIE-T004"],
  );
  assert.deepEqual(
    filterTeachers(sample, {
      compensationCategory: "FIXED_SALARY",
      search: "sadia",
    }).map((t) => t.teacherId),
    ["MIE-T004"],
  );
});

test("Fee Management: Obligation fee adjustment recalculates net principal, delta, and blocks below paid principal", () => {
  // Reduction from 2500 -> 2000 (500 credit adjustment)
  const reduced = computeObligationFeeAdjustment({
    previousNetPrincipal: 2500,
    paidPrincipal: 1000,
    principalAmount: 2500,
    discountAmount: 300,
    waiverAmount: 200,
  });
  assert.equal(reduced.valid, true);
  assert.equal(reduced.netPrincipal, 2000);
  assert.equal(reduced.delta, -500);

  // Increase from 2500 -> 3000 (500 debit adjustment)
  const increased = computeObligationFeeAdjustment({
    previousNetPrincipal: 2500,
    paidPrincipal: 0,
    principalAmount: 3000,
    discountAmount: 0,
    waiverAmount: 0,
  });
  assert.equal(increased.valid, true);
  assert.equal(increased.netPrincipal, 3000);
  assert.equal(increased.delta, 500);

  // Invalid: cannot reduce net principal below already paid principal
  const invalid = computeObligationFeeAdjustment({
    previousNetPrincipal: 2500,
    paidPrincipal: 2000,
    principalAmount: 2000,
    discountAmount: 500,
    waiverAmount: 0,
  });
  assert.equal(invalid.valid, false);
  assert.equal(invalid.netPrincipal, 1500);
  assert.ok(invalid.error?.includes("2000"));
});

test("Google Apps Script Sync: Strict Web App URL & redirect allowlisting + credential-free snapshot payload", () => {
  // Valid /exec URLs (standard & multi-account /u/1/)
  const ok1 = validateAppsScriptWebAppUrl(
    "https://script.google.com/macros/s/AKfycbxYlymUdnUvOoGpZJLGRhTQfX3B4mndDdX8agipc2bGjeQw9OwZZKouwi3Rd3gx_ocX/exec",
  );
  assert.equal(ok1.valid, true);
  assert.equal(
    ok1.normalizedUrl,
    "https://script.google.com/macros/s/AKfycbxYlymUdnUvOoGpZJLGRhTQfX3B4mndDdX8agipc2bGjeQw9OwZZKouwi3Rd3gx_ocX/exec",
  );
  assert.ok(ok1.maskedUrl?.includes("AKfycb..."));

  const ok2 = validateAppsScriptWebAppUrl(
    "https://script.google.com/macros/u/1/s/AKfycbx1234567890abcdefXYZ/exec",
  );
  assert.equal(ok2.valid, true);

  // Reject unsafe URLs (HTTP, /dev, SSRF loopback/metadata/other hosts, query smuggling)
  assert.equal(
    validateAppsScriptWebAppUrl(
      "http://script.google.com/macros/s/AKfycbx1234567890abcdefXYZ/exec",
    ).valid,
    false,
  );
  assert.equal(
    validateAppsScriptWebAppUrl(
      "https://script.google.com/macros/s/AKfycbx1234567890abcdefXYZ/dev",
    ).valid,
    false,
  );
  assert.equal(
    validateAppsScriptWebAppUrl("http://169.254.169.254/latest/meta-data/")
      .valid,
    false,
  );
  assert.equal(
    validateAppsScriptWebAppUrl(
      "https://127.0.0.1/macros/s/AKfycbx1234567890abcdefXYZ/exec",
    ).valid,
    false,
  );
  assert.equal(
    validateAppsScriptWebAppUrl(
      "https://evil.example.com/macros/s/AKfycbx1234567890abcdefXYZ/exec",
    ).valid,
    false,
  );
  assert.equal(
    validateAppsScriptWebAppUrl(
      "https://script.google.com/macros/s/AKfycbxYlymUdnUvOoGpZJLGRhTQfX3B4mndDdX8agipc2bGjeQw9OwZZKouwi3Rd3gx_ocX/exec?foo=bar",
    ).valid,
    false,
  );

  // Redirect & Drive URL guards
  assert.equal(
    isAllowedAppsScriptRedirectUrl(
      "https://script.googleusercontent.com/macros/echo?user_content_key=abc",
    ),
    true,
  );
  assert.equal(
    isAllowedAppsScriptRedirectUrl("https://evil.example.com/echo"),
    false,
  );
  assert.equal(
    isAllowedAppsScriptRedirectUrl("http://127.0.0.1:8080/internal"),
    false,
  );
  assert.equal(
    isSafeGoogleDriveUrl("https://docs.google.com/spreadsheets/d/abc123/edit"),
    true,
  );
  assert.equal(
    isSafeGoogleDriveUrl("https://drive.google.com/file/d/xyz/view"),
    true,
  );
  assert.equal(isSafeGoogleDriveUrl("javascript:alert(1)"), false);

  // Snapshot payload excludes user password hashes
  const snap = buildWorkbookSnapshotPayload({
    users: [
      {
        userId: "USR-1",
        email: "admin@mentorium.edu",
        fullName: "Super Admin",
        role: "SUPER_ADMIN",
        status: "Active",
        preferredLanguage: "en",
        passwordSalt: "SECRET_SALT_MUST_NEVER_SYNC",
        passwordHash: "SECRET_HASH_MUST_NEVER_SYNC",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    students: [],
    teachers: [],
    staff: [],
    courses: [],
    subjects: [],
    academicSessions: [],
    batches: [],
    enrollments: [],
    teacherAssignments: [],
    feeStructures: [],
    feeObligations: [],
    discounts: [],
    payments: [],
    financialLedger: [],
    lateFines: [],
    paymentApplications: [],
    fineExemptions: [],
    revenueAllocations: [],
    teacherSettlements: [],
    teacherSalaries: [],
    charityLedger: [],
    qrTokens: [],
    attendanceSessions: [],
    attendanceEvents: [],
    googleSyncLogs: [],
    auditLogs: [],
    systemSettings: {
      institutionNameEn: "Mentorium: Institute of Excellence",
      institutionNameBn: "মেন্টোরিয়াম",
      currency: "BDT",
      currencySymbol: "৳",
      timezone: "Asia/Dhaka",
      defaultLanguage: "en",
      paymentWindowStartDay: 5,
      paymentWindowEndDay: 15,
      lateFineStartDay: 16,
      dailyLateFineBdt: 50,
      revenueShareTeacherPct: 66,
      revenueShareMentoriumPct: 33,
      revenueShareCharityPct: 1,
      googleSheetsConnected: false,
      googleIntegrationMode: "LOCAL_STORAGE_ADAPTER",
      spreadsheetMaskedId: "none",
      demoMode: false,
    },
  });
  assert.equal(snap.sheets.Users.rows.length, 1);
  assert.equal(
    JSON.stringify(snap).includes("SECRET_HASH_MUST_NEVER_SYNC"),
    false,
  );
  assert.ok(Object.keys(snap.sheets).length >= 26);
});

test("Netlify Serverless Readiness: Stateless HMAC session tokens & 40k cell-safe state chunking", () => {
  const secret = "test-serverless-session-secret-key-2026";
  const now = Date.now();
  const token = signSessionToken(
    {
      uid: "USR-SUPER-001",
      role: "SUPER_ADMIN",
      iat: now,
      exp: now + 60_000,
      jti: "abc123jti",
    },
    secret,
  );

  // Valid token verifies cleanly
  const verified = verifySessionToken(token, secret, now + 10_000);
  assert.ok(verified);
  assert.equal(verified?.uid, "USR-SUPER-001");
  assert.equal(verified?.role, "SUPER_ADMIN");

  // Rejects wrong secret, tampered payload, and expired tokens
  assert.equal(verifySessionToken(token, "wrong-secret", now + 10_000), null);
  const [p, s] = token.split(".");
  assert.equal(verifySessionToken(`${p}x.${s}`, secret, now + 10_000), null);
  assert.equal(verifySessionToken(token, secret, now + 120_000), null);

  // State chunking round-trip safely stays under Google Sheets 50,000-char cell limit
  const bigJson = JSON.stringify({ data: "Mentorium_BDT_৳_".repeat(6000) });
  const chunks = chunkString(bigJson, 40000);
  assert.ok(chunks.length >= 2);
  assert.ok(chunks.every((c) => c.length <= 40000));
  assert.equal(reassembleChunks(chunks), bigJson);
});

test("Production Go-Live Reset: Clears all demo records, resets ID counters to 0, preserves active session & settings", () => {
  const store = {
    students: [{ studentId: "MIE-S001" }, { studentId: "MIE-S002" }],
    teachers: [{ teacherId: "MIE-T001" }],
    staff: [{ staffId: "MIE-ST001" }],
    courses: [{ courseId: "CRS-001" }],
    subjects: [{ subjectId: "SUB-001" }],
    academicSessions: [
      {
        sessionId: "SES-2026",
        name: "Academic Session 2026",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        isCurrent: true,
        status: "Active" as const,
      },
      {
        sessionId: "SES-2025",
        name: "Academic Session 2025",
        startDate: "2025-01-01",
        endDate: "2025-12-31",
        isCurrent: false,
        status: "Closed" as const,
      },
    ],
    batches: [{ batchId: "BAT-001" }],
    enrollments: [{ enrollmentId: "ENR-001" }],
    teacherAssignments: [{ assignmentId: "TAS-001" }],
    feeStructures: [{ feeStructureId: "FST-001" }],
    discounts: [{ discountId: "DSC-001" }],
    feeObligations: [{ obligationId: "OBL-001" }],
    payments: [{ paymentId: "PAY-001" }],
    financialLedger: [{ ledgerId: "LDG-001" }],
    lateFines: [{ fineId: "FIN-001" }],
    paymentApplications: [{ applicationId: "APP-001" }],
    fineExemptions: [{ exemptionId: "EXM-001" }],
    revenueAllocations: [{ allocationId: "REV-001" }],
    teacherSettlements: [{ settlementId: "SET-001" }],
    teacherSalaries: [{ salaryId: "SAL-001" }],
    charityLedger: [{ charityId: "CHR-001" }],
    qrTokens: [{ qrTokenId: "QRT-001" }],
    attendanceSessions: [{ attendanceId: "ATT-001" }],
    attendanceEvents: [{ attendanceEventId: "AEV-001" }],
    googleSyncLogs: [{ syncLogId: "SYN-001" }],
    idCounters: {
      student: 6,
      teacher: 3,
      staff: 2,
      payment: 10,
      obligation: 12,
    },
    systemSettings: {
      institutionNameEn: "Mentorium: Institute of Excellence",
      institutionNameBn: "মেন্টোরিয়াম",
      currency: "BDT" as const,
      currencySymbol: "৳" as const,
      timezone: "Asia/Dhaka" as const,
      defaultLanguage: "en" as const,
      paymentWindowStartDay: 5,
      paymentWindowEndDay: 15,
      lateFineStartDay: 16,
      dailyLateFineBdt: 50,
      revenueShareTeacherPct: 66,
      revenueShareMentoriumPct: 33,
      revenueShareCharityPct: 1,
      googleSheetsConnected: true,
      googleIntegrationMode: "APPS_SCRIPT_WEB_APP" as const,
      spreadsheetMaskedId: "abc...xyz",
      appsScriptWebAppUrl:
        "https://script.google.com/macros/s/AKfycbxYlymUdnUvOoGpZJLGRhTQfX3B4mndDdX8agipc2bGjeQw9OwZZKouwi3Rd3gx_ocX/exec",
      demoMode: true,
    },
  };

  const summary = clearDemoRecordsInPlace(store, 2026);
  assert.equal(summary.clearedStudents, 2);
  assert.equal(summary.clearedTeachers, 1);
  assert.equal(summary.clearedPayments, 1);
  assert.equal(summary.activeSessionId, "SES-2026");

  assert.equal(store.students.length, 0);
  assert.equal(store.teachers.length, 0);
  assert.equal(store.payments.length, 0);
  assert.equal(store.feeObligations.length, 0);
  assert.equal(store.academicSessions.length, 1);
  assert.equal(store.academicSessions[0].sessionId, "SES-2026");
  assert.deepEqual(store.idCounters, {
    student: 0,
    teacher: 0,
    staff: 0,
    payment: 0,
    obligation: 0,
  });
  assert.equal(store.systemSettings.demoMode, false);
  assert.equal(store.systemSettings.googleSheetsConnected, true);
  assert.ok(
    store.systemSettings.appsScriptWebAppUrl?.includes("script.google.com"),
  );
});

test("Live Sync Diff & HttpOnly Session Cookie + CSRF Protection", () => {
  const baseSettings = {
    institutionNameEn: "Mentorium: Institute of Excellence",
    institutionNameBn: "মেন্টোরিয়াম",
    currency: "BDT" as const,
    currencySymbol: "৳" as const,
    timezone: "Asia/Dhaka" as const,
    defaultLanguage: "en" as const,
    paymentWindowStartDay: 5,
    paymentWindowEndDay: 15,
    lateFineStartDay: 16,
    dailyLateFineBdt: 50,
    revenueShareTeacherPct: 66,
    revenueShareMentoriumPct: 33,
    revenueShareCharityPct: 1,
    googleSheetsConnected: true,
    googleIntegrationMode: "APPS_SCRIPT_WEB_APP" as const,
    spreadsheetMaskedId: "abc...xyz",
    demoMode: false,
  };

  const baseData = {
    users: [],
    students: [],
    teachers: [] as Teacher[],
    staff: [],
    courses: [],
    subjects: [],
    academicSessions: [],
    batches: [],
    enrollments: [],
    teacherAssignments: [],
    feeStructures: [],
    feeObligations: [],
    discounts: [],
    payments: [],
    financialLedger: [],
    lateFines: [],
    paymentApplications: [],
    fineExemptions: [],
    revenueAllocations: [],
    teacherSettlements: [],
    teacherSalaries: [],
    charityLedger: [],
    qrTokens: [],
    attendanceSessions: [],
    attendanceEvents: [],
    googleSyncLogs: [],
    auditLogs: [],
    systemSettings: baseSettings,
  };

  const beforeSnap = buildWorkbookSnapshotPayload(baseData);
  const afterSnap = buildWorkbookSnapshotPayload({
    ...baseData,
    teachers: [
      {
        internalId: "tch-1",
        teacherId: "MIE-T001",
        fullName: "Saleh Ahmed Mahin",
        phone: "+8801316269999",
        whatsapp: "+8801316269999",
        email: "saleh@example.com",
        qualification: "B.Sc. in CSE",
        specialization: "ICT",
        subjectIds: [],
        courseIds: [],
        batchIds: [],
        joiningDate: "2026-11-29",
        status: "Active",
        compensationCategory: "REVENUE_SHARING",
        fixedSalary: 0,
        revenueSharePercent: 66,
        mentoriumSharePercent: 33,
        charitySharePercent: 1,
        effectiveDate: "2026-11-29",
        qrTokenId: "QRT-T001",
        createdAt: "2026-11-29T00:00:00.000Z",
        updatedAt: "2026-11-29T00:00:00.000Z",
      },
    ],
  });

  const diff = diffChangedWorkbookSheets(beforeSnap, afterSnap);
  assert.deepEqual(Object.keys(diff.sheets), ["Teachers"]);
  assert.equal(diff.sheets.Teachers.rows.length, 1);
  assert.equal(diff.sheets.Teachers.rows[0][0], "MIE-T001");

  // Cookie parsing & serialization
  const httpsCookie = buildSessionCookieHeader("abc.def", {
    isHttps: true,
    maxAgeSeconds: 43200,
  });
  assert.ok(httpsCookie.includes(`${SESSION_COOKIE_NAME}=abc.def`));
  assert.ok(httpsCookie.includes("HttpOnly"));
  assert.ok(httpsCookie.includes("Secure"));
  assert.ok(httpsCookie.includes("SameSite=None"));
  assert.ok(httpsCookie.includes("Partitioned"));

  const parsed = parseCookieHeader(
    `other=1; ${SESSION_COOKIE_NAME}=abc.def; theme=light`,
    SESSION_COOKIE_NAME,
  );
  assert.equal(parsed, "abc.def");
  assert.equal(parseCookieHeader("other=1", SESSION_COOKIE_NAME), undefined);

  // CSRF validation on cookie-authenticated mutations
  assert.equal(isValidCookieCsrfRequest({ method: "GET" }), true);
  assert.equal(
    isValidCookieCsrfRequest({
      method: "POST",
      requestedWith: "XMLHttpRequest",
    }),
    true,
  );
  assert.equal(
    isValidCookieCsrfRequest({
      method: "POST",
      origin: "https://mie-mms.netlify.app",
      forwardedHost: "mie-mms.netlify.app",
    }),
    true,
  );
  assert.equal(
    isValidCookieCsrfRequest({
      method: "POST",
      origin: "https://evil-attacker.example",
      host: "mie-mms.netlify.app",
    }),
    false,
  );
  assert.equal(
    isValidCookieCsrfRequest({
      method: "DELETE",
      host: "mie-mms.netlify.app",
    }),
    false,
  );
});

test("Subject-Wise 66:33:1 Revenue Sharing: Per-subject enrollment, mixed teacher models, proportional batch discounts & summary", () => {
  const subjects: Pick<
    Subject,
    "subjectId" | "code" | "name" | "defaultSubjectFee"
  >[] = [
    {
      subjectId: "SUB-SCI",
      code: "SCI-8",
      name: "Science",
      defaultSubjectFee: 300,
    },
    {
      subjectId: "SUB-MTH",
      code: "MTH-8",
      name: "Mathematics",
      defaultSubjectFee: 400,
    },
    {
      subjectId: "SUB-ENG",
      code: "ENG-8",
      name: "English",
      defaultSubjectFee: 300,
    },
  ];

  const teachers: Pick<
    Teacher,
    | "teacherId"
    | "compensationCategory"
    | "revenueSharePercent"
    | "mentoriumSharePercent"
    | "charitySharePercent"
  >[] = [
    {
      teacherId: "MIE-T001",
      compensationCategory: "REVENUE_SHARING",
      revenueSharePercent: 66,
      mentoriumSharePercent: 33,
      charitySharePercent: 1,
    },
    {
      teacherId: "MIE-T002",
      compensationCategory: "REVENUE_SHARING",
      revenueSharePercent: 66,
      mentoriumSharePercent: 33,
      charitySharePercent: 1,
    },
    {
      teacherId: "MIE-T003",
      compensationCategory: "FIXED_SALARY",
      revenueSharePercent: 0,
      mentoriumSharePercent: 100,
      charitySharePercent: 0,
    },
  ];

  const class8Batch: Pick<
    Batch,
    | "batchId"
    | "feeType"
    | "monthlyFee"
    | "subjectIds"
    | "subjectConfigs"
    | "revenueSharingEnabled"
    | "revenueTeacherId"
  > = {
    batchId: "BAT-C8",
    feeType: "PER_SUBJECT",
    monthlyFee: 1000,
    subjectIds: ["SUB-SCI", "SUB-MTH", "SUB-ENG"],
    subjectConfigs: [
      { subjectId: "SUB-SCI", teacherId: "MIE-T001", monthlyFee: 300 },
      { subjectId: "SUB-MTH", teacherId: "MIE-T002", monthlyFee: 400 },
      { subjectId: "SUB-ENG", teacherId: "MIE-T003", monthlyFee: 300 },
    ],
    revenueSharingEnabled: true,
  };

  // Student 1: takes ONLY Science (1 subject -> ৳300)
  const s1Fee = resolveStudentMonthlyGrossFee({
    studentSubjectIds: ["SUB-SCI"],
    batch: class8Batch,
    subjects,
  });
  assert.equal(s1Fee.grossFee, 300);
  assert.equal(s1Fee.source, "SUBJECT_SUM");

  // Student 2: takes Science + Math (2 subjects -> ৳700)
  const s2Fee = resolveStudentMonthlyGrossFee({
    studentSubjectIds: ["SUB-SCI", "SUB-MTH"],
    batch: class8Batch,
    subjects,
  });
  assert.equal(s2Fee.grossFee, 700);

  // Student 3: takes ALL 3 subjects (Science ৳300 + Math ৳400 + English ৳300 = ৳1,000)
  const s3Fee = resolveStudentMonthlyGrossFee({
    studentSubjectIds: ["SUB-SCI", "SUB-MTH", "SUB-ENG"],
    batch: class8Batch,
    subjects,
  });
  assert.equal(s3Fee.grossFee, 1000);

  // Exact scenario: 3 students pay full fees -> Science collects ৳300 * 3 = ৳900 -> Teacher MIE-T001 gets 66% = ৳594
  const s1Slices = allocatePaymentAcrossSubjects({
    principalPaid: 300,
    studentSubjectIds: ["SUB-SCI"],
    batch: class8Batch,
    subjects,
    teachers,
  });
  assert.equal(s1Slices.length, 1);
  assert.equal(s1Slices[0].teacherId, "MIE-T001");
  assert.equal(s1Slices[0].subjectId, "SUB-SCI");
  assert.equal(s1Slices[0].eligibleRevenue, 300);
  assert.equal(s1Slices[0].teacherShare, 198);

  const s2Slices = allocatePaymentAcrossSubjects({
    principalPaid: 700,
    studentSubjectIds: ["SUB-SCI", "SUB-MTH"],
    batch: class8Batch,
    subjects,
    teachers,
  });
  assert.equal(s2Slices.length, 2);
  assert.equal(s2Slices[0].teacherId, "MIE-T001");
  assert.equal(s2Slices[0].eligibleRevenue, 300);
  assert.equal(s2Slices[1].teacherId, "MIE-T002");
  assert.equal(s2Slices[1].eligibleRevenue, 400);
  assert.equal(s2Slices[1].teacherShare, 264);

  const s3Slices = allocatePaymentAcrossSubjects({
    principalPaid: 1000,
    studentSubjectIds: ["SUB-SCI", "SUB-MTH", "SUB-ENG"],
    batch: class8Batch,
    subjects,
    teachers,
  });
  assert.equal(s3Slices.length, 2);
  assert.equal(
    s3Slices.some((s) => s.teacherId === "MIE-T003"),
    false,
  );
  assert.equal(s3Slices[0].eligibleRevenue, 300);
  assert.equal(s3Slices[1].eligibleRevenue, 400);

  const allAllocs: Pick<
    RevenueAllocation,
    | "allocationPeriod"
    | "teacherId"
    | "batchId"
    | "subjectId"
    | "studentId"
    | "eligibleRevenue"
    | "teacherShare"
    | "mentoriumShare"
    | "charityShare"
  >[] = [
    ...s1Slices.map((sl) => ({
      allocationPeriod: "2026-11",
      batchId: "BAT-C8",
      studentId: "MIE-S001",
      ...sl,
    })),
    ...s2Slices.map((sl) => ({
      allocationPeriod: "2026-11",
      batchId: "BAT-C8",
      studentId: "MIE-S002",
      ...sl,
    })),
    ...s3Slices.map((sl) => ({
      allocationPeriod: "2026-11",
      batchId: "BAT-C8",
      studentId: "MIE-S003",
      ...sl,
    })),
  ];
  const summary = summarizeTeacherSubjectEarnings(allAllocs);
  const sciRow = summary.find((r) => r.subjectId === "SUB-SCI")!;
  const mthRow = summary.find((r) => r.subjectId === "SUB-MTH")!;
  assert.equal(sciRow.studentCount, 3);
  assert.equal(sciRow.eligibleRevenue, 900);
  assert.equal(sciRow.teacherShare, 594);
  assert.equal(sciRow.mentoriumShare, 297);
  assert.equal(sciRow.charityShare, 9);
  assert.equal(mthRow.studentCount, 2);
  assert.equal(mthRow.eligibleRevenue, 800);
  assert.equal(mthRow.teacherShare, 528);

  // Batch-level discount proportional split across ALL taken subjects (unequal fees: 300 + 400 + 300 = 1000, discount ৳200 -> net ৳800)
  const breakdownUnequal = calculateSubjectFeeBreakdown({
    takenSubjects: s3Fee.takenSubjects,
    grossOverride: 1000,
    discountType: "FIXED",
    discountValue: 200,
    waiverAmount: 0,
  });
  assert.equal(breakdownUnequal.netPrincipal, 800);
  assert.deepEqual(
    breakdownUnequal.items.map((i) => ({
      sub: i.subjectId,
      disc: i.allocatedDiscount,
      net: i.allocatedNet,
    })),
    [
      { sub: "SUB-SCI", disc: 60, net: 240 },
      { sub: "SUB-MTH", disc: 80, net: 320 },
      { sub: "SUB-ENG", disc: 60, net: 240 },
    ],
  );

  const discountedSlices = allocatePaymentAcrossSubjects({
    principalPaid: 800,
    studentSubjectIds: ["SUB-SCI", "SUB-MTH", "SUB-ENG"],
    batch: class8Batch,
    subjects,
    teachers,
  });
  assert.equal(discountedSlices.length, 2);
  assert.equal(discountedSlices[0].eligibleRevenue, 240);
  assert.equal(discountedSlices[0].teacherShare, 158.4);
  assert.equal(discountedSlices[1].eligibleRevenue, 320);
  assert.equal(discountedSlices[1].teacherShare, 211.2);

  // Non-divisible equal-fee discount: 3 subjects * ৳300 = ৳900, ৳100 discount -> net ৳800 exact paisa reconciliation
  const equalBreakdown = calculateSubjectFeeBreakdown({
    takenSubjects: [
      { subjectId: "S1", subjectCode: "S1", subjectName: "A", monthlyFee: 300 },
      { subjectId: "S2", subjectCode: "S2", subjectName: "B", monthlyFee: 300 },
      { subjectId: "S3", subjectCode: "S3", subjectName: "C", monthlyFee: 300 },
    ],
    discountType: "FIXED",
    discountValue: 100,
    waiverAmount: 0,
  });
  assert.equal(
    Math.round(
      equalBreakdown.items.reduce((s, i) => s + i.allocatedNet, 0) * 100,
    ) / 100,
    800,
  );
  assert.deepEqual(
    equalBreakdown.items.map((i) => i.allocatedNet),
    [266.67, 266.67, 266.66],
  );

  // Reversal netting excludes fully reversed student from paid student count
  const withReversal = [
    ...allAllocs,
    {
      allocationPeriod: "2026-11",
      batchId: "BAT-C8",
      studentId: "MIE-S001",
      subjectId: "SUB-SCI",
      teacherId: "MIE-T001",
      eligibleRevenue: -300,
      teacherShare: -198,
      mentoriumShare: -99,
      charityShare: -3,
    },
  ];
  const afterRevSummary = summarizeTeacherSubjectEarnings(withReversal);
  const sciAfterRev = afterRevSummary.find((r) => r.subjectId === "SUB-SCI")!;
  assert.equal(sciAfterRev.studentCount, 2);
  assert.equal(sciAfterRev.eligibleRevenue, 600);
  assert.equal(sciAfterRev.teacherShare, 396);

  // Backward compatibility: legacy batch without subjectConfigs falls back to batch.revenueTeacherId
  const legacySlices = allocatePaymentAcrossSubjects({
    principalPaid: 1000,
    studentSubjectIds: [],
    batch: {
      batchId: "BAT-LEGACY",
      subjectIds: [],
      revenueSharingEnabled: true,
      revenueTeacherId: "MIE-T001",
    },
    subjects,
    teachers,
  });
  assert.equal(legacySlices.length, 1);
  assert.equal(legacySlices[0].teacherId, "MIE-T001");
  assert.equal(legacySlices[0].teacherShare, 660);
});

test("Academic Helpers: Subject deletion unlinks students, teachers, courses, batches, and subject assignments safely", () => {
  const students = [
    { studentId: "MIE-S001", subjectIds: ["SUB-001", "SUB-002"] } as Student,
    { studentId: "MIE-S002", subjectIds: ["SUB-002"] } as Student,
  ];
  const teachers = [
    { teacherId: "MIE-T001", subjectIds: ["SUB-001", "SUB-002"] } as Teacher,
  ];
  const courses = [
    { courseId: "CRS-001", subjectIds: ["SUB-001", "SUB-002"] } as Course,
  ];
  const batches = [
    {
      batchId: "BAT-001",
      subjectIds: ["SUB-001", "SUB-002"],
      subjectConfigs: [
        { subjectId: "SUB-001", teacherId: "MIE-T001", monthlyFee: 800 },
        { subjectId: "SUB-002", teacherId: "MIE-T001", monthlyFee: 900 },
      ],
    } as Batch,
  ];
  const teacherAssignments: TeacherAssignment[] = [
    {
      assignmentId: "TA-1",
      teacherId: "MIE-T001",
      batchId: "BAT-001",
      subjectId: "SUB-001",
      revenueEligible: true,
      teacherSharePercent: 66,
      mentoriumSharePercent: 33,
      charitySharePercent: 1,
      effectiveDate: "2026-01-01",
      status: "Active",
    },
    {
      assignmentId: "TA-2",
      teacherId: "MIE-T001",
      batchId: "BAT-001",
      subjectId: "SUB-002",
      revenueEligible: true,
      teacherSharePercent: 66,
      mentoriumSharePercent: 33,
      charitySharePercent: 1,
      effectiveDate: "2026-01-01",
      status: "Active",
    },
  ];

  const summary = cleanupDeletedSubjectReferences({
    subjectId: "SUB-001",
    students,
    teachers,
    courses,
    batches,
    teacherAssignments,
  });

  assert.equal(summary.affectedStudents, 1);
  assert.equal(summary.affectedTeachers, 1);
  assert.equal(summary.affectedCourses, 1);
  assert.equal(summary.affectedBatches, 1);
  assert.equal(summary.endedAssignments, 1);

  assert.deepEqual(students[0].subjectIds, ["SUB-002"]);
  assert.deepEqual(students[1].subjectIds, ["SUB-002"]);
  assert.deepEqual(teachers[0].subjectIds, ["SUB-002"]);
  assert.deepEqual(courses[0].subjectIds, ["SUB-002"]);
  assert.deepEqual(batches[0].subjectIds, ["SUB-002"]);
  assert.deepEqual(
    batches[0].subjectConfigs?.map((c) => c.subjectId),
    ["SUB-002"],
  );
  assert.equal(teacherAssignments[0].status, "Ended");
  assert.equal(teacherAssignments[1].status, "Active");
});

test("Subject Catalog Helpers: Class-wise code generation, class resolution, and bulk draft builder (BY_CLASS & ACROSS_CLASSES)", () => {
  assert.equal(generateSubjectCode("Mathematics", "Class 8"), "MATH-C8");
  assert.equal(generateSubjectCode("Science", "Class 10 (SSC)"), "SCI-C10");
  assert.equal(generateSubjectCode("English", "HSC 1st Year"), "ENG-H1");
  assert.equal(generateSubjectCode("Physics", "HSC 2nd Year"), "PHY-H2");
  assert.equal(
    generateSubjectCode("Higher Mathematics", "Class 9 (EV)"),
    "HMATH-C9EV",
  );
  assert.equal(generateSubjectCode("ICT", "All Classes"), "ICT-GEN");

  assert.equal(
    resolveSubjectClassName({
      className: "Class 8",
      academicLevels: ["Class 9-10"],
    }),
    "Class 8",
  );
  assert.equal(
    resolveSubjectClassName({ academicLevels: ["HSC 1st Year"] }),
    "HSC 1st Year",
  );
  assert.equal(resolveSubjectClassName({ academicLevels: [] }), "All Classes");

  const byClass = buildBulkSubjectDrafts({
    mode: "BY_CLASS",
    className: "Class 8",
    selectedClasses: [],
    subjectName: "",
    selectedSubjects: ["Mathematics", "Science", "English"],
    defaultSubjectFee: 300,
    existingCodes: ["SCI-C8"],
  });
  assert.equal(byClass.length, 3);
  assert.deepEqual(
    byClass.map((d) => ({
      code: d.code,
      className: d.className,
      alreadyExists: d.alreadyExists,
    })),
    [
      { code: "MATH-C8", className: "Class 8", alreadyExists: false },
      { code: "SCI-C8", className: "Class 8", alreadyExists: true },
      { code: "ENG-C8", className: "Class 8", alreadyExists: false },
    ],
  );

  const acrossClasses = buildBulkSubjectDrafts({
    mode: "ACROSS_CLASSES",
    className: "",
    selectedClasses: ["Class 6", "Class 7", "Class 8"],
    subjectName: "English",
    selectedSubjects: [],
    defaultSubjectFee: 400,
    existingCodes: ["ENG-C8"],
  });
  assert.equal(acrossClasses.length, 3);
  assert.deepEqual(
    acrossClasses.map((d) => ({
      code: d.code,
      className: d.className,
      alreadyExists: d.alreadyExists,
    })),
    [
      { code: "ENG-C6", className: "Class 6", alreadyExists: false },
      { code: "ENG-C7", className: "Class 7", alreadyExists: false },
      { code: "ENG-C8", className: "Class 8", alreadyExists: true },
    ],
  );
});

test("Enrollment Fee Policy: Complete Batch fixed fee vs Subject-Wise (1-2 strict per-subject sum, 3+ custom fee unlocked)", () => {
  const subjects: Pick<
    Subject,
    "subjectId" | "code" | "name" | "defaultSubjectFee"
  >[] = [
    {
      subjectId: "SUB-PHY",
      code: "PHY-C10",
      name: "Physics",
      defaultSubjectFee: 750,
    },
    {
      subjectId: "SUB-CHM",
      code: "CHM-C10",
      name: "Chemistry",
      defaultSubjectFee: 750,
    },
    {
      subjectId: "SUB-MTH",
      code: "MATH-C10",
      name: "Mathematics",
      defaultSubjectFee: 750,
    },
    {
      subjectId: "SUB-BIO",
      code: "BIO-C10",
      name: "Biology",
      defaultSubjectFee: 750,
    },
  ];

  const class10Batch: Pick<
    Batch,
    | "batchId"
    | "feeType"
    | "monthlyFee"
    | "subjectIds"
    | "subjectConfigs"
    | "revenueSharingEnabled"
    | "revenueTeacherId"
  > = {
    batchId: "BAT-C10-SCI",
    feeType: "BATCH_BASED",
    monthlyFee: 2500,
    subjectIds: ["SUB-PHY", "SUB-CHM", "SUB-MTH", "SUB-BIO"],
    subjectConfigs: [
      { subjectId: "SUB-PHY", monthlyFee: 750, teacherId: "MIE-T001" },
      { subjectId: "SUB-CHM", monthlyFee: 750, teacherId: "MIE-T002" },
      { subjectId: "SUB-MTH", monthlyFee: 750, teacherId: "MIE-T003" },
      { subjectId: "SUB-BIO", monthlyFee: 750, teacherId: "MIE-T004" },
    ],
    revenueSharingEnabled: true,
  };

  // 1. COMPLETE_BATCH always uses batch.monthlyFee (৳2,500) across all 4 subjects, ignoring custom fee input
  const complete = resolveEnrollmentFeePolicy({
    enrollmentMode: "COMPLETE_BATCH",
    selectedSubjectIds: ["SUB-PHY"],
    customFeeAmount: 1800,
    batch: class10Batch,
    subjects,
  });
  assert.equal(complete.enrollmentMode, "COMPLETE_BATCH");
  assert.equal(complete.grossMonthlyFee, 2500);
  assert.equal(complete.batchFee, 2500);
  assert.equal(complete.customFeeAllowed, false);
  assert.equal(complete.monthlyFeeOverrideToStore, undefined);
  assert.deepEqual(complete.effectiveSubjectIds, [
    "SUB-PHY",
    "SUB-CHM",
    "SUB-MTH",
    "SUB-BIO",
  ]);

  // 2. SUBJECT_WISE (1 subject): strictly ৳750 even if customFeeAmount is passed
  const oneSub = resolveEnrollmentFeePolicy({
    enrollmentMode: "SUBJECT_WISE",
    selectedSubjectIds: ["SUB-PHY"],
    customFeeAmount: 500,
    batch: class10Batch,
    subjects,
  });
  assert.equal(oneSub.grossMonthlyFee, 750);
  assert.equal(oneSub.subjectSum, 750);
  assert.equal(oneSub.customFeeAllowed, false);
  assert.equal(oneSub.monthlyFeeOverrideToStore, undefined);
  assert.deepEqual(oneSub.effectiveSubjectIds, ["SUB-PHY"]);

  // 3. SUBJECT_WISE (2 subjects): strictly ৳750 + ৳750 = ৳1,500 even if customFeeAmount is passed
  const twoSubs = resolveEnrollmentFeePolicy({
    enrollmentMode: "SUBJECT_WISE",
    selectedSubjectIds: ["SUB-PHY", "SUB-CHM"],
    customFeeAmount: 1200,
    batch: class10Batch,
    subjects,
  });
  assert.equal(twoSubs.grossMonthlyFee, 1500);
  assert.equal(twoSubs.subjectSum, 1500);
  assert.equal(twoSubs.customFeeAllowed, false);
  assert.equal(twoSubs.monthlyFeeOverrideToStore, undefined);

  // 4. SUBJECT_WISE (3 subjects) without custom fee -> unlocked, defaults to ৳2,250 sum
  const threeDefault = resolveEnrollmentFeePolicy({
    enrollmentMode: "SUBJECT_WISE",
    selectedSubjectIds: ["SUB-PHY", "SUB-CHM", "SUB-MTH"],
    batch: class10Batch,
    subjects,
  });
  assert.equal(threeDefault.customFeeAllowed, true);
  assert.equal(threeDefault.grossMonthlyFee, 2250);
  assert.equal(threeDefault.subjectSum, 2250);
  assert.equal(threeDefault.monthlyFeeOverrideToStore, undefined);

  // 5. SUBJECT_WISE (3 subjects) WITH custom fee ৳2,000 -> applied & proportionally split across 3 subjects
  const threeCustom = resolveEnrollmentFeePolicy({
    enrollmentMode: "SUBJECT_WISE",
    selectedSubjectIds: ["SUB-PHY", "SUB-CHM", "SUB-MTH"],
    customFeeAmount: 2000,
    batch: class10Batch,
    subjects,
  });
  assert.equal(threeCustom.customFeeAllowed, true);
  assert.equal(threeCustom.grossMonthlyFee, 2000);
  assert.equal(threeCustom.subjectSum, 2250);
  assert.equal(threeCustom.monthlyFeeOverrideToStore, 2000);

  // Verify resolveStudentMonthlyGrossFee respects enrollmentMode & proportional split reconciles to ৳2,000
  const grossComplete = resolveStudentMonthlyGrossFee({
    enrollmentMode: "COMPLETE_BATCH",
    studentSubjectIds: complete.effectiveSubjectIds,
    monthlyFeeOverride: complete.monthlyFeeOverrideToStore,
    batch: class10Batch,
    subjects,
  });
  assert.equal(grossComplete.grossFee, 2500);
  assert.equal(grossComplete.source, "BATCH_FEE");

  const grossCustom3 = resolveStudentMonthlyGrossFee({
    enrollmentMode: "SUBJECT_WISE",
    studentSubjectIds: threeCustom.effectiveSubjectIds,
    monthlyFeeOverride: threeCustom.monthlyFeeOverrideToStore,
    batch: class10Batch,
    subjects,
  });
  assert.equal(grossCustom3.grossFee, 2000);
  assert.equal(grossCustom3.source, "OVERRIDE");

  const breakdown = calculateSubjectFeeBreakdown({
    takenSubjects: grossCustom3.takenSubjects,
    grossOverride: grossCustom3.grossFee,
    discountType: "NONE",
    discountValue: 0,
    waiverAmount: 0,
  });
  assert.equal(breakdown.items.length, 3);
  const sumAllocated =
    Math.round(
      breakdown.items.reduce((acc, i) => acc + i.allocatedNet, 0) * 100,
    ) / 100;
  assert.equal(sumAllocated, 2000);
});

test("Batch Package Pricing: Subject-wise sum vs discounted full-batch package fee & percentage", () => {
  const subjects: Pick<
    Subject,
    "subjectId" | "code" | "name" | "defaultSubjectFee"
  >[] = [
    {
      subjectId: "SUB-PHY",
      code: "PHY-C10",
      name: "Physics",
      defaultSubjectFee: 750,
    },
    {
      subjectId: "SUB-CHM",
      code: "CHM-C10",
      name: "Chemistry",
      defaultSubjectFee: 750,
    },
    {
      subjectId: "SUB-MTH",
      code: "MATH-C10",
      name: "Mathematics",
      defaultSubjectFee: 750,
    },
    {
      subjectId: "SUB-BIO",
      code: "BIO-C10",
      name: "Biology",
      defaultSubjectFee: 750,
    },
  ];

  // User example: 3 subjects × ৳750 = ৳2,250 vs package fee ৳2,000 -> Save ৳250 (11.1% OFF)
  const threeSubPackage = calculateBatchPackagePricing({
    batch: {
      batchId: "BAT-C10-3",
      monthlyFee: 2000,
      subjectIds: ["SUB-PHY", "SUB-CHM", "SUB-MTH"],
      subjectConfigs: [
        { subjectId: "SUB-PHY", monthlyFee: 750 },
        { subjectId: "SUB-CHM", monthlyFee: 750 },
        { subjectId: "SUB-MTH", monthlyFee: 750 },
      ],
    },
    subjects,
  });
  assert.equal(threeSubPackage.subjectCount, 3);
  assert.equal(threeSubPackage.subjectWiseTotal, 2250);
  assert.equal(threeSubPackage.packageFee, 2000);
  assert.equal(threeSubPackage.hasPackageDiscount, true);
  assert.equal(threeSubPackage.savingsAmount, 250);
  assert.equal(threeSubPackage.discountPercent, 11.1);
  assert.equal(threeSubPackage.discountPercentLabel, "11.1%");

  // Clean integer discount: 4 subjects × ৳750 = ৳3,000 vs package fee ৳2,400 -> Save ৳600 (20% OFF)
  const fourSubPackage = calculateBatchPackagePricing({
    batch: {
      batchId: "BAT-C10-4",
      monthlyFee: 2400,
      subjectIds: ["SUB-PHY", "SUB-CHM", "SUB-MTH", "SUB-BIO"],
    },
    subjects,
  });
  assert.equal(fourSubPackage.subjectWiseTotal, 3000);
  assert.equal(fourSubPackage.hasPackageDiscount, true);
  assert.equal(fourSubPackage.savingsAmount, 600);
  assert.equal(fourSubPackage.discountPercent, 20);
  assert.equal(fourSubPackage.discountPercentLabel, "20%");

  // No discount when batch fee >= subject sum
  const noDiscount = calculateBatchPackagePricing({
    batch: {
      batchId: "BAT-NO-DISC",
      monthlyFee: 2250,
      subjectIds: ["SUB-PHY", "SUB-CHM", "SUB-MTH"],
    },
    subjects,
  });
  assert.equal(noDiscount.hasPackageDiscount, false);
  assert.equal(noDiscount.savingsAmount, 0);
  assert.equal(noDiscount.discountPercent, 0);

  // No subjects configured -> no discount
  const emptyBatch = calculateBatchPackagePricing({
    batch: {
      batchId: "BAT-EMPTY",
      monthlyFee: 2000,
      subjectIds: [],
    },
    subjects,
  });
  assert.equal(emptyBatch.subjectWiseTotal, 0);
  assert.equal(emptyBatch.hasPackageDiscount, false);
});

test("Drag-and-Drop Reorder: Student serial change renumbers IDs collision-free, cascades all FKs, and auto-regenerates QR codes", () => {
  const makeStudent = (
    internalId: string,
    studentId: string,
    fullName: string,
    qrTokenId: string,
  ): Student => ({
    internalId,
    studentId,
    fullName,
    dateOfBirth: "2010-01-01",
    presentAddress: "Dhaka",
    institution: "Demo School",
    academicLevel: "Secondary",
    currentClass: "Class 10",
    sessionId: "SES-2026",
    academicGroup: "Science",
    courseIds: ["CRS-001"],
    subjectIds: ["SUB-PHY"],
    batchIds: ["BAT-001"],
    guardianName: "Guardian",
    guardianRelationship: "Father",
    guardianPhone: "01700000001",
    guardianWhatsapp: "01700000001",
    admissionDate: "2026-01-01",
    status: "Active",
    discountType: "NONE",
    discountValue: 0,
    waiverAmount: 0,
    qrTokenId,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  });

  const makeQr = (
    qrTokenId: string,
    personId: string,
    tokenValue: string,
  ): QRToken => ({
    qrTokenId,
    personId,
    personType: "STUDENT",
    tokenValue,
    status: "Active",
    issuedAt: "2026-01-01T00:00:00.000Z",
    issuedBy: "USR-1",
  });

  const db = {
    students: [
      makeStudent("stu-1", "MIE-S001", "Arafat", "QRT-OLD-1"),
      makeStudent("stu-2", "MIE-S002", "Tasnim", "QRT-OLD-2"),
      makeStudent("stu-3", "MIE-S003", "Nusrat", "QRT-OLD-3"),
    ],
    enrollments: [
      {
        enrollmentId: "ENR-1",
        studentId: "MIE-S001",
        batchId: "BAT-001",
        sessionId: "SES-2026",
        enrolledAt: "2026-01-01",
        status: "Active" as const,
      },
      {
        enrollmentId: "ENR-3",
        studentId: "MIE-S003",
        batchId: "BAT-001",
        sessionId: "SES-2026",
        enrolledAt: "2026-01-01",
        status: "Active" as const,
      },
    ],
    feeStructures: [
      {
        feeStructureId: "FS-1",
        name: "Custom S003",
        feeType: "CUSTOM" as const,
        scope: "STUDENT" as const,
        targetId: "MIE-S003",
        amount: 1800,
        status: "Active" as const,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    discounts: [
      {
        discountId: "DSC-1",
        studentId: "MIE-S002",
        feeType: "MONTHLY_FEE",
        discountType: "FIXED" as const,
        discountValue: 200,
        reason: "Sibling",
        effectiveDate: "2026-01-01",
        approvedBy: "Admin",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    feeObligations: [
      {
        obligationId: "OBL-1",
        studentId: "MIE-S001",
        batchId: "BAT-001",
        billingYear: 2026,
        billingMonth: 11,
        paymentWindowStart: "2026-11-05",
        dueDate: "2026-11-15",
        principalAmount: 2000,
        discountAmount: 0,
        waiverAmount: 0,
        netPrincipal: 2000,
        paidPrincipal: 2000,
        outstandingPrincipal: 0,
        chargeableLateDays: 0,
        originalFine: 0,
        approvedExemption: 0,
        finalFine: 0,
        paidFine: 0,
        fineProvisional: false,
        totalOutstanding: 0,
        paymentStatus: "Paid" as const,
        applicationSubmitted: false,
        applicationStatus: "Not Submitted" as const,
        fineExemptionStatus: "Not Applicable" as const,
        createdAt: "2026-11-01T00:00:00.000Z",
        updatedAt: "2026-11-01T00:00:00.000Z",
      },
    ],
    payments: [
      {
        paymentId: "PAY-1",
        receiptNumber: "RCP-PAY-1",
        studentId: "MIE-S003",
        obligationId: "OBL-3",
        billingYear: 2026,
        billingMonth: 11,
        principalPaid: 2000,
        finePaid: 0,
        totalAmount: 2000,
        paymentDate: "2026-11-10",
        paymentMethod: "Cash" as const,
        receivedBy: "Admin",
        status: "Completed" as const,
        createdAt: "2026-11-10T00:00:00.000Z",
      },
    ],
    financialLedger: [
      {
        ledgerId: "LDG-1",
        studentId: "MIE-S002",
        entryType: "MONTHLY_FEE" as const,
        referenceId: "OBL-2",
        description: "Monthly Fee",
        debit: 2000,
        credit: 0,
        openingBalance: 0,
        closingBalance: 2000,
        actorId: "USR-1",
        createdAt: "2026-11-01T00:00:00.000Z",
      },
    ],
    lateFines: [
      {
        fineId: "FIN-1",
        obligationId: "OBL-2",
        studentId: "MIE-S002",
        billingPeriod: "2026-11",
        fineDate: "2026-11-16",
        dailyRate: 50,
        chargeableDayCount: 1,
        calculatedAmount: 50,
        exemptedAmount: 0,
        finalAmount: 50,
        fineStatus: "Applicable" as const,
        calculationTimestamp: "2026-11-16T00:00:00.000Z",
      },
    ],
    paymentApplications: [
      {
        applicationId: "APP-1",
        studentId: "MIE-S001",
        obligationId: "OBL-1",
        billingMonth: 11,
        billingYear: 2026,
        submitted: true,
        submissionDate: "2026-11-14",
        reason: "Travel",
        reviewStatus: "Under Review" as const,
        createdAt: "2026-11-14T00:00:00.000Z",
        updatedAt: "2026-11-14T00:00:00.000Z",
      },
    ],
    fineExemptions: [
      {
        exemptionId: "EXM-1",
        applicationId: "APP-1",
        obligationId: "OBL-1",
        studentId: "MIE-S001",
        exemptionType: "FULL" as const,
        originalFineSnapshot: 50,
        exemptionAmount: 50,
        finalFineAfterExemption: 0,
        reason: "Approved",
        approvedBy: "Admin",
        approvedDate: "2026-11-15",
        status: "Approved" as const,
        createdAt: "2026-11-15T00:00:00.000Z",
      },
    ],
    revenueAllocations: [
      {
        allocationId: "REV-1",
        paymentId: "PAY-1",
        studentId: "MIE-S003",
        batchId: "BAT-001",
        teacherId: "MIE-T001",
        allocationPeriod: "2026-11",
        eligibleRevenue: 2000,
        teacherPercent: 66,
        mentoriumPercent: 33,
        charityPercent: 1,
        teacherShare: 1320,
        mentoriumShare: 660,
        charityShare: 20,
        settlementStatus: "Unsettled" as const,
        isReversal: false,
        createdAt: "2026-11-10T00:00:00.000Z",
      },
    ],
    attendanceSessions: [
      {
        attendanceId: "ATT-1",
        personId: "MIE-S003",
        personName: "Nusrat",
        personType: "STUDENT" as const,
        date: "2026-11-10",
        entryTimestamp: "2026-11-10T03:00:00.000Z",
        status: "Incomplete Session" as const,
        qrTokenId: "QRT-OLD-3",
        createdAt: "2026-11-10T03:00:00.000Z",
        updatedAt: "2026-11-10T03:00:00.000Z",
      },
    ],
    attendanceEvents: [
      {
        attendanceEventId: "AEV-1",
        attendanceId: "ATT-1",
        personId: "MIE-S001",
        personType: "STUDENT" as const,
        qrTokenId: "QRT-OLD-1",
        eventType: "ENTRY" as const,
        eventTimestamp: "2026-11-10T03:00:00.000Z",
        operatorId: "USR-1",
        deviceReference: "Gate-1",
        status: "Recorded" as const,
        createdAt: "2026-11-10T03:00:00.000Z",
      },
    ],
    qrTokens: [
      makeQr("QRT-OLD-1", "MIE-S001", "MIEQR-OLD-S1"),
      makeQr("QRT-OLD-2", "MIE-S002", "MIEQR-OLD-S2"),
      makeQr("QRT-OLD-3", "MIE-S003", "MIEQR-OLD-S3"),
    ],
    idCounters: { student: 3, teacher: 2, staff: 0, payment: 1, obligation: 1 },
  };

  let qrSeq = 0;
  const result = applyStudentReorderAndRenumberInPlace(
    db,
    ["MIE-S003", "MIE-S001", "MIE-S002"],
    (personId, personType) => {
      qrSeq += 1;
      return {
        qrTokenId: `QRT-NEW-${qrSeq}`,
        personId,
        personType,
        tokenValue: `MIEQR-FRESH-${personId}-${qrSeq}`,
        status: "Active",
        issuedAt: "2026-11-29T12:00:00.000Z",
        issuedBy: "USR-1",
      };
    },
    "2026-11-29T12:00:00.000Z",
  );

  // Verify new serial order & collision-free sequential IDs
  assert.deepEqual(
    db.students.map((s) => `${s.studentId}:${s.fullName}`),
    ["MIE-S001:Nusrat", "MIE-S002:Arafat", "MIE-S003:Tasnim"],
  );
  assert.equal(result.renumberedCount, 3);
  assert.equal(result.regeneratedQrCount, 3);
  assert.deepEqual(result.idMapping, {
    "MIE-S003": "MIE-S001",
    "MIE-S001": "MIE-S002",
    "MIE-S002": "MIE-S003",
  });
  assert.equal(db.idCounters.student, 3);

  // Verify every FK cascaded without collision
  assert.equal(
    db.enrollments.find((e) => e.enrollmentId === "ENR-3")?.studentId,
    "MIE-S001",
  );
  assert.equal(
    db.enrollments.find((e) => e.enrollmentId === "ENR-1")?.studentId,
    "MIE-S002",
  );
  assert.equal(db.feeStructures[0].targetId, "MIE-S001");
  assert.equal(db.discounts[0].studentId, "MIE-S003");
  assert.equal(db.feeObligations[0].studentId, "MIE-S002");
  assert.equal(db.payments[0].studentId, "MIE-S001");
  assert.equal(db.financialLedger[0].studentId, "MIE-S003");
  assert.equal(db.lateFines[0].studentId, "MIE-S003");
  assert.equal(db.paymentApplications[0].studentId, "MIE-S002");
  assert.equal(db.fineExemptions[0].studentId, "MIE-S002");
  assert.equal(db.revenueAllocations[0].studentId, "MIE-S001");
  assert.equal(db.attendanceSessions[0].personId, "MIE-S001");
  assert.equal(db.attendanceEvents[0].personId, "MIE-S002");

  // Verify all 3 old QR tokens were revoked and 3 brand-new Active QR tokens were issued & linked
  const revokedQrs = db.qrTokens.filter((q) => q.status === "Revoked");
  const activeQrs = db.qrTokens.filter((q) => q.status === "Active");
  assert.equal(revokedQrs.length, 3);
  assert.equal(activeQrs.length, 3);
  db.students.forEach((s) => {
    const active = activeQrs.find((q) => q.personId === s.studentId);
    assert.ok(active);
    assert.equal(s.qrTokenId, active.qrTokenId);
    assert.ok(active.tokenValue.startsWith(`MIEQR-FRESH-${s.studentId}-`));
  });
});

test("Drag-and-Drop Reorder: Teacher serial swap cascades academic/finance FKs, regenerates QR codes, and preserves hidden items in subset reorder", () => {
  // 1. Filtered subset reorder preserves non-matching items in place
  const subsetResult = reorderSubsetById(
    [{ id: "A" }, { id: "B" }, { id: "C" }, { id: "D" }],
    ["D", "B"],
    (x) => x.id,
  );
  assert.deepEqual(
    subsetResult.map((x) => x.id),
    ["A", "D", "C", "B"],
  );

  // 2. Teacher swap [T001, T002] -> [T002, T001]
  const qrTokens: QRToken[] = [
    {
      qrTokenId: "QRT-T-OLD-1",
      personId: "MIE-T001",
      personType: "TEACHER",
      tokenValue: "MIEQR-OLD-T1",
      status: "Active",
      issuedAt: "2026-01-01T00:00:00.000Z",
      issuedBy: "USR-1",
    },
    {
      qrTokenId: "QRT-T-OLD-2",
      personId: "MIE-T002",
      personType: "TEACHER",
      tokenValue: "MIEQR-OLD-T2",
      status: "Active",
      issuedAt: "2026-01-01T00:00:00.000Z",
      issuedBy: "USR-1",
    },
  ];

  const db = {
    teachers: [
      {
        internalId: "tch-1",
        teacherId: "MIE-T001",
        fullName: "Dr. Mahmudul Hasan",
        phone: "01711111111",
        whatsapp: "01711111111",
        qualification: "PhD",
        specialization: "Physics",
        subjectIds: ["SUB-PHY"],
        courseIds: ["CRS-001"],
        batchIds: ["BAT-001"],
        joiningDate: "2026-01-01",
        status: "Active" as const,
        compensationCategory: "REVENUE_SHARING" as const,
        fixedSalary: 0,
        revenueSharePercent: 66,
        mentoriumSharePercent: 33,
        charitySharePercent: 1,
        effectiveDate: "2026-01-01",
        qrTokenId: "QRT-T-OLD-1",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        internalId: "tch-2",
        teacherId: "MIE-T002",
        fullName: "Farhana Yasmin",
        phone: "01722222222",
        whatsapp: "01722222222",
        qualification: "M.Sc.",
        specialization: "Math",
        subjectIds: ["SUB-MTH"],
        courseIds: ["CRS-001"],
        batchIds: ["BAT-001"],
        joiningDate: "2026-01-01",
        status: "Active" as const,
        compensationCategory: "FIXED_SALARY" as const,
        fixedSalary: 30000,
        revenueSharePercent: 0,
        mentoriumSharePercent: 100,
        charitySharePercent: 0,
        effectiveDate: "2026-01-01",
        qrTokenId: "QRT-T-OLD-2",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    courses: [
      {
        courseId: "CRS-001",
        name: "HSC Science",
        category: "Academic",
        academicLevel: "HSC",
        defaultFee: 2500,
        subjectIds: ["SUB-PHY", "SUB-MTH"],
        teacherIds: ["MIE-T001", "MIE-T002"],
        status: "Active" as const,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    batches: [
      {
        batchId: "BAT-001",
        name: "HSC Batch A",
        category: "Regular Batch" as const,
        sessionId: "SES-2026",
        courseId: "CRS-001",
        className: "HSC 1st Year",
        subjectIds: ["SUB-PHY", "SUB-MTH"],
        subjectConfigs: [
          { subjectId: "SUB-PHY", teacherId: "MIE-T001", monthlyFee: 1000 },
          { subjectId: "SUB-MTH", teacherId: "MIE-T002", monthlyFee: 1000 },
        ],
        teacherIds: ["MIE-T001", "MIE-T002"],
        schedule: "Sun, Tue, Thu",
        startDate: "2026-01-01",
        feeType: "PER_SUBJECT" as const,
        monthlyFee: 1800,
        visibility: "PUBLIC" as const,
        revenueSharingEnabled: true,
        revenueTeacherId: "MIE-T001",
        status: "Active" as const,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    teacherAssignments: [
      {
        assignmentId: "TAS-1",
        teacherId: "MIE-T001",
        batchId: "BAT-001",
        revenueEligible: true,
        teacherSharePercent: 66,
        mentoriumSharePercent: 33,
        charitySharePercent: 1,
        effectiveDate: "2026-01-01",
        status: "Active" as const,
      },
    ],
    revenueAllocations: [
      {
        allocationId: "REV-1",
        paymentId: "PAY-1",
        studentId: "MIE-S001",
        batchId: "BAT-001",
        teacherId: "MIE-T001",
        allocationPeriod: "2026-11",
        eligibleRevenue: 1000,
        teacherPercent: 66,
        mentoriumPercent: 33,
        charityPercent: 1,
        teacherShare: 660,
        mentoriumShare: 330,
        charityShare: 10,
        settlementStatus: "Unsettled" as const,
        isReversal: false,
        createdAt: "2026-11-10T00:00:00.000Z",
      },
    ],
    teacherSettlements: [
      {
        settlementId: "SET-1",
        teacherId: "MIE-T001",
        period: "2026-11",
        batchIds: ["BAT-001"],
        eligibleCollectedRevenue: 1000,
        teacherShare: 660,
        previousOutstanding: 0,
        paidAmount: 660,
        currentPayable: 0,
        status: "Settled" as const,
        processedBy: "Admin",
        createdAt: "2026-11-28T00:00:00.000Z",
        updatedAt: "2026-11-28T00:00:00.000Z",
      },
    ],
    teacherSalaries: [
      {
        salaryId: "SAL-1",
        teacherId: "MIE-T002",
        period: "2026-11",
        baseSalary: 30000,
        paidAmount: 30000,
        outstandingAmount: 0,
        status: "Paid" as const,
        processedBy: "Admin",
        createdAt: "2026-11-28T00:00:00.000Z",
      },
    ],
    attendanceSessions: [
      {
        attendanceId: "ATT-T1",
        personId: "MIE-T002",
        personName: "Farhana Yasmin",
        personType: "TEACHER" as const,
        date: "2026-11-28",
        entryTimestamp: "2026-11-28T03:00:00.000Z",
        status: "Incomplete Session" as const,
        qrTokenId: "QRT-T-OLD-2",
        createdAt: "2026-11-28T03:00:00.000Z",
        updatedAt: "2026-11-28T03:00:00.000Z",
      },
    ],
    attendanceEvents: [
      {
        attendanceEventId: "AEV-T1",
        attendanceId: "ATT-T1",
        personId: "MIE-T001",
        personType: "TEACHER" as const,
        qrTokenId: "QRT-T-OLD-1",
        eventType: "ENTRY" as const,
        eventTimestamp: "2026-11-28T03:00:00.000Z",
        operatorId: "USR-1",
        deviceReference: "Gate-1",
        status: "Recorded" as const,
        createdAt: "2026-11-28T03:00:00.000Z",
      },
    ],
    qrTokens,
    idCounters: { student: 3, teacher: 2, staff: 0, payment: 1, obligation: 1 },
  };

  let seq = 0;
  const res = applyTeacherReorderAndRenumberInPlace(
    db,
    ["MIE-T002", "MIE-T001"],
    (personId, personType) => {
      seq += 1;
      return {
        qrTokenId: `QRT-T-NEW-${seq}`,
        personId,
        personType,
        tokenValue: `MIEQR-FRESH-${personId}-${seq}`,
        status: "Active",
        issuedAt: "2026-11-29T12:00:00.000Z",
        issuedBy: "USR-1",
      };
    },
    "2026-11-29T12:00:00.000Z",
  );

  assert.deepEqual(
    db.teachers.map((t) => `${t.teacherId}:${t.fullName}`),
    ["MIE-T001:Farhana Yasmin", "MIE-T002:Dr. Mahmudul Hasan"],
  );
  assert.equal(res.renumberedCount, 2);
  assert.equal(res.regeneratedQrCount, 2);
  assert.deepEqual(db.courses[0].teacherIds, ["MIE-T002", "MIE-T001"]);
  assert.deepEqual(db.batches[0].teacherIds, ["MIE-T002", "MIE-T001"]);
  assert.equal(db.batches[0].revenueTeacherId, "MIE-T002");
  assert.equal(db.batches[0].subjectConfigs?.[0].teacherId, "MIE-T002");
  assert.equal(db.batches[0].subjectConfigs?.[1].teacherId, "MIE-T001");
  assert.equal(db.teacherAssignments[0].teacherId, "MIE-T002");
  assert.equal(db.revenueAllocations[0].teacherId, "MIE-T002");
  assert.equal(db.teacherSettlements[0].teacherId, "MIE-T002");
  assert.equal(db.teacherSalaries[0].teacherId, "MIE-T001");
  assert.equal(db.attendanceSessions[0].personId, "MIE-T001");
  assert.equal(db.attendanceEvents[0].personId, "MIE-T002");

  const activeTeacherQrs = db.qrTokens.filter((q) => q.status === "Active");
  const revokedTeacherQrs = db.qrTokens.filter((q) => q.status === "Revoked");
  assert.equal(activeTeacherQrs.length, 2);
  assert.equal(revokedTeacherQrs.length, 2);
  assert.ok(
    activeTeacherQrs.every((q) =>
      q.tokenValue.startsWith(`MIEQR-FRESH-${q.personId}-`),
    ),
  );
});

test("28. Attendance RBAC: Teacher attendance restricted exclusively to SUPER_ADMIN", () => {
  // Super Admin can take attendance for everyone
  assert.equal(
    canRoleTakeAttendanceForPerson("SUPER_ADMIN", "TEACHER").allowed,
    true,
  );
  assert.equal(
    canRoleTakeAttendanceForPerson("SUPER_ADMIN", "STUDENT").allowed,
    true,
  );
  assert.equal(
    canRoleTakeAttendanceForPerson("SUPER_ADMIN", "STAFF").allowed,
    true,
  );

  // Admin & Attendance Operator CANNOT take or correct Teacher attendance
  const adminTeacher = canRoleTakeAttendanceForPerson("ADMIN", "TEACHER");
  assert.equal(adminTeacher.allowed, false);
  assert.match(adminTeacher.message || "", /Super Administrator/i);

  const operatorTeacher = canRoleTakeAttendanceForPerson(
    "ATTENDANCE_OPERATOR",
    "TEACHER",
  );
  assert.equal(operatorTeacher.allowed, false);

  const missingRoleTeacher = canRoleTakeAttendanceForPerson(
    undefined,
    "TEACHER",
  );
  assert.equal(missingRoleTeacher.allowed, false);

  // Admin & Attendance Operator CAN still take Student & Staff attendance
  assert.equal(
    canRoleTakeAttendanceForPerson("ADMIN", "STUDENT").allowed,
    true,
  );
  assert.equal(canRoleTakeAttendanceForPerson("ADMIN", "STAFF").allowed, true);
  assert.equal(
    canRoleTakeAttendanceForPerson("ATTENDANCE_OPERATOR", "STUDENT").allowed,
    true,
  );
  assert.equal(
    canRoleTakeAttendanceForPerson("ATTENDANCE_OPERATOR", "STAFF").allowed,
    true,
  );
});

test("29. Daily Absent List: computes absent active students/teachers/staff with QR tokens and filters cleanly", () => {
  const targetDate = "2026-11-30";
  const dailySessions: AttendanceSession[] = [
    {
      attendanceId: "ATT-1",
      personId: "MIE-S001",
      personName: "Arafat Hossain",
      personType: "STUDENT",
      date: targetDate,
      entryTimestamp: "2026-11-30T03:00:00.000Z",
      status: "Incomplete Session",
      qrTokenId: "QRT-1",
      createdAt: "2026-11-30T03:00:00.000Z",
      updatedAt: "2026-11-30T03:00:00.000Z",
    },
    {
      attendanceId: "ATT-2",
      personId: "MIE-S003",
      personName: "Nusrat Jahan",
      personType: "STUDENT",
      date: targetDate,
      status: "Absent",
      qrTokenId: "QRT-3",
      createdAt: "2026-11-30T04:00:00.000Z",
      updatedAt: "2026-11-30T04:00:00.000Z",
    },
  ];

  const students = [
    {
      studentId: "MIE-S001",
      fullName: "Arafat Hossain",
      currentClass: "Class 10",
      status: "Active",
    },
    {
      studentId: "MIE-S002",
      fullName: "Tasnim Akter",
      currentClass: "Class 9",
      status: "Active",
    },
    {
      studentId: "MIE-S003",
      fullName: "Nusrat Jahan",
      currentClass: "Class 8",
      status: "Active",
    },
    {
      studentId: "MIE-S004",
      fullName: "Graduated Student",
      currentClass: "Class 12",
      status: "Inactive",
    },
  ];

  const teachers = [
    {
      teacherId: "MIE-T001",
      fullName: "Dr. Mahmudul Hasan",
      specialization: "Physics",
      status: "Active",
    },
    {
      teacherId: "MIE-T002",
      fullName: "Former Teacher",
      specialization: "Math",
      status: "Inactive",
    },
  ];

  const staff = [
    {
      staffId: "MIE-ST001",
      fullName: "Rafiqul Islam",
      designation: "Front Desk",
      attendanceEligible: true,
      status: "Active",
    },
    {
      staffId: "MIE-ST002",
      fullName: "Remote Consultant",
      designation: "Advisor",
      attendanceEligible: false,
      status: "Active",
    },
  ];

  const qrTokens: QRToken[] = [
    {
      qrTokenId: "Q1",
      personId: "MIE-S002",
      personType: "STUDENT",
      tokenValue: "MIEQR-S002",
      status: "Active",
      issuedAt: "2026-01-01T00:00:00.000Z",
      issuedBy: "USR-1",
    },
    {
      qrTokenId: "Q2",
      personId: "MIE-S003",
      personType: "STUDENT",
      tokenValue: "MIEQR-S003",
      status: "Active",
      issuedAt: "2026-01-01T00:00:00.000Z",
      issuedBy: "USR-1",
    },
    {
      qrTokenId: "Q3",
      personId: "MIE-T001",
      personType: "TEACHER",
      tokenValue: "MIEQR-T001",
      status: "Active",
      issuedAt: "2026-01-01T00:00:00.000Z",
      issuedBy: "USR-1",
    },
    {
      qrTokenId: "Q4",
      personId: "MIE-ST001",
      personType: "STAFF",
      tokenValue: "MIEQR-ST001",
      status: "Active",
      issuedAt: "2026-01-01T00:00:00.000Z",
      issuedBy: "USR-1",
    },
  ];

  const allAbsent = computeDailyAbsentList({
    date: targetDate,
    dailySessions,
    students,
    teachers,
    staff,
    qrTokens,
    personFilter: "ALL",
  });

  // MIE-S001 is present (Incomplete Session), MIE-S004 & MIE-T002 are inactive, MIE-ST002 is attendanceEligible: false
  assert.deepEqual(
    allAbsent.map((a) => a.personId),
    ["MIE-S002", "MIE-S003", "MIE-T001", "MIE-ST001"],
  );
  assert.equal(allAbsent[0].activeQrToken, "MIEQR-S002");
  assert.equal(allAbsent[0].markedAbsentExplicitly, false);
  assert.equal(allAbsent[1].markedAbsentExplicitly, true);

  // Person filter works cleanly
  const onlyStudents = computeDailyAbsentList({
    date: targetDate,
    dailySessions,
    students,
    teachers,
    staff,
    qrTokens,
    personFilter: "STUDENT",
  });
  assert.deepEqual(
    onlyStudents.map((a) => a.personId),
    ["MIE-S002", "MIE-S003"],
  );

  const onlyTeachers = computeDailyAbsentList({
    date: targetDate,
    dailySessions,
    students,
    teachers,
    staff,
    qrTokens,
    personFilter: "TEACHER",
  });
  assert.deepEqual(
    onlyTeachers.map((a) => a.personId),
    ["MIE-T001"],
  );
});

test("Academic Reports: Grading scale, Student Report Card, and Class-Wise Leaderboard", () => {
  assert.equal(calculateLetterGrade(85).letter, "A+");
  assert.equal(calculateLetterGrade(85).gpa, 5.0);
  assert.equal(calculateLetterGrade(72).letter, "A");
  assert.equal(calculateLetterGrade(32).letter, "F");
  assert.equal(calculateLetterGrade(32).passed, false);

  const students = [
    {
      studentId: "MIE-S001",
      fullName: "Arafat",
      currentClass: "Class 10",
      academicGroup: "Science",
      institution: "Demo High",
      status: "Active" as const,
    },
    {
      studentId: "MIE-S002",
      fullName: "Nusrat",
      currentClass: "Class 10",
      academicGroup: "Science",
      institution: "Demo High",
      status: "Active" as const,
    },
    {
      studentId: "MIE-S003",
      fullName: "Tanvir",
      currentClass: "Class 12",
      academicGroup: "Science",
      institution: "Demo College",
      status: "Active" as const,
    },
  ];
  const subjects = [
    { subjectId: "SUB-1", code: "PHY-10", name: "Physics" },
    { subjectId: "SUB-2", code: "MTH-10", name: "Math" },
  ];
  const exams = [
    {
      examId: "E1",
      title: "Weekly 1",
      examType: "WEEKLY" as const,
      className: "Class 10",
      subjectId: "SUB-1",
      examDate: "2026-11-05",
      totalMarks: 50,
      passMarks: 17,
      createdBy: "U1",
      createdAt: "",
      updatedAt: "",
    },
    {
      examId: "E2",
      title: "Monthly 1",
      examType: "MONTHLY" as const,
      className: "Class 10",
      subjectId: "SUB-2",
      examDate: "2026-11-18",
      totalMarks: 100,
      passMarks: 33,
      createdBy: "U1",
      createdAt: "",
      updatedAt: "",
    },
    {
      examId: "E3",
      title: "Model Test 1",
      examType: "MODEL_TEST" as const,
      className: "Class 10",
      subjectId: "SUB-1",
      examDate: "2026-10-20",
      totalMarks: 100,
      passMarks: 33,
      createdBy: "U1",
      createdAt: "",
      updatedAt: "",
    },
  ];
  const scores = [
    {
      scoreId: "S1",
      examId: "E1",
      studentId: "MIE-S001",
      obtainedMarks: 46,
      recordedBy: "Admin",
      recordedAt: "",
    },
    {
      scoreId: "S2",
      examId: "E1",
      studentId: "MIE-S002",
      obtainedMarks: 42,
      recordedBy: "Admin",
      recordedAt: "",
    },
    {
      scoreId: "S3",
      examId: "E2",
      studentId: "MIE-S001",
      obtainedMarks: 85,
      recordedBy: "Admin",
      recordedAt: "",
    },
    {
      scoreId: "S4",
      examId: "E2",
      studentId: "MIE-S002",
      obtainedMarks: 94,
      recordedBy: "Admin",
      recordedAt: "",
    },
    {
      scoreId: "S5",
      examId: "E3",
      studentId: "MIE-S001",
      obtainedMarks: 90,
      recordedBy: "Admin",
      recordedAt: "",
    },
    {
      scoreId: "S6",
      examId: "E3",
      studentId: "MIE-S002",
      obtainedMarks: 80,
      recordedBy: "Admin",
      recordedAt: "",
    },
  ];

  const class10Board = computeClassLeaderboard({
    exams,
    scores,
    students,
    className: "Class 10",
  });
  assert.equal(class10Board.length, 2);
  assert.equal(class10Board[0].studentId, "MIE-S001"); // (46+85+90)/250 = 88.4%
  assert.equal(class10Board[0].firstPlaceCount, 2);
  assert.equal(class10Board[1].studentId, "MIE-S002"); // (42+94+80)/250 = 86.4%
  assert.equal(class10Board[1].firstPlaceCount, 1);

  const report = buildStudentReportCard({
    student: { ...students[0], academicGroup: "Science" as const },
    exams,
    scores,
    subjects,
    attendanceSessions: [
      {
        personId: "MIE-S001",
        personType: "STUDENT",
        date: "2026-11-05",
        status: "Present",
      },
      {
        personId: "MIE-S001",
        personType: "STUDENT",
        date: "2026-11-06",
        status: "Absent",
      },
    ],
    allStudents: students,
  });
  assert.equal(report.summary.examsTaken, 3);
  assert.equal(report.summary.firstPlaceCount, 2);
  assert.equal(report.summary.classRank, 1);
  assert.equal(report.summary.overallGrade.letter, "A+");
  assert.equal(report.summary.attendanceRate, 50);
  assert.equal(report.byExamType.WEEKLY.count, 1);
  assert.equal(report.byExamType.MONTHLY.count, 1);
  assert.equal(report.byExamType.MODEL_TEST.count, 1);
});

test("Overall Coaching Leaderboard: Ranks across ALL classes by most 1st-place finishes (Student of the Month & Year)", () => {
  const students = [
    {
      studentId: "MIE-S001",
      fullName: "Class 10 Topper",
      currentClass: "Class 10",
      status: "Active" as const,
    },
    {
      studentId: "MIE-S002",
      fullName: "Class 10 Runner",
      currentClass: "Class 10",
      status: "Active" as const,
    },
    {
      studentId: "MIE-S003",
      fullName: "Class 8 Champion",
      currentClass: "Class 8",
      status: "Active" as const,
    },
    {
      studentId: "MIE-S004",
      fullName: "Class 8 Second",
      currentClass: "Class 8",
      status: "Active" as const,
    },
  ];
  const exams = [
    // Nov 2026: Class 8 Champion wins 2 exams; Class 10 Topper wins 1 exam
    {
      examId: "E1",
      title: "C10 W1",
      examType: "WEEKLY" as const,
      className: "Class 10",
      examDate: "2026-11-05",
      totalMarks: 50,
      passMarks: 17,
      createdBy: "U1",
      createdAt: "",
      updatedAt: "",
    },
    {
      examId: "E2",
      title: "C8 W1",
      examType: "WEEKLY" as const,
      className: "Class 8",
      examDate: "2026-11-06",
      totalMarks: 50,
      passMarks: 17,
      createdBy: "U1",
      createdAt: "",
      updatedAt: "",
    },
    {
      examId: "E3",
      title: "C8 M1",
      examType: "MONTHLY" as const,
      className: "Class 8",
      examDate: "2026-11-15",
      totalMarks: 100,
      passMarks: 33,
      createdBy: "U1",
      createdAt: "",
      updatedAt: "",
    },
    // Oct 2026: Class 10 Topper wins 2 more exams -> Year total = 3 firsts vs Class 8 Champion = 2 firsts!
    {
      examId: "E4",
      title: "C10 Oct W1",
      examType: "WEEKLY" as const,
      className: "Class 10",
      examDate: "2026-10-10",
      totalMarks: 50,
      passMarks: 17,
      createdBy: "U1",
      createdAt: "",
      updatedAt: "",
    },
    {
      examId: "E5",
      title: "C10 Oct MT1",
      examType: "MODEL_TEST" as const,
      className: "Class 10",
      examDate: "2026-10-25",
      totalMarks: 100,
      passMarks: 33,
      createdBy: "U1",
      createdAt: "",
      updatedAt: "",
    },
  ];
  const scores = [
    {
      scoreId: "1",
      examId: "E1",
      studentId: "MIE-S001",
      obtainedMarks: 49,
      recordedBy: "A",
      recordedAt: "",
    },
    {
      scoreId: "2",
      examId: "E1",
      studentId: "MIE-S002",
      obtainedMarks: 40,
      recordedBy: "A",
      recordedAt: "",
    },
    {
      scoreId: "3",
      examId: "E2",
      studentId: "MIE-S003",
      obtainedMarks: 45,
      recordedBy: "A",
      recordedAt: "",
    },
    {
      scoreId: "4",
      examId: "E2",
      studentId: "MIE-S004",
      obtainedMarks: 40,
      recordedBy: "A",
      recordedAt: "",
    },
    {
      scoreId: "5",
      examId: "E3",
      studentId: "MIE-S003",
      obtainedMarks: 88,
      recordedBy: "A",
      recordedAt: "",
    },
    {
      scoreId: "6",
      examId: "E3",
      studentId: "MIE-S004",
      obtainedMarks: 81,
      recordedBy: "A",
      recordedAt: "",
    },
    {
      scoreId: "7",
      examId: "E4",
      studentId: "MIE-S001",
      obtainedMarks: 48,
      recordedBy: "A",
      recordedAt: "",
    },
    {
      scoreId: "8",
      examId: "E4",
      studentId: "MIE-S002",
      obtainedMarks: 42,
      recordedBy: "A",
      recordedAt: "",
    },
    {
      scoreId: "9",
      examId: "E5",
      studentId: "MIE-S001",
      obtainedMarks: 95,
      recordedBy: "A",
      recordedAt: "",
    },
    {
      scoreId: "10",
      examId: "E5",
      studentId: "MIE-S002",
      obtainedMarks: 82,
      recordedBy: "A",
      recordedAt: "",
    },
  ];

  // Student of the Month (Nov 2026) -> MIE-S003 (2 firsts beats MIE-S001's 1 first even though S001 had higher %)
  const sotm = computeStudentOfTheMonth(exams, scores, students, 2026, 11);
  assert.equal(sotm.winner?.studentId, "MIE-S003");
  assert.equal(sotm.winner?.firstPlaceCount, 2);

  // Student of the Year (2026) -> MIE-S001 (3 firsts beats MIE-S003's 2 firsts)
  const soty = computeStudentOfTheYear(exams, scores, students, 2026);
  assert.equal(soty.winner?.studentId, "MIE-S001");
  assert.equal(soty.winner?.firstPlaceCount, 3);

  const overall = computeOverallCoachingLeaderboard({
    exams,
    scores,
    students,
  });
  assert.deepEqual(
    overall.leaderboard.map((e) => ({
      id: e.studentId,
      firsts: e.firstPlaceCount,
    })),
    [
      { id: "MIE-S001", firsts: 3 },
      { id: "MIE-S003", firsts: 2 },
      { id: "MIE-S002", firsts: 0 },
      { id: "MIE-S004", firsts: 0 },
    ],
  );
});

test("Class Routine: Time validation, Bangladesh week sorting, and overlap conflict detection", () => {
  assert.equal(validateRoutineTimeRange("16:00", "17:15").valid, true);
  assert.equal(validateRoutineTimeRange("17:00", "16:00").valid, false);
  assert.equal(validateRoutineTimeRange("16:00", "16:10").valid, false);
  assert.equal(formatTimeRange12h("16:00", "17:15"), "4:00 PM – 5:15 PM");

  const existing = [
    {
      slotId: "RTN-1",
      batchId: "BAT-001",
      className: "Class 10",
      subjectId: "SUB-1",
      teacherId: "MIE-T001",
      dayOfWeek: "Saturday" as const,
      startTime: "16:00",
      endTime: "17:00",
      room: "Room 201",
      createdAt: "",
      updatedAt: "",
    },
  ];

  // Back-to-back (17:00 - 18:00) has ZERO conflicts
  const backToBack = detectRoutineConflicts(
    {
      batchId: "BAT-001",
      teacherId: "MIE-T001",
      dayOfWeek: "Saturday",
      startTime: "17:00",
      endTime: "18:00",
      room: "Room 201",
    },
    existing,
  );
  assert.equal(backToBack.length, 0);

  // Overlapping slot flags batch, teacher, and room conflicts
  const overlap = detectRoutineConflicts(
    {
      batchId: "BAT-001",
      teacherId: "MIE-T001",
      dayOfWeek: "Saturday",
      startTime: "16:30",
      endTime: "17:30",
      room: "Room 201",
    },
    existing,
  );
  assert.equal(overlap.length, 3);
  assert.deepEqual(overlap.map((c) => c.type).sort(), [
    "BATCH_OVERLAP",
    "ROOM_OVERLAP",
    "TEACHER_OVERLAP",
  ]);

  // Editing same slot does not conflict with itself
  const selfEdit = detectRoutineConflicts(
    {
      slotId: "RTN-1",
      batchId: "BAT-001",
      teacherId: "MIE-T001",
      dayOfWeek: "Saturday",
      startTime: "16:00",
      endTime: "17:15",
      room: "Room 201",
    },
    existing,
  );
  assert.equal(selfEdit.length, 0);

  // Canonical Bangladesh week order (Saturday before Monday)
  const sorted = sortRoutineSlots([
    { dayOfWeek: "Monday" as const, startTime: "16:00", endTime: "17:00" },
    { dayOfWeek: "Saturday" as const, startTime: "18:00", endTime: "19:00" },
    { dayOfWeek: "Saturday" as const, startTime: "14:00", endTime: "15:00" },
  ]);
  assert.deepEqual(
    sorted.map((s) => `${s.dayOfWeek}-${s.startTime}`),
    ["Saturday-14:00", "Saturday-18:00", "Monday-16:00"],
  );
});

test("Student Portal Security Boundary: STUDENT role is strictly isolated from admin permissions", () => {
  assert.equal(hasPermission("STUDENT", "student.portal"), true);
  assert.equal(hasPermission("STUDENT", "dashboard.view"), false);
  assert.equal(hasPermission("STUDENT", "students.read"), false);
  assert.equal(hasPermission("STUDENT", "students.write"), false);
  assert.equal(hasPermission("STUDENT", "finance.read"), false);
  assert.equal(hasPermission("STUDENT", "academics.write"), false);
  assert.equal(hasPermission("STUDENT", "users.manage"), false);
  assert.equal(canAccessPrivateBatch("STUDENT"), false);
});

test("34. Custom Attendance RBAC: Manual attendance & check-in/out editing restricted exclusively to SUPER_ADMIN", () => {
  assert.equal(canRolePerformCustomAttendance("SUPER_ADMIN").allowed, true);
  assert.equal(canRolePerformCustomAttendance("ADMIN").allowed, false);
  assert.equal(
    canRolePerformCustomAttendance("ATTENDANCE_OPERATOR").allowed,
    false,
  );
  assert.equal(canRolePerformCustomAttendance("STUDENT").allowed, false);
  assert.equal(canRolePerformCustomAttendance(null).allowed, false);
  assert.equal(canRolePerformCustomAttendance(undefined).allowed, false);
});

test("35. Custom Attendance Times: Dhaka timestamp conversion, duration math, and validation rules", () => {
  const iso = buildDhakaTimestamp("2026-12-01", "09:15");
  assert.equal(iso, "2026-12-01T03:15:00.000Z");
  assert.equal(extractDhakaTimeHHmm(iso!), "09:15");

  // Rejects invalid calendar date (Feb 31)
  assert.equal(buildDhakaTimestamp("2026-02-31", "09:00"), null);

  // Valid Present session computes exact duration
  const okPresent = validateCustomAttendanceTimes({
    date: "2026-12-01",
    status: "Present",
    entryTime: "09:15",
    exitTime: "11:30",
  });
  assert.equal(okPresent.valid, true);
  assert.equal(okPresent.durationMinutes, 135);
  assert.equal(extractDhakaTimeHHmm(okPresent.entryTimestamp), "09:15");
  assert.equal(extractDhakaTimeHHmm(okPresent.exitTimestamp), "11:30");

  // Rejects check-out earlier than check-in
  const reversed = validateCustomAttendanceTimes({
    date: "2026-12-01",
    status: "Present",
    entryTime: "14:00",
    exitTime: "13:30",
  });
  assert.equal(reversed.valid, false);

  // Requires check-in time for Present / Late / Incomplete Session
  const missingEntry = validateCustomAttendanceTimes({
    date: "2026-12-01",
    status: "Present",
    entryTime: "",
    exitTime: "",
  });
  assert.equal(missingEntry.valid, false);

  // Allows empty times for Absent / Excused
  const absentOk = validateCustomAttendanceTimes({
    date: "2026-12-01",
    status: "Absent",
    entryTime: "",
    exitTime: "",
  });
  assert.equal(absentOk.valid, true);
  assert.equal(absentOk.entryTimestamp, undefined);
  assert.equal(absentOk.exitTimestamp, undefined);
});

test("Class Routine Policy: Class 1–5 allows As per required or Specific Subject, while Class 6+ strictly requires Subject-Wise", () => {
  // Primary classes (1–5) in English, Bangla, and Roman numerals
  for (const label of [
    "Class 1",
    "Class 2",
    "Class 3",
    "Class 4",
    "Class 5",
    "Class 5 (Morning)",
    "Grade 3",
    "4",
    "Class IV",
    "ক্লাস ১",
    "ক্লাস ৫",
    "পঞ্চম শ্রেণি",
  ]) {
    assert.equal(
      isPrimaryClassLevel(label),
      true,
      `Expected primary=true for "${label}"`,
    );
  }

  // Class 6 and above must strictly NOT be treated as primary
  for (const label of [
    "Class 6",
    "Class 7",
    "Class 8",
    "Class 9",
    "Class 10",
    "Class 11",
    "Class 12",
    "Class VI",
    "SSC 2026",
    "HSC 1st Year",
    "ক্লাস ৬",
    "ক্লাস ১০",
  ]) {
    assert.equal(
      isPrimaryClassLevel(label),
      false,
      `Expected primary=false for "${label}"`,
    );
  }

  // Class 4 with AS_PER_REQUIRED succeeds without a subjectId
  const c4Combined = validateRoutineSubjectSelection({
    className: "Class 4",
    subjectMode: "AS_PER_REQUIRED",
    subjectId: "",
  });
  assert.equal(c4Combined.valid, true);
  assert.equal(c4Combined.effectiveMode, "AS_PER_REQUIRED");

  // Class 4 with specific subject also succeeds
  const c4Specific = validateRoutineSubjectSelection({
    className: "Class 4",
    subjectMode: "SUBJECT_WISE",
    subjectId: "SUB-ENG",
  });
  assert.equal(c4Specific.valid, true);
  assert.equal(c4Specific.effectiveMode, "SUBJECT_WISE");

  // Class 6 and Class 10 strictly reject AS_PER_REQUIRED
  const c6Combined = validateRoutineSubjectSelection({
    className: "Class 6",
    subjectMode: "AS_PER_REQUIRED",
    subjectId: "",
  });
  assert.equal(c6Combined.valid, false);

  const c10Combined = validateRoutineSubjectSelection({
    className: "Class 10",
    subjectMode: "AS_PER_REQUIRED",
    subjectId: "",
  });
  assert.equal(c10Combined.valid, false);

  // Class 10 SUBJECT_WISE without subjectId is rejected; with subjectId succeeds
  assert.equal(
    validateRoutineSubjectSelection({
      className: "Class 10",
      subjectMode: "SUBJECT_WISE",
      subjectId: "",
    }).valid,
    false,
  );
  assert.equal(
    validateRoutineSubjectSelection({
      className: "Class 10",
      subjectMode: "SUBJECT_WISE",
      subjectId: "SUB-PHY",
    }).valid,
    true,
  );

  // Subject label formatting
  const subjectMap = new Map([
    ["SUB-PHY", { name: "Physics", code: "PHY-C10" }],
  ]);
  assert.equal(
    formatRoutineSubjectLabel(
      { subjectMode: "AS_PER_REQUIRED", subjectId: "" },
      subjectMap,
    ),
    "As per required",
  );
  assert.equal(
    formatRoutineSubjectLabel(
      { subjectMode: "SUBJECT_WISE", subjectId: "SUB-PHY" },
      subjectMap,
    ),
    "Physics (PHY-C10)",
  );
});

test("Class Routine Merged / Substitute Classes: Permits same-teacher merges while catching batch double-booking & different-teacher room conflicts", () => {
  const existing: ClassRoutineSlot[] = [
    {
      slotId: "RTN-001",
      batchId: "BAT-001",
      className: "Class 9",
      subjectMode: "SUBJECT_WISE",
      subjectId: "SUB-MTH",
      teacherId: "MIE-T001",
      dayOfWeek: "Saturday",
      startTime: "16:00",
      endTime: "17:00",
      room: "Room 201",
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    },
  ];

  // 1. Without merge flag, same teacher overlapping on another batch triggers TEACHER_OVERLAP & ROOM_OVERLAP
  const unmerged = detectRoutineConflicts(
    {
      batchId: "BAT-002",
      teacherId: "MIE-T001",
      dayOfWeek: "Saturday",
      startTime: "16:00",
      endTime: "17:00",
      room: "Room 201",
      isMergedClass: false,
    },
    existing,
  );
  assert.ok(unmerged.some((c) => c.type === "TEACHER_OVERLAP"));
  assert.ok(unmerged.some((c) => c.type === "ROOM_OVERLAP"));

  // 2. With isMergedClass: true, the SAME teacher merging BAT-002 in Room 201 produces ZERO conflicts
  const mergedSameTeacher = detectRoutineConflicts(
    {
      batchId: "BAT-002",
      teacherId: "MIE-T001",
      dayOfWeek: "Saturday",
      startTime: "16:00",
      endTime: "17:00",
      room: "Room 201",
      isMergedClass: true,
    },
    existing,
  );
  assert.equal(mergedSameTeacher.length, 0);

  // 3. Different teacher trying to use Room 201 at the same time STILL triggers ROOM_OVERLAP even if merged
  const diffTeacherRoom = detectRoutineConflicts(
    {
      batchId: "BAT-003",
      teacherId: "MIE-T002",
      dayOfWeek: "Saturday",
      startTime: "16:00",
      endTime: "17:00",
      room: "Room 201",
      isMergedClass: true,
    },
    existing,
  );
  assert.equal(
    diffTeacherRoom.some((c) => c.type === "ROOM_OVERLAP"),
    true,
  );
  assert.equal(
    diffTeacherRoom.some((c) => c.type === "TEACHER_OVERLAP"),
    false,
  );

  // 4. Including an already-scheduled batch in mergedBatchIds triggers BATCH_OVERLAP
  const duplicateMergedBatch = detectRoutineConflicts(
    {
      batchId: "BAT-002",
      mergedBatchIds: ["BAT-001"],
      teacherId: "MIE-T001",
      dayOfWeek: "Saturday",
      startTime: "16:00",
      endTime: "17:00",
      room: "Room 201",
      isMergedClass: true,
    },
    existing,
  );
  assert.equal(
    duplicateMergedBatch.some((c) => c.type === "BATCH_OVERLAP"),
    true,
  );

  // 5. Filter matching recognizes mergedBatchIds, mergedClassNames, and substituteForTeacherId
  const mergedSlot: ClassRoutineSlot = {
    slotId: "RTN-002",
    batchId: "BAT-002",
    className: "Class 8",
    subjectMode: "SUBJECT_WISE",
    subjectId: "SUB-SCI",
    teacherId: "MIE-T001",
    substituteForTeacherId: "MIE-T003",
    isMergedClass: true,
    mergedBatchIds: ["BAT-004"],
    mergedClassNames: ["Class 7"],
    dayOfWeek: "Sunday",
    startTime: "15:00",
    endTime: "16:00",
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
  };
  assert.equal(
    doesSlotMatchFilters(mergedSlot, { batchFilter: "BAT-004" }),
    true,
  );
  assert.equal(
    doesSlotMatchFilters(mergedSlot, { classFilter: "Class 7" }),
    true,
  );
  assert.equal(
    doesSlotMatchFilters(mergedSlot, { teacherFilter: "MIE-T003" }),
    true,
  );
  assert.equal(
    doesSlotMatchFilters(mergedSlot, { batchFilter: "BAT-999" }),
    false,
  );
});

test("Dual-Phase Academic Year Billing: 2026 Postpaid (next month 1st–10th, fine from 11th) & Auto-Switch Jan 2027+ Same-Month (5th–15th, fine from 16th)", () => {
  // 1. November 2026 -> Postpaid window Dec 1–10, 2026; late fine starts Dec 11, 2026
  const nov2026 = resolveBillingSchedule(2026, 11);
  assert.equal(nov2026.mode, "POSTPAID_NEXT_MONTH");
  assert.equal(nov2026.paymentWindowStart, "2026-12-01");
  assert.equal(nov2026.dueDate, "2026-12-10");
  assert.equal(nov2026.firstLateDate, "2026-12-11");
  assert.equal(nov2026.fineCycleEndDate, "2026-12-31");

  // Nov 2026 unpaid on Nov 30 -> NOT overdue yet, 0 fine
  const nov30Check = calculateMonthlyFineAndStatus({
    billingYear: 2026,
    billingMonth: 11,
    netPrincipal: 2000,
    paidPrincipal: 0,
    evaluationDateDhaka: "2026-11-30",
    applicationSubmitted: false,
    applicationStatus: "Not Submitted",
    fineExemptionStatus: "Not Applicable",
    approvedExemptionAmount: 0,
  });
  assert.equal(nov30Check.billingMode, "POSTPAID_NEXT_MONTH");
  assert.equal(nov30Check.chargeableLateDays, 0);
  assert.equal(nov30Check.originalFine, 0);
  assert.equal(nov30Check.paymentStatus, "Unpaid");

  // Nov 2026 paid on Dec 10 (last day of postpaid window) -> 0 fine, Paid
  const dec10Paid = calculateMonthlyFineAndStatus({
    billingYear: 2026,
    billingMonth: 11,
    netPrincipal: 2000,
    paidPrincipal: 2000,
    evaluationDateDhaka: "2026-12-20",
    principalCompletedDateDhaka: "2026-12-10",
    applicationSubmitted: false,
    applicationStatus: "Not Submitted",
    fineExemptionStatus: "Not Applicable",
    approvedExemptionAmount: 0,
  });
  assert.equal(dec10Paid.chargeableLateDays, 0);
  assert.equal(dec10Paid.finalFine, 0);
  assert.equal(dec10Paid.paymentStatus, "Paid");

  // Nov 2026 paid on Dec 11 -> 1 late day (৳50)
  const dec11Paid = calculateMonthlyFineAndStatus({
    billingYear: 2026,
    billingMonth: 11,
    netPrincipal: 2000,
    paidPrincipal: 2000,
    evaluationDateDhaka: "2026-12-20",
    principalCompletedDateDhaka: "2026-12-11",
    applicationSubmitted: false,
    applicationStatus: "Not Submitted",
    fineExemptionStatus: "Not Applicable",
    approvedExemptionAmount: 0,
  });
  assert.equal(dec11Paid.chargeableLateDays, 1);
  assert.equal(dec11Paid.finalFine, 50);

  // Nov 2026 unpaid on Dec 15 -> 5 late days (Dec 11..15) = ৳250, Overdue
  const dec15Overdue = calculateMonthlyFineAndStatus({
    billingYear: 2026,
    billingMonth: 11,
    netPrincipal: 2000,
    paidPrincipal: 0,
    evaluationDateDhaka: "2026-12-15",
    applicationSubmitted: false,
    applicationStatus: "Not Submitted",
    fineExemptionStatus: "Not Applicable",
    approvedExemptionAmount: 0,
  });
  assert.equal(dec15Overdue.chargeableLateDays, 5);
  assert.equal(dec15Overdue.finalFine, 250);
  assert.equal(dec15Overdue.paymentStatus, "Overdue");

  // 2. December 2026 -> Cross-year postpaid rollover: Jan 1–10, 2027, fine from Jan 11, 2027
  const dec2026 = resolveBillingSchedule(2026, 12);
  assert.equal(dec2026.mode, "POSTPAID_NEXT_MONTH");
  assert.equal(dec2026.paymentWindowStart, "2027-01-01");
  assert.equal(dec2026.dueDate, "2027-01-10");
  assert.equal(dec2026.firstLateDate, "2027-01-11");

  const dec2026Late = calculateMonthlyFineAndStatus({
    billingYear: 2026,
    billingMonth: 12,
    netPrincipal: 2000,
    paidPrincipal: 0,
    evaluationDateDhaka: "2027-01-13",
    applicationSubmitted: false,
    applicationStatus: "Not Submitted",
    fineExemptionStatus: "Not Applicable",
    approvedExemptionAmount: 0,
  });
  assert.equal(dec2026Late.chargeableLateDays, 3); // Jan 11, 12, 13
  assert.equal(dec2026Late.finalFine, 150);

  // 3. January 2027 -> Automatically transitions to Same-Month 5th–15th, fine from 16th!
  const jan2027 = resolveBillingSchedule(2027, 1);
  assert.equal(jan2027.mode, "PREPAID_SAME_MONTH");
  assert.equal(jan2027.paymentWindowStart, "2027-01-05");
  assert.equal(jan2027.dueDate, "2027-01-15");
  assert.equal(jan2027.firstLateDate, "2027-01-16");

  const jan2027OnTime = calculateMonthlyFineAndStatus({
    billingYear: 2027,
    billingMonth: 1,
    netPrincipal: 2000,
    paidPrincipal: 2000,
    evaluationDateDhaka: "2027-01-20",
    principalCompletedDateDhaka: "2027-01-15",
    applicationSubmitted: false,
    applicationStatus: "Not Submitted",
    fineExemptionStatus: "Not Applicable",
    approvedExemptionAmount: 0,
  });
  assert.equal(jan2027OnTime.billingMode, "PREPAID_SAME_MONTH");
  assert.equal(jan2027OnTime.chargeableLateDays, 0);
  assert.equal(jan2027OnTime.finalFine, 0);

  const jan2027Late = calculateMonthlyFineAndStatus({
    billingYear: 2027,
    billingMonth: 1,
    netPrincipal: 2000,
    paidPrincipal: 0,
    evaluationDateDhaka: "2027-01-18",
    applicationSubmitted: false,
    applicationStatus: "Not Submitted",
    fineExemptionStatus: "Not Applicable",
    approvedExemptionAmount: 0,
  });
  assert.equal(jan2027Late.chargeableLateDays, 3); // Jan 16, 17, 18
  assert.equal(jan2027Late.finalFine, 150);
  assert.equal(jan2027Late.paymentStatus, "Overdue");

  // 4. Active policy summary switches automatically on 2027-01-01
  assert.equal(
    getActiveBillingPolicySummary("2026-11-30").mode,
    "POSTPAID_NEXT_MONTH",
  );
  assert.equal(
    getActiveBillingPolicySummary("2026-12-31").mode,
    "POSTPAID_NEXT_MONTH",
  );
  assert.equal(
    getActiveBillingPolicySummary("2027-01-01").mode,
    "PREPAID_SAME_MONTH",
  );
});
