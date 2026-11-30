import type {
  AttendanceSession,
  ExamRecord,
  ExamScore,
  ExamType,
  Student,
  Subject,
} from '../types/mms';

export interface GradeResult {
  letter: 'A+' | 'A' | 'A-' | 'B' | 'C' | 'D' | 'F';
  gpa: number;
  passed: boolean;
}

export interface ExamParticipantRank {
  studentId: string;
  fullName: string;
  currentClass: string;
  obtainedMarks: number;
  totalMarks: number;
  percentage: number;
  grade: GradeResult;
  absent: boolean;
  rank: number | null; // null if absent
}

export interface ClassLeaderboardEntry {
  rank: number;
  studentId: string;
  fullName: string;
  currentClass: string;
  examsTaken: number;
  totalObtained: number;
  totalMax: number;
  averagePercentage: number;
  grade: GradeResult;
  firstPlaceCount: number;
  weeklyCount: number;
  monthlyCount: number;
  modelTestCount: number;
}

export interface OverallCoachingLeaderboardEntry {
  rank: number;
  studentId: string;
  fullName: string;
  currentClass: string;
  firstPlaceCount: number;
  examsTaken: number;
  totalObtained: number;
  totalMax: number;
  averagePercentage: number;
  grade: GradeResult;
  weeklyFirsts: number;
  monthlyFirsts: number;
  modelTestFirsts: number;
}

export interface StudentHonorSpotlight {
  periodLabel: string;
  winner: OverallCoachingLeaderboardEntry | null;
  runnersUp: OverallCoachingLeaderboardEntry[];
  leaderboard: OverallCoachingLeaderboardEntry[];
  totalExamsConsidered: number;
}

export interface StudentReportCardExamRow {
  examId: string;
  title: string;
  examType: ExamType;
  examDate: string;
  subjectName: string;
  totalMarks: number;
  passMarks: number;
  obtainedMarks: number;
  percentage: number;
  grade: GradeResult;
  absent: boolean;
  classRank: number | null;
  totalParticipants: number;
  remarks?: string;
}

export interface StudentReportCard {
  studentId: string;
  fullName: string;
  currentClass: string;
  academicGroup: string;
  institution: string;
  periodLabel: string;
  exams: StudentReportCardExamRow[];
  byExamType: Record<
    ExamType,
    { count: number; totalObtained: number; totalMax: number; averagePercentage: number; firstPlaces: number }
  >;
  subjectAverages: Array<{
    subjectName: string;
    examsTaken: number;
    totalObtained: number;
    totalMax: number;
    averagePercentage: number;
    grade: GradeResult;
  }>;
  summary: {
    examsTaken: number;
    examsAbsent: number;
    totalObtained: number;
    totalMax: number;
    overallPercentage: number;
    overallGrade: GradeResult;
    firstPlaceCount: number;
    classRank: number | null;
    classSize: number;
    attendanceTotal: number;
    attendancePresent: number;
    attendanceRate: number;
  };
}

export const EXAM_TYPE_LABELS: Record<ExamType, { en: string; bn: string }> = {
  WEEKLY: { en: 'Weekly Exam', bn: 'সাপ্তাহিক পরীক্ষা' },
  MONTHLY: { en: 'Monthly Exam', bn: 'মাসিক পরীক্ষা' },
  MODEL_TEST: { en: 'Model Test', bn: 'মডেল টেস্ট' },
};

export function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function computeExamPercentage(obtainedMarks: number, totalMarks: number): number {
  if (!Number.isFinite(totalMarks) || totalMarks <= 0) return 0;
  const clamped = Math.max(0, Math.min(obtainedMarks, totalMarks));
  return round2((clamped / totalMarks) * 100);
}

/**
 * Standard Bangladesh Secondary / Higher Secondary grading scale.
 */
