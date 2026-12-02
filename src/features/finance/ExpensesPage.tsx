import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Calculator,
  Download,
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
import type { ExpenseCategory, ExpenseRecord, PaymentMethod } from '../../types/mms';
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

export function ExpensesPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();

  const today = getDhakaDateString();
  const defaultYear = Number(today.slice(0, 4)) || 2026;
  const defaultMonth = Number(today.slice(5, 7)) || 1;

  const [selectedMonth, setSelectedMonth] = useState<number>(defaultMonth);
  const [selectedYear, setSelectedYear] = useState<number>(defaultYear);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseRecord | null>(null);

  // Form fields
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Rent');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(today);
  const [billingMonth, setBillingMonth] = useState<number>(defaultMonth);
  const [billingYear, setBillingYear] = useState<number>(defaultYear);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [paidTo, setPaidTo] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');

  const canRead = can('finance.read');
  const canWrite = can('finance.write');
  const query = useFinanceData(canRead);

  const invalidateFinance = () => {
    queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const openCreateModal = () => {
    setEditingExpense(null);
    setTitle('');
    setCategory('Rent');
    setAmount('');
    setExpenseDate(today);
    setBillingMonth(selectedMonth);
    setBillingYear(selectedYear);
    setPaymentMethod('Cash');
    setPaidTo('');
    setReferenceNo('');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (exp: ExpenseRecord) => {
    setEditingExpense(exp);
    setTitle(exp.title);
    setCategory(exp.category);
    setAmount(String(exp.amount));
    setExpenseDate(exp.expenseDate);
    setBillingMonth(exp.billingMonth);
    setBillingYear(exp.billingYear);
    setPaymentMethod(exp.paymentMethod);
    setPaidTo(exp.paidTo || '');
    setReferenceNo(exp.referenceNo || '');
    setNotes(exp.notes || '');
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        title: title.trim(),
        category,
        amount: Number(amount),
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
      invalidateFinance();
      setSelectedMonth(billingMonth);
      setSelectedYear(billingYear);
      setModalOpen(false);
      setEditingExpense(null);
    },
    onError: (err: Error) =>
      notify({ variant: 'error', title: 'Could not save expense', description: err.message }),
  });

  const deleteMutation = useMutation({
    mutationFn: (expenseId: string) =>
      apiRequest(`/expenses/${expenseId}`, { method: 'DELETE' }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      invalidateFinance();
      setDeleteTarget(null);
    },
    onError: (err: Error) =>
      notify({ variant: 'error', title: 'Delete failed', description: err.message }),
  });

  const data = query.data;

  const yearOptions = useMemo(() => {
    const years = new Set<number>([defaultYear - 1, defaultYear, defaultYear + 1]);
    for (const o of data?.obligations || []) years.add(o.billingYear);
    for (const e of data?.expenses || []) years.add(e.billingYear);
    return Array.from(years).sort((a, b) => b - a);
  }, [data?.obligations, data?.expenses, defaultYear]);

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
    });
  }, [data, selectedMonth, selectedYear]);

  const filteredExpenses = useMemo(() => {
    const list = snapshot?.monthlyExpenses || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((e) => {
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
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
  }, [snapshot?.monthlyExpenses, categoryFilter, searchQuery]);

  const filteredTotal = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.amount, 0),
    [filteredExpenses]
  );

  if (!canRead) return <AccessRestrictedPanel />;

  const monthLabel = MONTH_OPTIONS[selectedMonth - 1]?.label || String(selectedMonth);
  const periodTitle = `${monthLabel} ${selectedYear}`;
  const activeTotals = snapshot?.collected;
  const projectedTotals = snapshot?.projected;

  const isNetNegative = (activeTotals?.institutionFinalNetIncome ?? 0) < 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Institutional Expenses"
        description="Log monthly coaching expenses. Every expense is automatically deducted from Institution Income to calculate Final Net Institutional Income."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/mms-administration/profit-calculator">
              <Button variant="outline" size="sm">
                <Calculator className="h-4 w-4" />
                Profit Calculator
              </Button>
            </Link>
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
                    AmountBDT: e.amount,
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
          <div className="lg:col-span-3">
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
          <div className="lg:col-span-3">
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
          <div className="relative lg:col-span-4">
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

      {query.isLoading || !snapshot || !activeTotals || !projectedTotals ? (
        <Card className="p-6">
          <LoadingSkeleton rows={5} />
        </Card>
      ) : (
        <>
          {/* 4 Financial Impact KPIs */}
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
                <span className="text-[12px] font-medium text-[#64748B]">Fixed Payroll (Teachers + Staff)</span>
                <Receipt className="h-4 w-4 text-[#64748B]" />
              </div>
              <div className="mt-2">
                <SensitiveAmount
                  amount={activeTotals.totalFixedTeacherSalaries + activeTotals.totalStaffSalaries}
                  withDecimals
                  size="lg"
                  label={`Fixed teacher and staff salaries for ${periodTitle}`}
                  className="text-[22px] font-bold text-[#243B64] tabular-nums"
                />
              </div>
              <div className="mt-1.5 text-[11.5px] text-[#64748B]">
                Deducted before institutional operating expenses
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
                  amount={activeTotals.totalExpenses}
                  withDecimals
                  size="lg"
                  label={`Total monthly expenses for ${periodTitle}`}
                  className="text-[22px] font-bold text-[#D94848] tabular-nums"
                />
              </div>
              <div className="mt-1.5 text-[11.5px] text-[#64748B]">
                {snapshot.monthlyExpenses.length} expense{' '}
                {snapshot.monthlyExpenses.length === 1 ? 'entry' : 'entries'} auto-deducted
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
                  Final Net Institutional Income
                </span>
              </div>
              <div className="mt-2">
                <SensitiveAmount
                  amount={activeTotals.institutionFinalNetIncome}
                  withDecimals
                  size="lg"
                  label={`Final net institutional income for ${periodTitle}`}
                  className={`text-[22px] font-bold tabular-nums ${
                    isNetNegative ? 'text-[#B91C1C]' : 'text-[#047857]'
                  }`}
                />
              </div>
              <div className="mt-1.5 text-[11.5px] text-[#475569] flex items-center gap-1 flex-wrap">
                <span>Projected net:</span>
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

          {/* Category Breakdown Summary */}
          {snapshot.expensesByCategory.length > 0 && (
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
                {snapshot.expensesByCategory.map((item) => {
                  const sharePct =
                    activeTotals.totalExpenses > 0
                      ? Math.round((item.total / activeTotals.totalExpenses) * 100)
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
                        className="mt-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <SensitiveAmount
                          amount={item.total}
                          withDecimals
                          size="sm"
                          label={`${item.category} expenses total`}
                          className="font-bold text-[#243B64] tabular-nums"
                        />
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

          {/* Expenses Table */}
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
              <div className="flex items-center gap-2 text-[13px]">
                <span className="text-[#64748B]">Shown Total:</span>
                <SensitiveAmount
                  amount={filteredTotal}
                  withDecimals
                  size="sm"
                  label="Filtered expenses total"
                  className="font-bold text-[#D94848] tabular-nums"
                />
              </div>
            </div>

            {filteredExpenses.length === 0 ? (
              <EmptyState
                title={`No expenses logged for ${periodTitle}`}
                description="Add rent, electricity, internet, printing, marketing, or maintenance costs to automatically calculate Mentorium's net institutional profit."
                action={
                  canWrite && (
                    <Button size="sm" onClick={openCreateModal}>
                      <Plus className="h-4 w-4" />
                      Add First Expense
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
                      <th className="px-4 py-3">Expense Title</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Paid To &amp; Method</th>
                      <th className="px-4 py-3 text-right">Amount (BDT)</th>
                      {canWrite && <th className="px-4 py-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7EBF2]">
                    {filteredExpenses.map((exp) => (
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
                          {exp.notes && (
                            <div className="text-[11.5px] text-[#64748B] mt-0.5 line-clamp-1">
                              {exp.notes}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-[#243B64] font-medium">
                          {exp.category}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-[#172033]">{exp.paidTo || '—'}</div>
                          <div className="text-[11px] text-[#64748B]">
                            {exp.paymentMethod}
                            {exp.referenceNo ? ` · Ref ${exp.referenceNo}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                          <SensitiveAmount
                            amount={exp.amount}
                            withDecimals
                            size="sm"
                            label={`${exp.title} expense amount`}
                            className="font-bold text-[#D94848]"
                          />
                        </td>
                        {canWrite && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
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
                    ))}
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
        description="Recorded expenses automatically reduce Institution Net Income for the selected billing month."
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
              disabled={!title.trim() || !(Number(amount) > 0)}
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
                placeholder="e.g. Coaching Center Rent, Electricity Bill"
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
            <Field label="Amount (BDT)" required>
              <input
                type="number"
                min={1}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={inputClass}
                placeholder="e.g. 15000"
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
            <Field label="Paid To / Vendor">
              <input
                value={paidTo}
                onChange={(e) => setPaidTo(e.target.value)}
                className={inputClass}
                placeholder="e.g. Building Owner, DESCO, Press"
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
              placeholder="Optional details about this expense"
            />
          </Field>
        </div>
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
          Deleting this expense immediately restores its amount to {periodTitle}&apos;s Final Net Institutional Income.
        </p>
      </Modal>
    </div>
  );
}
