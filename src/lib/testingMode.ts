import crypto from 'node:crypto';
import type { MmsDatabaseSchema } from '../../server/repositories/mmsRepository';
import { getDhakaDateString, resolveBillingSchedule } from './businessRules';

export const DEMO_SUFFIX = '_Demo';

/**
 * Appends "_Demo" cleanly to any user-facing entity name without duplicating
 * existing "_Demo" or "(Demo)" suffixes.
 */
export function appendDemoSuffix(value: string | undefined | null): string {
  const raw = (value ?? '').trim();
  if (!raw) return raw;
  const cleaned = raw
    .replace(/\s*\(Demo\)\s*$/i, '')
    .replace(/_Demo$/i, '')
    .trim();
  if (!cleaned) return DEMO_SUFFIX;
  return `${cleaned}${DEMO_SUFFIX}`;
}

function appendDemoSuffixIfPresent(value: string | undefined): string | undefined {
  if (!value || !value.trim()) return value;
  return appendDemoSuffix(value);
}

/**
 * Deep-clones the live institutional database into an isolated Testing Mode sandbox.
 * - Live database is NEVER mutated.
 * - Every primary record receives the "_Demo" suffix so Super Admin can immediately tell
 *   they are viewing Testing Mode data cloned from their real records.
 * - Relational IDs (studentId, teacherId, batchId, courseId, subjectId, obligationId, etc.)
 *   are preserved intact so QR scanning, payments, routines, leaderboards, and student portal
 *   work identically to production.
 * - If the live database is currently empty (e.g., right after clearing initial demo data),
 *   populates a compact realistic "_Demo" starter set so every feature remains immediately testable.
 */
export function cloneDatabaseForTestingMode(
  liveDb: MmsDatabaseSchema,
  activatedAtIso: string = new Date().toISOString()
): MmsDatabaseSchema {
  const cloned = JSON.parse(JSON.stringify(liveDb)) as MmsDatabaseSchema;

  // Tag primary institutional entities with "_Demo"
  cloned.students = cloned.students.map((s) => ({
    ...s,
    fullName: appendDemoSuffix(s.fullName),
    guardianName: appendDemoSuffix(s.guardianName),
  }));

  cloned.teachers = cloned.teachers.map((t) => ({
    ...t,
    fullName: appendDemoSuffix(t.fullName),
  }));

  cloned.staff = cloned.staff.map((st) => ({
    ...st,
    fullName: appendDemoSuffix(st.fullName),
  }));

  cloned.courses = cloned.courses.map((c) => ({
    ...c,
    name: appendDemoSuffix(c.name),
  }));

  cloned.subjects = cloned.subjects.map((sub) => ({
    ...sub,
    name: appendDemoSuffix(sub.name),
  }));

  cloned.batches = cloned.batches.map((b) => ({
    ...b,
    name: appendDemoSuffix(b.name),
  }));

  cloned.academicSessions = cloned.academicSessions.map((ses) => ({
    ...ses,
    name: appendDemoSuffix(ses.name),
  }));

  cloned.feeStructures = cloned.feeStructures.map((fs) => ({
    ...fs,
    name: appendDemoSuffix(fs.name),
  }));

  cloned.exams = (cloned.exams || []).map((ex) => ({
    ...ex,
    title: appendDemoSuffix(ex.title),
  }));

  cloned.attendanceSessions = (cloned.attendanceSessions || []).map((att) => ({
    ...att,
    personName: appendDemoSuffix(att.personName),
  }));

  cloned.charityLedger = (cloned.charityLedger || []).map((entry) => ({
    ...entry,
    beneficiary: appendDemoSuffixIfPresent(entry.beneficiary),
  }));

  cloned.expenses = (cloned.expenses || []).map((exp) => ({
    ...exp,
    title: appendDemoSuffix(exp.title),
  }));

  cloned.admissionInquiries = (cloned.admissionInquiries || []).map((inq) => ({
    ...inq,
    studentName: appendDemoSuffix(inq.studentName),
  }));

  if (cloned.websiteSettings && Array.isArray(cloned.websiteSettings.offers)) {
    cloned.websiteSettings = {
      ...cloned.websiteSettings,
      offers: cloned.websiteSettings.offers.map((o) => ({
        ...o,
        titleEn: appendDemoSuffix(o.titleEn),
        titleBn: appendDemoSuffix(o.titleBn),
      })),
    };
  }

  // If the live database has no students yet (brand-new production after Go-Live reset),
  // seed compact "_Demo" starter records so Super Admin can test every module right away.
  if (cloned.students.length === 0) {
    seedMinimalSandboxEntities(cloned, activatedAtIso);
  }

  cloned.systemSettings = {
    ...cloned.systemSettings,
    institutionNameEn: appendDemoSuffix(cloned.systemSettings.institutionNameEn),
    institutionNameBn: appendDemoSuffix(cloned.systemSettings.institutionNameBn),
    demoMode: false,
    testingModeEnabled: true,
    testingModeActivatedAt: activatedAtIso,
  };

  return cloned;
}