export function calculateLetterGrade(percentage: number, passRatio = 33): GradeResult {
  const pct = Number.isFinite(percentage) ? percentage : 0;
  if (pct < passRatio) return { letter: 'F', gpa: 0.0, passed: false };
  if (pct >= 80) return { letter: 'A+', gpa: 5.0, passed: true };
  if (pct >= 70) return { letter: 'A', gpa: 4.0, passed: true };
  if (pct >= 60) return { letter: 'A-', gpa: 3.5, passed: true };
  if (pct >= 50) return { letter: 'B', gpa: 3.0, passed: true };
  if (pct >= 40) return { letter: 'C', gpa: 2.0, passed: true };
  return { letter: 'D', gpa: 1.0, passed: true };
}

export function filterExamsByPeriod(
  exams: ExamRecord[],
  filters?: {
    className?: string;
    examType?: ExamType | 'ALL';
    year?: number | 'ALL';
    month?: number | 'ALL'; // 1-12
    batchId?: string;
  }
): ExamRecord[] {
  return exams.filter((exam) => {
    if (filters?.className && filters.className !== 'ALL' && exam.className !== filters.className) {
      return false;
    }
    if (filters?.examType && filters.examType !== 'ALL' && exam.examType !== filters.examType) {
      return false;
    }
    if (filters?.batchId && filters.batchId !== 'ALL' && exam.batchId !== filters.batchId) {
      return false;
    }
    const [yStr, mStr] = (exam.examDate || '').split('-');
    const examYear = Number(yStr);
    const examMonth = Number(mStr);
    if (filters?.year && filters.year !== 'ALL' && examYear !== filters.year) {
      return false;
    }
    if (filters?.month && filters.month !== 'ALL' && examMonth !== filters.month) {
      return false;
    }
    return true;
  });
}

/**
 * Computes participant ranks for a single exam.
 * Ties in obtainedMarks share the same rank (standard competition ranking: 1, 1, 3),
 * so if two students tie at the top score, both earn a 1st-place finish.
 */
export function computeExamRankings(
  exam: ExamRecord,
  scores: ExamScore[],
  students: Pick<Student, 'studentId' | 'fullName' | 'currentClass'>[]
): ExamParticipantRank[] {
  const studentMap = new Map(students.map((s) => [s.studentId, s]));
  const examScores = scores.filter((sc) => sc.examId === exam.examId);
  const passPct = exam.totalMarks > 0 ? round2((exam.passMarks / exam.totalMarks) * 100) : 33;

  const presentRows: ExamParticipantRank[] = [];
  const absentRows: ExamParticipantRank[] = [];

  for (const sc of examScores) {
    const st = studentMap.get(sc.studentId);
    if (!st) continue;
    if (sc.absent) {
      absentRows.push({
        studentId: st.studentId,
        fullName: st.fullName,
        currentClass: st.currentClass,
        obtainedMarks: 0,
        totalMarks: exam.totalMarks,
        percentage: 0,
        grade: { letter: 'F', gpa: 0, passed: false },
        absent: true,
        rank: null,
      });
      continue;
    }
    const pct = computeExamPercentage(sc.obtainedMarks, exam.totalMarks);
    presentRows.push({
      studentId: st.studentId,
      fullName: st.fullName,
      currentClass: st.currentClass,
      obtainedMarks: round2(sc.obtainedMarks),
      totalMarks: exam.totalMarks,
      percentage: pct,
      grade: calculateLetterGrade(pct, passPct),
      absent: false,
      rank: 0,
    });
  }

  presentRows.sort((a, b) => {
    if (b.obtainedMarks !== a.obtainedMarks) return b.obtainedMarks - a.obtainedMarks;
    return a.studentId.localeCompare(b.studentId);
  });

  let lastScore: number | null = null;
  let currentRank = 0;
  presentRows.forEach((row, index) => {
    if (lastScore === null || row.obtainedMarks < lastScore) {
      currentRank = index + 1;
      lastScore = row.obtainedMarks;
    }
    row.rank = currentRank;
  });

  absentRows.sort((a, b) => a.studentId.localeCompare(b.studentId));
  return [...presentRows, ...absentRows];
}

