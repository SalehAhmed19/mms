import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarClock,
  Clock,
  LayoutGrid,
  List,
  MapPin,
  Pencil,
  Plus,
  Printer,
  Trash2,
  User,
} from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import type { BatchSubjectConfig, ClassRoutineSlot, DayOfWeek } from '../../types/mms';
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
} from '../../components/ui/primitives';
import {
  computeSlotDurationMinutes,
  detectRoutineConflicts,
  formatTimeRange12h,
  ROUTINE_DAY_LABELS,
  ROUTINE_DAYS,
  sortRoutineSlots,
  validateRoutineTimeRange,
} from '../../lib/classRoutine';
import { getDhakaDateString } from '../../lib/businessRules';
import { printCurrentReport } from '../../lib/utils';

interface ClassRoutinesPayload {
  routines: ClassRoutineSlot[];
  batches: Array<{
    batchId: string;
    name: string;
    className: string;
    schedule: string;
    subjectIds: string[];
    subjectConfigs?: BatchSubjectConfig[];
    teacherIds: string[];
  }>;
  subjects: Array<{
    subjectId: string;
    code: string;
    name: string;
    className?: string;
  }>;
  teachers: Array<{
    teacherId: string;
    fullName: string;
    specialization?: string;
  }>;
  institution: {
    nameEn: string;
    nameBn: string;
  };
}

