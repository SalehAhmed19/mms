import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  ClipboardCheck,
  Crown,
  Download,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import type { ExamRecord, ExamScore, ExamType, StudentStatus } from '../../types/mms';
import {
  AccessRestrictedPanel,
  Button,
  Card,
  EmptyState,
  Field,
  LoadingSkeleton,
  Modal,
  PageHeader,
  StatusBadge,
  inputClass,
  selectClass,
} from '../../components/ui/primitives';
import {
  buildStudentReportCard,
  calculateLetterGrade,
  computeClassLeaderboard,
  computeExamPercentage,
  computeStudentOfTheMonth,
  computeStudentOfTheYear,
  EXAM_TYPE_LABELS,
  type StudentReportCard,
} from '../../lib/academicReports';
import { getDhakaDateString } from '../../lib/businessRules';
import {
  buildAcademicEvaluationSummary,
  downloadStudentReportCardPdf,
} from '../../lib/reportCardPdf';
import { exportToCsv, formatMonthYear } from '../../lib/utils';

interface AcademicReportsPayload {
  exams: ExamRecord[];
  examScores: ExamScore[];
  students: Array<{
    studentId: string;
    fullName: string;
    currentClass: string;
    academicGroup: string;
    academicLevel?: string;
    institution: string;
    guardianName?: string;
    guardianPhone?: string;
    admissionDate?: string;
    status: StudentStatus;
    batchIds: string[];
    subjectIds: string[];
  }>;
  batches: Array<{
    batchId: string;
    name: string;
    className: string;
    subjectIds: string[];
  }>;
  subjects: Array<{
    subjectId: string;
    code: string;
    name: string;
    className?: string;
  }>;
  attendanceSessions: Array<{
    personId: string;
    personType: string;
    date: string;
    status: string;
  }>;
  institution: {
    nameEn: string;
    nameBn: string;
    address?: string;
    phone?: string;
    email?: string;
  };
}

interface ScoreDraftRow {
  studentId: string;
  obtainedMarks: string;
  absent: boolean;
  remarks: string;
}

const MONTH_OPTIONS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

export function AcademicReportsGeneratorPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const today = getDhakaDateString();
  const defaultYear = Number(today.slice(0, 4));
  const defaultMonth = Number(today.slice(5, 7));

  const [activeTab, setActiveTab] = useState<'exams' | 'classLeaderboard' | 'overallCoaching'>('exams');

  // Filters
  const [examClassFilter, setExamClassFilter] = useState('ALL');
  const [examTypeFilter, setExamTypeFilter] = useState<'ALL' | ExamType>('ALL');
  const [lbClassFilter, setLbClassFilter] = useState('ALL');
  const [lbExamType, setLbExamType] = useState<'ALL' | ExamType>('ALL');
  const [lbMonth, setLbMonth] = useState<string>('ALL');
  const [lbYear, setLbYear] = useState<number>(defaultYear);
  const [overallMonth, setOverallMonth] = useState<number>(defaultMonth);
  const [overallYear, setOverallYear] = useState<number>(defaultYear);

  // Create / Edit Exam Modal
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<ExamRecord | null>(null);
  const [deleteExamTarget, setDeleteExamTarget] = useState<ExamRecord | null>(null);
  const [title, setTitle] = useState('');
  const [examType, setExamType] = useState<ExamType>('WEEKLY');
  const [className, setClassName] = useState('');
  const [batchId, setBatchId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [examDate, setExamDate] = useState(today);
  const [totalMarks, setTotalMarks] = useState('100');
  const [passMarks, setPassMarks] = useState('33');
  const [remarks, setRemarks] = useState('');

  // Marks Entry Modal
  const [marksExam, setMarksExam] = useState<ExamRecord | null>(null);
  const [scoreDrafts, setScoreDrafts] = useState<Record<string, ScoreDraftRow>>({});

  // Report Card Modal & Direct A4 PDF Download
  const [reportCardStudentId, setReportCardStudentId] = useState<string | null>(null);
  const [downloadingPdfFor, setDownloadingPdfFor] = useState<string | null>(null);

  const canRead = can('academics.read');
  const canWrite = can('academics.write');

  const query = useQuery({
    queryKey: ['academic-reports-exams'],
    queryFn: async () => {
      const res = await apiRequest<AcademicReportsPayload>('/academics/exams');
      return res.data!;
    },
    enabled: canRead,
  });

  const data = query.data;

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    (data?.students || []).forEach((s) => s.currentClass && set.add(s.currentClass));
    (data?.batches || []).forEach((b) => b.className && set.add(b.className));
    (data?.exams || []).forEach((e) => e.className && set.add(e.className));
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [data]);

  const effectiveLbClass = useMemo(() => {
    if (lbClassFilter !== 'ALL') return lbClassFilter;
    return classOptions[0] || '';
  }, [lbClassFilter, classOptions]);

  const yearOptions = useMemo(() => {
    const set = new Set<number>([defaultYear, defaultYear - 1]);
    (data?.exams || []).forEach((e) => {
      const yr = Number(e.examDate.slice(0, 4));
      if (Number.isFinite(yr) && yr > 2000) set.add(yr);
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [data, defaultYear]);

  const batchMap = useMemo(
    () => new Map((data?.batches || []).map((b) => [b.batchId, b])),
    [data]
  );
  const subjectMap = useMemo(
    () => new Map((data?.subjects || []).map((s) => [s.subjectId, s])),
    [data]
  );

  const saveExamMutation = useMutation({
    mutationFn: () => {
      const payload = {
        title: title.trim(),
        examType,
        className: className.trim(),
        batchId: batchId || undefined,
        subjectId: subjectId || undefined,
        examDate,
        totalMarks: Number(totalMarks),
        passMarks: Number(passMarks),
        remarks: remarks.trim() || undefined,
      };
      if (editingExam) {
        return apiRequest(`/academics/exams/${editingExam.examId}`, {
          method: 'PATCH',
          body: payload,
        });
      }
      return apiRequest('/academics/exams', {
        method: 'POST',
        body: payload,
      });
    },
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Exam saved' });
      queryClient.invalidateQueries({ queryKey: ['academic-reports-exams'] });
      setExamModalOpen(false);
      setEditingExam(null);
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Save failed', description: err.message }),
  });

  const deleteExamMutation = useMutation({
    mutationFn: (examId: string) => apiRequest(`/academics/exams/${examId}`, { method: 'DELETE' }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Exam removed' });
      queryClient.invalidateQueries({ queryKey: ['academic-reports-exams'] });
      setDeleteExamTarget(null);
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Delete failed', description: err.message }),
  });

  const saveScoresMutation = useMutation({
    mutationFn: () => {
      if (!marksExam) throw new Error('No exam selected');
      const entries = Object.values(scoreDrafts)
        .filter((row) => row.absent || row.obtainedMarks.trim() !== '')
        .map((row) => ({
          studentId: row.studentId,
          obtainedMarks: row.absent ? 0 : Number(row.obtainedMarks),
          absent: row.absent,
          remarks: row.remarks.trim() || undefined,
        }));
      return apiRequest(`/academics/exams/${marksExam.examId}/scores`, {
        method: 'PUT',
        body: { entries },
      });
    },
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Exam marks saved' });
      queryClient.invalidateQueries({ queryKey: ['academic-reports-exams'] });
      setMarksExam(null);
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Could not save marks', description: err.message }),
  });

  const openCreateExam = () => {
    setEditingExam(null);
    setTitle('');
    setExamType('WEEKLY');
    setClassName(classOptions[0] || '');
    setBatchId('');
    setSubjectId('');
    setExamDate(today);
    setTotalMarks('50');
    setPassMarks('17');
    setRemarks('');
    setExamModalOpen(true);
  };

  const openEditExam = (ex: ExamRecord) => {
    setEditingExam(ex);
    setTitle(ex.title);
    setExamType(ex.examType);
    setClassName(ex.className);
    setBatchId(ex.batchId || '');
    setSubjectId(ex.subjectId || '');
    setExamDate(ex.examDate);
    setTotalMarks(String(ex.totalMarks));
    setPassMarks(String(ex.passMarks));
    setRemarks(ex.remarks || '');
    setExamModalOpen(true);
  };

  const openMarksEntry = (ex: ExamRecord) => {
    const existingScores = new Map(
      (data?.examScores || [])
        .filter((sc) => sc.examId === ex.examId)
        .map((sc) => [sc.studentId, sc])
    );
    const matchingStudents = (data?.students || []).filter((st) => {
      if (ex.batchId && st.batchIds.includes(ex.batchId)) return true;
      return st.currentClass.trim().toLowerCase() === ex.className.trim().toLowerCase();
    });
    const drafts: Record<string, ScoreDraftRow> = {};
    for (const st of matchingStudents) {
      const sc = existingScores.get(st.studentId);
      drafts[st.studentId] = {
        studentId: st.studentId,
        obtainedMarks: sc ? String(sc.obtainedMarks) : '',
        absent: sc ? Boolean(sc.absent) : false,
        remarks: sc?.remarks || '',
      };
    }
    setScoreDrafts(drafts);
    setMarksExam(ex);
  };

  const filteredExams = useMemo(() => {
    return (data?.exams || []).filter((e) => {
      if (examClassFilter !== 'ALL' && e.className !== examClassFilter) return false;
      if (examTypeFilter !== 'ALL' && e.examType !== examTypeFilter) return false;
      return true;
    });
  }, [data, examClassFilter, examTypeFilter]);

  const classLeaderboard = useMemo(() => {
    if (!data || !effectiveLbClass) return [];
    return computeClassLeaderboard({
      exams: data.exams || [],
      scores: data.examScores || [],
      students: data.students || [],
      className: effectiveLbClass,
      examType: lbExamType,
      year: lbYear,
      month: lbMonth === 'ALL' ? undefined : Number(lbMonth),
    });
  }, [data, effectiveLbClass, lbExamType, lbYear, lbMonth]);

  const studentOfMonth = useMemo(() => {
    if (!data) return null;
    return computeStudentOfTheMonth(data.exams || [], data.examScores || [], data.students || [], overallYear, overallMonth);
  }, [data, overallYear, overallMonth]);

  const studentOfYear = useMemo(() => {
    if (!data) return null;
    return computeStudentOfTheYear(data.exams || [], data.examScores || [], data.students || [], overallYear);
  }, [data, overallYear]);

  const activeReportCard: StudentReportCard | null = useMemo(() => {
    if (!data || !reportCardStudentId) return null;
    const student = (data.students || []).find((s) => s.studentId === reportCardStudentId);
    if (!student) return null;
    return buildStudentReportCard({
      student: {
        ...student,
        academicGroup: student.academicGroup as 'Science' | 'Commerce' | 'Humanities' | 'General',
      },
      exams: data.exams || [],
      scores: data.examScores || [],
      subjects: data.subjects || [],
      attendanceSessions: (data.attendanceSessions || []).map((a) => ({
        personId: a.personId,
        personType: a.personType as 'STUDENT' | 'TEACHER' | 'STAFF',
        date: a.date,
        status: a.status as 'Present' | 'Absent' | 'Late' | 'Left Early' | 'Incomplete Session' | 'Excused',
      })),
      allStudents: data.students || [],
    });
  }, [data, reportCardStudentId]);

  const activeReportCardStudent = useMemo(() => {
    if (!data || !reportCardStudentId) return null;
    return (data.students || []).find((s) => s.studentId === reportCardStudentId) || null;
  }, [data, reportCardStudentId]);

  const handleDownloadStudentReportCardPdf = async (studentId: string) => {
    if (!data) return;
    const student = (data.students || []).find((s) => s.studentId === studentId);
    if (!student) return;
    setDownloadingPdfFor(studentId);
    try {
      const card =
        activeReportCard && activeReportCard.studentId === studentId
          ? activeReportCard
          : buildStudentReportCard({
              student: {
                ...student,
                academicGroup: student.academicGroup as 'Science' | 'Commerce' | 'Humanities' | 'General',
              },
              exams: data.exams || [],
              scores: data.examScores || [],
              subjects: data.subjects || [],
              attendanceSessions: (data.attendanceSessions || []).map((a) => ({
                personId: a.personId,
                personType: a.personType as 'STUDENT' | 'TEACHER' | 'STAFF',
                date: a.date,
                status: a.status as 'Present' | 'Absent' | 'Late' | 'Left Early' | 'Incomplete Session' | 'Excused',
              })),
              allStudents: data.students || [],
            });

      const batchNameMap = new Map((data.batches || []).map((b) => [b.batchId, b.name]));
      const batchNames = (student.batchIds || [])
        .map((bid) => batchNameMap.get(bid))
        .filter((name): name is string => Boolean(name));

      const fileName = await downloadStudentReportCardPdf({
        reportCard: card,
        institution: data.institution,
        studentMeta: {
          guardianName: student.guardianName,
          guardianPhone: student.guardianPhone,
          academicLevel: student.academicLevel,
          admissionDate: student.admissionDate,
          batchNames,
        },
        generatedDate: today,
      });
      notify({
        variant: 'success',
        title: 'A4 PDF Report Card downloaded',
        description: fileName,
      });
    } catch (err) {
      notify({
        variant: 'error',
        title: 'PDF generation failed',
        description: (err as Error).message || 'Failed to generate A4 PDF report card',
      });
    } finally {
      setDownloadingPdfFor(null);
    }
  };

  const marksEligibleStudents = useMemo(() => {
    if (!marksExam || !data) return [];
    return data.students.filter((st) => {
      if (marksExam.batchId && st.batchIds.includes(marksExam.batchId)) return true;
      return st.currentClass.trim().toLowerCase() === marksExam.className.trim().toLowerCase();
    });
  }, [marksExam, data]);

  if (!canRead) return <AccessRestrictedPanel />;

  const handleExportLeaderboardCsv = () => {
    if (activeTab === 'classLeaderboard') {
      exportToCsv(
        `mentorium-class-leaderboard-${effectiveLbClass.replace(/\s+/g, '-')}`,
        classLeaderboard.map((e) => ({
          Rank: e.rank,
          StudentID: e.studentId,
          FullName: e.fullName,
          Class: e.currentClass,
          ExamsTaken: e.examsTaken,
          TotalObtained: e.totalObtained,
          TotalPossible: e.totalMax,
          AveragePercent: e.averagePercentage,
          Grade: e.grade.letter,
          FirstPlaceCount: e.firstPlaceCount,
        }))
      );
    } else if (activeTab === 'overallCoaching' && studentOfYear) {
      exportToCsv(
        `mentorium-overall-leaderboard-${overallYear}`,
        studentOfYear.leaderboard.map((e) => ({
          OverallRank: e.rank,
          StudentID: e.studentId,
          FullName: e.fullName,
          Class: e.currentClass,
          ClassFirstPlaces: e.firstPlaceCount,
          WeeklyFirsts: e.weeklyFirsts,
          MonthlyFirsts: e.monthlyFirsts,
          ModelTestFirsts: e.modelTestFirsts,
          ExamsTaken: e.examsTaken,
          AveragePercent: e.averagePercentage,
          Grade: e.grade.letter,
        }))
      );
    }
  };

  return (
    <div className="space-y-5">
      <div className="no-print">
        <PageHeader
          title="Academic Report Generator & Leaderboards"
          description="Record Weekly, Monthly, and Model Test marks, generate printable Student Report Cards, and track Class-Wise & Overall Coaching Leaderboards."
          actions={
            <>
              {(activeTab === 'classLeaderboard' || activeTab === 'overallCoaching') && (
                <Button variant="outline" size="sm" onClick={handleExportLeaderboardCsv}>
                  <FileSpreadsheet className="h-4 w-4" />
                  Export CSV
                </Button>
              )}
              {canWrite && (
                <Button size="sm" onClick={openCreateExam}>
                  <Plus className="h-4 w-4" />
                  Create Exam
                </Button>
              )}
            </>
          }
        />

        {/* Primary Tab Bar */}
        <div className="flex flex-wrap items-center gap-2 mb-5">
          <button
            type="button"
            onClick={() => setActiveTab('exams')}
            className={`h-9 px-4 rounded-[8px] text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'exams'
                ? 'bg-[#4263EB] text-white'
                : 'bg-white border border-[#E7EBF2] text-[#64748B] hover:text-[#172033]'
            }`}
          >
            <ClipboardCheck className="h-4 w-4" />
            Exams &amp; Marks Entry ({data?.exams.length || 0})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('classLeaderboard')}
            className={`h-9 px-4 rounded-[8px] text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'classLeaderboard'
                ? 'bg-[#4263EB] text-white'
                : 'bg-white border border-[#E7EBF2] text-[#64748B] hover:text-[#172033]'
            }`}
          >
            <Trophy className="h-4 w-4" />
            Class-Wise Leaderboard &amp; Report Cards
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('overallCoaching')}
            className={`h-9 px-4 rounded-[8px] text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'overallCoaching'
                ? 'bg-[#4263EB] text-white'
                : 'bg-white border border-[#E7EBF2] text-[#64748B] hover:text-[#172033]'
            }`}
          >
            <Crown className="h-4 w-4" />
            Overall Coaching Leaderboard
          </button>
        </div>
      </div>

      {query.isLoading ? (
        <Card className="p-4">
          <LoadingSkeleton rows={6} />
        </Card>
      ) : activeTab === 'exams' ? (
        /* ================= TAB 1: EXAMS & MARKS ENTRY ================= */
        <div className="space-y-4">
          <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(['ALL', 'WEEKLY', 'MONTHLY', 'MODEL_TEST'] as const).map((et) => (
                <button
                  key={et}
                  type="button"
                  onClick={() => setExamTypeFilter(et)}
                  className={`h-8 px-3 rounded-[8px] text-[12px] font-semibold cursor-pointer ${
                    examTypeFilter === et
                      ? 'bg-[#EEF2FF] text-[#4263EB]'
                      : 'text-[#64748B] hover:bg-[#F8FAFC]'
                  }`}
                >
                  {et === 'ALL' ? 'All Exam Types' : EXAM_TYPE_LABELS[et].en}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Filter exams by class"
                value={examClassFilter}
                onChange={(e) => setExamClassFilter(e.target.value)}
                className="h-9 px-3 text-[13px] border border-[#E7EBF2] rounded-[8px] bg-white text-[#172033]"
              >
                <option value="ALL">All Classes</option>
                {classOptions.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
            </div>
          </Card>

          <Card className="overflow-hidden">
            {filteredExams.length === 0 ? (
              <EmptyState
                title="No exams recorded yet"
                description="Create a Weekly Exam, Monthly Exam, or Model Test and enter student marks to generate rankings and report cards."
                action={
                  canWrite && (
                    <Button size="sm" onClick={openCreateExam}>
                      <Plus className="h-4 w-4" />
                      Create First Exam
                    </Button>
                  )
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                      <th className="px-4 py-3">Exam</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Class &amp; Subject</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3 text-right">Marks</th>
                      <th className="px-4 py-3 text-right">Graded</th>
                      <th className="px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7EBF2]">
                    {filteredExams.map((ex) => {
                      const examScores = (data?.examScores || []).filter((s) => s.examId === ex.examId);
                      const sub = ex.subjectId ? subjectMap.get(ex.subjectId) : undefined;
                      const batch = ex.batchId ? batchMap.get(ex.batchId) : undefined;
                      const topScore = examScores
                        .filter((s) => !s.absent)
                        .sort((a, b) => b.obtainedMarks - a.obtainedMarks)[0];
                      const topStudent = topScore
                        ? data?.students.find((st) => st.studentId === topScore.studentId)
                        : undefined;
                      return (
                        <tr key={ex.examId} className="hover:bg-[#F8FAFC]">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#172033]">{ex.title}</div>
                            <div className="text-[12px] text-[#64748B]">
                              <span className="font-mono text-[#4263EB]">{ex.examId}</span>
                              {topStudent && topScore && (
                                <span>
                                  {' '}
                                  · Top: {topStudent.fullName} ({topScore.obtainedMarks}/{ex.totalMarks})
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge
                              status={EXAM_TYPE_LABELS[ex.examType].en}
                              tone={
                                ex.examType === 'MODEL_TEST'
                                  ? 'success'
                                  : ex.examType === 'MONTHLY'
                                    ? 'info'
                                    : 'neutral'
                              }
                            />
                          </td>
                          <td className="px-4 py-3 text-[#172033]">
                            <div className="font-medium">{ex.className}</div>
                            <div className="text-[12px] text-[#64748B]">
                              {sub ? `${sub.name} (${sub.code})` : 'Combined Exam'}
                              {batch ? ` · ${batch.name}` : ''}
                            </div>
                          </td>
                          <td className="px-4 py-3 tabular-nums text-[#64748B] whitespace-nowrap">
                            {ex.examDate}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <div className="font-semibold text-[#172033]">{ex.totalMarks}</div>
                            <div className="text-[11px] text-[#64748B]">Pass: {ex.passMarks}</div>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#243B64]">
                            {examScores.length}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              {canWrite && (
                                <Button size="sm" variant="secondary" onClick={() => openMarksEntry(ex)}>
                                  <ClipboardCheck className="h-3.5 w-3.5" />
                                  Enter Marks
                                </Button>
                              )}
                              {canWrite && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openEditExam(ex)}
                                  aria-label={`Edit ${ex.title}`}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              {canWrite && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setDeleteExamTarget(ex)}
                                  aria-label={`Delete ${ex.title}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-[#D94848]" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : activeTab === 'classLeaderboard' ? (
        /* ================= TAB 2: CLASS-WISE LEADERBOARD & REPORT CARDS ================= */
        <div className="space-y-5">
          <Card className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Field label="Class">
              <select
                value={effectiveLbClass}
                onChange={(e) => setLbClassFilter(e.target.value)}
                className={selectClass}
              >
                {classOptions.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Exam Category">
              <select
                value={lbExamType}
                onChange={(e) => setLbExamType(e.target.value as 'ALL' | ExamType)}
                className={selectClass}
              >
                <option value="ALL">All Exams (Weekly + Monthly + Model)</option>
                <option value="WEEKLY">Weekly Exams Only</option>
                <option value="MONTHLY">Monthly Exams Only</option>
                <option value="MODEL_TEST">Model Tests Only</option>
              </select>
            </Field>
            <Field label="Month">
              <select
                value={lbMonth}
                onChange={(e) => setLbMonth(e.target.value)}
                className={selectClass}
              >
                <option value="ALL">Full Year</option>
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={String(m.value)}>
                    {m.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Year">
              <select
                value={lbYear}
                onChange={(e) => setLbYear(Number(e.target.value))}
                className={selectClass}
              >
                {yearOptions.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </Field>
          </Card>

          {/* Top 3 Class Performers */}
          {classLeaderboard.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {classLeaderboard.slice(0, 3).map((entry) => (
                <Card key={entry.studentId} className="p-5 flex flex-col justify-between gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[12px] font-semibold uppercase tracking-wider text-[#64748B]">
                        {entry.rank === 1 ? '1st in Class' : entry.rank === 2 ? '2nd in Class' : '3rd in Class'}
                      </div>
                      <h3 className="text-[17px] font-bold text-[#243B64] mt-0.5">{entry.fullName}</h3>
                      <p className="text-[12px] text-[#64748B]">
                        <span className="font-mono font-semibold text-[#4263EB]">{entry.studentId}</span> ·{' '}
                        {entry.currentClass}
                      </p>
                    </div>
                    <div
                      className={`h-10 w-10 rounded-[10px] flex items-center justify-center font-bold text-[15px] tabular-nums shrink-0 ${
                        entry.rank === 1
                          ? 'bg-[#FFF6E5] text-[#D99020]'
                          : entry.rank === 2
                            ? 'bg-[#EEF2FF] text-[#4263EB]'
                            : 'bg-[#F1F5F9] text-[#64748B]'
                      }`}
                    >
                      #{entry.rank}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#E7EBF2] text-[12px]">
                    <div>
                      <div className="text-[#64748B]">Average</div>
                      <div className="font-bold text-[#15966A] text-[15px] tabular-nums">
                        {entry.averagePercentage}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[#64748B]">Grade</div>
                      <div className="font-bold text-[#243B64] text-[15px]">{entry.grade.letter}</div>
                    </div>
                    <div>
                      <div className="text-[#64748B]">1st Places</div>
                      <div className="font-bold text-[#D99020] text-[15px] tabular-nums">
                        {entry.firstPlaceCount}
                      </div>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full"
                    onClick={() => setReportCardStudentId(entry.studentId)}
                  >
                    <Award className="h-3.5 w-3.5" />
                    Generate Report Card
                  </Button>
                </Card>
              ))}
            </div>
          )}

          {/* Full Class Leaderboard Table */}
          <Card className="overflow-hidden">
            {classLeaderboard.length === 0 ? (
              <EmptyState
                title={`No exam scores for ${effectiveLbClass || 'selected class'}`}
                description="Enter student marks for Weekly, Monthly, or Model Test exams in this class to populate the leaderboard."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                      <th className="px-4 py-3">Rank</th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3 text-right">Exams</th>
                      <th className="px-4 py-3 text-right">Total Marks</th>
                      <th className="px-4 py-3 text-right">Average %</th>
                      <th className="px-4 py-3 text-center">Grade</th>
                      <th className="px-4 py-3 text-right">Class 1st Places</th>
                      <th className="px-4 py-3">Report Card</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7EBF2]">
                    {classLeaderboard.map((entry) => (
                      <tr key={entry.studentId} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 font-bold tabular-nums text-[#243B64]">#{entry.rank}</td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#172033]">{entry.fullName}</div>
                          <div className="text-[12px] text-[#64748B]">
                            <span className="font-mono text-[#4263EB]">{entry.studentId}</span> · {entry.currentClass}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#64748B]">{entry.examsTaken}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#172033]">
                          {entry.totalObtained} / {entry.totalMax}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-bold text-[#15966A]">
                          {entry.averagePercentage}%
                        </td>
                        <td className="px-4 py-3 text-center font-bold text-[#243B64]">{entry.grade.letter}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#D99020]">
                          {entry.firstPlaceCount}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setReportCardStudentId(entry.studentId)}
                            >
                              <FileText className="h-3.5 w-3.5" />
                              Report Card
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={downloadingPdfFor === entry.studentId}
                              aria-label={`Download A4 PDF Report Card for ${entry.fullName}`}
                              title="Download A4 PDF Report Card"
                              onClick={() => void handleDownloadStudentReportCardPdf(entry.studentId)}
                            >
                              <Download className="h-3.5 w-3.5" />
                              PDF
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : (
        /* ================= TAB 3: OVERALL COACHING LEADERBOARD (STUDENT OF MONTH & YEAR) ================= */
        <div className="space-y-5">
          <Card className="p-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold text-[#243B64]">
                Cross-Class Coaching Honors (Ranked by Most Class 1st-Place Finishes)
              </h2>
              <p className="text-[12px] text-[#64748B] mt-0.5">
                Compares students across all classes — whoever finishes 1st in their class the most times leads the coaching ranking.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Select honor month"
                value={overallMonth}
                onChange={(e) => setOverallMonth(Number(e.target.value))}
                className="h-9 px-3 text-[13px] border border-[#E7EBF2] rounded-[8px] bg-white text-[#172033]"
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Select honor year"
                value={overallYear}
                onChange={(e) => setOverallYear(Number(e.target.value))}
                className="h-9 px-3 text-[13px] border border-[#E7EBF2] rounded-[8px] bg-white text-[#172033]"
              >
                {yearOptions.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </Card>

          {/* Dual Honor Spotlight Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Student of the Month */}
            <Card className="p-6 bg-[#243B64] text-white border-[#243B64]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#93C5FD]">
                    Student of the Month · {formatMonthYear(overallMonth, overallYear)}
                  </div>
                  {studentOfMonth?.winner ? (
                    <>
                      <h3 className="text-[22px] font-bold mt-1">{studentOfMonth.winner.fullName}</h3>
                      <p className="text-[13px] text-white/80 mt-0.5">
                        <span className="font-mono font-semibold text-[#BFDBFE]">
                          {studentOfMonth.winner.studentId}
                        </span>{' '}
                        · {studentOfMonth.winner.currentClass}
                      </p>
                    </>
                  ) : (
                    <p className="text-[14px] text-white/75 mt-2">
                      No exams graded in {formatMonthYear(overallMonth, overallYear)} yet.
                    </p>
                  )}
                </div>
                <div className="h-11 w-11 rounded-[12px] bg-white/15 flex items-center justify-center shrink-0">
                  <Trophy className="h-5 w-5 text-[#FCD34D]" />
                </div>
              </div>

              {studentOfMonth?.winner && (
                <div className="grid grid-cols-3 gap-3 mt-5 pt-4 border-t border-white/15">
                  <div>
                    <div className="text-[11px] text-white/70">Class 1st Places</div>
                    <div className="text-[20px] font-bold text-[#FCD34D] tabular-nums">
                      {studentOfMonth.winner.firstPlaceCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-white/70">Monthly Avg</div>
                    <div className="text-[20px] font-bold tabular-nums">
                      {studentOfMonth.winner.averagePercentage}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-white/70">Breakdown</div>
                    <div className="text-[12px] text-white/90 tabular-nums mt-1">
                      W:{studentOfMonth.winner.weeklyFirsts} · M:{studentOfMonth.winner.monthlyFirsts} · MT:
                      {studentOfMonth.winner.modelTestFirsts}
                    </div>
                  </div>
                </div>
              )}
            </Card>

            {/* Student of the Year */}
            <Card className="p-6 bg-white border-[#E7EBF2]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#4263EB]">
                    Student of the Year · {overallYear}
                  </div>
                  {studentOfYear?.winner ? (
                    <>
                      <h3 className="text-[22px] font-bold text-[#243B64] mt-1">
                        {studentOfYear.winner.fullName}
                      </h3>
                      <p className="text-[13px] text-[#64748B] mt-0.5">
                        <span className="font-mono font-semibold text-[#4263EB]">
                          {studentOfYear.winner.studentId}
                        </span>{' '}
                        · {studentOfYear.winner.currentClass}
                      </p>
                    </>
                  ) : (
                    <p className="text-[14px] text-[#64748B] mt-2">
                      No exams graded in {overallYear} yet.
                    </p>
                  )}
                </div>
                <div className="h-11 w-11 rounded-[12px] bg-[#FFF6E5] flex items-center justify-center shrink-0">
                  <Crown className="h-5 w-5 text-[#D99020]" />
                </div>
              </div>

              {studentOfYear?.winner && (
                <div className="grid grid-cols-3 gap-3 mt-5 pt-4 border-t border-[#E7EBF2]">
                  <div>
                    <div className="text-[11px] text-[#64748B]">Yearly 1st Places</div>
                    <div className="text-[20px] font-bold text-[#D99020] tabular-nums">
                      {studentOfYear.winner.firstPlaceCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#64748B]">Yearly Avg</div>
                    <div className="text-[20px] font-bold text-[#15966A] tabular-nums">
                      {studentOfYear.winner.averagePercentage}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#64748B]">Breakdown</div>
                    <div className="text-[12px] text-[#172033] tabular-nums mt-1">
                      W:{studentOfYear.winner.weeklyFirsts} · M:{studentOfYear.winner.monthlyFirsts} · MT:
                      {studentOfYear.winner.modelTestFirsts}
                    </div>
                  </div>
                </div>
              )}
            </Card>
          </div>

          {/* Full Overall Coaching Leaderboard Table */}
          <Card className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E7EBF2] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#4263EB]" />
                <h3 className="text-[15px] font-semibold text-[#243B64]">
                  Overall Coaching Leaderboard ({overallYear}) — All Classes Combined
                </h3>
              </div>
              <span className="text-[12px] text-[#64748B]">
                Sorted by Class 1st-Place Wins → Average % → Exams Taken
              </span>
            </div>

            {!studentOfYear || studentOfYear.leaderboard.length === 0 ? (
              <EmptyState title={`No exam results recorded for ${overallYear}`} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                      <th className="px-4 py-3">Overall Rank</th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Class</th>
                      <th className="px-4 py-3 text-right">1st-Place Wins</th>
                      <th className="px-4 py-3 text-right">W / M / MT 1sts</th>
                      <th className="px-4 py-3 text-right">Exams</th>
                      <th className="px-4 py-3 text-right">Average %</th>
                      <th className="px-4 py-3 text-center">Grade</th>
                      <th className="px-4 py-3">Report Card</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7EBF2]">
                    {studentOfYear.leaderboard.map((row) => (
                      <tr key={row.studentId} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 font-bold tabular-nums text-[#243B64]">#{row.rank}</td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#172033]">{row.fullName}</div>
                          <div className="font-mono text-[12px] text-[#4263EB]">{row.studentId}</div>
                        </td>
                        <td className="px-4 py-3 text-[#64748B]">{row.currentClass}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-bold text-[#D99020]">
                          {row.firstPlaceCount}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#64748B]">
                          {row.weeklyFirsts} / {row.monthlyFirsts} / {row.modelTestFirsts}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#64748B]">{row.examsTaken}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#15966A]">
                          {row.averagePercentage}%
                        </td>
                        <td className="px-4 py-3 text-center font-bold text-[#243B64]">{row.grade.letter}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setReportCardStudentId(row.studentId)}
                            >
                              <FileText className="h-3.5 w-3.5" />
                              Report Card
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={downloadingPdfFor === row.studentId}
                              aria-label={`Download A4 PDF Report Card for ${row.fullName}`}
                              title="Download A4 PDF Report Card"
                              onClick={() => void handleDownloadStudentReportCardPdf(row.studentId)}
                            >
                              <Download className="h-3.5 w-3.5" />
                              PDF
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ================= CREATE / EDIT EXAM MODAL ================= */}
      <Modal
        open={examModalOpen}
        onClose={() => setExamModalOpen(false)}
        title={editingExam ? `Edit Exam — ${editingExam.examId}` : 'Create New Exam'}
        description="Define Weekly, Monthly, or Model Test details. Marks can be entered immediately after creation."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setExamModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              loading={saveExamMutation.isPending}
              disabled={!title.trim() || !className.trim() || Number(totalMarks) <= 0}
              onClick={() => saveExamMutation.mutate()}
            >
              {editingExam ? 'Save Changes' : 'Create Exam'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label="Exam Title" required>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Week 3 Physics Quiz / Monthly Combined Exam"
              className={inputClass}
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Exam Category" required>
              <select
                value={examType}
                onChange={(e) => setExamType(e.target.value as ExamType)}
                className={selectClass}
              >
                <option value="WEEKLY">Weekly Exam (সাপ্তাহিক পরীক্ষা)</option>
                <option value="MONTHLY">Monthly Exam (মাসিক পরীক্ষা)</option>
                <option value="MODEL_TEST">Model Test (মডেল টেস্ট)</option>
              </select>
            </Field>
            <Field label="Exam Date" required>
              <input
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Class" required>
              <input
                type="text"
                list="exam-class-suggestions"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="e.g. Class 10"
                className={inputClass}
              />
              <datalist id="exam-class-suggestions">
                {classOptions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label="Batch (Optional)">
              <select
                value={batchId}
                onChange={(e) => {
                  const val = e.target.value;
                  setBatchId(val);
                  const b = batchMap.get(val);
                  if (b) setClassName(b.className);
                }}
                className={selectClass}
              >
                <option value="">All batches in class</option>
                {(data?.batches || []).map((b) => (
                  <option key={b.batchId} value={b.batchId}>
                    {b.name} ({b.className})
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Subject (Optional)">
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className={selectClass}
              >
                <option value="">Combined / All Subjects</option>
                {(data?.subjects || []).map((s) => (
                  <option key={s.subjectId} value={s.subjectId}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Total Marks" required>
              <input
                type="number"
                min={1}
                value={totalMarks}
                onChange={(e) => {
                  setTotalMarks(e.target.value);
                  const n = Number(e.target.value);
                  if (Number.isFinite(n) && n > 0) {
                    setPassMarks(String(Math.ceil(n * 0.33)));
                  }
                }}
                className={inputClass}
              />
            </Field>
            <Field label="Pass Marks" required>
              <input
                type="number"
                min={0}
                value={passMarks}
                onChange={(e) => setPassMarks(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>

          <Field label="Remarks (Optional)">
            <input
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Syllabus coverage or instructions"
              className={inputClass}
            />
          </Field>
        </div>
      </Modal>

      {/* ================= BULK MARKS ENTRY MODAL ================= */}
      <Modal
        open={Boolean(marksExam)}
        onClose={() => setMarksExam(null)}
        title={marksExam ? `Enter Marks — ${marksExam.title}` : 'Enter Marks'}
        description={
          marksExam
            ? `${marksExam.className} · ${EXAM_TYPE_LABELS[marksExam.examType].en} · Full Marks: ${marksExam.totalMarks} · Pass Marks: ${marksExam.passMarks}`
            : undefined
        }
        size="xl"
        footer={
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] text-[#64748B]">
              Leave blank to skip a student, or tick Absent. Rankings recalculate automatically.
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setMarksExam(null)}>
                Cancel
              </Button>
              <Button size="sm" loading={saveScoresMutation.isPending} onClick={() => saveScoresMutation.mutate()}>
                Save Marks
              </Button>
            </div>
          </div>
        }
      >
        {marksExam && (
          marksEligibleStudents.length === 0 ? (
            <EmptyState
              title={`No students found for ${marksExam.className}`}
              description="Enroll students in this class or batch first before recording exam marks."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                    <th className="px-3 py-2.5">Student</th>
                    <th className="px-3 py-2.5 w-32">Obtained / {marksExam.totalMarks}</th>
                    <th className="px-3 py-2.5 text-center w-20">Absent</th>
                    <th className="px-3 py-2.5 text-right w-28">% / Grade</th>
                    <th className="px-3 py-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EBF2]">
                  {marksEligibleStudents.map((st) => {
                    const draft = scoreDrafts[st.studentId] || {
                      studentId: st.studentId,
                      obtainedMarks: '',
                      absent: false,
                      remarks: '',
                    };
                    const numeric = Number(draft.obtainedMarks);
                    const hasVal = !draft.absent && draft.obtainedMarks.trim() !== '' && Number.isFinite(numeric);
                    const pct = hasVal ? computeExamPercentage(numeric, marksExam.totalMarks) : 0;
                    const gradeInfo = hasVal ? calculateLetterGrade(pct) : null;
                    return (
                      <tr key={st.studentId}>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-[#172033]">{st.fullName}</div>
                          <div className="font-mono text-[11px] text-[#4263EB]">{st.studentId}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="number"
                            min={0}
                            max={marksExam.totalMarks}
                            step="0.5"
                            disabled={draft.absent}
                            value={draft.absent ? '' : draft.obtainedMarks}
                            onChange={(e) =>
                              setScoreDrafts((prev) => ({
                                ...prev,
                                [st.studentId]: { ...draft, obtainedMarks: e.target.value },
                              }))
                            }
                            placeholder={`0–${marksExam.totalMarks}`}
                            className={`${inputClass} h-9 tabular-nums`}
                          />
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={draft.absent}
                            onChange={(e) =>
                              setScoreDrafts((prev) => ({
                                ...prev,
                                [st.studentId]: { ...draft, absent: e.target.checked },
                              }))
                            }
                            aria-label={`Mark ${st.fullName} absent`}
                          />
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {draft.absent ? (
                            <span className="text-[#D94848] font-semibold">Absent</span>
                          ) : gradeInfo ? (
                            <span className="font-semibold text-[#243B64]">
                              {pct}% ({gradeInfo.letter})
                            </span>
                          ) : (
                            <span className="text-[#94A3B8]">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="text"
                            value={draft.remarks}
                            onChange={(e) =>
                              setScoreDrafts((prev) => ({
                                ...prev,
                                [st.studentId]: { ...draft, remarks: e.target.value },
                              }))
                            }
                            placeholder="Optional remark"
                            className={`${inputClass} h-9`}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </Modal>

      {/* ================= ACADEMIC REPORT CARD PREVIEW & DIRECT A4 PDF MODAL ================= */}
      <Modal
        open={Boolean(activeReportCard)}
        onClose={() => setReportCardStudentId(null)}
        title="Official Academic Progress Report Card"
        description="Preview academic transcript and download a print-ready A4 PDF document."
        size="xl"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] text-[#64748B]">
              Direct A4 (210 × 297 mm) official PDF transcript with QR verification &amp; full subject breakdown.
            </span>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setReportCardStudentId(null)}>
                Close
              </Button>
              <Button
                size="sm"
                disabled={!activeReportCard || downloadingPdfFor === activeReportCard.studentId}
                onClick={() => activeReportCard && void handleDownloadStudentReportCardPdf(activeReportCard.studentId)}
              >
                <Download className="h-4 w-4" />
                {downloadingPdfFor === activeReportCard?.studentId
                  ? 'Generating A4 PDF...'
                  : 'Download A4 Report Card (PDF)'}
              </Button>
            </div>
          </div>
        }
      >
        {activeReportCard && (
          <div className="border border-[#CBD5E1] rounded-[12px] overflow-hidden bg-white shadow-sm">
            {/* Institutional Banner */}
            <div className="bg-[#1B2E4B] text-white px-6 py-4 border-b-[3px] border-[#C9972C] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-[18px] font-bold tracking-tight">
                  {data?.institution.nameEn || 'Mentorium: Institute of Excellence'}
                </h3>
                <p className="text-[12px] text-[#F6D376] font-semibold tracking-wide uppercase mt-0.5">
                  Official Academic Progress Report Card
                </p>
              </div>
              <div className="sm:text-right">
                <div className="font-mono text-[14px] font-bold">{activeReportCard.studentId}</div>
                <div className="text-[12px] text-white/80">Issued: {today}</div>
              </div>
            </div>

            <div className="p-6 space-y-5">
              {/* Student Profile & Key Academic Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] text-[13px]">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#64748B]">Student Name</div>
                  <div className="font-bold text-[#172033] text-[15px]">{activeReportCard.fullName}</div>
                  <div className="text-[12px] text-[#64748B]">
                    {activeReportCard.currentClass} · {activeReportCard.academicGroup}
                  </div>
                  {activeReportCardStudent?.guardianName && (
                    <div className="text-[11.5px] text-[#64748B] mt-0.5">
                      Guardian: {activeReportCardStudent.guardianName}
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#64748B]">Overall Average &amp; Grade</div>
                  <div className="font-bold text-[#15966A] text-[18px] tabular-nums">
                    {activeReportCard.summary.overallPercentage}% ({activeReportCard.summary.overallGrade.letter})
                  </div>
                  <div className="text-[12px] text-[#64748B] tabular-nums">
                    GPA {activeReportCard.summary.overallGrade.gpa.toFixed(2)} · {activeReportCard.summary.totalObtained} / {activeReportCard.summary.totalMax} marks
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#64748B]">Class Standing</div>
                  <div className="font-bold text-[#1B2E4B] text-[18px] tabular-nums">
                    {activeReportCard.summary.classRank
                      ? `#${activeReportCard.summary.classRank} of ${activeReportCard.summary.classSize}`
                      : '—'}
                  </div>
                  <div className="text-[12px] text-[#B45309] font-semibold tabular-nums">
                    {activeReportCard.summary.firstPlaceCount} Class 1st-Place Finishes
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#64748B]">Attendance Rate</div>
                  <div className="font-bold text-[#4263EB] text-[18px] tabular-nums">
                    {activeReportCard.summary.attendanceRate}%
                  </div>
                  <div className="text-[12px] text-[#64748B] tabular-nums">
                    {activeReportCard.summary.attendancePresent} / {activeReportCard.summary.attendanceTotal} sessions
                  </div>
                </div>
              </div>

              {/* Exam Type Breakdown */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(['WEEKLY', 'MONTHLY', 'MODEL_TEST'] as ExamType[]).map((et) => {
                  const stat = activeReportCard.byExamType[et];
                  return (
                    <div key={et} className="p-3.5 rounded-[10px] border border-[#E7EBF2] bg-white">
                      <div className="text-[12px] font-semibold text-[#64748B]">{EXAM_TYPE_LABELS[et].en}</div>
                      <div className="text-[18px] font-bold text-[#1B2E4B] tabular-nums mt-1">
                        {stat.count > 0 ? `${stat.averagePercentage}%` : '—'}
                      </div>
                      <div className="text-[11px] text-[#64748B] tabular-nums">
                        {stat.count} taken · {stat.firstPlaces} 1st places
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Subject-Wise Breakdown */}
              {activeReportCard.subjectAverages.length > 0 && (
                <div className="border border-[#E7EBF2] rounded-[10px] overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#F8FAFC] border-b border-[#E7EBF2] text-[11px] font-bold uppercase tracking-wider text-[#1B2E4B]">
                    Subject-Wise Performance Breakdown
                  </div>
                  <div className="divide-y divide-[#E7EBF2]">
                    {activeReportCard.subjectAverages.map((sub) => (
                      <div key={sub.subjectName} className="px-3.5 py-2.5 flex items-center justify-between gap-4 text-[12.5px]">
                        <div className="min-w-0">
                          <div className="font-semibold text-[#172033] truncate">{sub.subjectName}</div>
                          <div className="text-[11px] text-[#64748B] tabular-nums">
                            {sub.examsTaken} exam{sub.examsTaken > 1 ? 's' : ''} · {sub.totalObtained} / {sub.totalMax} marks
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <div className="w-24 h-2 rounded-full bg-[#E2E8F0] overflow-hidden hidden sm:block">
                            <div
                              className="h-full rounded-full bg-[#0F766E]"
                              style={{ width: `${Math.min(100, Math.max(4, sub.averagePercentage))}%` }}
                            />
                          </div>
                          <span className="font-bold text-[#0F766E] tabular-nums w-12 text-right">
                            {sub.averagePercentage}%
                          </span>
                          <span className="font-bold text-[#1B2E4B] w-7 text-center">{sub.grade.letter}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Full Exam-by-Exam Table */}
              <div className="overflow-x-auto border border-[#E7EBF2] rounded-[10px]">
                <table className="w-full text-left border-collapse text-[12.5px]">
                  <thead>
                    <tr className="bg-[#1B2E4B] text-white text-[11px] uppercase">
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Exam Title</th>
                      <th className="px-3 py-2.5">Category</th>
                      <th className="px-3 py-2.5">Subject</th>
                      <th className="px-3 py-2.5 text-right">Marks</th>
                      <th className="px-3 py-2.5 text-right">%</th>
                      <th className="px-3 py-2.5 text-center">Grade</th>
                      <th className="px-3 py-2.5 text-right">Rank</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7EBF2]">
                    {activeReportCard.exams.map((e) => (
                      <tr key={e.examId} className="even:bg-[#F8FAFC]">
                        <td className="px-3 py-2 tabular-nums text-[#64748B] whitespace-nowrap">{e.examDate}</td>
                        <td className="px-3 py-2 font-medium text-[#172033]">
                          <div>{e.title}</div>
                          {e.remarks && <div className="text-[11px] italic text-[#64748B]">{e.remarks}</div>}
                        </td>
                        <td className="px-3 py-2 text-[#64748B]">{EXAM_TYPE_LABELS[e.examType].en}</td>
                        <td className="px-3 py-2 text-[#64748B]">{e.subjectName || 'Combined'}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold text-[#172033]">
                          {e.absent ? 'Absent' : `${e.obtainedMarks} / ${e.totalMarks}`}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-[#15966A] font-semibold">
                          {e.absent ? '—' : `${e.percentage}%`}
                        </td>
                        <td className="px-3 py-2 text-center font-bold text-[#1B2E4B]">{e.grade.letter}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-[#1B2E4B]">
                          {e.classRank ? `#${e.classRank}/${e.totalParticipants}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mentor Evaluation Preview */}
              <div className="p-4 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2]">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#1B2E4B] mb-1">
                  Academic Evaluation &amp; Mentor Remarks
                </div>
                <p className="text-[12.5px] leading-relaxed text-[#334155]">
                  {buildAcademicEvaluationSummary(activeReportCard)}
                </p>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ================= DELETE EXAM CONFIRMATION ================= */}
      <Modal
        open={Boolean(deleteExamTarget)}
        onClose={() => setDeleteExamTarget(null)}
        title="Delete Exam Record"
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteExamTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deleteExamMutation.isPending}
              onClick={() => deleteExamTarget && deleteExamMutation.mutate(deleteExamTarget.examId)}
            >
              Delete Exam
            </Button>
          </div>
        }
      >
        <p className="text-[13px] text-[#172033]">
          Delete <strong>{deleteExamTarget?.title}</strong> and all recorded marks for this exam? This will recalculate class and overall leaderboards.
        </p>
      </Modal>
    </div>
  );
}
