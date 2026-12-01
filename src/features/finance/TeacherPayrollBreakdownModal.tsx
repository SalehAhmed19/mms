import React from 'react';
import { Wallet, Receipt, Users, ShieldCheck } from 'lucide-react';
import type { TeacherSalaryRecord, TeacherSettlement } from '../../types/mms';
import type { TeacherMonthlyBreakdown } from '../../lib/teacherPayroll';
import { parsePayrollPeriod } from '../../lib/teacherPayroll';
import { Button, EmptyState, Modal, StatusBadge } from '../../components/ui/primitives';
import { SensitiveAmount } from '../../components/ui/SensitiveAmount';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function formatPeriodHeading(period: string): string {
  const parsed = parsePayrollPeriod(period);
  if (!parsed) return period;
  return `${MONTH_NAMES[parsed.billingMonth - 1]} ${parsed.billingYear}`;
}

interface TeacherPayrollBreakdownModalProps {
  open: boolean;
  onClose: () => void;
  breakdown: TeacherMonthlyBreakdown | null;
  salaryRecord?: TeacherSalaryRecord;
  settlementRecord?: TeacherSettlement;
  canSettle: boolean;
  onPaySalary?: (salary: TeacherSalaryRecord) => void;
  onSettleRevenue?: (settlement: TeacherSettlement) => void;
  onViewSalaryReceipt?: (salary: TeacherSalaryRecord) => void;
  onViewSettlementReceipt?: (settlement: TeacherSettlement) => void;
}