function seedMinimalSandboxEntities(db: MmsDatabaseSchema, nowIso: string): void {
  const todayDhaka = getDhakaDateString();
  const [yStr, mStr] = todayDhaka.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const month = Number(mStr) || new Date().getMonth() + 1;
  const sessionId = db.academicSessions[0]?.sessionId || `SES-${year}`;

  if (db.academicSessions.length === 0) {
    db.academicSessions.push({
      sessionId,
      name: `Academic Session ${year}_Demo`,
      startDate: `${year}-01-01`,
      endDate: `${year}-12-31`,
      isCurrent: true,
      status: 'Active',
    });
  }

  if (db.subjects.length === 0) {
    db.subjects.push(
      {
        subjectId: 'SUB-001',
        code: 'MATH',
        name: 'General Mathematics_Demo',
        className: 'Class 10',
        category: 'Core Science',
        academicLevels: ['Class 10'],
        courseIds: ['CRS-001'],
        defaultSubjectFee: 1000,
        status: 'Active',
      },
      {
        subjectId: 'SUB-002',
        code: 'PHY',
        name: 'Physics_Demo',
        className: 'Class 10',
        category: 'Core Science',
        academicLevels: ['Class 10'],
        courseIds: ['CRS-001'],
        defaultSubjectFee: 1000,
        status: 'Active',
      }
    );
  }

  if (db.courses.length === 0) {
    db.courses.push({
      courseId: 'CRS-001',
      name: 'SSC Science Foundation_Demo',
      category: 'Class 9–10',
      academicLevel: 'Secondary',
      defaultFee: 2500,
      subjectIds: db.subjects.slice(0, 2).map((s) => s.subjectId),
      teacherIds: ['MIE-T001'],
      description: 'Sandbox testing course',
      status: 'Active',
      createdAt: nowIso,
    });
  }

  if (db.teachers.length === 0) {
    db.teachers.push({
      internalId: 'tch-sandbox-001',
      teacherId: 'MIE-T001',
      fullName: 'Mahmudul Hasan_Demo',
      phone: '01700001001',
      whatsapp: '01700001001',
      email: 'teacher.demo@mentorium.local',
      qualification: 'M.Sc in Physics',
      specialization: 'Physics & Mathematics',
      subjectIds: db.subjects.slice(0, 2).map((s) => s.subjectId),
      courseIds: [db.courses[0].courseId],
      batchIds: ['BAT-001'],
      joiningDate: `${year}-01-01`,
      status: 'Active',
      compensationCategory: 'REVENUE_SHARING',
      fixedSalary: 0,
      revenueSharePercent: 66,
      mentoriumSharePercent: 33,
      charitySharePercent: 1,
      effectiveDate: `${year}-01-01`,
      qrTokenId: 'QRT-T001',
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    db.qrTokens.push({
      qrTokenId: 'QRT-T001',
      tokenValue: `MIEQR-T-${crypto.randomBytes(12).toString('hex')}`,
      personId: 'MIE-T001',
      personType: 'TEACHER',
      status: 'Active',
      issuedAt: nowIso,
      issuedBy: 'TESTING_MODE',
    });
    db.idCounters.teacher = Math.max(db.idCounters.teacher, 1);
  }

  const batchId = db.batches[0]?.batchId || 'BAT-001';
  if (db.batches.length === 0) {
    db.batches.push({
      batchId,
      name: 'Class 10 Morning Science_Demo',
      category: 'Regular Batch',
      sessionId,
      courseId: db.courses[0].courseId,
      className: 'Class 10',
      subjectIds: db.subjects.slice(0, 2).map((s) => s.subjectId),
      teacherIds: [db.teachers[0].teacherId],
      schedule: 'Sat, Mon, Wed · 04:00 PM – 05:30 PM',
      startDate: `${year}-01-01`,
      feeType: 'BATCH_BASED',
      monthlyFee: 2500,
      visibility: 'PUBLIC',
      revenueSharingEnabled: true,
      revenueTeacherId: db.teachers[0].teacherId,
      status: 'Active',
      createdAt: nowIso,
    });
  }

  const starterStudents = [
    { id: 'MIE-S001', name: 'Arafat Rahman_Demo', guardian: 'Mizanur Rahman_Demo', phone: '01700000001' },
    { id: 'MIE-S002', name: 'Tasnim Tabassum_Demo', guardian: 'Salma Begum_Demo', phone: '01700000002' },
  ];

  const schedule = resolveBillingSchedule(year, month, {
    transitionYear: db.systemSettings.prepaidTransitionYear ?? 2027,
  });

  starterStudents.forEach((item, idx) => {
    const qrTokenId = `QRT-S00${idx + 1}`;
    db.students.push({
      internalId: `std-sandbox-00${idx + 1}`,
      studentId: item.id,
      fullName: item.name,
      dateOfBirth: '2010-05-15',
      gender: idx === 0 ? 'Male' : 'Female',
      presentAddress: 'Dhanmondi, Dhaka',
      institution: 'Dhaka Model School',
      academicLevel: 'Secondary',
      currentClass: 'Class 10',
      sessionId,
      academicGroup: 'Science',
      courseIds: [db.courses[0].courseId],
      subjectIds: db.subjects.slice(0, 2).map((s) => s.subjectId),
      batchIds: [batchId],
      guardianName: item.guardian,
      guardianRelationship: 'Guardian',
      guardianPhone: item.phone,
      guardianWhatsapp: item.phone,
      admissionDate: `${year}-${String(month).padStart(2, '0')}-01`,
      status: 'Active',
      monthlyFeeOverride: 2500,
      discountType: 'NONE',
      discountValue: 0,
      waiverAmount: 0,
      qrTokenId,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    db.enrollments.push({
      enrollmentId: `ENR-00${idx + 1}`,
      studentId: item.id,
      batchId,
      sessionId,
      enrolledAt: `${year}-${String(month).padStart(2, '0')}-01`,
      status: 'Active',
    });

    db.qrTokens.push({
      qrTokenId,
      tokenValue: `MIEQR-S-${crypto.randomBytes(12).toString('hex')}`,
      personId: item.id,
      personType: 'STUDENT',
      status: 'Active',
      issuedAt: nowIso,
      issuedBy: 'TESTING_MODE',
    });

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(crypto.randomBytes(12).toString('hex'), salt, 64).toString('hex');
    db.studentAccounts.push({
      studentId: item.id,
      passwordHash: hash,
      passwordSalt: salt,
      status: 'Active',
      mustChangePassword: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    db.idCounters.obligation += 1;
    db.feeObligations.push({
      obligationId: `OBL-${String(db.idCounters.obligation).padStart(3, '0')}`,
      studentId: item.id,
      batchId,
      billingMonth: month,
      billingYear: year,
      principalAmount: 2500,
      discountAmount: 0,
      waiverAmount: 0,
      netPrincipal: 2500,
      paidPrincipal: 0,
      paidFine: 0,
      outstandingPrincipal: 2500,
      paymentWindowStart: schedule.paymentWindowStart,
      dueDate: schedule.dueDate,
      chargeableLateDays: 0,
      originalFine: 0,
      approvedExemption: 0,
      finalFine: 0,
      fineProvisional: false,
      totalOutstanding: 2500,
      paymentStatus: 'Unpaid',
      applicationSubmitted: false,
      applicationStatus: 'Not Submitted',
      fineExemptionStatus: 'Not Applicable',
      lastFineCalculatedDate: todayDhaka,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  });

  db.idCounters.student = Math.max(db.idCounters.student, starterStudents.length);
}
