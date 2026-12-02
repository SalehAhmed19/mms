import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Banknote,
  Calculator,
  CheckCircle2,
  Clock,
  Download,
  History,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import type {
  ExpenseCategory,
  ExpensePaymentStatus,
  ExpenseRecord,
  PaymentMethod,
} from '../../types/mms';
import {
  AccessRestrictedPanel,
  Button,
  Card,
  EmptyState,
  Field,
  LoadingSkeleton,
  Modal,
  PageHeader,
  inputClass,
  selectClass,
  textareaClass,
} from '../../components/ui/primitives';
import { SensitiveAmount } from '../../components/ui/SensitiveAmount';
import { useFinanceData } from './useFinanceData';
import { getDhakaDateString } from '../../lib/businessRules';
import { exportToCsv } from '../../lib/utils';
import {
  EXPENSE_CATEGORIES,
  computeMonthlyFinancialSnapshot,
} from '../../lib/financialCalculator';
import {
  deriveExpensePaymentStatus,
  normalizeExpenseRecord,
  round2,
  summarizeExpenses,
  type NormalizedExpenseRecord,
} from '../../lib/expenseAccounting';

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

const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'Bank Transfer',
  'Mobile Financial Services',
  'Other',
];

type PaymentMode = 'full' | 'partial' | 'unpaid';
type StatusFilterValue = 'ALL' | 'WITH_DUE' | 'Unpaid' | 'Partial' | 'Paid';

