import React, { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { BookOpen, CheckCircle2, Layers, Search, Users } from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import type { Batch, Enrollment, EnrollmentMode, Student, Subject } from '../../types/mms';
import {
  Button,
  Field,
  Modal,
  inputClass,
  selectClass,
} from '../../components/ui/primitives';
import { formatBdt } from '../../lib/utils';
import {
  resolveBatchSubjects,
  resolveEnrollmentFeePolicy,
} from '../../lib/subjectRevenue';
import { resolveSubjectClassName } from '../../lib/subjectCatalogHelpers';

interface BulkEnrollmentModalProps {
  open: boolean;
  onClose: () => void;
  batches: Array<Batch & { studentCount: number }>;
  subjects: Subject[];
  students: Student[];
  enrollments: Enrollment[];
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function BulkEnrollmentModal({
  open,
  onClose,
  batches,
  subjects,
  students,
  enrollments,
  onSuccess,
  onError,
}: BulkEnrollmentModalProps) {
  const [batchId, setBatchId] = useState('');
  const [enrollmentMode, setEnrollmentMode] = useState<EnrollmentMode>('COMPLETE_BATCH');
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [customFeeText, setCustomFeeText] = useState('');

  // Multi-student selector state
  const [studentSearch, setStudentSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [hideAlreadyEnrolled, setHideAlreadyEnrolled] = useState(true);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);

  const selectedBatch = useMemo(
    () => batches.find((b) => b.batchId === batchId),
    [batches, batchId]
  );

  const batchSubjects = useMemo(
    () => (selectedBatch ? resolveBatchSubjects({ batch: selectedBatch, subjects }) : []),
    [selectedBatch, subjects]
  );

  const subjectMap = useMemo(
    () => new Map(subjects.map((s) => [s.subjectId, s])),
    [subjects]
  );

  const alreadyEnrolledSet = useMemo(() => {
    if (!batchId) return new Set<string>();
    const set = new Set<string>();
    for (const s of students) {
      if (s.batchIds.includes(batchId)) set.add(s.studentId);
    }
    for (const e of enrollments) {
      if (e.batchId === batchId && e.status === 'Active') set.add(e.studentId);
    }
    return set;
  }, [batchId, students, enrollments]);

  const parsedCustomFee =
    customFeeText.trim() !== '' && Number.isFinite(Number(customFeeText))
      ? Number(customFeeText)
      : undefined;

  const feePolicy = useMemo(() => {
    if (!selectedBatch) return null;
    return resolveEnrollmentFeePolicy({
      enrollmentMode,
      selectedSubjectIds,
      customFeeAmount: parsedCustomFee,
      batch: selectedBatch,
      subjects,
    });
  }, [selectedBatch, enrollmentMode, selectedSubjectIds, parsedCustomFee, subjects]);

  const studentClassOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const s of students) {
      if (s.currentClass?.trim()) unique.add(s.currentClass.trim());
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return students.filter((s) => {
      if (s.status !== 'Active') return false;
      if (hideAlreadyEnrolled && alreadyEnrolledSet.has(s.studentId)) return false;
      if (classFilter !== 'ALL' && s.currentClass !== classFilter) return false;
      if (q) {
        const hit =
          s.studentId.toLowerCase().includes(q) ||
          s.fullName.toLowerCase().includes(q) ||
          s.currentClass.toLowerCase().includes(q) ||
          s.guardianPhone.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [students, hideAlreadyEnrolled, alreadyEnrolledSet, classFilter, studentSearch]);

  const selectableVisibleIds = useMemo(
    () =>
      filteredStudents
        .filter((s) => !alreadyEnrolledSet.has(s.studentId))
        .map((s) => s.studentId),
    [filteredStudents, alreadyEnrolledSet]
  );

  const handleBatchChange = (nextBatchId: string) => {
    setBatchId(nextBatchId);
    setSelectedSubjectIds([]);
    setCustomFeeText('');
    // Drop any selected students who are already active in the new batch
    setSelectedStudentIds((prev) =>
      prev.filter((sid) => {
        const st = students.find((s) => s.studentId === sid);
        return st && !st.batchIds.includes(nextBatchId);
      })
    );
  };

  const toggleSubject = (sid: string) => {
    setSelectedSubjectIds((prev) => {
      const next = prev.includes(sid) ? prev.filter((id) => id !== sid) : [...prev, sid];
      if (next.length < 3) {
        setCustomFeeText('');
      }
      return next;
    });
  };

  const toggleStudent = (sid: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(sid) ? prev.filter((id) => id !== sid) : [...prev, sid]
    );
  };

  const selectAllVisible = () => {
    setSelectedStudentIds((prev) => Array.from(new Set([...prev, ...selectableVisibleIds])));
  };

  const resetAndClose = () => {
    setEnrollmentMode('COMPLETE_BATCH');
    setSelectedStudentIds([]);
    setSelectedSubjectIds([]);
    setCustomFeeText('');
    setStudentSearch('');
    setClassFilter('ALL');
    onClose();
  };

  const enrollMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ enrolled: Enrollment[]; skippedStudentIds: string[] }>('/enrollments/bulk', {
        method: 'POST',
        body: {
          batchId,
          entries: selectedStudentIds.map((sid) => ({
            studentId: sid,
            enrollmentMode,
            subjectIds: enrollmentMode === 'SUBJECT_WISE' ? selectedSubjectIds : undefined,
            customFeeAmount:
              enrollmentMode === 'SUBJECT_WISE' && selectedSubjectIds.length >= 3
                ? parsedCustomFee ?? null
                : null,
          })),
        },
      }),
    onSuccess: (res) => {
      onSuccess(res.message);
      resetAndClose();
    },
    onError: (err: Error) => onError(err.message),
  });

  const canSubmit =
    Boolean(selectedBatch) &&
    selectedStudentIds.length > 0 &&
    (enrollmentMode === 'COMPLETE_BATCH' || selectedSubjectIds.length > 0);

  return (
    <Modal
      open={open}
      onClose={resetAndClose}
      title="Bulk Enroll Students into Batch"
      description="Enroll multiple students at once under Complete Batch pricing or Subject-Wise pricing (1–2 subjects strict per-subject sum, 3+ subjects custom fee allowed)."
      size="xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-[12px] text-[#64748B]">
            <span className="font-semibold text-[#243B64] tabular-nums">
              {selectedStudentIds.length}
            </span>{' '}
            student{selectedStudentIds.length === 1 ? '' : 's'} selected
            {feePolicy && (
              <span className="ml-2 text-[#15966A] font-semibold tabular-nums">
                · {feePolicy.feeRuleLabel}: {formatBdt(feePolicy.grossMonthlyFee)}/mo each
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={resetAndClose}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!canSubmit}
              loading={enrollMutation.isPending}
              onClick={() => enrollMutation.mutate()}
            >
              <Users className="h-3.5 w-3.5" />
              Enroll {selectedStudentIds.length} Student{selectedStudentIds.length === 1 ? '' : 's'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Step 1: Select Target Batch */}
        <Field
          label="1. Select Target Batch"
          required
          helperText="Batch monthly fee applies to Complete Batch enrollments; individual subject fees apply to Subject-Wise enrollments."
        >
          <select
            aria-label="Bulk target batch"
            value={batchId}
            onChange={(e) => handleBatchChange(e.target.value)}
            className={selectClass}
          >
            <option value="">Choose a batch...</option>
            {batches.map((b) => {
              const subCount = (b.subjectConfigs?.length || b.subjectIds?.length || 0);
              return (
                <option key={b.batchId} value={b.batchId}>
                  {b.name} ({b.className}) — Batch Fee {formatBdt(b.monthlyFee)}/mo · {subCount} subject{subCount === 1 ? '' : 's'}
                </option>
              );
            })}
          </select>
        </Field>

        {/* Step 2: Enrollment & Fee Policy */}
        {selectedBatch && (
          <div className="space-y-3">
            <div className="text-[12px] font-semibold text-[#243B64]">
              2. Choose Enrollment &amp; Fee Policy
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setEnrollmentMode('COMPLETE_BATCH');
                  setCustomFeeText('');
                }}
                className={`p-3 rounded-[10px] border text-left transition-colors cursor-pointer ${
                  enrollmentMode === 'COMPLETE_BATCH'
                    ? 'bg-[#EEF2FF]/70 border-[#4263EB] text-[#172033]'
                    : 'bg-white border-[#E7EBF2] text-[#64748B] hover:bg-[#F8FAFC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#243B64]">
                    <Layers className="h-4 w-4 text-[#4263EB]" />
                    Complete Batch
                  </span>
                  <span className="text-[13px] font-bold text-[#15966A] tabular-nums">
                    {formatBdt(selectedBatch.monthlyFee)}/mo
                  </span>
                </div>
                <p className="text-[11px] text-[#64748B] mt-1">
                  All {batchSubjects.length} batch subject{batchSubjects.length === 1 ? '' : 's'} included at the fixed batch fee.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setEnrollmentMode('SUBJECT_WISE')}
                className={`p-3 rounded-[10px] border text-left transition-colors cursor-pointer ${
                  enrollmentMode === 'SUBJECT_WISE'
                    ? 'bg-[#EEF2FF]/70 border-[#4263EB] text-[#172033]'
                    : 'bg-white border-[#E7EBF2] text-[#64748B] hover:bg-[#F8FAFC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#243B64]">
                    <BookOpen className="h-4 w-4 text-[#4263EB]" />
                    Subject-Wise
                  </span>
                  <span className="text-[11px] font-semibold text-[#4263EB]">
                    1–2 strict · 3+ custom
                  </span>
                </div>
                <p className="text-[11px] text-[#64748B] mt-1">
                  1–2 subjects pay exact per-subject fees. Selecting 3+ subjects unlocks a custom package fee.
                </p>
              </button>
            </div>

            {enrollmentMode === 'SUBJECT_WISE' && (
              <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] space-y-3">
                {batchSubjects.length === 0 ? (
                  <p className="text-[12px] text-[#D94848]">
                    This batch has no subjects configured yet. Edit the batch in the Batches page to attach subjects with per-subject fees first.
                  </p>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold text-[#243B64]">
                        Select Subjects ({selectedSubjectIds.length} / {batchSubjects.length} selected)
                      </span>
                      <span className="text-[11px] text-[#64748B]">
                        Pick 1–2 for strict per-subject sum, or 3+ to unlock custom fee
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {batchSubjects.map((sub) => {
                        const checked = selectedSubjectIds.includes(sub.subjectId);
                        const fullSub = subjectMap.get(sub.subjectId);
                        return (
                          <label
                            key={sub.subjectId}
                            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] border text-[12px] cursor-pointer transition-colors ${
                              checked
                                ? 'bg-white border-[#4263EB] text-[#172033] shadow-xs'
                                : 'bg-white/70 border-[#E7EBF2] text-[#64748B] hover:bg-white'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleSubject(sub.subjectId)}
                              />
                              <span className="truncate">
                                <span className="font-semibold block truncate">{sub.subjectName}</span>
                                <span className="font-mono text-[10px] text-[#64748B]">
                                  {sub.subjectCode}
                                  {fullSub ? ` · ${resolveSubjectClassName(fullSub)}` : ''}
                                </span>
                              </span>
                            </span>
                            <span className="font-semibold text-[#243B64] tabular-nums shrink-0">
                              {formatBdt(sub.monthlyFee)}
                            </span>
                          </label>
                        );
                      })}
                    </div>

                    {/* Dynamic 1–2 Strict vs 3+ Custom Fee Policy Bar */}
                    {feePolicy && selectedSubjectIds.length > 0 && (
                      <div className="p-3 rounded-[8px] bg-white border border-[#E7EBF2] space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                          <span className="font-semibold text-[#243B64] flex items-center gap-1.5">
                            <CheckCircle2 className="h-4 w-4 text-[#15966A]" />
                            {feePolicy.feeRuleLabel}
                          </span>
                          <span className="font-bold text-[#15966A] text-[14px] tabular-nums">
                            {formatBdt(feePolicy.grossMonthlyFee)}/mo
                          </span>
                        </div>

                        {feePolicy.customFeeAllowed ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E7EBF2] items-end">
                            <Field
                              label="Custom Package Fee (Optional — 3+ Subjects Unlocked)"
                              helperText={`Leave blank to charge subject sum (${formatBdt(feePolicy.subjectSum)}/mo).`}
                            >
                              <input
                                type="number"
                                min={0}
                                aria-label="Custom Package Fee for 3+ Subjects"
                                value={customFeeText}
                                onChange={(e) => setCustomFeeText(e.target.value)}
                                className={inputClass}
                                placeholder={`Auto sum (${feePolicy.subjectSum})`}
                              />
                            </Field>
                            <p className="text-[11px] text-[#64748B] pb-2">
                              Any custom fee set for 3+ subjects is distributed proportionally across all selected subjects for 66% teacher shares.
                            </p>
                          </div>
                        ) : (
                          <p className="text-[11px] text-[#64748B]">
                            Standard policy: 1 or 2 subjects strictly follow per-subject fees (
                            {feePolicy.takenSubjects.map((s) => formatBdt(s.monthlyFee)).join(' + ')} ={' '}
                            <strong className="text-[#172033]">{formatBdt(feePolicy.subjectSum)}</strong>). Select 3 or more subjects to set a custom package fee.
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* Step 3: Multi-Select Students */}
        <div className="space-y-2.5 pt-2 border-t border-[#E7EBF2]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-[#243B64]">
              3. Select Students to Enroll ({selectedStudentIds.length} selected)
            </span>
            <div className="flex items-center gap-3 text-[12px]">
              <label className="inline-flex items-center gap-1.5 text-[#64748B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideAlreadyEnrolled}
                  onChange={(e) => setHideAlreadyEnrolled(e.target.checked)}
                />
                Hide already in batch
              </label>
              <button
                type="button"
                onClick={selectAllVisible}
                disabled={selectableVisibleIds.length === 0}
                className="font-semibold text-[#4263EB] hover:underline disabled:opacity-40 cursor-pointer"
              >
                Select All ({selectableVisibleIds.length})
              </button>
              {selectedStudentIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedStudentIds([])}
                  className="font-semibold text-[#64748B] hover:text-[#172033] cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="relative sm:col-span-2">
              <Search className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                aria-label="Search students to enroll"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search student ID, name, class, or guardian phone..."
                className={`${inputClass} pl-9`}
              />
            </div>
            <select
              aria-label="Filter students by class"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className={selectClass}
            >
              <option value="ALL">All Classes</option>
              {studentClassOptions.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          </div>

          <div className="border border-[#E7EBF2] rounded-[10px] max-h-56 overflow-y-auto divide-y divide-[#E7EBF2] bg-white">
            {filteredStudents.length === 0 ? (
              <div className="p-4 text-center text-[13px] text-[#64748B]">
                No eligible active students match your current filter.
              </div>
            ) : (
              filteredStudents.map((s) => {
                const alreadyIn = alreadyEnrolledSet.has(s.studentId);
                const checked = selectedStudentIds.includes(s.studentId);
                return (
                  <label
                    key={s.studentId}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-[13px] transition-colors ${
                      alreadyIn
                        ? 'bg-[#F8FAFC] text-[#94A3B8] cursor-not-allowed'
                        : checked
                          ? 'bg-[#EEF2FF]/60 cursor-pointer'
                          : 'hover:bg-[#F8FAFC] cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        disabled={alreadyIn}
                        checked={checked}
                        onChange={() => !alreadyIn && toggleStudent(s.studentId)}
                      />
                      <span className="font-mono text-[12px] font-semibold text-[#4263EB] shrink-0">
                        {s.studentId}
                      </span>
                      <span className="font-semibold text-[#172033] truncate">{s.fullName}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-[12px]">
                      <span className="px-2 py-0.5 rounded-[6px] bg-[#F1F5F9] text-[#243B64] font-medium">
                        {s.currentClass}
                      </span>
                      {alreadyIn && (
                        <span className="text-[11px] font-semibold text-[#B45309]">
                          Already enrolled
                        </span>
                      )}
                    </div>
                  </label>
                );
              })
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