export function ClassRoutinePage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();

  const [batchFilter, setBatchFilter] = useState('ALL');
  const [classFilter, setClassFilter] = useState('ALL');
  const [teacherFilter, setTeacherFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // Create / Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<ClassRoutineSlot | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ClassRoutineSlot | null>(null);

  const [batchId, setBatchId] = useState('');
  const [className, setClassName] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState<DayOfWeek>('Saturday');
  const [startTime, setStartTime] = useState('16:00');
  const [endTime, setEndTime] = useState('17:15');
  const [room, setRoom] = useState('');
  const [notes, setNotes] = useState('');

  const canRead = can('academics.read');
  const canWrite = can('academics.write');

  const query = useQuery({
    queryKey: ['class-routines'],
    queryFn: async () => {
      const res = await apiRequest<ClassRoutinesPayload>('/academics/routines');
      return res.data!;
    },
    enabled: canRead,
  });

  const data = query.data;

  const batchMap = useMemo(
    () => new Map((data?.batches || []).map((b) => [b.batchId, b])),
    [data]
  );
  const subjectMap = useMemo(
    () => new Map((data?.subjects || []).map((s) => [s.subjectId, s])),
    [data]
  );
  const teacherMap = useMemo(
    () => new Map((data?.teachers || []).map((t) => [t.teacherId, t])),
    [data]
  );

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    (data?.batches || []).forEach((b) => b.className && set.add(b.className));
    (data?.routines || []).forEach((r) => r.className && set.add(r.className));
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [data]);

  const filteredRoutines = useMemo(() => {
    const list = (data?.routines || []).filter((slot) => {
      if (batchFilter !== 'ALL' && slot.batchId !== batchFilter) return false;
      if (classFilter !== 'ALL' && slot.className !== classFilter) return false;
      if (teacherFilter !== 'ALL' && slot.teacherId !== teacherFilter) return false;
      return true;
    });
    return sortRoutineSlots(list);
  }, [data, batchFilter, classFilter, teacherFilter]);

  const routinesByDay = useMemo(() => {
    const grouped = new Map<DayOfWeek, ClassRoutineSlot[]>();
    ROUTINE_DAYS.forEach((d) => grouped.set(d, []));
    filteredRoutines.forEach((slot) => {
      const list = grouped.get(slot.dayOfWeek) || [];
      list.push(slot);
      grouped.set(slot.dayOfWeek, list);
    });
    return grouped;
  }, [filteredRoutines]);

  const selectedBatch = batchId ? batchMap.get(batchId) : undefined;
  const batchSubjectOptions = useMemo(() => {
    if (!data) return [];
    if (selectedBatch && selectedBatch.subjectIds.length > 0) {
      return data.subjects.filter((s) => selectedBatch.subjectIds.includes(s.subjectId));
    }
    return data.subjects;
  }, [data, selectedBatch]);

  const timeValidation = useMemo(
    () => validateRoutineTimeRange(startTime, endTime),
    [startTime, endTime]
  );

  const draftConflicts = useMemo(() => {
    if (!data || !batchId || !subjectId || !timeValidation.valid) return [];
    return detectRoutineConflicts(
      {
        slotId: editingSlot?.slotId,
        batchId,
        teacherId: teacherId || undefined,
        dayOfWeek,
        startTime,
        endTime,
        room: room.trim() || undefined,
      },
      data.routines
    );
  }, [data, editingSlot, batchId, subjectId, teacherId, dayOfWeek, startTime, endTime, room, timeValidation.valid]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        batchId,
        className: className.trim() || selectedBatch?.className || '',
        subjectId,
        teacherId: teacherId || undefined,
        dayOfWeek,
        startTime,
        endTime,
        room: room.trim() || undefined,
        notes: notes.trim() || undefined,
      };
      if (editingSlot) {
        return apiRequest(`/academics/routines/${editingSlot.slotId}`, {
          method: 'PATCH',
          body: payload,
        });
      }
      return apiRequest('/academics/routines', {
        method: 'POST',
        body: payload,
      });
    },
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Class routine saved' });
      queryClient.invalidateQueries({ queryKey: ['class-routines'] });
      setModalOpen(false);
      setEditingSlot(null);
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Could not save routine slot', description: err.message }),
  });

  const deleteMutation = useMutation({
    mutationFn: (slotId: string) => apiRequest(`/academics/routines/${slotId}`, { method: 'DELETE' }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Routine slot removed' });
      queryClient.invalidateQueries({ queryKey: ['class-routines'] });
      setDeleteTarget(null);
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Delete failed', description: err.message }),
  });

  const openCreateModal = (defaultDay?: DayOfWeek) => {
    const firstBatch = (batchFilter !== 'ALL' ? batchMap.get(batchFilter) : data?.batches[0]) || data?.batches[0];
    const firstSubId = firstBatch?.subjectIds[0] || data?.subjects[0]?.subjectId || '';
    const cfg = firstBatch?.subjectConfigs?.find((c) => c.subjectId === firstSubId);

    setEditingSlot(null);
    setBatchId(firstBatch?.batchId || '');
    setClassName(firstBatch?.className || '');
    setSubjectId(firstSubId);
    setTeacherId(cfg?.teacherId || firstBatch?.teacherIds[0] || '');
    setDayOfWeek(defaultDay || 'Saturday');
    setStartTime('16:00');
    setEndTime('17:15');
    setRoom('');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (slot: ClassRoutineSlot) => {
    setEditingSlot(slot);
    setBatchId(slot.batchId);
    setClassName(slot.className);
    setSubjectId(slot.subjectId);
    setTeacherId(slot.teacherId || '');
    setDayOfWeek(slot.dayOfWeek);
    setStartTime(slot.startTime);
    setEndTime(slot.endTime);
    setRoom(slot.room || '');
    setNotes(slot.notes || '');
    setModalOpen(true);
  };

  const handleBatchChange = (nextBatchId: string) => {
    setBatchId(nextBatchId);
    const b = batchMap.get(nextBatchId);
    if (b) {
      setClassName(b.className);
      const nextSub = b.subjectIds[0] || '';
      setSubjectId(nextSub);
      const cfg = b.subjectConfigs?.find((c) => c.subjectId === nextSub);
      setTeacherId(cfg?.teacherId || b.teacherIds[0] || '');
    }
  };

  const handleSubjectChange = (nextSubjectId: string) => {
    setSubjectId(nextSubjectId);
    const cfg = selectedBatch?.subjectConfigs?.find((c) => c.subjectId === nextSubjectId);
    if (cfg?.teacherId) {
      setTeacherId(cfg.teacherId);
    }
  };

  if (!canRead) return <AccessRestrictedPanel />;

  const activeFilterSummary = [
    batchFilter !== 'ALL' ? `Batch: ${batchMap.get(batchFilter)?.name || batchFilter}` : 'All Batches',
    classFilter !== 'ALL' ? `Class: ${classFilter}` : null,
    teacherFilter !== 'ALL' ? `Teacher: ${teacherMap.get(teacherFilter)?.fullName || teacherFilter}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="space-y-5">
      <div className="no-print">
        <PageHeader
          title="Class Routine Builder"
          description="Create, schedule, edit, and print weekly class timetables by batch, class, subject, and faculty with overlap conflict detection."
          actions={
            <>
              <Button variant="outline" size="sm" onClick={printCurrentReport}>
                <Printer className="h-4 w-4" />
                Print / PDF Routine
              </Button>
              {canWrite && (
                <Button size="sm" onClick={() => openCreateModal()}>
                  <Plus className="h-4 w-4" />
                  Add Class Slot
                </Button>
              )}
            </>
          }
        />

        {/* Filter & View Switcher Bar */}
        <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1 min-w-[260px]">
            <select
              aria-label="Filter routine by batch"
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className={selectClass}
            >
              <option value="ALL">All Batches</option>
              {(data?.batches || []).map((b) => (
                <option key={b.batchId} value={b.batchId}>
                  {b.name} ({b.className})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter routine by class"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className={selectClass}
            >
              <option value="ALL">All Classes</option>
              {classOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter routine by teacher"
              value={teacherFilter}
              onChange={(e) => setTeacherFilter(e.target.value)}
              className={selectClass}
            >
              <option value="ALL">All Teachers</option>
              {(data?.teachers || []).map((t) => (
                <option key={t.teacherId} value={t.teacherId}>
                  {t.fullName}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex items-center bg-[#F1F5F9] border border-[#E7EBF2] rounded-[8px] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`h-8 px-3 rounded-[6px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'grid' ? 'bg-white text-[#243B64] shadow-xs' : 'text-[#64748B]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Weekly Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`h-8 px-3 rounded-[6px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'list' ? 'bg-white text-[#243B64] shadow-xs' : 'text-[#64748B]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Table View
            </button>
          </div>
        </Card>
      </div>

      {/* Institutional Printable Sheet Container */}
      <div className="bg-white border border-[#E7EBF2] rounded-[12px] overflow-hidden print-sheet">
        {/* Institutional Header (Always Visible & Prints Cleanly) */}
        <div className="px-5 py-4 bg-[#243B64] text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-[17px] font-bold">
              {data?.institution.nameEn || 'Mentorium: Institute of Excellence'} — Weekly Class Routine
            </h2>
            <p className="text-[12px] text-white/80 mt-0.5">
              {data?.institution.nameBn} · {activeFilterSummary}
            </p>
          </div>
          <div className="text-[12px] text-white/80 tabular-nums sm:text-right">
            <div>Total Scheduled Slots: {filteredRoutines.length}</div>
            <div>Printed: {getDhakaDateString()}</div>
          </div>
        </div>

        {query.isLoading ? (
          <div className="p-4">
            <LoadingSkeleton rows={6} />
          </div>
        ) : filteredRoutines.length === 0 ? (
          <EmptyState
            title="No class slots scheduled for the current filter"
            description="Add weekly class sessions with start/end times, room, subject, and faculty."
            action={
              canWrite && (
                <Button size="sm" onClick={() => openCreateModal()}>
                  <Plus className="h-4 w-4" />
                  Add First Class Slot
                </Button>
              )
            }
          />
        ) : viewMode === 'grid' ? (
          /* ================= WEEKLY TIMETABLE GRID ================= */
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {ROUTINE_DAYS.map((day) => {
              const slots = routinesByDay.get(day) || [];
              return (
                <div
                  key={day}
                  className="border border-[#E7EBF2] rounded-[10px] overflow-hidden flex flex-col bg-[#F8FAFC]/60 print-break-avoid"
                >
                  <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E7EBF2] flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[14px] font-bold text-[#243B64]">{day}</span>
                      <span className="text-[12px] text-[#64748B] ml-2">
                        {ROUTINE_DAY_LABELS[day].bn}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-[#64748B] tabular-nums">
                        {slots.length} {slots.length === 1 ? 'class' : 'classes'}
                      </span>
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => openCreateModal(day)}
                          aria-label={`Add class on ${day}`}
                          className="h-6 w-6 rounded-[6px] border border-[#E7EBF2] bg-white text-[#4263EB] hover:bg-[#EEF2FF] flex items-center justify-center cursor-pointer no-print"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {slots.length === 0 ? (
                    <div className="p-4 text-[12px] text-[#94A3B8] italic">No classes scheduled</div>
                  ) : (
                    <div className="p-3 space-y-2.5">
                      {slots.map((slot) => {
                        const sub = subjectMap.get(slot.subjectId);
                        const batch = batchMap.get(slot.batchId);
                        const teacher = slot.teacherId ? teacherMap.get(slot.teacherId) : undefined;
                        const duration = computeSlotDurationMinutes(slot.startTime, slot.endTime);
                        return (
                          <div
                            key={slot.slotId}
                            className="p-3 rounded-[8px] bg-white border border-[#E7EBF2] space-y-1.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#4263EB] tabular-nums">
                                <Clock className="h-3.5 w-3.5 shrink-0" />
                                <span>{formatTimeRange12h(slot.startTime, slot.endTime)}</span>
                                <span className="text-[#94A3B8] font-normal">({duration}m)</span>
                              </div>
                              {canWrite && (
                                <div className="flex items-center gap-1 no-print">
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(slot)}
                                    aria-label={`Edit ${slot.slotId}`}
                                    className="h-6 w-6 rounded-[6px] text-[#64748B] hover:bg-[#EEF2FF] hover:text-[#4263EB] flex items-center justify-center cursor-pointer"
                                  >
                                    <Pencil className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(slot)}
                                    aria-label={`Delete ${slot.slotId}`}
                                    className="h-6 w-6 rounded-[6px] text-[#64748B] hover:bg-[#FFF0F0] hover:text-[#D94848] flex items-center justify-center cursor-pointer"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              )}
                            </div>

                            <div className="text-[14px] font-bold text-[#172033]">
                              {sub ? `${sub.name} (${sub.code})` : slot.subjectId}
                            </div>

                            <div className="text-[12px] text-[#64748B]">
                              {batch?.name || slot.batchId} · {slot.className}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#64748B] pt-1 border-t border-[#F1F5F9]">
                              <span className="inline-flex items-center gap-1">
                                <User className="h-3 w-3 text-[#94A3B8]" />
                                {teacher?.fullName || 'TBA'}
                              </span>
                              {slot.room && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="h-3 w-3 text-[#94A3B8]" />
                                  {slot.room}
                                </span>
                              )}
                            </div>
                            {slot.notes && (
                              <div className="text-[11px] text-[#64748B] italic">{slot.notes}</div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* ================= CHRONOLOGICAL TABLE VIEW ================= */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3">Day</th>
                  <th className="px-4 py-3">Class Time</th>
                  <th className="px-4 py-3">Batch &amp; Class</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">Faculty</th>
                  <th className="px-4 py-3">Room</th>
                  {canWrite && <th className="px-4 py-3 no-print">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {filteredRoutines.map((slot) => {
                  const sub = subjectMap.get(slot.subjectId);
                  const batch = batchMap.get(slot.batchId);
                  const teacher = slot.teacherId ? teacherMap.get(slot.teacherId) : undefined;
                  return (
                    <tr key={slot.slotId} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 font-semibold text-[#243B64] whitespace-nowrap">
                        {slot.dayOfWeek}
                        <span className="text-[11px] text-[#64748B] font-normal ml-1.5">
                          ({ROUTINE_DAY_LABELS[slot.dayOfWeek].bn})
                        </span>
                      </td>
                      <td className="px-4 py-3 tabular-nums font-semibold text-[#4263EB] whitespace-nowrap">
                        {formatTimeRange12h(slot.startTime, slot.endTime)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#172033]">{batch?.name || slot.batchId}</div>
                        <div className="text-[12px] text-[#64748B]">{slot.className}</div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#172033]">
                        {sub ? `${sub.name} (${sub.code})` : slot.subjectId}
                      </td>
                      <td className="px-4 py-3 text-[#64748B]">{teacher?.fullName || 'TBA'}</td>
                      <td className="px-4 py-3 text-[#64748B]">{slot.room || '—'}</td>
                      {canWrite && (
                        <td className="px-4 py-3 no-print">
                          <div className="flex items-center gap-1.5">
                            <Button size="sm" variant="outline" onClick={() => openEditModal(slot)}>
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setDeleteTarget(slot)}
                              aria-label={`Delete ${slot.slotId}`}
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
      </div>

      {/* ================= CREATE / EDIT ROUTINE SLOT MODAL ================= */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingSlot ? `Edit Routine Slot — ${editingSlot.slotId}` : 'Add Class Routine Slot'}
        description="Set the day, start & end time, subject, teacher, and room. Overlap conflicts are highlighted live."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              loading={saveMutation.isPending}
              disabled={!batchId || !subjectId || !timeValidation.valid}
              onClick={() => saveMutation.mutate()}
            >
              <CalendarClock className="h-4 w-4" />
              {editingSlot ? 'Save Changes' : 'Add Slot'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {draftConflicts.length > 0 && (
            <div className="p-3 rounded-[8px] bg-[#FFF6E5] border border-[#F5D08A] text-[12px] text-[#9A5B08] space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-[#D99020]" />
                Schedule Conflict Warning ({draftConflicts.length})
              </div>
              {draftConflicts.map((c) => (
                <div key={`${c.type}-${c.conflictingSlotId}`}>• {c.message}</div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Batch" required>
              <select
                value={batchId}
                onChange={(e) => handleBatchChange(e.target.value)}
                className={selectClass}
              >
                <option value="">Select batch</option>
                {(data?.batches || []).map((b) => (
                  <option key={b.batchId} value={b.batchId}>
                    {b.name} ({b.className})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Class" required>
              <input
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="e.g. Class 10"
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Subject" required>
              <select
                value={subjectId}
                onChange={(e) => handleSubjectChange(e.target.value)}
                className={selectClass}
              >
                <option value="">Select subject</option>
                {batchSubjectOptions.map((s) => (
                  <option key={s.subjectId} value={s.subjectId}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Assigned Teacher">
              <select
                value={teacherId}
                onChange={(e) => setTeacherId(e.target.value)}
                className={selectClass}
              >
                <option value="">TBA / Unassigned</option>
                {(data?.teachers || []).map((t) => (
                  <option key={t.teacherId} value={t.teacherId}>
                    {t.fullName} ({t.teacherId})
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Day of Week" required>
              <select
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(e.target.value as DayOfWeek)}
                className={selectClass}
              >
                {ROUTINE_DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d} ({ROUTINE_DAY_LABELS[d].bn})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Start Time" required error={!timeValidation.valid ? timeValidation.error : undefined}>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="End Time" required>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Room / Hall">
              <input
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder="e.g. Room 201 / Lab 1"
                className={inputClass}
              />
            </Field>
            <Field label="Notes (Optional)">
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Practical session / Weekly test"
                className={inputClass}
              />
            </Field>
          </div>
        </div>
      </Modal>

      {/* ================= DELETE CONFIRMATION ================= */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Remove Class Routine Slot"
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
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.slotId)}
            >
              Remove Slot
            </Button>
          </div>
        }
      >
        <p className="text-[13px] text-[#172033]">
          Remove the <strong>{deleteTarget?.dayOfWeek}</strong> (
          {deleteTarget ? formatTimeRange12h(deleteTarget.startTime, deleteTarget.endTime) : ''}) class slot?
        </p>
      </Modal>
    </div>
  );
}
