import test from 'node:test';
import assert from 'node:assert/strict';
import type { StudentReportCard, StudentReportCardExamRow } from '../src/lib/academicReports';
import {
  buildAcademicEvaluationSummary,
  buildReportCardFilename,
  buildReportCardReference,
  computeSinglePageLayoutPlan,
  generateStudentReportCardPdfDoc,
  sanitizePdfText,
} from '../src/lib/reportCardPdf';

function makeSampleExam(index: number, overrides: Partial<StudentReportCardExamRow> = {}): StudentReportCardExamRow {
  const obtained = 42 + (index % 8);
  const total = 50;
  const pct = Number(((obtained / total) * 100).toFixed(2));
  return {
    examId: `EX-${String(index).padStart(3, '0')}`,
    title: `Weekly Assessment #${index}`,
    examType: index % 3 === 0 ? 'MODEL_TEST' : index % 2 === 0 ? 'MONTHLY' : 'WEEKLY',
    examDate: `2026-11-${String((index % 28) + 1).padStart(2, '0')}`,
    subjectName: index % 2 === 0 ? 'Mathematics (MATH-C5)' : 'English For Today (ENG-C5)',
    totalMarks: total,
    passMarks: 17,
    obtainedMarks: obtained,
    percentage: pct,
    grade: { letter: pct >= 80 ? 'A+' : 'A', gpa: pct >= 80 ? 5.0 : 4.0, passed: true },
    absent: false,
    classRank: 1,
    totalParticipants: 4,
    remarks: index === 1 ? 'Strong analytical presentation' : undefined,
    ...overrides,
  };
}

function makeSampleReportCard(examCount = 2, subjectCount?: number): StudentReportCard {
  const exams: StudentReportCardExamRow[] = Array.from({ length: examCount }, (_, i) => makeSampleExam(i + 1));
  const totalObtained = exams.reduce((s, e) => s + (e.absent ? 0 : e.obtainedMarks), 0);
  const totalMax = exams.reduce((s, e) => s + (e.absent ? 0 : e.totalMarks), 0);
  const overallPercentage = totalMax > 0 ? Number(((totalObtained / totalMax) * 100).toFixed(2)) : 0;

  const subjectNames = [
    'Bangladesh & Global Studies (BGS-C5)',
    'English (ENG-C5)',
    'General Mathematics (MATH-C5)',
    'General Science (SCI-C5)',
    'Bangla 1st & 2nd Paper (BAN-C5)',
    'ICT & Digital Studies (ICT-C5)',
    'Physics Foundation (PHY-C9)',
    'Chemistry Foundation (CHEM-C9)',
    'Higher Mathematics (HMATH-C9)',
    'Biology (BIO-C9)',
  ];
  const effectiveSubjects = subjectCount ?? (examCount > 0 ? 2 : 0);

  return {
    studentId: 'MIE-S013',
    fullName: 'Falguni Mohonto',
    currentClass: 'Class 5',
    academicGroup: 'General',
    institution: 'Dhaka Residential Model School',
    periodLabel: 'All Assessments',
    exams,
    byExamType: {
      WEEKLY: {
        count: exams.filter((e) => e.examType === 'WEEKLY').length,
        totalObtained: 59,
        totalMax: 80,
        averagePercentage: 73.75,
        firstPlaces: 2,
      },
      MONTHLY: {
        count: exams.filter((e) => e.examType === 'MONTHLY').length,
        totalObtained: 44,
        totalMax: 50,
        averagePercentage: 88,
        firstPlaces: 1,
      },
      MODEL_TEST: {
        count: exams.filter((e) => e.examType === 'MODEL_TEST').length,
        totalObtained: 45,
        totalMax: 50,
        averagePercentage: 90,
        firstPlaces: 1,
      },
    },
    subjectAverages: Array.from({ length: effectiveSubjects }, (_, idx) => ({
      subjectName: subjectNames[idx % subjectNames.length],
      examsTaken: 1 + (idx % 3),
      totalObtained: 27 + (idx % 12),
      totalMax: 30 + (idx % 12),
      averagePercentage: idx === 1 ? 64 : 90 - (idx % 5) * 4,
      grade: idx === 1 ? { letter: 'A-' as const, gpa: 3.5, passed: true } : { letter: 'A+' as const, gpa: 5.0, passed: true },
    })),
    summary: {
      examsTaken: examCount,
      examsAbsent: 0,
      totalObtained,
      totalMax,
      overallPercentage: examCount > 0 ? overallPercentage : 0,
      overallGrade:
        examCount > 0
          ? { letter: overallPercentage >= 80 ? 'A+' : 'A', gpa: overallPercentage >= 80 ? 5.0 : 4.0, passed: true }
          : { letter: 'F', gpa: 0, passed: false },
      firstPlaceCount: examCount > 0 ? 2 : 0,
      classRank: examCount > 0 ? 1 : null,
      classSize: 4,
      attendanceTotal: 4,
      attendancePresent: 4,
      attendanceRate: 100,
    },
  };
}

