import React, { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Wallet,
  HeartHandshake,
  Download,
  Receipt,
  RefreshCw,
  Eye,
  Trash2,
  Users,
} from "lucide-react";
import { apiRequest } from "../../services/api/apiClient";
import { useAuth } from "../../contexts/AuthContext";
import type {
  PaymentMethod,
  TeacherPaymentEntry,
  TeacherSalaryRecord,
  TeacherSettlement,
} from "../../types/mms";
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
  textareaClass,
} from "../../components/ui/primitives";
import { ReceiptPreviewModal } from "../../components/ui/ReceiptPreviewModal";
import { SensitiveAmount } from "../../components/ui/SensitiveAmount";
import {
  buildTeacherSalaryReceipt,
  buildTeacherSettlementReceipt,
  type InstitutionalReceiptData,
} from "../../lib/receiptBuilder";
import { downloadReceiptPdf } from "../../lib/receiptPdf";
import { useFinanceData } from "./useFinanceData";
import { exportToCsv, formatBdt } from "../../lib/utils";
import { getDhakaDateString } from "../../lib/businessRules";
import { summarizeTeacherSubjectEarnings } from "../../lib/subjectRevenue";
import {
  computeTeacherMonthlyBreakdown,
  formatPayrollPeriod,
  parsePayrollPeriod,
} from "../../lib/teacherPayroll";
import { TeacherPayrollBreakdownModal } from "./TeacherPayrollBreakdownModal";

const MONTH_OPTIONS = [
  { value: 1, label: "January" },
  { value: 2, label: "February" },
  { value: 3, label: "March" },
  { value: 4, label: "April" },
  { value: 5, label: "May" },
  { value: 6, label: "June" },
  { value: 7, label: "July" },
  { value: 8, label: "August" },
  { value: 9, label: "September" },
  { value: 10, label: "October" },
  { value: 11, label: "November" },
  { value: 12, label: "December" },
];

/**
 * Partial-withdrawal helper shown inside the pay modals: teachers often take
 * their salary / 66% share in installments (e.g. ৳200/400/500 at a time), so
 * this shows the outstanding balance, quick-amount chips, the balance that
 * will remain after this installment, and the full withdrawal history.
 */
