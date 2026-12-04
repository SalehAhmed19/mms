import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  Crown,
  Download,
  GitMerge,
  GraduationCap,
  KeyRound,
  Layers,
  LogOut,
  MapPin,
  Printer,
  QrCode,
  Receipt,
  ShieldCheck,
  Trophy,
  User,
} from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import type {
  AttendanceSession,
  ClassRoutineSlot,
  DiscountRecord,
  ExamType,
  FeeObligation,
  LateFineRecord,
  Payment,
  PaymentMethod,
  StudentPaymentRequest,
} from '../../types/mms';
import type {
  ClassLeaderboardEntry,
  OverallCoachingLeaderboardEntry,
  StudentReportCard,
} from '../../lib/academicReports';
import { EXAM_TYPE_LABELS } from '../../lib/academicReports';
import {
  formatTimeRange12h,
  ROUTINE_DAY_LABELS,
  ROUTINE_DAYS,
} from '../../lib/classRoutine';
import {
  Button,
  Card,
  EmptyState,
  Field,
  LoadingSkeleton,
  Modal,
  StatusBadge,
  inputClass,
  selectClass,
} from '../../components/ui/primitives';
import { QrIdCardModal } from '../../components/ui/QrIdCardModal';
import { ReceiptPreviewModal } from '../../components/ui/ReceiptPreviewModal';
import {
  buildStudentPaymentReceipt,
  type InstitutionalReceiptData,
} from '../../lib/receiptBuilder';
import { downloadReceiptPdf } from '../../lib/receiptPdf';
import { downloadStudentReportCardPdf } from '../../lib/reportCardPdf';
import {
  getActiveBillingPolicySummary,
  getDhakaDateString,
  resolveBillingSchedule,
} from '../../lib/businessRules';
import {
  cn,
  formatBdt,
  formatDateTimeDhaka,
  formatMonthYear,
  formatTimeDhaka,
  printCurrentReport,
} from '../../lib/utils';

interface StudentPortalPayload {
  student: {
    studentId: string;
    fullName: string;
    dateOfBirth: string;
    gender: string;
    bloodGroup?: string;
    presentAddress: string;
    institution: string;
    academicLevel: string;
    currentClass: string;
    sessionId: string;
    academicGroup: string;
    guardianName: string;
    guardianRelationship: string;
    guardianPhone: string;
    admissionDate: string;
    status: string;
    enrollmentMode: string;
    discountType: 'NONE' | 'FIXED' | 'PERCENTAGE';
    discountValue: number;
    waiverAmount: number;
    scholarshipInfo?: string;
  };
  feeSummary: {
    grossMonthlyFee: number;
    discountAmount: number;
    waiverAmount: number;
    netMonthlyFee: number;
    totalOutstandingPrincipal: number;
    totalOutstandingFine: number;
    totalOutstanding: number;
    totalPaidLifetime: number;
  };
  qrToken: {
    tokenValue: string;
    issuedAt: string;
    status: string;
  } | null;
  courses: Array<{
    courseId: string;
    name: string;
    category: string;
    academicLevel: string;
    defaultFee: number;
    description?: string;
  }>;
  batches: Array<{
    batchId: string;
    name: string;
    category: string;
    className: string;
    schedule: string;
    monthlyFee: number;
    subjectWiseTotal: number;
    packageSavings: number;
    packageDiscountPct: number;
    subjects: Array<{
      subjectId: string;
      code: string;
      name: string;
      teacherName: string;
      monthlyFee: number;
    }>;
  }>;
  subjects: Array<{
    subjectId: string;
    code: string;
    name: string;
    className?: string;
    defaultSubjectFee: number;
  }>;
  discounts: DiscountRecord[];
  obligations: FeeObligation[];
  payments: Payment[];
  paymentRequests: StudentPaymentRequest[];
  fines: LateFineRecord[];
  attendance: AttendanceSession[];
  routines: Array<
    ClassRoutineSlot & {
      batchName: string;
      subjectName: string;
      teacherName: string;
      mergedBatchNames?: string[];
      substituteForTeacherName?: string;
    }
  >;
  reportCard: StudentReportCard;
  classLeaderboard: ClassLeaderboardEntry[];
  studentOfTheMonth: {
    periodLabel: string;
    winner: OverallCoachingLeaderboardEntry | null;
    leaderboard: OverallCoachingLeaderboardEntry[];
  };
  studentOfTheYear: {
    periodLabel: string;
    winner: OverallCoachingLeaderboardEntry | null;
    leaderboard: OverallCoachingLeaderboardEntry[];
  };
  institution: {
    nameEn: string;
    nameBn: string;
    address?: string;
    phone?: string;
    email?: string;
    dailyLateFineBdt: number;
    paymentWindowStartDay: number;
    paymentWindowEndDay: number;
    postpaidPaymentWindowStartDay?: number;
    postpaidPaymentWindowEndDay?: number;
    postpaidLateFineStartDay?: number;
    prepaidTransitionYear?: number;
  };
}

type PortalTab =
  | 'overview'
  | 'exams'
  | 'routine'
  | 'attendance'
  | 'fees'
  | 'leaderboards'
  | 'security';

const PORTAL_TABS: Array<{
  id: PortalTab;
  labelEn: string;
  labelBn: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', labelEn: 'Overview', labelBn: 'সারসংক্ষেপ', icon: User },
  { id: 'exams', labelEn: 'Exam Marks', labelBn: 'পরীক্ষার মার্ক', icon: Award },
  { id: 'routine', labelEn: 'Class Routine', labelBn: 'ক্লাস রুটিন', icon: CalendarClock },
  { id: 'attendance', labelEn: 'Attendance', labelBn: 'উপস্থিতি', icon: Clock },
  { id: 'fees', labelEn: 'Fees & Payments', labelBn: 'ফি ও পেমেন্ট', icon: CreditCard },
  { id: 'leaderboards', labelEn: 'Leaderboards', labelBn: 'লিডারবোর্ড', icon: Trophy },
  { id: 'security', labelEn: 'Password', labelBn: 'পাসওয়ার্ড', icon: KeyRound },
];

