import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CreditCard,
  Download,
  GraduationCap,
  QrCode,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiRequest } from '../../services/api/apiClient';
import type { DashboardSummary } from '../../types/mms';
import { Button, Card, EmptyState, LoadingSkeleton, selectClass } from '../../components/ui/primitives';
import { HelpTooltip, PageGuideBadge } from '../../components/ui/HelpTooltip';
import { SensitiveAmount } from '../../components/ui/SensitiveAmount';
import { FEATURE_GUIDES } from '../../lib/featureGuides';
import { getActiveBillingPolicySummary } from '../../lib/businessRules';
import { exportToCsv, formatBdt, formatDateTimeDhaka } from '../../lib/utils';

const REVENUE_COLORS = ['#4263EB', '#243B64', '#15966A'];

export function DashboardPage() {
  const { t } = useTranslation();
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const [selectedSession, setSelectedSession] = useState('SES-2026');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: () => apiRequest<DashboardSummary>('/reports/dashboard'),
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i} className="p-5">
              <LoadingSkeleton rows={2} />
            </Card>
          ))}
        </div>
        <Card className="p-6">
          <LoadingSkeleton rows={5} />
        </Card>
      </div>
    );
  }

  if (isError || !data?.data) {
    return (
      <Card className="p-8 text-center">
        <p className="text-[15px] font-semibold text-[#172033]">Unable to load dashboard metrics.</p>
        <Button className="mt-4" onClick={() => refetch()}>
          {t('common.retry')}
        </Button>
      </Card>
    );
  }

  const summary = data.data;
  const k = summary.kpis;
  const collectionDiff = k.monthlyCollection - k.previousMonthCollection;
  const collectionPct =
    k.previousMonthCollection > 0
      ? Math.round((collectionDiff / k.previousMonthCollection) * 100)
      : 0;

  const revenueChartData = [
    { name: t('dashboard.charts.teacherShare'), value: summary.revenueDistribution.teacherShare },
    { name: t('dashboard.charts.mentoriumShare'), value: summary.revenueDistribution.mentoriumShare },
    { name: t('dashboard.charts.charityShare'), value: summary.revenueDistribution.charityShare },
  ];

  const handleExportFinancial = () => {
    exportToCsv(
      `mentorium-financial-overview-${summary.currentDateDhaka}`,
      summary.financialOverview.map((row) => ({
        Month: row.label,
        CollectedPrincipal_BDT: row.collectedPrincipal,
        OutstandingPrincipal_BDT: row.outstandingPrincipal,
        LateFineCollected_BDT: row.lateFineCollected,
      }))
    );
  };

  return (
    <div className="space-y-6">
      {/* Dashboard Header (UI Spec §4.1) */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[24px] sm:text-[28px] font-bold text-[#243B64] tracking-[-0.02em] leading-tight">
              {t('dashboard.greeting')}, {user?.fullName}
            </h1>
            <PageGuideBadge guide={FEATURE_GUIDES.dashboard} />
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[#64748B] mt-1">
            <span>{t('brand.fullName')}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Calendar className="h-3.5 w-3.5" />
              {summary.currentDateDhaka} ({t('common.dhakaTimezone')})
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Academic session selector"
            value={selectedSession}
            onChange={(e) => setSelectedSession(e.target.value)}
            className="h-9 px-3 text-[13px] text-[#172033] bg-white border border-[#E7EBF2] rounded-[8px] focus:outline-none focus:ring-2 focus:ring-[#4263EB]/25 focus:border-[#4263EB] shrink-0"
          >
            <option value="SES-2026">Academic Session 2026</option>
            <option value="SES-2025">Academic Session 2025</option>
          </select>

          {can('students.write') && (
            <HelpTooltip guide={FEATURE_GUIDES['action-add-student']} placement="bottom">
              <Button size="sm" onClick={() => navigate('/students?action=add')}>
                <UserPlus className="h-4 w-4" />
                {t('dashboard.quickActions.addStudent')}
              </Button>
            </HelpTooltip>
          )}
          {can('payments.collect') && (
            <HelpTooltip guide={FEATURE_GUIDES.payments} placement="bottom">
              <Button variant="secondary" size="sm" onClick={() => navigate('/payments?action=collect')}>
                <CreditCard className="h-4 w-4" />
                {t('dashboard.quickActions.recordPayment')}
              </Button>
            </HelpTooltip>
          )}
          {can('teachers.write') && (
            <HelpTooltip guide={FEATURE_GUIDES.teachers} placement="bottom">
              <Button variant="outline" size="sm" onClick={() => navigate('/teachers?action=add')}>
                <Users className="h-4 w-4" />
                {t('dashboard.quickActions.addTeacher')}
              </Button>
            </HelpTooltip>
          )}
          {can('attendance.scan') && (
            <HelpTooltip guide={FEATURE_GUIDES['qr-scanner']} placement="bottom">
              <Button variant="outline" size="sm" onClick={() => navigate('/attendance/scanner')}>
                <QrCode className="h-4 w-4" />
                {t('dashboard.quickActions.openScanner')}
              </Button>
            </HelpTooltip>
          )}
        </div>
      </div>

      {/* 4 Primary KPI Cards (UI Spec §4.2) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="p-5">
          <div className="flex items-start justify-between">
            <p className="text-[13px] font-medium text-[#64748B]">
              {t('dashboard.kpis.totalStudents')}
            </p>
            <GraduationCap className="h-4 w-4 text-[#4263EB]" />
          </div>
          <p className="text-[28px] font-bold text-[#172033] tabular-nums mt-2 leading-none">
            {k.activeStudents}
          </p>
          <div className="flex items-center justify-between text-[12px] text-[#64748B] mt-3 pt-2.5 border-t border-[#E7EBF2]">
            <span className="text-[#15966A] font-medium tabular-nums">
              +{k.newAdmissionsThisMonth} {t('dashboard.kpis.newThisMonth')}
            </span>
            <span className="tabular-nums">{k.totalStudents} total</span>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-start justify-between">
            <p className="text-[13px] font-medium text-[#64748B]">
              {t('dashboard.kpis.monthlyCollection')}
            </p>
            <TrendingUp className="h-4 w-4 text-[#15966A]" />
          </div>
          <div className="mt-2">
            <SensitiveAmount
              amount={k.monthlyCollection}
              size="kpi"
              label="Monthly collection"
              className="text-[26px] font-bold text-[#172033] leading-none"
            />
          </div>
          <div className="flex items-center justify-between text-[12px] text-[#64748B] mt-3 pt-2.5 border-t border-[#E7EBF2]">
            <span
              className={
                collectionDiff >= 0 ? 'text-[#15966A] font-medium tabular-nums' : 'text-[#D99020] font-medium tabular-nums'
              }
            >
              {collectionDiff >= 0 ? '+' : ''}
              {collectionPct}% {t('dashboard.kpis.vsLastMonth')}
            </span>
            <SensitiveAmount
              amount={k.previousMonthCollection}
              size="sm"
              label="Previous month collection"
              className="text-[12px] text-[#64748B]"
            />
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-start justify-between">
            <p className="text-[13px] font-medium text-[#64748B]">
              {t('dashboard.kpis.outstandingPrincipal')}
            </p>
            <AlertCircle className="h-4 w-4 text-[#D94848]" />
          </div>
          <div className="mt-2">
            <SensitiveAmount
              amount={k.outstandingPrincipal}
              size="kpi"
              label="Outstanding principal"
              className="text-[26px] font-bold text-[#172033] leading-none"
            />
          </div>
          <div className="flex items-center justify-between text-[12px] text-[#64748B] mt-3 pt-2.5 border-t border-[#E7EBF2]">
            <span className="tabular-nums">
              {k.studentsWithOutstanding} {t('dashboard.kpis.studentsWithDues')}
            </span>
            <Link
              to="/mms-administration/obligations"
              className="text-[#4263EB] font-semibold hover:underline inline-flex items-center gap-0.5"
            >
              {t('dashboard.kpis.viewObligations')}
            </Link>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-start justify-between">
            <p className="text-[13px] font-medium text-[#64748B]">
              {t('dashboard.kpis.todayAttendance')}
            </p>
            <QrCode className="h-4 w-4 text-[#3978D6]" />
          </div>
          <p className="text-[28px] font-bold text-[#172033] tabular-nums mt-2 leading-none">
            {k.todayAttendancePercent}%
          </p>
          <div className="flex items-center justify-between text-[12px] text-[#64748B] mt-3 pt-2.5 border-t border-[#E7EBF2]">
            <span className="tabular-nums font-medium text-[#172033]">
              {k.todayPresentStudents}/{k.activeStudents} present
            </span>
            <span className="tabular-nums">
              {k.todayEntryEvents} IN · {k.todayExitEvents} OUT
            </span>
          </div>
        </Card>
      </div>

      {/* 6 Secondary Institutional Metrics Strip */}
      <Card className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-[#E7EBF2]">
        <Link to="/mms-administration/teachers" className="p-4 hover:bg-[#F8FAFC] transition-colors">
          <p className="text-[12px] text-[#64748B]">{t('dashboard.kpis.teachersStaff')}</p>
          <p className="text-[19px] font-bold text-[#243B64] tabular-nums mt-1">
            {k.totalTeachers + k.totalStaff}
          </p>
          <p className="text-[11px] text-[#94A3B8] mt-0.5 tabular-nums">
            {k.totalTeachers} teachers · {k.totalStaff} staff
          </p>
        </Link>
        <Link to="/mms-administration/fee-applications" className="p-4 hover:bg-[#F8FAFC] transition-colors">
          <p className="text-[12px] text-[#64748B]">{t('dashboard.kpis.pendingApplications')}</p>
          <p className="text-[19px] font-bold text-[#D99020] tabular-nums mt-1">
            {k.pendingFeeApplications}
          </p>
          <p className="text-[11px] text-[#94A3B8] mt-0.5">Awaiting review</p>
        </Link>
        <Link to="/mms-administration/fine-exemptions" className="p-4 hover:bg-[#F8FAFC] transition-colors">
          <p className="text-[12px] text-[#64748B]">{t('dashboard.kpis.pendingExemptions')}</p>
          <p className="text-[19px] font-bold text-[#D99020] tabular-nums mt-1">
            {k.pendingFineExemptions}
          </p>
          <p className="text-[11px] text-[#94A3B8] mt-0.5">Provisional fines</p>
        </Link>
        <Link to="/mms-administration/late-fines" className="p-4 hover:bg-[#F8FAFC] transition-colors">
          <p className="text-[12px] text-[#64748B]">{t('dashboard.kpis.totalLateFines')}</p>
          <div className="mt-1">
            <SensitiveAmount
              amount={k.totalLateFines}
              size="md"
              label="Total late fines"
              className="text-[18px] font-bold text-[#D94848]"
            />
          </div>
          <p className="text-[11px] text-[#94A3B8] mt-1">
            {getActiveBillingPolicySummary().shortFineLabelEn}
          </p>
        </Link>
        <Link to="/mms-administration/charity-ledger" className="p-4 hover:bg-[#F8FAFC] transition-colors">
          <p className="text-[12px] text-[#64748B]">{t('dashboard.kpis.charityBalance')}</p>
          <div className="mt-1">
            <SensitiveAmount
              amount={k.charityBalance}
              withDecimals
              size="md"
              label="Charity balance"
              className="text-[18px] font-bold text-[#15966A]"
            />
          </div>
          <p className="text-[11px] text-[#94A3B8] mt-1">1% eligible fund</p>
        </Link>
        <Link to="/mms-administration/teacher-settlements" className="p-4 hover:bg-[#F8FAFC] transition-colors">
          <p className="text-[12px] text-[#64748B]">{t('dashboard.kpis.settlementDue')}</p>
          <div className="mt-1">
            <SensitiveAmount
              amount={k.teacherSettlementDue}
              size="md"
              label="Teacher settlement due"
              className="text-[18px] font-bold text-[#4263EB]"
            />
          </div>
          <p className="text-[11px] text-[#94A3B8] mt-1">66% teacher share</p>
        </Link>
      </Card>

      {/* Main Analytics Row: Financial Overview (8 cols) + Revenue Distribution 66:33:1 (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Card className="p-5 xl:col-span-8 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
            <div>
              <h2 className="text-[16px] font-semibold text-[#243B64]">
                {t('dashboard.charts.financialOverview')}
              </h2>
              <p className="text-[12.5px] text-[#64748B]">
                {t('dashboard.charts.financialSubtitle')}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={handleExportFinancial}>
              <Download className="h-3.5 w-3.5" />
              {t('dashboard.charts.exportReport')}
            </Button>
          </div>
          <div className="h-[290px] w-full">
            {summary.financialOverview.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.financialOverview} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E7EBF2" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fill: '#64748B', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `৳${v}`}
                  />
                  <Tooltip
                    formatter={(val: unknown) => formatBdt(Number(val))}
                    contentStyle={{
                      borderRadius: 10,
                      border: '1px solid #E7EBF2',
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    dataKey="collectedPrincipal"
                    name={t('dashboard.charts.collectedPrincipal')}
                    fill="#4263EB"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="outstandingPrincipal"
                    name={t('dashboard.charts.outstandingPrincipal')}
                    fill="#D99020"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="lateFineCollected"
                    name={t('dashboard.charts.lateFineCollected')}
                    fill="#D94848"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState title="No financial data available for this role." />
            )}
          </div>
        </Card>

        <Card className="p-5 xl:col-span-4 flex flex-col">
          <div className="mb-3">
            <h2 className="text-[16px] font-semibold text-[#243B64]">
              {t('dashboard.charts.revenueDistribution')}
            </h2>
            <p className="text-[12.5px] text-[#64748B]">
              {t('dashboard.charts.revenueSubtitle')}
            </p>
          </div>
          <div className="h-[205px] w-full">
            {summary.revenueDistribution.eligibleRevenue > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={revenueChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={82}
                    paddingAngle={2}
                  >
                    {revenueChartData.map((entry, idx) => (
                      <Cell key={entry.name} fill={REVENUE_COLORS[idx % REVENUE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val: unknown) => formatBdt(Number(val), true)} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState title="No eligible collected revenue yet." />
            )}
          </div>
          <div className="mt-2 pt-3 border-t border-[#E7EBF2] space-y-2 text-[13px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#64748B]">{t('dashboard.charts.teacherShare')}</span>
              <SensitiveAmount
                amount={summary.revenueDistribution.teacherShare}
                withDecimals
                size="sm"
                label="Teacher 66% share"
                className="font-semibold text-[#172033]"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#64748B]">{t('dashboard.charts.mentoriumShare')}</span>
              <SensitiveAmount
                amount={summary.revenueDistribution.mentoriumShare}
                withDecimals
                size="sm"
                label="Mentorium 33% share"
                className="font-semibold text-[#172033]"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#64748B]">{t('dashboard.charts.charityShare')}</span>
              <SensitiveAmount
                amount={summary.revenueDistribution.charityShare}
                withDecimals
                size="sm"
                label="Charity 1% share"
                className="font-semibold text-[#15966A]"
              />
            </div>
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#E7EBF2] font-semibold text-[#243B64]">
              <span>Total Reconciled (100%)</span>
              <SensitiveAmount
                amount={summary.revenueDistribution.eligibleRevenue}
                withDecimals
                size="sm"
                label="Total reconciled revenue"
                className="font-semibold text-[#243B64]"
              />
            </div>
          </div>
        </Card>
      </div>

      {/* Attendance 7-Day Trend + Pending Actions + Recent Activities */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Card className="p-5 xl:col-span-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-[16px] font-semibold text-[#243B64]">
                {t('dashboard.charts.attendanceOverview')}
              </h2>
              <p className="text-[12.5px] text-[#64748B]">
                {t('dashboard.charts.attendanceSubtitle')}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate('/attendance/daily')}>
              {t('dashboard.charts.viewAttendance')}
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-2 mb-4">
            <div className="rounded-[8px] bg-[#EAF8F1] px-3 py-2">
              <p className="text-[11px] font-medium text-[#15966A]">{t('dashboard.charts.presentToday')}</p>
              <p className="text-[18px] font-bold text-[#15966A] tabular-nums">
                {summary.attendanceOverview.presentToday}
              </p>
            </div>
            <div className="rounded-[8px] bg-[#FFF0F0] px-3 py-2">
              <p className="text-[11px] font-medium text-[#D94848]">{t('dashboard.charts.absentToday')}</p>
              <p className="text-[18px] font-bold text-[#D94848] tabular-nums">
                {summary.attendanceOverview.absentToday}
              </p>
            </div>
            <div className="rounded-[8px] bg-[#FFF6E5] px-3 py-2">
              <p className="text-[11px] font-medium text-[#D99020]">{t('dashboard.charts.incompleteToday')}</p>
              <p className="text-[18px] font-bold text-[#D99020] tabular-nums">
                {summary.attendanceOverview.incompleteSessions}
              </p>
            </div>
          </div>
          <div className="h-[190px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={summary.attendanceOverview.sevenDayTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7EBF2" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="present"
                  name="Present Students"
                  stroke="#4263EB"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#4263EB' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 xl:col-span-3 flex flex-col">
          <h2 className="text-[16px] font-semibold text-[#243B64] mb-3">
            {t('dashboard.charts.pendingActions')}
          </h2>
          <div className="space-y-2 flex-1">
            {summary.pendingActions.map((item) => (
              <Link
                key={item.id}
                to={item.route}
                className="flex items-center justify-between gap-2 p-3 rounded-[10px] border border-[#E7EBF2] hover:border-[#4263EB]/40 hover:bg-[#F8FAFC] transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-[#172033] truncate">
                    {t(`dashboard.actions.${item.category}`)}
                  </p>
                  <p className="text-[12px] text-[#64748B] tabular-nums mt-0.5">
                    {item.count} pending
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-[#64748B] shrink-0" />
              </Link>
            ))}
          </div>
        </Card>

        <Card className="p-5 xl:col-span-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[16px] font-semibold text-[#243B64]">
              {t('dashboard.charts.recentActivities')}
            </h2>
            {can('audit.read') && (
              <Link to="/mms-administration/system/audit-logs" className="text-[12.5px] font-semibold text-[#4263EB] hover:underline">
                View all
              </Link>
            )}
          </div>
          <div className="divide-y divide-[#E7EBF2] flex-1">
            {summary.recentActivities.length === 0 ? (
              <EmptyState title="No recent activities logged yet." />
            ) : (
              summary.recentActivities.slice(0, 6).map((act) => (
                <div key={act.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-[#172033] capitalize truncate">
                      {act.title.toLowerCase()}
                    </p>
                    <p className="text-[12px] text-[#64748B] truncate">
                      {act.entity} · {act.actor}
                    </p>
                  </div>
                  <span className="text-[11px] text-[#94A3B8] whitespace-nowrap tabular-nums shrink-0">
                    {formatDateTimeDhaka(act.timestamp)}
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
