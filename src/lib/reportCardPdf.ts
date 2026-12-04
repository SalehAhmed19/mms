import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { ExamType } from '../types/mms';
import type { StudentReportCard } from './academicReports';

export interface ReportCardInstitutionInfo {
  nameEn: string;
  nameBn?: string;
  address?: string;
  phone?: string;
  email?: string;
  tagline?: string;
}

export interface ReportCardStudentMeta {
  guardianName?: string;
  guardianPhone?: string;
  batchNames?: string[];
  admissionDate?: string;
  academicLevel?: string;
}

export interface GenerateReportCardPdfParams {
  reportCard: StudentReportCard;
  institution?: Partial<ReportCardInstitutionInfo>;
  studentMeta?: ReportCardStudentMeta;
  generatedDate?: string;
  /** Optional override for QR verification data URL */
  qrDataUrl?: string | null;
}

export interface GradingScaleRow {
  letter: string;
  range: string;
  gpa: string;
  descriptor: string;
}

export type SinglePageDensity = 'normal' | 'compact' | 'dense';

export interface SinglePageLayoutPlan {
  density: SinglePageDensity;
  headerH: number;
  qrBoxSize: number;
  profileH: number;
  kpiH: number;
  catH: number;
  sectionGap: number;
  useTwoColSubjects: boolean;
  subjectRowH: number;
  maxSubjectsShown: number;
  examHeaderH: number;
  examMinRowH: number;
  examMaxRowH: number;
  showExamRemarks: boolean;
  evalBoxH: number;
  sigY: number;
}

export const GRADING_SCALE_LEGEND: readonly GradingScaleRow[] = [
  { letter: 'A+', range: '80 - 100%', gpa: '5.00', descriptor: 'Outstanding' },
  { letter: 'A', range: '70 - 79%', gpa: '4.00', descriptor: 'Excellent' },
  { letter: 'A-', range: '60 - 69%', gpa: '3.50', descriptor: 'Very Good' },
  { letter: 'B', range: '50 - 59%', gpa: '3.00', descriptor: 'Good' },
  { letter: 'C', range: '40 - 49%', gpa: '2.00', descriptor: 'Satisfactory' },
  { letter: 'D', range: '33 - 39%', gpa: '1.00', descriptor: 'Passing' },
  { letter: 'F', range: '0 - 32%', gpa: '0.00', descriptor: 'Needs Improvement' },
];

const SHORT_EXAM_TYPE_LABELS: Record<ExamType, string> = {
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  MODEL_TEST: 'Model Test',
};

const FULL_EXAM_TYPE_LABELS: Record<ExamType, string> = {
  WEEKLY: 'Weekly Exam',
  MONTHLY: 'Monthly Exam',
  MODEL_TEST: 'Model Test',
};

/**
 * Pure single-page A4 density selector: guarantees all report cards fit cleanly on exactly 1 A4 page (210 x 297 mm).
 */
export function computeSinglePageLayoutPlan(subjectCount: number, examCount: number): SinglePageLayoutPlan {
  const totalRows = subjectCount + examCount;

  if (totalRows <= 7 && examCount <= 4 && subjectCount <= 4) {
    return {
      density: 'normal',
      headerH: 27.5,
      qrBoxSize: 20.0,
      profileH: 23.2,
      kpiH: 19.6,
      catH: 15.8,
      sectionGap: 4.6,
      useTwoColSubjects: false,
      subjectRowH: 6.2,
      maxSubjectsShown: 4,
      examHeaderH: 6.2,
      examMinRowH: 6.6,
      examMaxRowH: 11.2,
      showExamRemarks: true,
      evalBoxH: 30.0,
      sigY: 266.5,
    };
  }

  if (totalRows <= 15 && examCount <= 10) {
    return {
      density: 'compact',
      headerH: 24.5,
      qrBoxSize: 18.0,
      profileH: 20.8,
      kpiH: 17.4,
      catH: 13.6,
      sectionGap: 3.6,
      useTwoColSubjects: true,
      subjectRowH: 5.8,
      maxSubjectsShown: 8,
      examHeaderH: 5.6,
      examMinRowH: 5.3,
      examMaxRowH: 6.6,
      showExamRemarks: false,
      evalBoxH: 26.5,
      sigY: 267.5,
    };
  }

  return {
    density: 'dense',
    headerH: 22.2,
    qrBoxSize: 16.5,
    profileH: 19.0,
    kpiH: 15.8,
    catH: 12.2,
    sectionGap: 2.9,
    useTwoColSubjects: true,
    subjectRowH: 5.1,
    maxSubjectsShown: 8,
    examHeaderH: 5.2,
    examMinRowH: 4.4,
    examMaxRowH: 5.2,
    showExamRemarks: false,
    evalBoxH: 24.5,
    sigY: 268.0,
  };
}

/**
 * Normalizes text for built-in jsPDF Latin/WinAnsi fonts so punctuation never renders as garbled glyphs.
 */
export function sanitizePdfText(value: string | undefined | null, fallback = ''): string {
  if (!value) return fallback;
  const normalized = value
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00B7/g, '|')
    .replace(/\u2022/g, '-')
    .replace(/\u09F3/g, 'BDT ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip characters outside printable ASCII + basic Latin-1 supplement so jsPDF helvetica never outputs tofu
  const latinSafe = normalized.replace(/[^\x20-\x7E\xA0-\xFF]/g, '').replace(/\s+/g, ' ').trim();
  return latinSafe || fallback;
}

function safeFileSegment(value: string): string {
  const cleaned = sanitizePdfText(value)
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'Student';
}

export function buildReportCardFilename(reportCard: Pick<StudentReportCard, 'studentId' | 'fullName'>): string {
  const idPart = safeFileSegment(reportCard.studentId);
  const namePart = safeFileSegment(reportCard.fullName).slice(0, 36);
  return `Mentorium_Report_Card_${idPart}_${namePart}.pdf`;
}

export function buildReportCardReference(studentId: string, generatedDate: string): string {
  const compactDate = generatedDate.replace(/[^0-9]/g, '').slice(0, 8) || '00000000';
  const cleanId = safeFileSegment(studentId).toUpperCase();
  return `RC-${cleanId}-${compactDate}`;
}