/**
 * Computes Class-Wise Leaderboard for a specific class (or all classes if className === 'ALL').
 * Sorted by averagePercentage DESC, then firstPlaceCount DESC, then totalObtained DESC, then studentId ASC.
 */
export function computeClassLeaderboard(params: {
  exams: ExamRecord[];
  scores: ExamScore[];
  students: Pick<Student, 'studentId' | 'fullName' | 'currentClass' | 'status'>[];
  className: string;
  examType?: ExamType | 'ALL';
  year?: number | 'ALL';
  month?: number | 'ALL';
}): ClassLeaderboardEntry[] {
  const { exams, scores, students, className, examType = 'ALL', year = 'ALL', month = 'ALL' } = params;
  const filteredExams = filterExamsByPeriod(exams, { className, examType, year, month });
  const studentMap = new Map(students.map((s) => [s.studentId, s]));

  const acc = new Map<
    string,
    {
      studentId: string;
      fullName: string;
      currentClass: string;
      examsTaken: number;
      totalObtained: number;
      totalMax: number;
      firstPlaceCount: number;
      weeklyCount: number;
      monthlyCount: number;
      modelTestCount: number;
    }
  >();

  for (const exam of filteredExams) {
    const rankings = computeExamRankings(exam, scores, students);
    for (const row of rankings) {
      if (row.absent) continue;
      const st = studentMap.get(row.studentId);
      if (!st) continue;
      if (className !== 'ALL' && st.currentClass !== className) continue;

      const cur = acc.get(row.studentId) ?? {
        studentId: st.studentId,
        fullName: st.fullName,
        currentClass: st.currentClass,
        examsTaken: 0,
        totalObtained: 0,
        totalMax: 0,
        firstPlaceCount: 0,
        weeklyCount: 0,
        monthlyCount: 0,
        modelTestCount: 0,
      };
      cur.examsTaken += 1;
      cur.totalObtained = round2(cur.totalObtained + row.obtainedMarks);
      cur.totalMax = round2(cur.totalMax + row.totalMarks);
      if (row.rank === 1) cur.firstPlaceCount += 1;
      if (exam.examType === 'WEEKLY') cur.weeklyCount += 1;
      else if (exam.examType === 'MONTHLY') cur.monthlyCount += 1;
      else if (exam.examType === 'MODEL_TEST') cur.modelTestCount += 1;
      acc.set(row.studentId, cur);
    }
  }

  const list: ClassLeaderboardEntry[] = Array.from(acc.values()).map((entry) => {
    const averagePercentage =
      entry.totalMax > 0 ? round2((entry.totalObtained / entry.totalMax) * 100) : 0;
    return {
      rank: 0,
      ...entry,
      averagePercentage,
      grade: calculateLetterGrade(averagePercentage),
    };
  });

  list.sort((a, b) => {
    if (b.averagePercentage !== a.averagePercentage) return b.averagePercentage - a.averagePercentage;
    if (b.firstPlaceCount !== a.firstPlaceCount) return b.firstPlaceCount - a.firstPlaceCount;
    if (b.totalObtained !== a.totalObtained) return b.totalObtained - a.totalObtained;
    return a.studentId.localeCompare(b.studentId);
  });

  list.forEach((entry, idx) => {
    entry.rank = idx + 1;
  });

  return list;
}

/**
 * Computes the Overall Coaching Leaderboard across ALL classes.
 * Primary ranking criterion (per coaching rule): Who finished 1st in their class the MOST times
 * across Weekly Exams, Monthly Exams, and Model Tests!
 * Tie-breakers: highest averagePercentage -> most examsTaken -> studentId ASC.
 */
