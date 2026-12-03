import type { ClassRoutineSlot, DayOfWeek, RoutineSubjectMode } from '../types/mms';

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

const BANGLA_DIGIT_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

function normalizeBanglaDigits(input: string): string {
  return input.replace(/[০-৯]/g, (ch) => BANGLA_DIGIT_MAP[ch] ?? ch);
}

/**
 * Returns true if the given class label belongs to Primary level (Class 1 through Class 5).
 * Supports English ("Class 1"–"Class 5", "Grade 3", "Std 4", "Class IV", "1"–"5") and
 * Bangla ("ক্লাস ১"–"ক্লাস ৫", "প্রথম"–"পঞ্চম") while strictly excluding r Class 1–12, SSC, HSC, etc.
 */
export function isPrimaryClassLevel(className: string): boolean {
  const raw = (className || '').trim();
  if (!raw) return false;

  const normalized = normalizeBanglaDigits(raw).replace(/\s+/g, ' ').trim();

  // Bangla ordinal names for classes 1–5
  if (/(?:^|[\s\-–—(])(প্রথম|দ্বিতীয়|দ্বিতীয়|তৃতীয়|তৃতীয়|চতুর্থ|পঞ্চম)(?:$|[\s\-–—)])/.test(normalized)) {
    return true;
  }

  // Roman numerals I–V (strictly bounded so VI, IX, XI do not match)
  if (/^(?:class|grade|std\.?|standard)\s+(?:i|ii|iii|iv|v)(?:$|[\s\-–—(/])/i.test(normalized)) {
    return true;
  }

  // Numeric class level (1–5 only; 6–12 and 10+ return false)
  const numericMatch =
    /^(?:(?:class|grade|std\.?|standard|primary|ক্লাস|শ্রেণি|শ্রেণী)\s*[-–—:.]?\s*)?(\d{1,2})(?:$|[\s\-–—(/])/.exec(
      normalized.toLowerCase()
    );
  if (numericMatch) {
    const level = Number(numericMatch[1]);
    return Number.isInteger(level) && level >= 1 && level <= 5;
  }

  return false;
}

/**
 * Enforces the institute's routine subject policy:
 * - Class 1–5: Allows either "AS_PER_REQUIRED" (all subjects combined) OR a specific subject ("SUBJECT_WISE").
 * - Class 6 and above: Strictly requires "SUBJECT_WISE" with a specific subject selected.
 */
export function validateRoutineSubjectSelection(input: {
  className: string;
  subjectMode?: RoutineSubjectMode;
  subjectId?: string;
}): { valid: boolean; effectiveMode: RoutineSubjectMode; error?: string } {
  const effectiveMode: RoutineSubjectMode =
    input.subjectMode === 'AS_PER_REQUIRED' ? 'AS_PER_REQUIRED' : 'SUBJECT_WISE';

  if (effectiveMode === 'AS_PER_REQUIRED') {
    if (!isPrimaryClassLevel(input.className)) {
      return {
        valid: false,
        effectiveMode,
        error:
          'As per required mode is only allowed for Class 1–5. Class 6 and above must follow a subject-wise routine.',
      };
    }
    return { valid: true, effectiveMode: 'AS_PER_REQUIRED' };
  }

  if (!(input.subjectId || '').trim()) {
    return {
      valid: false,
      effectiveMode: 'SUBJECT_WISE',
      error: 'Please select a specific subject for this routine slot.',
    };
  }

  return { valid: true, effectiveMode: 'SUBJECT_WISE' };
}

export function formatRoutineSubjectLabel(
  slot: Pick<ClassRoutineSlot, 'subjectMode' | 'subjectId'>,
  subjectMap?: Map<string, { name: string; code: string }>
): string {
  if (slot.subjectMode === 'AS_PER_REQUIRED') {
    return 'As per required';
  }
  const sub = slot.subjectId ? subjectMap?.get(slot.subjectId) : undefined;
  return sub ? `${sub.name} (${sub.code})` : slot.subjectId || 'Subject TBA';
}

export function doesSlotMatchFilters(
  slot: ClassRoutineSlot,
  filters: { batchFilter?: string; classFilter?: string; teacherFilter?: string }
): boolean {
  if (filters.batchFilter && filters.batchFilter !== 'ALL') {
    const matchesPrimary = slot.batchId === filters.batchFilter;
    const matchesMerged = (slot.mergedBatchIds || []).includes(filters.batchFilter);
    if (!matchesPrimary && !matchesMerged) return false;
  }
  if (filters.classFilter && filters.classFilter !== 'ALL') {
    const matchesPrimary = slot.className === filters.classFilter;
    const matchesMerged = (slot.mergedClassNames || []).includes(filters.classFilter);
    if (!matchesPrimary && !matchesMerged) return false;
  }
  if (filters.teacherFilter && filters.teacherFilter !== 'ALL') {
    const matchesTeacher = slot.teacherId === filters.teacherFilter;
    const matchesCovered = slot.substituteForTeacherId === filters.teacherFilter;
    if (!matchesTeacher && !matchesCovered) return false;
  }
  return true;
}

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
 * Detects time overlaps on the same day for batches, teachers, or rooms.
 * - Half-open intervals [start, end) avoid false conflicts for back-to-back classes.
 * - Batch overlap checks both primary batchId and any mergedBatchIds so the same batch is never double-booked.
 * - Merged / substitute sessions (isMergedClass: true) intentionally allow the SAME teacher to merge
 *   multiple classes at the same time (including in the same room) without emitting false teacher/room conflicts,
 *   while still alerting if a DIFFERENT teacher tries to book the same room.
 */
export function detectRoutineConflicts(
  candidate: Pick<
    ClassRoutineSlot,
    'dayOfWeek' | 'startTime' | 'endTime' | 'batchId' | 'teacherId' | 'room' | 'isMergedClass' | 'mergedBatchIds'
  > & { slotId?: string },
  existingSlots: ClassRoutineSlot[]
): RoutineConflict[] {
  const cStart = parseTimeToMinutes(candidate.startTime);
  const cEnd = parseTimeToMinutes(candidate.endTime);
  if (cStart < 0 || cEnd < 0 || cEnd <= cStart) return [];

  const conflicts: RoutineConflict[] = [];
  const normRoom = (candidate.room || '').trim().toLowerCase();
  const candidateBatchSet = new Set(
    [candidate.batchId, ...(candidate.mergedBatchIds || [])].filter(Boolean)
  );

  for (const slot of existingSlots) {
    if (candidate.slotId && slot.slotId === candidate.slotId) continue;
    if (slot.dayOfWeek !== candidate.dayOfWeek) continue;

    const sStart = parseTimeToMinutes(slot.startTime);
    const sEnd = parseTimeToMinutes(slot.endTime);
    if (sStart < 0 || sEnd < 0) continue;

    const overlaps = cStart < sEnd && sStart < cEnd;
    if (!overlaps) continue;

    const slotBatchIds = [slot.batchId, ...(slot.mergedBatchIds || [])].filter(Boolean);
    const hasSharedBatch = slotBatchIds.some((bid) => candidateBatchSet.has(bid));
    if (hasSharedBatch) {
      conflicts.push({
        type: 'BATCH_OVERLAP',
        conflictingSlotId: slot.slotId,
        message: `Batch already has a class scheduled on ${slot.dayOfWeek} (${formatTimeRange12h(slot.startTime, slot.endTime)}).`,
      });
    }

    const sameTeacher = Boolean(
      candidate.teacherId && slot.teacherId && slot.teacherId === candidate.teacherId
    );
    const intentionalTeacherMerge =
      sameTeacher && Boolean(candidate.isMergedClass || slot.isMergedClass);

    if (sameTeacher && !intentionalTeacherMerge) {
      conflicts.push({
        type: 'TEACHER_OVERLAP',
        conflictingSlotId: slot.slotId,
        message: `Assigned teacher is already teaching another class on ${slot.dayOfWeek} (${formatTimeRange12h(slot.startTime, slot.endTime)}). Enable "Merged / Combined Class" if the same teacher is merging classes.`,
      });
    }

    const slotRoom = (slot.room || '').trim().toLowerCase();
    if (normRoom && slotRoom && normRoom === slotRoom && !intentionalTeacherMerge) {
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
