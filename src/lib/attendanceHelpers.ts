import type { AttendanceSession, AttendanceStatus, QRToken, UserRole } from '../types/mms';

export type AttendancePersonType = 'STUDENT' | 'TEACHER' | 'STAFF';

export interface AttendanceRoleAuthResult {
  allowed: boolean;
  message?: string;
}

/**
 * Enforces institutional policy:
 * Teacher attendance recording & corrections are restricted exclusively to SUPER_ADMIN.
 * Students and Staff attendance remain accessible to authorized attendance roles.
 */
export function canRoleTakeAttendanceForPerson(
  role: UserRole | undefined | null,
  personType: AttendancePersonType
): AttendanceRoleAuthResult {
  if (personType === 'TEACHER' && role !== 'SUPER_ADMIN') {
    return {
      allowed: false,
      message: 'Only Super Administrator can record or modify teacher attendance.',
    };
  }
  return { allowed: true };
}

/**
 * Enforces strict institutional policy:
 * Custom / backdated manual attendance creation AND editing check-in / check-out timestamps
 * are restricted EXCLUSIVELY to SUPER_ADMIN.
 */
export function canRolePerformCustomAttendance(
  role: UserRole | undefined | null
): AttendanceRoleAuthResult {
  if (role !== 'SUPER_ADMIN') {
    return {
      allowed: false,
      message: 'Only Super Administrator can record custom attendance or edit check-in/check-out times.',
    };
  }
  return { allowed: true };
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidIsoDateString(date: string): boolean {
  const m = DATE_RE.exec(date.trim());
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Converts a YYYY-MM-DD date and HH:mm (24h) wall-clock time in Asia/Dhaka (+06:00)
 * into a canonical UTC ISO-8601 timestamp string.
 */
export function buildDhakaTimestamp(date: string, timeHHmm: string): string | null {
  const cleanDate = date.trim();
  const cleanTime = timeHHmm.trim();
  if (!isValidIsoDateString(cleanDate)) return null;
  if (!TIME_RE.test(cleanTime)) return null;
  const parsed = new Date(`${cleanDate}T${cleanTime}:00+06:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

/**
 * Extracts HH:mm (24-hour) wall-clock time in Asia/Dhaka (+06:00) from an ISO timestamp.
 */
export function extractDhakaTimeHHmm(isoTimestamp?: string): string {
  if (!isoTimestamp) return '';
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return '';
  // Asia/Dhaka is fixed UTC+06:00 (no DST)
  const dhakaMs = dt.getTime() + 6 * 60 * 60 * 1000;
  const d = new Date(dhakaMs);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export interface CustomAttendanceValidationResult {
  valid: boolean;
  message?: string;
  entryTimestamp?: string;
  exitTimestamp?: string;
  durationMinutes?: number;
}

export function validateCustomAttendanceTimes(params: {
  date: string;
  status: AttendanceStatus;
  entryTime?: string;
  exitTime?: string;
}): CustomAttendanceValidationResult {
  const cleanDate = (params.date || '').trim();
  if (!isValidIsoDateString(cleanDate)) {
    return { valid: false, message: 'Please select a valid attendance date (YYYY-MM-DD).' };
  }

  const entryRaw = (params.entryTime || '').trim();
  const exitRaw = (params.exitTime || '').trim();
  const requiresEntry =
    params.status === 'Present' ||
    params.status === 'Late' ||
    params.status === 'Left Early' ||
    params.status === 'Incomplete Session';

  if (requiresEntry && !entryRaw) {
    return {
      valid: false,
      message: `Check-in time is required when status is "${params.status}".`,
    };
  }

  if (exitRaw && !entryRaw) {
    return {
      valid: false,
      message: 'Check-in time must be provided whenever check-out time is specified.',
    };
  }

  let entryTimestamp: string | undefined;
  let exitTimestamp: string | undefined;

  if (entryRaw) {
    const built = buildDhakaTimestamp(cleanDate, entryRaw);
    if (!built) {
      return { valid: false, message: 'Invalid check-in time format. Use 24-hour HH:mm.' };
    }
    entryTimestamp = built;
  }

  if (exitRaw) {
    const built = buildDhakaTimestamp(cleanDate, exitRaw);
    if (!built) {
      return { valid: false, message: 'Invalid check-out time format. Use 24-hour HH:mm.' };
    }
    exitTimestamp = built;
  }

  let durationMinutes: number | undefined;
  if (entryTimestamp && exitTimestamp) {
    const diffMs = new Date(exitTimestamp).getTime() - new Date(entryTimestamp).getTime();
    if (diffMs < 0) {
      return {
        valid: false,
        message: 'Check-out time cannot be earlier than check-in time.',
      };
    }
    durationMinutes = Math.round(diffMs / 60000);
  }

  return {
    valid: true,
    entryTimestamp,
    exitTimestamp,
    durationMinutes,
  };
}

export interface AbsentListStudentRef {
  studentId: string;
  fullName: string;
  batchIds?: string[];
  currentClass?: string;
  status: string;
}

export interface AbsentListTeacherRef {
  teacherId: string;
  fullName: string;
  specialization?: string;
  status: string;
}

export interface AbsentListStaffRef {
  staffId: string;
  fullName: string;
  designation?: string;
  attendanceEligible?: boolean;
  status: string;
}

export interface AbsentPersonRecord {
  personId: string;
  fullName: string;
  personType: AttendancePersonType;
  subtitle?: string;
  batchIds?: string[];
  activeQrToken?: string;
  markedAbsentExplicitly: boolean;
}

export function computeDailyAbsentList(params: {
  date: string;
  dailySessions: AttendanceSession[];
  students: AbsentListStudentRef[];
  teachers: AbsentListTeacherRef[];
  staff: AbsentListStaffRef[];
  qrTokens: QRToken[];
  personFilter?: 'ALL' | AttendancePersonType;
}): AbsentPersonRecord[] {
  const {
    date,
    dailySessions,
    students,
    teachers,
    staff,
    qrTokens,
    personFilter = 'ALL',
  } = params;

  const sessionByPersonId = new Map<string, AttendanceSession>();
  for (const s of dailySessions) {
    if (s.date === date) {
      sessionByPersonId.set(s.personId, s);
    }
  }

  const activeQrByPersonId = new Map<string, string>();
  for (const tk of qrTokens) {
    if (tk.status === 'Active' && !activeQrByPersonId.has(tk.personId)) {
      activeQrByPersonId.set(tk.personId, tk.tokenValue);
    }
  }

  const result: AbsentPersonRecord[] = [];

  if (personFilter === 'ALL' || personFilter === 'STUDENT') {
    for (const st of students) {
      if (st.status !== 'Active') continue;
      const session = sessionByPersonId.get(st.studentId);
      if (!session || session.status === 'Absent') {
        result.push({
          personId: st.studentId,
          fullName: st.fullName,
          personType: 'STUDENT',
          subtitle: st.currentClass || (st.batchIds?.length ? `${st.batchIds.length} batch(es)` : 'Student'),
          batchIds: st.batchIds,
          activeQrToken: activeQrByPersonId.get(st.studentId),
          markedAbsentExplicitly: session?.status === 'Absent',
        });
      }
    }
  }

  if (personFilter === 'ALL' || personFilter === 'TEACHER') {
    for (const tc of teachers) {
      if (tc.status !== 'Active') continue;
      const session = sessionByPersonId.get(tc.teacherId);
      if (!session || session.status === 'Absent') {
        result.push({
          personId: tc.teacherId,
          fullName: tc.fullName,
          personType: 'TEACHER',
          subtitle: tc.specialization || 'Faculty Member',
          activeQrToken: activeQrByPersonId.get(tc.teacherId),
          markedAbsentExplicitly: session?.status === 'Absent',
        });
      }
    }
  }

  if (personFilter === 'ALL' || personFilter === 'STAFF') {
    for (const sf of staff) {
      if (sf.status !== 'Active' || sf.attendanceEligible === false) continue;
      const session = sessionByPersonId.get(sf.staffId);
      if (!session || session.status === 'Absent') {
        result.push({
          personId: sf.staffId,
          fullName: sf.fullName,
          personType: 'STAFF',
          subtitle: sf.designation || 'Staff Member',
          activeQrToken: activeQrByPersonId.get(sf.staffId),
          markedAbsentExplicitly: session?.status === 'Absent',
        });
      }
    }
  }

  return result;
}
