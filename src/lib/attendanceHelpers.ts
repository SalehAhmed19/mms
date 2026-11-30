import type { AttendanceSession, QRToken, UserRole } from '../types/mms';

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
