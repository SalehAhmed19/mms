import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Clock, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import type { AttendanceStatus } from '../../types/mms';
import {
  Button,
  Field,
  Modal,
  inputClass,
  selectClass,
  textareaClass,
} from '../../components/ui/primitives';
import {
  validateCustomAttendanceTimes,
  type AttendancePersonType,
} from '../../lib/attendanceHelpers';

export interface CustomAttendanceInitialPerson {
  personType: AttendancePersonType;
  personId: string;
  personName?: string;
}

interface CustomAttendanceModalProps {
  open: boolean;
  onClose: () => void;
  defaultDate: string;
  initialPerson?: CustomAttendanceInitialPerson | null;
  students: Array<{
    studentId: string;
    fullName: string;
    currentClass?: string;
    status: string;
  }>;
  teachers: Array<{
    teacherId: string;
    fullName: string;
    specialization?: string;
    status: string;
  }>;
  staff: Array<{
    staffId: string;
    fullName: string;
    designation?: string;
    attendanceEligible?: boolean;
    status: string;
  }>;
}

function formatDurationLabel(minutes?: number): string {
  if (minutes === undefined || !Number.isFinite(minutes)) return '';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins} min`;
  if (mins === 0) return `${hrs}h (${minutes} min)`;
  return `${hrs}h ${mins}m (${minutes} min)`;
}

export function CustomAttendanceModal({
  open,
  onClose,
  defaultDate,
  initialPerson,
  students,
  teachers,
  staff,
}: CustomAttendanceModalProps) {
  const { notify } = useAuth();
  const queryClient = useQueryClient();

  const [personType, setPersonType] = useState<AttendancePersonType>('STUDENT');
  const [personId, setPersonId] = useState('');
  const [personSearch, setPersonSearch] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [status, setStatus] = useState<AttendanceStatus>('Present');
  const [entryTime, setEntryTime] = useState('09:00');
  const [exitTime, setExitTime] = useState('11:00');
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!open) return;
    setDate(defaultDate);
    setPersonSearch('');
    setStatus('Present');
    setEntryTime('09:00');
    setExitTime('11:00');
    setReason('');
    if (initialPerson) {
      setPersonType(initialPerson.personType);
      setPersonId(initialPerson.personId);
    } else {
      setPersonType('STUDENT');
      const firstActiveStudent = students.find((s) => s.status === 'Active') || students[0];
      setPersonId(firstActiveStudent?.studentId || '');
    }
  }, [open, defaultDate, initialPerson, students]);

  const personOptions = useMemo(() => {
    const q = personSearch.trim().toLowerCase();
    const list =
      personType === 'STUDENT'
        ? students.map((s) => ({
            id: s.studentId,
            label: `${s.studentId} — ${s.fullName}${s.currentClass ? ` (${s.currentClass})` : ''}`,
            status: s.status,
          }))
        : personType === 'TEACHER'
          ? teachers.map((t) => ({
              id: t.teacherId,
              label: `${t.teacherId} — ${t.fullName}${t.specialization ? ` (${t.specialization})` : ''}`,
              status: t.status,
            }))
          : staff.map((st) => ({
              id: st.staffId,
              label: `${st.staffId} — ${st.fullName}${st.designation ? ` (${st.designation})` : ''}`,
              status: st.status,
            }));

    return list.filter((item) => !q || item.label.toLowerCase().includes(q));
  }, [personType, personSearch, students, teachers, staff]);

  const selectCategory = (pt: AttendancePersonType) => {
    setPersonType(pt);
    setPersonSearch('');
    if (pt === 'STUDENT') {
      const first = students.find((s) => s.status === 'Active') || students[0];
      setPersonId(first?.studentId || '');
    } else if (pt === 'TEACHER') {
      const first = teachers.find((t) => t.status === 'Active') || teachers[0];
      setPersonId(first?.teacherId || '');
    } else {
      const first = staff.find((st) => st.status === 'Active') || staff[0];
      setPersonId(first?.staffId || '');
    }
  };

  useEffect(() => {
    if (!open || !personSearch.trim()) return;
    if (personOptions.length > 0 && !personOptions.some((p) => p.id === personId)) {
      setPersonId(personOptions[0].id);
    }
  }, [open, personSearch, personOptions, personId]);

  const timeValidation = useMemo(
    () =>
      validateCustomAttendanceTimes({
        date,
        status,
        entryTime,
        exitTime,
      }),
    [date, status, entryTime, exitTime]
  );

  const mutation = useMutation({
    mutationFn: () =>
      apiRequest('/attendance/manual', {
        method: 'POST',
        body: {
          personType,
          personId,
          date,
          entryTime: entryTime.trim() || undefined,
          exitTime: exitTime.trim() || undefined,
          status,
          reason: reason.trim(),
        },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Custom attendance recorded' });
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      onClose();
    },
    onError: (err: Error) =>
      notify({
        variant: 'error',
        title: 'Could not save custom attendance',
        description: err.message,
      }),
  });

  const handleStatusChange = (nextStatus: AttendanceStatus) => {
    setStatus(nextStatus);
    if (nextStatus === 'Absent' || nextStatus === 'Excused') {
      setEntryTime('');
      setExitTime('');
    } else if (nextStatus === 'Incomplete Session') {
      if (!entryTime) setEntryTime('09:00');
      setExitTime('');
    } else {
      if (!entryTime) setEntryTime('09:00');
    }
  };

  const canSubmit =
    Boolean(personId) && timeValidation.valid && reason.trim().length >= 3 && !mutation.isPending;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record Custom Attendance"
      description="Manually record or backfill attendance with custom check-in and check-out times (Asia/Dhaka)."
      size="md"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] bg-[#EEF2FF] border border-[#D8E1FB] text-[12px] text-[#243B64]">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <ShieldCheck className="h-4 w-4 text-[#4263EB]" />
            Super Admin Exclusive Control
          </span>
          <span className="text-[#475569]">Logged to audit trail</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Category" required>
            <div className="grid grid-cols-3 gap-1.5 bg-[#F8FAFC] p-1 rounded-[8px] border border-[#E7EBF2]">
              {(['STUDENT', 'TEACHER', 'STAFF'] as const).map((pt) => (
                <button
                  key={pt}
                  type="button"
                  onClick={() => selectCategory(pt)}
                  className={`h-8 rounded-[6px] text-[12px] font-semibold transition-colors cursor-pointer ${
                    personType === pt
                      ? 'bg-[#243B64] text-white'
                      : 'text-[#64748B] hover:text-[#172033]'
                  }`}
                >
                  {pt === 'STUDENT' ? 'Student' : pt === 'TEACHER' ? 'Teacher' : 'Staff'}
                </button>
              ))}
            </div>
          </Field>

          <Field label="Attendance Date" htmlFor="custom-att-date" required>
            <input
              id="custom-att-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <Field
          label={`Select ${personType === 'STUDENT' ? 'Student' : personType === 'TEACHER' ? 'Teacher' : 'Staff Member'}`}
          htmlFor="custom-att-person"
          required
        >
          <div className="space-y-1.5">
            <input
              type="text"
              value={personSearch}
              onChange={(e) => setPersonSearch(e.target.value)}
              placeholder={`Search by name or ID...`}
              aria-label="Search person for custom attendance"
              className={inputClass}
            />
            <select
              id="custom-att-person"
              value={personId}
              onChange={(e) => setPersonId(e.target.value)}
              className={selectClass}
            >
              {personOptions.length === 0 ? (
                <option value="">No matching profiles</option>
              ) : (
                personOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))
              )}
            </select>
          </div>
        </Field>

        <Field label="Attendance Status" htmlFor="custom-att-status" required>
          <select
            id="custom-att-status"
            value={status}
            onChange={(e) => handleStatusChange(e.target.value as AttendanceStatus)}
            className={selectClass}
          >
            <option value="Present">Present (Completed Session)</option>
            <option value="Late">Late Arrival</option>
            <option value="Left Early">Left Early</option>
            <option value="Incomplete Session">Incomplete Session (Check-In Only)</option>
            <option value="Excused">Excused</option>
            <option value="Absent">Absent</option>
          </select>
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field
            label="Check-In Time (Dhaka)"
            htmlFor="custom-att-entry"
            required={
              status === 'Present' ||
              status === 'Late' ||
              status === 'Left Early' ||
              status === 'Incomplete Session'
            }
          >
            <div className="flex items-center gap-1.5">
              <input
                id="custom-att-entry"
                type="time"
                value={entryTime}
                onChange={(e) => setEntryTime(e.target.value)}
                className={`${inputClass} tabular-nums`}
              />
              {entryTime && (
                <button
                  type="button"
                  onClick={() => setEntryTime('')}
                  className="text-[11px] font-medium text-[#64748B] hover:text-[#D94848] px-1.5 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </Field>

          <Field
            label="Check-Out Time (Dhaka)"
            htmlFor="custom-att-exit"
            helperText="Optional if exit has not occurred yet"
          >
            <div className="flex items-center gap-1.5">
              <input
                id="custom-att-exit"
                type="time"
                value={exitTime}
                onChange={(e) => setExitTime(e.target.value)}
                className={`${inputClass} tabular-nums`}
              />
              {exitTime && (
                <button
                  type="button"
                  onClick={() => setExitTime('')}
                  className="text-[11px] font-medium text-[#64748B] hover:text-[#D94848] px-1.5 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </Field>
        </div>

        {timeValidation.valid && timeValidation.durationMinutes !== undefined && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-[8px] bg-[#EAF8F1] border border-[#B7EBD2] text-[12px] text-[#0E6245] font-medium">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>
              Calculated Session Duration: <strong>{formatDurationLabel(timeValidation.durationMinutes)}</strong>
            </span>
          </div>
        )}

        {!timeValidation.valid && (
          <div
            role="alert"
            className="px-3 py-2 rounded-[8px] bg-[#FFF0F0] border border-[#FAD4D4] text-[12px] text-[#D94848] font-medium"
          >
            {timeValidation.message}
          </div>
        )}

        <Field
          label="Audit Reason / Note"
          htmlFor="custom-att-reason"
          required
          helperText="Briefly explain why manual attendance is being recorded (min 3 characters)."
        >
          <textarea
            id="custom-att-reason"
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g., Forgot QR scan during morning class — verified by Super Admin"
            className={textareaClass}
          />
        </Field>

        <div className="flex justify-end gap-2 pt-2 border-t border-[#E7EBF2]">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => mutation.mutate()}
            loading={mutation.isPending}
            disabled={!canSubmit}
          >
            Save Custom Attendance
          </Button>
        </div>
      </div>
    </Modal>
  );
}