export function computeOverallCoachingLeaderboard(params: {
  exams: ExamRecord[];
  scores: ExamScore[];
  students: Pick<Student, 'studentId' | 'fullName' | 'currentClass' | 'status'>[];
  examType?: ExamType | 'ALL';
  year?: number | 'ALL';
  month?: number | 'ALL';
}): { leaderboard: OverallCoachingLeaderboardEntry[]; totalExamsConsidered: number } {
  const { exams, scores, students, examType = 'ALL', year = 'ALL', month = 'ALL' } = params;
  const filteredExams = filterExamsByPeriod(exams, { className: 'ALL', examType, year, month });
  const studentMap = new Map(students.map((s) => [s.studentId, s]));

  const acc = new Map<
    string,
    {
      studentId: string;
      fullName: string;
      currentClass: string;
      firstPlaceCount: number;
      examsTaken: number;
      totalObtained: number;
      totalMax: number;
      weeklyFirsts: number;
      monthlyFirsts: number;
      modelTestFirsts: number;
    }
  >();

  for (const exam of filteredExams) {
    const rankings = computeExamRankings(exam, scores, students);
    for (const row of rankings) {
      if (row.absent) continue;
      const st = studentMap.get(row.studentId);
      if (!st) continue;
      const cur = acc.get(row.studentId) ?? {
        studentId: st.studentId,
        fullName: st.fullName,
        currentClass: st.currentClass,
        firstPlaceCount: 0,
        examsTaken: 0,
        totalObtained: 0,
        totalMax: 0,
        weeklyFirsts: 0,
        monthlyFirsts: 0,
        modelTestFirsts: 0,
      };
      cur.examsTaken += 1;
      cur.totalObtained = round2(cur.totalObtained + row.obtainedMarks);
      cur.totalMax = round2(cur.totalMax + row.totalMarks);
      if (row.rank === 1) {
        cur.firstPlaceCount += 1;
        if (exam.examType === 'WEEKLY') cur.weeklyFirsts += 1;
        else if (exam.examType === 'MONTHLY') cur.monthlyFirsts += 1;
        else if (exam.examType === 'MODEL_TEST') cur.modelTestFirsts += 1;
      }
      acc.set(row.studentId, cur);
    }
  }

  const leaderboard: OverallCoachingLeaderboardEntry[] = Array.from(acc.values()).map((entry) => {
    const averagePercentage =
      entry.totalMax > 0 ? round2((entry.totalObtained / entry.totalMax) * 100) : 0;
    return {
      rank: 0,
      ...entry,
      averagePercentage,
      grade: calculateLetterGrade(averagePercentage),
    };
  });

  leaderboard.sort((a, b) => {
    if (b.firstPlaceCount !== a.firstPlaceCount) return b.firstPlaceCount - a.firstPlaceCount;
    if (b.averagePercentage !== a.averagePercentage) return b.averagePercentage - a.averagePercentage;
    if (b.examsTaken !== a.examsTaken) return b.examsTaken - a.examsTaken;
    return a.studentId.localeCompare(b.studentId);
  });

  leaderboard.forEach((entry, idx) => {
    entry.rank = idx + 1;
  });

  return { leaderboard, totalExamsConsidered: filteredExams.length };
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function computeStudentOfTheMonth(
  exams: ExamRecord[],
  scores: ExamScore[],
  students: Pick<Student, 'studentId' | 'fullName' | 'currentClass' | 'status'>[],
  year: number,
  month: number
): StudentHonorSpotlight {
  const { leaderboard, totalExamsConsidered } = computeOverallCoachingLeaderboard({
    exams,
    scores,
    students,
    year,
    month,
  });
  const label = `${MONTH_NAMES[Math.max(0, Math.min(11, month - 1))]} ${year}`;
  return {
    periodLabel: label,
    winner: leaderboard[0] ?? null,
    runnersUp: leaderboard.slice(1, 4),
    leaderboard,
    totalExamsConsidered,
  };
}

export function computeStudentOfTheYear(
  exams: ExamRecord[],
  scores: ExamScore[],
  students: Pick<Student, 'studentId' | 'fullName' | 'currentClass' | 'status'>[],
  year: number
): StudentHonorSpotlight {
  const { leaderboard, totalExamsConsidered } = computeOverallCoachingLeaderboard({
    exams,
    scores,
    students,
    year,
    month: 'ALL',
  });
  return {
    periodLabel: `Academic Year ${year}`,
    winner: leaderboard[0] ?? null,
    runnersUp: leaderboard.slice(1, 4),
    leaderboard,
    totalExamsConsidered,
  };
}

/**
 * Generates an individual student's complete Academic Report Card.
 */
export function buildStudentReportCard(params: {
  student: Pick<Student, 'studentId' | 'fullName' | 'currentClass' | 'academicGroup' | 'institution'>;
  exams: ExamRecord[];
  scores: ExamScore[];
  subjects: Pick<Subject, 'subjectId' | 'name' | 'code'>[];
  attendanceSessions: Pick<AttendanceSession, 'personId' | 'personType' | 'date' | 'status'>[];
  allStudents: Pick<Student, 'studentId' | 'fullName' | 'currentClass' | 'status'>[];
  year?: number | 'ALL';
  month?: number | 'ALL';
  examType?: ExamType | 'ALL';
}): StudentReportCard {
  const {
    student,
    exams,
    scores,
    subjects,
    attendanceSessions,
    allStudents,
    year = 'ALL',
    month = 'ALL',
    examType = 'ALL',
  } = params;

  const subjectMap = new Map(subjects.map((s) => [s.subjectId, s]));
  const filteredExams = filterExamsByPeriod(exams, {
    className: student.currentClass,
    examType,
    year,
    month,
  }).sort((a, b) => b.examDate.localeCompare(a.examDate));

  const rows: StudentReportCardExamRow[] = [];
  const byExamType: StudentReportCard['byExamType'] = {
    WEEKLY: { count: 0, totalObtained: 0, totalMax: 0, averagePercentage: 0, firstPlaces: 0 },
    MONTHLY: { count: 0, totalObtained: 0, totalMax: 0, averagePercentage: 0, firstPlaces: 0 },
    MODEL_TEST: { count: 0, totalObtained: 0, totalMax: 0, averagePercentage: 0, firstPlaces: 0 },
  };
  const subjectAcc = new Map<
    string,
    { subjectName: string; examsTaken: number; totalObtained: number; totalMax: number }
  >();

  let examsTaken = 0;
  let examsAbsent = 0;
  let totalObtained = 0;
  let totalMax = 0;
  let firstPlaceCount = 0;

  for (const exam of filteredExams) {
    const score = scores.find((s) => s.examId === exam.examId && s.studentId === student.studentId);
    if (!score) continue;

    const rankings = computeExamRankings(exam, scores, allStudents);
    const presentCount = rankings.filter((r) => !r.absent).length;
    const myRankEntry = rankings.find((r) => r.studentId === student.studentId);
    const subjectObj = exam.subjectId ? subjectMap.get(exam.subjectId) : undefined;
    const subjectName = subjectObj ? `${subjectObj.name} (${subjectObj.code})` : 'Combined / All Subjects';
    const passPct = exam.totalMarks > 0 ? round2((exam.passMarks / exam.totalMarks) * 100) : 33;

    if (score.absent) {
      examsAbsent += 1;
      rows.push({
        examId: exam.examId,
        title: exam.title,
        examType: exam.examType,
        examDate: exam.examDate,
        subjectName,
        totalMarks: exam.totalMarks,
        passMarks: exam.passMarks,
        obtainedMarks: 0,
        percentage: 0,
        grade: { letter: 'F', gpa: 0, passed: false },
        absent: true,
        classRank: null,
        totalParticipants: presentCount,
        remarks: score.remarks,
      });
      continue;
    }

    const pct = computeExamPercentage(score.obtainedMarks, exam.totalMarks);
    const grade = calculateLetterGrade(pct, passPct);
    const classRank = myRankEntry?.rank ?? null;

    examsTaken += 1;
    totalObtained = round2(totalObtained + score.obtainedMarks);
    totalMax = round2(totalMax + exam.totalMarks);
    if (classRank === 1) firstPlaceCount += 1;

    const bucket = byExamType[exam.examType];
    bucket.count += 1;
    bucket.totalObtained = round2(bucket.totalObtained + score.obtainedMarks);
    bucket.totalMax = round2(bucket.totalMax + exam.totalMarks);
    if (classRank === 1) bucket.firstPlaces += 1;

    const subBucket = subjectAcc.get(subjectName) ?? {
      subjectName,
      examsTaken: 0,
      totalObtained: 0,
      totalMax: 0,
    };
    subBucket.examsTaken += 1;
    subBucket.totalObtained = round2(subBucket.totalObtained + score.obtainedMarks);
    subBucket.totalMax = round2(subBucket.totalMax + exam.totalMarks);
    subjectAcc.set(subjectName, subBucket);

    rows.push({
      examId: exam.examId,
      title: exam.title,
      examType: exam.examType,
      examDate: exam.examDate,
      subjectName,
      totalMarks: exam.totalMarks,
      passMarks: exam.passMarks,
      obtainedMarks: round2(score.obtainedMarks),
      percentage: pct,
      grade,
      absent: false,
      classRank,
      totalParticipants: presentCount,
      remarks: score.remarks,
    });
  }

  (['WEEKLY', 'MONTHLY', 'MODEL_TEST'] as ExamType[]).forEach((t) => {
    const b = byExamType[t];
    b.averagePercentage = b.totalMax > 0 ? round2((b.totalObtained / b.totalMax) * 100) : 0;
  });

  const subjectAverages = Array.from(subjectAcc.values())
    .map((s) => {
      const averagePercentage = s.totalMax > 0 ? round2((s.totalObtained / s.totalMax) * 100) : 0;
      return {
        ...s,
        averagePercentage,
        grade: calculateLetterGrade(averagePercentage),
      };
    })
    .sort((a, b) => b.averagePercentage - a.averagePercentage);

  const classBoard = computeClassLeaderboard({
    exams,
    scores,
    students: allStudents,
    className: student.currentClass,
    examType,
    year,
    month,
  });
  const myClassEntry = classBoard.find((e) => e.studentId === student.studentId);

  const studentAtt = attendanceSessions.filter((a) => {
    if (a.personType !== 'STUDENT' || a.personId !== student.studentId) return false;
    const [yStr, mStr] = (a.date || '').split('-');
    if (year !== 'ALL' && Number(yStr) !== year) return false;
    if (month !== 'ALL' && Number(mStr) !== month) return false;
    return true;
  });
  const attendancePresent = studentAtt.filter(
    (a) => a.status === 'Present' || a.status === 'Late' || a.status === 'Incomplete Session'
  ).length;
  const attendanceTotal = studentAtt.length;
  const attendanceRate =
    attendanceTotal > 0 ? Math.round((attendancePresent / attendanceTotal) * 100) : 0;

  const overallPercentage = totalMax > 0 ? round2((totalObtained / totalMax) * 100) : 0;
  const periodLabel =
    year !== 'ALL' && month !== 'ALL'
      ? `${MONTH_NAMES[Math.max(0, Math.min(11, month - 1))]} ${year}`
      : year !== 'ALL'
        ? `Academic Year ${year}`
        : 'All Recorded Terms';

  return {
    studentId: student.studentId,
    fullName: student.fullName,
    currentClass: student.currentClass,
    academicGroup: student.academicGroup,
    institution: student.institution,
    periodLabel,
    exams: rows,
    byExamType,
    subjectAverages,
    summary: {
      examsTaken,
      examsAbsent,
      totalObtained,
      totalMax,
      overallPercentage,
      overallGrade: calculateLetterGrade(overallPercentage),
      firstPlaceCount,
      classRank: myClassEntry?.rank ?? null,
      classSize: classBoard.length,
      attendanceTotal,
      attendancePresent,
      attendanceRate,
    },
  };
}
