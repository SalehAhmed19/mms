import React, { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Layers, Plus, Sparkles } from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import type { Subject } from '../../types/mms';
import {
  Button,
  Field,
  Modal,
  inputClass,
} from '../../components/ui/primitives';
import {
  COMMON_CLASS_OPTIONS,
  COMMON_SUBJECT_PRESETS,
  buildBulkSubjectDrafts,
  suggestSubjectCategory,
} from '../../lib/subjectCatalogHelpers';

interface BulkSubjectsModalProps {
  open: boolean;
  onClose: () => void;
  existingSubjects: Subject[];
  onCreated: (message: string) => void;
  onError: (message: string) => void;
}

type BulkMode = 'BY_CLASS' | 'ACROSS_CLASSES';

export function BulkSubjectsModal({
  open,
  onClose,
  existingSubjects,
  onCreated,
  onError,
}: BulkSubjectsModalProps) {
  const [mode, setMode] = useState<BulkMode>('BY_CLASS');

  // Mode 1: One class -> multiple subjects
  const [targetClass, setTargetClass] = useState('Class 8');
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([
    'Mathematics',
    'Science',
    'English',
  ]);
  const [customSubjectInput, setCustomSubjectInput] = useState('');

  // Mode 2: One subject -> multiple classes
  const [targetSubject, setTargetSubject] = useState('Mathematics');
  const [selectedClasses, setSelectedClasses] = useState<string[]>([
    'Class 6',
    'Class 7',
    'Class 8',
    'Class 9',
    'Class 10 (SSC)',
  ]);
  const [customClassInput, setCustomClassInput] = useState('');

  // Shared defaults + per-row overrides keyed by draft.key
  const [defaultFee, setDefaultFee] = useState('500');
  const [codeOverrides, setCodeOverrides] = useState<Record<string, string>>({});
  const [feeOverrides, setFeeOverrides] = useState<Record<string, string>>({});

  const existingCodes = useMemo(
    () => existingSubjects.map((s) => s.code.trim().toUpperCase()),
    [existingSubjects]
  );
  const existingCodeSet = useMemo(() => new Set(existingCodes), [existingCodes]);

  const baseDrafts = useMemo(
    () =>
      buildBulkSubjectDrafts({
        mode,
        className: targetClass,
        selectedClasses,
        subjectName: targetSubject,
        selectedSubjects,
        category: suggestSubjectCategory(targetSubject, 'General'),
        defaultSubjectFee: Number(defaultFee) || 0,
        existingCodes,
      }),
    [mode, targetClass, selectedClasses, targetSubject, selectedSubjects, defaultFee, existingCodes]
  );

  // Merge user inline edits to code/fee and recompute duplicate status
  const resolvedDrafts = useMemo(() => {
    const seenDraftCodes = new Set<string>();
    return baseDrafts.map((d) => {
      const effectiveCode = (codeOverrides[d.key] !== undefined ? codeOverrides[d.key] : d.code)
        .trim()
        .toUpperCase();
      const rawFee = feeOverrides[d.key] !== undefined ? feeOverrides[d.key] : String(d.defaultSubjectFee);
      const effectiveFee = Number(rawFee);
      const duplicateInCatalog = existingCodeSet.has(effectiveCode);
      const duplicateInBatch = Boolean(effectiveCode) && seenDraftCodes.has(effectiveCode);
      if (effectiveCode) seenDraftCodes.add(effectiveCode);

      return {
        ...d,
        code: effectiveCode,
        feeText: rawFee,
        defaultSubjectFee: Number.isFinite(effectiveFee) && effectiveFee >= 0 ? effectiveFee : 0,
        alreadyExists: duplicateInCatalog || duplicateInBatch,
        duplicateReason: duplicateInCatalog
          ? 'Exists in catalog'
          : duplicateInBatch
            ? 'Duplicate code in batch'
            : undefined,
      };
    });
  }, [baseDrafts, codeOverrides, feeOverrides, existingCodeSet]);

  const creatableDrafts = useMemo(
    () => resolvedDrafts.filter((d) => !d.alreadyExists && d.code.length >= 2 && d.name.length >= 2),
    [resolvedDrafts]
  );

  const bulkMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ created: Subject[]; skippedCodes: string[] }>('/subjects/bulk', {
        method: 'POST',
        body: {
          subjects: creatableDrafts.map((d) => ({
            code: d.code,
            name: d.name,
            className: d.className,
            academicLevels: [d.className],
            category: d.category,
            defaultSubjectFee: d.defaultSubjectFee,
            status: 'Active',
          })),
        },
      }),
    onSuccess: (res) => {
      onCreated(res.message);
      setCodeOverrides({});
      setFeeOverrides({});
      onClose();
    },
    onError: (err: Error) => onError(err.message),
  });

  const toggleSubject = (name: string) => {
    setSelectedSubjects((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]
    );
  };

  const toggleClass = (cls: string) => {
    setSelectedClasses((prev) =>
      prev.includes(cls) ? prev.filter((item) => item !== cls) : [...prev, cls]
    );
  };

  const addCustomSubject = () => {
    const clean = customSubjectInput.trim();
    if (!clean) return;
    if (!selectedSubjects.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setSelectedSubjects((prev) => [...prev, clean]);
    }
    setCustomSubjectInput('');
  };

  const addCustomClass = () => {
    const clean = customClassInput.trim();
    if (!clean) return;
    if (!selectedClasses.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setSelectedClasses((prev) => [...prev, clean]);
    }
    setCustomClassInput('');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Quick Add Subjects by Class"
      description="Create common subjects (Math, Science, English, etc.) with automatic class-specific codes without re-typing names."
      size="xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-[12px] text-[#64748B]">
            Ready to create:{' '}
            <span className="font-semibold text-[#243B64] tabular-nums">
              {creatableDrafts.length}
            </span>{' '}
            subject{creatableDrafts.length === 1 ? '' : 's'}
            {resolvedDrafts.length - creatableDrafts.length > 0 && (
              <span className="text-[#D99020] ml-1.5">
                ({resolvedDrafts.length - creatableDrafts.length} skipped as existing)
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={creatableDrafts.length === 0}
              loading={bulkMutation.isPending}
              onClick={() => bulkMutation.mutate()}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Create {creatableDrafts.length} Subject{creatableDrafts.length === 1 ? '' : 's'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Mode Switcher */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2]">
          <button
            type="button"
            onClick={() => setMode('BY_CLASS')}
            className={`px-3 py-2 rounded-[8px] text-[13px] font-semibold transition-colors text-left flex items-center gap-2 cursor-pointer ${
              mode === 'BY_CLASS'
                ? 'bg-white text-[#4263EB] shadow-sm border border-[#E7EBF2]'
                : 'text-[#64748B] hover:text-[#172033]'
            }`}
          >
            <Layers className="h-4 w-4 shrink-0" />
            <div>
              <div>Subjects for a Class</div>
              <div className="text-[11px] font-normal text-[#64748B]">
                e.g. Class 8 → Math, Science, English
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMode('ACROSS_CLASSES')}
            className={`px-3 py-2 rounded-[8px] text-[13px] font-semibold transition-colors text-left flex items-center gap-2 cursor-pointer ${
              mode === 'ACROSS_CLASSES'
                ? 'bg-white text-[#4263EB] shadow-sm border border-[#E7EBF2]'
                : 'text-[#64748B] hover:text-[#172033]'
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <div>
              <div>One Subject Across Classes</div>
              <div className="text-[11px] font-normal text-[#64748B]">
                e.g. Math → Class 6, 7, 8, 9, 10
              </div>
            </div>
          </button>
        </div>

        {/* Mode Controls */}
        {mode === 'BY_CLASS' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Target Class" required helperText="Pick a standard class or type any custom class">
                <input
                  type="text"
                  list="bulk-target-class-options"
                  value={targetClass}
                  onChange={(e) => setTargetClass(e.target.value)}
                  className={inputClass}
                  placeholder="e.g. Class 8, Class 9 (EV)"
                />
                <datalist id="bulk-target-class-options">
                  {COMMON_CLASS_OPTIONS.map((cls) => (
                    <option key={cls} value={cls} />
                  ))}
                </datalist>
              </Field>
              <Field label="Default Monthly Fee per Subject (BDT)" required>
                <input
                  type="number"
                  min={0}
                  value={defaultFee}
                  onChange={(e) => setDefaultFee(e.target.value)}
                  className={inputClass}
                  placeholder="e.g. 500"
                />
              </Field>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-[#243B64]">
                  Select Common Subjects ({selectedSubjects.length} selected)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedSubjects(
                      selectedSubjects.length >= 6
                        ? ['Mathematics', 'Science', 'English']
                        : ['Mathematics', 'Science', 'English', 'Bangla', 'ICT', 'Bangladesh & Global Studies']
                    )
                  }
                  className="text-[11px] font-semibold text-[#4263EB] hover:underline cursor-pointer"
                >
                  {selectedSubjects.length >= 6 ? 'Reset to Core 3' : 'Select Core 6'}
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {COMMON_SUBJECT_PRESETS.map((preset) => {
                  const active = selectedSubjects.includes(preset.name);
                  return (
                    <label
                      key={preset.name}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-[8px] border text-[12px] font-medium cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#EEF2FF]/70 border-[#4263EB]/45 text-[#172033]'
                          : 'bg-white border-[#E7EBF2] text-[#64748B] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => toggleSubject(preset.name)}
                      />
                      <span className="truncate">{preset.name}</span>
                    </label>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={customSubjectInput}
                  onChange={(e) => setCustomSubjectInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomSubject();
                    }
                  }}
                  className={inputClass}
                  placeholder="Add another custom subject name (e.g. Spoken English, Religion)..."
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={addCustomSubject}
                  disabled={!customSubjectInput.trim()}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Subject Name" required helperText="Choose a common subject or type your own">
                <input
                  type="text"
                  list="bulk-common-subjects"
                  value={targetSubject}
                  onChange={(e) => setTargetSubject(e.target.value)}
                  className={inputClass}
                  placeholder="e.g. Mathematics, Science, English"
                />
                <datalist id="bulk-common-subjects">
                  {COMMON_SUBJECT_PRESETS.map((p) => (
                    <option key={p.name} value={p.name} />
                  ))}
                </datalist>
              </Field>
              <Field label="Default Monthly Fee (BDT)" required>
                <input
                  type="number"
                  min={0}
                  value={defaultFee}
                  onChange={(e) => setDefaultFee(e.target.value)}
                  className={inputClass}
                  placeholder="e.g. 500"
                />
              </Field>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-[#243B64]">
                  Select Classes ({selectedClasses.length} selected)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedClasses(['Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10 (SSC)'])
                  }
                  className="text-[11px] font-semibold text-[#4263EB] hover:underline cursor-pointer"
                >
                  Select Class 6–10
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {COMMON_CLASS_OPTIONS.filter((c) => c !== 'All Classes').map((cls) => {
                  const active = selectedClasses.includes(cls);
                  return (
                    <label
                      key={cls}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-[8px] border text-[12px] font-medium cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#EEF2FF]/70 border-[#4263EB]/45 text-[#172033]'
                          : 'bg-white border-[#E7EBF2] text-[#64748B] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => toggleClass(cls)}
                      />
                      <span className="truncate">{cls}</span>
                    </label>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={customClassInput}
                  onChange={(e) => setCustomClassInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomClass();
                    }
                  }}
                  className={inputClass}
                  placeholder="Add custom class (e.g. Class 5, Class 9 EV, Cadet Prep)..."
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={addCustomClass}
                  disabled={!customClassInput.trim()}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Live Editable Preview */}
        <div className="pt-2 border-t border-[#E7EBF2] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold uppercase tracking-wider text-[#64748B]">
              Live Preview — Auto-Generated Class Codes &amp; Fees (Editable)
            </span>
            <span className="text-[11px] text-[#64748B]">
              Edit any code or monthly fee inline before creating
            </span>
          </div>

          {resolvedDrafts.length === 0 ? (
            <div className="p-4 rounded-[8px] bg-[#F8FAFC] border border-[#E7EBF2] text-[13px] text-[#64748B] text-center">
              Select at least one class and subject to preview generated codes.
            </div>
          ) : (
            <div className="border border-[#E7EBF2] rounded-[10px] overflow-hidden max-h-60 overflow-y-auto">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[11px] uppercase text-[#64748B]">
                    <th className="px-3 py-2">Class</th>
                    <th className="px-3 py-2">Subject</th>
                    <th className="px-3 py-2">Subject Code</th>
                    <th className="px-3 py-2 w-32">Monthly Fee (৳)</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EBF2] bg-white">
                  {resolvedDrafts.map((row) => (
                    <tr key={row.key} className={row.alreadyExists ? 'bg-[#FFFBEB]/60' : ''}>
                      <td className="px-3 py-2 font-medium text-[#243B64] whitespace-nowrap">
                        {row.className}
                      </td>
                      <td className="px-3 py-2 font-semibold text-[#172033]">
                        {row.name}
                        <span className="block text-[11px] font-normal text-[#64748B]">
                          {row.category}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          aria-label={`Code for ${row.className} ${row.name}`}
                          value={codeOverrides[row.key] !== undefined ? codeOverrides[row.key] : row.code}
                          onChange={(e) =>
                            setCodeOverrides((prev) => ({ ...prev, [row.key]: e.target.value }))
                          }
                          className="h-8 w-32 px-2 rounded-[6px] border border-[#E7EBF2] font-mono text-[12px] font-semibold uppercase text-[#4263EB] focus:outline-none focus:ring-2 focus:ring-[#4263EB]/25"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={0}
                          aria-label={`Fee for ${row.className} ${row.name}`}
                          value={row.feeText}
                          onChange={(e) =>
                            setFeeOverrides((prev) => ({ ...prev, [row.key]: e.target.value }))
                          }
                          className="h-8 w-24 px-2 rounded-[6px] border border-[#E7EBF2] text-[12px] tabular-nums text-[#172033] focus:outline-none focus:ring-2 focus:ring-[#4263EB]/25"
                        />
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {row.alreadyExists ? (
                          <span className="text-[11px] font-semibold text-[#B45309]">
                            {row.duplicateReason} (will skip)
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-[#15966A]">Ready</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
