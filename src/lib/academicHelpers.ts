import type { Batch, Course, Enrollment, Student, Teacher, TeacherAssignment } from '../types/mms';
import { resolveBatchRevenuePercents } from './subjectRevenue';

/**
 * Pure helper functions for deterministic course/batch editing, deletion,
 * and teacher assignment synchronization across entities.
 */

export function uniqueIds(ids: string[]): string[] {
  return Array.from(new Set(ids.filter((id) => Boolean(id && id.trim()))));
}

export function addId(list: string[] | undefined, id: string): string[] {
  const current = list ?? [];
  return current.includes(id) ? [...current] : [...current, id];
}

export function removeId(list: string[] | undefined, id: string): string[] {
  return (list ?? []).filter((item) => item !== id);
}

/**
 * Synchronizes a Course's assigned teachers with each Teacher's `courseIds`.
 */
export function syncCourseTeacherLinks(params: {
  course: Course;
  nextTeacherIds: string[];
  teachers: Teacher[];
}): { updatedTeacherIds: string[] } {
  const { course, teachers } = params;
  const validTeacherSet = new Set(teachers.map((t) => t.teacherId));
  const nextIds = uniqueIds(params.nextTeacherIds).filter((tid) => validTeacherSet.has(tid));
  const nextSet = new Set(nextIds);

  course.teacherIds = nextIds;

  for (const teacher of teachers) {
    if (nextSet.has(teacher.teacherId)) {
      teacher.courseIds = addId(teacher.courseIds, course.courseId);
    } else if (teacher.courseIds?.includes(course.courseId)) {
      teacher.courseIds = removeId(teacher.courseIds, course.courseId);
    }
  }

  return { updatedTeacherIds: nextIds };
}

/**
 * Synchronizes a Batch's assigned teachers with each Teacher's `batchIds`
 * and keeps `TeacherAssignment` records up to date.
 */
