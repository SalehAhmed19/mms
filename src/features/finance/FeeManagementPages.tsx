import React, { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  RefreshCw,
  CreditCard,
  RotateCcw,
  Download,
  FilePlus2,
  CheckCircle2,
  Receipt,
  Pencil,
  Trash2,
  Search,
  GripVertical,
} from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import { useDragReorder } from '../../hooks/useDragReorder';
import type {
  FeeObligation,
  FeeStructure,
  FeeType,
  Payment,
  PaymentMethod,
  StudentPaymentRequest,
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
  StatusBadge,
  inputClass,
  selectClass,
  textareaClass,
} from '../../components/ui/primitives';
import { ReceiptPreviewModal } from '../../components/ui/ReceiptPreviewModal';
import { SensitiveAmount } from '../../components/ui/SensitiveAmount';
import {
  buildStudentPaymentReceipt,
  type InstitutionalReceiptData,
} from '../../lib/receiptBuilder';
import { downloadReceiptPdf } from '../../lib/receiptPdf';
import { useFinanceData, type FinanceOverviewPayload } from './useFinanceData';
import { exportToCsv, formatBdt, formatDateTimeDhaka, formatMonthYear } from '../../lib/utils';
import {
  calculateNetMonthlyFee,
  computeObligationFeeAdjustment,
  getActiveBillingPolicySummary,
  getDhakaDateString,
  resolveBillingSchedule,
} from '../../lib/businessRules';