export function TeacherPayrollBreakdownModal({
  open,
  onClose,
  breakdown,
  salaryRecord,
  settlementRecord,
  canSettle,
  onPaySalary,
  onSettleRevenue,
  onViewSalaryReceipt,
  onViewSettlementReceipt,
}: TeacherPayrollBreakdownModalProps) {
  if (!open || !breakdown) return null;

  const isRevenueSharing = breakdown.compensationCategory === 'REVENUE_SHARING';
  const periodLabel = formatPeriodHeading(breakdown.period);

  const paidAmount = isRevenueSharing
    ? settlementRecord?.paidAmount ?? 0
    : salaryRecord?.paidAmount ?? 0;
  const remainingPayable = isRevenueSharing
    ? settlementRecord?.currentPayable ?? breakdown.collectedTeacherShare
    : salaryRecord?.outstandingAmount ?? breakdown.fixedSalary;
  const recordStatus = isRevenueSharing
    ? settlementRecord?.status ?? 'Pending'
    : salaryRecord?.status ?? 'Pending';

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={`${breakdown.teacherName} — Monthly Earnings Breakdown`}
      description={`${breakdown.teacherId} · ${periodLabel} · Tap any blurred amount to reveal`}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="flex items-center gap-1.5 text-[12px] text-[#64748B]">
            <ShieldCheck className="h-4 w-4 text-[#4263EB]" />
            <span>Amounts stay privacy-blurred until tapped.</span>
          </div>
          <div className="flex items-center gap-2">
            {isRevenueSharing && settlementRecord && settlementRecord.paidAmount > 0 && onViewSettlementReceipt && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onViewSettlementReceipt(settlementRecord)}
              >
                <Receipt className="h-3.5 w-3.5" />
                View Receipt
              </Button>
            )}
            {!isRevenueSharing && salaryRecord && salaryRecord.paidAmount > 0 && onViewSalaryReceipt && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onViewSalaryReceipt(salaryRecord)}
              >
                <Receipt className="h-3.5 w-3.5" />
                View Receipt
              </Button>
            )}
            {canSettle && isRevenueSharing && settlementRecord && settlementRecord.currentPayable > 0 && onSettleRevenue && (
              <Button
                size="sm"
                onClick={() => {
                  onClose();
                  onSettleRevenue(settlementRecord);
                }}
              >
                <Wallet className="h-3.5 w-3.5" />
                Settle Payable
              </Button>
            )}
            {canSettle && !isRevenueSharing && salaryRecord && salaryRecord.outstandingAmount > 0 && onPaySalary && (
              <Button
                size="sm"
                onClick={() => {
                  onClose();
                  onPaySalary(salaryRecord);
                }}
              >
                <Wallet className="h-3.5 w-3.5" />
                Pay Salary
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Top Meta Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F8FAFC] border border-[#E7EBF2] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[12px] font-semibold ${
                isRevenueSharing
                  ? 'bg-[#EEF2FF] text-[#4263EB]'
                  : 'bg-[#EAF8F1] text-[#15966A]'
              }`}
            >
              {isRevenueSharing
                ? `Revenue Sharing (${breakdown.teacherPercent}% Teacher · ${breakdown.mentoriumPercent}% Mentorium · ${breakdown.charityPercent}% Charity)`
                : 'Fixed Monthly Salary'}
            </span>
            <StatusBadge status={recordStatus} />
          </div>
          <div className="text-[12px] text-[#64748B]">
            Period: <span className="font-semibold text-[#172033]">{periodLabel}</span> ({breakdown.period})
          </div>
        </div>

        {isRevenueSharing ? (
          <>
            {/* 4 Key Revenue-Sharing KPI Tiles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl border border-[#E7EBF2] bg-white p-3.5">
                <div className="text-[11px] font-medium uppercase tracking-wide text-[#64748B]">
                  Collected Revenue (100%)
                </div>
                <div className="mt-1.5">
                  <SensitiveAmount
                    amount={breakdown.collectedEligibleRevenue}
                    withDecimals
                    size="sm"
                    label="Teacher collected eligible revenue"
                    className="text-[17px] font-bold text-[#243B64]"
                  />
                </div>
                <div className="text-[11px] text-[#64748B] mt-1">
                  {breakdown.paidStudentCount} of {breakdown.totalBilledStudentCount} student(s) paid
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE5FF] bg-[#F5F8FF] p-3.5">
                <div className="text-[11px] font-medium uppercase tracking-wide text-[#4263EB]">
                  Earned Share ({breakdown.teacherPercent}%)
                </div>
                <div className="mt-1.5">
                  <SensitiveAmount
                    amount={breakdown.collectedTeacherShare}
                    withDecimals
                    size="sm"
                    label="Earned teacher 66% share"
                    className="text-[17px] font-bold text-[#4263EB]"
                  />
                </div>
                <div className="text-[11px] text-[#64748B] mt-1 flex items-center gap-1 flex-wrap">
                  <span>Payable:</span>
                  <SensitiveAmount
                    amount={remainingPayable}
                    withDecimals
                    size="sm"
                    label="Remaining settlement payable"
                    className="font-semibold text-[#D99020]"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-[#E7EBF2] bg-white p-3.5">
                <div className="text-[11px] font-medium uppercase tracking-wide text-[#64748B]">
                  Expected Total ({breakdown.teacherPercent}%)
                </div>
                <div className="mt-1.5">
                  <SensitiveAmount
                    amount={breakdown.projectedTeacherShare}
                    withDecimals
                    size="sm"
                    label="Expected monthly teacher 66% share"
                    className="text-[17px] font-bold text-[#172033]"
                  />
                </div>
                <div className="text-[11px] text-[#64748B] mt-1">
                  From all billed fees this month
                </div>
              </div>

              <div className="rounded-xl border border-[#FDE8C8] bg-[#FFFDF8] p-3.5">
                <div className="text-[11px] font-medium uppercase tracking-wide text-[#B7791F]">
                  Pending Share ({breakdown.teacherPercent}%)
                </div>
                <div className="mt-1.5">
                  <SensitiveAmount
                    amount={breakdown.pendingTeacherShare}
                    withDecimals
                    size="sm"
                    label="Pending teacher share from unpaid student fees"
                    className="text-[17px] font-bold text-[#D99020]"
                  />
                </div>
                <div className="text-[11px] text-[#64748B] mt-1">
                  Waiting on unpaid student fees
                </div>
              </div>
            </div>

            {/* 33% Mentorium / 1% Charity / Paid Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-[#E7EBF2] bg-[#F8FAFC] px-4 py-3 text-[12px]">
              <div className="flex items-center justify-between sm:block">
                <span className="text-[#64748B]">Mentorium Share ({breakdown.mentoriumPercent}%)</span>
                <div className="sm:mt-1">
                  <SensitiveAmount
                    amount={breakdown.collectedMentoriumShare}
                    withDecimals
                    size="sm"
                    label="Mentorium 33% share for teacher"
                    className="font-semibold text-[#243B64]"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between sm:block">
                <span className="text-[#64748B]">Charity Fund ({breakdown.charityPercent}%)</span>
                <div className="sm:mt-1">
                  <SensitiveAmount
                    amount={breakdown.collectedCharityShare}
                    withDecimals
                    size="sm"
                    label="Charity 1% share for teacher"
                    className="font-semibold text-[#15966A]"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between sm:block">
                <span className="text-[#64748B]">Already Disbursed to Teacher</span>
                <div className="sm:mt-1">
                  <SensitiveAmount
                    amount={paidAmount}
                    withDecimals
                    size="sm"
                    label="Already paid to teacher"
                    className="font-semibold text-[#15966A]"
                  />
                </div>
              </div>
            </div>

            {/* Student-by-Student Breakdown */}
            <div className="rounded-xl border border-[#E7EBF2] overflow-hidden">
              <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E7EBF2] flex items-center justify-between">
                <div>
                  <h3 className="text-[14px] font-semibold text-[#243B64]">
                    Student-by-Student Fee &amp; {breakdown.teacherPercent}% Share Breakdown
                  </h3>
                  <p className="text-[12px] text-[#64748B]">
                    Shows every student billed or paid in {periodLabel} contributing to {breakdown.teacherName}&apos;s revenue share.
                  </p>
                </div>
                <span className="text-[12px] font-semibold text-[#4263EB]">
                  {breakdown.studentRows.length} student{breakdown.studentRows.length === 1 ? '' : 's'}
                </span>
              </div>

              {breakdown.studentRows.length === 0 ? (
                <EmptyState
                  title={`No revenue-sharing student fees found for ${periodLabel}`}
                  description="Generate student monthly obligations or record student payments for this teacher's batches to populate per-student earnings."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[12.5px]">
                    <thead>
                      <tr className="bg-white border-b border-[#E7EBF2] text-[11px] uppercase text-[#64748B]">
                        <th className="px-3 py-2.5">Student</th>
                        <th className="px-3 py-2.5">Batch &amp; Subject</th>
                        <th className="px-3 py-2.5">Split</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5 text-right">Billed Eligible</th>
                        <th className="px-3 py-2.5 text-right">Collected</th>
                        <th className="px-3 py-2.5 text-right">Earned Share</th>
                        <th className="px-3 py-2.5 text-right">Pending Share</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7EBF2]">
                      {breakdown.studentRows.map((row) => (
                        <tr key={`${row.studentId}-${row.batchId}`} className="hover:bg-[#F8FAFC]">
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-[#172033]">{row.studentName}</div>
                            <div className="font-mono text-[11px] text-[#64748B]">{row.studentId}</div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-[#172033]">
                              {row.subjectNames.length > 0 ? row.subjectNames.join(', ') : 'Whole Batch'}
                            </div>
                            <div className="text-[11px] text-[#64748B]">{row.batchName}</div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className={`font-mono text-[11px] font-semibold ${
                                row.isCustomBatchSplit ? 'text-[#B7791F]' : 'text-[#4263EB]'
                              }`}
                            >
                              {row.shareRatioLabel}
                            </span>
                            {row.isCustomBatchSplit && (
                              <div className="text-[10px] text-[#B7791F] font-medium">Custom batch</div>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <StatusBadge status={row.paymentStatus} />
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            <SensitiveAmount
                              amount={row.projectedEligible}
                              withDecimals
                              size="sm"
                              label={`Billed eligible fee for ${row.studentName}`}
                            />
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            <SensitiveAmount
                              amount={row.eligibleCollected}
                              withDecimals
                              size="sm"
                              label={`Collected fee for ${row.studentName}`}
                            />
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-[#4263EB]">
                            <SensitiveAmount
                              amount={row.teacherShareCollected}
                              withDecimals
                              size="sm"
                              label={`Earned ${row.teacherPercent}% share from ${row.studentName}`}
                              className="font-semibold text-[#4263EB]"
                            />
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-[#D99020]">
                            <SensitiveAmount
                              amount={row.pendingTeacherShare}
                              withDecimals
                              size="sm"
                              label={`Pending ${row.teacherPercent}% share from ${row.studentName}`}
                              className="font-semibold text-[#D99020]"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            {/* Fixed-Salary Summary Tiles */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-[#DCE5FF] bg-[#F5F8FF] p-4">
                <div className="text-[11px] font-medium uppercase tracking-wide text-[#4263EB]">
                  Agreed Monthly Base Salary
                </div>
                <div className="mt-1.5">
                  <SensitiveAmount
                    amount={salaryRecord?.baseSalary ?? breakdown.fixedSalary}
                    size="sm"
                    label="Agreed monthly base salary"
                    className="text-[19px] font-bold text-[#243B64]"
                  />
                </div>
                <div className="text-[11px] text-[#64748B] mt-1">Fixed institutional payroll</div>
              </div>

              <div className="rounded-xl border border-[#E7EBF2] bg-white p-4">
                <div className="text-[11px] font-medium uppercase tracking-wide text-[#15966A]">
                  Paid This Month
                </div>
                <div className="mt-1.5">
                  <SensitiveAmount
                    amount={paidAmount}
                    size="sm"
                    label="Fixed salary paid"
                    className="text-[19px] font-bold text-[#15966A]"
                  />
                </div>
                <div className="text-[11px] text-[#64748B] mt-1">
                  {salaryRecord?.paymentDate
                    ? `Last paid ${salaryRecord.paymentDate}${salaryRecord.paymentMethod ? ` · ${salaryRecord.paymentMethod}` : ''}`
                    : 'No disbursement recorded yet'}
                </div>
              </div>

              <div className="rounded-xl border border-[#FDE8C8] bg-[#FFFDF8] p-4">
                <div className="text-[11px] font-medium uppercase tracking-wide text-[#B7791F]">
                  Remaining Payable
                </div>
                <div className="mt-1.5">
                  <SensitiveAmount
                    amount={remainingPayable}
                    size="sm"
                    label="Remaining salary payable"
                    className="text-[19px] font-bold text-[#D99020]"
                  />
                </div>
                <div className="text-[11px] text-[#64748B] mt-1">
                  {salaryRecord?.referenceNo ? `Ref: ${salaryRecord.referenceNo}` : 'Ready for payroll disbursement'}
                </div>
              </div>
            </div>

            {/* Assigned Batches & Students */}
            <div className="rounded-xl border border-[#E7EBF2] overflow-hidden">
              <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E7EBF2] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#4263EB]" />
                  <h3 className="text-[14px] font-semibold text-[#243B64]">Assigned Batches &amp; Active Students</h3>
                </div>
                <span className="text-[12px] text-[#64748B]">
                  {breakdown.assignedBatches.length} batch{breakdown.assignedBatches.length === 1 ? '' : 'es'}
                </span>
              </div>
              {breakdown.assignedBatches.length === 0 ? (
                <EmptyState
                  title="No batches currently assigned"
                  description="Fixed monthly salary applies regardless of batch assignments."
                />
              ) : (
                <div className="divide-y divide-[#E7EBF2]">
                  {breakdown.assignedBatches.map((b) => (
                    <div key={b.batchId} className="px-4 py-3 flex items-center justify-between text-[13px]">
                      <div>
                        <div className="font-semibold text-[#172033]">{b.batchName}</div>
                        <div className="text-[11.5px] text-[#64748B]">
                          {b.className || 'Institutional Batch'} · <span className="font-mono">{b.batchId}</span>
                        </div>
                      </div>
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#EEF5FF] text-[#3978D6] text-[12px] font-semibold">
                        {b.studentCount} active {b.studentCount === 1 ? 'student' : 'students'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