export function syncBatchTeacherLinks(params: {
  batch: Batch;
  nextTeacherIds: string[];
  teachers: Teacher[];
  teacherAssignments: TeacherAssignment[];
  effectiveDate: string;
}): { updatedTeacherIds: string[] } {
  const { batch, teachers, teacherAssignments, effectiveDate } = params;
  const validTeacherSet = new Set(teachers.map((t) => t.teacherId));
  const teacherMap = new Map(teachers.map((t) => [t.teacherId, t]));

  const subjectConfigs = (batch.subjectConfigs || []).map((cfg) => ({
    subjectId: cfg.subjectId,
    teacherId: cfg.teacherId && validTeacherSet.has(cfg.teacherId) ? cfg.teacherId : undefined,
    monthlyFee: cfg.monthlyFee,
  }));
  if (batch.subjectConfigs) {
    batch.subjectConfigs = subjectConfigs;
    const cfgSubjectIds = uniqueIds(subjectConfigs.map((c) => c.subjectId));
    batch.subjectIds = uniqueIds([...(batch.subjectIds || []), ...cfgSubjectIds]);
  }

  const combined = [...params.nextTeacherIds];
  if (batch.revenueSharingEnabled && batch.revenueTeacherId && validTeacherSet.has(batch.revenueTeacherId)) {
    combined.push(batch.revenueTeacherId);
  }
  for (const cfg of subjectConfigs) {
    if (cfg.teacherId && validTeacherSet.has(cfg.teacherId)) {
      combined.push(cfg.teacherId);
    }
  }
  const nextIds = uniqueIds(combined).filter((tid) => validTeacherSet.has(tid));
  const nextSet = new Set(nextIds);

  batch.teacherIds = nextIds;

  // If revenueTeacherId was removed from batch, clear it
  if (batch.revenueTeacherId && !nextSet.has(batch.revenueTeacherId)) {
    batch.revenueTeacherId = undefined;
  }

  const subjectPairs = subjectConfigs
    .filter((c) => Boolean(c.teacherId))
    .map((c) => ({ subjectId: c.subjectId, teacherId: c.teacherId as string, monthlyFee: c.monthlyFee }));
  const activeSubjectPairKeys = new Set(subjectPairs.map((p) => `${p.teacherId}|${p.subjectId}`));

  // End stale subject-level assignments for this batch
  for (const ta of teacherAssignments) {
    if (ta.batchId === batch.batchId && ta.subjectId && ta.status === 'Active') {
      if (!activeSubjectPairKeys.has(`${ta.teacherId}|${ta.subjectId}`)) {
        ta.status = 'Ended';
      }
    }
  }

  // Upsert active subject-level assignments
  for (const pair of subjectPairs) {
    const teacher = teacherMap.get(pair.teacherId);
    if (!teacher) continue;
    const existingSubAssign = teacherAssignments.find(
      (ta) =>
        ta.teacherId === pair.teacherId &&
        ta.batchId === batch.batchId &&
        ta.subjectId === pair.subjectId &&
        ta.status === 'Active'
    );
    const eligible = batch.revenueSharingEnabled && teacher.compensationCategory === 'REVENUE_SHARING';
    const pcts = resolveBatchRevenuePercents({ batch, teacher });
    if (!existingSubAssign) {
      teacherAssignments.push({
        assignmentId: `TA-${batch.batchId}-${pair.subjectId}-${pair.teacherId}-${Date.now()}`,
        teacherId: pair.teacherId,
        batchId: batch.batchId,
        subjectId: pair.subjectId,
        revenueEligible: eligible,
        teacherSharePercent: pcts.teacherPct,
        mentoriumSharePercent: pcts.mentoriumPct,
        charitySharePercent: pcts.charityPct,
        effectiveDate,
        status: 'Active',
      });
    } else {
      existingSubAssign.revenueEligible = eligible;
      existingSubAssign.teacherSharePercent = pcts.teacherPct;
      existingSubAssign.mentoriumSharePercent = pcts.mentoriumPct;
      existingSubAssign.charitySharePercent = pcts.charityPct;
    }
  }

  for (const teacher of teachers) {
    const isAssigned = nextSet.has(teacher.teacherId);
    if (isAssigned) {
      teacher.batchIds = addId(teacher.batchIds, batch.batchId);
      const hasSubjectAssignment = subjectPairs.some((p) => p.teacherId === teacher.teacherId);
      const existingActive = teacherAssignments.find(
        (ta) =>
          ta.teacherId === teacher.teacherId &&
          ta.batchId === batch.batchId &&
          !ta.subjectId &&
          ta.status === 'Active'
      );
      const pcts = resolveBatchRevenuePercents({ batch, teacher });
      if (!existingActive && !hasSubjectAssignment) {
        teacherAssignments.push({
          assignmentId: `TA-${batch.batchId}-${teacher.teacherId}-${Date.now()}`,
          teacherId: teacher.teacherId,
          batchId: batch.batchId,
          revenueEligible:
            batch.revenueSharingEnabled &&
            teacher.compensationCategory === 'REVENUE_SHARING' &&
            (!batch.revenueTeacherId || batch.revenueTeacherId === teacher.teacherId),
          teacherSharePercent: pcts.teacherPct,
          mentoriumSharePercent: pcts.mentoriumPct,
          charitySharePercent: pcts.charityPct,
          effectiveDate,
          status: 'Active',
        });
      } else if (existingActive) {
        existingActive.revenueEligible =
          batch.revenueSharingEnabled &&
          teacher.compensationCategory === 'REVENUE_SHARING' &&
          (!batch.revenueTeacherId || batch.revenueTeacherId === teacher.teacherId);
        existingActive.teacherSharePercent = pcts.teacherPct;
        existingActive.mentoriumSharePercent = pcts.mentoriumPct;
        existingActive.charitySharePercent = pcts.charityPct;
      }
    } else {
      if (teacher.batchIds.includes(batch.batchId)) {
        teacher.batchIds = removeId(teacher.batchIds, batch.batchId);
      }
      for (const ta of teacherAssignments) {
        if (ta.teacherId === teacher.teacherId && ta.batchId === batch.batchId && ta.status === 'Active') {
          ta.status = 'Ended';
        }
      }
    }
  }

  return { updatedTeacherIds: nextIds };
}

/**
 * Cleans up cross-entity references when a Batch is deleted while preserving
 * financial history (payments, fee obligations, ledger entries).
 */
export function cleanupDeletedBatchReferences(params: {
  batchId: string;
  students: Student[];
  teachers: Teacher[];
  enrollments: Enrollment[];
  teacherAssignments: TeacherAssignment[];
  removedDate: string;
}): { affectedStudents: number; affectedTeachers: number; endedEnrollments: number } {
  const { batchId, students, teachers, enrollments, teacherAssignments, removedDate } = params;
  let affectedStudents = 0;
  let affectedTeachers = 0;
  let endedEnrollments = 0;

  for (const s of students) {
    if (s.batchIds.includes(batchId)) {
      s.batchIds = removeId(s.batchIds, batchId);
      affectedStudents += 1;
    }
  }

  for (const t of teachers) {
    if (t.batchIds.includes(batchId)) {
      t.batchIds = removeId(t.batchIds, batchId);
      affectedTeachers += 1;
    }
  }

  for (const enr of enrollments) {
    if (enr.batchId === batchId && enr.status === 'Active') {
      enr.status = 'Removed';
      enr.removedAt = removedDate;
      endedEnrollments += 1;
    }
  }

  for (const ta of teacherAssignments) {
    if (ta.batchId === batchId && ta.status === 'Active') {
      ta.status = 'Ended';
    }
  }

  return { affectedStudents, affectedTeachers, endedEnrollments };
}