function ExpenseStatusBadge({ status }: { status: ExpensePaymentStatus }) {
  if (status === 'Paid') {
    return (
      <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 text-[11px] font-semibold text-[#047857]">
        <CheckCircle2 className="h-3 w-3" />
        Paid
      </span>
    );
  }
  if (status === 'Partial') {
    return (
      <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#FFFBEB] border border-[#FDE68A] px-2 py-0.5 text-[11px] font-semibold text-[#B45309]">
        <Clock className="h-3 w-3" />
        Partial Due
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#FFF5F5] border border-[#FECACA] px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
      <AlertCircle className="h-3 w-3" />
      Unpaid (বাকী)
    </span>
  );
}

export function ExpensesPage() {
  const { can, canTab, notify } = useAuth();
  const queryClient = useQueryClient();

  const today = getDhakaDateString();
  const defaultYear = Number(today.slice(0, 4)) || 2026;
  const defaultMonth = Number(today.slice(5, 7)) || 1;

  const [selectedMonth, setSelectedMonth] = useState<number>(defaultMonth);
  const [selectedYear, setSelectedYear] = useState<number>(defaultYear);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Add / Edit Expense Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<NormalizedExpenseRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NormalizedExpenseRecord | null>(null);

  // Settle Due / History Modal state
  const [settleTarget, setSettleTarget] = useState<NormalizedExpenseRecord | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleDate, setSettleDate] = useState(today);
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('Cash');
  const [settleRef, setSettleRef] = useState('');
  const [settleNotes, setSettleNotes] = useState('');

  // Add / Edit Form fields
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Rent');
  const [amount, setAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('full');
  const [paidAmountInput, setPaidAmountInput] = useState('');
  const [expenseDate, setExpenseDate] = useState(today);
  const [billingMonth, setBillingMonth] = useState<number>(defaultMonth);
  const [billingYear, setBillingYear] = useState<number>(defaultYear);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [paidTo, setPaidTo] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');

  const canReadFullFinance = can('finance.read');
  const canReadExpenses = can('expenses.read') || canReadFullFinance;
  const canWrite = can('expenses.write') || can('finance.write');
  const canOpenProfitCalc = canTab('profit-calculator');

  // Full finance users load complete finance overview (for net income waterfall);
  // Expenses-only users load strictly /expenses without touching student fees or payroll.
  const financeQuery = useFinanceData(canReadFullFinance);
  const expensesOnlyQuery = useQuery({
    queryKey: ['expenses-only-list'],
    queryFn: async () =>
      (await apiRequest<{ expenses: ExpenseRecord[] }>('/expenses')).data?.expenses || [],
    enabled: canReadExpenses && !canReadFullFinance,
  });

  const isLoading = canReadFullFinance ? financeQuery.isLoading : expensesOnlyQuery.isLoading;

  const invalidateExpenses = () => {
    queryClient.invalidateQueries({ queryKey: ['expenses-only-list'] });
    queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const openCreateModal = () => {
    setEditingExpense(null);
    setTitle('');
    setCategory('Rent');
    setAmount('');
    setPaymentMode('full');
    setPaidAmountInput('');
    setExpenseDate(today);
    setBillingMonth(selectedMonth);
    setBillingYear(selectedYear);
    setPaymentMethod('Cash');
    setPaidTo('');
    setReferenceNo('');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (exp: NormalizedExpenseRecord) => {
    setEditingExpense(exp);
    setTitle(exp.title);
    setCategory(exp.category);
    setAmount(String(exp.amount));
    if (exp.dueAmount <= 0) {
      setPaymentMode('full');
      setPaidAmountInput(String(exp.amount));
    } else if (exp.paidAmount <= 0) {
      setPaymentMode('unpaid');
      setPaidAmountInput('0');
    } else {
      setPaymentMode('partial');
      setPaidAmountInput(String(exp.paidAmount));
    }
    setExpenseDate(exp.expenseDate);
    setBillingMonth(exp.billingMonth);
    setBillingYear(exp.billingYear);
    setPaymentMethod(exp.paymentMethod);
    setPaidTo(exp.paidTo || '');
    setReferenceNo(exp.referenceNo || '');
    setNotes(exp.notes || '');
    setModalOpen(true);
  };

  const openSettleModal = (exp: NormalizedExpenseRecord) => {
    setSettleTarget(exp);
    setSettleAmount(exp.dueAmount > 0 ? String(exp.dueAmount) : '');
    setSettleDate(today);
    setSettleMethod(exp.paymentMethod || 'Cash');
    setSettleRef('');
    setSettleNotes('');
  };

  // Live computed paid & due values inside the Add/Edit modal
  const numericAmount = Math.max(0, round2(Number(amount) || 0));
  const resolvedPaidAmount = useMemo(() => {
    if (paymentMode === 'full') return numericAmount;
    if (paymentMode === 'unpaid') return 0;
    const raw = Number(paidAmountInput);
    if (!Number.isFinite(raw) || raw < 0) return 0;
    return round2(raw);
  }, [paymentMode, numericAmount, paidAmountInput]);

  const paidExceedsTotal = paymentMode === 'partial' && resolvedPaidAmount > numericAmount + 0.005;
  const previewDueAmount = Math.max(0, round2(numericAmount - Math.min(resolvedPaidAmount, numericAmount)));
  const previewStatus = deriveExpensePaymentStatus(numericAmount, Math.min(resolvedPaidAmount, numericAmount));

  const saveMutation = useMutation({
    mutationFn: () => {
      if (paidExceedsTotal) {
        throw new Error('Paid amount cannot exceed total expense amount.');
      }
      const payload = {
        title: title.trim(),
        category,
        amount: numericAmount,
        paidAmount: Math.min(resolvedPaidAmount, numericAmount),
        expenseDate,
        billingMonth,
        billingYear,
        paymentMethod,
        paidTo: paidTo.trim() || undefined,
        referenceNo: referenceNo.trim() || undefined,
        notes: notes.trim() || undefined,
      };
      if (editingExpense) {
        return apiRequest<{ expense: ExpenseRecord }>(`/expenses/${editingExpense.expenseId}`, {
          method: 'PATCH',
          body: payload,
        });
      }
      return apiRequest<{ expense: ExpenseRecord }>('/expenses', {
        method: 'POST',
        body: payload,
      });
    },
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      invalidateExpenses();
      setSelectedMonth(billingMonth);
      setSelectedYear(billingYear);
      setModalOpen(false);
      setEditingExpense(null);
    },
    onError: (err: Error) =>
      notify({ variant: 'error', title: 'Could not save expense', description: err.message }),
  });

  const settleDueMutation = useMutation({
    mutationFn: () => {
      if (!settleTarget) throw new Error('No expense selected');
      const payAmt = round2(Number(settleAmount));
      if (!Number.isFinite(payAmt) || payAmt <= 0) {
        throw new Error('Enter a valid payment amount greater than 0.');
      }
      if (payAmt > settleTarget.dueAmount + 0.005) {
        throw new Error(`Payment amount cannot exceed remaining due (৳${settleTarget.dueAmount}).`);
      }
      return apiRequest<{ expense: ExpenseRecord; appliedAmount: number }>(
        `/expenses/${settleTarget.expenseId}/payments`,
        {
          method: 'POST',
          body: {
            amount: payAmt,
            paymentDate: settleDate,
            paymentMethod: settleMethod,
            referenceNo: settleRef.trim() || undefined,
            notes: settleNotes.trim() || undefined,
          },
        }
      );
    },
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      invalidateExpenses();
      setSettleTarget(null);
    },
    onError: (err: Error) =>
      notify({ variant: 'error', title: 'Due payment failed', description: err.message }),
  });

  const deleteMutation = useMutation({
    mutationFn: (expenseId: string) =>
      apiRequest(`/expenses/${expenseId}`, { method: 'DELETE' }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      invalidateExpenses();
      setDeleteTarget(null);
    },
    onError: (err: Error) =>
      notify({ variant: 'error', title: 'Delete failed', description: err.message }),
  });

  const data = financeQuery.data;
  const allExpenses = useMemo<NormalizedExpenseRecord[]>(() => {
    const raw = canReadFullFinance ? data?.expenses || [] : expensesOnlyQuery.data || [];
    return raw.map(normalizeExpenseRecord);
  }, [canReadFullFinance, data?.expenses, expensesOnlyQuery.data]);

  const yearOptions = useMemo(() => {
    const years = new Set<number>([defaultYear - 1, defaultYear, defaultYear + 1]);
    for (const o of data?.obligations || []) years.add(o.billingYear);
    for (const e of allExpenses) years.add(e.billingYear);
    return Array.from(years).sort((a, b) => b - a);
  }, [data?.obligations, allExpenses, defaultYear]);

  const snapshot = useMemo(() => {
    if (!canReadFullFinance || !data) return null;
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
    });
  }, [canReadFullFinance, data, selectedMonth, selectedYear]);

  const monthlyExpenses = useMemo<NormalizedExpenseRecord[]>(() => {
    if (snapshot) return snapshot.monthlyExpenses;
    return allExpenses
      .filter((e) => e.billingYear === selectedYear && e.billingMonth === selectedMonth)
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.createdAt.localeCompare(a.createdAt));
  }, [snapshot, allExpenses, selectedYear, selectedMonth]);

  const monthlySummary = useMemo(() => summarizeExpenses(monthlyExpenses), [monthlyExpenses]);

  const expensesByCategory = useMemo(() => {
    if (snapshot) return snapshot.expensesByCategory;
    const catMap = new Map<ExpenseCategory, { total: number; paid: number; due: number; count: number }>();
    for (const e of monthlyExpenses) {
      const prev = catMap.get(e.category) || { total: 0, paid: 0, due: 0, count: 0 };
      catMap.set(e.category, {
        total: round2(prev.total + e.amount),
        paid: round2(prev.paid + e.paidAmount),
        due: round2(prev.due + e.dueAmount),
        count: prev.count + 1,
      });
    }
    return Array.from(catMap.entries())
      .map(([category, info]) => ({ category, ...info }))
      .sort((a, b) => b.total - a.total);
  }, [snapshot, monthlyExpenses]);

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return monthlyExpenses.filter((e) => {
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
      if (statusFilter === 'WITH_DUE' && e.dueAmount <= 0) return false;
      if (
        (statusFilter === 'Paid' || statusFilter === 'Partial' || statusFilter === 'Unpaid') &&
        e.paymentStatus !== statusFilter
      ) {
        return false;
      }
      if (q) {
        const hit =
          e.title.toLowerCase().includes(q) ||
          e.expenseId.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          (e.paidTo || '').toLowerCase().includes(q) ||
          (e.notes || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [monthlyExpenses, categoryFilter, statusFilter, searchQuery]);

  const filteredTotals = useMemo(() => summarizeExpenses(filteredExpenses), [filteredExpenses]);

  if (!canReadExpenses) return <AccessRestrictedPanel />;

  const monthLabel = MONTH_OPTIONS[selectedMonth - 1]?.label || String(selectedMonth);
  const periodTitle = `${monthLabel} ${selectedYear}`;
  const activeTotals = snapshot?.collected;
  const projectedTotals = snapshot?.projected;
  const isNetNegative = (activeTotals?.institutionFinalNetIncome ?? 0) < 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Institutional Expenses"
        description="Track full-cash, partial-payment, and credit (বাকী) expenses. Settle remaining vendor dues anytime and watch cash vs. projected net profit update automatically."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canOpenProfitCalc && (
              <Link to="/mms-administration/profit-calculator">
                <Button variant="outline" size="sm">
                  <Calculator className="h-4 w-4" />
                  Profit Calculator
                </Button>
              </Link>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={filteredExpenses.length === 0}
              onClick={() =>
                exportToCsv(
                  `mentorium-expenses-${selectedYear}-${String(selectedMonth).padStart(2, '0')}`,
                  filteredExpenses.map((e) => ({
                    ExpenseID: e.expenseId,
                    Date: e.expenseDate,
                    Month: `${e.billingYear}-${String(e.billingMonth).padStart(2, '0')}`,
                    Title: e.title,
                    Category: e.category,
                    TotalAmountBDT: e.amount,
                    PaidAmountBDT: e.paidAmount,
                    DueAmountBDT: e.dueAmount,
                    PaymentStatus: e.paymentStatus,
                    LastPaymentDate: e.lastPaymentDate || '',
                    PaymentMethod: e.paymentMethod,
                    PaidTo: e.paidTo || '',
                    ReferenceNo: e.referenceNo || '',
                    RecordedBy: e.recordedBy,
                    Notes: e.notes || '',
                  }))
                )
              }
            >
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            {canWrite && (
              <Button size="sm" onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                Add Expense
              </Button>
            )}
          </div>
        }
      />

      {/* Period & Filter Controls */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-2">
            <select
              aria-label="Filter expenses by month"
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
          <div className="lg:col-span-2">
            <select
              aria-label="Filter expenses by year"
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
          <div className="lg:col-span-2">
            <select
              aria-label="Filter expenses by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className={selectClass}
            >
              <option value="ALL">All Categories</option>
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-3">
            <select
              aria-label="Filter expenses by payment status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilterValue)}
              className={selectClass}
            >
              <option value="ALL">All Payment Statuses</option>
              <option value="WITH_DUE">Has Due (Unpaid &amp; Partial)</option>
              <option value="Unpaid">Unpaid Only (সম্পূর্ণ বাকী)</option>
              <option value="Partial">Partial Due Only (আংশিক বাকী)</option>
              <option value="Paid">Fully Paid Only (পরিশোধিত)</option>
            </select>
          </div>
          <div className="relative lg:col-span-3">
            <Search className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              aria-label="Search expenses"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, vendor, notes..."
              className={`${inputClass} pl-9`}
            />
          </div>
        </div>
      </Card>

      {isLoading ? (
        <Card className="p-6">
          <LoadingSkeleton rows={5} />
        </Card>
      ) : (
        <>
          {/* KPI Strip — Full Financial Waterfall for Finance roles, Least-Privilege Expense KPIs for Expenses-Only users */}
          {canReadFullFinance && activeTotals && projectedTotals ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-[#64748B]">Institution Gross Income</span>
                  <Wallet className="h-4 w-4 text-[#4263EB]" />
                </div>
                <div className="mt-2">
                  <SensitiveAmount
                    amount={activeTotals.institutionGrossIncome}
                    withDecimals
                    size="lg"
                    label={`Institution gross collected income for ${periodTitle}`}
                    className="text-[22px] font-bold text-[#172033] tabular-nums"
                  />
                </div>
                <div className="mt-1.5 text-[11.5px] text-[#64748B] flex items-center gap-1 flex-wrap">
                  <span>Projected (billed):</span>
                  <SensitiveAmount
                    amount={projectedTotals.institutionGrossIncome}
                    withDecimals
                    size="sm"
                    label={`Projected institution gross income for ${periodTitle}`}
                    className="font-semibold text-[#475569]"
                  />
                </div>
              </Card>

              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-[#64748B]">
                    Monthly Expenses ({periodTitle})
                  </span>
                  <TrendingDown className="h-4 w-4 text-[#D94848]" />
                </div>
                <div className="mt-2">
                  <SensitiveAmount
                    amount={monthlySummary.totalBilled}
                    withDecimals
                    size="lg"
                    label={`Total billed monthly expenses for ${periodTitle}`}
                    className="text-[22px] font-bold text-[#D94848] tabular-nums"
                  />
                </div>
                <div className="mt-1.5 text-[11.5px] text-[#475569] flex items-center gap-2 flex-wrap">
                  <span>
                    Paid: <strong className="text-[#047857]">৳{monthlySummary.totalPaid.toLocaleString()}</strong>
                  </span>
                  <span>·</span>
                  <span>
                    Due (বাকী):{' '}
                    <strong className={monthlySummary.totalDue > 0 ? 'text-[#B91C1C]' : 'text-[#64748B]'}>
                      ৳{monthlySummary.totalDue.toLocaleString()}
                    </strong>
                  </span>
                </div>
              </Card>

              <Card
                className={`p-4 ${
                  monthlySummary.totalDue > 0
                    ? 'bg-[#FFFBEB] border-[#FDE68A]'
                    : 'bg-white border-[#E7EBF2]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-[#92400E]">
                    Outstanding Expense Due (বাকী)
                  </span>
                  <AlertCircle className="h-4 w-4 text-[#D97706]" />
                </div>
                <div className="mt-2">
                  <SensitiveAmount
                    amount={monthlySummary.totalDue}
                    withDecimals
                    size="lg"
                    label={`Outstanding payable expense due for ${periodTitle}`}
                    className={`text-[22px] font-bold tabular-nums ${
                      monthlySummary.totalDue > 0 ? 'text-[#B45309]' : 'text-[#047857]'
                    }`}
                  />
                </div>
                <div className="mt-1.5 text-[11.5px] text-[#78350F] flex items-center justify-between gap-2">
                  <span>
                    {monthlySummary.withDueCount} pending ({monthlySummary.unpaidCount} unpaid,{' '}
                    {monthlySummary.partialCount} partial)
                  </span>
                  {monthlySummary.withDueCount > 0 && statusFilter !== 'WITH_DUE' && (
                    <button
                      type="button"
                      onClick={() => setStatusFilter('WITH_DUE')}
                      className="text-[11px] font-semibold text-[#4263EB] hover:underline cursor-pointer"
                    >
                      View dues
                    </button>
                  )}
                </div>
              </Card>

              <Card
                className={`p-4 ${
                  isNetNegative
                    ? 'bg-[#FFF5F5] border-[#FECACA]'
                    : 'bg-[#F4FBF7] border-[#C6F0DC]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-[12px] font-semibold ${
                      isNetNegative ? 'text-[#B91C1C]' : 'text-[#047857]'
                    }`}
                  >
                    Cash Net Income (After Paid Exp.)
                  </span>
                </div>
                <div className="mt-2">
                  <SensitiveAmount
                    amount={activeTotals.institutionFinalNetIncome}
                    withDecimals
                    size="lg"
                    label={`Cash net institutional income for ${periodTitle}`}
                    className={`text-[22px] font-bold tabular-nums ${
                      isNetNegative ? 'text-[#B91C1C]' : 'text-[#047857]'
                    }`}
                  />
                </div>
                <div className="mt-1.5 text-[11.5px] text-[#475569] flex items-center gap-1 flex-wrap">
                  <span>Projected net (incl. dues):</span>
                  <SensitiveAmount
                    amount={projectedTotals.institutionFinalNetIncome}
                    withDecimals
                    size="sm"
                    label={`Projected final net institutional income for ${periodTitle}`}
                    className="font-semibold text-[#172033]"
                  />
                </div>
              </Card>
            </div>
          ) : (
            /* Expenses-Only Least-Privilege KPI Strip */
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-[#64748B]">
                    Total Billed Expenses ({periodTitle})
                  </span>
                  <Receipt className="h-4 w-4 text-[#4263EB]" />
                </div>
                <div className="mt-2 text-[22px] font-bold text-[#172033] tabular-nums">
                  ৳{monthlySummary.totalBilled.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div className="mt-1.5 text-[11.5px] text-[#64748B]">
                  {monthlySummary.count} expense {monthlySummary.count === 1 ? 'entry' : 'entries'} logged
                </div>
              </Card>

              <Card className="p-4 bg-[#F4FBF7] border-[#C6F0DC]">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-[#047857]">
                    Total Paid (নগদ পরিশোধ)
                  </span>
                  <CheckCircle2 className="h-4 w-4 text-[#047857]" />
                </div>
                <div className="mt-2 text-[22px] font-bold text-[#047857] tabular-nums">
                  ৳{monthlySummary.totalPaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div className="mt-1.5 text-[11.5px] text-[#065F46]">
                  {monthlySummary.paidCount} fully paid {monthlySummary.paidCount === 1 ? 'entry' : 'entries'}
                </div>
              </Card>

              <Card
                className={`p-4 ${
                  monthlySummary.totalDue > 0
                    ? 'bg-[#FFF5F5] border-[#FECACA]'
                    : 'bg-white border-[#E7EBF2]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-[#B91C1C]">
                    Total Due Remaining (মোট বাকী)
                  </span>
                  <AlertCircle className="h-4 w-4 text-[#D94848]" />
                </div>
                <div className="mt-2 text-[22px] font-bold text-[#B91C1C] tabular-nums">
                  ৳{monthlySummary.totalDue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div className="mt-1.5 text-[11.5px] text-[#7F1D1D]">
                  {monthlySummary.unpaidCount} unpaid · {monthlySummary.partialCount} partial due
                </div>
              </Card>

              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-[#64748B]">
                    Settlement Progress
                  </span>
                  <Banknote className="h-4 w-4 text-[#4263EB]" />
                </div>
                <div className="mt-2 text-[22px] font-bold text-[#243B64] tabular-nums">
                  {monthlySummary.totalBilled > 0
                    ? `${Math.round((monthlySummary.totalPaid / monthlySummary.totalBilled) * 100)}%`
                    : '100%'}
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-[#E7EBF2] overflow-hidden">
                  <div
                    className="h-full bg-[#10B981] rounded-full transition-all"
                    style={{
                      width: `${
                        monthlySummary.totalBilled > 0
                          ? Math.min(100, Math.round((monthlySummary.totalPaid / monthlySummary.totalBilled) * 100))
                          : 100
                      }%`,
                    }}
                  />
                </div>
              </Card>
            </div>
          )}

          {/* Category Breakdown Summary */}
          {expensesByCategory.length > 0 && (
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-[14px] font-semibold text-[#243B64]">
                    Expense Breakdown by Category — {periodTitle}
                  </h2>
                  <p className="text-[12px] text-[#64748B]">
                    Click any category to filter the ledger below.
                  </p>
                </div>
                {categoryFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('ALL')}
                    className="text-[12px] font-medium text-[#4263EB] hover:underline cursor-pointer"
                  >
                    Reset filter
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {expensesByCategory.map((item) => {
                  const sharePct =
                    monthlySummary.totalBilled > 0
                      ? Math.round((item.total / monthlySummary.totalBilled) * 100)
                      : 0;
                  const active = categoryFilter === item.category;
                  return (
                    <div
                      key={item.category}
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        setCategoryFilter(active ? 'ALL' : item.category)
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setCategoryFilter(active ? 'ALL' : item.category);
                        }
                      }}
                      className={`text-left p-3 rounded-[10px] border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#EEF2FF] border-[#4263EB]'
                          : 'bg-[#F8FAFC] border-[#E7EBF2] hover:border-[#CBD5E1]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[12.5px]">
                        <span className="font-semibold text-[#172033]">{item.category}</span>
                        <span className="text-[11px] font-mono text-[#64748B] tabular-nums">
                          {sharePct}% · {item.count}x
                        </span>
                      </div>
                      <div
                        className="mt-1 flex items-center justify-between gap-2"
                        onClick={(e) => {
                          if (canReadFullFinance) e.stopPropagation();
                        }}
                      >
                        {canReadFullFinance ? (
                          <SensitiveAmount
                            amount={item.total}
                            withDecimals
                            size="sm"
                            label={`${item.category} expenses total`}
                            className="font-bold text-[#243B64] tabular-nums"
                          />
                        ) : (
                          <span className="text-[13px] font-bold text-[#243B64] tabular-nums">
                            ৳{item.total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        )}
                        {item.due > 0 && (
                          <span className="text-[11px] font-semibold text-[#B91C1C] tabular-nums">
                            Due ৳{item.due.toLocaleString()}
                          </span>
                        )}
                      </div>
                      <div className="mt-2 h-1.5 rounded-full bg-[#E7EBF2] overflow-hidden">
                        <div
                          className="h-full bg-[#4263EB] rounded-full"
                          style={{ width: `${Math.min(100, Math.max(4, sharePct))}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* Expenses Ledger Table */}
          <Card className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E7EBF2] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-[#243B64]">
                  Expense Ledger — {periodTitle}
                </h2>
                <p className="text-[12px] text-[#64748B]">
                  {filteredExpenses.length} matching{' '}
                  {filteredExpenses.length === 1 ? 'record' : 'records'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[12.5px]">
                <span className="text-[#64748B]">
                  Total: <strong className="text-[#172033] tabular-nums">৳{filteredTotals.totalBilled.toLocaleString()}</strong>
                </span>
                <span className="text-[#64748B]">
                  Paid: <strong className="text-[#047857] tabular-nums">৳{filteredTotals.totalPaid.toLocaleString()}</strong>
                </span>
                <span className="text-[#64748B]">
                  Due (বাকী):{' '}
                  <strong className={filteredTotals.totalDue > 0 ? 'text-[#B91C1C] tabular-nums' : 'text-[#64748B] tabular-nums'}>
                    ৳{filteredTotals.totalDue.toLocaleString()}
                  </strong>
                </span>
              </div>
            </div>

            {filteredExpenses.length === 0 ? (
              <EmptyState
                title={`No expenses matching filters for ${periodTitle}`}
                description="Add cash, partial-paid, or credit (বাকী) expenses to track vendor dues and institutional profit accurately."
                action={
                  canWrite && (
                    <Button size="sm" onClick={openCreateModal}>
                      <Plus className="h-4 w-4" />
                      Add Expense
                    </Button>
                  )
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[11.5px] uppercase text-[#64748B]">
                      <th className="px-4 py-3">Date &amp; ID</th>
                      <th className="px-4 py-3">Expense &amp; Vendor</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3 text-right">Paid</th>
                      <th className="px-4 py-3 text-right">Due (বাকী)</th>
                      {canWrite && <th className="px-4 py-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7EBF2]">
                    {filteredExpenses.map((exp) => {
                      const hasDue = exp.dueAmount > 0;
                      const historyCount = exp.paymentHistory?.length || 0;
                      return (
                        <tr key={exp.expenseId} className="hover:bg-[#F8FAFC]">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-medium text-[#172033] tabular-nums">
                              {exp.expenseDate}
                            </div>
                            <div className="font-mono text-[11px] text-[#64748B]">
                              {exp.expenseId}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#172033]">{exp.title}</div>
                            <div className="text-[11.5px] text-[#64748B] mt-0.5">
                              {exp.paidTo || 'No vendor specified'} · {exp.paymentMethod}
                              {exp.referenceNo ? ` · Ref ${exp.referenceNo}` : ''}
                            </div>
                            {exp.notes && (
                              <div className="text-[11px] text-[#64748B] mt-0.5 line-clamp-1">
                                {exp.notes}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-[#243B64] font-medium">
                            {exp.category}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1">
                              <ExpenseStatusBadge status={exp.paymentStatus} />
                              {historyCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => openSettleModal(exp)}
                                  className="inline-flex items-center gap-1 text-[10.5px] text-[#4263EB] hover:underline cursor-pointer"
                                >
                                  <History className="h-3 w-3" />
                                  {historyCount} payment{historyCount > 1 ? 's' : ''}
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap font-semibold text-[#172033] tabular-nums">
                            ৳{exp.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap font-semibold text-[#047857] tabular-nums">
                            ৳{exp.paidAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                            <span
                              className={`font-bold ${
                                hasDue ? 'text-[#B91C1C]' : 'text-[#94A3B8]'
                              }`}
                            >
                              ৳{exp.dueAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          </td>
                          {canWrite && (
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {hasDue && (
                                  <Button
                                    size="sm"
                                    onClick={() => openSettleModal(exp)}
                                    aria-label={`Pay due for ${exp.title}`}
                                  >
                                    <Banknote className="h-3.5 w-3.5" />
                                    Pay Due
                                  </Button>
                                )}
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openEditModal(exp)}
                                  aria-label={`Edit ${exp.title}`}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  Edit
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setDeleteTarget(exp)}
                                  aria-label={`Delete ${exp.title}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-[#D94848]" />
                                </Button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {/* Add / Edit Expense Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingExpense(null);
        }}
        title={editingExpense ? `Edit Expense — ${editingExpense.expenseId}` : 'Add Institutional Expense'}
        description="Record full-paid, partial-paid, or credit (বাকী) purchases. Remaining dues can be settled partially or in full anytime."
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setModalOpen(false);
                setEditingExpense(null);
              }}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => saveMutation.mutate()}
              loading={saveMutation.isPending}
              disabled={!title.trim() || !(numericAmount > 0) || paidExceedsTotal}
            >
              {editingExpense ? 'Save Changes' : 'Record Expense'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Expense Title" required>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={inputClass}
                placeholder="e.g. Coaching Center Rent, Whiteboard Purchase"
              />
            </Field>
            <Field label="Category" required>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className={selectClass}
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Total Bill / Expense Amount (BDT)" required>
              <input
                type="number"
                min={1}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={inputClass}
                placeholder="e.g. 5000"
              />
            </Field>
            <Field label="Expense Date" required>
              <input
                type="date"
                value={expenseDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setExpenseDate(val);
                  if (/^\d{4}-\d{2}-\d{2}$/.test(val) && !editingExpense) {
                    setBillingYear(Number(val.slice(0, 4)));
                    setBillingMonth(Number(val.slice(5, 7)));
                  }
                }}
                className={inputClass}
              />
            </Field>
          </div>

          {/* Credit / Partial Payment Section */}
          <div className="rounded-[12px] border border-[#E7EBF2] bg-[#FAFBFD] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12.5px] font-semibold text-[#172033]">
                Payment Status at Entry (নগদ / আংশিক / বাকী)
              </span>
              <ExpenseStatusBadge status={previewStatus} />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPaymentMode('full');
                  setPaidAmountInput(amount);
                }}
                className={`rounded-[9px] border px-2.5 py-2 text-center text-[12px] font-semibold transition-colors cursor-pointer ${
                  paymentMode === 'full'
                    ? 'border-[#10B981] bg-[#ECFDF5] text-[#047857]'
                    : 'border-[#E7EBF2] bg-white text-[#475569] hover:bg-[#F8FAFC]'
                }`}
              >
                Full Paid
                <div className="text-[10.5px] font-normal opacity-80">সম্পূর্ণ পরিশোধ</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaymentMode('partial');
                  if (!paidAmountInput || Number(paidAmountInput) >= numericAmount) {
                    setPaidAmountInput('');
                  }
                }}
                className={`rounded-[9px] border px-2.5 py-2 text-center text-[12px] font-semibold transition-colors cursor-pointer ${
                  paymentMode === 'partial'
                    ? 'border-[#F59E0B] bg-[#FFFBEB] text-[#B45309]'
                    : 'border-[#E7EBF2] bg-white text-[#475569] hover:bg-[#F8FAFC]'
                }`}
              >
                Partial Paid
                <div className="text-[10.5px] font-normal opacity-80">কিছু দিয়ে বাকী</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaymentMode('unpaid');
                  setPaidAmountInput('0');
                }}
                className={`rounded-[9px] border px-2.5 py-2 text-center text-[12px] font-semibold transition-colors cursor-pointer ${
                  paymentMode === 'unpaid'
                    ? 'border-[#EF4444] bg-[#FFF5F5] text-[#B91C1C]'
                    : 'border-[#E7EBF2] bg-white text-[#475569] hover:bg-[#F8FAFC]'
                }`}
              >
                Full Due / Credit
                <div className="text-[10.5px] font-normal opacity-80">সম্পূর্ণ বাকী</div>
              </button>
            </div>

            {paymentMode === 'partial' && (
              <Field label="Paid Now (BDT)" required>
                <input
                  type="number"
                  min={0}
                  max={numericAmount || undefined}
                  step="0.01"
                  value={paidAmountInput}
                  onChange={(e) => setPaidAmountInput(e.target.value)}
                  className={inputClass}
                  placeholder="Enter cash paid now (e.g. 2000)"
                />
              </Field>
            )}

            {paidExceedsTotal && (
              <p className="text-[11.5px] font-medium text-[#B91C1C]">
                Paid amount (৳{resolvedPaidAmount}) cannot exceed total bill amount (৳{numericAmount}).
              </p>
            )}

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E7EBF2] text-[12px]">
              <div>
                <div className="text-[#64748B]">Total Bill</div>
                <div className="font-bold text-[#172033] tabular-nums">৳{numericAmount.toLocaleString()}</div>
              </div>
              <div>
                <div className="text-[#64748B]">Paid Now</div>
                <div className="font-bold text-[#047857] tabular-nums">
                  ৳{Math.min(resolvedPaidAmount, numericAmount).toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[#64748B]">Due (বাকী)</div>
                <div className={`font-bold tabular-nums ${previewDueAmount > 0 ? 'text-[#B91C1C]' : 'text-[#64748B]'}`}>
                  ৳{previewDueAmount.toLocaleString()}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Billing Month" required>
              <select
                value={billingMonth}
                onChange={(e) => setBillingMonth(Number(e.target.value))}
                className={selectClass}
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Billing Year" required>
              <input
                type="number"
                min={2020}
                max={2040}
                value={billingYear}
                onChange={(e) => setBillingYear(Number(e.target.value))}
                className={inputClass}
              />
            </Field>
            <Field label="Payment Method" required>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className={selectClass}
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Vendor / Shop / Paid To">
              <input
                value={paidTo}
                onChange={(e) => setPaidTo(e.target.value)}
                className={inputClass}
                placeholder="e.g. Building Owner, Stationery Mart"
              />
            </Field>
          </div>
          <Field label="Voucher / Reference Number">
            <input
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              className={inputClass}
              placeholder="Optional receipt or voucher number"
            />
          </Field>
          <Field label="Notes">
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={textareaClass}
              placeholder="Optional details about this expense or credit terms"
            />
          </Field>
        </div>
      </Modal>

      {/* Settle Due / Payment History Modal */}
      <Modal
        open={Boolean(settleTarget)}
        onClose={() => setSettleTarget(null)}
        title={
          settleTarget
            ? settleTarget.dueAmount > 0
              ? `Pay / Clear Expense Due — ${settleTarget.expenseId}`
              : `Payment History — ${settleTarget.expenseId}`
            : 'Expense Due Settlement'
        }
        description={settleTarget ? `${settleTarget.title}${settleTarget.paidTo ? ` · ${settleTarget.paidTo}` : ''}` : undefined}
        size="lg"
        footer={
          settleTarget && settleTarget.dueAmount > 0 && canWrite ? (
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setSettleTarget(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() => settleDueMutation.mutate()}
                loading={settleDueMutation.isPending}
                disabled={
                  !(Number(settleAmount) > 0) ||
                  Number(settleAmount) > settleTarget.dueAmount + 0.005
                }
              >
                <Banknote className="h-4 w-4" />
                Confirm Due Payment
              </Button>
            </div>
          ) : (
            <div className="flex justify-end">
              <Button variant="outline" size="sm" onClick={() => setSettleTarget(null)}>
                Close
              </Button>
            </div>
          )
        }
      >
        {settleTarget && (
          <div className="space-y-4">
            {/* Balance Summary */}
            <div className="grid grid-cols-3 gap-3 rounded-[12px] border border-[#E7EBF2] bg-[#F8FAFC] p-3.5 text-[12.5px]">
              <div>
                <div className="text-[#64748B]">Total Bill</div>
                <div className="text-[16px] font-bold text-[#172033] tabular-nums">
                  ৳{settleTarget.amount.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[#64748B]">Already Paid</div>
                <div className="text-[16px] font-bold text-[#047857] tabular-nums">
                  ৳{settleTarget.paidAmount.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[#64748B]">Remaining Due (বাকী)</div>
                <div
                  className={`text-[16px] font-bold tabular-nums ${
                    settleTarget.dueAmount > 0 ? 'text-[#B91C1C]' : 'text-[#047857]'
                  }`}
                >
                  ৳{settleTarget.dueAmount.toLocaleString()}
                </div>
              </div>
            </div>

            {/* Due Payment Form (only when remaining due > 0 and user can write) */}
            {settleTarget.dueAmount > 0 && canWrite && (
              <div className="space-y-3 rounded-[12px] border border-[#E7EBF2] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[#172033]">
                    Record Partial or Full Due Payment
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSettleAmount(String(round2(settleTarget.dueAmount / 2)))}
                      className="px-2.5 py-1 rounded-[7px] border border-[#E7EBF2] bg-[#F8FAFC] text-[11px] font-semibold text-[#475569] hover:bg-[#EEF2FF] cursor-pointer"
                    >
                      Pay 50% (৳{round2(settleTarget.dueAmount / 2).toLocaleString()})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettleAmount(String(settleTarget.dueAmount))}
                      className="px-2.5 py-1 rounded-[7px] border border-[#A7F3D0] bg-[#ECFDF5] text-[11px] font-semibold text-[#047857] hover:bg-[#D1FAE5] cursor-pointer"
                    >
                      Pay Full Due (৳{settleTarget.dueAmount.toLocaleString()})
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Payment Amount Now (BDT)" required>
                    <input
                      type="number"
                      min={0.01}
                      max={settleTarget.dueAmount}
                      step="0.01"
                      value={settleAmount}
                      onChange={(e) => setSettleAmount(e.target.value)}
                      className={inputClass}
                      placeholder={`Max ৳${settleTarget.dueAmount}`}
                    />
                  </Field>
                  <Field label="Payment Date" required>
                    <input
                      type="date"
                      value={settleDate}
                      onChange={(e) => setSettleDate(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Payment Method" required>
                    <select
                      value={settleMethod}
                      onChange={(e) => setSettleMethod(e.target.value as PaymentMethod)}
                      className={selectClass}
                    >
                      {PAYMENT_METHODS.map((pm) => (
                        <option key={pm} value={pm}>
                          {pm}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Voucher / Reference No">
                    <input
                      value={settleRef}
                      onChange={(e) => setSettleRef(e.target.value)}
                      className={inputClass}
                      placeholder="Optional transaction or receipt ref"
                    />
                  </Field>
                </div>

                <Field label="Notes">
                  <input
                    value={settleNotes}
                    onChange={(e) => setSettleNotes(e.target.value)}
                    className={inputClass}
                    placeholder="e.g. Cleared remaining shop balance"
                  />
                </Field>
              </div>
            )}

            {/* Payment & Settlement History Timeline */}
            <div className="space-y-2">
              <div className="text-[12.5px] font-semibold text-[#243B64] flex items-center gap-1.5">
                <History className="h-3.5 w-3.5" />
                Payment &amp; Settlement History ({settleTarget.paymentHistory.length})
              </div>
              {settleTarget.paymentHistory.length === 0 ? (
                <div className="rounded-[10px] border border-[#E7EBF2] bg-[#FAFBFD] px-3 py-2.5 text-[12px] text-[#64748B]">
                  No cash payments recorded yet (full amount currently on credit / বাকী).
                </div>
              ) : (
                <div className="divide-y divide-[#E7EBF2] rounded-[10px] border border-[#E7EBF2] overflow-hidden">
                  {settleTarget.paymentHistory.map((entry) => (
                    <div
                      key={entry.paymentId}
                      className="px-3.5 py-2.5 bg-white flex flex-wrap items-center justify-between gap-2 text-[12px]"
                    >
                      <div>
                        <div className="font-semibold text-[#172033]">
                          ৳{entry.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{' '}
                          <span className="font-normal text-[#64748B]">via {entry.paymentMethod}</span>
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          {entry.paymentDate} · By {entry.recordedBy}
                          {entry.referenceNo ? ` · Ref ${entry.referenceNo}` : ''}
                        </div>
                        {entry.notes && (
                          <div className="text-[11px] text-[#475569] mt-0.5">{entry.notes}</div>
                        )}
                      </div>
                      <span className="font-mono text-[10.5px] text-[#64748B]">
                        {entry.paymentId}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Expense Record"
        description={`Remove "${deleteTarget?.title || ''}" (${deleteTarget?.expenseId || ''})?`}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deleteMutation.isPending}
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.expenseId)}
            >
              Confirm Delete
            </Button>
          </div>
        }
      >
        <p className="text-[13px] text-[#64748B]">
          Deleting this expense permanently removes its record and restores its deducted amount to {periodTitle}&apos;s net income calculation.
        </p>
      </Modal>
    </div>
  );
}