export function FeeManagementPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'structures' | 'studentFees' | 'discounts' | 'ledger'>('structures');
  const [studentSearch, setStudentSearch] = useState('');

  // Create / Edit Fee Structure modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStructure, setEditingStructure] = useState<FeeStructure | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FeeStructure | null>(null);
  const [name, setName] = useState('');
  const [feeType, setFeeType] = useState<FeeType>('BATCH_BASED');
  const [scope, setScope] = useState<'STUDENT' | 'BATCH' | 'SUBJECT' | 'COURSE' | 'SESSION'>('BATCH');
  const [amount, setAmount] = useState('2500');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'Active' | 'Inactive'>('Active');

  // Edit Student Monthly Fee modal state
  const [editStudentTarget, setEditStudentTarget] = useState<FinanceOverviewPayload['students'][number] | null>(null);
  const [studentFeeOverride, setStudentFeeOverride] = useState('');
  const [studentDiscountType, setStudentDiscountType] = useState<'NONE' | 'FIXED' | 'PERCENTAGE'>('NONE');
  const [studentDiscountValue, setStudentDiscountValue] = useState('0');
  const [studentWaiver, setStudentWaiver] = useState('0');
  const [studentScholarship, setStudentScholarship] = useState('');

  const canRead = can('finance.read');
  const canWrite = can('finance.write');
  const canEditStudentFee = can('finance.write') && can('students.write');
  const query = useFinanceData(canRead);

  const openCreateModal = () => {
    setEditingStructure(null);
    setName('');
    setFeeType('BATCH_BASED');
    setScope('BATCH');
    setAmount('2500');
    setDescription('');
    setStatus('Active');
    setModalOpen(true);
  };

  const openEditModal = (fs: FeeStructure) => {
    setEditingStructure(fs);
    setName(fs.name);
    setFeeType(fs.feeType);
    setScope(fs.scope);
    setAmount(String(fs.amount));
    setDescription(fs.description || '');
    setStatus(fs.status);
    setModalOpen(true);
  };

  const openEditStudentFee = (st: FinanceOverviewPayload['students'][number]) => {
    setEditStudentTarget(st);
    setStudentFeeOverride(st.monthlyFeeOverride != null ? String(st.monthlyFeeOverride) : '');
    setStudentDiscountType(st.discountType || 'NONE');
    setStudentDiscountValue(String(st.discountValue || 0));
    setStudentWaiver(String(st.waiverAmount || 0));
    setStudentScholarship(st.scholarshipInfo || '');
  };

  const saveStructureMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        feeType,
        scope,
        amount: Number(amount),
        description: description.trim() || undefined,
        status,
      };
      if (editingStructure) {
        return apiRequest(`/fee-structures/${editingStructure.feeStructureId}`, {
          method: 'PATCH',
          body: payload,
        });
      }
      return apiRequest('/fee-structures', {
        method: 'POST',
        body: payload,
      });
    },
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
      setModalOpen(false);
      setEditingStructure(null);
      setName('');
      setDescription('');
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Save failed', description: err.message }),
  });

  const deleteStructureMutation = useMutation({
    mutationFn: (feeStructureId: string) =>
      apiRequest(`/fee-structures/${feeStructureId}`, { method: 'DELETE' }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
      setDeleteTarget(null);
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Delete failed', description: err.message }),
  });

  const updateStudentFeeMutation = useMutation({
    mutationFn: () => {
      if (!editStudentTarget) throw new Error('No student selected');
      const trimmedOverride = studentFeeOverride.trim();
      return apiRequest(`/students/${editStudentTarget.studentId}`, {
        method: 'PATCH',
        body: {
          monthlyFeeOverride: trimmedOverride === '' ? null : Number(trimmedOverride),
          discountType: studentDiscountType,
          discountValue: studentDiscountType === 'NONE' ? 0 : Number(studentDiscountValue || 0),
          waiverAmount: Number(studentWaiver || 0),
          scholarshipInfo: studentScholarship.trim() || undefined,
        },
      });
    },
    onSuccess: () => {
      notify({
        variant: 'success',
        title: `Student monthly fee updated for ${editStudentTarget?.studentId}`,
      });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
      queryClient.invalidateQueries({ queryKey: ['students'] });
      if (editStudentTarget) {
        queryClient.invalidateQueries({ queryKey: ['student-detail', editStudentTarget.studentId] });
      }
      setEditStudentTarget(null);
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Fee update failed', description: err.message }),
  });

  const reorderStructuresMutation = useMutation({
    mutationFn: (orderedIds: string[]) =>
      apiRequest('/finance/fee-structures/reorder', { method: 'POST', body: { orderedIds } }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Fee structure order updated' });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
    },
    onError: (err: Error) => {
      structureDrag.resetOptimistic();
      notify({ variant: 'error', title: 'Reorder failed', description: err.message });
    },
  });

  const structureDrag = useDragReorder({
    items: query.data?.feeStructures || [],
    getId: (fs) => fs.feeStructureId,
    enabled: canWrite && !reorderStructuresMutation.isPending,
    onCommit: (orderedIds) => reorderStructuresMutation.mutate(orderedIds),
  });

  if (!canRead) return <AccessRestrictedPanel />;

  const data = query.data;
  const studentMap = new Map((data?.students || []).map((s) => [s.studentId, s.fullName]));
  const batchMap = new Map((data?.batches || []).map((b) => [b.batchId, b]));

  const filteredStudents = (data?.students || []).filter((s) => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.studentId.toLowerCase().includes(q) ||
      s.fullName.toLowerCase().includes(q) ||
      s.currentClass.toLowerCase().includes(q)
    );
  });

  const editStudentBatchFee = editStudentTarget
    ? (editStudentTarget.batchIds.map((bid) => batchMap.get(bid)).find(Boolean)?.monthlyFee ?? 1500)
    : 1500;
  const previewBaseFee =
    studentFeeOverride.trim() !== '' && Number.isFinite(Number(studentFeeOverride))
      ? Number(studentFeeOverride)
      : editStudentBatchFee;
  const studentFeePreview = calculateNetMonthlyFee({
    originalFee: previewBaseFee,
    discountType: studentDiscountType,
    discountValue: studentDiscountType === 'NONE' ? 0 : Number(studentDiscountValue || 0),
    waiverAmount: Number(studentWaiver || 0),
  });

  return (
    <div>
      <PageHeader
        title="Fee Management & Student Ledger"
        description="Configure and edit BDT fee structures, customize student monthly fees/discounts, and inspect immutable double-entry ledger records."
        actions={
          canWrite && (
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              New Fee Structure
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-2 mb-5">
        {(['structures', 'studentFees', 'discounts', 'ledger'] as const).map((tKey) => (
          <button
            key={tKey}
            type="button"
            onClick={() => setTab(tKey)}
            className={`h-9 px-4 rounded-[8px] text-[13px] font-semibold cursor-pointer transition-colors ${
              tab === tKey
                ? 'bg-[#4263EB] text-white'
                : 'bg-white border border-[#E7EBF2] text-[#64748B] hover:text-[#172033]'
            }`}
          >
            {tKey === 'structures'
              ? `Fee Structures (${data?.feeStructures.length || 0})`
              : tKey === 'studentFees'
                ? `Student Monthly Fees (${data?.students.length || 0})`
                : tKey === 'discounts'
                  ? `Discounts & Waivers (${data?.discounts.length || 0})`
                  : `Immutable Financial Ledger (${data?.ledger.length || 0})`}
          </button>
        ))}
      </div>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <LoadingSkeleton rows={6} />
        ) : tab === 'structures' ? (
          (data?.feeStructures || []).length === 0 ? (
            <EmptyState
              title="No fee structures configured"
              description="Create your first fee structure to define standard institutional tuition rates."
              action={
                canWrite && (
                  <Button size="sm" onClick={openCreateModal}>
                    <Plus className="h-4 w-4" />
                    New Fee Structure
                  </Button>
                )
              }
            />
          ) : (
            <div className="overflow-x-auto">
              {canWrite && structureDrag.orderedItems.length > 1 && (
                <div className="px-4 py-2 bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] text-[#64748B] flex items-center gap-2">
                  <GripVertical className="h-3.5 w-3.5 text-[#4263EB] shrink-0" />
                  <span>Drag any fee structure row to rearrange its serial order.</span>
                </div>
              )}
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                    {canWrite && <th className="w-9 pl-3 pr-1 py-3" aria-label="Drag handle" />}
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Structure Name</th>
                    <th className="px-4 py-3">Billing Model</th>
                    <th className="px-4 py-3">Scope</th>
                    <th className="px-4 py-3 text-right">Amount (BDT)</th>
                    <th className="px-4 py-3">Status</th>
                    {canWrite && <th className="px-4 py-3">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EBF2]">
                  {structureDrag.orderedItems.map((fs) => {
                    const isDragging = structureDrag.isDragging(fs.feeStructureId);
                    const isOver = structureDrag.isDragOver(fs.feeStructureId);
                    return (
                      <tr
                        key={fs.feeStructureId}
                        data-structure-id={fs.feeStructureId}
                        {...structureDrag.getDragProps(fs.feeStructureId)}
                        className={`transition-colors ${
                          isDragging
                            ? 'opacity-45 bg-[#EEF2FF]/60'
                            : isOver
                              ? 'bg-[#EEF2FF]/80 shadow-[inset_0_2px_0_0_#4263EB]'
                              : 'hover:bg-[#F8FAFC]'
                        }`}
                      >
                        {canWrite && (
                          <td className="w-9 pl-3 pr-1 py-3 align-middle text-[#94A3B8] hover:text-[#4263EB] cursor-grab active:cursor-grabbing">
                            <GripVertical className="h-4 w-4" aria-label={`Drag to reorder ${fs.name}`} />
                          </td>
                        )}
                        <td className="px-4 py-3 font-mono font-semibold text-[#4263EB] whitespace-nowrap">
                          {fs.feeStructureId}
                        </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#172033]">{fs.name}</div>
                        {fs.description && <div className="text-[12px] text-[#64748B]">{fs.description}</div>}
                      </td>
                      <td className="px-4 py-3">{fs.feeType.replace(/_/g, ' ')}</td>
                      <td className="px-4 py-3">{fs.scope}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold">
                        <SensitiveAmount
                          amount={fs.amount}
                          size="sm"
                          label={`${fs.name} fee amount`}
                          className="font-semibold text-[#172033]"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={fs.status} />
                      </td>
                      {canWrite && (
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openEditModal(fs)}
                              aria-label={`Edit fee structure ${fs.feeStructureId}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setDeleteTarget(fs)}
                              aria-label={`Delete fee structure ${fs.feeStructureId}`}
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
          )
        ) : tab === 'studentFees' ? (
          <div>
            <div className="p-4 border-b border-[#E7EBF2] flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Search student ID, name, or class..."
                  className={`${inputClass} pl-9`}
                />
              </div>
              <p className="text-[12px] text-[#64748B]">
                Edit individual student monthly fees, custom overrides, discounts, and waivers.
              </p>
            </div>
            {filteredStudents.length === 0 ? (
              <EmptyState title="No matching students found" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Batch Default</th>
                      <th className="px-4 py-3 text-right">Custom Override</th>
                      <th className="px-4 py-3 text-right">Discount / Waiver</th>
                      <th className="px-4 py-3 text-right">Net Monthly Fee</th>
                      <th className="px-4 py-3">Status</th>
                      {canEditStudentFee && <th className="px-4 py-3">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7EBF2]">
                    {filteredStudents.map((st) => {
                      const primaryBatch = st.batchIds.map((bid) => batchMap.get(bid)).find(Boolean);
                      const batchDefault = primaryBatch?.monthlyFee ?? 1500;
                      const originalFee = st.monthlyFeeOverride ?? batchDefault;
                      const calc = calculateNetMonthlyFee({
                        originalFee,
                        discountType: st.discountType,
                        discountValue: st.discountValue,
                        waiverAmount: st.waiverAmount,
                      });
                      return (
                        <tr key={st.studentId} className="hover:bg-[#F8FAFC]">
                          <td className="px-4 py-3">
                            <div className="font-mono text-[12px] font-semibold text-[#4263EB]">{st.studentId}</div>
                            <div className="font-semibold text-[#172033]">{st.fullName}</div>
                            <div className="text-[12px] text-[#64748B]">
                              {st.currentClass}
                              {primaryBatch ? ` · ${primaryBatch.name}` : ''}
                            </div>
                          </td>
                          <td className="px-4 py-3 tabular-nums text-[#64748B]">
                            <SensitiveAmount
                              amount={batchDefault}
                              size="sm"
                              label={`${st.fullName} batch default fee`}
                              className="text-[#64748B]"
                            />
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {st.monthlyFeeOverride != null ? (
                              <SensitiveAmount
                                amount={st.monthlyFeeOverride}
                                size="sm"
                                label={`${st.fullName} custom monthly fee`}
                                className="font-semibold text-[#4263EB]"
                              />
                            ) : (
                              <span className="text-[12px] text-[#94A3B8]">Batch Default</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-[#64748B]">
                            {calc.discountAmount > 0 || calc.waiverAmount > 0 ? (
                              <SensitiveAmount
                                amount={calc.discountAmount + calc.waiverAmount}
                                prefix="-"
                                size="sm"
                                label={`${st.fullName} discount and waiver`}
                                className="text-[#64748B]"
                              />
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-bold text-[#15966A]">
                            <SensitiveAmount
                              amount={calc.netPrincipal}
                              size="sm"
                              label={`${st.fullName} net monthly fee`}
                              className="font-bold text-[#15966A]"
                            />
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge status={st.status} />
                          </td>
                          {canEditStudentFee && (
                            <td className="px-4 py-3">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openEditStudentFee(st)}
                                aria-label={`Edit monthly fee for ${st.studentId}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Edit Fee
                              </Button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : tab === 'discounts' ? (
          <div className="overflow-x-auto">
            {(data?.discounts || []).length === 0 ? (
              <EmptyState title="No discount records yet" />
            ) : (
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Value</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3">Approved By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EBF2]">
                  {(data?.discounts || []).map((d) => (
                    <tr key={d.discountId}>
                      <td className="px-4 py-3">
                        <span className="font-mono font-semibold text-[#4263EB] mr-2">{d.studentId}</span>
                        <span>{studentMap.get(d.studentId) || ''}</span>
                      </td>
                      <td className="px-4 py-3">{d.discountType.replace(/_/g, ' ')}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold">
                        {d.discountType === 'PERCENTAGE' ? (
                          `${d.discountValue}%`
                        ) : (
                          <SensitiveAmount
                            amount={d.discountValue}
                            size="sm"
                            label="Discount amount"
                            className="font-semibold text-[#172033]"
                          />
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#64748B]">{d.reason}</td>
                      <td className="px-4 py-3">{d.approvedBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3">Timestamp (Dhaka)</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Entry Type</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Debit</th>
                  <th className="px-4 py-3 text-right">Credit</th>
                  <th className="px-4 py-3 text-right">Closing Bal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {(data?.ledger || []).slice(0, 60).map((entry) => (
                  <tr key={entry.ledgerId} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 text-[12px] text-[#64748B] whitespace-nowrap">
                      {formatDateTimeDhaka(entry.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px] font-semibold text-[#4263EB]">
                      {entry.studentId}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={entry.entryType.replace(/_/g, ' ')} /></td>
                    <td className="px-4 py-3 text-[#172033]">{entry.description}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#D94848]">
                      {entry.debit > 0 ? (
                        <SensitiveAmount
                          amount={entry.debit}
                          size="sm"
                          label="Ledger debit"
                          className="text-[#D94848]"
                        />
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#15966A]">
                      {entry.credit > 0 ? (
                        <SensitiveAmount
                          amount={entry.credit}
                          size="sm"
                          label="Ledger credit"
                          className="text-[#15966A]"
                        />
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">
                      <SensitiveAmount
                        amount={entry.closingBalance}
                        size="sm"
                        label="Closing balance"
                        className="font-semibold text-[#172033]"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Create / Edit Fee Structure Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingStructure(null);
        }}
        title={
          editingStructure
            ? `Edit Fee Structure — ${editingStructure.feeStructureId}`
            : 'Create Fee Structure'
        }
        description={
          editingStructure
            ? 'Update fee model, scope, tuition amount, or active status. Historical ledger records remain intact.'
            : 'Define an institutional BDT fee template for batches, courses, subjects, or students.'
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setModalOpen(false);
                setEditingStructure(null);
              }}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => saveStructureMutation.mutate()}
              loading={saveStructureMutation.isPending}
              disabled={!name.trim() || Number(amount) < 0}
            >
              {editingStructure ? 'Save Changes' : 'Create Structure'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label="Structure Name" required>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
              placeholder="e.g. HSC Regular Monthly Tuition"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Fee Type">
              <select value={feeType} onChange={(e) => setFeeType(e.target.value as FeeType)} className={selectClass}>
                <option value="BATCH_BASED">Batch-Based</option>
                <option value="FLAT_MONTHLY">Flat Monthly</option>
                <option value="PER_SUBJECT">Per Subject</option>
                <option value="COURSE_BASED">Course-Based</option>
                <option value="CUSTOM">Custom</option>
                <option value="ONE_TIME">One-Time</option>
              </select>
            </Field>
            <Field label="Scope">
              <select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)} className={selectClass}>
                <option value="BATCH">Batch</option>
                <option value="COURSE">Course</option>
                <option value="SUBJECT">Subject</option>
                <option value="STUDENT">Student</option>
                <option value="SESSION">Session</option>
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (BDT)" required>
              <input
                type="number"
                min={0}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Status">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'Active' | 'Inactive')}
                className={selectClass}
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </Field>
          </div>
          <Field label="Description">
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={inputClass}
              placeholder="Optional billing description"
            />
          </Field>
        </div>
      </Modal>

      {/* Delete Fee Structure Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete Fee Structure — ${deleteTarget?.feeStructureId || ''}`}
        description="This removes the fee template without affecting previously generated bills or payment receipts."
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deleteStructureMutation.isPending}
              onClick={() => deleteTarget && deleteStructureMutation.mutate(deleteTarget.feeStructureId)}
            >
              Delete Fee Structure
            </Button>
          </div>
        }
      >
        <p className="text-[13px] text-[#172033]">
          Are you sure you want to delete <strong>{deleteTarget?.name}</strong> (
          {deleteTarget ? formatBdt(deleteTarget.amount) : ''})?
        </p>
      </Modal>

      {/* Edit Student Monthly Fee Modal */}
      <Modal
        open={Boolean(editStudentTarget)}
        onClose={() => setEditStudentTarget(null)}
        title={`Edit Monthly Fee — ${editStudentTarget?.fullName || ''}`}
        description={`Adjust custom monthly fee override, discount, or waiver for ${editStudentTarget?.studentId || ''}. Applies to future monthly billing cycles.`}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditStudentTarget(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => updateStudentFeeMutation.mutate()}
              loading={updateStudentFeeMutation.isPending}
            >
              Save Student Fee
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] grid grid-cols-3 gap-3 text-[13px]">
            <div>
              <div className="text-[#64748B] text-[12px]">Base Fee</div>
              <div className="font-semibold text-[#172033] tabular-nums">{formatBdt(previewBaseFee)}</div>
            </div>
            <div>
              <div className="text-[#64748B] text-[12px]">Discount + Waiver</div>
              <div className="font-semibold text-[#D99020] tabular-nums">
                -{formatBdt(studentFeePreview.discountAmount + studentFeePreview.waiverAmount)}
              </div>
            </div>
            <div>
              <div className="text-[#64748B] text-[12px]">Net Monthly Fee</div>
              <div className="font-bold text-[#15966A] tabular-nums">{formatBdt(studentFeePreview.netPrincipal)}</div>
            </div>
          </div>

          <Field
            label="Custom Monthly Fee Override (BDT)"
            helperText={`Leave blank to use batch default (${formatBdt(editStudentBatchFee)}).`}
          >
            <input
              type="number"
              min={0}
              value={studentFeeOverride}
              onChange={(e) => setStudentFeeOverride(e.target.value)}
              placeholder={`Batch default (${editStudentBatchFee})`}
              className={inputClass}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Discount Type">
              <select
                value={studentDiscountType}
                onChange={(e) => setStudentDiscountType(e.target.value as 'NONE' | 'FIXED' | 'PERCENTAGE')}
                className={selectClass}
              >
                <option value="NONE">None</option>
                <option value="FIXED">Fixed Amount (৳)</option>
                <option value="PERCENTAGE">Percentage (%)</option>
              </select>
            </Field>
            <Field label={studentDiscountType === 'PERCENTAGE' ? 'Discount (%)' : 'Discount (BDT)'}>
              <input
                type="number"
                min={0}
                max={studentDiscountType === 'PERCENTAGE' ? 100 : undefined}
                disabled={studentDiscountType === 'NONE'}
                value={studentDiscountValue}
                onChange={(e) => setStudentDiscountValue(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Waiver Amount (BDT)">
              <input
                type="number"
                min={0}
                value={studentWaiver}
                onChange={(e) => setStudentWaiver(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Scholarship / Fee Note">
              <input
                value={studentScholarship}
                onChange={(e) => setStudentScholarship(e.target.value)}
                placeholder="Optional note"
                className={inputClass}
              />
            </Field>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function MonthlyObligationsPage() {
  const { user, can, notify } = useAuth();
  const queryClient = useQueryClient();
  const today = getDhakaDateString();
  const [genOpen, setGenOpen] = useState(false);
  const [genMonth, setGenMonth] = useState(Number(today.slice(5, 7)));
  const [genYear, setGenYear] = useState(Number(today.slice(0, 4)));
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [payTarget, setPayTarget] = useState<FeeObligation | null>(null);
  const [principalPaid, setPrincipalPaid] = useState('');
  const [finePaid, setFinePaid] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [paymentDate, setPaymentDate] = useState(today);
  const [referenceNo, setReferenceNo] = useState('');
  const [autoReceipt, setAutoReceipt] = useState<InstitutionalReceiptData | null>(null);
  const [editOblTarget, setEditOblTarget] = useState<FeeObligation | null>(null);
  const [editPrincipal, setEditPrincipal] = useState('0');
  const [editDiscount, setEditDiscount] = useState('0');
  const [editWaiver, setEditWaiver] = useState('0');
  const [editReason, setEditReason] = useState('');
  const [deleteOblTarget, setDeleteOblTarget] = useState<FeeObligation | null>(null);
  const [deletePeriodOpen, setDeletePeriodOpen] = useState(false);
  const [delPeriodMonth, setDelPeriodMonth] = useState(Number(today.slice(5, 7)));
  const [delPeriodYear, setDelPeriodYear] = useState(Number(today.slice(0, 4)));
  const [delIncludePaid, setDelIncludePaid] = useState(false);

  const canRead = can('finance.read');
  const canWrite = can('finance.write');
  const canCollect = can('payments.collect');
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const query = useFinanceData(canRead);

  const generateMutation = useMutation({
    mutationFn: () =>
      apiRequest('/monthly-fees/generate', {
        method: 'POST',
        body: { billingMonth: genMonth, billingYear: genYear },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setGenOpen(false);
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Generation failed', description: err.message }),
  });

  const payMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ payment: Payment; obligation: FeeObligation }>('/payments', {
        method: 'POST',
        body: {
          obligationId: payTarget!.obligationId,
          principalPaid: Number(principalPaid || 0),
          finePaid: Number(finePaid || 0),
          paymentDate,
          paymentMethod,
          referenceNo: referenceNo || undefined,
          idempotencyKey: `pay-${payTarget!.obligationId}-${Date.now()}`,
        },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      if (res.data?.payment) {
        const studentInfo = (query.data?.students || []).find(
          (s) => s.studentId === res.data!.payment.studentId
        );
        const batchInfo = (query.data?.batches || []).find(
          (b) => b.batchId === (res.data!.payment.batchId || res.data!.obligation?.batchId)
        );
        setAutoReceipt(
          buildStudentPaymentReceipt({
            payment: res.data.payment,
            obligation: res.data.obligation,
            student: studentInfo,
            batchName: batchInfo?.name,
          })
        );
      }
      setPayTarget(null);
      setReferenceNo('');
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Payment failed', description: err.message }),
  });

  const editObligationMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ obligation: FeeObligation }>(`/obligations/${editOblTarget!.obligationId}`, {
        method: 'PATCH',
        body: {
          principalAmount: Number(editPrincipal || 0),
          discountAmount: Number(editDiscount || 0),
          waiverAmount: Number(editWaiver || 0),
          reason: editReason.trim(),
        },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setEditOblTarget(null);
      setEditReason('');
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Fee adjustment failed', description: err.message }),
  });

  const deleteObligationMutation = useMutation({
    mutationFn: (obligationId: string) =>
      apiRequest(`/obligations/${obligationId}`, {
        method: 'DELETE',
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Obligation deleted' });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary-shell'] });
      setDeleteOblTarget(null);
    },
    onError: (err: Error) =>
      notify({ variant: 'error', title: 'Delete failed', description: err.message }),
  });

  const deletePeriodMutation = useMutation({
    mutationFn: () =>
      apiRequest('/obligations/delete-period', {
        method: 'POST',
        body: {
          billingMonth: delPeriodMonth,
          billingYear: delPeriodYear,
          includePaid: delIncludePaid,
        },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Period obligations deleted' });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary-shell'] });
      setDeletePeriodOpen(false);
    },
    onError: (err: Error) =>
      notify({ variant: 'error', title: 'Period delete failed', description: err.message }),
  });

  if (!canRead) return <AccessRestrictedPanel />;

  const data = query.data;
  const studentMap = new Map((data?.students || []).map((s) => [s.studentId, s]));
  const obligations = (data?.obligations || []).filter(
    (o) => statusFilter === 'ALL' || o.paymentStatus === statusFilter
  );

  const openQuickPay = (o: FeeObligation) => {
    setPayTarget(o);
    setPrincipalPaid(String(o.outstandingPrincipal));
    setFinePaid(String(Math.max(0, o.finalFine - o.paidFine)));
    setPaymentDate(today);
  };

  const openEditObligation = (o: FeeObligation) => {
    setEditOblTarget(o);
    setEditPrincipal(String(o.principalAmount));
    setEditDiscount(String(o.discountAmount));
    setEditWaiver(String(o.waiverAmount));
    setEditReason('');
  };

  const oblAdjustPreview = editOblTarget
    ? computeObligationFeeAdjustment({
        previousNetPrincipal: editOblTarget.netPrincipal,
        paidPrincipal: editOblTarget.paidPrincipal,
        principalAmount: Number(editPrincipal || 0),
        discountAmount: Number(editDiscount || 0),
        waiverAmount: Number(editWaiver || 0),
      })
    : null;

  const periodMatchingObls = (data?.obligations || []).filter(
    (o) => o.billingMonth === delPeriodMonth && o.billingYear === delPeriodYear
  );
  const periodDeletableCount = periodMatchingObls.filter(
    (o) => delIncludePaid || (o.paymentStatus !== 'Paid' && o.paidPrincipal === 0 && o.paidFine === 0)
  ).length;
  const periodSkippedPaidCount = periodMatchingObls.length - periodDeletableCount;

  return (
    <div>
      <PageHeader
        title="Monthly Fee Obligations"
        description={getActiveBillingPolicySummary().fullPolicyBannerEn}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isSuperAdmin && (
              <Button
                size="sm"
                variant="outline"
                className="text-[#D94848] border-[#FECACA] hover:bg-[#FEF2F2]"
                onClick={() => {
                  setDelIncludePaid(false);
                  setDeletePeriodOpen(true);
                }}
              >
                <Trash2 className="h-4 w-4" />
                Delete Period
              </Button>
            )}
            {canWrite && (
              <Button size="sm" onClick={() => setGenOpen(true)}>
                <FilePlus2 className="h-4 w-4" />
                Generate Monthly Obligations
              </Button>
            )}
          </div>
        }
      />

      <Card className="p-4 mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {['ALL', 'Unpaid', 'Partial', 'Overdue', 'Paid', 'Waived'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`h-8 px-3 rounded-[8px] text-[12px] font-semibold cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#EEF2FF] text-[#4263EB]'
                  : 'text-[#64748B] hover:bg-[#F8FAFC]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <div className="text-[12px] text-[#64748B]">
          Showing <strong>{obligations.length}</strong> obligation records
        </div>
      </Card>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <LoadingSkeleton rows={6} />
        ) : obligations.length === 0 ? (
          <EmptyState title="No monthly obligations found" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[11.5px] uppercase text-[#64748B]">
                  <th className="px-3 py-3">Student</th>
                  <th className="px-3 py-3">Period / Window</th>
                  <th className="px-3 py-3 text-right">Net Principal</th>
                  <th className="px-3 py-3 text-right">Paid</th>
                  <th className="px-3 py-3 text-right">Principal Due</th>
                  <th className="px-3 py-3 text-right">Final Fine</th>
                  <th className="px-3 py-3 text-right">Total Due</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {obligations.map((o) => {
                  const st = studentMap.get(o.studentId);
                  return (
                    <tr key={o.obligationId} className="hover:bg-[#F8FAFC]">
                      <td className="px-3 py-3">
                        <div className="font-mono text-[12px] font-semibold text-[#4263EB]">{o.studentId}</div>
                        <div className="font-medium text-[#172033]">{st?.fullName || o.studentId}</div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="font-medium text-[#172033]">{formatMonthYear(o.billingMonth, o.billingYear)}</div>
                        <div className="text-[11px] text-[#64748B] tabular-nums">
                          {resolveBillingSchedule(o.billingYear, o.billingMonth).windowLabelEn}
                        </div>
                        <div className="text-[10px] text-[#94A3B8] tabular-nums">
                          Due: {o.dueDate}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <SensitiveAmount amount={o.netPrincipal} size="sm" label="Net principal" />
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-[#15966A]">
                        <SensitiveAmount
                          amount={o.paidPrincipal}
                          size="sm"
                          label="Paid principal"
                          className="text-[#15966A]"
                        />
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums font-medium">
                        <SensitiveAmount
                          amount={o.outstandingPrincipal}
                          size="sm"
                          label="Principal due"
                          className="font-medium text-[#172033]"
                        />
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-[#D99020]">
                        <div className="inline-flex flex-col items-end">
                          <SensitiveAmount
                            amount={o.finalFine}
                            size="sm"
                            label="Final fine"
                            className="text-[#D99020]"
                          />
                          {o.fineProvisional && <span className="block text-[10px] mt-0.5">Provisional</span>}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums font-bold text-[#D94848]">
                        <SensitiveAmount
                          amount={o.totalOutstanding}
                          size="sm"
                          label="Total due"
                          className="font-bold text-[#D94848]"
                        />
                      </td>
                      <td className="px-3 py-3"><StatusBadge status={o.paymentStatus} /></td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {canCollect && o.totalOutstanding > 0 ? (
                            <Button size="sm" variant="secondary" onClick={() => openQuickPay(o)}>
                              <CreditCard className="h-3.5 w-3.5" />
                              Collect
                            </Button>
                          ) : (
                            <span className="text-[12px] text-[#15966A] inline-flex items-center gap-1 mr-1">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Cleared
                            </span>
                          )}
                          {canWrite && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="px-2"
                              title="Edit fee obligation"
                              onClick={() => openEditObligation(o)}
                              aria-label={`Edit fee for ${o.obligationId}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {isSuperAdmin && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="px-2 text-[#D94848] border-[#FECACA] hover:bg-[#FEF2F2]"
                              title="Delete fee obligation"
                              onClick={() => setDeleteOblTarget(o)}
                              aria-label={`Delete obligation ${o.obligationId}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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

      {/* Generate Monthly Obligations Modal */}
      <Modal
        open={genOpen}
        onClose={() => setGenOpen(false)}
        title="Generate Monthly Fee Obligations"
        description="Idempotent generator: automatically skips students who already have an obligation for the chosen period."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Billing Month" required>
              <select
                value={genMonth}
                onChange={(e) => setGenMonth(Number(e.target.value))}
                className={selectClass}
              >
                {Array.from({ length: 12 }).map((_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {formatMonthYear(i + 1, genYear).split(' ')[0]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Billing Year" required>
              <input
                type="number"
                value={genYear}
                onChange={(e) => setGenYear(Number(e.target.value))}
                className={inputClass}
              />
            </Field>
          </div>
          {(() => {
            const preview = resolveBillingSchedule(genYear, genMonth);
            const isPostpaid = preview.mode === 'POSTPAID_NEXT_MONTH';
            return (
              <div
                className={`p-3 rounded-[8px] border text-[12px] space-y-1 ${
                  isPostpaid
                    ? 'bg-[#EEF2FF] border-[#C7D2FE] text-[#243B64]'
                    : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                }`}
              >
                <div className="font-semibold">
                  {isPostpaid
                    ? 'Postpaid Schedule (2026 Policy — পোস্ট-পেইড)'
                    : 'Automatic Same-Month Schedule (2027+ Academic Year)'}
                </div>
                <div className="tabular-nums">
                  Payment Window: <strong>{preview.paymentWindowStart}</strong> to{' '}
                  <strong>{preview.dueDate}</strong> ({preview.windowLabelBn})
                </div>
                <div className="tabular-nums opacity-90">
                  Late Fine Starts: <strong>{preview.firstLateDate}</strong> at ৳50/day
                </div>
              </div>
            );
          })()}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setGenOpen(false)}>Cancel</Button>
            <Button onClick={() => generateMutation.mutate()} loading={generateMutation.isPending}>
              <RefreshCw className="h-4 w-4" />
              Run Generator
            </Button>
          </div>
        </div>
      </Modal>

      {/* Collect Payment Modal */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={`Collect Payment — ${payTarget?.studentId || ''}`}
        description="Partial payment is allowed, but late fines continue until full monthly principal is paid (SRS §10.4)."
      >
        {payTarget && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] text-[13px]">
              <div>
                <div className="text-[#64748B]">Outstanding Principal</div>
                <div className="font-bold text-[#172033] tabular-nums">{formatBdt(payTarget.outstandingPrincipal)}</div>
              </div>
              <div>
                <div className="text-[#64748B]">Payable Late Fine</div>
                <div className="font-bold text-[#D99020] tabular-nums">
                  {formatBdt(Math.max(0, payTarget.finalFine - payTarget.paidFine))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Principal Payment (BDT)" required>
                <input
                  type="number"
                  value={principalPaid}
                  onChange={(e) => setPrincipalPaid(e.target.value)}
                  className={inputClass}
                  min={0}
                  max={payTarget.outstandingPrincipal}
                />
              </Field>
              <Field label="Fine Payment (BDT)">
                <input
                  type="number"
                  value={finePaid}
                  onChange={(e) => setFinePaid(e.target.value)}
                  className={inputClass}
                  min={0}
                  max={Math.max(0, payTarget.finalFine - payTarget.paidFine)}
                />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Payment Date (Asia/Dhaka)" required>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Payment Method" required>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className={selectClass}
                >
                  <option value="Cash">Cash</option>
                  <option value="Mobile Financial Services">Mobile Financial Services (bKash/Nagad)</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Other">Other</option>
                </select>
              </Field>
            </div>

            <Field label="Transaction / Receipt Reference">
              <input
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                className={inputClass}
                placeholder="Optional receipt or TrxID"
              />
            </Field>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E7EBF2]">
              <Button variant="outline" onClick={() => setPayTarget(null)}>Cancel</Button>
              <Button onClick={() => payMutation.mutate()} loading={payMutation.isPending}>
                Confirm Payment ({formatBdt(Number(principalPaid || 0) + Number(finePaid || 0))})
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Monthly Fee Obligation Modal */}
      <Modal
        open={Boolean(editOblTarget)}
        onClose={() => setEditOblTarget(null)}
        title={`Edit Monthly Fee — ${editOblTarget?.obligationId || ''}`}
        description={
          editOblTarget
            ? `${editOblTarget.studentId} · ${formatMonthYear(editOblTarget.billingMonth, editOblTarget.billingYear)} · An audited ADJUSTMENT entry is recorded automatically.`
            : undefined
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditOblTarget(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              loading={editObligationMutation.isPending}
              disabled={!oblAdjustPreview?.valid || editReason.trim().length < 3}
              onClick={() => editObligationMutation.mutate()}
            >
              Save Fee Adjustment
            </Button>
          </div>
        }
      >
        {editOblTarget && oblAdjustPreview && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3 p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] text-[13px]">
              <div>
                <div className="text-[12px] text-[#64748B]">Already Paid</div>
                <div className="font-semibold text-[#15966A] tabular-nums">
                  {formatBdt(editOblTarget.paidPrincipal)}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[#64748B]">New Net Principal</div>
                <div className="font-bold text-[#172033] tabular-nums">
                  {formatBdt(oblAdjustPreview.netPrincipal)}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[#64748B]">New Principal Due</div>
                <div className="font-bold text-[#4263EB] tabular-nums">
                  {formatBdt(Math.max(0, oblAdjustPreview.netPrincipal - editOblTarget.paidPrincipal))}
                </div>
              </div>
            </div>

            {!oblAdjustPreview.valid && (
              <div className="p-3 rounded-[8px] bg-[#FFF0F0] border border-[#FECACA] text-[12px] text-[#D94848]">
                {oblAdjustPreview.error}
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <Field label="Principal (BDT)" required>
                <input
                  type="number"
                  min={0}
                  value={editPrincipal}
                  onChange={(e) => setEditPrincipal(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Discount (BDT)">
                <input
                  type="number"
                  min={0}
                  value={editDiscount}
                  onChange={(e) => setEditDiscount(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Waiver (BDT)">
                <input
                  type="number"
                  min={0}
                  value={editWaiver}
                  onChange={(e) => setEditWaiver(e.target.value)}
                  className={inputClass}
                />
              </Field>
            </div>

            <Field label="Adjustment Reason" required helperText="Logged in the immutable financial ledger & audit log.">
              <input
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="e.g. Approved sibling discount or batch transfer correction"
                className={inputClass}
              />
            </Field>
          </div>
        )}
      </Modal>

      {/* Delete Single Obligation Confirmation Modal */}
      <Modal
        open={Boolean(deleteOblTarget)}
        onClose={() => setDeleteOblTarget(null)}
        title={`Delete Monthly Obligation — ${deleteOblTarget?.obligationId || ''}`}
        description="Super Admin cleanup action: permanently removes this obligation and any linked payments, fines, delay applications, or exemptions."
        size="sm"
      >
        {deleteOblTarget && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-[10px] bg-[#FEF2F2] border border-[#FECACA] text-[12.5px] text-[#991B1B] space-y-1">
              <div className="font-semibold">
                {studentMap.get(deleteOblTarget.studentId)?.fullName || deleteOblTarget.studentId} (
                <span className="font-mono">{deleteOblTarget.studentId}</span>)
              </div>
              <div>
                Period: <strong>{formatMonthYear(deleteOblTarget.billingMonth, deleteOblTarget.billingYear)}</strong> ·
                Status: <strong>{deleteOblTarget.paymentStatus}</strong>
              </div>
              {(deleteOblTarget.paidPrincipal > 0 || deleteOblTarget.paidFine > 0) && (
                <div className="pt-1 font-semibold">
                  Warning: Linked paid receipts ({formatBdt(deleteOblTarget.paidPrincipal + deleteOblTarget.paidFine)}) and
                  ledger/charity entries will also be removed cleanly.
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setDeleteOblTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={deleteObligationMutation.isPending}
                onClick={() => deleteObligationMutation.mutate(deleteOblTarget.obligationId)}
              >
                <Trash2 className="h-4 w-4" />
                Confirm Delete
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Entire Billing Period Confirmation Modal */}
      <Modal
        open={deletePeriodOpen}
        onClose={() => setDeletePeriodOpen(false)}
        title="Delete Monthly Obligations by Period"
        description="Bulk-remove accidentally generated or test monthly obligations for a selected billing month and year."
        size="sm"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Billing Month" required>
              <select
                value={delPeriodMonth}
                onChange={(e) => setDelPeriodMonth(Number(e.target.value))}
                className={selectClass}
              >
                {Array.from({ length: 12 }).map((_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {formatMonthYear(i + 1, delPeriodYear).split(' ')[0]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Billing Year" required>
              <input
                type="number"
                value={delPeriodYear}
                onChange={(e) => setDelPeriodYear(Number(e.target.value))}
                className={inputClass}
              />
            </Field>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E7EBF2] text-[12.5px] text-[#334155] cursor-pointer">
            <input
              type="checkbox"
              checked={delIncludePaid}
              onChange={(e) => setDelIncludePaid(e.target.checked)}
              className="mt-0.5 rounded border-[#CBD5E1]"
            />
            <span>
              Also delete obligations that already have payments recorded (cascades linked receipts &amp; ledger entries).
            </span>
          </label>

          <div className="p-3 rounded-[8px] bg-[#FEF2F2] border border-[#FECACA] text-[12.5px] text-[#991B1B] space-y-1">
            <div>
              Matching records for <strong>{formatMonthYear(delPeriodMonth, delPeriodYear)}</strong>:{' '}
              <strong>{periodMatchingObls.length}</strong>
            </div>
            <div>
              Will be deleted: <strong>{periodDeletableCount}</strong>
              {periodSkippedPaidCount > 0 && (
                <span> · Skipped (Paid/Partially Paid): <strong>{periodSkippedPaidCount}</strong></span>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeletePeriodOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deletePeriodMutation.isPending}
              disabled={periodDeletableCount === 0}
              onClick={() => deletePeriodMutation.mutate()}
            >
              <Trash2 className="h-4 w-4" />
              Delete {periodDeletableCount} Obligation{periodDeletableCount === 1 ? '' : 's'}
            </Button>
          </div>
        </div>
      </Modal>

      <ReceiptPreviewModal
        receipt={autoReceipt}
        onClose={() => setAutoReceipt(null)}
        autoGenerated
      />
    </div>
  );
}

export function PaymentsPage() {
  const { user, can, notify } = useAuth();
  const queryClient = useQueryClient();
  const [reverseTarget, setReverseTarget] = useState<Payment | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [deletePayTarget, setDeletePayTarget] = useState<Payment | null>(null);
  const [deleteReqTarget, setDeleteReqTarget] = useState<StudentPaymentRequest | null>(null);
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [selectedReceipt, setSelectedReceipt] = useState<InstitutionalReceiptData | null>(null);

  const canRead = can('finance.read');
  const canCollect = can('payments.collect');
  const canReverse = can('payments.reverse');
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const query = useFinanceData(canRead);

  const reviewStudentPaymentMutation = useMutation({
    mutationFn: ({ requestId, decision }: { requestId: string; decision: 'APPROVE' | 'REJECT' }) =>
      apiRequest(`/finance/student-payment-requests/${requestId}`, {
        method: 'PATCH',
        body: { decision },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Student payment request reviewed' });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) =>
      notify({ variant: 'error', title: 'Review failed', description: err.message }),
  });

  const reverseMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/payments/${reverseTarget!.paymentId}/reverse`, {
        method: 'POST',
        body: { reason: reverseReason },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setReverseTarget(null);
      setReverseReason('');
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Reversal failed', description: err.message }),
  });

  const deletePaymentMutation = useMutation({
    mutationFn: (paymentId: string) =>
      apiRequest(`/payments/${paymentId}`, {
        method: 'DELETE',
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Payment deleted' });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary-shell'] });
      setDeletePayTarget(null);
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Delete failed', description: err.message }),
  });

  const deletePaymentRequestMutation = useMutation({
    mutationFn: (requestId: string) =>
      apiRequest(`/finance/student-payment-requests/${requestId}`, {
        method: 'DELETE',
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Submission deleted' });
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setDeleteReqTarget(null);
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Delete failed', description: err.message }),
  });

  const payments = useMemo(
    () =>
      (query.data?.payments || []).filter(
        (p) => methodFilter === 'ALL' || p.paymentMethod === methodFilter
      ),
    [query.data, methodFilter]
  );

  const studentPaymentRequests = query.data?.studentPaymentRequests || [];
  const pendingStudentRequests = studentPaymentRequests.filter((r) => r.status === 'Pending');

  if (!canRead) return <AccessRestrictedPanel />;

  const studentMap = new Map((query.data?.students || []).map((s) => [s.studentId, s]));
  const batchMap = new Map((query.data?.batches || []).map((b) => [b.batchId, b.name]));
  const obligationMap = new Map((query.data?.obligations || []).map((o) => [o.obligationId, o]));

  const buildReceiptForPayment = (p: Payment) =>
    buildStudentPaymentReceipt({
      payment: p,
      obligation: obligationMap.get(p.obligationId),
      student: studentMap.get(p.studentId),
      batchName: p.batchId ? batchMap.get(p.batchId) : undefined,
    });

  return (
    <div>
      <PageHeader
        title="Payment Transactions"
        description="Complete receipt history with principal/fine breakdown, automatic 66:33:1 revenue allocation, downloadable PDF receipts, and traceable reversals."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              exportToCsv(
                'mentorium-payments',
                payments.map((p) => ({
                  PaymentID: p.paymentId,
                  ReceiptNo: p.receiptNumber || `RCP-${p.paymentId}`,
                  Date: p.paymentDate,
                  StudentID: p.studentId,
                  StudentName: studentMap.get(p.studentId)?.fullName || '',
                  PrincipalBDT: p.principalPaid,
                  FineBDT: p.finePaid,
                  TotalBDT: p.totalAmount,
                  Method: p.paymentMethod,
                  Reference: p.referenceNo || '',
                  Status: p.status,
                }))
              )
            }
          >
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
        }
      />

      {studentPaymentRequests.length > 0 && (
        <Card className="overflow-hidden mb-5">
          <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E7EBF2] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold text-[#243B64]">
                Student Portal Online Payment Submissions
              </h2>
              <p className="text-[12px] text-[#64748B]">
                Verify bKash / Nagad / Rocket / Bank TrxIDs submitted by students. Approving automatically records the payment, splits 66:33:1 revenue, and issues a receipt.
              </p>
            </div>
            <span className="text-[12px] font-semibold text-[#D99020] tabular-nums">
              {pendingStudentRequests.length} Pending Review
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-white border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-2.5">Request</th>
                  <th className="px-4 py-2.5">Student &amp; Month</th>
                  <th className="px-4 py-2.5">Channel &amp; TrxID</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="px-4 py-2.5">Status</th>
                  {(canCollect || isSuperAdmin) && <th className="px-4 py-2.5">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {studentPaymentRequests.map((req) => (
                  <tr key={req.requestId} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono font-semibold text-[#4263EB]">{req.requestId}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#172033]">
                        {studentMap.get(req.studentId)?.fullName || req.studentId}
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        <span className="font-mono">{req.studentId}</span> ·{' '}
                        {formatMonthYear(req.billingMonth, req.billingYear)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#172033]">
                        {req.providerName || req.paymentMethod} ·{' '}
                        <span className="font-mono text-[#243B64]">{req.transactionId}</span>
                      </div>
                      {req.senderAccount && (
                        <div className="text-[11px] text-[#64748B]">From: {req.senderAccount}</div>
                      )}
                      {req.note && <div className="text-[11px] text-[#64748B]">{req.note}</div>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">
                      <SensitiveAmount amount={req.amount} size="sm" label={`Payment request ${req.requestId}`} />
                      {req.finePortion > 0 && (
                        <div className="text-[11px] text-[#D99020]">Incl. fine ৳{req.finePortion}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={req.status} />
                    </td>
                    {(canCollect || isSuperAdmin) && (
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {canCollect && req.status === 'Pending' ? (
                            <>
                              <Button
                                size="sm"
                                loading={reviewStudentPaymentMutation.isPending}
                                onClick={() =>
                                  reviewStudentPaymentMutation.mutate({
                                    requestId: req.requestId,
                                    decision: 'APPROVE',
                                  })
                                }
                              >
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                loading={reviewStudentPaymentMutation.isPending}
                                onClick={() =>
                                  reviewStudentPaymentMutation.mutate({
                                    requestId: req.requestId,
                                    decision: 'REJECT',
                                  })
                                }
                              >
                                Reject
                              </Button>
                            </>
                          ) : (
                            <span className="text-[12px] text-[#64748B]">
                              {req.paymentId ? `Receipt ${req.paymentId}` : req.reviewedBy || 'Reviewed'}
                            </span>
                          )}
                          {isSuperAdmin && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-[#D94848] border-[#FECACA] hover:bg-[#FEF2F2]"
                              aria-label={`Delete payment request ${req.requestId}`}
                              onClick={() => setDeleteReqTarget(req)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card className="p-4 mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {['ALL', 'Cash', 'Mobile Financial Services', 'Bank Transfer', 'Other'].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMethodFilter(m)}
              className={`h-8 px-3 rounded-[8px] text-[12px] font-semibold cursor-pointer ${
                methodFilter === m ? 'bg-[#EEF2FF] text-[#4263EB]' : 'text-[#64748B] hover:bg-[#F8FAFC]'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
        <div className="text-[13px] font-semibold text-[#15966A] tabular-nums inline-flex items-center gap-1.5">
          <span>Total Completed:</span>
          <SensitiveAmount
            amount={payments.filter((p) => p.status === 'Completed').reduce((s, p) => s + p.totalAmount, 0)}
            size="sm"
            label="Total completed payments"
            className="font-semibold text-[#15966A]"
          />
        </div>
      </Card>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <LoadingSkeleton rows={6} />
        ) : payments.length === 0 ? (
          <EmptyState title="No payments found" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3">Receipt ID</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Method & Ref</th>
                  <th className="px-4 py-3 text-right">Principal</th>
                  <th className="px-4 py-3 text-right">Fine</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {payments.map((p) => (
                  <tr key={p.paymentId} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono font-semibold text-[#4263EB]">{p.paymentId}</td>
                    <td className="px-4 py-3">{p.paymentDate}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#172033]">
                        {studentMap.get(p.studentId)?.fullName || p.studentId}
                      </div>
                      <div className="font-mono text-[11px] text-[#64748B]">{p.studentId}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{p.paymentMethod}</div>
                      {p.referenceNo && <div className="font-mono text-[11px] text-[#64748B]">{p.referenceNo}</div>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <SensitiveAmount amount={p.principalPaid} size="sm" label="Principal paid" />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#D99020]">
                      <SensitiveAmount
                        amount={p.finePaid}
                        size="sm"
                        label="Fine paid"
                        className="text-[#D99020]"
                      />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold">
                      <SensitiveAmount
                        amount={p.totalAmount}
                        size="sm"
                        label="Total payment amount"
                        className="font-bold text-[#172033]"
                      />
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setSelectedReceipt(buildReceiptForPayment(p))}
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          Receipt
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          title="Download PDF Receipt"
                          onClick={() => {
                            const fileName = downloadReceiptPdf(buildReceiptForPayment(p));
                            notify({ variant: 'success', title: 'Receipt PDF downloaded', description: fileName });
                          }}
                        >
                          <Download className="h-3.5 w-3.5" />
                          PDF
                        </Button>
                        {canReverse && p.status === 'Completed' && (
                          <Button variant="outline" size="sm" onClick={() => setReverseTarget(p)}>
                            <RotateCcw className="h-3.5 w-3.5 text-[#D94848]" />
                            Reverse
                          </Button>
                        )}
                        {isSuperAdmin && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-[#D94848] border-[#FECACA] hover:bg-[#FEF2F2]"
                            aria-label={`Delete payment ${p.paymentId}`}
                            onClick={() => setDeletePayTarget(p)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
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

      <Modal
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title={`Reverse Payment ${reverseTarget?.paymentId || ''}`}
        description="Reversals never delete financial history. A traceable reversing ledger, revenue allocation, and charity entry will be posted."
      >
        <div className="space-y-4">
          <Field label="Reason for Reversal" required>
            <textarea
              rows={3}
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              className={textareaClass}
              placeholder="Explain why this payment is being reversed (min 3 characters)"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReverseTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => reverseMutation.mutate()}
              loading={reverseMutation.isPending}
              disabled={reverseReason.trim().length < 3}
            >
              Confirm Reversal
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(deletePayTarget)}
        onClose={() => setDeletePayTarget(null)}
        title={`Delete Payment Record ${deletePayTarget?.paymentId || ''}`}
        description="Super Admin cleanup action: permanently removes this payment, its 66:33:1 revenue allocation, charity/ledger entries, and recalculates the student's obligation balance."
        size="sm"
      >
        {deletePayTarget && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-[10px] bg-[#FEF2F2] border border-[#FECACA] text-[12.5px] text-[#991B1B] space-y-1">
              <div className="font-semibold">
                {studentMap.get(deletePayTarget.studentId)?.fullName || deletePayTarget.studentId} (
                <span className="font-mono">{deletePayTarget.studentId}</span>)
              </div>
              <div>
                Amount: <strong>{formatBdt(deletePayTarget.totalAmount)}</strong> · Date: {deletePayTarget.paymentDate}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setDeletePayTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={deletePaymentMutation.isPending}
                onClick={() => deletePaymentMutation.mutate(deletePayTarget.paymentId)}
              >
                <Trash2 className="h-4 w-4" />
                Delete Payment
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(deleteReqTarget)}
        onClose={() => setDeleteReqTarget(null)}
        title={`Delete Student Payment Submission ${deleteReqTarget?.requestId || ''}`}
        description="Permanently removes this submitted online payment request record."
        size="sm"
      >
        {deleteReqTarget && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-[10px] bg-[#FEF2F2] border border-[#FECACA] text-[12.5px] text-[#991B1B] space-y-1">
              <div className="font-semibold">
                {studentMap.get(deleteReqTarget.studentId)?.fullName || deleteReqTarget.studentId} · TrxID:{' '}
                <span className="font-mono">{deleteReqTarget.transactionId}</span>
              </div>
              <div>
                Amount: <strong>{formatBdt(deleteReqTarget.amount)}</strong> · Status: {deleteReqTarget.status}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setDeleteReqTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={deletePaymentRequestMutation.isPending}
                onClick={() => deletePaymentRequestMutation.mutate(deleteReqTarget.requestId)}
              >
                <Trash2 className="h-4 w-4" />
                Delete Submission
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ReceiptPreviewModal
        receipt={selectedReceipt}
        onClose={() => setSelectedReceipt(null)}
      />
    </div>
  );
}