export function StudentPortalPage() {
  const { language, setLanguage, logout, notify } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<PortalTab>('overview');
  const [examFilter, setExamFilter] = useState<'ALL' | ExamType>('ALL');
  const [qrOpen, setQrOpen] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<InstitutionalReceiptData | null>(null);
  const [downloadingReportCard, setDownloadingReportCard] = useState(false);

  // Pay Due Fee Modal State
  const [payObligation, setPayObligation] = useState<FeeObligation | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payChannel, setPayChannel] = useState<'bKash' | 'Nagad' | 'Rocket' | 'Bank Transfer'>('bKash');
  const [senderAccount, setSenderAccount] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [payNote, setPayNote] = useState('');

  // Change Password State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const query = useQuery({
    queryKey: ['student-portal-me'],
    queryFn: async () => {
      const res = await apiRequest<StudentPortalPayload>('/student-portal/me');
      return res.data!;
    },
  });

  const submitPaymentMutation = useMutation({
    mutationFn: () => {
      if (!payObligation) throw new Error('No fee obligation selected.');
      const method: PaymentMethod =
        payChannel === 'Bank Transfer' ? 'Bank Transfer' : 'Mobile Financial Services';
      return apiRequest('/student-portal/payments', {
        method: 'POST',
        body: {
          obligationId: payObligation.obligationId,
          amount: Number(payAmount),
          paymentMethod: method,
          providerName: payChannel,
          senderAccount: senderAccount.trim() || undefined,
          transactionId: transactionId.trim(),
          note: payNote.trim() || undefined,
        },
      });
    },
    onSuccess: (res) => {
      notify({
        variant: 'success',
        title: res.message || 'Payment submitted for verification',
      });
      queryClient.invalidateQueries({ queryKey: ['student-portal-me'] });
      setPayObligation(null);
      setSenderAccount('');
      setTransactionId('');
      setPayNote('');
    },
    onError: (err: Error) =>
      notify({ variant: 'error', title: 'Payment submission failed', description: err.message }),
  });

  const changePasswordMutation = useMutation({
    mutationFn: () => {
      if (newPassword !== confirmPassword) {
        throw new Error('New password and confirmation do not match.');
      }
      return apiRequest('/student-portal/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
    },
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Password updated successfully' });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    },
    onError: (err: Error) =>
      notify({ variant: 'error', title: 'Password change failed', description: err.message }),
  });

  const data = query.data;

  const filteredExamEntries = useMemo(() => {
    const entries = data?.reportCard.exams || [];
    if (examFilter === 'ALL') return entries;
    return entries.filter((e) => e.examType === examFilter);
  }, [data, examFilter]);

  const routinesByDay = useMemo(() => {
    const map = new Map<string, StudentPortalPayload['routines']>();
    ROUTINE_DAYS.forEach((d) => map.set(d, []));
    (data?.routines || []).forEach((r) => {
      const list = map.get(r.dayOfWeek) || [];
      list.push(r);
      map.set(r.dayOfWeek, list);
    });
    return map;
  }, [data]);

  const obligationMap = useMemo(
    () => new Map((data?.obligations || []).map((o) => [o.obligationId, o])),
    [data]
  );

  const openPayModal = (obl: FeeObligation) => {
    setPayObligation(obl);
    setPayAmount(String(obl.totalOutstanding));
    setPayChannel('bKash');
    setSenderAccount('');
    setTransactionId('');
    setPayNote('');
  };

  const buildReceipt = (p: Payment): InstitutionalReceiptData => {
    const primaryBatch = data?.batches.find((b) => b.batchId === p.batchId) || data?.batches[0];
    return buildStudentPaymentReceipt({
      payment: p,
      obligation: obligationMap.get(p.obligationId),
      student: data
        ? {
            studentId: data.student.studentId,
            fullName: data.student.fullName,
            currentClass: data.student.currentClass,
            guardianName: data.student.guardianName,
            guardianPhone: data.student.guardianPhone,
          }
        : undefined,
      batchName: primaryBatch?.name,
    });
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] flex flex-col">
      {/* Clean 3-Zone Top Bar (Student Portal Only — Zero Admin Clutter) */}
      <header className="bg-white border-b border-[#E7EBF2] sticky top-0 z-30 no-print">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-[10px] bg-[#243B64] text-white flex items-center justify-center shrink-0">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[15px] font-bold text-[#243B64] truncate">
                {language === 'bn' ? 'মেন্টোরিয়াম স্টুডেন্ট পোর্টাল' : 'Mentorium Student Portal'}
              </div>
              {data && (
                <div className="text-[12px] text-[#64748B] truncate">
                  <span className="font-mono font-semibold text-[#4263EB]">{data.student.studentId}</span> ·{' '}
                  {data.student.fullName}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center bg-[#F8FAFC] border border-[#E7EBF2] rounded-[8px] p-0.5">
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={cn(
                  'h-7 px-2.5 rounded-[6px] text-[12px] font-semibold cursor-pointer',
                  language === 'en' ? 'bg-[#4263EB] text-white' : 'text-[#64748B]'
                )}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage('bn')}
                className={cn(
                  'h-7 px-2.5 rounded-[6px] text-[12px] font-semibold cursor-pointer',
                  language === 'bn' ? 'bg-[#4263EB] text-white' : 'text-[#64748B]'
                )}
              >
                বাংলা
              </button>
            </div>

            <Button variant="outline" size="sm" onClick={() => logout()}>
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">{language === 'bn' ? 'সাইন আউট' : 'Sign Out'}</span>
            </Button>
          </div>
        </div>

        {/* Portal Navigation Strip */}
        <div className="max-w-6xl mx-auto px-4 sm:px-6 border-t border-[#F1F5F9]">
          <nav className="flex items-center gap-1 overflow-x-auto py-2" aria-label="Student Portal Navigation">
            {PORTAL_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'h-9 px-3.5 rounded-[8px] text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors',
                    active
                      ? 'bg-[#EEF2FF] text-[#4263EB]'
                      : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]'
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {language === 'bn' ? tab.labelBn : tab.labelEn}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 flex-1 space-y-5">
        {query.isLoading ? (
          <Card className="p-6">
            <LoadingSkeleton rows={6} />
          </Card>
        ) : query.isError || !data ? (
          <Card className="p-8 text-center">
            <EmptyState
              title="Unable to load your student portal"
              description="Please refresh or sign in again with your Student ID and password."
              action={
                <Button size="sm" onClick={() => query.refetch()}>
                  Retry
                </Button>
              }
            />
          </Card>
        ) : activeTab === 'overview' ? (
          /* ================= TAB 1: OVERVIEW ================= */
          <div className="space-y-5">
            {/* Hero Student Profile Banner */}
            <Card className="p-6">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div className="flex items-start gap-4">
                  <div className="h-14 w-14 rounded-[12px] bg-[#EEF2FF] text-[#4263EB] flex items-center justify-center text-[20px] font-bold shrink-0">
                    {data.student.fullName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h1 className="text-[22px] font-bold text-[#243B64]">{data.student.fullName}</h1>
                      <StatusBadge status={data.student.status} />
                    </div>
                    <p className="text-[13px] text-[#64748B] mt-1">
                      <span className="font-mono font-semibold text-[#4263EB]">{data.student.studentId}</span> ·{' '}
                      {data.student.currentClass} · {data.student.academicGroup} · {data.student.institution}
                    </p>
                    <p className="text-[12px] text-[#64748B] mt-0.5">
                      Guardian: {data.student.guardianName} ({data.student.guardianRelationship}) ·{' '}
                      {data.student.guardianPhone} · Admitted {data.student.admissionDate}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setQrOpen(true)}>
                    <QrCode className="h-4 w-4" />
                    My QR ID Card
                  </Button>
                  {data.feeSummary.totalOutstanding > 0 && (
                    <Button size="sm" onClick={() => setActiveTab('fees')}>
                      <CreditCard className="h-4 w-4" />
                      Pay Due ({formatBdt(data.feeSummary.totalOutstanding)})
                    </Button>
                  )}
                </div>
              </div>

              {/* 4 Focused Student KPIs */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-5 pt-5 border-t border-[#E7EBF2]">
                <div>
                  <div className="text-[12px] text-[#64748B]">Class Standing</div>
                  <div className="text-[22px] font-bold text-[#243B64] tabular-nums mt-0.5">
                    {data.reportCard.summary.classRank
                      ? `#${data.reportCard.summary.classRank} / ${data.reportCard.summary.classSize}`
                      : '—'}
                  </div>
                  <div className="text-[12px] text-[#15966A] font-medium tabular-nums">
                    Avg {data.reportCard.summary.overallPercentage}% ({data.reportCard.summary.overallGrade.letter})
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-[#64748B]">Class 1st-Place Wins</div>
                  <div className="text-[22px] font-bold text-[#D99020] tabular-nums mt-0.5">
                    {data.reportCard.summary.firstPlaceCount}
                  </div>
                  <div className="text-[12px] text-[#64748B] tabular-nums">
                    Across {data.reportCard.summary.examsTaken} graded exams
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-[#64748B]">Attendance Rate</div>
                  <div className="text-[22px] font-bold text-[#4263EB] tabular-nums mt-0.5">
                    {data.reportCard.summary.attendanceRate}%
                  </div>
                  <div className="text-[12px] text-[#64748B] tabular-nums">
                    {data.reportCard.summary.attendancePresent} / {data.reportCard.summary.attendanceTotal} sessions
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-[#64748B]">Current Total Due</div>
                  <div
                    className={`text-[22px] font-bold tabular-nums mt-0.5 ${
                      data.feeSummary.totalOutstanding > 0 ? 'text-[#D94848]' : 'text-[#15966A]'
                    }`}
                  >
                    {formatBdt(data.feeSummary.totalOutstanding)}
                  </div>
                  <div className="text-[12px] text-[#64748B] tabular-nums">
                    Monthly Net: {formatBdt(data.feeSummary.netMonthlyFee)}
                  </div>
                </div>
              </div>
            </Card>

            {/* Courses, Batches, Subjects & Offers */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Enrolled Courses & Batches */}
              <Card className="p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-[#4263EB]" />
                  <h2 className="text-[15px] font-semibold text-[#243B64]">
                    Enrolled Courses &amp; Batches
                  </h2>
                </div>

                {data.courses.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Courses
                    </div>
                    {data.courses.map((c) => (
                      <div key={c.courseId} className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E7EBF2]">
                        <div className="font-semibold text-[#172033] text-[14px]">{c.name}</div>
                        <div className="text-[12px] text-[#64748B]">
                          {c.academicLevel} · {c.category}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Batches ({data.batches.length})
                  </div>
                  {data.batches.length === 0 ? (
                    <p className="text-[13px] text-[#64748B]">No active batch assigned yet.</p>
                  ) : (
                    data.batches.map((b) => (
                      <div key={b.batchId} className="p-3.5 rounded-[10px] border border-[#E7EBF2] bg-white space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-[#243B64] text-[14px]">{b.name}</div>
                            <div className="text-[12px] text-[#64748B]">
                              {b.className} · {b.schedule}
                            </div>
                          </div>
                          <div className="text-right tabular-nums">
                            <div className="font-bold text-[#15966A] text-[14px]">
                              {formatBdt(b.monthlyFee)}/mo
                            </div>
                            {b.packageSavings > 0 && (
                              <div className="text-[11px] text-[#64748B]">
                                <span className="line-through mr-1">{formatBdt(b.subjectWiseTotal)}</span>
                                <span className="font-semibold text-[#15966A]">
                                  Save {b.packageDiscountPct}%
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                        {b.subjects.length > 0 && (
                          <div className="pt-2 border-t border-[#F1F5F9] text-[12px] text-[#64748B] space-y-1">
                            {b.subjects.map((sub) => (
                              <div key={sub.subjectId} className="flex items-center justify-between gap-2">
                                <span>
                                  <strong className="text-[#172033]">{sub.name}</strong> ({sub.code}) · {sub.teacherName}
                                </span>
                                <span className="tabular-nums">{formatBdt(sub.monthlyFee)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </Card>

              {/* Enrolled Subjects + Discounts & Offers */}
              <Card className="p-5 space-y-4">
                <h2 className="text-[15px] font-semibold text-[#243B64]">
                  My Subjects, Discounts &amp; Offers
                </h2>

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-2">
                    Enrolled Subjects ({data.subjects.length}) ·{' '}
                    {data.student.enrollmentMode === 'SUBJECT_WISE' ? 'Subject-Wise Plan' : 'Complete Batch Plan'}
                  </div>
                  {data.subjects.length === 0 ? (
                    <p className="text-[13px] text-[#64748B]">No subjects listed.</p>
                  ) : (
                    <div className="divide-y divide-[#E7EBF2] border border-[#E7EBF2] rounded-[10px]">
                      {data.subjects.map((s) => (
                        <div key={s.subjectId} className="px-3.5 py-2.5 flex items-center justify-between text-[13px]">
                          <div>
                            <span className="font-semibold text-[#172033]">{s.name}</span>
                            <span className="font-mono text-[11px] text-[#4263EB] ml-2">{s.code}</span>
                          </div>
                          <span className="tabular-nums text-[#64748B]">{formatBdt(s.defaultSubjectFee)}/mo</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] space-y-2 text-[13px]">
                  <div className="text-[12px] font-semibold uppercase tracking-wider text-[#243B64]">
                    Active Tuition, Discount &amp; Offer Summary
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748B]">Gross Monthly Fee</span>
                    <span className="font-semibold tabular-nums">{formatBdt(data.feeSummary.grossMonthlyFee)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748B]">
                      Student Discount
                      {data.student.discountType === 'PERCENTAGE'
                        ? ` (${data.student.discountValue}%)`
                        : ''}
                    </span>
                    <span className="font-semibold text-[#15966A] tabular-nums">
                      -{formatBdt(data.feeSummary.discountAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748B]">Waiver</span>
                    <span className="font-semibold text-[#15966A] tabular-nums">
                      -{formatBdt(data.feeSummary.waiverAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#E7EBF2] font-bold text-[#243B64]">
                    <span>Net Monthly Payable</span>
                    <span className="tabular-nums text-[15px]">{formatBdt(data.feeSummary.netMonthlyFee)}</span>
                  </div>
                  {data.student.scholarshipInfo && (
                    <div className="pt-2 text-[12px] text-[#15966A] font-medium">
                      Scholarship / Special Offer: {data.student.scholarshipInfo}
                    </div>
                  )}
                </div>
              </Card>
            </div>
          </div>
        ) : activeTab === 'exams' ? (
          /* ================= TAB 2: EXAM MARKS & PRINTABLE REPORT CARD ================= */
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 no-print">
              <div className="flex flex-wrap items-center gap-2">
                {(['ALL', 'WEEKLY', 'MONTHLY', 'MODEL_TEST'] as const).map((et) => (
                  <button
                    key={et}
                    type="button"
                    onClick={() => setExamFilter(et)}
                    className={`h-9 px-3.5 rounded-[8px] text-[13px] font-semibold cursor-pointer ${
                      examFilter === et
                        ? 'bg-[#4263EB] text-white'
                        : 'bg-white border border-[#E7EBF2] text-[#64748B] hover:text-[#172033]'
                    }`}
                  >
                    {et === 'ALL' ? 'All Exams' : EXAM_TYPE_LABELS[et].en}
                  </button>
                ))}
              </div>
              <Button
                size="sm"
                disabled={downloadingReportCard}
                onClick={async () => {
                  setDownloadingReportCard(true);
                  try {
                    const fileName = await downloadStudentReportCardPdf({
                      reportCard: data.reportCard,
                      institution: data.institution,
                      studentMeta: {
                        guardianName: data.student.guardianName,
                        guardianPhone: data.student.guardianPhone,
                        academicLevel: data.student.academicLevel,
                        admissionDate: data.student.admissionDate,
                        batchNames: data.batches.map((b) => b.name),
                      },
                      generatedDate: getDhakaDateString(),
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
                      description: (err as Error).message || 'Failed to generate PDF report card',
                    });
                  } finally {
                    setDownloadingReportCard(false);
                  }
                }}
              >
                <Download className="h-4 w-4" />
                {downloadingReportCard ? 'Generating A4 PDF...' : 'Download A4 Report Card (PDF)'}
              </Button>
            </div>

            <div className="bg-white border border-[#E7EBF2] rounded-[12px] overflow-hidden print-sheet">
              <div className="bg-[#243B64] text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h2 className="text-[17px] font-bold">
                    {data.institution.nameEn} — Academic Report Card
                  </h2>
                  <p className="text-[12px] text-white/80">
                    {data.student.fullName} ({data.student.studentId}) · {data.student.currentClass} ·{' '}
                    {data.student.academicGroup}
                  </p>
                </div>
                <div className="sm:text-right tabular-nums">
                  <div className="text-[18px] font-bold text-[#FCD34D]">
                    {data.reportCard.summary.overallPercentage}% ({data.reportCard.summary.overallGrade.letter})
                  </div>
                  <div className="text-[12px] text-white/80">
                    Class Rank:{' '}
                    {data.reportCard.summary.classRank
                      ? `#${data.reportCard.summary.classRank}/${data.reportCard.summary.classSize}`
                      : '—'}
                  </div>
                </div>
              </div>

              <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 border-b border-[#E7EBF2] bg-[#F8FAFC]">
                {(['WEEKLY', 'MONTHLY', 'MODEL_TEST'] as ExamType[]).map((et) => {
                  const s = data.reportCard.byExamType[et];
                  return (
                    <div key={et} className="p-3.5 rounded-[10px] bg-white border border-[#E7EBF2]">
                      <div className="text-[12px] text-[#64748B] font-semibold">{EXAM_TYPE_LABELS[et].en}</div>
                      <div className="text-[19px] font-bold text-[#243B64] tabular-nums mt-0.5">
                        {s.count > 0 ? `${s.averagePercentage}%` : '—'}
                      </div>
                      <div className="text-[12px] text-[#64748B] tabular-nums">
                        {s.count} exams · {s.firstPlaces} 1st places
                      </div>
                    </div>
                  );
                })}
              </div>

              {filteredExamEntries.length === 0 ? (
                <EmptyState
                  title="No exam results available yet"
                  description="Your Weekly, Monthly, and Model Test scores will appear here as soon as faculty enters marks."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Exam Title</th>
                        <th className="px-4 py-3">Category</th>
                        <th className="px-4 py-3">Subject</th>
                        <th className="px-4 py-3 text-right">Marks</th>
                        <th className="px-4 py-3 text-right">Percentage</th>
                        <th className="px-4 py-3 text-center">Grade</th>
                        <th className="px-4 py-3 text-right">Class Rank</th>
                        <th className="px-4 py-3">Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7EBF2]">
                      {filteredExamEntries.map((entry) => (
                        <tr key={entry.examId} className="hover:bg-[#F8FAFC]">
                          <td className="px-4 py-3 tabular-nums text-[#64748B] whitespace-nowrap">
                            {entry.examDate}
                          </td>
                          <td className="px-4 py-3 font-semibold text-[#172033]">{entry.title}</td>
                          <td className="px-4 py-3 text-[#64748B]">{EXAM_TYPE_LABELS[entry.examType].en}</td>
                          <td className="px-4 py-3 text-[#64748B]">{entry.subjectName || 'Combined'}</td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold">
                            {entry.absent ? 'Absent' : `${entry.obtainedMarks} / ${entry.totalMarks}`}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-bold text-[#15966A]">
                            {entry.absent ? '—' : `${entry.percentage}%`}
                          </td>
                          <td className="px-4 py-3 text-center font-bold text-[#243B64]">{entry.grade.letter}</td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#4263EB]">
                            {entry.classRank ? `#${entry.classRank}/${entry.totalParticipants}` : '—'}
                          </td>
                          <td className="px-4 py-3 text-[#64748B]">{entry.remarks || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : activeTab === 'routine' ? (
          /* ================= TAB 3: PERSONAL CLASS ROUTINE ================= */
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 no-print">
              <div>
                <h2 className="text-[18px] font-bold text-[#243B64]">My Weekly Class Routine</h2>
                <p className="text-[13px] text-[#64748B]">
                  Personalized schedule for your enrolled batches ({data.routines.length} weekly sessions)
                </p>
              </div>
              <Button size="sm" onClick={printCurrentReport}>
                <Printer className="h-4 w-4" />
                Print Routine
              </Button>
            </div>

            <div className="bg-white border border-[#E7EBF2] rounded-[12px] overflow-hidden print-sheet">
              <div className="bg-[#243B64] text-white px-5 py-4 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-[16px] font-bold">{data.institution.nameEn} — Class Routine</h3>
                  <p className="text-[12px] text-white/80">
                    {data.student.fullName} ({data.student.studentId}) · {data.student.currentClass}
                  </p>
                </div>
              </div>

              {data.routines.length === 0 ? (
                <EmptyState
                  title="No class routine published for your batch yet"
                  description="Once your institute adds class timings for your batch, your weekly schedule will appear here."
                />
              ) : (
                <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {ROUTINE_DAYS.map((day) => {
                    const slots = routinesByDay.get(day) || [];
                    if (slots.length === 0) return null;
                    return (
                      <div
                        key={day}
                        className="border border-[#E7EBF2] rounded-[10px] overflow-hidden bg-[#F8FAFC]/60 print-break-avoid"
                      >
                        <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E7EBF2] flex items-center justify-between">
                          <span className="font-bold text-[#243B64] text-[14px]">{day}</span>
                          <span className="text-[12px] text-[#64748B]">{ROUTINE_DAY_LABELS[day].bn}</span>
                        </div>
                        <div className="p-3 space-y-2.5">
                          {slots.map((slot) => (
                            <div
                              key={slot.slotId}
                              className={`p-3 rounded-[8px] bg-white border space-y-1 ${
                                slot.isMergedClass ? 'border-[#C7D2FE]' : 'border-[#E7EBF2]'
                              }`}
                            >
                              <div className="text-[12px] font-semibold text-[#4263EB] tabular-nums flex items-center gap-1.5">
                                <Clock className="h-3.5 w-3.5" />
                                {formatTimeRange12h(slot.startTime, slot.endTime)}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <div className="font-bold text-[#172033] text-[14px]">
                                  {slot.subjectName}
                                </div>
                                {slot.subjectMode === 'AS_PER_REQUIRED' && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] text-[10px] font-semibold bg-[#ECFDF5] text-[#0F766E] border border-[#A7F3D0]">
                                    <Layers className="h-2.5 w-2.5" />
                                    সকল সাবজেক্ট সমন্বয়
                                  </span>
                                )}
                                {slot.isMergedClass && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] text-[10px] font-semibold bg-[#EEF2FF] text-[#4263EB] border border-[#C7D2FE]">
                                    <GitMerge className="h-2.5 w-2.5" />
                                    Merged Class
                                  </span>
                                )}
                              </div>
                              <div className="text-[12px] text-[#64748B]">
                                {slot.teacherName}
                                {slot.room ? (
                                  <span className="inline-flex items-center gap-0.5 ml-2">
                                    <MapPin className="h-3 w-3" /> {slot.room}
                                  </span>
                                ) : null}
                              </div>
                              {slot.substituteForTeacherName && (
                                <div className="text-[11px] text-[#B45309] font-medium">
                                  Covering for: {slot.substituteForTeacherName}
                                </div>
                              )}
                              <div className="text-[11px] text-[#94A3B8]">
                                {slot.batchName}
                                {slot.mergedBatchNames && slot.mergedBatchNames.length > 0
                                  ? ` + ${slot.mergedBatchNames.join(', ')}`
                                  : ''}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : activeTab === 'attendance' ? (
          /* ================= TAB 4: ATTENDANCE ================= */
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <Card className="p-4">
                <div className="text-[12px] text-[#64748B]">Attendance Rate</div>
                <div className="text-[22px] font-bold text-[#4263EB] tabular-nums mt-0.5">
                  {data.reportCard.summary.attendanceRate}%
                </div>
              </Card>
              <Card className="p-4">
                <div className="text-[12px] text-[#64748B]">Present / Late</div>
                <div className="text-[22px] font-bold text-[#15966A] tabular-nums mt-0.5">
                  {data.reportCard.summary.attendancePresent}
                </div>
              </Card>
              <Card className="p-4">
                <div className="text-[12px] text-[#64748B]">Absent Sessions</div>
                <div className="text-[22px] font-bold text-[#D94848] tabular-nums mt-0.5">
                  {Math.max(0, data.reportCard.summary.attendanceTotal - data.reportCard.summary.attendancePresent)}
                </div>
              </Card>
              <Card className="p-4">
                <div className="text-[12px] text-[#64748B]">Total Logged</div>
                <div className="text-[22px] font-bold text-[#243B64] tabular-nums mt-0.5">
                  {data.attendance.length}
                </div>
              </Card>
            </div>

            <Card className="overflow-hidden">
              {data.attendance.length === 0 ? (
                <EmptyState title="No attendance sessions logged yet" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Entry Time</th>
                        <th className="px-4 py-3">Exit Time</th>
                        <th className="px-4 py-3">Duration</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7EBF2]">
                      {data.attendance.map((a) => (
                        <tr key={a.attendanceId} className="hover:bg-[#F8FAFC]">
                          <td className="px-4 py-3 font-medium tabular-nums text-[#172033]">{a.date}</td>
                          <td className="px-4 py-3 tabular-nums text-[#64748B]">
                            {a.entryTimestamp ? formatTimeDhaka(a.entryTimestamp) : '—'}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-[#64748B]">
                            {a.exitTimestamp ? formatTimeDhaka(a.exitTimestamp) : '—'}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-[#64748B]">
                            {a.durationMinutes != null ? `${a.durationMinutes} min` : '—'}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge status={a.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        ) : activeTab === 'fees' ? (
          /* ================= TAB 5: FEES, FINES, PAY DUE & RECEIPTS ================= */
          <div className="space-y-5">
            {(() => {
              const activePolicy = getActiveBillingPolicySummary(
                undefined,
                data.institution.dailyLateFineBdt,
                data.institution.prepaidTransitionYear
              );
              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <Card className="p-4">
                    <div className="text-[12px] text-[#64748B]">Monthly Net Tuition</div>
                    <div className="text-[20px] font-bold text-[#243B64] tabular-nums mt-0.5">
                      {formatBdt(data.feeSummary.netMonthlyFee)}
                    </div>
                    <div className="text-[11px] text-[#64748B] mt-0.5">
                      {activePolicy.shortWindowLabelEn}
                    </div>
                  </Card>
                  <Card className="p-4">
                    <div className="text-[12px] text-[#64748B]">Outstanding Principal</div>
                    <div className="text-[20px] font-bold text-[#D94848] tabular-nums mt-0.5">
                      {formatBdt(data.feeSummary.totalOutstandingPrincipal)}
                    </div>
                  </Card>
                  <Card className="p-4">
                    <div className="text-[12px] text-[#64748B]">Payable Late Fine</div>
                    <div className="text-[20px] font-bold text-[#D99020] tabular-nums mt-0.5">
                      {formatBdt(data.feeSummary.totalOutstandingFine)}
                    </div>
                    <div className="text-[11px] text-[#64748B] mt-0.5">
                      {activePolicy.shortFineLabelEn}
                    </div>
                  </Card>
                  <Card className="p-4">
                    <div className="text-[12px] text-[#64748B]">Total Paid (Lifetime)</div>
                    <div className="text-[20px] font-bold text-[#15966A] tabular-nums mt-0.5">
                      {formatBdt(data.feeSummary.totalPaidLifetime)}
                    </div>
                  </Card>
                </div>
              );
            })()}

            {/* Monthly Fee Obligations & Online Payment Submission */}
            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E7EBF2] flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-[#243B64]">
                  Monthly Fee Obligations &amp; Fines
                </h2>
                <span className="text-[12px] text-[#64748B]">
                  Click "Pay Due" to submit a bKash / Nagad / Rocket / Bank Transfer TrxID for admin verification.
                </span>
              </div>
              {data.obligations.length === 0 ? (
                <EmptyState title="No monthly fee bills generated yet" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                        <th className="px-4 py-3">Billing Month</th>
                        <th className="px-4 py-3 text-right">Net Principal</th>
                        <th className="px-4 py-3 text-right">Late Fine</th>
                        <th className="px-4 py-3 text-right">Paid</th>
                        <th className="px-4 py-3 text-right">Total Due</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7EBF2]">
                      {data.obligations.map((o) => {
                        const sched = resolveBillingSchedule(o.billingYear, o.billingMonth, {
                          transitionYear: data.institution.prepaidTransitionYear,
                        });
                        return (
                        <tr key={o.obligationId} className="hover:bg-[#F8FAFC]">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#172033]">
                              {formatMonthYear(o.billingMonth, o.billingYear)}
                            </div>
                            <div className="text-[11px] text-[#64748B]">
                              Window: {sched.windowLabelEn}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">{formatBdt(o.netPrincipal)}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-[#D99020]">
                            {o.finalFine > 0 ? formatBdt(o.finalFine) : '—'}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-[#15966A]">
                            {formatBdt(o.paidPrincipal + o.paidFine)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-bold text-[#D94848]">
                            {formatBdt(o.totalOutstanding)}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge status={o.paymentStatus} />
                          </td>
                          <td className="px-4 py-3">
                            {o.totalOutstanding > 0 ? (
                              <Button size="sm" onClick={() => openPayModal(o)}>
                                <CreditCard className="h-3.5 w-3.5" />
                                Pay Due
                              </Button>
                            ) : (
                              <span className="text-[12px] text-[#15966A] font-semibold inline-flex items-center gap-1">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Cleared
                              </span>
                            )}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {/* Submitted Online Payment Requests */}
            {data.paymentRequests.length > 0 && (
              <Card className="overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#E7EBF2]">
                  <h2 className="text-[15px] font-semibold text-[#243B64]">
                    My Online Payment Submissions ({data.paymentRequests.length})
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                        <th className="px-4 py-3">Request ID</th>
                        <th className="px-4 py-3">Month</th>
                        <th className="px-4 py-3">Channel &amp; TrxID</th>
                        <th className="px-4 py-3 text-right">Amount</th>
                        <th className="px-4 py-3">Submitted</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7EBF2]">
                      {data.paymentRequests.map((req) => (
                        <tr key={req.requestId}>
                          <td className="px-4 py-3 font-mono font-semibold text-[#4263EB]">{req.requestId}</td>
                          <td className="px-4 py-3">{formatMonthYear(req.billingMonth, req.billingYear)}</td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-[#172033]">
                              {req.providerName || req.paymentMethod} ·{' '}
                              <span className="font-mono">{req.transactionId}</span>
                            </div>
                            {req.senderAccount && (
                              <div className="text-[11px] text-[#64748B]">From: {req.senderAccount}</div>
                            )}
                            {req.reviewNote && (
                              <div className="text-[11px] text-[#64748B]">Note: {req.reviewNote}</div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold">
                            {formatBdt(req.amount)}
                          </td>
                          <td className="px-4 py-3 text-[#64748B] text-[12px]">
                            {formatDateTimeDhaka(req.submittedAt)}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge status={req.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}

            {/* Verified Payment History & Receipts */}
            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E7EBF2]">
                <h2 className="text-[15px] font-semibold text-[#243B64]">
                  Confirmed Payment Receipts ({data.payments.length})
                </h2>
              </div>
              {data.payments.length === 0 ? (
                <EmptyState title="No confirmed payment receipts yet" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                        <th className="px-4 py-3">Receipt No</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Month</th>
                        <th className="px-4 py-3 text-right">Total Paid</th>
                        <th className="px-4 py-3">Method</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7EBF2]">
                      {data.payments.map((p) => (
                        <tr key={p.paymentId} className="hover:bg-[#F8FAFC]">
                          <td className="px-4 py-3 font-mono font-semibold text-[#4263EB]">
                            {p.receiptNumber || `RCP-${p.paymentId}`}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-[#64748B]">{p.paymentDate}</td>
                          <td className="px-4 py-3">{formatMonthYear(p.billingMonth, p.billingYear)}</td>
                          <td className="px-4 py-3 text-right tabular-nums font-bold text-[#15966A]">
                            {formatBdt(p.totalAmount)}
                          </td>
                          <td className="px-4 py-3 text-[#64748B]">{p.paymentMethod}</td>
                          <td className="px-4 py-3">
                            <StatusBadge status={p.status} />
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setSelectedReceipt(buildReceipt(p))}
                              >
                                <Receipt className="h-3.5 w-3.5" />
                                View
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                aria-label={`Download PDF receipt ${p.paymentId}`}
                                onClick={() => {
                                  const fileName = downloadReceiptPdf(buildReceipt(p));
                                  notify({ variant: 'success', title: 'Receipt PDF downloaded', description: fileName });
                                }}
                              >
                                <Download className="h-3.5 w-3.5" />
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
        ) : activeTab === 'leaderboards' ? (
          /* ================= TAB 6: CLASS & OVERALL COACHING LEADERBOARDS ================= */
          <div className="space-y-5">
            {/* Student of the Month & Student of the Year Spotlights */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Card className="p-5 bg-[#243B64] text-white border-[#243B64]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#93C5FD]">
                      Student of the Month · {data.studentOfTheMonth.periodLabel}
                    </div>
                    {data.studentOfTheMonth.winner ? (
                      <>
                        <div className="text-[20px] font-bold mt-1">
                          {data.studentOfTheMonth.winner.fullName}
                        </div>
                        <div className="text-[12px] text-white/80">
                          {data.studentOfTheMonth.winner.studentId} · {data.studentOfTheMonth.winner.currentClass} ·{' '}
                          {data.studentOfTheMonth.winner.firstPlaceCount} Class 1st Places (
                          {data.studentOfTheMonth.winner.averagePercentage}% avg)
                        </div>
                      </>
                    ) : (
                      <div className="text-[13px] text-white/75 mt-1">Not announced yet for this month.</div>
                    )}
                  </div>
                  <Trophy className="h-6 w-6 text-[#FCD34D] shrink-0" />
                </div>
              </Card>

              <Card className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4263EB]">
                      Student of the Year · {data.studentOfTheYear.periodLabel}
                    </div>
                    {data.studentOfTheYear.winner ? (
                      <>
                        <div className="text-[20px] font-bold text-[#243B64] mt-1">
                          {data.studentOfTheYear.winner.fullName}
                        </div>
                        <div className="text-[12px] text-[#64748B]">
                          {data.studentOfTheYear.winner.studentId} · {data.studentOfTheYear.winner.currentClass} ·{' '}
                          {data.studentOfTheYear.winner.firstPlaceCount} Class 1st Places (
                          {data.studentOfTheYear.winner.averagePercentage}% avg)
                        </div>
                      </>
                    ) : (
                      <div className="text-[13px] text-[#64748B] mt-1">Not announced yet for this year.</div>
                    )}
                  </div>
                  <Crown className="h-6 w-6 text-[#D99020] shrink-0" />
                </div>
              </Card>
            </div>

            {/* My Class-Wise Leaderboard */}
            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E7EBF2]">
                <h2 className="text-[15px] font-semibold text-[#243B64]">
                  Class Leaderboard — {data.student.currentClass}
                </h2>
              </div>
              {data.classLeaderboard.length === 0 ? (
                <EmptyState title="No class rankings available yet" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                        <th className="px-4 py-3">Rank</th>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3 text-right">Exams</th>
                        <th className="px-4 py-3 text-right">Average %</th>
                        <th className="px-4 py-3 text-center">Grade</th>
                        <th className="px-4 py-3 text-right">1st Places</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7EBF2]">
                      {data.classLeaderboard.map((row) => {
                        const isMe = row.studentId === data.student.studentId;
                        return (
                          <tr
                            key={row.studentId}
                            className={isMe ? 'bg-[#EEF2FF]/70 font-semibold' : 'hover:bg-[#F8FAFC]'}
                          >
                            <td className="px-4 py-3 font-bold tabular-nums text-[#243B64]">#{row.rank}</td>
                            <td className="px-4 py-3">
                              <span className="text-[#172033]">{row.fullName}</span>
                              <span className="font-mono text-[12px] text-[#4263EB] ml-2">{row.studentId}</span>
                              {isMe && (
                                <span className="ml-2 text-[11px] font-bold text-[#4263EB]">(You)</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-[#64748B]">{row.examsTaken}</td>
                            <td className="px-4 py-3 text-right tabular-nums font-bold text-[#15966A]">
                              {row.averagePercentage}%
                            </td>
                            <td className="px-4 py-3 text-center font-bold text-[#243B64]">{row.grade.letter}</td>
                            <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#D99020]">
                              {row.firstPlaceCount}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {/* Overall Coaching Leaderboard */}
            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E7EBF2]">
                <h2 className="text-[15px] font-semibold text-[#243B64]">
                  Overall Coaching Leaderboard ({data.studentOfTheYear.periodLabel}) — All Classes
                </h2>
              </div>
              {data.studentOfTheYear.leaderboard.length === 0 ? (
                <EmptyState title="No overall coaching rankings yet" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                        <th className="px-4 py-3">Overall Rank</th>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Class</th>
                        <th className="px-4 py-3 text-right">1st-Place Wins</th>
                        <th className="px-4 py-3 text-right">Average %</th>
                        <th className="px-4 py-3 text-center">Grade</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7EBF2]">
                      {data.studentOfTheYear.leaderboard.map((row) => {
                        const isMe = row.studentId === data.student.studentId;
                        return (
                          <tr
                            key={row.studentId}
                            className={isMe ? 'bg-[#EEF2FF]/70 font-semibold' : 'hover:bg-[#F8FAFC]'}
                          >
                            <td className="px-4 py-3 font-bold tabular-nums text-[#243B64]">#{row.rank}</td>
                            <td className="px-4 py-3">
                              <span className="text-[#172033]">{row.fullName}</span>
                              <span className="font-mono text-[12px] text-[#4263EB] ml-2">{row.studentId}</span>
                              {isMe && (
                                <span className="ml-2 text-[11px] font-bold text-[#4263EB]">(You)</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-[#64748B]">{row.currentClass}</td>
                            <td className="px-4 py-3 text-right tabular-nums font-bold text-[#D99020]">
                              {row.firstPlaceCount}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#15966A]">
                              {row.averagePercentage}%
                            </td>
                            <td className="px-4 py-3 text-center font-bold text-[#243B64]">{row.grade.letter}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        ) : (
          /* ================= TAB 7: CHANGE PASSWORD ================= */
          <Card className="p-6 max-w-lg">
            <div className="flex items-center gap-2.5 mb-4">
              <div className="h-9 w-9 rounded-[10px] bg-[#EEF2FF] text-[#4263EB] flex items-center justify-center">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-[16px] font-bold text-[#243B64]">Change Portal Password</h2>
                <p className="text-[12px] text-[#64748B]">
                  Update the password for your Student ID ({data.student.studentId}).
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <Field label="Current Password" required>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={inputClass}
                  autoComplete="current-password"
                />
              </Field>
              <Field label="New Password" required helperText="Minimum 6 characters">
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={inputClass}
                  autoComplete="new-password"
                />
              </Field>
              <Field label="Confirm New Password" required>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputClass}
                  autoComplete="new-password"
                />
              </Field>
              <Button
                onClick={() => changePasswordMutation.mutate()}
                loading={changePasswordMutation.isPending}
                disabled={!currentPassword || newPassword.length < 6 || newPassword !== confirmPassword}
              >
                Update Password
              </Button>
            </div>
          </Card>
        )}
      </main>

      {/* ================= PAY DUE FEE MODAL ================= */}
      <Modal
        open={Boolean(payObligation)}
        onClose={() => setPayObligation(null)}
        title={
          payObligation
            ? `Pay Due Fee — ${formatMonthYear(payObligation.billingMonth, payObligation.billingYear)}`
            : 'Pay Due Fee'
        }
        description="Submit your bKash, Nagad, Rocket, or Bank Transfer transaction reference for administrative verification."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setPayObligation(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              loading={submitPaymentMutation.isPending}
              disabled={!payAmount || Number(payAmount) <= 0 || transactionId.trim().length < 4}
              onClick={() => submitPaymentMutation.mutate()}
            >
              Submit Payment ({formatBdt(Number(payAmount || 0))})
            </Button>
          </div>
        }
      >
        {payObligation && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] grid grid-cols-3 gap-3 text-[13px]">
              <div>
                <div className="text-[11px] text-[#64748B]">Principal Due</div>
                <div className="font-bold text-[#172033] tabular-nums">
                  {formatBdt(payObligation.outstandingPrincipal)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#64748B]">Payable Fine</div>
                <div className="font-bold text-[#D99020] tabular-nums">
                  {formatBdt(Math.max(0, payObligation.finalFine - payObligation.paidFine))}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#64748B]">Total Outstanding</div>
                <div className="font-bold text-[#D94848] tabular-nums">
                  {formatBdt(payObligation.totalOutstanding)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Payment Amount (BDT)" required>
                <input
                  type="number"
                  min={1}
                  max={payObligation.totalOutstanding}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Payment Channel" required>
                <select
                  value={payChannel}
                  onChange={(e) =>
                    setPayChannel(e.target.value as 'bKash' | 'Nagad' | 'Rocket' | 'Bank Transfer')
                  }
                  className={selectClass}
                >
                  <option value="bKash">bKash</option>
                  <option value="Nagad">Nagad</option>
                  <option value="Rocket">Rocket</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Sender Mobile / Account No">
                <input
                  value={senderAccount}
                  onChange={(e) => setSenderAccount(e.target.value)}
                  placeholder="e.g. 017XXXXXXXX"
                  className={inputClass}
                />
              </Field>
              <Field label="Transaction ID (TrxID)" required>
                <input
                  value={transactionId}
                  onChange={(e) => setTransactionId(e.target.value)}
                  placeholder="e.g. BK9X4T21LM"
                  className={`${inputClass} font-mono`}
                />
              </Field>
            </div>

            <Field label="Note (Optional)">
              <input
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder="Any payment note for accounts office"
                className={inputClass}
              />
            </Field>
          </div>
        )}
      </Modal>

      {/* QR Identity Card Modal */}
      {data && (
        <QrIdCardModal
          open={qrOpen}
          onClose={() => setQrOpen(false)}
          personId={data.student.studentId}
          personName={data.student.fullName}
          personType="STUDENT"
          subtitle={`${data.student.currentClass} · ${data.student.academicGroup}`}
          tokenValue={data.qrToken?.tokenValue}
          canRegenerate={false}
        />
      )}

      {/* Payment Receipt Preview Modal */}
      <ReceiptPreviewModal
        receipt={selectedReceipt}
        onClose={() => setSelectedReceipt(null)}
      />
    </div>
  );
}
