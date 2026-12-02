import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Calculator,
  Eye,
  EyeOff,
  Lock,
  Receipt,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import {
  AccessRestrictedPanel,
  Button,
  Card,
  EmptyState,
  LoadingSkeleton,
  PageHeader,
  inputClass,
  selectClass,
} from '../../components/ui/primitives';
import { SensitiveAmount } from '../../components/ui/SensitiveAmount';
import { useFinanceData } from './useFinanceData';
import { getDhakaDateString } from '../../lib/businessRules';
import { computeMonthlyFinancialSnapshot } from '../../lib/financialCalculator';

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

export function ProfitCalculatorPage() {
  const { user, can, notify } = useAuth();
  const queryClient = useQueryClient();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const today = getDhakaDateString();
  const defaultYear = Number(today.slice(0, 4)) || 2026;
  const defaultMonth = Number(today.slice(5, 7)) || 1;

  const [selectedMonth, setSelectedMonth] = useState<number>(defaultMonth);
  const [selectedYear, setSelectedYear] = useState<number>(defaultYear);
  const [basis, setBasis] = useState<'projected' | 'collected'>('projected');

  // Pre-payout simulation controls
  const [includeStaffSalaries, setIncludeStaffSalaries] = useState(true);
  const [includeLateFines, setIncludeLateFines] = useState(true);
  const [extraExpenseInput, setExtraExpenseInput] = useState('');

  // Private Owner Overall Income Vault reveal state (strictly blurred by default)
  const [ownerVaultRevealed, setOwnerVaultRevealed] = useState(false);

  const canRead = can('finance.read');
  const query = useFinanceData(canRead);
  const data = query.data;

  const saveOwnerMutation = useMutation({
    mutationFn: (ownerTeacherId: string) =>
      apiRequest('/system/settings', {
        method: 'PATCH',
        body: { ownerTeacherId },
      }),
    onSuccess: () => {
      notify({ variant: 'success', title: 'Owner teacher profile updated for private vault.' });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
    },
    onError: (err: Error) =>
      notify({ variant: 'error', title: 'Failed to update owner profile', description: err.message }),
  });

  const yearOptions = useMemo(() => {
    const years = new Set<number>([defaultYear - 1, defaultYear, defaultYear + 1]);
    for (const o of data?.obligations || []) years.add(o.billingYear);
    for (const e of data?.expenses || []) years.add(e.billingYear);
    return Array.from(years).sort((a, b) => b - a);
  }, [data?.obligations, data?.expenses, defaultYear]);

  // Quick-jump chips for periods that already have generated obligations
  const activeObligationPeriods = useMemo(() => {
    const map = new Map<string, { year: number; month: number; count: number }>();
    for (const o of data?.obligations || []) {
      const key = `${o.billingYear}-${String(o.billingMonth).padStart(2, '0')}`;
      const prev = map.get(key) || { year: o.billingYear, month: o.billingMonth, count: 0 };
      prev.count += 1;
      map.set(key, prev);
    }
    return Array.from(map.values())
      .sort((a, b) => b.year - a.year || b.month - a.month)
      .slice(0, 6);
  }, [data?.obligations]);

  const extraExpenseNum = Math.max(0, Number(extraExpenseInput) || 0);
  const hasSimulationOverride =
    !includeStaffSalaries || !includeLateFines || extraExpenseNum > 0;

  const snapshot = useMemo(() => {
    if (!data) return null;
    return computeMonthlyFinancialSnapshot({
      billingMonth: selectedMonth,
      billingYear: selectedYear,
      obligations: data.obligations,
      payments: data.payments,
      revenueAllocations: data.revenueAllocations,
      students: data.students,
      batches: data.batches,
      subjects: data.subjects,
      teachers: data.teachers,
      teacherAssignments: data.teacherAssignments,
      teacherSalaries: data.teacherSalaries,
      teacherSettlements: data.settlements,
      staff: data.staff || [],
      expenses: data.expenses || [],
      defaultPercents: data.settings
        ? {
            teacherPct: data.settings.revenueShareTeacherPct,
            mentoriumPct: data.settings.revenueShareMentoriumPct,
            charityPct: data.settings.revenueShareCharityPct,
          }
        : undefined,
      ownerTeacherId: data.settings?.ownerTeacherId,
      simulation: {
        includeStaffSalaries,
        includeLateFines,
        extraExpense: extraExpenseNum,
      },
    });
  }, [
    data,
    selectedMonth,
    selectedYear,
    includeStaffSalaries,
    includeLateFines,
    extraExpenseNum,
  ]);

  if (!canRead) return <AccessRestrictedPanel />;

  const monthLabel = MONTH_OPTIONS[selectedMonth - 1]?.label || String(selectedMonth);
  const periodTitle = `${monthLabel} ${selectedYear}`;
  const totals = snapshot ? (basis === 'projected' ? snapshot.projected : snapshot.collected) : null;
  const altTotals = snapshot ? (basis === 'projected' ? snapshot.collected : snapshot.projected) : null;

  const ownerTeaching = snapshot
    ? basis === 'projected'
      ? snapshot.ownerVault.ownerTeacherEarningsProjected
      : snapshot.ownerVault.ownerTeacherEarningsCollected
    : 0;
  const ownerInstNet = snapshot
    ? basis === 'projected'
      ? snapshot.ownerVault.institutionFinalNetProjected
      : snapshot.ownerVault.institutionFinalNetCollected
    : 0;
  const ownerOverall = snapshot
    ? basis === 'projected'
      ? snapshot.ownerVault.ownerOverallTotalProjected
      : snapshot.ownerVault.ownerOverallTotalCollected
    : 0;
  const ownerOverallAlt = snapshot
    ? basis === 'projected'
      ? snapshot.ownerVault.ownerOverallTotalCollected
      : snapshot.ownerVault.ownerOverallTotalProjected
    : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Monthly Profit & Pre-Payout Calculator"
        description="Preview exactly how much remains for Mentorium after all revenue-sharing splits, fixed teacher & staff salaries, charity reserve, and monthly expenses — before disbursing payouts."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/mms-administration/expenses">
              <Button variant="outline" size="sm">
                <Receipt className="h-4 w-4" />
                Manage Expenses
              </Button>
            </Link>
            <Link to="/mms-administration/teacher-settlements">
              <Button size="sm">
                <Users className="h-4 w-4" />
                Teacher Payroll
              </Button>
            </Link>
          </div>
        }
      />

      {/* Period & Basis Controls */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-36">
              <select
                aria-label="Calculator billing month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className={selectClass}
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="w-24">
              <select
                aria-label="Calculator billing year"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className={selectClass}
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            {activeObligationPeriods.length > 0 && (
              <div className="hidden md:flex items-center gap-1.5 text-[12px] text-[#64748B] pl-1">
                <span>Billed months:</span>
                {activeObligationPeriods.map((p) => {
                  const isCurrent = p.year === selectedYear && p.month === selectedMonth;
                  return (
                    <button
                      key={`${p.year}-${p.month}`}
                      type="button"
                      onClick={() => {
                        setSelectedYear(p.year);
                        setSelectedMonth(p.month);
                      }}
                      className={`px-2 py-1 rounded-[6px] border text-[11.5px] font-medium transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-[#EEF2FF] border-[#4263EB] text-[#4263EB]'
                          : 'bg-white border-[#E7EBF2] text-[#475569] hover:border-[#CBD5E1]'
                      }`}
                    >
                      {MONTH_OPTIONS[p.month - 1].label.slice(0, 3)} {p.year}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Projected vs Collected Basis Switcher */}
          <div
            role="group"
            aria-label="Calculation basis"
            className="inline-flex rounded-[10px] border border-[#E7EBF2] bg-[#F8FAFC] p-1 text-[12.5px]"
          >
            <button
              type="button"
              onClick={() => setBasis('projected')}
              className={`px-3 py-1.5 rounded-[7px] font-semibold transition-colors cursor-pointer ${
                basis === 'projected'
                  ? 'bg-white text-[#4263EB] shadow-xs'
                  : 'text-[#64748B] hover:text-[#172033]'
              }`}
            >
              Projected (All Billed)
            </button>
            <button
              type="button"
              onClick={() => setBasis('collected')}
              className={`px-3 py-1.5 rounded-[7px] font-semibold transition-colors cursor-pointer ${
                basis === 'collected'
                  ? 'bg-white text-[#15966A] shadow-xs'
                  : 'text-[#64748B] hover:text-[#172033]'
              }`}
            >
              Collected Cash Only
            </button>
          </div>
        </div>

        {/* Interactive What-If Simulator Strip */}
        <div className="pt-3 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-3 text-[12.5px]">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#243B64]">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#4263EB]" />
              Pre-Payout Controls:
            </span>
            <label className="inline-flex items-center gap-1.5 text-[#172033] cursor-pointer">
              <input
                type="checkbox"
                checked={includeStaffSalaries}
                onChange={(e) => setIncludeStaffSalaries(e.target.checked)}
              />
              Include Staff Salaries
            </label>
            <label className="inline-flex items-center gap-1.5 text-[#172033] cursor-pointer">
              <input
                type="checkbox"
                checked={includeLateFines}
                onChange={(e) => setIncludeLateFines(e.target.checked)}
              />
              Include Late Fines
            </label>
            <div className="flex items-center gap-2">
              <label htmlFor="sim-extra-expense" className="text-[#64748B] whitespace-nowrap">
                Extra Planned Expense (৳):
              </label>
              <div className="w-28">
                <input
                  id="sim-extra-expense"
                  type="number"
                  min={0}
                  value={extraExpenseInput}
                  onChange={(e) => setExtraExpenseInput(e.target.value)}
                  placeholder="0"
                  className={`${inputClass} h-8 text-[12.5px]`}
                />
              </div>
            </div>
          </div>
          {hasSimulationOverride && (
            <button
              type="button"
              onClick={() => {
                setIncludeStaffSalaries(true);
                setIncludeLateFines(true);
                setExtraExpenseInput('');
              }}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#4263EB] hover:underline cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Controls
            </button>
          )}
        </div>
      </Card>

      {query.isLoading || !snapshot || !totals || !altTotals ? (
        <Card className="p-6">
          <LoadingSkeleton rows={6} />
        </Card>
      ) : (
        <>
          {/* Top 4 Executive Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Card className="p-4">
              <div className="text-[12px] font-medium text-[#64748B]">
                {basis === 'projected' ? 'Total Billed Tuition Pool' : 'Collected Tuition Pool'}
              </div>
              <div className="mt-2">
                <SensitiveAmount
                  amount={totals.totalStudentTuition}
                  withDecimals
                  size="lg"
                  label="Total student tuition pool"
                  className="text-[22px] font-bold text-[#172033] tabular-nums"
                />
              </div>
              <div className="mt-1.5 text-[11.5px] text-[#64748B]">
                {snapshot.paidObligationCount} of {snapshot.billedObligationCount} student bills paid
              </div>
            </Card>

            <Card className="p-4">
              <div className="text-[12px] font-medium text-[#64748B]">
                Total Teacher &amp; Staff Payouts
              </div>
              <div className="mt-2">
                <SensitiveAmount
                  amount={totals.totalAllPayouts}
                  withDecimals
                  size="lg"
                  label="Total teacher and staff payouts"
                  className="text-[22px] font-bold text-[#4263EB] tabular-nums"
                />
              </div>
              <div className="mt-1.5 text-[11.5px] text-[#64748B]">
                Rev-share + Fixed teachers + Staff
              </div>
            </Card>

            <Card className="p-4">
              <div className="text-[12px] font-medium text-[#64748B]">
                {basis === 'projected' ? 'Expenses (Incurred) & Charity' : 'Expenses (Cash Paid) & Charity'}
              </div>
              <div className="mt-2">
                <SensitiveAmount
                  amount={
                    (basis === 'projected' ? totals.totalExpenses : totals.totalExpensesPaid) +
                    totals.extraSimulatedExpense +
                    totals.totalCharityReserve
                  }
                  withDecimals
                  size="lg"
                  label="Expenses and charity reserve"
                  className="text-[22px] font-bold text-[#D94848] tabular-nums"
                />
              </div>
              <div className="mt-1.5 text-[11.5px] text-[#64748B]">
                {snapshot.monthlyExpenses.length} expense(s)
                {totals.totalExpensesDue > 0
                  ? ` · ৳${totals.totalExpensesDue.toLocaleString()} unpaid due (বাকী)`
                  : ' + charity reserve'}
              </div>
            </Card>

            <Card
              className={`p-4 ${
                totals.institutionFinalNetIncome < 0
                  ? 'bg-[#FFF5F5] border-[#FECACA]'
                  : 'bg-[#F4FBF7] border-[#C6F0DC]'
              }`}
            >
              <div
                className={`text-[12px] font-semibold ${
                  totals.institutionFinalNetIncome < 0 ? 'text-[#B91C1C]' : 'text-[#047857]'
                }`}
              >
                Institution Final Net Balance
              </div>
              <div className="mt-2">
                <SensitiveAmount
                  amount={totals.institutionFinalNetIncome}
                  withDecimals
                  size="lg"
                  label="Institution final net balance"
                  className={`text-[22px] font-bold tabular-nums ${
                    totals.institutionFinalNetIncome < 0 ? 'text-[#B91C1C]' : 'text-[#047857]'
                  }`}
                />
              </div>
              <div className="mt-1.5 text-[11.5px] text-[#475569] flex items-center gap-1 flex-wrap">
                <span>{basis === 'projected' ? 'Collected net:' : 'Projected net:'}</span>
                <SensitiveAmount
                  amount={altTotals.institutionFinalNetIncome}
                  withDecimals
                  size="sm"
                  label="Alternate basis institution net balance"
                  className="font-semibold text-[#172033]"
                />
              </div>
            </Card>
          </div>

          {/* Main Grid: Waterfall Ledger + Super Admin Secret Owner Vault */}
          <div className={`grid grid-cols-1 ${isSuperAdmin ? 'xl:grid-cols-12' : ''} gap-5`}>
            {/* Step-by-step Cashflow Waterfall */}
            <Card className={`${isSuperAdmin ? 'xl:col-span-7' : ''} overflow-hidden`}>
              <div className="px-5 py-4 border-b border-[#E7EBF2] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold text-[#243B64] flex items-center gap-2">
                    <Calculator className="h-4 w-4 text-[#4263EB]" />
                    Monthly Cashflow &amp; Deduction Waterfall — {periodTitle}
                  </h2>
                  <p className="text-[12px] text-[#64748B]">
                    {basis === 'projected'
                      ? 'Calculated from all generated monthly student bills (before collection completes).'
                      : 'Calculated strictly from collected cash payments recorded this month.'}
                  </p>
                </div>
                <span className="text-[11.5px] font-medium text-[#64748B]">
                  Tap any figure to reveal
                </span>
              </div>

              <div className="divide-y divide-[#F1F5F9] text-[13.5px]">
                <WaterfallRow
                  sign="100%"
                  label="Total Student Tuition Pool"
                  sublabel={`${snapshot.batchRows.length} active billing batch(es)`}
                  amount={totals.totalStudentTuition}
                  tone="primary"
                />
                <WaterfallRow
                  sign="−"
                  label="Revenue-Sharing Teacher Payouts"
                  sublabel="Uses each batch's Custom Split or Default 66%"
                  amount={totals.totalRevenueTeacherPayouts}
                  tone="deduct"
                />
                <WaterfallRow
                  sign="−"
                  label="Charity Fund Reserve"
                  sublabel="Per-batch custom charity % or default 1%"
                  amount={totals.totalCharityReserve}
                  tone="deduct"
                />
                <WaterfallRow
                  sign="="
                  label="Institution Gross Tuition Share"
                  sublabel="Mentorium's retained share from student tuition"
                  amount={totals.institutionGrossTuitionShare}
                  tone="subtotal"
                />
                {includeLateFines && (
                  <WaterfallRow
                    sign="+"
                    label="Collected Late Fines"
                    sublabel="100% retained by institution"
                    amount={totals.lateFinesIncluded}
                    tone="add"
                  />
                )}
                <WaterfallRow
                  sign="−"
                  label="Fixed-Salary Teacher Payroll"
                  sublabel={`${snapshot.teacherRows.filter((t) => t.compensationCategory === 'FIXED_SALARY').length} active fixed-salary teacher(s)`}
                  amount={totals.totalFixedTeacherSalaries}
                  tone="deduct"
                />
                {includeStaffSalaries && (
                  <WaterfallRow
                    sign="−"
                    label="Active Staff Salaries"
                    sublabel={`${snapshot.staffRows.length} active staff member(s)`}
                    amount={totals.totalStaffSalaries}
                    tone="deduct"
                  />
                )}
                <WaterfallRow
                  sign="="
                  label="Balance After All Teacher & Staff Payouts"
                  sublabel="Before deducting coaching operating expenses"
                  amount={totals.institutionAfterPayroll}
                  tone="subtotal"
                />
                <WaterfallRow
                  sign="−"
                  label={
                    basis === 'projected'
                      ? 'Monthly Institutional Expenses (Total Incurred)'
                      : 'Monthly Institutional Expenses (Cash Paid)'
                  }
                  sublabel={
                    totals.totalExpensesDue > 0
                      ? `${snapshot.monthlyExpenses.length} expense(s) in ${periodTitle} · Paid ৳${totals.totalExpensesPaid.toLocaleString()}, Unpaid Due ৳${totals.totalExpensesDue.toLocaleString()}`
                      : `${snapshot.monthlyExpenses.length} logged expense(s) in ${periodTitle}`
                  }
                  amount={basis === 'projected' ? totals.totalExpenses : totals.totalExpensesPaid}
                  tone="deduct"
                />
                {totals.extraSimulatedExpense > 0 && (
                  <WaterfallRow
                    sign="−"
                    label="Simulated Extra Planned Expense"
                    sublabel="Temporary what-if adjustment"
                    amount={totals.extraSimulatedExpense}
                    tone="deduct"
                  />
                )}
                <div
                  className={`px-5 py-4 flex items-center justify-between gap-4 ${
                    totals.institutionFinalNetIncome < 0 ? 'bg-[#FFF5F5]' : 'bg-[#F4FBF7]'
                  }`}
                >
                  <div>
                    <div
                      className={`text-[14px] font-bold ${
                        totals.institutionFinalNetIncome < 0 ? 'text-[#B91C1C]' : 'text-[#047857]'
                      }`}
                    >
                      Final Net Institutional Balance Remaining
                    </div>
                    <div className="text-[12px] text-[#475569]">
                      Net profit remaining in Mentorium after every payout &amp; expense
                    </div>
                  </div>
                  <SensitiveAmount
                    amount={totals.institutionFinalNetIncome}
                    withDecimals
                    size="lg"
                    label="Final net institutional balance remaining"
                    className={`text-[20px] font-bold tabular-nums ${
                      totals.institutionFinalNetIncome < 0 ? 'text-[#B91C1C]' : 'text-[#047857]'
                    }`}
                  />
                </div>
              </div>
            </Card>

            {/* SUPER ADMIN ONLY: Secret Blurred Owner Overall Income Vault */}
            {isSuperAdmin && (
              <div
                data-testid="owner-income-vault"
                className="xl:col-span-5 rounded-[14px] bg-[#142038] text-white border border-[#273857] p-5 flex flex-col justify-between gap-5"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#93B4FF]">
                        <Lock className="h-3.5 w-3.5" />
                        Super Admin Private Vault
                      </div>
                      <h2 className="text-[17px] font-bold text-white mt-1">
                        Owner Overall Income
                      </h2>
                      <p className="text-[12px] text-[#94A3B8] mt-0.5">
                        Combines your personal teaching earnings with Mentorium&apos;s final net balance for {periodTitle}.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOwnerVaultRevealed((v) => !v)}
                      aria-label={ownerVaultRevealed ? 'Hide private owner income' : 'Reveal private owner income'}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] bg-[#223454] hover:bg-[#2C4269] border border-[#334B75] text-[12px] font-semibold text-white transition-colors shrink-0 cursor-pointer"
                    >
                      {ownerVaultRevealed ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Hide
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          Reveal
                        </>
                      )}
                    </button>
                  </div>

                  {/* Owner Teacher Profile Linker */}
                  <div className="rounded-[10px] bg-[#1C2C49] border border-[#2B3F63] p-3">
                    <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#94A3B8] mb-1.5">
                      <span>Linked Owner Teacher Profile</span>
                      <span className="font-mono text-[#93B4FF]">
                        {snapshot.ownerVault.ownerTeacherId || 'Not linked'}
                      </span>
                    </div>
                    <select
                      aria-label="Linked owner teacher profile"
                      value={snapshot.ownerVault.ownerTeacherId || ''}
                      onChange={(e) => {
                        if (e.target.value) saveOwnerMutation.mutate(e.target.value);
                      }}
                      disabled={saveOwnerMutation.isPending}
                      className="w-full h-9 rounded-[8px] bg-[#142038] border border-[#334B75] px-2.5 text-[13px] text-white focus:outline-none focus:border-[#6B8BFF]"
                    >
                      {(data?.teachers || []).map((t) => (
                        <option key={t.teacherId} value={t.teacherId}>
                          {t.fullName} ({t.teacherId})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Secret Blurred Equation Breakdown */}
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between gap-3 rounded-[10px] bg-[#1C2C49]/80 border border-[#2B3F63] px-3.5 py-3">
                      <div className="min-w-0">
                        <div className="text-[12px] text-[#CBD5E1]">
                          {snapshot.ownerVault.ownerTeacherName} — Teaching Share
                        </div>
                        <div className="text-[11px] text-[#94A3B8]">
                          {basis === 'projected' ? 'Projected from billed students' : 'Collected revenue share'}
                        </div>
                      </div>
                      <VaultAmount
                        amount={ownerTeaching}
                        revealed={ownerVaultRevealed}
                        onToggle={() => setOwnerVaultRevealed((v) => !v)}
                        className="text-[16px] font-bold text-[#93B4FF]"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-[10px] bg-[#1C2C49]/80 border border-[#2B3F63] px-3.5 py-3">
                      <div className="min-w-0">
                        <div className="text-[12px] text-[#CBD5E1]">
                          + Institution Final Net Balance
                        </div>
                        <div className="text-[11px] text-[#94A3B8]">
                          After all teacher/staff payouts &amp; expenses
                        </div>
                      </div>
                      <VaultAmount
                        amount={ownerInstNet}
                        revealed={ownerVaultRevealed}
                        onToggle={() => setOwnerVaultRevealed((v) => !v)}
                        className={`text-[16px] font-bold ${
                          ownerInstNet < 0 ? 'text-[#FCA5A5]' : 'text-[#6EE7B7]'
                        }`}
                      />
                    </div>

                    <div className="rounded-[12px] bg-[#223557] border border-[#3B5584] px-4 py-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#93B4FF]">
                            = Owner Overall Total Income
                          </div>
                          <div className="text-[11.5px] text-[#CBD5E1] mt-0.5">
                            {basis === 'projected' ? 'Projected Total' : 'Collected Cash Total'} ({periodTitle})
                          </div>
                        </div>
                        <VaultAmount
                          amount={ownerOverall}
                          revealed={ownerVaultRevealed}
                          onToggle={() => setOwnerVaultRevealed((v) => !v)}
                          className="text-[22px] font-bold text-white"
                        />
                      </div>
                      <div className="mt-2.5 pt-2.5 border-t border-[#334B75] flex items-center justify-between text-[11.5px] text-[#94A3B8]">
                        <span>
                          {basis === 'projected'
                            ? 'Collected Cash Overall:'
                            : 'Projected Billed Overall:'}
                        </span>
                        <VaultAmount
                          amount={ownerOverallAlt}
                          revealed={ownerVaultRevealed}
                          onToggle={() => setOwnerVaultRevealed((v) => !v)}
                          className="text-[12.5px] font-semibold text-[#CBD5E1]"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-[11.5px] text-[#94A3B8] pt-2 border-t border-[#273857]">
                  <ShieldCheck className="h-4 w-4 text-[#6EE7B7] shrink-0" />
                  <span>
                    Visible exclusively to Super Admin and privacy-blurred by default.
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Batch-by-Batch Split Table */}
          <Card className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E7EBF2] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-[#243B64]">
                  Batch-Wise Revenue Split — {periodTitle}
                </h2>
                <p className="text-[12px] text-[#64748B]">
                  Reflects each batch&apos;s active split policy (Default 66:33:1 or Custom Split).
                </p>
              </div>
              <Link to="/mms-administration/batches" className="text-[12.5px] font-medium text-[#4263EB] hover:underline">
                Configure Batch Splits →
              </Link>
            </div>
            {snapshot.batchRows.length === 0 ? (
              <EmptyState
                title={`No student fee obligations found for ${periodTitle}`}
                description="Generate Monthly Fee Obligations first to calculate batch-wise tuition pools and revenue sharing."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[11.5px] uppercase text-[#64748B]">
                      <th className="px-4 py-3">Batch</th>
                      <th className="px-4 py-3">Split Policy</th>
                      <th className="px-4 py-3 text-right">Students</th>
                      <th className="px-4 py-3 text-right">
                        {basis === 'projected' ? 'Billed Tuition' : 'Collected Tuition'}
                      </th>
                      <th className="px-4 py-3 text-right">Teacher Share</th>
                      <th className="px-4 py-3 text-right">Charity</th>
                      <th className="px-4 py-3 text-right">Institution Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7EBF2]">
                    {snapshot.batchRows.map((row) => {
                      const tuition =
                        basis === 'projected' ? row.billedPrincipal : row.collectedPrincipal;
                      const tShare =
                        basis === 'projected'
                          ? row.projectedTeacherShare
                          : row.collectedTeacherShare;
                      const cShare =
                        basis === 'projected'
                          ? row.projectedCharityShare
                          : row.collectedCharityShare;
                      const iShare =
                        basis === 'projected'
                          ? row.projectedInstitutionShare
                          : row.collectedInstitutionShare;
                      return (
                        <tr key={row.batchId} className="hover:bg-[#F8FAFC]">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#172033]">{row.batchName}</div>
                            <div className="text-[11.5px] text-[#64748B]">
                              {row.className} · <span className="font-mono">{row.batchId}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`font-mono text-[12px] font-semibold ${
                                row.isCustomBatchSplit ? 'text-[#B45309]' : 'text-[#4263EB]'
                              }`}
                            >
                              {row.shareRatioLabel}
                            </span>
                            {row.isCustomBatchSplit && (
                              <div className="text-[10.5px] text-[#B45309]">Custom batch</div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-medium text-[#172033]">
                            {row.studentCount}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <SensitiveAmount amount={tuition} withDecimals size="sm" label={`${row.batchName} tuition`} />
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <SensitiveAmount
                              amount={tShare}
                              withDecimals
                              size="sm"
                              label={`${row.batchName} teacher share`}
                              className="font-semibold text-[#4263EB]"
                            />
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <SensitiveAmount
                              amount={cShare}
                              withDecimals
                              size="sm"
                              label={`${row.batchName} charity reserve`}
                              className="text-[#15966A]"
                            />
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <SensitiveAmount
                              amount={iShare}
                              withDecimals
                              size="sm"
                              label={`${row.batchName} institution share`}
                              className="font-bold text-[#172033]"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Teacher & Staff Pre-Payout Sheet */}
          <Card className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E7EBF2] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-[#243B64]">
                  Teacher &amp; Staff Pre-Payout Preview — {periodTitle}
                </h2>
                <p className="text-[12px] text-[#64748B]">
                  Review every teacher&apos;s calculated entitlement before disbursing monthly salaries and shares.
                </p>
              </div>
              <span className="text-[12px] text-[#64748B]">
                {snapshot.teacherRows.length} teacher(s) · {snapshot.staffRows.length} staff
              </span>
            </div>

            {snapshot.teacherRows.length === 0 && snapshot.staffRows.length === 0 ? (
              <EmptyState
                title="No active teachers or staff found"
                description="Add teachers or staff profiles to preview monthly disbursements."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[11.5px] uppercase text-[#64748B]">
                      <th className="px-4 py-3">Teacher / Staff</th>
                      <th className="px-4 py-3">Model</th>
                      <th className="px-4 py-3 text-right">Students</th>
                      <th className="px-4 py-3 text-right">Projected Payout</th>
                      <th className="px-4 py-3 text-right">Collected Payout</th>
                      <th className="px-4 py-3 text-right">Already Paid</th>
                      <th className="px-4 py-3 text-right">Remaining Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7EBF2]">
                    {snapshot.teacherRows.map((row) => {
                      const remaining =
                        basis === 'projected' ? row.remainingProjected : row.remainingCollected;
                      return (
                        <tr key={row.teacherId} className="hover:bg-[#F8FAFC]">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#172033]">
                              {row.teacherName}
                              {isSuperAdmin && row.isOwner && (
                                <span className="ml-2 text-[10.5px] font-semibold text-[#4263EB]">
                                  (Owner)
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[11px] text-[#64748B]">
                              {row.teacherId}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[#475569]">
                            {row.compensationCategory === 'REVENUE_SHARING'
                              ? 'Revenue Sharing'
                              : 'Fixed Salary'}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-[#172033]">
                            {row.studentCount}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <SensitiveAmount
                              amount={row.projectedPayout}
                              withDecimals
                              size="sm"
                              label={`${row.teacherName} projected payout`}
                              className="font-semibold text-[#172033]"
                            />
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <SensitiveAmount
                              amount={row.collectedPayout}
                              withDecimals
                              size="sm"
                              label={`${row.teacherName} collected payout`}
                              className="font-semibold text-[#4263EB]"
                            />
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <SensitiveAmount
                              amount={row.alreadyPaid}
                              withDecimals
                              size="sm"
                              label={`${row.teacherName} already paid`}
                              className="text-[#15966A]"
                            />
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <SensitiveAmount
                              amount={remaining}
                              withDecimals
                              size="sm"
                              label={`${row.teacherName} remaining payout`}
                              className="font-bold text-[#D99020]"
                            />
                          </td>
                        </tr>
                      );
                    })}
                    {includeStaffSalaries &&
                      snapshot.staffRows.map((st) => (
                        <tr key={st.staffId} className="bg-[#FAFBFE] hover:bg-[#F8FAFC]">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#172033]">{st.fullName}</div>
                            <div className="font-mono text-[11px] text-[#64748B]">
                              {st.staffId} · {st.designation}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[#64748B]">Staff Salary</td>
                          <td className="px-4 py-3 text-right text-[#94A3B8]">—</td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <SensitiveAmount amount={st.monthlySalary} withDecimals size="sm" label={`${st.fullName} salary`} />
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <SensitiveAmount amount={st.monthlySalary} withDecimals size="sm" label={`${st.fullName} salary`} />
                          </td>
                          <td className="px-4 py-3 text-right text-[#94A3B8]">—</td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <SensitiveAmount
                              amount={st.monthlySalary}
                              withDecimals
                              size="sm"
                              label={`${st.fullName} payable`}
                              className="font-semibold text-[#D99020]"
                            />
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function WaterfallRow({
  sign,
  label,
  sublabel,
  amount,
  tone,
}: {
  sign: string;
  label: string;
  sublabel: string;
  amount: number;
  tone: 'primary' | 'deduct' | 'add' | 'subtotal';
}) {
  const rowBg = tone === 'subtotal' ? 'bg-[#F8FAFC]' : 'bg-white';
  const signColor =
    tone === 'deduct'
      ? 'text-[#D94848]'
      : tone === 'add'
        ? 'text-[#15966A]'
        : tone === 'subtotal'
          ? 'text-[#243B64]'
          : 'text-[#4263EB]';
  const amountColor =
    tone === 'deduct'
      ? 'text-[#D94848]'
      : tone === 'add'
        ? 'text-[#15966A]'
        : 'text-[#172033]';

  return (
    <div className={`px-5 py-3 flex items-center justify-between gap-4 ${rowBg}`}>
      <div className="flex items-start gap-3 min-w-0">
        <span className={`font-mono text-[12px] font-bold w-9 shrink-0 pt-0.5 ${signColor}`}>
          {sign}
        </span>
        <div className="min-w-0">
          <div className={`${tone === 'subtotal' ? 'font-semibold text-[#243B64]' : 'font-medium text-[#172033]'}`}>
            {label}
          </div>
          <div className="text-[11.5px] text-[#64748B]">{sublabel}</div>
        </div>
      </div>
      <div className="shrink-0 tabular-nums">
        <SensitiveAmount
          amount={amount}
          withDecimals
          size="sm"
          label={label}
          className={`font-semibold ${amountColor}`}
        />
      </div>
    </div>
  );
}

function VaultAmount({
  amount,
  revealed,
  onToggle,
  className = '',
}: {
  amount: number;
  revealed: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const abs = Math.abs(amount);
  const formatted = `${amount < 0 ? '-' : ''}৳${abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

  return (
    <button
      type="button"
      onClick={onToggle}
      title={revealed ? 'Click to blur amount' : 'Click to reveal private amount'}
      className={`tabular-nums text-right transition-all cursor-pointer select-none focus:outline-none ${className}`}
    >
      <span
        className={
          revealed
            ? 'inline-block transition-all duration-200'
            : 'inline-block blur-[8px] opacity-75 transition-all duration-200'
        }
      >
        {formatted}
      </span>
    </button>
  );
}