export function buildReportCardQrPayload(
  reportCard: StudentReportCard,
  generatedDate: string,
  refCode: string
): string {
  const s = reportCard.summary;
  return [
    'MENTORIUM OFFICIAL REPORT CARD',
    `REF: ${refCode}`,
    `ID: ${reportCard.studentId}`,
    `STUDENT: ${sanitizePdfText(reportCard.fullName, reportCard.studentId)}`,
    `CLASS: ${sanitizePdfText(reportCard.currentClass)} (${sanitizePdfText(reportCard.academicGroup)})`,
    `AVERAGE: ${s.overallPercentage}% (${s.overallGrade.letter}, GPA ${s.overallGrade.gpa.toFixed(2)})`,
    `RANK: ${s.classRank ? `#${s.classRank}/${s.classSize}` : 'N/A'}`,
    `ISSUED: ${generatedDate}`,
  ].join('\n');
}

/**
 * Produces a concise, constructive, formal academic evaluation summary based on actual report card metrics.
 */
export function buildAcademicEvaluationSummary(reportCard: StudentReportCard): string {
  const { summary, subjectAverages } = reportCard;
  const firstName = sanitizePdfText(reportCard.fullName, 'The student').split(' ')[0] || 'The student';

  if (summary.examsTaken === 0) {
    return `${firstName} has not completed any graded assessments during this reporting period. Regular participation in upcoming Weekly, Monthly, and Model Test assessments is advised to establish a comprehensive academic profile.`;
  }

  const pct = summary.overallPercentage;
  const gpa = summary.overallGrade.gpa.toFixed(2);
  let opener: string;

  if (pct >= 80) {
    opener = `${firstName} demonstrated outstanding academic excellence across ${summary.examsTaken} assessment${summary.examsTaken > 1 ? 's' : ''}, achieving an overall average of ${pct}% (Grade ${summary.overallGrade.letter}, GPA ${gpa}).`;
  } else if (pct >= 70) {
    opener = `${firstName} delivered an excellent academic performance across ${summary.examsTaken} assessment${summary.examsTaken > 1 ? 's' : ''}, maintaining a strong average of ${pct}% (Grade ${summary.overallGrade.letter}, GPA ${gpa}).`;
  } else if (pct >= 60) {
    opener = `${firstName} showed commendable and steady progress across ${summary.examsTaken} assessment${summary.examsTaken > 1 ? 's' : ''}, earning an average of ${pct}% (Grade ${summary.overallGrade.letter}, GPA ${gpa}).`;
  } else if (pct >= 40) {
    opener = `${firstName} completed ${summary.examsTaken} assessment${summary.examsTaken > 1 ? 's' : ''} with an average of ${pct}% (Grade ${summary.overallGrade.letter}, GPA ${gpa}). Consistent practice and targeted revision will help raise overall mastery.`;
  } else {
    opener = `${firstName} achieved ${pct}% (Grade ${summary.overallGrade.letter}, GPA ${gpa}) across ${summary.examsTaken} assessment${summary.examsTaken > 1 ? 's' : ''}. Dedicated mentoring, structured daily study, and guardian follow-up are strongly recommended.`;
  }

  const details: string[] = [];

  if (summary.classRank && summary.classSize > 0) {
    const honorClause =
      summary.firstPlaceCount > 0
        ? ` with ${summary.firstPlaceCount} class 1st-place honor${summary.firstPlaceCount > 1 ? 's' : ''}`
        : '';
    details.push(`Currently ranked #${summary.classRank} out of ${summary.classSize} students in ${sanitizePdfText(reportCard.currentClass)}${honorClause}.`);
  }

  if (subjectAverages.length > 0) {
    const sorted = [...subjectAverages].sort((a, b) => b.averagePercentage - a.averagePercentage);
    const strongest = sorted[0];
    const weakest = sorted[sorted.length - 1];
    if (sorted.length === 1) {
      details.push(`Subject mastery in ${sanitizePdfText(strongest.subjectName)} stands at ${strongest.averagePercentage}% (${strongest.grade.letter}).`);
    } else if (weakest.averagePercentage < 70 && weakest.subjectName !== strongest.subjectName) {
      details.push(
        `Strongest performance was recorded in ${sanitizePdfText(strongest.subjectName)} (${strongest.averagePercentage}%), while additional focus is encouraged in ${sanitizePdfText(weakest.subjectName)} (${weakest.averagePercentage}%).`
      );
    } else {
      details.push(
        `Consistent strength was shown across subjects, led by ${sanitizePdfText(strongest.subjectName)} (${strongest.averagePercentage}%).`
      );
    }
  }

  if (summary.attendanceTotal > 0) {
    if (summary.attendanceRate >= 90) {
      details.push(`Attendance record is exemplary at ${summary.attendanceRate}% (${summary.attendancePresent}/${summary.attendanceTotal} sessions).`);
    } else if (summary.attendanceRate >= 75) {
      details.push(`Attendance stands at ${summary.attendanceRate}% (${summary.attendancePresent}/${summary.attendanceTotal} sessions).`);
    } else {
      details.push(`Attendance is currently ${summary.attendanceRate}% (${summary.attendancePresent}/${summary.attendanceTotal} sessions); improved regularity is advised.`);
    }
  }

  return [opener, ...details].join(' ');
}

/**
 * Truncates text cleanly to a maximum mm width (accounting for substitute viewer font width variance).
 */
function truncateToWidth(doc: jsPDF, text: string, maxWidthMm: number): string {
  const safeMax = maxWidthMm * 0.88; // 12% buffer for wider substitute sans-serif fonts
  if (doc.getTextWidth(text) <= safeMax) return text;
  let cut = text;
  while (cut.length > 3 && doc.getTextWidth(`${cut}...`) > safeMax) {
    cut = cut.slice(0, -1);
  }
  return `${cut.trimEnd()}...`;
}

function getGradeColorRgb(letter: string): [number, number, number] {
  if (letter === 'A+' || letter === 'A') return [15, 118, 110]; // Deep Emerald #0F766E
  if (letter === 'A-' || letter === 'B') return [29, 78, 216]; // Royal Blue #1D4ED8
  if (letter === 'C' || letter === 'D') return [180, 83, 9]; // Warm Amber #B45309
  return [185, 28, 28]; // Crimson #B91C1C
}

function getStandingLabel(reportCard: StudentReportCard): { label: string; rgb: [number, number, number]; bg: [number, number, number] } {
  const { examsTaken, overallPercentage, overallGrade } = reportCard.summary;
  if (examsTaken === 0) {
    return { label: 'IN PROGRESS', rgb: [71, 85, 105], bg: [241, 245, 249] };
  }
  if (!overallGrade.passed) {
    return { label: 'NEEDS FOCUS', rgb: [185, 28, 28], bg: [254, 226, 226] };
  }
  if (overallPercentage >= 80) {
    return { label: 'HONORS DISTINCTION', rgb: [146, 64, 14], bg: [254, 243, 199] };
  }
  return { label: 'GOOD STANDING (PASS)', rgb: [15, 118, 110], bg: [204, 251, 241] };
}