function PartialWithdrawExtras({
  payable,
  paid,
  amount,
  setAmount,
  payments,
}: {
  payable: number;
  paid: number;
  amount: string;
  setAmount: (v: string) => void;
  payments?: TeacherPaymentEntry[];
}) {
  const amt = Number(amount);
  const valid = Number.isFinite(amt) && amt > 0 && amt <= payable;
  const remaining = Math.max(
    0,
    Math.round((payable - (valid ? amt : 0)) * 100) / 100,
  );
  const history = [...(payments || [])].reverse();
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-[#FFF8E8] border border-[#F3E2B8] p-3">
          <div className="text-[11px] text-[#8A6D1F]">
            Outstanding balance (বাকি)
          </div>
          <div className="text-[16px] font-bold text-[#B97E10] tabular-nums">
            {formatBdt(payable, true)}
          </div>
        </div>
        <div className="rounded-xl bg-[#EEF7F1] border border-[#CBE7D6] p-3">
          <div className="text-[11px] text-[#2F6B4A]">
            Already withdrawn (তোলা হয়েছে)
          </div>
          <div className="text-[16px] font-bold text-[#15966A] tabular-nums">
            {formatBdt(paid, true)}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[12px] text-[#64748B] mr-1">Quick amount:</span>
        {[200, 400, 500, 1000].map((v) => (
          <Button
            key={v}
            size="sm"
            variant="outline"
            className="px-2"
            disabled={v > payable}
            onClick={() => setAmount(String(v))}
          >
            ৳{v}
          </Button>
        ))}
        <Button
          size="sm"
          variant="outline"
          className="px-2"
          onClick={() => setAmount(String(payable))}
        >
          Full amount
        </Button>
      </div>
      <div className="text-[12.5px] text-[#475569]">
        {amount === "" || !Number.isFinite(amt) ? (
          <>
            Enter any amount up to the outstanding balance — partial withdrawal
            is allowed.
          </>
        ) : valid ? (
          <>
            After this withdrawal, remaining balance:{" "}
            <span className="font-bold text-[#243B64] tabular-nums">
              {formatBdt(remaining, true)}
            </span>
            {remaining > 0
              ? " (can be withdrawn later in parts)"
              : " (fully settled)"}
          </>
        ) : (
          <span className="font-semibold text-[#D94848]">
            Amount must be between ৳1 and {formatBdt(payable, true)}.
          </span>
        )}
      </div>
      {history.length > 0 ? (
        <div className="rounded-xl border border-[#E7EBF2] overflow-hidden">
          <div className="px-3 py-2 bg-[#F8FAFC] text-[12px] font-semibold text-[#243B64]">
            Withdrawal history ({history.length})
          </div>
          <div className="max-h-40 overflow-y-auto divide-y divide-[#EEF2F7]">
            {history.map((entry) => (
              <div
                key={entry.paymentId}
                className="px-3 py-2 flex items-center justify-between gap-3 text-[12.5px]"
              >
                <div>
                  <div className="font-medium text-[#172033]">{entry.date}</div>
                  <div className="text-[#64748B]">
                    {[entry.paymentMethod, entry.referenceNo, entry.note]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold text-[#15966A] tabular-nums">
                    {formatBdt(entry.amount, true)}
                  </div>
                  <div className="text-[#64748B] tabular-nums">
                    balance after: {formatBdt(entry.balanceAfter, true)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : paid > 0 ? (
        <div className="text-[12px] text-[#64748B]">
          Previous payments totalling {formatBdt(paid, true)} were recorded
          before installment history was introduced, so their individual dates
          are not listed here.
        </div>
      ) : null}
    </div>
  );
}

type UnifiedPayrollRow =
  | {
      kind: "FIXED_SALARY";
      key: string;
      recordId: string;
      period: string;
      teacherId: string;
      teacherName: string;
      baseOrEligible: number;
      monthlyEntitlement: number;
      projectedShare?: number;
      pendingShare?: number;
      paidAmount: number;
      payableAmount: number;
      status: string;
      salary: TeacherSalaryRecord;
    }
  | {
      kind: "REVENUE_SHARING";
      key: string;
      recordId: string;
      period: string;
      teacherId: string;
      teacherName: string;
      baseOrEligible: number;
      monthlyEntitlement: number;
      projectedShare: number;
      pendingShare: number;
      paidAmount: number;
      payableAmount: number;
      status: string;
      settlement: TeacherSettlement;
    };

export function TeacherSettlementsPage() {
  const { user, can, notify } = useAuth();
  const queryClient = useQueryClient();
  const isSuperAdmin = user?.role === "SUPER_ADMIN";

  const today = getDhakaDateString();
  const defaultYear = Number(today.slice(0, 4)) || 2026;
  const defaultMonth = Number(today.slice(5, 7)) || 1;

  // Filters
  const [categoryFilter, setCategoryFilter] = useState<
    "ALL" | "REVENUE_SHARING" | "FIXED_SALARY"
  >("ALL");
  const [periodFilter, setPeriodFilter] = useState<string>("ALL");

  // Generate Payroll modal state
  const [generateOpen, setGenerateOpen] = useState(false);
  const [genMonth, setGenMonth] = useState<number>(defaultMonth);
  const [genYear, setGenYear] = useState<number>(defaultYear);

  // Breakdown modal state
  const [breakdownTarget, setBreakdownTarget] = useState<{
    teacherId: string;
    period: string;
    salaryRecord?: TeacherSalaryRecord;
    settlementRecord?: TeacherSettlement;
  } | null>(null);

  // Payout modals
  const [paySettlementTarget, setPaySettlementTarget] =
    useState<TeacherSettlement | null>(null);
  const [paySalaryTarget, setPaySalaryTarget] =
    useState<TeacherSalaryRecord | null>(null);
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("Bank Transfer");
  const [referenceNo, setReferenceNo] = useState("");
  const [remarks, setRemarks] = useState("");

  // Delete modals (Super Admin)
  const [deleteSingleTarget, setDeleteSingleTarget] =
    useState<UnifiedPayrollRow | null>(null);
  const [deletePeriodOpen, setDeletePeriodOpen] = useState(false);
  const [delMonth, setDelMonth] = useState<number>(defaultMonth);
  const [delYear, setDelYear] = useState<number>(defaultYear);
  const [delIncludePaid, setDelIncludePaid] = useState(false);

  // Receipt preview modal
  const [activeReceipt, setActiveReceipt] = useState<{
    data: InstitutionalReceiptData;
    autoGenerated: boolean;
  } | null>(null);

  const canRead = can("finance.read");
  const canSettle = can("settlements.manage");
  const query = useFinanceData(canRead);

  const invalidateFinance = () => {
    queryClient.invalidateQueries({ queryKey: ["finance-overview"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["teachers"] });
  };

  const generateMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ period: string }>("/teacher-payroll/generate", {
        method: "POST",
        body: { billingMonth: genMonth, billingYear: genYear },
      }),
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      invalidateFinance();
      setPeriodFilter(formatPayrollPeriod(genYear, genMonth));
      setGenerateOpen(false);
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Payroll generation failed",
        description: err.message,
      }),
  });

  const paySettlementMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ settlement: TeacherSettlement }>(
        `/settlements/${paySettlementTarget!.settlementId}/pay`,
        {
          method: "POST",
          body: {
            amount: Number(amount),
            paymentMethod,
            referenceNo: referenceNo || undefined,
            remarks: remarks || undefined,
          },
        },
      ),
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      invalidateFinance();
      if (res.data?.settlement) {
        const tcInfo = (query.data?.teachers || []).find(
          (t) => t.teacherId === res.data!.settlement.teacherId,
        );
        setActiveReceipt({
          data: buildTeacherSettlementReceipt({
            settlement: res.data.settlement,
            teacher: tcInfo,
          }),
          autoGenerated: true,
        });
      }
      setPaySettlementTarget(null);
      setReferenceNo("");
      setRemarks("");
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Settlement failed",
        description: err.message,
      }),
  });

  const paySalaryMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ salary: TeacherSalaryRecord }>(
        `/teacher-payroll/salaries/${paySalaryTarget!.salaryId}/pay`,
        {
          method: "POST",
          body: {
            amount: Number(amount),
            paymentMethod,
            referenceNo: referenceNo || undefined,
            remarks: remarks || undefined,
          },
        },
      ),
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      invalidateFinance();
      if (res.data?.salary) {
        const tcInfo = (query.data?.teachers || []).find(
          (t) => t.teacherId === res.data!.salary.teacherId,
        );
        setActiveReceipt({
          data: buildTeacherSalaryReceipt({
            salary: res.data.salary,
            teacher: tcInfo,
          }),
          autoGenerated: true,
        });
      }
      setPaySalaryTarget(null);
      setReferenceNo("");
      setRemarks("");
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Salary payment failed",
        description: err.message,
      }),
  });

  const deleteSingleMutation = useMutation({
    mutationFn: (row: UnifiedPayrollRow) =>
      row.kind === "FIXED_SALARY"
        ? apiRequest(`/teacher-payroll/salaries/${row.recordId}`, {
            method: "DELETE",
          })
        : apiRequest(`/settlements/${row.recordId}`, { method: "DELETE" }),
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      invalidateFinance();
      setDeleteSingleTarget(null);
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Delete failed",
        description: err.message,
      }),
  });

  const deletePeriodMutation = useMutation({
    mutationFn: () =>
      apiRequest("/teacher-payroll/delete-period", {
        method: "POST",
        body: {
          billingMonth: delMonth,
          billingYear: delYear,
          includePaid: delIncludePaid,
        },
      }),
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      invalidateFinance();
      setDeletePeriodOpen(false);
      setDelIncludePaid(false);
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Period delete failed",
        description: err.message,
      }),
  });

  const data = query.data;
  const teachers = data?.teachers || [];
  const teacherById = useMemo(
    () => new Map(teachers.map((t) => [t.teacherId, t])),
    [teachers],
  );
  const teacherMap = useMemo(
    () => new Map(teachers.map((t) => [t.teacherId, t.fullName])),
    [teachers],
  );
  const batchMap = useMemo(
    () => new Map((data?.batches || []).map((b) => [b.batchId, b])),
    [data?.batches],
  );
  const subjectMap = useMemo(
    () => new Map((data?.subjects || []).map((s) => [s.subjectId, s])),
    [data?.subjects],
  );
  const studentMap = useMemo(
    () => new Map((data?.students || []).map((s) => [s.studentId, s])),
    [data?.students],
  );

  const activeTeachersCount = useMemo(() => {
    const active = teachers.filter((t) => t.status === "Active");
    return {
      fixed: active.filter((t) => t.compensationCategory === "FIXED_SALARY")
        .length,
      revenue: active.filter(
        (t) => t.compensationCategory === "REVENUE_SHARING",
      ).length,
      total: active.length,
    };
  }, [teachers]);

  const allocs = data?.revenueAllocations || [];
  const subjectEarnings = useMemo(
    () => summarizeTeacherSubjectEarnings(allocs),
    [allocs],
  );

  // Unified rows combining Fixed Salary statements & 66% Revenue Share settlements
  const unifiedRows = useMemo<UnifiedPayrollRow[]>(() => {
    const rows: UnifiedPayrollRow[] = [];

    for (const sal of data?.teacherSalaries || []) {
      rows.push({
        kind: "FIXED_SALARY",
        key: `SAL-${sal.salaryId}`,
        recordId: sal.salaryId,
        period: sal.period,
        teacherId: sal.teacherId,
        teacherName: teacherMap.get(sal.teacherId) || sal.teacherId,
        baseOrEligible: sal.baseSalary,
        monthlyEntitlement: sal.baseSalary,
        paidAmount: sal.paidAmount,
        payableAmount: sal.outstandingAmount,
        status: sal.status,
        salary: sal,
      });
    }

    for (const st of data?.settlements || []) {
      const teacher = teacherById.get(st.teacherId);
      let projectedShare = st.teacherShare;
      let pendingShare = 0;

      if (teacher && data) {
        const bd = computeTeacherMonthlyBreakdown({
          teacher,
          period: st.period,
          obligations: data.obligations,
          revenueAllocations: data.revenueAllocations,
          students: data.students,
          batches: data.batches,
          subjects: data.subjects,
          teachers: data.teachers,
          teacherAssignments: data.teacherAssignments,
        });
        projectedShare = bd.projectedTeacherShare;
        pendingShare = bd.pendingTeacherShare;
      }

      rows.push({
        kind: "REVENUE_SHARING",
        key: `SET-${st.settlementId}`,
        recordId: st.settlementId,
        period: st.period,
        teacherId: st.teacherId,
        teacherName: teacherMap.get(st.teacherId) || st.teacherId,
        baseOrEligible: st.eligibleCollectedRevenue,
        monthlyEntitlement: st.teacherShare,
        projectedShare,
        pendingShare,
        paidAmount: st.paidAmount,
        payableAmount: st.currentPayable,
        status: st.status,
        settlement: st,
      });
    }

    return rows.sort(
      (a, b) =>
        b.period.localeCompare(a.period) ||
        a.teacherId.localeCompare(b.teacherId),
    );
  }, [data, teacherById, teacherMap]);

  const availablePeriods = useMemo(() => {
    const set = new Set<string>();
    for (const row of unifiedRows) set.add(row.period);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [unifiedRows]);

  const filteredRows = useMemo(() => {
    return unifiedRows.filter((row) => {
      if (categoryFilter !== "ALL" && row.kind !== categoryFilter) return false;
      if (periodFilter !== "ALL" && row.period !== periodFilter) return false;
      return true;
    });
  }, [unifiedRows, categoryFilter, periodFilter]);

  // Period-scoped KPI totals
  const filteredAllocs = useMemo(
    () =>
      periodFilter === "ALL"
        ? allocs
        : allocs.filter((a) => a.allocationPeriod === periodFilter),
    [allocs, periodFilter],
  );

  const revenueTotals = useMemo(
    () =>
      filteredAllocs.reduce(
        (acc, r) => ({
          eligible: acc.eligible + r.eligibleRevenue,
          teacher: acc.teacher + r.teacherShare,
          mentorium: acc.mentorium + r.mentoriumShare,
          charity: acc.charity + r.charityShare,
        }),
        { eligible: 0, teacher: 0, mentorium: 0, charity: 0 },
      ),
    [filteredAllocs],
  );

  const fixedSalaryTotals = useMemo(() => {
    const salaries = (data?.teacherSalaries || []).filter(
      (s) => periodFilter === "ALL" || s.period === periodFilter,
    );
    return salaries.reduce(
      (acc, s) => ({
        base: acc.base + s.baseSalary,
        paid: acc.paid + s.paidAmount,
        outstanding: acc.outstanding + s.outstandingAmount,
        count: acc.count + 1,
      }),
      { base: 0, paid: 0, outstanding: 0, count: 0 },
    );
  }, [data?.teacherSalaries, periodFilter]);

  const activeBreakdown = useMemo(() => {
    if (!breakdownTarget || !data) return null;
    const teacher = teacherById.get(breakdownTarget.teacherId);
    if (!teacher) return null;
    return computeTeacherMonthlyBreakdown({
      teacher,
      period: breakdownTarget.period,
      obligations: data.obligations,
      revenueAllocations: data.revenueAllocations,
      students: data.students,
      batches: data.batches,
      subjects: data.subjects,
      teachers: data.teachers,
      teacherAssignments: data.teacherAssignments,
    });
  }, [breakdownTarget, data, teacherById]);

  if (!canRead) return <AccessRestrictedPanel />;

  const formatPeriodBadge = (period: string) => {
    const parsed = parsePayrollPeriod(period);
    if (!parsed) return period;
    return `${MONTH_OPTIONS[parsed.billingMonth - 1].label.slice(0, 3)} ${parsed.billingYear}`;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Teacher Payroll & 66:33:1 Revenue Sharing"
        description="Generate monthly payroll for Fixed-Salary and 66% Revenue-Sharing teachers. Click any teacher to inspect their monthly breakdown; all amounts stay blurred until tapped."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isSuperAdmin && (
              <Button
                variant="outline"
                size="sm"
                className="text-[#D94848] border-[#F5C2C7] hover:bg-[#FFF0F0]"
                onClick={() => setDeletePeriodOpen(true)}
              >
                <Trash2 className="h-4 w-4" />
                Delete Period
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                exportToCsv(
                  "mentorium-teacher-payroll",
                  filteredRows.map((r) => ({
                    RecordID: r.recordId,
                    Period: r.period,
                    TeacherID: r.teacherId,
                    TeacherName: r.teacherName,
                    Model:
                      r.kind === "FIXED_SALARY"
                        ? "Fixed Salary"
                        : "66% Revenue Share",
                    BaseOrEligibleRevenue: r.baseOrEligible,
                    MonthlyEntitlement: r.monthlyEntitlement,
                    Expected66PctShare:
                      r.kind === "REVENUE_SHARING"
                        ? r.projectedShare
                        : r.monthlyEntitlement,
                    PaidAmount: r.paidAmount,
                    CurrentPayable: r.payableAmount,
                    Status: r.status,
                  })),
                )
              }
            >
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            {canSettle && (
              <Button size="sm" onClick={() => setGenerateOpen(true)}>
                <RefreshCw className="h-4 w-4" />
                Generate Monthly Payroll
              </Button>
            )}
          </div>
        }
      />

      {/* Reconciliation & Payroll Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">
            Eligible Collected Revenue (100%)
            {periodFilter !== "ALL" ? ` · ${periodFilter}` : ""}
          </div>
          <div className="mt-1.5">
            <SensitiveAmount
              amount={revenueTotals.eligible}
              withDecimals
              size="lg"
              label="Eligible collected revenue"
              className="text-[20px] font-bold text-[#243B64]"
            />
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">
            66% Revenue-Share Teachers (Earned)
          </div>
          <div className="mt-1.5">
            <SensitiveAmount
              amount={revenueTotals.teacher}
              withDecimals
              size="lg"
              label="Teacher 66% share"
              className="text-[20px] font-bold text-[#4263EB]"
            />
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">
            Fixed-Salary Payroll ({fixedSalaryTotals.count} statement
            {fixedSalaryTotals.count === 1 ? "" : "s"})
          </div>
          <div className="mt-1.5">
            <SensitiveAmount
              amount={fixedSalaryTotals.base}
              size="lg"
              label="Fixed monthly salaries total"
              className="text-[20px] font-bold text-[#15966A]"
            />
          </div>
          {fixedSalaryTotals.outstanding > 0 && (
            <div className="mt-1 flex items-center gap-1 text-[11px] text-[#64748B]">
              <span>Due:</span>
              <SensitiveAmount
                amount={fixedSalaryTotals.outstanding}
                size="sm"
                label="Fixed salaries remaining payable"
                className="font-semibold text-[#D99020]"
              />
            </div>
          )}
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">
            Mentorium (33%) &amp; Charity (1%)
          </div>
          <div className="mt-1.5">
            <SensitiveAmount
              amount={revenueTotals.mentorium}
              withDecimals
              size="lg"
              label="Mentorium 33% share"
              className="text-[20px] font-bold text-[#243B64]"
            />
          </div>
          <div className="mt-1 flex items-center gap-1 text-[11px] text-[#64748B]">
            <span>Charity (1%):</span>
            <SensitiveAmount
              amount={revenueTotals.charity}
              withDecimals
              size="sm"
              label="Charity 1% share"
              className="font-semibold text-[#15966A]"
            />
          </div>
        </Card>
      </div>

      {/* Unified Monthly Teacher Payroll & Settlement Statements */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E7EBF2] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold text-[#243B64]">
              Monthly Teacher Payroll &amp; 66% Settlement Statements
            </h2>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Click any teacher name or &ldquo;Details&rdquo; to see monthly
              fixed salary or student-by-student 66% revenue breakdown.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#E7EBF2] bg-[#F8FAFC] p-0.5 text-[12px]">
              {(
                [
                  { id: "ALL", label: "All Teachers" },
                  { id: "REVENUE_SHARING", label: "66% Share" },
                  { id: "FIXED_SALARY", label: "Fixed Salary" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    categoryFilter === tab.id
                      ? "bg-white text-[#243B64] shadow-xs"
                      : "text-[#64748B] hover:text-[#172033]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <select
              aria-label="Filter payroll by period"
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              className="h-8 rounded-lg border border-[#D7DFEC] bg-white px-2.5 text-[12.5px] text-[#172033] focus:outline-none focus:ring-2 focus:ring-[#4263EB]/20"
            >
              <option value="ALL">All Periods</option>
              {availablePeriods.map((p) => (
                <option key={p} value={p}>
                  {formatPeriodBadge(p)} ({p})
                </option>
              ))}
            </select>
          </div>
        </div>

        {query.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : filteredRows.length === 0 ? (
          <EmptyState
            title="No teacher payroll statements for this filter"
            description="Click 'Generate Monthly Payroll' to generate fixed-salary and 66% revenue-sharing statements for all active teachers."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[11.5px] uppercase text-[#64748B]">
                  <th className="px-2.5 py-3">Period</th>
                  <th className="px-2.5 py-3">Teacher &amp; Model</th>
                  <th className="px-2.5 py-3 text-right">Base / Eligible</th>
                  <th className="px-2.5 py-3 text-right">Monthly Pay / 66%</th>
                  <th className="px-2.5 py-3 text-right">Paid</th>
                  <th className="px-2.5 py-3 text-right">Payable</th>
                  <th className="px-2.5 py-3">Status</th>
                  <th className="px-2.5 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {filteredRows.map((row) => (
                  <tr key={row.key} className="hover:bg-[#F8FAFC]">
                    <td className="px-2.5 py-3 whitespace-nowrap">
                      <div className="font-medium text-[#172033]">
                        {formatPeriodBadge(row.period)}
                      </div>
                      <div className="font-mono text-[11px] text-[#64748B]">
                        {row.period}
                      </div>
                    </td>
                    <td className="px-2.5 py-3">
                      <button
                        type="button"
                        onClick={() =>
                          setBreakdownTarget({
                            teacherId: row.teacherId,
                            period: row.period,
                            salaryRecord:
                              row.kind === "FIXED_SALARY"
                                ? row.salary
                                : undefined,
                            settlementRecord:
                              row.kind === "REVENUE_SHARING"
                                ? row.settlement
                                : undefined,
                          })
                        }
                        className="text-left group focus:outline-none"
                      >
                        <div className="font-semibold text-[#172033] group-hover:text-[#4263EB] group-hover:underline leading-snug">
                          {row.teacherName}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] text-[#4263EB]">
                            {row.teacherId}
                          </span>
                          {row.kind === "REVENUE_SHARING" ? (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#EEF2FF] text-[#4263EB]">
                              66% Share
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#EAF8F1] text-[#15966A]">
                              Fixed Salary
                            </span>
                          )}
                        </div>
                      </button>
                    </td>
                    <td className="px-2.5 py-3 text-right tabular-nums whitespace-nowrap">
                      <SensitiveAmount
                        amount={row.baseOrEligible}
                        withDecimals={row.kind === "REVENUE_SHARING"}
                        size="sm"
                        label={
                          row.kind === "FIXED_SALARY"
                            ? `Base salary for ${row.teacherName}`
                            : `Eligible collected revenue for ${row.teacherName}`
                        }
                      />
                    </td>
                    <td className="px-2.5 py-3 text-right tabular-nums whitespace-nowrap">
                      <SensitiveAmount
                        amount={row.monthlyEntitlement}
                        withDecimals={row.kind === "REVENUE_SHARING"}
                        size="sm"
                        label={
                          row.kind === "FIXED_SALARY"
                            ? `Monthly salary for ${row.teacherName}`
                            : `Earned 66% share for ${row.teacherName}`
                        }
                        className="font-semibold text-[#4263EB]"
                      />
                      {row.kind === "REVENUE_SHARING" &&
                        row.pendingShare > 0.005 && (
                          <div className="mt-0.5 flex items-center justify-end gap-1 text-[10.5px] text-[#64748B]">
                            <span>Exp:</span>
                            <SensitiveAmount
                              amount={row.projectedShare}
                              withDecimals
                              size="sm"
                              label={`Expected 66% share for ${row.teacherName}`}
                              className="text-[11px] text-[#64748B]"
                            />
                          </div>
                        )}
                    </td>
                    <td className="px-2.5 py-3 text-right tabular-nums whitespace-nowrap text-[#15966A]">
                      <SensitiveAmount
                        amount={row.paidAmount}
                        withDecimals={row.kind === "REVENUE_SHARING"}
                        size="sm"
                        label={`Paid amount for ${row.teacherName}`}
                        className="text-[#15966A]"
                      />
                    </td>
                    <td className="px-2.5 py-3 text-right tabular-nums whitespace-nowrap font-bold text-[#D99020]">
                      <SensitiveAmount
                        amount={row.payableAmount}
                        withDecimals={row.kind === "REVENUE_SHARING"}
                        size="sm"
                        label={`Current payable for ${row.teacherName}`}
                        className="font-bold text-[#D99020]"
                      />
                    </td>
                    <td className="px-2.5 py-3 whitespace-nowrap">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="px-2.5 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="px-2"
                          aria-label={`View monthly breakdown for ${row.teacherName} (${row.period})`}
                          onClick={() =>
                            setBreakdownTarget({
                              teacherId: row.teacherId,
                              period: row.period,
                              salaryRecord:
                                row.kind === "FIXED_SALARY"
                                  ? row.salary
                                  : undefined,
                              settlementRecord:
                                row.kind === "REVENUE_SHARING"
                                  ? row.settlement
                                  : undefined,
                            })
                          }
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Details
                        </Button>

                        {canSettle && row.payableAmount > 0 && (
                          <Button
                            size="sm"
                            variant="secondary"
                            className="px-2"
                            aria-label={
                              row.kind === "FIXED_SALARY"
                                ? `Pay salary for ${row.teacherName} (${row.period})`
                                : `Settle share for ${row.teacherName} (${row.period})`
                            }
                            onClick={() => {
                              setAmount(String(row.payableAmount));
                              setReferenceNo("");
                              setRemarks("");
                              if (row.kind === "FIXED_SALARY") {
                                setPaySalaryTarget(row.salary);
                              } else {
                                setPaySettlementTarget(row.settlement);
                              }
                            }}
                          >
                            <Wallet className="h-3.5 w-3.5" />
                            {row.kind === "FIXED_SALARY"
                              ? "Pay / Withdraw"
                              : "Withdraw"}
                          </Button>
                        )}

                        {row.paidAmount > 0 && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="px-2"
                              aria-label={`View receipt for ${row.teacherName} (${row.period})`}
                              title="View Receipt"
                              onClick={() => {
                                const tcInfo = teacherById.get(row.teacherId);
                                setActiveReceipt({
                                  data:
                                    row.kind === "FIXED_SALARY"
                                      ? buildTeacherSalaryReceipt({
                                          salary: row.salary,
                                          teacher: tcInfo,
                                        })
                                      : buildTeacherSettlementReceipt({
                                          settlement: row.settlement,
                                          teacher: tcInfo,
                                        }),
                                  autoGenerated: false,
                                });
                              }}
                            >
                              <Receipt className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="px-2"
                              aria-label={`Download PDF receipt for ${row.teacherName} (${row.period})`}
                              title="Download Receipt PDF"
                              onClick={() => {
                                const tcInfo = teacherById.get(row.teacherId);
                                const fileName = downloadReceiptPdf(
                                  row.kind === "FIXED_SALARY"
                                    ? buildTeacherSalaryReceipt({
                                        salary: row.salary,
                                        teacher: tcInfo,
                                      })
                                    : buildTeacherSettlementReceipt({
                                        settlement: row.settlement,
                                        teacher: tcInfo,
                                      }),
                                );
                                notify({
                                  variant: "success",
                                  title: "Receipt PDF downloaded",
                                  description: fileName,
                                });
                              }}
                            >
                              <Download className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        )}

                        {isSuperAdmin && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="px-2 text-[#D94848] border-[#F5C2C7] hover:bg-[#FFF0F0]"
                            aria-label={`Delete payroll record for ${row.teacherName} (${row.period})`}
                            title="Delete payroll record (Super Admin)"
                            onClick={() => setDeleteSingleTarget(row)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Subject-Wise Teacher Share Breakdown */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E7EBF2]">
          <h2 className="text-[15px] font-semibold text-[#243B64]">
            Subject-Wise Teacher Share Breakdown (By Batch, Subject &amp; Paid
            Students)
          </h2>
          <p className="text-[12px] text-[#64748B] mt-0.5">
            Shows exact collected revenue and 66% teacher share per batch &amp;
            subject after proportional batch discounts.
          </p>
        </div>
        {subjectEarnings.length === 0 ? (
          <EmptyState title="No subject-wise revenue allocations recorded yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3">Teacher</th>
                  <th className="px-4 py-3">Batch &amp; Subject</th>
                  <th className="px-4 py-3 text-right">Paid Students</th>
                  <th className="px-4 py-3 text-right">Collected (100%)</th>
                  <th className="px-4 py-3 text-right">Teacher (66%)</th>
                  <th className="px-4 py-3 text-right">Mentorium (33%)</th>
                  <th className="px-4 py-3 text-right">Charity (1%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {subjectEarnings.map((row) => {
                  const batch = batchMap.get(row.batchId);
                  const subject = row.subjectId
                    ? subjectMap.get(row.subjectId)
                    : undefined;
                  return (
                    <tr key={row.key} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 font-medium">{row.period}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#172033]">
                          {teacherMap.get(row.teacherId) || row.teacherId}
                        </div>
                        <div className="font-mono text-[11px] text-[#4263EB]">
                          {row.teacherId}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#172033]">
                          {subject ? subject.name : "Whole Batch"}
                          {subject?.code ? (
                            <span className="ml-1.5 font-mono text-[11px] text-[#4263EB]">
                              {subject.code}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[12px] text-[#64748B]">
                          {batch?.name || row.batchId}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium text-[#172033]">
                        {row.studentCount}{" "}
                        {row.studentCount === 1 ? "student" : "students"}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <SensitiveAmount
                          amount={row.eligibleRevenue}
                          withDecimals
                          size="sm"
                          label="Subject collected revenue"
                        />
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#4263EB]">
                        <SensitiveAmount
                          amount={row.teacherShare}
                          withDecimals
                          size="sm"
                          label="Teacher subject 66% share"
                          className="font-semibold text-[#4263EB]"
                        />
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <SensitiveAmount
                          amount={row.mentoriumShare}
                          withDecimals
                          size="sm"
                          label="Mentorium 33% share"
                        />
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-[#15966A]">
                        <SensitiveAmount
                          amount={row.charityShare}
                          withDecimals
                          size="sm"
                          label="Charity 1% share"
                          className="text-[#15966A]"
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

      {/* Allocation Ledger */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E7EBF2]">
          <h2 className="text-[15px] font-semibold text-[#243B64]">
            Per-Payment 66:33:1 Allocation Breakdown
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                <th className="px-4 py-3">Payment ID</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Batch / Subject</th>
                <th className="px-4 py-3">Teacher</th>
                <th className="px-4 py-3">Period</th>
                <th className="px-4 py-3 text-right">Eligible (100%)</th>
                <th className="px-4 py-3 text-right">Teacher (66%)</th>
                <th className="px-4 py-3 text-right">Mentorium (33%)</th>
                <th className="px-4 py-3 text-right">Charity (1%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7EBF2]">
              {allocs.map((a) => {
                const st = studentMap.get(a.studentId);
                const batch = batchMap.get(a.batchId);
                const sub = a.subjectId
                  ? subjectMap.get(a.subjectId)
                  : undefined;
                return (
                  <tr
                    key={a.allocationId}
                    className={a.isReversal ? "bg-[#FFF0F0]/50" : ""}
                  >
                    <td className="px-4 py-3 font-mono text-[#4263EB] font-semibold">
                      {a.paymentId} {a.isReversal && "(Reversal)"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#172033]">
                        {st?.fullName || a.studentId}
                      </div>
                      <div className="font-mono text-[11px] text-[#64748B]">
                        {a.studentId}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#172033]">
                        {sub ? sub.name : "Whole Batch"}
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        {batch?.name || a.batchId}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {teacherMap.get(a.teacherId) || a.teacherId}
                    </td>
                    <td className="px-4 py-3">{a.allocationPeriod}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <SensitiveAmount
                        amount={a.eligibleRevenue}
                        withDecimals
                        size="sm"
                        label="Eligible revenue"
                      />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#4263EB]">
                      <SensitiveAmount
                        amount={a.teacherShare}
                        withDecimals
                        size="sm"
                        label="Teacher share"
                        className="text-[#4263EB]"
                      />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <SensitiveAmount
                        amount={a.mentoriumShare}
                        withDecimals
                        size="sm"
                        label="Mentorium share"
                      />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#15966A]">
                      <SensitiveAmount
                        amount={a.charityShare}
                        withDecimals
                        size="sm"
                        label="Charity share"
                        className="text-[#15966A]"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Generate Monthly Teacher Payroll Modal */}
      <Modal
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        title="Generate Monthly Teacher Payroll"
        description="Idempotently generates or refreshes monthly statements for all active Fixed-Salary and 66% Revenue-Sharing teachers."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Billing Month" required>
              <select
                value={genMonth}
                onChange={(e) => setGenMonth(Number(e.target.value))}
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
                max={2100}
                value={genYear}
                onChange={(e) => setGenYear(Number(e.target.value))}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="rounded-xl bg-[#F8FAFC] border border-[#E7EBF2] p-3.5 text-[12.5px] space-y-1.5">
            <div className="flex items-center gap-2 font-semibold text-[#243B64]">
              <Users className="h-4 w-4 text-[#4263EB]" />
              <span>Active Teachers Covered ({activeTeachersCount.total})</span>
            </div>
            <div className="text-[#64748B]">
              •{" "}
              <span className="font-semibold text-[#15966A]">
                {activeTeachersCount.fixed} Fixed-Salary
              </span>{" "}
              teacher(s): generates monthly base salary statements (skips
              already-paid amounts).
            </div>
            <div className="text-[#64748B]">
              •{" "}
              <span className="font-semibold text-[#4263EB]">
                {activeTeachersCount.revenue} 66% Revenue-Sharing
              </span>{" "}
              teacher(s): recalculates collected 66% share and lets you inspect
              expected vs pending student fees.
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setGenerateOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => generateMutation.mutate()}
              loading={generateMutation.isPending}
            >
              <RefreshCw className="h-4 w-4" />
              Run Payroll Generator
            </Button>
          </div>
        </div>
      </Modal>

      {/* Clickable Teacher Monthly Breakdown Modal */}
      <TeacherPayrollBreakdownModal
        open={Boolean(breakdownTarget && activeBreakdown)}
        onClose={() => setBreakdownTarget(null)}
        breakdown={activeBreakdown}
        salaryRecord={breakdownTarget?.salaryRecord}
        settlementRecord={breakdownTarget?.settlementRecord}
        canSettle={canSettle}
        onPaySalary={(sal) => {
          setAmount(String(sal.outstandingAmount));
          setReferenceNo("");
          setRemarks("");
          setPaySalaryTarget(sal);
        }}
        onSettleRevenue={(st) => {
          setAmount(String(st.currentPayable));
          setReferenceNo("");
          setRemarks("");
          setPaySettlementTarget(st);
        }}
        onViewSalaryReceipt={(sal) => {
          const tcInfo = teacherById.get(sal.teacherId);
          setActiveReceipt({
            data: buildTeacherSalaryReceipt({ salary: sal, teacher: tcInfo }),
            autoGenerated: false,
          });
        }}
        onViewSettlementReceipt={(st) => {
          const tcInfo = teacherById.get(st.teacherId);
          setActiveReceipt({
            data: buildTeacherSettlementReceipt({
              settlement: st,
              teacher: tcInfo,
            }),
            autoGenerated: false,
          });
        }}
      />

      {/* Pay 66% Settlement Modal */}
      <Modal
        open={Boolean(paySettlementTarget)}
        onClose={() => setPaySettlementTarget(null)}
        title={`Record 66% Settlement Payout — ${paySettlementTarget ? teacherMap.get(paySettlementTarget.teacherId) || paySettlementTarget.teacherId : ""}`}
        description={
          paySettlementTarget
            ? `Payroll Period: ${paySettlementTarget.period} · Full or partial withdrawal both allowed`
            : undefined
        }
      >
        <div className="space-y-4">
          {paySettlementTarget && (
            <PartialWithdrawExtras
              payable={paySettlementTarget.currentPayable}
              paid={paySettlementTarget.paidAmount}
              amount={amount}
              setAmount={setAmount}
              payments={paySettlementTarget.payments}
            />
          )}
          <Field label="Withdrawal Amount (BDT)" required>
            <input
              type="number"
              step="0.01"
              min="1"
              max={paySettlementTarget?.currentPayable}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Payment Method" required>
            <select
              value={paymentMethod}
              onChange={(e) =>
                setPaymentMethod(e.target.value as PaymentMethod)
              }
              className={selectClass}
            >
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Mobile Financial Services">
                Mobile Financial Services
              </option>
              <option value="Cash">Cash</option>
              <option value="Other">Other</option>
            </select>
          </Field>
          <Field label="Reference No">
            <input
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Remarks">
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className={textareaClass}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setPaySettlementTarget(null)}
            >
              Cancel
            </Button>
            <Button
              onClick={() => paySettlementMutation.mutate()}
              loading={paySettlementMutation.isPending}
              disabled={
                !paySettlementTarget ||
                !Number.isFinite(Number(amount)) ||
                Number(amount) <= 0 ||
                Number(amount) > paySettlementTarget.currentPayable
              }
            >
              Confirm Withdrawal &amp; Issue Receipt
            </Button>
          </div>
        </div>
      </Modal>

      {/* Pay Fixed Salary Modal */}
      <Modal
        open={Boolean(paySalaryTarget)}
        onClose={() => setPaySalaryTarget(null)}
        title={`Disburse Fixed Monthly Salary — ${paySalaryTarget ? teacherMap.get(paySalaryTarget.teacherId) || paySalaryTarget.teacherId : ""}`}
        description={
          paySalaryTarget
            ? `Payroll Period: ${paySalaryTarget.period} · Full or partial withdrawal both allowed`
            : undefined
        }
      >
        <div className="space-y-4">
          {paySalaryTarget && (
            <PartialWithdrawExtras
              payable={paySalaryTarget.outstandingAmount}
              paid={paySalaryTarget.paidAmount}
              amount={amount}
              setAmount={setAmount}
              payments={paySalaryTarget.payments}
            />
          )}
          <Field label="Withdrawal Amount (BDT)" required>
            <input
              type="number"
              step="0.01"
              min="1"
              max={paySalaryTarget?.outstandingAmount}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Payment Method" required>
            <select
              value={paymentMethod}
              onChange={(e) =>
                setPaymentMethod(e.target.value as PaymentMethod)
              }
              className={selectClass}
            >
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Mobile Financial Services">
                Mobile Financial Services
              </option>
              <option value="Cash">Cash</option>
              <option value="Other">Other</option>
            </select>
          </Field>
          <Field label="Reference No">
            <input
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Remarks">
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className={textareaClass}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPaySalaryTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => paySalaryMutation.mutate()}
              loading={paySalaryMutation.isPending}
              disabled={
                !paySalaryTarget ||
                !Number.isFinite(Number(amount)) ||
                Number(amount) <= 0 ||
                Number(amount) > paySalaryTarget.outstandingAmount
              }
            >
              Confirm Withdrawal &amp; Issue Receipt
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete Single Payroll Record Modal (Super Admin) */}
      <Modal
        open={Boolean(deleteSingleTarget)}
        onClose={() => setDeleteSingleTarget(null)}
        title="Delete Teacher Payroll Record"
        description="Super Admin cleanup action — permanently removes this generated salary or settlement statement."
      >
        {deleteSingleTarget && (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#FFF0F0] border border-[#F5C2C7] p-3.5 text-[13px] text-[#7A1C1C]">
              Delete{" "}
              <span className="font-semibold">
                {deleteSingleTarget.kind === "FIXED_SALARY"
                  ? "Fixed Salary"
                  : "66% Settlement"}
              </span>{" "}
              statement{" "}
              <span className="font-mono font-semibold">
                {deleteSingleTarget.recordId}
              </span>{" "}
              for{" "}
              <span className="font-semibold">
                {deleteSingleTarget.teacherName}
              </span>{" "}
              ({deleteSingleTarget.period})?
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setDeleteSingleTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={() => deleteSingleMutation.mutate(deleteSingleTarget)}
                loading={deleteSingleMutation.isPending}
              >
                Delete Record
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Bulk Delete Payroll Period Modal (Super Admin) */}
      <Modal
        open={deletePeriodOpen}
        onClose={() => setDeletePeriodOpen(false)}
        title="Delete Monthly Teacher Payroll Period"
        description="Super Admin cleanup tool to remove test or accidental generated teacher payroll statements for a billing month."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Billing Month" required>
              <select
                value={delMonth}
                onChange={(e) => setDelMonth(Number(e.target.value))}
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
                max={2100}
                value={delYear}
                onChange={(e) => setDelYear(Number(e.target.value))}
                className={inputClass}
              />
            </Field>
          </div>
          <label className="flex items-start gap-2 text-[12.5px] text-[#475569] cursor-pointer">
            <input
              type="checkbox"
              checked={delIncludePaid}
              onChange={(e) => setDelIncludePaid(e.target.checked)}
              className="mt-0.5 rounded border-[#CBD5E1]"
            />
            <span>
              Also delete already paid / settled statements for this month
              (uncheck to keep paid records safe).
            </span>
          </label>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setDeletePeriodOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => deletePeriodMutation.mutate()}
              loading={deletePeriodMutation.isPending}
            >
              Delete Period Payroll
            </Button>
          </div>
        </div>
      </Modal>

      <ReceiptPreviewModal
        receipt={activeReceipt?.data || null}
        onClose={() => setActiveReceipt(null)}
        autoGenerated={activeReceipt?.autoGenerated}
      />
    </div>
  );
}

export function CharityLedgerPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [beneficiary, setBeneficiary] = useState("");
  const [purpose, setPurpose] = useState("");
  const [date, setDate] = useState(getDhakaDateString());

  const canRead = can("finance.read");
  const canManage = can("charity.manage");
  const query = useFinanceData(canRead);

  const disburseMutation = useMutation({
    mutationFn: () =>
      apiRequest("/charity/disburse", {
        method: "POST",
        body: { amount: Number(amount), beneficiary, purpose, date },
      }),
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      queryClient.invalidateQueries({ queryKey: ["finance-overview"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setOpen(false);
      setAmount("");
      setBeneficiary("");
      setPurpose("");
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Disbursement failed",
        description: err.message,
      }),
  });

  if (!canRead) return <AccessRestrictedPanel />;

  const entries = query.data?.charityLedger || [];
  const totalInflow = entries
    .filter((e) => e.amount > 0)
    .reduce((s, e) => s + e.amount, 0);
  const totalOutflow = entries
    .filter((e) => e.amount < 0)
    .reduce((s, e) => s + Math.abs(e.amount), 0);
  const balance = Math.round((totalInflow - totalOutflow) * 100) / 100;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Charity Fund Ledger (1% Dedicated Pool)"
        description="Strict separation of the 1% Charity share from Mentorium operational revenue with auditable disbursements (SRS §8.6)."
        actions={
          canManage && (
            <Button
              size="sm"
              onClick={() => setOpen(true)}
              disabled={balance <= 0}
            >
              <HeartHandshake className="h-4 w-4" />
              Record Disbursement
            </Button>
          )
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Total 1% Allocations</div>
          <div className="mt-1.5">
            <SensitiveAmount
              amount={totalInflow}
              withDecimals
              size="lg"
              label="Total charity allocations"
              className="text-[20px] font-bold text-[#15966A]"
            />
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">
            Total Disbursed / Reversed
          </div>
          <div className="mt-1.5">
            <SensitiveAmount
              amount={totalOutflow}
              withDecimals
              size="lg"
              label="Total charity disbursed"
              className="text-[20px] font-bold text-[#D94848]"
            />
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">
            Available Charity Balance
          </div>
          <div className="mt-1.5">
            <SensitiveAmount
              amount={balance}
              withDecimals
              size="lg"
              label="Available charity balance"
              className="text-[20px] font-bold text-[#243B64]"
            />
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <LoadingSkeleton rows={5} />
        ) : entries.length === 0 ? (
          <EmptyState title="No charity ledger entries yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Entry Type</th>
                  <th className="px-4 py-3">Purpose / Beneficiary</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Running Balance</th>
                  <th className="px-4 py-3">Recorded By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {entries.map((entry) => (
                  <tr key={entry.charityId} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3">{entry.date}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={entry.entryType} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#172033]">
                        {entry.purpose}
                      </div>
                      {entry.beneficiary && (
                        <div className="text-[12px] text-[#64748B]">
                          Beneficiary: {entry.beneficiary}
                        </div>
                      )}
                    </td>
                    <td
                      className={`px-4 py-3 text-right tabular-nums font-semibold ${
                        entry.amount >= 0 ? "text-[#15966A]" : "text-[#D94848]"
                      }`}
                    >
                      <SensitiveAmount
                        amount={Math.abs(entry.amount)}
                        withDecimals
                        prefix={entry.amount >= 0 ? "+" : "-"}
                        size="sm"
                        label="Charity entry amount"
                        className={`font-semibold ${entry.amount >= 0 ? "text-[#15966A]" : "text-[#D94848]"}`}
                      />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold text-[#243B64]">
                      <SensitiveAmount
                        amount={entry.balanceAfter}
                        withDecimals
                        size="sm"
                        label="Charity running balance"
                        className="font-bold text-[#243B64]"
                      />
                    </td>
                    <td className="px-4 py-3 text-[#64748B]">
                      {entry.recordedBy}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Record Charity Disbursement"
        description={`Available charity fund balance: ${formatBdt(balance, true)}`}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Disbursement Amount (BDT)" required>
              <input
                type="number"
                step="0.01"
                max={balance}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Date" required>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="Beneficiary Name / Institution" required>
            <input
              value={beneficiary}
              onChange={(e) => setBeneficiary(e.target.value)}
              className={inputClass}
              placeholder="e.g. Underprivileged Student Textbook Aid"
            />
          </Field>
          <Field label="Purpose & Notes" required>
            <textarea
              rows={3}
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              className={textareaClass}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => disburseMutation.mutate()}
              loading={disburseMutation.isPending}
              disabled={!amount || !beneficiary || purpose.trim().length < 3}
            >
              Confirm Disbursement
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
