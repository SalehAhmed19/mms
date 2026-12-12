import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPublicWebsitePayload,
  buildSafeTelHref,
  buildSafeWhatsappHref,
  DEFAULT_WEBSITE_SETTINGS,
  normalizeWebsiteSettings,
  shouldAcceptRemoteSnapshot,
  validateAdmissionInquiryInput,
} from '../src/lib/publicWebsite';
import type { Batch, Course, Subject } from '../src/types/mms';

const SAMPLE_SUBJECTS: Subject[] = [
  {
    subjectId: 'SUB-001',
    code: 'PHY',
    name: 'Physics',
    category: 'Core Science',
    academicLevels: ['Class 10'],
    courseIds: ['CRS-001'],
    defaultSubjectFee: 1200,
    status: 'Active',
  },
  {
    subjectId: 'SUB-002',
    code: 'MATH',
    name: 'General Mathematics',
    category: 'Core Science',
    academicLevels: ['Class 10'],
    courseIds: ['CRS-001'],
    defaultSubjectFee: 1000,
    status: 'Active',
  },
];

const SAMPLE_COURSES: Course[] = [
  {
    courseId: 'CRS-001',
    name: 'Class 9-10 Science Comprehensive',
    category: 'Class 9-10',
    academicLevel: 'Secondary',
    defaultFee: 2500,
    subjectIds: ['SUB-001', 'SUB-002'],
    teacherIds: ['MIE-T001'],
    description: 'Board-aligned science track',
    status: 'Active',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    courseId: 'CRS-002',
    name: 'Archived Legacy Course',
    category: 'Archive',
    academicLevel: 'Secondary',
    defaultFee: 1900,
    subjectIds: ['SUB-001'],
    status: 'Inactive',
    createdAt: '2025-01-01T00:00:00.000Z',
  },
];

const SAMPLE_BATCHES: Batch[] = [
  {
    batchId: 'BAT-001',
    name: 'SSC Morning Science A',
    category: 'Regular Batch',
    sessionId: 'SES-2026',
    courseId: 'CRS-001',
    className: 'Class 10',
    subjectIds: ['SUB-001', 'SUB-002'],
    subjectConfigs: [
      { subjectId: 'SUB-001', teacherId: 'MIE-T001', monthlyFee: 1200 },
      { subjectId: 'SUB-002', teacherId: 'MIE-T001', monthlyFee: 1300 },
    ],
    teacherIds: ['MIE-T001'],
    schedule: 'Sun, Tue, Thu · 08:00 AM – 10:00 AM',
    startDate: '2026-01-10',
    feeType: 'BATCH_BASED',
    monthlyFee: 2500,
    visibility: 'PUBLIC',
    revenueSharingEnabled: true,
    revenueTeacherId: 'MIE-T001',
    customRevenueShareEnabled: true,
    teacherSharePercent: 70,
    mentoriumSharePercent: 29,
    charitySharePercent: 1,
    status: 'Active',
    createdAt: '2026-01-05T00:00:00.000Z',
  },
  {
    batchId: 'BAT-002',
    name: 'Executive Private Mentorship',
    category: 'Private Batch',
    sessionId: 'SES-2026',
    courseId: 'CRS-001',
    className: 'Class 10',
    subjectIds: ['SUB-001'],
    teacherIds: ['MIE-T001'],
    schedule: 'Fri, Sat · 07:00 PM',
    startDate: '2026-02-01',
    feeType: 'CUSTOM',
    monthlyFee: 4500,
    visibility: 'PRIVATE',
    revenueSharingEnabled: true,
    revenueTeacherId: 'MIE-T001',
    status: 'Active',
    createdAt: '2026-01-10T00:00:00.000Z',
  },
  {
    batchId: 'BAT-003',
    name: 'Completed 2025 Batch',
    category: 'Regular Batch',
    sessionId: 'SES-2025',
    courseId: 'CRS-001',
    className: 'Class 10',
    subjectIds: ['SUB-001'],
    teacherIds: ['MIE-T001'],
    schedule: 'Sat · 10:00 AM',
    startDate: '2025-01-10',
    feeType: 'BATCH_BASED',
    monthlyFee: 2000,
    visibility: 'PUBLIC',
    revenueSharingEnabled: false,
    status: 'Completed',
    createdAt: '2025-01-01T00:00:00.000Z',
  },
];