/**
 * Cleans up cross-entity references when a Course is deleted.
 */
export function cleanupDeletedCourseReferences(params: {
  courseId: string;
  students: Student[];
  teachers: Teacher[];
  batches: Batch[];
  subjects: Array<{ courseIds: string[] }>;
}): { affectedBatches: number; affectedTeachers: number } {
  const { courseId, students, teachers, batches, subjects } = params;
  let affectedBatches = 0;
  let affectedTeachers = 0;

  for (const s of students) {
    if (s.courseIds.includes(courseId)) {
      s.courseIds = removeId(s.courseIds, courseId);
    }
  }

  for (const t of teachers) {
    if (t.courseIds?.includes(courseId)) {
      t.courseIds = removeId(t.courseIds, courseId);
      affectedTeachers += 1;
    }
  }

  for (const b of batches) {
    if (b.courseId === courseId) {
      b.courseId = '';
      affectedBatches += 1;
    }
  }

  for (const sub of subjects) {
    if (sub.courseIds.includes(courseId)) {
      sub.courseIds = removeId(sub.courseIds, courseId);
    }
  }

  return { affectedBatches, affectedTeachers };
}

/**
 * Cleans up cross-entity references when a Subject is deleted while preserving
 * historical financial records (payments, obligations, revenue allocations).
 */
export function cleanupDeletedSubjectReferences(params: {
  subjectId: string;
  students: Student[];
  teachers: Teacher[];
  courses: Course[];
  batches: Batch[];
  teacherAssignments: TeacherAssignment[];
}): {
  affectedStudents: number;
  affectedTeachers: number;
  affectedCourses: number;
  affectedBatches: number;
  endedAssignments: number;
} {
  const { subjectId, students, teachers, courses, batches, teacherAssignments } = params;
  let affectedStudents = 0;
  let affectedTeachers = 0;
  let affectedCourses = 0;
  let affectedBatches = 0;
  let endedAssignments = 0;

  for (const s of students) {
    if (s.subjectIds?.includes(subjectId)) {
      s.subjectIds = removeId(s.subjectIds, subjectId);
      affectedStudents += 1;
    }
  }

  for (const t of teachers) {
    if (t.subjectIds?.includes(subjectId)) {
      t.subjectIds = removeId(t.subjectIds, subjectId);
      affectedTeachers += 1;
    }
  }

  for (const c of courses) {
    if (c.subjectIds?.includes(subjectId)) {
      c.subjectIds = removeId(c.subjectIds, subjectId);
      affectedCourses += 1;
    }
  }

  for (const b of batches) {
    let touched = false;
    if (b.subjectIds?.includes(subjectId)) {
      b.subjectIds = removeId(b.subjectIds, subjectId);
      touched = true;
    }
    if (b.subjectConfigs?.some((cfg) => cfg.subjectId === subjectId)) {
      b.subjectConfigs = b.subjectConfigs.filter((cfg) => cfg.subjectId !== subjectId);
      touched = true;
    }
    if (touched) affectedBatches += 1;
  }

  for (const ta of teacherAssignments) {
    if (ta.subjectId === subjectId && ta.status === 'Active') {
      ta.status = 'Ended';
      endedAssignments += 1;
    }
  }

  return {
    affectedStudents,
    affectedTeachers,
    affectedCourses,
    affectedBatches,
    endedAssignments,
  };
}

export const TEACHER_STATUSES = ['Active', 'Inactive', 'Suspended', 'Resigned', 'Archived'] as const;
export const STAFF_STATUSES = ['Active', 'Inactive', 'Suspended', 'Resigned'] as const;

export function isTeacherActive(status: Teacher['status']): boolean {
  return status === 'Active';
}

export function filterTeachers<T extends Pick<Teacher, 'teacherId' | 'fullName' | 'phone' | 'specialization' | 'qualification' | 'status' | 'compensationCategory'>>(
  teachers: T[],
  filters: { search?: string; status?: string; compensationCategory?: string }
): T[] {
  const q = filters.search?.trim().toLowerCase() ?? '';
  return teachers.filter((t) => {
    if (filters.status && filters.status !== 'ALL' && t.status !== filters.status) return false;
    if (
      filters.compensationCategory &&
      filters.compensationCategory !== 'ALL' &&
      t.compensationCategory !== filters.compensationCategory
    ) {
      return false;
    }
    if (q) {
      const hit =
        t.teacherId.toLowerCase().includes(q) ||
        t.fullName.toLowerCase().includes(q) ||
        t.phone.toLowerCase().includes(q) ||
        t.specialization.toLowerCase().includes(q) ||
        t.qualification.toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });
}