/**
 * Draws the outer institutional double-frame border, corner accents, and single-page footer.
 */
function drawPageChrome(
  doc: jsPDF,
  refCode: string,
  institutionName: string,
  generatedDate: string
) {
  const pageW = doc.internal.pageSize.getWidth(); // 210
  const pageH = doc.internal.pageSize.getHeight(); // 297

  // Outer Navy Frame
  doc.setDrawColor(27, 46, 75); // #1B2E4B
  doc.setLineWidth(0.6);
  doc.rect(8, 8, pageW - 16, pageH - 16, 'S');

  // Inner Gold Hairline Frame
  doc.setDrawColor(201, 151, 44); // #C9972C
  doc.setLineWidth(0.28);
  doc.rect(10, 10, pageW - 20, pageH - 20, 'S');

  // Subtle Gold Corner Accents on inner frame
  doc.setFillColor(201, 151, 44);
  const cs = 2.0;
  doc.rect(10, 10, cs, cs, 'F');
  doc.rect(pageW - 10 - cs, 10, cs, cs, 'F');
  doc.rect(10, pageH - 10 - cs, cs, cs, 'F');
  doc.rect(pageW - 10 - cs, pageH - 10 - cs, cs, cs, 'F');

  // Footer Separator Line & Official Metadata
  const footerLineY = pageH - 16.5; // 280.5mm
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.line(14, footerLineY, pageW - 14, footerLineY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(100, 116, 139);
  doc.text(`Ref: ${refCode}  |  ${generatedDate}`, 14, footerLineY + 4.0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text(institutionName, pageW / 2, footerLineY + 4.0, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(100, 116, 139);
  doc.text('Page 1 of 1', pageW - 14, footerLineY + 4.0, { align: 'right' });
}

/**
 * Draws a crisp vector institutional emblem crest in the top-left of the report card header.
 */
function drawInstitutionCrest(doc: jsPDF, cx: number, cy: number, scale = 1) {
  doc.setFillColor(201, 151, 44);
  doc.circle(cx, cy, 8.2 * scale, 'F');

  doc.setFillColor(27, 46, 75);
  doc.circle(cx, cy, 6.9 * scale, 'F');

  doc.setDrawColor(236, 201, 106);
  doc.setLineWidth(0.28);
  doc.circle(cx, cy, 6.0 * scale, 'S');

  doc.setFont('times', 'bold');
  doc.setFontSize(13.2 * scale);
  doc.setTextColor(253, 230, 138);
  doc.text('M', cx, cy + 2.3 * scale, { align: 'center' });

  doc.setFillColor(253, 230, 138);
  doc.circle(cx, cy - 4.3 * scale, 0.48 * scale, 'F');
  doc.circle(cx - 2.1 * scale, cy - 3.7 * scale, 0.38 * scale, 'F');
  doc.circle(cx + 2.1 * scale, cy - 3.7 * scale, 0.38 * scale, 'F');

  doc.setDrawColor(236, 201, 106);
  doc.setLineWidth(0.32);
  doc.line(cx - 2.5 * scale, cy + 3.6 * scale, cx + 2.5 * scale, cy + 3.6 * scale);
}

function drawSectionHeading(doc: jsPDF, title: string, marginX: number, contentW: number, y: number, compact = false): number {
  doc.setFillColor(27, 46, 75);
  doc.rect(marginX, y - 2.6, 2.0, 3.4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(compact ? 7.5 : 8.0);
  doc.setTextColor(27, 46, 75);
  doc.text(title, marginX + 4.0, y);

  // +16% width buffer so wider substitute sans-serif fonts never collide with the horizontal rule
  const labelW = doc.getTextWidth(title) * 1.16;
  const ruleStartX = marginX + 6.5 + labelW;
  if (ruleStartX < marginX + contentW - 8) {
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.24);
    doc.line(ruleStartX, y - 0.85, marginX + contentW, y - 0.85);
  }

  return y + (compact ? 3.4 : 4.0);
}

/**
 * Generates an official, strictly SINGLE-PAGE A4 (210 x 297 mm) jsPDF document for a student's Academic Progress Report Card.
 * Never calls addPage() — automatically adapts vertical density and table layout so every report card fits cleanly on 1 A4 page.
 */
export async function generateStudentReportCardPdfDoc(params: GenerateReportCardPdfParams): Promise<jsPDF> {
  const { reportCard, institution, studentMeta } = params;
  const generatedDate = params.generatedDate || new Date().toISOString().slice(0, 10);
  const instName = sanitizePdfText(institution?.nameEn, 'Mentorium: Institute of Excellence');
  const instAddress = sanitizePdfText(institution?.address);
  const instPhone = sanitizePdfText(institution?.phone);
  const instEmail = sanitizePdfText(institution?.email);
  const refCode = buildReportCardReference(reportCard.studentId, generatedDate);

  const studentName = sanitizePdfText(reportCard.fullName, reportCard.studentId);
  const studentClass = sanitizePdfText(reportCard.currentClass, 'Standard');
  const studentGroup = sanitizePdfText(reportCard.academicGroup, 'General');
  const studentSchool = sanitizePdfText(reportCard.institution, 'Not specified');
  const periodLabel = sanitizePdfText(reportCard.periodLabel, 'All Assessments');

  const plan = computeSinglePageLayoutPlan(reportCard.subjectAverages.length, reportCard.exams.length);
  const isCompact = plan.density !== 'normal';
  const isDense = plan.density === 'dense';

  // Generate verification QR code unless caller passed one
  let qrDataUrl = params.qrDataUrl ?? null;
  if (params.qrDataUrl === undefined) {
    try {
      const qrPayload = buildReportCardQrPayload(reportCard, generatedDate, refCode);
      qrDataUrl = await QRCode.toDataURL(qrPayload, {
        width: 160,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: '#1B2E4B', light: '#FFFFFF' },
      });
    } catch {
      qrDataUrl = null;
    }
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  doc.setProperties({
    title: `Official Academic Progress Report Card - ${studentName} (${reportCard.studentId})`,
    subject: 'Official Academic Progress Report Card (A4 Single Page)',
    author: instName,
    creator: 'Mentorium Management System (MMS)',
  });

  const pageW = doc.internal.pageSize.getWidth(); // 210
  const marginX = 14;
  const contentW = pageW - marginX * 2; // 182

  // ================== 1. INSTITUTIONAL HEADER BANNER ==================
  const headerTop = 10.3;
  doc.setFillColor(27, 46, 75); // #1B2E4B Deep Institutional Navy
  doc.rect(10.3, headerTop, pageW - 20.6, plan.headerH, 'F');
  doc.setFillColor(201, 151, 44); // #C9972C Prestige Gold Accent Bar
  doc.rect(10.3, headerTop + plan.headerH, pageW - 20.6, 1.2, 'F');

  const crestScale = isDense ? 0.84 : isCompact ? 0.92 : 1;
  drawInstitutionCrest(doc, 22.4, headerTop + plan.headerH / 2, crestScale);

  const titleX = isDense ? 32.5 : 34.4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isDense ? 12.0 : isCompact ? 12.8 : 13.4);
  doc.setTextColor(255, 255, 255);
  doc.text(instName.toUpperCase(), titleX, headerTop + (isDense ? 6.8 : 8.2));

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isDense ? 7.3 : 7.9);
  doc.setTextColor(246, 211, 118);
  doc.text('OFFICIAL ACADEMIC PROGRESS REPORT CARD', titleX, headerTop + (isDense ? 11.4 : 13.4));

  const contactParts = [instAddress, instPhone ? `Tel: ${instPhone}` : '', instEmail].filter(Boolean);
  const contactLine =
    contactParts.length > 0
      ? contactParts.join('  |  ')
      : 'Mentorium Management System (MMS)  |  Academic Excellence & Assessment Division';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isDense ? 6.2 : 6.7);
  doc.setTextColor(203, 213, 225);
  const contactLines = doc.splitTextToSize(contactLine, 102);
  doc.text(contactLines.slice(0, isDense ? 1 : 2), titleX, headerTop + (isDense ? 16.0 : 18.2));

  // Verification QR Box (Right)
  const qrX = pageW - 13.5 - plan.qrBoxSize;
  const qrY = headerTop + (plan.headerH - plan.qrBoxSize) / 2;
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(qrX, qrY, plan.qrBoxSize, plan.qrBoxSize, 1.4, 1.4, 'F');
  if (qrDataUrl) {
    doc.addImage(qrDataUrl, 'PNG', qrX + 0.9, qrY + 0.9, plan.qrBoxSize - 1.8, plan.qrBoxSize - 1.8);
  } else {
    doc.setDrawColor(27, 46, 75);
    doc.setLineWidth(0.3);
    doc.rect(qrX + 2.2, qrY + 2.2, plan.qrBoxSize - 4.4, plan.qrBoxSize - 4.4, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.setTextColor(27, 46, 75);
    doc.text('VERIFIED', qrX + plan.qrBoxSize / 2, qrY + plan.qrBoxSize / 2 + 1, { align: 'center' });
  }

  // Document Metadata cleanly left of QR
  const metaRightX = qrX - 4.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isDense ? 7.6 : 8.1);
  doc.setTextColor(255, 255, 255);
  doc.text(reportCard.studentId, metaRightX, headerTop + (isDense ? 6.8 : 8.2), { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isDense ? 6.1 : 6.5);
  doc.setTextColor(203, 213, 225);
  const metaStep = isDense ? 3.6 : 4.1;
  doc.text(`Ref: ${refCode}`, metaRightX, headerTop + (isDense ? 10.8 : 12.6), { align: 'right' });
  doc.text(`Issued: ${generatedDate}`, metaRightX, headerTop + (isDense ? 10.8 : 12.6) + metaStep, { align: 'right' });
  doc.text(`Period: ${periodLabel.slice(0, 22)}`, metaRightX, headerTop + (isDense ? 10.8 : 12.6) + metaStep * 2, {
    align: 'right',
  });

  let y = headerTop + plan.headerH + 1.2 + (isDense ? 2.6 : 3.6);

  // ================== 2. STUDENT PROFILE CARD ==================
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.28);
  doc.roundedRect(marginX, y, contentW, plan.profileH, 1.8, 1.8, 'FD');

  doc.setFillColor(27, 46, 75);
  doc.rect(marginX, y, 1.8, plan.profileH, 'F');

  const col1X = marginX + 5.2;
  const col2X = marginX + contentW * 0.52;

  const standing = getStandingLabel(reportCard);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isDense ? 5.9 : 6.3);
  const badgeW = doc.getTextWidth(standing.label) * 1.18 + 6.0;
  doc.setFillColor(...standing.bg);
  doc.roundedRect(marginX + contentW - badgeW - 3.0, y + 2.2, badgeW, isDense ? 4.4 : 5.0, 1.1, 1.1, 'F');
  doc.setTextColor(...standing.rgb);
  doc.text(standing.label, marginX + contentW - 3.0 - badgeW / 2, y + (isDense ? 5.1 : 5.5), { align: 'center' });

  const pScale = plan.profileH / 23.2;

  // Left Column
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.1);
  doc.setTextColor(100, 116, 139);
  doc.text('STUDENT FULL NAME', col1X, y + 4.5 * pScale);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isDense ? 9.6 : 10.6);
  doc.setTextColor(15, 23, 42);
  doc.text(truncateToWidth(doc, studentName, 82), col1X, y + 9.2 * pScale);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.0);
  doc.setTextColor(100, 116, 139);
  doc.text('CLASS & ACADEMIC GROUP', col1X, y + 13.7 * pScale);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isDense ? 7.6 : 8.1);
  doc.setTextColor(30, 41, 59);
  doc.text(`${studentClass}  |  ${studentGroup}`, col1X, y + 17.3 * pScale);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isDense ? 6.9 : 7.3);
  doc.setTextColor(71, 85, 105);
  doc.text(truncateToWidth(doc, `School / College: ${studentSchool}`, 84), col1X, y + 21.1 * pScale);

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.24);
  doc.line(col2X - 4, y + 2.6, col2X - 4, y + plan.profileH - 2.6);

  // Right Column
  const guardianText = [sanitizePdfText(studentMeta?.guardianName), sanitizePdfText(studentMeta?.guardianPhone)]
    .filter(Boolean)
    .join('  |  ');
  const batchText =
    studentMeta?.batchNames && studentMeta.batchNames.length > 0
      ? studentMeta.batchNames.map((b) => sanitizePdfText(b)).filter(Boolean).join(', ')
      : studentMeta?.academicLevel
        ? sanitizePdfText(studentMeta.academicLevel)
        : 'Regular Academic Program';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.0);
  doc.setTextColor(100, 116, 139);
  doc.text('STUDENT ID', col2X, y + 4.5 * pScale);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isDense ? 8.4 : 8.9);
  doc.setTextColor(27, 46, 75);
  doc.text(reportCard.studentId, col2X, y + 8.9 * pScale);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.0);
  doc.setTextColor(100, 116, 139);
  doc.text('GUARDIAN / CONTACT', col2X, y + 13.7 * pScale);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isDense ? 7.5 : 7.9);
  doc.setTextColor(30, 41, 59);
  doc.text(truncateToWidth(doc, guardianText || 'On Institutional File', 80), col2X, y + 17.3 * pScale);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isDense ? 6.9 : 7.3);
  doc.setTextColor(71, 85, 105);
  doc.text(truncateToWidth(doc, `Enrolled Batch: ${batchText}`, 80), col2X, y + 21.1 * pScale);

  y += plan.profileH + (isDense ? 2.8 : 3.6);

  // ================== 3. 4-CARD EXECUTIVE KPI STRIP ==================
  const kpiGap = 3.2;
  const kpiW = (contentW - kpiGap * 3) / 4;
  const s = reportCard.summary;
  const gradeRgb = getGradeColorRgb(s.overallGrade.letter);
  const kScale = plan.kpiH / 19.6;

  const kpis: Array<{
    label: string;
    value: string;
    sub: string;
    accent: [number, number, number];
    progress?: number;
  }> = [
    {
      label: 'OVERALL AVERAGE',
      value: `${s.overallPercentage}% (${s.overallGrade.letter})`,
      sub: `GPA ${s.overallGrade.gpa.toFixed(2)} / 5.00`,
      accent: gradeRgb,
      progress: s.overallPercentage,
    },
    {
      label: 'TOTAL MARKS',
      value: s.totalMax > 0 ? `${s.totalObtained} / ${s.totalMax}` : 'N/A',
      sub: `${s.examsTaken} taken${s.examsAbsent > 0 ? ` | ${s.examsAbsent} abs` : ''}`,
      accent: [29, 78, 216],
    },
    {
      label: 'CLASS STANDING',
      value: s.classRank ? `#${s.classRank} of ${s.classSize}` : 'Unranked',
      sub: `${s.firstPlaceCount} First-Place Finish${s.firstPlaceCount === 1 ? '' : 'es'}`,
      accent: [180, 83, 9],
    },
    {
      label: 'ATTENDANCE',
      value: s.attendanceTotal > 0 ? `${s.attendanceRate}%` : 'N/A',
      sub:
        s.attendanceTotal > 0
          ? `${s.attendancePresent} / ${s.attendanceTotal} sessions`
          : 'No sessions logged',
      accent: [67, 56, 202],
      progress: s.attendanceTotal > 0 ? s.attendanceRate : undefined,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const kx = marginX + idx * (kpiW + kpiGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(216, 223, 234);
    doc.setLineWidth(0.26);
    doc.roundedRect(kx, y, kpiW, plan.kpiH, 1.6, 1.6, 'FD');

    doc.setFillColor(...kpi.accent);
    doc.rect(kx + 0.3, y + 0.2, kpiW - 0.6, 1.2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isDense ? 5.9 : 6.2);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, kx + 2.8, y + 4.9 * kScale);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isDense ? 9.6 : isCompact ? 10.2 : 10.8);
    doc.setTextColor(...kpi.accent);
    doc.text(kpi.value, kx + 2.8, y + 10.6 * kScale);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isDense ? 6.4 : 6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(kpi.sub, kx + 2.8, y + 14.8 * kScale);

    if (typeof kpi.progress === 'number') {
      const barW = kpiW - 5.6;
      const barY = y + plan.kpiH - 2.6;
      doc.setFillColor(226, 232, 240);
      doc.roundedRect(kx + 2.8, barY, barW, 1.3, 0.6, 0.6, 'F');
      const fillW = Math.max(0.8, Math.min(barW, (barW * Math.max(0, Math.min(100, kpi.progress))) / 100));
      doc.setFillColor(...kpi.accent);
      doc.roundedRect(kx + 2.8, barY, fillW, 1.3, 0.6, 0.6, 'F');
    }
  });

  y += plan.kpiH + plan.sectionGap;

  // ================== 4. ASSESSMENT CATEGORY BREAKDOWN ==================
  y = drawSectionHeading(doc, 'ASSESSMENT CATEGORY PERFORMANCE', marginX, contentW, y, isCompact);

  const catGap = 3.2;
  const catW = (contentW - catGap * 2) / 3;
  const examTypes: ExamType[] = ['WEEKLY', 'MONTHLY', 'MODEL_TEST'];
  const cScale = plan.catH / 15.8;

  examTypes.forEach((et, idx) => {
    const cx = marginX + idx * (catW + catGap);
    const stat = reportCard.byExamType[et];
    const hasData = stat.count > 0;

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.24);
    doc.roundedRect(cx, y, catW, plan.catH, 1.4, 1.4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isDense ? 6.8 : 7.3);
    doc.setTextColor(51, 65, 85);
    doc.text(FULL_EXAM_TYPE_LABELS[et], cx + 3.0, y + 4.7 * cScale);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isDense ? 8.8 : 9.8);
    doc.setTextColor(hasData ? 27 : 148, hasData ? 46 : 163, hasData ? 75 : 184);
    doc.text(hasData ? `${stat.averagePercentage}%` : 'No Exams', cx + catW - 3.0, y + 4.9 * cScale, { align: 'right' });

    const barW = catW - 6.0;
    doc.setFillColor(226, 232, 240);
    doc.roundedRect(cx + 3.0, y + 7.4 * cScale, barW, 1.4, 0.6, 0.6, 'F');
    if (hasData) {
      const fillW = Math.max(1, (barW * Math.min(100, Math.max(0, stat.averagePercentage))) / 100);
      doc.setFillColor(27, 46, 75);
      doc.roundedRect(cx + 3.0, y + 7.4 * cScale, fillW, 1.4, 0.6, 0.6, 'F');
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isDense ? 6.3 : 6.8);
    doc.setTextColor(100, 116, 139);
    const detailText = hasData
      ? `${stat.count} exam${stat.count > 1 ? 's' : ''} | ${stat.totalObtained}/${stat.totalMax} | ${stat.firstPlaces} 1st`
      : '0 exams taken | 0 first places';
    doc.text(detailText, cx + 3.0, y + 13.0 * cScale);
  });

  y += plan.catH + plan.sectionGap;

  // ================== 5. SUBJECT-WISE PERFORMANCE BREAKDOWN ==================
  if (reportCard.subjectAverages.length > 0) {
    y = drawSectionHeading(doc, 'SUBJECT-WISE PERFORMANCE BREAKDOWN', marginX, contentW, y, isCompact);

    const visibleSubjects = reportCard.subjectAverages.slice(0, plan.maxSubjectsShown);

    if (!plan.useTwoColSubjects) {
      // Spacious Full-Width Table (normal density)
      doc.setFillColor(27, 46, 75);
      doc.rect(marginX, y, contentW, 6.0, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(255, 255, 255);
      doc.text('SUBJECT', marginX + 3, y + 4.1);
      doc.text('EXAMS', marginX + 82, y + 4.1, { align: 'center' });
      doc.text('MARKS', marginX + 105, y + 4.1, { align: 'right' });
      doc.text('MASTERY', marginX + 114, y + 4.1);
      doc.text('AVERAGE', marginX + 153, y + 4.1, { align: 'right' });
      doc.text('GRADE', marginX + 165, y + 4.1, { align: 'center' });
      doc.text('GPA', marginX + 179, y + 4.1, { align: 'right' });
      y += 6.0;

      visibleSubjects.forEach((sub, idx) => {
        const subName = sanitizePdfText(sub.subjectName, 'General');
        const rowH = plan.subjectRowH;

        if (idx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(marginX, y, contentW, rowH, 'F');
        }
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.2);
        doc.line(marginX, y + rowH, marginX + contentW, y + rowH);

        const base = y + 4.1;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.4);
        doc.setTextColor(15, 23, 42);
        doc.text(truncateToWidth(doc, subName, 74), marginX + 3, base);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(71, 85, 105);
        doc.text(String(sub.examsTaken), marginX + 82, base, { align: 'center' });
        doc.text(`${sub.totalObtained} / ${sub.totalMax}`, marginX + 105, base, { align: 'right' });

        const barX = marginX + 114;
        const barW = 24;
        const barY = y + rowH / 2 - 0.85;
        const subRgb = getGradeColorRgb(sub.grade.letter);
        doc.setFillColor(226, 232, 240);
        doc.roundedRect(barX, barY, barW, 1.7, 0.7, 0.7, 'F');
        const fillW = Math.max(1, (barW * Math.min(100, Math.max(0, sub.averagePercentage))) / 100);
        doc.setFillColor(...subRgb);
        doc.roundedRect(barX, barY, fillW, 1.7, 0.7, 0.7, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...subRgb);
        doc.text(`${sub.averagePercentage}%`, marginX + 153, base, { align: 'right' });
        doc.text(sub.grade.letter, marginX + 165, base, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(51, 65, 85);
        doc.text(sub.grade.gpa.toFixed(2), marginX + 179, base, { align: 'right' });

        y += rowH;
      });
    } else {
      // Compact 2-Column Subject Grid (cuts Subject section height in half for multi-exam single-page A4!)
      const gridGap = 3.0;
      const cellW = (contentW - gridGap) / 2;
      const rowCount = Math.ceil(visibleSubjects.length / 2);

      for (let r = 0; r < rowCount; r++) {
        for (let c = 0; c < 2; c++) {
          const sub = visibleSubjects[r * 2 + c];
          if (!sub) continue;
          const sx = marginX + c * (cellW + gridGap);
          const sy = y + r * (plan.subjectRowH + 1.0);
          const subRgb = getGradeColorRgb(sub.grade.letter);

          doc.setFillColor(248, 250, 252);
          doc.setDrawColor(226, 232, 240);
          doc.setLineWidth(0.2);
          doc.roundedRect(sx, sy, cellW, plan.subjectRowH, 1.1, 1.1, 'FD');

          const base = sy + plan.subjectRowH * 0.67;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(isDense ? 6.5 : 6.8);
          doc.setTextColor(15, 23, 42);
          doc.text(truncateToWidth(doc, sanitizePdfText(sub.subjectName, 'General'), 42.5), sx + 2.4, base);

          // Mini mastery bar
          const barX = sx + 50;
          const barW = 14;
          const barY = sy + plan.subjectRowH / 2 - 0.7;
          doc.setFillColor(226, 232, 240);
          doc.roundedRect(barX, barY, barW, 1.4, 0.5, 0.5, 'F');
          const fillW = Math.max(0.8, (barW * Math.min(100, Math.max(0, sub.averagePercentage))) / 100);
          doc.setFillColor(...subRgb);
          doc.roundedRect(barX, barY, fillW, 1.4, 0.5, 0.5, 'F');

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(isDense ? 6.5 : 6.8);
          doc.setTextColor(...subRgb);
          doc.text(`${sub.averagePercentage}%`, sx + cellW - 10.5, base, { align: 'right' });
          doc.text(sub.grade.letter, sx + cellW - 2.4, base, { align: 'right' });
        }
      }
      y += rowCount * (plan.subjectRowH + 1.0) - 1.0;

      if (reportCard.subjectAverages.length > visibleSubjects.length) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(6.1);
        doc.setTextColor(100, 116, 139);
        doc.text(
          `Showing top ${visibleSubjects.length} of ${reportCard.subjectAverages.length} subjects (all subjects included in overall average).`,
          marginX,
          y + 3.2
        );
        y += 3.6;
      }
    }

    y += plan.sectionGap;
  }

  // ================== 6. COMPLETE EXAMINATION TRANSCRIPT (STRICT SINGLE-PAGE BUDGET) ==================
  // Calculate exact vertical space remaining BEFORE the bottom Evaluation+Scale & Signature zones
  const evaluationText = buildAcademicEvaluationSummary(reportCard);
  const evalBoxW = 108;
  const scaleBoxW = contentW - evalBoxW - 4;
  const evalFontSize = isDense ? 6.6 : isCompact ? 6.9 : 7.2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(evalFontSize);
  const rawEvalLines = doc.splitTextToSize(evaluationText, evalBoxW - 18);
  const maxEvalLines = isDense ? 5 : isCompact ? 6 : 7;
  const evalLines = rawEvalLines.slice(0, maxEvalLines);
  const evalLineStep = isDense ? 3.1 : isCompact ? 3.3 : 3.5;
  const evalBoxH = Math.max(plan.evalBoxH, evalLines.length * evalLineStep + 9.2);

  // Reserved bottom boundary: Signatures at plan.sigY, leaving 12.5mm above signature line for seal & signing space
  const evalTopMaxY = plan.sigY - 12.5 - evalBoxH;
  const transcriptMaxBottomY = evalTopMaxY - (isDense ? 3.2 : 4.5);

  y = drawSectionHeading(doc, 'COMPLETE EXAMINATION TRANSCRIPT', marginX, contentW, y, isCompact);

  // Column x-anchors inside [marginX .. marginX + 182]
  const cDate = marginX + 2.5;
  const cTitle = marginX + 22;
  const cCat = marginX + 62;
  const cSubj = marginX + 80;
  const cMarks = marginX + 131;
  const cPct = marginX + 144;
  const cGrade = marginX + 153.5;
  const cRank = marginX + 166.5;
  const cStatus = marginX + 175.5;

  if (reportCard.exams.length === 0) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, y, contentW, 12, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.0);
    doc.setTextColor(100, 116, 139);
    doc.text('No graded examination records are available for this reporting period yet.', marginX + contentW / 2, y + 7.2, {
      align: 'center',
    });
    y += 16;
  } else {
    // Draw Exam Table Header
    doc.setFillColor(27, 46, 75);
    doc.rect(marginX, y, contentW, plan.examHeaderH, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isDense ? 6.2 : 6.6);
    doc.setTextColor(255, 255, 255);
    const hdrBase = y + plan.examHeaderH * 0.69;
    doc.text('DATE', cDate, hdrBase);
    doc.text('EXAMINATION TITLE', cTitle, hdrBase);
    doc.text('CATEGORY', cCat, hdrBase);
    doc.text('SUBJECT', cSubj, hdrBase);
    doc.text('MARKS', cMarks, hdrBase, { align: 'right' });
    doc.text('%', cPct, hdrBase, { align: 'right' });
    doc.text('GRADE', cGrade, hdrBase, { align: 'center' });
    doc.text('RANK', cRank, hdrBase, { align: 'right' });
    doc.text('RES', cStatus, hdrBase, { align: 'center' });
    y += plan.examHeaderH;

    const totalRowH = isDense ? 5.6 : 6.4;
    const availableRowsH = Math.max(12, transcriptMaxBottomY - y - totalRowH);

    // Determine how many exams fit cleanly in availableRowsH without EVER overflowing 1 page
    const canShowAllAtMin = reportCard.exams.length * plan.examMinRowH <= availableRowsH;
    const overflowNoticeH = 4.6;
    const maxVisibleExams = canShowAllAtMin
      ? reportCard.exams.length
      : Math.max(1, Math.floor((availableRowsH - overflowNoticeH) / plan.examMinRowH));
    const visibleExams = reportCard.exams.slice(0, maxVisibleExams);
    const hiddenExamCount = reportCard.exams.length - visibleExams.length;

    const perRowBudget = (availableRowsH - (hiddenExamCount > 0 ? overflowNoticeH : 0)) / Math.max(1, visibleExams.length);
    const allowWrappedNormal = plan.density === 'normal' && perRowBudget >= 10.5;

    visibleExams.forEach((exam, idx) => {
      const titleText = sanitizePdfText(exam.title, 'Assessment');
      const remarksText = sanitizePdfText(exam.remarks);
      const subjectText = sanitizePdfText(exam.subjectName, 'Combined');

      let rowH: number;
      let titleLines: string[];
      let subjectLines: string[];
      let remarkLines: string[] = [];

      if (allowWrappedNormal) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        titleLines = doc.splitTextToSize(titleText, 35).slice(0, 2);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.0);
        subjectLines = doc.splitTextToSize(subjectText, 29).slice(0, 2);

        if (plan.showExamRemarks && remarksText) {
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(6.1);
          remarkLines = doc.splitTextToSize(`Note: ${remarksText}`, 35).slice(0, 1);
        }

        const leftLinesCount = titleLines.length + (remarkLines.length > 0 ? 0.85 : 0);
        const maxLines = Math.max(leftLinesCount, subjectLines.length, 1);
        rowH = Math.min(perRowBudget, Math.max(plan.examMinRowH, maxLines * 3.3 + 2.8));
      } else {
        // Guaranteed single-line crisp row that scales smoothly to fit the exact 1-page budget
        rowH = Math.max(plan.examMinRowH, Math.min(plan.examMaxRowH, perRowBudget));
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(isDense ? 6.4 : 6.8);
        titleLines = [truncateToWidth(doc, titleText, 34.5)];

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(isDense ? 6.3 : 6.7);
        subjectLines = [truncateToWidth(doc, subjectText, 30.5)];
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y, contentW, rowH, 'F');
      }

      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.18);
      doc.line(marginX, y + rowH, marginX + contentW, y + rowH);

      const rowFont = isDense ? 6.4 : isCompact ? 6.8 : 7.1;
      const baseY = allowWrappedNormal ? y + 3.9 : y + rowH * 0.67;

      // Date
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(rowFont - 0.1);
      doc.setTextColor(71, 85, 105);
      doc.text(sanitizePdfText(exam.examDate, '-'), cDate, baseY);

      // Exam Title + Optional Remark
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(rowFont);
      doc.setTextColor(15, 23, 42);
      doc.text(titleLines, cTitle, baseY);
      if (remarkLines.length > 0) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(6.1);
        doc.setTextColor(100, 116, 139);
        doc.text(remarkLines, cTitle, baseY + titleLines.length * 3.2);
      }

      // Category
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(rowFont - 0.1);
      doc.setTextColor(71, 85, 105);
      doc.text(SHORT_EXAM_TYPE_LABELS[exam.examType] || exam.examType, cCat, baseY);

      // Subject
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(rowFont - 0.1);
      doc.setTextColor(51, 65, 85);
      doc.text(subjectLines, cSubj, baseY);

      // Marks
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(rowFont);
      doc.setTextColor(exam.absent ? 185 : 15, exam.absent ? 28 : 23, exam.absent ? 28 : 42);
      doc.text(exam.absent ? 'Absent' : `${exam.obtainedMarks} / ${exam.totalMarks}`, cMarks, baseY, { align: 'right' });

      // Percentage
      const rowGradeRgb = exam.absent ? ([185, 28, 28] as [number, number, number]) : getGradeColorRgb(exam.grade.letter);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(rowFont);
      doc.setTextColor(...rowGradeRgb);
      doc.text(exam.absent ? '-' : `${exam.percentage}%`, cPct, baseY, { align: 'right' });

      // Grade
      doc.text(exam.absent ? 'ABS' : exam.grade.letter, cGrade, baseY, { align: 'center' });

      // Rank
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(rowFont - 0.1);
      doc.setTextColor(exam.classRank === 1 ? 180 : 27, exam.classRank === 1 ? 83 : 46, exam.classRank === 1 ? 9 : 75);
      doc.text(exam.classRank ? `#${exam.classRank}/${exam.totalParticipants}` : '-', cRank, baseY, { align: 'right' });

      // Pass / Fail / Abs
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(isDense ? 5.9 : 6.4);
      if (exam.absent) {
        doc.setTextColor(185, 28, 28);
        doc.text('ABS', cStatus, baseY, { align: 'center' });
      } else if (exam.grade.passed) {
        doc.setTextColor(15, 118, 110);
        doc.text('PASS', cStatus, baseY, { align: 'center' });
      } else {
        doc.setTextColor(185, 28, 28);
        doc.text('FAIL', cStatus, baseY, { align: 'center' });
      }

      y += rowH;
    });

    if (hiddenExamCount > 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, y, contentW, overflowNoticeH, 'F');
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(6.2);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `+ ${hiddenExamCount} earlier graded assessment${hiddenExamCount > 1 ? 's' : ''} included in the cumulative totals & subject averages above.`,
        marginX + contentW / 2,
        y + 3.2,
        { align: 'center' }
      );
      y += overflowNoticeH;
    }

    // Cumulative Totals Footer Row of Transcript Table
    doc.setFillColor(238, 242, 248);
    doc.rect(marginX, y, contentW, totalRowH, 'F');
    doc.setDrawColor(27, 46, 75);
    doc.setLineWidth(0.32);
    doc.line(marginX, y, marginX + contentW, y);
    doc.line(marginX, y + totalRowH, marginX + contentW, y + totalRowH);

    const totBase = y + totalRowH * 0.67;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isDense ? 6.7 : 7.2);
    doc.setTextColor(27, 46, 75);
    doc.text(
      `CUMULATIVE TOTAL (${s.examsTaken} EXAM${s.examsTaken === 1 ? '' : 'S'} GRADED)`,
      cDate,
      totBase
    );
    doc.text(s.totalMax > 0 ? `${s.totalObtained} / ${s.totalMax}` : '-', cMarks, totBase, { align: 'right' });
    doc.setTextColor(...gradeRgb);
    doc.text(`${s.overallPercentage}%`, cPct, totBase, { align: 'right' });
    doc.text(s.overallGrade.letter, cGrade, totBase, { align: 'center' });
    doc.setTextColor(27, 46, 75);
    doc.text(s.classRank ? `#${s.classRank}/${s.classSize}` : '-', cRank, totBase, { align: 'right' });
    doc.text(s.overallGrade.passed ? 'PASS' : 'FAIL', cStatus, totBase, { align: 'center' });

    y += totalRowH;
  }

  // ================== 7. EVALUATION REMARKS & GRADING SCALE ==================
  // Place cleanly below transcript, always clamped above evalTopMaxY so it NEVER overlaps signatures!
  const evalY = Math.min(evalTopMaxY, y + (isDense ? 3.5 : 5.5));

  // Left: Academic Evaluation & Mentor Remarks
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.26);
  doc.roundedRect(marginX, evalY, evalBoxW, evalBoxH, 1.6, 1.6, 'FD');

  doc.setFillColor(27, 46, 75);
  doc.rect(marginX, evalY, evalBoxW, 5.4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.7);
  doc.setTextColor(255, 255, 255);
  doc.text('ACADEMIC EVALUATION & MENTOR REMARKS', marginX + 3.2, evalY + 3.7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(evalFontSize);
  doc.setTextColor(30, 41, 59);
  doc.text(evalLines, marginX + 3.2, evalY + 9.1);

  // Right: Official Grading Scale Legend
  const scaleX = marginX + evalBoxW + 4;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(scaleX, evalY, scaleBoxW, evalBoxH, 1.6, 1.6, 'FD');

  doc.setFillColor(27, 46, 75);
  doc.rect(scaleX, evalY, scaleBoxW, 5.4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.7);
  doc.setTextColor(255, 255, 255);
  doc.text('GRADING SCALE (GPA 5.00)', scaleX + 3.2, evalY + 3.7);

  let scaleY = evalY + 8.9;
  const scaleRowStep = Math.min(3.15, (evalBoxH - 6.8) / GRADING_SCALE_LEGEND.length);
  GRADING_SCALE_LEGEND.forEach((g) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isDense ? 6.1 : 6.5);
    doc.setTextColor(...getGradeColorRgb(g.letter));
    doc.text(g.letter, scaleX + 3.2, scaleY);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(g.range, scaleX + 11.5, scaleY);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(27, 46, 75);
    doc.text(g.gpa, scaleX + 33.5, scaleY, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(g.descriptor, scaleX + 36.2, scaleY);
    scaleY += scaleRowStep;
  });

  // ================== 8. SIGNATORIES & OFFICIAL SEAL (FIXED CLEAN BOTTOM ANCHOR) ==================
  const sigY = plan.sigY;
  const sigLineW = 46;
  const sigPositions = [
    { x: marginX + 2, title: 'Guardian / Parent Signature', sub: 'Date: ____ / ____ / ______' },
    { x: marginX + (contentW - sigLineW) / 2, title: 'Class Coordinator', sub: 'Academic Assessment Division' },
    { x: marginX + contentW - sigLineW - 2, title: 'Director / Principal', sub: instName.slice(0, 34) },
  ];

  sigPositions.forEach((sig) => {
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.3);
    doc.line(sig.x, sigY, sig.x + sigLineW, sigY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(27, 46, 75);
    doc.text(sig.title, sig.x + sigLineW / 2, sigY + 4.0, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(100, 116, 139);
    doc.text(sig.sub, sig.x + sigLineW / 2, sigY + 7.2, { align: 'center' });
  });

  // Subtle Institutional Seal Stamp Accent between Coordinator and Director
  const sealX = marginX + contentW - sigLineW - 14;
  const sealY = sigY - 6.8;
  doc.setDrawColor(201, 151, 44);
  doc.setLineWidth(0.28);
  doc.circle(sealX, sealY, 5.6, 'S');
  doc.setLineWidth(0.14);
  doc.circle(sealX, sealY, 4.6, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.4);
  doc.setTextColor(180, 134, 34);
  doc.text('OFFICIAL', sealX, sealY - 0.5, { align: 'center' });
  doc.text('SEAL', sealX, sealY + 1.7, { align: 'center' });

  // ================== 9. APPLY CONSISTENT SINGLE-PAGE FRAME & FOOTER ==================
  drawPageChrome(doc, refCode, instName, generatedDate);

  return doc;
}

/**
 * Directly generates and downloads the strictly single-page A4 PDF Official Academic Progress Report Card.
 */
export async function downloadStudentReportCardPdf(params: GenerateReportCardPdfParams): Promise<string> {
  const doc = await generateStudentReportCardPdfDoc(params);
  const fileName = buildReportCardFilename(params.reportCard);
  doc.save(fileName);
  return fileName;
}