test('computeSinglePageLayoutPlan selects normal, compact, and dense tiers based on content volume', () => {
  assert.equal(computeSinglePageLayoutPlan(2, 2).density, 'normal');
  assert.equal(computeSinglePageLayoutPlan(2, 2).useTwoColSubjects, false);

  assert.equal(computeSinglePageLayoutPlan(5, 7).density, 'compact');
  assert.equal(computeSinglePageLayoutPlan(5, 7).useTwoColSubjects, true);

  assert.equal(computeSinglePageLayoutPlan(8, 24).density, 'dense');
  assert.equal(computeSinglePageLayoutPlan(8, 24).useTwoColSubjects, true);
});

test('sanitizePdfText normalizes smart punctuation and strips non-Latin glyphs cleanly', () => {
  assert.equal(sanitizePdfText('Mentorium · Dhaka — 2026'), 'Mentorium | Dhaka - 2026');
  assert.equal(sanitizePdfText('মেন্টোরিয়াম', 'Mentorium'), 'Mentorium');
  assert.equal(sanitizePdfText('  Falguni   Mohonto  '), 'Falguni Mohonto');
});

test('buildReportCardFilename and reference produce clean filesystem-safe identifiers', () => {
  const filename = buildReportCardFilename({
    studentId: 'MIE-S013',
    fullName: 'Falguni Mohonto / Sec-A',
  });
  assert.equal(filename, 'Mentorium_Report_Card_MIE-S013_Falguni_Mohonto_Sec-A.pdf');

  const ref = buildReportCardReference('MIE-S013', '2026-12-04');
  assert.equal(ref, 'RC-MIE-S013-20261204');
});

test('buildAcademicEvaluationSummary produces tailored commentary for active and empty report cards', () => {
  const activeSummary = buildAcademicEvaluationSummary(makeSampleReportCard(2));
  assert.match(activeSummary, /Falguni/);
  assert.match(activeSummary, /Bangladesh & Global Studies/);
  assert.match(activeSummary, /English/);
  assert.match(activeSummary, /100%/);

  const emptySummary = buildAcademicEvaluationSummary(makeSampleReportCard(0));
  assert.match(emptySummary, /not completed any graded assessments/i);
});

test('generateStudentReportCardPdfDoc generates valid single-page A4 PDF for typical report card', async () => {
  const doc = await generateStudentReportCardPdfDoc({
    reportCard: makeSampleReportCard(2, 2),
    institution: {
      nameEn: 'Mentorium: Institute of Excellence',
      address: 'House 12, Road 4, Dhanmondi, Dhaka',
      phone: '+880 1700-000000',
      email: 'info@mentorium.edu.bd',
    },
    studentMeta: {
      guardianName: 'Subrata Mohonto',
      guardianPhone: '01711-223344',
      batchNames: ['Class 5 Foundation Batch'],
    },
    generatedDate: '2026-12-04',
  });

  assert.equal(Math.round(doc.internal.pageSize.getWidth()), 210);
  assert.equal(Math.round(doc.internal.pageSize.getHeight()), 297);
  assert.equal(doc.getNumberOfPages(), 1);

  const pdfBytes = doc.output('arraybuffer');
  const header = new TextDecoder('ascii').decode(new Uint8Array(pdfBytes.slice(0, 8)));
  assert.ok(header.startsWith('%PDF-'), `Expected %PDF- header, got: ${header}`);
  assert.ok(pdfBytes.byteLength > 4000, `Expected non-trivial PDF size, got ${pdfBytes.byteLength} bytes`);
});

test('generateStudentReportCardPdfDoc strictly stays on 1 A4 page even for 0, 8, 16, and 30 exams', async () => {
  for (const [examCount, subjectCount] of [
    [0, 0],
    [8, 6],
    [16, 8],
    [30, 10],
  ]) {
    const doc = await generateStudentReportCardPdfDoc({
      reportCard: makeSampleReportCard(examCount, subjectCount),
      generatedDate: '2026-12-04',
    });
    assert.equal(
      doc.getNumberOfPages(),
      1,
      `Expected strictly 1 page for ${examCount} exams & ${subjectCount} subjects, got ${doc.getNumberOfPages()}`
    );
    assert.equal(Math.round(doc.internal.pageSize.getWidth()), 210);
    assert.equal(Math.round(doc.internal.pageSize.getHeight()), 297);
  }
});
