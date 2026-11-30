import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Calculator, FileText, ShieldCheck, AlertTriangle } from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import type { ApplicationStatus, FeeObligation, PaymentApplication } from '../../types/mms';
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
} from '../../components/ui/primitives';
import { useFinanceData } from './useFinanceData';
import { SensitiveAmount } from '../../components/ui/SensitiveAmount';
import { formatBdt, formatMonthYear } from '../../lib/utils';
import { getDhakaDateString } from '../../lib/businessRules';

export function LateFinesPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const [evalDate, setEvalDate] = useState(getDhakaDateString());
  const [filterMode, setFilterMode] = useState<'ALL' | 'WITH_FINE' | 'PROVISIONAL' | 'EXEMPTED'>('ALL');

  const canRead = can('finance.read');
  const canManage = can('fines.manage');
  const query = useFinanceData(canRead);

  const recalcMutation = useMutation({
    mutationFn: () =>
      apiRequest('/late-fines/calculate', {
        method: 'POST',
        body: { evaluationDate: evalDate },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Calculation failed', description: err.message }),
  });

  if (!canRead) return <AccessRestrictedPanel />;

  const data = query.data;
  const studentMap = new Map((data?.students || []).map((s) => [s.studentId, s]));
  const obligations = (data?.obligations || []).filter((o) => {
    if (filterMode === 'WITH_FINE') return o.originalFine > 0 || o.finalFine > 0;
    if (filterMode === 'PROVISIONAL') return o.fineProvisional;
    if (filterMode === 'EXEMPTED') return o.approvedExemption > 0;
    return true;
  });

  return (
    <div>
      <PageHeader
        title="Late Fines Management"
        description="Automated ৳50/day fine calculation: Postpaid 2026 starts on the 11th of the next month (after 1st–10th window); automatically switches from Jan 2027 to the 16th of the billing month (after 5th–15th window)."
        actions={
          canManage && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={evalDate}
                onChange={(e) => setEvalDate(e.target.value)}
                aria-label="Evaluation date"
                className="h-9 px-2.5 text-[13px] bg-white border border-[#E7EBF2] rounded-[8px]"
              />
              <Button size="sm" onClick={() => recalcMutation.mutate()} loading={recalcMutation.isPending}>
                <Calculator className="h-4 w-4" />
                Run Daily Fine Calculation
              </Button>
            </div>
          )
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
        <Card className="p-4">
          <div className="text-[12px] font-medium text-[#64748B]">Original Accrued Fines</div>
          <div className="mt-1.5">
            <SensitiveAmount
              amount={(data?.obligations || []).reduce((s, o) => s + o.originalFine, 0)}
              size="lg"
              label="Original accrued fines"
              className="text-[20px] font-bold text-[#243B64]"
            />
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] font-medium text-[#64748B]">Approved Fine Exemptions</div>
          <div className="mt-1.5">
            <SensitiveAmount
              amount={(data?.obligations || []).reduce((s, o) => s + o.approvedExemption, 0)}
              size="lg"
              label="Approved fine exemptions"
              className="text-[20px] font-bold text-[#15966A]"
            />
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] font-medium text-[#64748B]">Final Net Payable Fines</div>
          <div className="mt-1.5">
            <SensitiveAmount
              amount={(data?.obligations || []).reduce((s, o) => s + Math.max(0, o.finalFine - o.paidFine), 0)}
              size="lg"
              label="Final net payable fines"
              className="text-[20px] font-bold text-[#D94848]"
            />
          </div>
        </Card>
      </div>

      <Card className="p-3.5 mb-5 flex flex-wrap items-center gap-2">
        {(
          [
            ['ALL', 'All Obligations'],
            ['WITH_FINE', 'With Accrued Fines'],
            ['PROVISIONAL', 'Provisional (Pending Review)'],
            ['EXEMPTED', 'Exempted / Adjusted'],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => setFilterMode(val)}
            className={`h-8 px-3 rounded-[8px] text-[12px] font-semibold cursor-pointer ${
              filterMode === val ? 'bg-[#EEF2FF] text-[#4263EB]' : 'text-[#64748B] hover:bg-[#F8FAFC]'
            }`}
          >
            {label}
          </button>
        ))}
      </Card>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <LoadingSkeleton rows={6} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Billing Period</th>
                  <th className="px-4 py-3 text-right">Principal Due</th>
                  <th className="px-4 py-3 text-right">Late Days</th>
                  <th className="px-4 py-3 text-right">Original Fine</th>
                  <th className="px-4 py-3 text-right">Exemption</th>
                  <th className="px-4 py-3 text-right">Final Fine</th>
                  <th className="px-4 py-3">Application</th>
                  <th className="px-4 py-3">Exemption Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {obligations.map((o) => {
                  const st = studentMap.get(o.studentId);
                  return (
                    <tr key={o.obligationId} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <div className="font-mono text-[12px] font-semibold text-[#4263EB]">{o.studentId}</div>
                        <div className="font-medium text-[#172033]">{st?.fullName || o.studentId}</div>
                      </td>
                      <td className="px-4 py-3">{formatMonthYear(o.billingMonth, o.billingYear)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <SensitiveAmount amount={o.outstandingPrincipal} size="sm" label="Principal due" />
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium">{o.chargeableLateDays}d</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <SensitiveAmount amount={o.originalFine} size="sm" label="Original fine" />
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-[#15966A]">
                        {o.approvedExemption > 0 ? (
                          <SensitiveAmount
                            amount={o.approvedExemption}
                            prefix="-"
                            size="sm"
                            label="Approved exemption"
                            className="text-[#15966A]"
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold text-[#D94848]">
                        <div className="inline-flex flex-col items-end">
                          <SensitiveAmount
                            amount={o.finalFine}
                            size="sm"
                            label="Final fine"
                            className="font-bold text-[#D94848]"
                          />
                          {o.fineProvisional && (
                            <span className="block text-[10px] font-semibold text-[#D99020] mt-0.5">Provisional</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3"><StatusBadge status={o.applicationStatus} /></td>
                      <td className="px-4 py-3"><StatusBadge status={o.fineExemptionStatus} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export function FeeApplicationsPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const [submitOpen, setSubmitOpen] = useState(false);
  const [obligationId, setObligationId] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [reason, setReason] = useState('');
  const [reviewTarget, setReviewTarget] = useState<PaymentApplication | null>(null);
  const [reviewStatus, setReviewStatus] = useState<ApplicationStatus>('Under Review');
  const [adminComments, setAdminComments] = useState('');

  const canRead = can('finance.read');
  const canReview = can('applications.review');
  const query = useFinanceData(canRead);

  const submitMutation = useMutation({
    mutationFn: () =>
      apiRequest('/payment-applications', {
        method: 'POST',
        body: { obligationId, referenceNumber: referenceNumber || undefined, reason },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
      setSubmitOpen(false);
      setReason('');
      setReferenceNumber('');
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Submission failed', description: err.message }),
  });

  const reviewMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/payment-applications/${reviewTarget!.applicationId}`, {
        method: 'PATCH',
        body: { reviewStatus, adminComments: adminComments || undefined },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
      setReviewTarget(null);
      setAdminComments('');
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Update failed', description: err.message }),
  });

  if (!canRead) return <AccessRestrictedPanel />;

  const data = query.data;
  const studentMap = new Map((data?.students || []).map((s) => [s.studentId, s.fullName]));
  const unpaidObls = (data?.obligations || []).filter((o) => o.outstandingPrincipal > 0 || o.finalFine > 0);

  return (
    <div>
      <PageHeader
        title="Fee Delay Applications"
        description="Submitting an application marks accrued late fines as Provisional — it NEVER automatically waives fines without formal exemption approval (SRS §10.6)."
        actions={
          canReview && (
            <Button size="sm" onClick={() => setSubmitOpen(true)}>
              <FileText className="h-4 w-4" />
              Record Delay Application
            </Button>
          )
        }
      />

      <div className="mb-5 p-3.5 rounded-[10px] bg-[#FFF6E5] border border-[#F5D08A] flex items-start gap-2.5 text-[13px] text-[#7A4D0B]">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#D99020]" />
        <span>
          Policy Reminder: Recording a guardian payment delay application preserves original fine calculation as{' '}
          <strong>Provisional</strong>. Use the <strong>Fine Exemptions</strong> module to issue formal full or partial
          fine waivers.
        </span>
      </div>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <LoadingSkeleton rows={5} />
        ) : (data?.applications || []).length === 0 ? (
          <EmptyState title="No payment delay applications recorded" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3">Application ID</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Billing Period</th>
                  <th className="px-4 py-3">Submitted Date</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Review Status</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {(data?.applications || []).map((app) => (
                  <tr key={app.applicationId} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono text-[12px] font-semibold text-[#4263EB]">
                      {app.applicationId}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#172033]">
                        {studentMap.get(app.studentId) || app.studentId}
                      </div>
                      <div className="font-mono text-[11px] text-[#64748B]">{app.studentId}</div>
                    </td>
                    <td className="px-4 py-3">{formatMonthYear(app.billingMonth, app.billingYear)}</td>
                    <td className="px-4 py-3">{app.submissionDate}</td>
                    <td className="px-4 py-3 max-w-xs text-[#64748B]">{app.reason}</td>
                    <td className="px-4 py-3"><StatusBadge status={app.reviewStatus} /></td>
                    <td className="px-4 py-3">
                      {canReview && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setReviewTarget(app);
                            setReviewStatus(app.reviewStatus);
                            setAdminComments(app.adminComments || '');
                          }}
                        >
                          Review
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={submitOpen} onClose={() => setSubmitOpen(false)} title="Record Fee Delay Application">
        <div className="space-y-4">
          <Field label="Select Student Obligation" required>
            <select value={obligationId} onChange={(e) => setObligationId(e.target.value)} className={selectClass}>
              <option value="">Choose unpaid/overdue obligation</option>
              {unpaidObls.map((o) => (
                <option key={o.obligationId} value={o.obligationId}>
                  {o.studentId} ({studentMap.get(o.studentId)}) — {formatMonthYear(o.billingMonth, o.billingYear)} (Fine:{' '}
                  {formatBdt(o.finalFine)})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Reference Number (Optional)">
            <input value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} className={inputClass} placeholder="e.g. APP-REF-2026-04" />
          </Field>
          <Field label="Guardian Reason for Delay" required>
            <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={textareaClass} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSubmitOpen(false)}>Cancel</Button>
            <Button
              onClick={() => submitMutation.mutate()}
              loading={submitMutation.isPending}
              disabled={!obligationId || reason.trim().length < 3}
            >
              Submit Application
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(reviewTarget)} onClose={() => setReviewTarget(null)} title="Review Payment Delay Application">
        <div className="space-y-4">
          <Field label="Application Review Status">
            <select
              value={reviewStatus}
              onChange={(e) => setReviewStatus(e.target.value as ApplicationStatus)}
              className={selectClass}
            >
              <option value="Submitted">Submitted</option>
              <option value="Under Review">Under Review</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
            </select>
          </Field>
          <Field label="Administrator Comments">
            <textarea rows={3} value={adminComments} onChange={(e) => setAdminComments(e.target.value)} className={textareaClass} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReviewTarget(null)}>Cancel</Button>
            <Button onClick={() => reviewMutation.mutate()} loading={reviewMutation.isPending}>
              Save Review
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function FineExemptionsPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const [targetObl, setTargetObl] = useState<FeeObligation | null>(null);
  const [decision, setDecision] = useState<'APPROVE_FULL' | 'APPROVE_PARTIAL' | 'REJECT'>('APPROVE_FULL');
  const [exemptionAmount, setExemptionAmount] = useState('');
  const [reason, setReason] = useState('');

  const canRead = can('finance.read');
  const canApprove = can('exemptions.approve');
  const query = useFinanceData(canRead);

  const decideMutation = useMutation({
    mutationFn: () =>
      apiRequest('/fine-exemptions', {
        method: 'POST',
        body: {
          obligationId: targetObl!.obligationId,
          decision,
          exemptionAmount: decision === 'APPROVE_PARTIAL' ? Number(exemptionAmount) : undefined,
          reason,
        },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setTargetObl(null);
      setReason('');
      setExemptionAmount('');
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Exemption failed', description: err.message }),
  });

  if (!canRead) return <AccessRestrictedPanel />;

  const data = query.data;
  const studentMap = new Map((data?.students || []).map((s) => [s.studentId, s.fullName]));
  const eligibleObls = (data?.obligations || []).filter((o) => o.originalFine > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fine Exemptions & Decisions"
        description="Authorize full or partial late fine exemptions while preserving original fine snapshot, exemption amount, and final payable fine separately (SRS §10.7)."
      />

      {/* Eligible Obligations Queue */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E7EBF2]">
          <h2 className="text-[15px] font-semibold text-[#243B64]">Obligations with Accrued Fines</h2>
        </div>
        {query.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : eligibleObls.length === 0 ? (
          <EmptyState title="No obligations with accrued late fines" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3 text-right">Original Fine</th>
                  <th className="px-4 py-3 text-right">Exempted</th>
                  <th className="px-4 py-3 text-right">Final Fine</th>
                  <th className="px-4 py-3">Application</th>
                  <th className="px-4 py-3">Exemption Status</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {eligibleObls.map((o) => (
                  <tr key={o.obligationId} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#172033]">{studentMap.get(o.studentId) || o.studentId}</div>
                      <div className="font-mono text-[11px] text-[#4263EB]">{o.studentId}</div>
                    </td>
                    <td className="px-4 py-3">{formatMonthYear(o.billingMonth, o.billingYear)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <SensitiveAmount amount={o.originalFine} size="sm" label="Original fine" />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#15966A]">
                      <SensitiveAmount
                        amount={o.approvedExemption}
                        size="sm"
                        label="Exempted fine"
                        className="text-[#15966A]"
                      />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold text-[#D94848]">
                      <SensitiveAmount
                        amount={o.finalFine}
                        size="sm"
                        label="Final fine"
                        className="font-bold text-[#D94848]"
                      />
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={o.applicationStatus} /></td>
                    <td className="px-4 py-3"><StatusBadge status={o.fineExemptionStatus} /></td>
                    <td className="px-4 py-3">
                      {canApprove && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setTargetObl(o);
                            setDecision('APPROVE_FULL');
                            setExemptionAmount(String(Math.round(o.originalFine / 2)));
                          }}
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Decide
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Exemption Audit History */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E7EBF2]">
          <h2 className="text-[15px] font-semibold text-[#243B64]">Exemption Decision Audit History</h2>
        </div>
        {(data?.exemptions || []).length === 0 ? (
          <EmptyState title="No exemption decisions recorded yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-right">Original</th>
                  <th className="px-4 py-3 text-right">Exempted</th>
                  <th className="px-4 py-3 text-right">Final Fine</th>
                  <th className="px-4 py-3">Decision By</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {(data?.exemptions || []).map((ex) => (
                  <tr key={ex.exemptionId}>
                    <td className="px-4 py-3">{ex.approvedDate}</td>
                    <td className="px-4 py-3 font-mono text-[#4263EB] font-semibold">{ex.studentId}</td>
                    <td className="px-4 py-3">{ex.exemptionType}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <SensitiveAmount amount={ex.originalFineSnapshot} size="sm" label="Original fine snapshot" />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#15966A]">
                      <SensitiveAmount
                        amount={ex.exemptionAmount}
                        size="sm"
                        label="Exemption amount"
                        className="text-[#15966A]"
                      />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">
                      <SensitiveAmount
                        amount={ex.finalFineAfterExemption}
                        size="sm"
                        label="Final fine after exemption"
                        className="font-semibold text-[#172033]"
                      />
                    </td>
                    <td className="px-4 py-3">{ex.approvedBy}</td>
                    <td className="px-4 py-3"><StatusBadge status={ex.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(targetObl)}
        onClose={() => setTargetObl(null)}
        title={`Fine Exemption Decision — ${targetObl?.studentId || ''}`}
      >
        {targetObl && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] text-[13px] flex justify-between">
              <span>Original Accrued Fine</span>
              <span className="font-bold text-[#243B64] tabular-nums">{formatBdt(targetObl.originalFine)}</span>
            </div>
            <Field label="Administrative Decision" required>
              <select
                value={decision}
                onChange={(e) => setDecision(e.target.value as typeof decision)}
                className={selectClass}
              >
                <option value="APPROVE_FULL">Approve Full Exemption (100%)</option>
                <option value="APPROVE_PARTIAL">Approve Partial Exemption</option>
                <option value="REJECT">Reject Exemption Request</option>
              </select>
            </Field>
            {decision === 'APPROVE_PARTIAL' && (
              <Field label="Partial Exemption Amount (BDT)" required>
                <input
                  type="number"
                  value={exemptionAmount}
                  onChange={(e) => setExemptionAmount(e.target.value)}
                  className={inputClass}
                  min={1}
                  max={targetObl.originalFine}
                />
              </Field>
            )}
            <Field label="Decision Justification (Audited)" required>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className={textareaClass}
                placeholder="Document medical, hardship, or policy rationale..."
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setTargetObl(null)}>Cancel</Button>
              <Button
                onClick={() => decideMutation.mutate()}
                loading={decideMutation.isPending}
                disabled={reason.trim().length < 3}
              >
                Record Decision
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
