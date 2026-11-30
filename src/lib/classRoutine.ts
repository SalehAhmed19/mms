import type { ClassRoutineSlot, DayOfWeek } from '../types/mms';

/**
 * Canonical Bangladesh coaching institute week order (Saturday through Friday).
 */
export const ROUTINE_DAYS: DayOfWeek[] = [
  'Saturday',
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
];

export const ROUTINE_DAY_LABELS: Record<DayOfWeek, { en: string; shortEn: string; bn: string }> = {
  Saturday: { en: 'Saturday', shortEn: 'Sat', bn: 'শনিবার' },
  Sunday: { en: 'Sunday', shortEn: 'Sun', bn: 'রবিবার' },
  Monday: { en: 'Monday', shortEn: 'Mon', bn: 'সোমবার' },
  Tuesday: { en: 'Tuesday', shortEn: 'Tue', bn: 'মঙ্গলবার' },
  Wednesday: { en: 'Wednesday', shortEn: 'Wed', bn: 'বুধবার' },
  Thursday: { en: 'Thursday', shortEn: 'Thu', bn: 'বৃহস্পতিবার' },
  Friday: { en: 'Friday', shortEn: 'Fri', bn: 'শুক্রবার' },
};

export function parseTimeToMinutes(timeHHMM: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec((timeHHMM || '').trim());
  if (!match) return -1;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return -1;
  return hours * 60 + minutes;
}

export function formatTime12h(timeHHMM: string): string {
  const mins = parseTimeToMinutes(timeHHMM);
  if (mins < 0) return timeHHMM;
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatTimeRange12h(startTime: string, endTime: string): string {
  return `${formatTime12h(startTime)} – ${formatTime12h(endTime)}`;
}

export function computeSlotDurationMinutes(startTime: string, endTime: string): number {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  if (start < 0 || end < 0 || end <= start) return 0;
  return end - start;
}

export function validateRoutineTimeRange(
  startTime: string,
  endTime: string
): { valid: boolean; error?: string } {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  if (start < 0) return { valid: false, error: 'Start time must be in valid HH:MM format.' };
  if (end < 0) return { valid: false, error: 'End time must be in valid HH:MM format.' };
  if (end <= start) return { valid: false, error: 'End time must be later than start time.' };
  if (end - start < 15) return { valid: false, error: 'Class duration must be at least 15 minutes.' };
  return { valid: true };
}

export interface RoutineConflict {
  type: 'BATCH_OVERLAP' | 'TEACHER_OVERLAP' | 'ROOM_OVERLAP';
  conflictingSlotId: string;
  message: string;
}

/**
 * Detects time overlaps on the same day for the same batch, teacher, or room.
 * Half-open intervals [start, end) are used so back-to-back classes (e.g. 08:00-09:00 & 09:00-10:00)
 * do NOT trigger a false conflict.
 */
export function detectRoutineConflicts(
  candidate: Pick<
    ClassRoutineSlot,
    'dayOfWeek' | 'startTime' | 'endTime' | 'batchId' | 'teacherId' | 'room'
  > & { slotId?: string },
  existingSlots: ClassRoutineSlot[]
): RoutineConflict[] {
  const cStart = parseTimeToMinutes(candidate.startTime);
  const cEnd = parseTimeToMinutes(candidate.endTime);
  if (cStart < 0 || cEnd < 0 || cEnd <= cStart) return [];

  const conflicts: RoutineConflict[] = [];
  const normRoom = (candidate.room || '').trim().toLowerCase();

  for (const slot of existingSlots) {
    if (candidate.slotId && slot.slotId === candidate.slotId) continue;
    if (slot.dayOfWeek !== candidate.dayOfWeek) continue;

    const sStart = parseTimeToMinutes(slot.startTime);
    const sEnd = parseTimeToMinutes(slot.endTime);
    if (sStart < 0 || sEnd < 0) continue;

    const overlaps = cStart < sEnd && sStart < cEnd;
    if (!overlaps) continue;

    if (slot.batchId === candidate.batchId) {
      conflicts.push({
        type: 'BATCH_OVERLAP',
        conflictingSlotId: slot.slotId,
        message: `Batch already has a class scheduled on ${slot.dayOfWeek} (${formatTimeRange12h(slot.startTime, slot.endTime)}).`,
      });
    }
    if (candidate.teacherId && slot.teacherId && slot.teacherId === candidate.teacherId) {
      conflicts.push({
        type: 'TEACHER_OVERLAP',
        conflictingSlotId: slot.slotId,
        message: `Assigned teacher is already teaching another class on ${slot.dayOfWeek} (${formatTimeRange12h(slot.startTime, slot.endTime)}).`,
      });
    }
    const slotRoom = (slot.room || '').trim().toLowerCase();
    if (normRoom && slotRoom && normRoom === slotRoom) {
      conflicts.push({
        type: 'ROOM_OVERLAP',
        conflictingSlotId: slot.slotId,
        message: `Room "${slot.room}" is already booked on ${slot.dayOfWeek} (${formatTimeRange12h(slot.startTime, slot.endTime)}).`,
      });
    }
  }

  return conflicts;
}

export function sortRoutineSlots<T extends Pick<ClassRoutineSlot, 'dayOfWeek' | 'startTime' | 'endTime'>>(
  slots: T[]
): T[] {
  const dayIndex = new Map(ROUTINE_DAYS.map((d, idx) => [d, idx]));
  return [...slots].sort((a, b) => {
    const da = dayIndex.get(a.dayOfWeek) ?? 99;
    const db = dayIndex.get(b.dayOfWeek) ?? 99;
    if (da !== db) return da - db;
    const sa = parseTimeToMinutes(a.startTime);
    const sb = parseTimeToMinutes(b.startTime);
    if (sa !== sb) return sa - sb;
    return parseTimeToMinutes(a.endTime) - parseTimeToMinutes(b.endTime);
  });
}