test('buildPublicWebsitePayload strictly strips fees, revenue splits, PRIVATE batches, and Inactive records', () => {
  const payload = buildPublicWebsitePayload({
    systemSettings: {
      institutionNameEn: 'Mentorium: Institute of Excellence',
      institutionNameBn: 'মেন্টোরিয়াম: ইনস্টিটিউট অফ এক্সিলেন্স',
      testingModeEnabled: false,
      demoMode: true,
    },
    websiteSettings: {
      ...DEFAULT_WEBSITE_SETTINGS,
      offers: [
        ...DEFAULT_WEBSITE_SETTINGS.offers,
        {
          offerId: 'OFR-HIDDEN',
          titleEn: 'Hidden Internal Promo',
          titleBn: 'লুকানো অফার',
          descriptionEn: 'Should not appear',
          descriptionBn: 'দেখাবে না',
          active: false,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    },
    courses: SAMPLE_COURSES,
    batches: SAMPLE_BATCHES,
    subjects: SAMPLE_SUBJECTS,
  });

  // Only Active courses included
  assert.equal(payload.courses.length, 1);
  assert.equal(payload.courses[0].courseId, 'CRS-001');
  assert.deepEqual(payload.courses[0].subjectNames, ['Physics', 'General Mathematics']);
  assert.equal(payload.courses[0].activeBatchCount, 1);

  // Only Active + PUBLIC batches included (PRIVATE and Completed excluded)
  assert.equal(payload.batches.length, 1);
  assert.equal(payload.batches[0].batchId, 'BAT-001');
  assert.equal(payload.batches[0].courseName, 'Class 9-10 Science Comprehensive');

  // Only active offers included
  assert.equal(payload.website.offers.some((o) => o.offerId === 'OFR-HIDDEN'), false);

  // ZERO fee, revenue share, or teacher ID leakage anywhere in serialized JSON
  const serialized = JSON.stringify(payload);
  assert.equal(serialized.includes('monthlyFee'), false);
  assert.equal(serialized.includes('defaultFee'), false);
  assert.equal(serialized.includes('defaultSubjectFee'), false);
  assert.equal(serialized.includes('subjectConfigs'), false);
  assert.equal(serialized.includes('revenueTeacherId'), false);
  assert.equal(serialized.includes('teacherSharePercent'), false);
  assert.equal(serialized.includes('MIE-T001'), false);
  assert.equal(serialized.includes('2500'), false);
  assert.equal(serialized.includes('4500'), false);
  assert.equal(serialized.includes('Executive Private Mentorship'), false);
});

test('buildSafeTelHref and buildSafeWhatsappHref sanitize phone inputs safely', () => {
  assert.equal(buildSafeTelHref('01711-223344'), 'tel:01711223344');
  assert.equal(buildSafeTelHref('+880 1711-223344'), 'tel:+8801711223344');
  assert.equal(buildSafeTelHref('javascript:alert(1)'), 'tel:1');

  const wa = buildSafeWhatsappHref('01711-223344', 'Fee details for Class 10');
  assert.ok(wa.startsWith('https://wa.me/8801711223344?text='));
  assert.ok(wa.includes('Fee%20details%20for%20Class%2010'));

  assert.equal(buildSafeWhatsappHref('', 'hello'), '#contact');
});

test('validateAdmissionInquiryInput enforces required fields, phone format, and honeypot rejection', () => {
  const valid = validateAdmissionInquiryInput({
    studentName: '  Ariful Islam  ',
    studentClass: 'Class 10',
    phone: '01712-345678',
    courseInterest: 'Class 9-10 Science Comprehensive',
    message: 'Need morning batch timings',
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.sanitized?.studentName, 'Ariful Islam');

  const invalidPhone = validateAdmissionInquiryInput({
    studentName: 'Ariful Islam',
    studentClass: 'Class 10',
    phone: '12345',
  });
  assert.equal(invalidPhone.valid, false);

  const spam = validateAdmissionInquiryInput({
    studentName: 'Bot Name',
    studentClass: 'Class 10',
    phone: '01712345678',
    companyTrap: 'spam-bot.example',
  });
  assert.equal(spam.valid, false);
  assert.equal(spam.spamDetected, true);
});

test('live production mode omits fake demo offers and preserves legacy active batches missing visibility', () => {
  const legacyBatch = {
    ...SAMPLE_BATCHES[0],
    batchId: 'BAT-LEGACY',
    name: 'Class 8 Batch 1',
    visibility: undefined as unknown as 'PUBLIC',
  };
  const payload = buildPublicWebsitePayload({
    systemSettings: {
      institutionNameEn: 'Mentorium: Institute of Excellence',
      institutionNameBn: 'মেন্টোরিয়াম: ইনস্টিটিউট অফ এক্সিলেন্স',
      testingModeEnabled: false,
      demoMode: false,
    },
    websiteSettings: undefined,
    courses: SAMPLE_COURSES,
    batches: [legacyBatch, SAMPLE_BATCHES[1]], // legacy active + PRIVATE batch
    subjects: SAMPLE_SUBJECTS,
  });

  // Real DB without configured offers must NOT fabricate default demo offers
  assert.equal(payload.website.offers.length, 0);
  // Legacy batch without visibility is safely published; PRIVATE batch stays blocked
  assert.equal(payload.batches.length, 1);
  assert.equal(payload.batches[0].batchId, 'BAT-LEGACY');
  assert.equal(payload.batches[0].name, 'Class 8 Batch 1');
});

test('DEFAULT_WEBSITE_SETTINGS uses official Mentorium contact info and upgrades legacy placeholders while preserving custom updates', () => {
  assert.equal(DEFAULT_WEBSITE_SETTINGS.helplinePhone, '01410-419239');
  assert.equal(DEFAULT_WEBSITE_SETTINGS.whatsappNumber, '01410-419239');
  assert.equal(DEFAULT_WEBSITE_SETTINGS.email, 'hello.mentorium@gmail.com');

  const migrated = normalizeWebsiteSettings({
    helplinePhone: '01700-000000',
    whatsappNumber: '01700-000000',
    email: 'admissions@mentorium.edu.bd',
  });
  assert.equal(migrated.helplinePhone, '01410-419239');
  assert.equal(migrated.whatsappNumber, '01410-419239');
  assert.equal(migrated.email, 'hello.mentorium@gmail.com');

  const custom = normalizeWebsiteSettings({
    helplinePhone: '01811-998877',
    whatsappNumber: '01811-998877',
    email: 'office@mentorium.org',
  });
  assert.equal(custom.helplinePhone, '01811-998877');
  const blankEmail = normalizeWebsiteSettings({
    helplinePhone: '01410-419239',
    email: '',
  });
  assert.equal(blankEmail.email, 'hello.mentorium@gmail.com');
});

test('shouldAcceptRemoteSnapshot prevents stale remote snapshots from reverting newer local phone/email saves', () => {
  // Initial cold boot with untouched local state accepts remote snapshot
  assert.equal(
    shouldAcceptRemoteSnapshot({
      hasHydratedBefore: false,
      localStateVersion: 0,
      remoteStateVersion: 5,
    }),
    true
  );

  // Older remote stateVersion must NEVER overwrite newer local writes
  assert.equal(
    shouldAcceptRemoteSnapshot({
      hasHydratedBefore: true,
      localStateVersion: 8,
      remoteStateVersion: 7,
    }),
    false
  );

  // On version tie, newer local websiteSettings.updatedAt must be preserved
  assert.equal(
    shouldAcceptRemoteSnapshot({
      hasHydratedBefore: true,
      localStateVersion: 8,
      remoteStateVersion: 8,
      localWebsiteUpdatedAt: '2026-12-02T10:05:00.000Z',
      remoteWebsiteUpdatedAt: '2026-12-02T09:00:00.000Z',
    }),
    false
  );

  // Newer remote version is accepted cleanly
  assert.equal(
    shouldAcceptRemoteSnapshot({
      hasHydratedBefore: true,
      localStateVersion: 8,
      remoteStateVersion: 9,
      localWebsiteUpdatedAt: '2026-12-02T10:05:00.000Z',
      remoteWebsiteUpdatedAt: '2026-12-02T10:10:00.000Z',
    }),
    true
  );
});


