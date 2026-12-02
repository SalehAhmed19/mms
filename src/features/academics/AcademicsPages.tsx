import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Lock, Layers, ArrowRightLeft, Pencil, Trash2, Users, X, UserPlus, Search, Sparkles, GripVertical } from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import { useDragReorder } from '../../hooks/useDragReorder';
import type {
  AcademicSession,
  Batch,
  BatchCategory,
  BatchSubjectConfig,
  Course,
  Enrollment,
  EnrollmentMode,
  FeeType,
  Student,
  Subject,
  Teacher,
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
} from '../../components/ui/primitives';
import { formatBdt } from '../../lib/utils';
import { getDhakaDateString } from '../../lib/businessRules';
import {
  calculateBatchPackagePricing,
  resolveBatchSubjects,
  resolveEnrollmentFeePolicy,
} from '../../lib/subjectRevenue';
import { FEATURE_GUIDES } from '../../lib/featureGuides';
import { HelpTooltip } from '../../components/ui/HelpTooltip';
import { SensitiveAmount } from '../../components/ui/SensitiveAmount';
import {
  COMMON_CLASS_OPTIONS,
  COMMON_SUBJECT_PRESETS,
  generateSubjectCode,
  resolveSubjectClassName,
  suggestSubjectCategory,
} from '../../lib/subjectCatalogHelpers';
import { BulkSubjectsModal } from './BulkSubjectsModal';
import { BulkEnrollmentModal } from './BulkEnrollmentModal';

interface AcademicsPayload {
  courses: Course[];
  subjects: Subject[];
  sessions: AcademicSession[];
  batches: Array<Batch & { studentCount: number }>;
  enrollments: Enrollment[];
}

function useAcademicsData(enabled: boolean) {
  return useQuery({
    queryKey: ['academics'],
    queryFn: async () => {
      const res = await apiRequest<AcademicsPayload>('/academics');
      return res.data!;
    },
    enabled,
  });
}

function useTeachersList(enabled: boolean) {
  return useQuery({
    queryKey: ['teachers-min'],
    queryFn: async () => (await apiRequest<{ teachers: Teacher[] }>('/teachers')).data!.teachers,
    enabled,
  });
}

export function CoursesPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();

  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Course | null>(null);
  const [manageTeachersCourseId, setManageTeachersCourseId] = useState<string | null>(null);
  const [teacherToAssign, setTeacherToAssign] = useState('');

  // Form fields
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Academic');
  const [academicLevel, setAcademicLevel] = useState('Secondary (SSC)');
  const [defaultFee, setDefaultFee] = useState('2500');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'Active' | 'Inactive'>('Active');
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<string[]>([]);

  const canRead = can('academics.read');
  const canWrite = can('academics.write');
  const query = useAcademicsData(canRead);
  const teachersQuery = useTeachersList(canRead && can('teachers.read'));

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['academics'] });
    queryClient.invalidateQueries({ queryKey: ['teachers-staff'] });
    queryClient.invalidateQueries({ queryKey: ['teacher-detail'] });
  };

  const openCreateModal = () => {
    setEditingCourse(null);
    setName('');
    setCategory('Academic');
    setAcademicLevel('Secondary (SSC)');
    setDefaultFee('2500');
    setDescription('');
    setStatus('Active');
    setSelectedTeacherIds([]);
    setCourseModalOpen(true);
  };

  const openEditModal = (course: Course) => {
    setEditingCourse(course);
    setName(course.name);
    setCategory(course.category);
    setAcademicLevel(course.academicLevel);
    setDefaultFee(String(course.defaultFee));
    setDescription(course.description || '');
    setStatus(course.status);
    setSelectedTeacherIds(course.teacherIds || []);
    setCourseModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name,
        category,
        academicLevel,
        defaultFee: Number(defaultFee),
        description,
        status,
        teacherIds: selectedTeacherIds,
      };
      if (editingCourse) {
        return apiRequest(`/courses/${editingCourse.courseId}`, { method: 'PATCH', body: payload });
      }
      return apiRequest('/courses', { method: 'POST', body: payload });
    },
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      invalidateAll();
      setCourseModalOpen(false);
      setEditingCourse(null);
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Error', description: err.message }),
  });

  const deleteMutation = useMutation({
    mutationFn: (courseId: string) => apiRequest(`/courses/${courseId}`, { method: 'DELETE' }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      invalidateAll();
      setDeleteTarget(null);
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Delete failed', description: err.message }),
  });

  const assignTeacherMutation = useMutation({
    mutationFn: ({ courseId, teacherId }: { courseId: string; teacherId: string }) =>
      apiRequest(`/courses/${courseId}/teachers`, { method: 'POST', body: { teacherId } }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      invalidateAll();
      setTeacherToAssign('');
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Assignment failed', description: err.message }),
  });

  const removeTeacherMutation = useMutation({
    mutationFn: ({ courseId, teacherId }: { courseId: string; teacherId: string }) =>
      apiRequest(`/courses/${courseId}/teachers/${teacherId}`, { method: 'DELETE' }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      invalidateAll();
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Removal failed', description: err.message }),
  });

  const reorderCoursesMutation = useMutation({
    mutationFn: (orderedIds: string[]) =>
      apiRequest('/courses/reorder', { method: 'POST', body: { orderedIds } }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Course order updated' });
      invalidateAll();
    },
    onError: (err: Error) => {
      courseDrag.resetOptimistic();
      notify({ variant: 'error', title: 'Reorder failed', description: err.message });
    },
  });

  const coursesRaw = query.data?.courses || [];
  const courseDrag = useDragReorder({
    items: coursesRaw,
    getId: (c) => c.courseId,
    enabled: canWrite && !reorderCoursesMutation.isPending,
    onCommit: (orderedIds) => reorderCoursesMutation.mutate(orderedIds),
  });

  if (!canRead) return <AccessRestrictedPanel />;

  const courses = courseDrag.orderedItems;
  const teachers = teachersQuery.data || [];
  const teacherMap = new Map(teachers.map((t) => [t.teacherId, t]));
  const managedCourse = courses.find((c) => c.courseId === manageTeachersCourseId) || null;
  const managedAssignedIds = managedCourse?.teacherIds || [];
  const availableTeachersForCourse = teachers.filter((t) => !managedAssignedIds.includes(t.teacherId));

  return (
    <div>
      <PageHeader
        title="Courses & Programs"
        description="Structured institutional programs with default BDT fee baselines and assigned teachers."
        actions={
          canWrite && (
            <HelpTooltip guide={FEATURE_GUIDES['action-add-course']} placement="bottom">
              <Button size="sm" onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                Add Course
              </Button>
            </HelpTooltip>
          )
        }
      />

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : courses.length === 0 ? (
          <EmptyState title="No courses created yet" description="Create a course to organize batches and teachers." />
        ) : (
          <div className="overflow-x-auto">
            {canWrite && courses.length > 1 && (
              <div className="px-4 py-2 bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] text-[#64748B] flex items-center gap-2">
                <GripVertical className="h-3.5 w-3.5 text-[#4263EB] shrink-0" />
                <span>Drag any course row to change its display serial order.</span>
              </div>
            )}
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  {canWrite && <th className="w-9 pl-3 pr-1 py-3" aria-label="Drag handle" />}
                  <th className="px-4 py-3">Course ID</th>
                  <th className="px-4 py-3">Program Name</th>
                  <th className="px-4 py-3">Assigned Teachers</th>
                  <th className="px-4 py-3">Category / Level</th>
                  <th className="px-4 py-3 text-right">Default Fee</th>
                  <th className="px-4 py-3">Status</th>
                  {canWrite && <th className="px-4 py-3">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {courses.map((c) => {
                  const assignedIds = c.teacherIds || [];
                  const isDragging = courseDrag.isDragging(c.courseId);
                  const isOver = courseDrag.isDragOver(c.courseId);
                  return (
                    <tr
                      key={c.courseId}
                      data-course-id={c.courseId}
                      {...courseDrag.getDragProps(c.courseId)}
                      className={`transition-colors ${
                        isDragging
                          ? 'opacity-45 bg-[#EEF2FF]/60'
                          : isOver
                            ? 'bg-[#EEF2FF]/80 shadow-[inset_0_2px_0_0_#4263EB]'
                            : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {canWrite && (
                        <td className="w-9 pl-3 pr-1 py-3.5 align-middle text-[#94A3B8] hover:text-[#4263EB] cursor-grab active:cursor-grabbing">
                          <GripVertical className="h-4 w-4" aria-label={`Drag to reorder ${c.name}`} />
                        </td>
                      )}
                      <td className="px-4 py-3.5 font-mono font-semibold text-[#4263EB]">{c.courseId}</td>
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-[#172033]">{c.name}</div>
                        {c.description && <div className="text-[12px] text-[#64748B]">{c.description}</div>}
                      </td>
                      <td className="px-4 py-3.5">
                        {assignedIds.length === 0 ? (
                          <span className="text-[12px] text-[#94A3B8]">No teacher assigned</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {assignedIds.map((tid) => {
                              const tc = teacherMap.get(tid);
                              return (
                                <Link
                                  key={tid}
                                  to={`/mms-administration/teachers/${tid}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[#EEF2FF] text-[#243B64] hover:text-[#4263EB] text-[12px] font-medium"
                                >
                                  {tc?.fullName || tid}
                                </Link>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="text-[#172033]">{c.category}</div>
                        <div className="text-[12px] text-[#64748B]">{c.academicLevel}</div>
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-semibold">
                        <SensitiveAmount
                          amount={c.defaultFee}
                          size="sm"
                          label={`${c.name} default fee`}
                          className="font-semibold text-[#172033]"
                        />
                      </td>
                      <td className="px-4 py-3.5"><StatusBadge status={c.status} /></td>
                      {canWrite && (
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-1.5">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                setManageTeachersCourseId(c.courseId);
                                setTeacherToAssign('');
                              }}
                            >
                              <Users className="h-3.5 w-3.5" />
                              Teachers
                            </Button>
                            <Button variant="outline" size="sm" onClick={() => openEditModal(c)}>
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setDeleteTarget(c)}
                              aria-label={`Delete ${c.name}`}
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
      </Card>

      {/* Create / Edit Course Modal */}
      <Modal
        open={courseModalOpen}
        onClose={() => setCourseModalOpen(false)}
        title={editingCourse ? `Edit Course — ${editingCourse.courseId}` : 'Create Course'}
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setCourseModalOpen(false)}>Cancel</Button>
            <Button size="sm" onClick={() => saveMutation.mutate()} loading={saveMutation.isPending}>
              {editingCourse ? 'Save Changes' : 'Save Course'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label="Course Name" required>
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="e.g. HSC Science Foundation" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Category" required>
              <input value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Academic Level" required>
              <input value={academicLevel} onChange={(e) => setAcademicLevel(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Default Monthly Fee (BDT)" required>
              <input type="number" value={defaultFee} onChange={(e) => setDefaultFee(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Status" required>
              <select value={status} onChange={(e) => setStatus(e.target.value as 'Active' | 'Inactive')} className={selectClass}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </Field>
          </div>
          <Field label="Description">
            <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
          </Field>
          {teachers.length > 0 && (
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] space-y-2">
              <div className="text-[12px] font-semibold text-[#243B64]">Assigned Teachers</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto">
                {teachers.map((t) => {
                  const checked = selectedTeacherIds.includes(t.teacherId);
                  return (
                    <label key={t.teacherId} className="flex items-center gap-2 text-[13px] text-[#172033]">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedTeacherIds((prev) =>
                            checked ? prev.filter((id) => id !== t.teacherId) : [...prev, t.teacherId]
                          )
                        }
                      />
                      <span className="truncate">
                        {t.fullName} <span className="font-mono text-[11px] text-[#64748B]">({t.teacherId})</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Manage Course Teachers Modal */}
      <Modal
        open={Boolean(managedCourse)}
        onClose={() => setManageTeachersCourseId(null)}
        title={`Manage Course Teachers — ${managedCourse?.name || ''}`}
        description="Assign new teachers to this course or remove currently assigned teachers."
      >
        {managedCourse && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[#64748B]">
                Assigned Teachers ({managedAssignedIds.length})
              </div>
              {managedAssignedIds.length === 0 ? (
                <div className="p-4 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] text-[13px] text-[#64748B]">
                  No teachers are currently assigned to this course.
                </div>
              ) : (
                <div className="space-y-2">
                  {managedAssignedIds.map((tid) => {
                    const tc = teacherMap.get(tid);
                    return (
                      <div
                        key={tid}
                        className="flex items-center justify-between gap-2 p-3 rounded-[10px] border border-[#E7EBF2] bg-[#F8FAFC]"
                      >
                        <div>
                          <Link
                            to={`/mms-administration/teachers/${tid}`}
                            className="font-semibold text-[13px] text-[#172033] hover:text-[#4263EB]"
                          >
                            {tc?.fullName || tid}
                          </Link>
                          <div className="text-[12px] text-[#64748B]">
                            <span className="font-mono text-[#4263EB]">{tid}</span>
                            {tc?.specialization ? ` · ${tc.specialization}` : ''}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            removeTeacherMutation.mutate({ courseId: managedCourse.courseId, teacherId: tid })
                          }
                          loading={removeTeacherMutation.isPending}
                        >
                          <X className="h-3.5 w-3.5 text-[#D94848]" />
                          Remove
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-[#E7EBF2] space-y-2">
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[#64748B]">
                Assign a Teacher
              </div>
              {availableTeachersForCourse.length === 0 ? (
                <p className="text-[13px] text-[#64748B]">All registered teachers are already assigned to this course.</p>
              ) : (
                <div className="flex items-center gap-2">
                  <select
                    value={teacherToAssign}
                    onChange={(e) => setTeacherToAssign(e.target.value)}
                    className={selectClass}
                  >
                    <option value="">Select teacher to assign</option>
                    {availableTeachersForCourse.map((t) => (
                      <option key={t.teacherId} value={t.teacherId}>
                        {t.fullName} ({t.teacherId}) — {t.specialization}
                        {t.status !== 'Active' ? ` [${t.status}]` : ''}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    disabled={!teacherToAssign}
                    onClick={() =>
                      assignTeacherMutation.mutate({
                        courseId: managedCourse.courseId,
                        teacherId: teacherToAssign,
                      })
                    }
                    loading={assignTeacherMutation.isPending}
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Assign
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Course Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Course"
        description={`Are you sure you want to delete "${deleteTarget?.name || ''}" (${deleteTarget?.courseId || ''})?`}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.courseId)}
              loading={deleteMutation.isPending}
            >
              Confirm Delete Course
            </Button>
          </div>
        }
      >
        <p className="text-[13px] text-[#64748B]">
          This removes the course from the catalog and unlinks it from assigned teachers, subjects, and batches.
          Existing student financial records and payments remain preserved for audit integrity.
        </p>
      </Modal>
    </div>
  );
}

export function SubjectsPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Subject | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');

  const [subjectClass, setSubjectClass] = useState('Class 8');
  const [code, setCode] = useState('');
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Science');
  const [defaultSubjectFee, setDefaultSubjectFee] = useState('500');
  const [status, setStatus] = useState<'Active' | 'Inactive'>('Active');

  const canRead = can('academics.read');
  const canWrite = can('academics.write');
  const query = useAcademicsData(canRead);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['academics'] });
    queryClient.invalidateQueries({ queryKey: ['students'] });
    queryClient.invalidateQueries({ queryKey: ['teachers-staff'] });
    queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
  };

  const openCreateModal = () => {
    setEditingSubject(null);
    setSubjectClass(classFilter !== 'ALL' ? classFilter : 'Class 8');
    setCode('');
    setCodeManuallyEdited(false);
    setName('');
    setCategory('General');
    setDefaultSubjectFee('500');
    setStatus('Active');
    setModalOpen(true);
  };

  const openEditModal = (sub: Subject) => {
    setEditingSubject(sub);
    setSubjectClass(resolveSubjectClassName(sub));
    setCode(sub.code);
    setCodeManuallyEdited(true);
    setName(sub.name);
    setCategory(sub.category);
    setDefaultSubjectFee(String(sub.defaultSubjectFee));
    setStatus(sub.status);
    setModalOpen(true);
  };

  const handleNameChange = (nextName: string) => {
    setName(nextName);
    if (!editingSubject) {
      const suggestedCat = suggestSubjectCategory(nextName, '');
      if (suggestedCat) setCategory(suggestedCat);
      if (!codeManuallyEdited) {
        setCode(generateSubjectCode(nextName, subjectClass));
      }
    }
  };

  const handleClassChange = (nextClass: string) => {
    setSubjectClass(nextClass);
    if (!editingSubject && !codeManuallyEdited && name.trim()) {
      setCode(generateSubjectCode(name, nextClass));
    }
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const resolvedClass = subjectClass.trim() || 'All Classes';
      const payload = {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        className: resolvedClass,
        academicLevels: [resolvedClass],
        category: category.trim(),
        defaultSubjectFee: Number(defaultSubjectFee),
        status,
      };
      if (editingSubject) {
        return apiRequest(`/subjects/${editingSubject.subjectId}`, { method: 'PATCH', body: payload });
      }
      return apiRequest('/subjects', { method: 'POST', body: payload });
    },
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      invalidateAll();
      setModalOpen(false);
      setEditingSubject(null);
      setCode('');
      setName('');
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Error', description: err.message }),
  });

  const deleteMutation = useMutation({
    mutationFn: (subjectId: string) => apiRequest(`/subjects/${subjectId}`, { method: 'DELETE' }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      invalidateAll();
      setDeleteTarget(null);
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Delete failed', description: err.message }),
  });

  const subjects = query.data?.subjects || [];

  const classOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of subjects) {
      const cls = resolveSubjectClassName(s);
      counts.set(cls, (counts.get(cls) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [subjects]);

  const filteredSubjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return subjects.filter((sub) => {
      const cls = resolveSubjectClassName(sub);
      if (classFilter !== 'ALL' && cls !== classFilter) return false;
      if (q) {
        const hit =
          sub.code.toLowerCase().includes(q) ||
          sub.name.toLowerCase().includes(q) ||
          cls.toLowerCase().includes(q) ||
          sub.category.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [subjects, classFilter, searchQuery]);

  const reorderSubjectsMutation = useMutation({
    mutationFn: (orderedIds: string[]) =>
      apiRequest('/subjects/reorder', { method: 'POST', body: { orderedIds } }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Subject order updated' });
      invalidateAll();
    },
    onError: (err: Error) => {
      subjectDrag.resetOptimistic();
      notify({ variant: 'error', title: 'Reorder failed', description: err.message });
    },
  });

  const subjectDrag = useDragReorder({
    items: filteredSubjects,
    getId: (sub) => sub.subjectId,
    enabled: canWrite && !reorderSubjectsMutation.isPending,
    onCommit: (orderedIds) => reorderSubjectsMutation.mutate(orderedIds),
  });

  if (!canRead) return <AccessRestrictedPanel />;

  return (
    <div>
      <PageHeader
        title="Subjects Catalog"
        description="Organize subjects by class with automatic class-specific codes (e.g. MATH-C8, SCI-C9) for per-subject billing and 66% teacher shares."
        actions={
          canWrite && (
            <>
              <HelpTooltip guide={FEATURE_GUIDES['action-add-subject']} placement="bottom">
                <Button variant="outline" size="sm" onClick={openCreateModal}>
                  <Plus className="h-4 w-4" />
                  Add Subject
                </Button>
              </HelpTooltip>
              <HelpTooltip guide={FEATURE_GUIDES['action-bulk-subjects']} placement="bottom">
                <Button size="sm" onClick={() => setBulkOpen(true)}>
                  <Sparkles className="h-4 w-4" />
                  Add by Class
                </Button>
              </HelpTooltip>
            </>
          )
        }
      />

      {/* Search & Class Filter Bar */}
      {subjects.length > 0 && (
        <Card className="p-4 mb-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative sm:col-span-2">
              <Search className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                aria-label="Search subjects"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by code, subject name, class, or category..."
                className={`${inputClass} pl-9`}
              />
            </div>
            <select
              aria-label="Filter subjects by class"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className={selectClass}
            >
              <option value="ALL">All Classes ({subjects.length})</option>
              {classOptions.map(([cls, count]) => (
                <option key={cls} value={cls}>
                  {cls} ({count})
                </option>
              ))}
            </select>
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : subjects.length === 0 ? (
          <EmptyState
            title="No subjects in catalog yet"
            description="Add common subjects (Math, Science, English) by class in one click, or create an individual subject."
            action={
              canWrite && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button size="sm" onClick={() => setBulkOpen(true)}>
                    <Sparkles className="h-4 w-4" />
                    Add by Class
                  </Button>
                  <Button variant="outline" size="sm" onClick={openCreateModal}>
                    <Plus className="h-4 w-4" />
                    Add Single Subject
                  </Button>
                </div>
              )
            }
          />
        ) : filteredSubjects.length === 0 ? (
          <EmptyState
            title="No subjects match your filter"
            description="Try selecting another class or clearing your search query."
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setClassFilter('ALL');
                }}
              >
                Clear Filters
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            {canWrite && subjectDrag.orderedItems.length > 1 && (
              <div className="px-4 py-2 bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] text-[#64748B] flex items-center gap-2">
                <GripVertical className="h-3.5 w-3.5 text-[#4263EB] shrink-0" />
                <span>Drag any subject row to change its catalog serial order.</span>
              </div>
            )}
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  {canWrite && <th className="w-9 pl-3 pr-1 py-3" aria-label="Drag handle" />}
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Subject Name</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">Per-Subject Fee</th>
                  <th className="px-4 py-3">Status</th>
                  {canWrite && <th className="px-4 py-3">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {subjectDrag.orderedItems.map((sub) => {
                  const clsLabel = resolveSubjectClassName(sub);
                  const isDragging = subjectDrag.isDragging(sub.subjectId);
                  const isOver = subjectDrag.isDragOver(sub.subjectId);
                  return (
                    <tr
                      key={sub.subjectId}
                      data-subject-id={sub.subjectId}
                      {...subjectDrag.getDragProps(sub.subjectId)}
                      className={`transition-colors ${
                        isDragging
                          ? 'opacity-45 bg-[#EEF2FF]/60'
                          : isOver
                            ? 'bg-[#EEF2FF]/80 shadow-[inset_0_2px_0_0_#4263EB]'
                            : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {canWrite && (
                        <td className="w-9 pl-3 pr-1 py-3.5 align-middle text-[#94A3B8] hover:text-[#4263EB] cursor-grab active:cursor-grabbing">
                          <GripVertical className="h-4 w-4" aria-label={`Drag to reorder ${sub.name}`} />
                        </td>
                      )}
                      <td className="px-4 py-3.5 font-mono font-semibold text-[#4263EB] whitespace-nowrap">
                        {sub.code}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] bg-[#F1F5F9] text-[#243B64] text-[12px] font-medium">
                          {clsLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-[#172033]">{sub.name}</td>
                      <td className="px-4 py-3.5 text-[#64748B]">{sub.category}</td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-medium">
                        <SensitiveAmount
                          amount={sub.defaultSubjectFee}
                          size="sm"
                          label={`${sub.name} subject fee`}
                          className="font-medium text-[#172033]"
                        />
                      </td>
                      <td className="px-4 py-3.5"><StatusBadge status={sub.status} /></td>
                      {canWrite && (
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-1.5">
                            <HelpTooltip guide={FEATURE_GUIDES['action-edit-subject']} placement="top">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => openEditModal(sub)}
                                aria-label={`Edit ${sub.code} ${sub.name}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Edit
                              </Button>
                            </HelpTooltip>
                            <HelpTooltip guide={FEATURE_GUIDES['action-delete-subject']} placement="top">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setDeleteTarget(sub)}
                                aria-label={`Delete ${sub.code} ${sub.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-[#D94848]" />
                              </Button>
                            </HelpTooltip>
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
      </Card>

      {/* Create / Edit Single Subject Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingSubject(null);
        }}
        title={editingSubject ? `Edit Subject — ${editingSubject.subjectId}` : 'Add Single Subject'}
        description={
          editingSubject
            ? 'Update class, subject code, name, category, default monthly fee, or status.'
            : 'Pick a class and common subject (or type custom). The class-specific code auto-generates and remains editable.'
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setModalOpen(false);
                setEditingSubject(null);
              }}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => saveMutation.mutate()}
              loading={saveMutation.isPending}
              disabled={!code.trim() || !name.trim() || !category.trim()}
            >
              {editingSubject ? 'Save Changes' : 'Save Subject'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Class / Level" required helperText="Select or type any custom class">
              <input
                type="text"
                list="single-subject-class-options"
                value={subjectClass}
                onChange={(e) => handleClassChange(e.target.value)}
                className={inputClass}
                placeholder="e.g. Class 8, Class 9 (EV), HSC 1st Year"
              />
              <datalist id="single-subject-class-options">
                {COMMON_CLASS_OPTIONS.map((cls) => (
                  <option key={cls} value={cls} />
                ))}
              </datalist>
            </Field>
            <Field label="Category" required>
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={inputClass}
                placeholder="e.g. Science, General, Language"
              />
            </Field>
          </div>

          <Field label="Subject Name" required helperText="Pick a common subject below or type any custom name">
            <input
              type="text"
              list="single-subject-name-options"
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              className={inputClass}
              placeholder="e.g. Mathematics, Science, English"
            />
            <datalist id="single-subject-name-options">
              {COMMON_SUBJECT_PRESETS.map((p) => (
                <option key={p.name} value={p.name} />
              ))}
            </datalist>
          </Field>

          {!editingSubject && (
            <div className="flex flex-wrap gap-1.5">
              {COMMON_SUBJECT_PRESETS.slice(0, 8).map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => handleNameChange(preset.name)}
                  className={`px-2.5 py-1 rounded-[6px] border text-[11px] font-medium transition-colors cursor-pointer ${
                    name.toLowerCase() === preset.name.toLowerCase()
                      ? 'bg-[#EEF2FF] border-[#4263EB]/40 text-[#4263EB]'
                      : 'bg-[#F8FAFC] border-[#E7EBF2] text-[#475569] hover:border-[#CBD5E1] hover:text-[#172033]'
                  }`}
                >
                  {preset.name}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Subject Code" required>
              <div className="flex items-center gap-1.5">
                <input
                  value={code}
                  onChange={(e) => {
                    setCodeManuallyEdited(true);
                    setCode(e.target.value);
                  }}
                  className={`${inputClass} font-mono uppercase`}
                  placeholder="e.g. MATH-C8"
                />
                {name.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setCodeManuallyEdited(false);
                      setCode(generateSubjectCode(name, subjectClass));
                    }}
                    className="h-9 px-2.5 rounded-[8px] border border-[#E7EBF2] bg-[#F8FAFC] text-[11px] font-semibold text-[#4263EB] hover:bg-[#EEF2FF] shrink-0 cursor-pointer"
                    title="Auto-generate code from subject name and class"
                  >
                    Auto
                  </button>
                )}
              </div>
            </Field>
            <Field label="Default Fee (BDT)" required>
              <input
                type="number"
                min={0}
                value={defaultSubjectFee}
                onChange={(e) => setDefaultSubjectFee(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Status" required>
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
        </div>
      </Modal>

      {/* Bulk Class-Wise Subject Generator Modal */}
      <BulkSubjectsModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        existingSubjects={subjects}
        onCreated={(message) => {
          notify({ variant: 'success', title: message });
          invalidateAll();
        }}
        onError={(message) => {
          notify({ variant: 'error', title: 'Bulk creation failed', description: message });
        }}
      />

      {/* Delete Subject Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Subject"
        description={`Are you sure you want to remove "${deleteTarget?.name || ''}" (${deleteTarget?.code || ''})?`}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.subjectId)}
              loading={deleteMutation.isPending}
            >
              Confirm Delete Subject
            </Button>
          </div>
        }
      >
        <p className="text-[13px] text-[#64748B] leading-relaxed">
          This removes the subject from the catalog and unlinks it from batches, courses, students, and active teacher assignments.
          Historical payment records and revenue allocations remain preserved for audit integrity.
        </p>
      </Modal>
    </div>
  );
}

export function BatchesPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();

  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<(Batch & { studentCount: number }) | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<(Batch & { studentCount: number }) | null>(null);
  const [manageTeachersBatchId, setManageTeachersBatchId] = useState<string | null>(null);
  const [teacherToAssign, setTeacherToAssign] = useState('');
  const [assignAsRevenueLead, setAssignAsRevenueLead] = useState(false);

  // Batch form fields
  const [name, setName] = useState('');
  const [category, setCategory] = useState<BatchCategory>('Regular Batch');
  const [courseId, setCourseId] = useState('CRS-001');
  const [className, setClassName] = useState('Class 10');
  const [schedule, setSchedule] = useState('Sun, Tue, Thu · 4:00 PM');
  const [monthlyFee, setMonthlyFee] = useState('2500');
  const [feeType, setFeeType] = useState<FeeType>('BATCH_BASED');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [status, setStatus] = useState<'Active' | 'Inactive' | 'Completed'>('Active');
  const [revenueSharingEnabled, setRevenueSharingEnabled] = useState(true);
  const [revenueTeacherId, setRevenueTeacherId] = useState('');
  const [customRevenueShareEnabled, setCustomRevenueShareEnabled] = useState(false);
  const [teacherSharePercent, setTeacherSharePercent] = useState('66');
  const [mentoriumSharePercent, setMentoriumSharePercent] = useState('33');
  const [charitySharePercent, setCharitySharePercent] = useState('1');
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<string[]>([]);
  const [subjectConfigs, setSubjectConfigs] = useState<BatchSubjectConfig[]>([]);
  const [subjectToAdd, setSubjectToAdd] = useState('');

  const canRead = can('academics.read');
  const canWrite = can('academics.write');
  const canPrivate = can('batches.private');
  const query = useAcademicsData(canRead);
  const teachersQuery = useTeachersList(canRead && can('teachers.read'));

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['academics'] });
    queryClient.invalidateQueries({ queryKey: ['teachers-staff'] });
    queryClient.invalidateQueries({ queryKey: ['teacher-detail'] });
    queryClient.invalidateQueries({ queryKey: ['students'] });
    queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
  };

  const openCreateModal = () => {
    setEditingBatch(null);
    setName('');
    setCategory('Regular Batch');
    setCourseId(query.data?.courses?.[0]?.courseId || '');
    setClassName('Class 10');
    setSchedule('Sun, Tue, Thu · 4:00 PM');
    setMonthlyFee('2500');
    setFeeType('PER_SUBJECT');
    setVisibility('PUBLIC');
    setStatus('Active');
    setRevenueSharingEnabled(true);
    setRevenueTeacherId('');
    setCustomRevenueShareEnabled(false);
    setTeacherSharePercent('66');
    setMentoriumSharePercent('33');
    setCharitySharePercent('1');
    setSelectedTeacherIds([]);
    setSubjectConfigs([]);
    setSubjectToAdd('');
    setBatchModalOpen(true);
  };

  const openEditModal = (batch: Batch & { studentCount: number }) => {
    setEditingBatch(batch);
    setName(batch.name);
    setCategory(batch.category);
    setCourseId(batch.courseId || '');
    setClassName(batch.className);
    setSchedule(batch.schedule);
    setMonthlyFee(String(batch.monthlyFee));
    setFeeType(batch.feeType);
    setVisibility(batch.visibility);
    setStatus(batch.status);
    setRevenueSharingEnabled(batch.revenueSharingEnabled);
    setRevenueTeacherId(batch.revenueTeacherId || '');
    setCustomRevenueShareEnabled(Boolean(batch.customRevenueShareEnabled));
    setTeacherSharePercent(String(batch.teacherSharePercent ?? 66));
    setMentoriumSharePercent(String(batch.mentoriumSharePercent ?? 33));
    setCharitySharePercent(String(batch.charitySharePercent ?? 1));
    setSelectedTeacherIds(batch.teacherIds || []);
    const resolved = resolveBatchSubjects({
      batch,
      subjects: query.data?.subjects || [],
    });
    setSubjectConfigs(
      resolved.map((r) => ({
        subjectId: r.subjectId,
        teacherId: r.teacherId || '',
        monthlyFee: r.monthlyFee,
      }))
    );
    setSubjectToAdd('');
    setBatchModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const cleanedConfigs = subjectConfigs.map((cfg) => ({
        subjectId: cfg.subjectId,
        teacherId: cfg.teacherId || undefined,
        monthlyFee: cfg.monthlyFee !== undefined ? Number(cfg.monthlyFee) : undefined,
      }));
      const mergedTeacherIds = Array.from(
        new Set([
          ...selectedTeacherIds,
          ...cleanedConfigs.map((c) => c.teacherId).filter((id): id is string => Boolean(id)),
        ])
      );
      const payload = {
        name,
        category,
        courseId,
        className,
        schedule,
        startDate: editingBatch?.startDate || getDhakaDateString(),
        feeType,
        monthlyFee: Number(monthlyFee),
        visibility,
        status,
        revenueSharingEnabled,
        revenueTeacherId: revenueSharingEnabled ? revenueTeacherId || undefined : undefined,
        customRevenueShareEnabled: revenueSharingEnabled ? customRevenueShareEnabled : false,
        teacherSharePercent:
          revenueSharingEnabled && customRevenueShareEnabled ? Number(teacherSharePercent) : undefined,
        mentoriumSharePercent:
          revenueSharingEnabled && customRevenueShareEnabled ? Number(mentoriumSharePercent) : undefined,
        charitySharePercent:
          revenueSharingEnabled && customRevenueShareEnabled ? Number(charitySharePercent) : undefined,
        subjectIds: cleanedConfigs.map((c) => c.subjectId),
        subjectConfigs: cleanedConfigs,
        teacherIds: mergedTeacherIds,
      };
      if (editingBatch) {
        return apiRequest(`/batches/${editingBatch.batchId}`, { method: 'PATCH', body: payload });
      }
      return apiRequest('/batches', { method: 'POST', body: payload });
    },
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      invalidateAll();
      setBatchModalOpen(false);
      setEditingBatch(null);
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Error', description: err.message }),
  });

  const deleteMutation = useMutation({
    mutationFn: (batchId: string) => apiRequest(`/batches/${batchId}`, { method: 'DELETE' }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      invalidateAll();
      setDeleteTarget(null);
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Delete failed', description: err.message }),
  });

  const assignTeacherMutation = useMutation({
    mutationFn: ({
      batchId,
      teacherId,
      setAsRevenueTeacher,
    }: {
      batchId: string;
      teacherId: string;
      setAsRevenueTeacher: boolean;
    }) =>
      apiRequest(`/batches/${batchId}/teachers`, {
        method: 'POST',
        body: { teacherId, setAsRevenueTeacher },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      invalidateAll();
      setTeacherToAssign('');
      setAssignAsRevenueLead(false);
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Assignment failed', description: err.message }),
  });

  const removeTeacherMutation = useMutation({
    mutationFn: ({ batchId, teacherId }: { batchId: string; teacherId: string }) =>
      apiRequest(`/batches/${batchId}/teachers/${teacherId}`, { method: 'DELETE' }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      invalidateAll();
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Removal failed', description: err.message }),
  });

  const reorderBatchesMutation = useMutation({
    mutationFn: (orderedIds: string[]) =>
      apiRequest('/batches/reorder', { method: 'POST', body: { orderedIds } }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Batch card order updated' });
      invalidateAll();
    },
    onError: (err: Error) => {
      batchDrag.resetOptimistic();
      notify({ variant: 'error', title: 'Reorder failed', description: err.message });
    },
  });

  const batchesRaw = query.data?.batches || [];
  const batchDrag = useDragReorder({
    items: batchesRaw,
    getId: (b) => b.batchId,
    enabled: canWrite && !reorderBatchesMutation.isPending,
    onCommit: (orderedIds) => reorderBatchesMutation.mutate(orderedIds),
  });

  if (!canRead) return <AccessRestrictedPanel />;

  const batches = batchDrag.orderedItems;
  const courses = query.data?.courses || [];
  const subjects = query.data?.subjects || [];
  const teachers = teachersQuery.data || [];
  const courseMap = new Map(courses.map((c) => [c.courseId, c.name]));
  const subjectMap = new Map(subjects.map((s) => [s.subjectId, s]));
  const teacherMap = new Map(teachers.map((t) => [t.teacherId, t]));

  const availableSubjectsForBatch = subjects.filter(
    (s) => !subjectConfigs.some((c) => c.subjectId === s.subjectId)
  );
  const subjectFeesTotal = subjectConfigs.reduce((sum, cfg) => {
    const fee = cfg.monthlyFee ?? subjectMap.get(cfg.subjectId)?.defaultSubjectFee ?? 0;
    return sum + (Number.isFinite(fee) ? fee : 0);
  }, 0);

  const handleAddSubjectToBatch = (subjectId: string) => {
    if (!subjectId || subjectConfigs.some((c) => c.subjectId === subjectId)) return;
    const sub = subjectMap.get(subjectId);
    const next = [
      ...subjectConfigs,
      {
        subjectId,
        teacherId: '',
        monthlyFee: sub?.defaultSubjectFee ?? 0,
      },
    ];
    setSubjectConfigs(next);
    setSubjectToAdd('');
    if (!editingBatch || feeType === 'PER_SUBJECT') {
      const nextSum = next.reduce((sum, c) => sum + (Number(c.monthlyFee) || 0), 0);
      if (nextSum > 0) setMonthlyFee(String(nextSum));
    }
  };

  const managedBatch = batches.find((b) => b.batchId === manageTeachersBatchId) || null;
  const managedTeacherIds = managedBatch?.teacherIds || [];
  const availableTeachersForBatch = teachers.filter((t) => !managedTeacherIds.includes(t.teacherId));
  const selectedTeacherObj = teachers.find((t) => t.teacherId === teacherToAssign);

  return (
    <div>
      <PageHeader
        title="Batches & Private Cohorts"
        description="Manage regular, exam-prep, and restricted private batches, assign teachers, and configure 66:33:1 revenue sharing."
        actions={
          canWrite && (
            <HelpTooltip guide={FEATURE_GUIDES['action-add-batch']} placement="bottom">
              <Button size="sm" onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                Create Batch
              </Button>
            </HelpTooltip>
          )
        }
      />

      {query.isLoading ? (
        <Card><LoadingSkeleton rows={4} /></Card>
      ) : batches.length === 0 ? (
        <Card className="p-8">
          <EmptyState title="No batches found" description="Create your first academic batch to enroll students and assign teachers." />
        </Card>
      ) : (
        <div className="space-y-3">
          {canWrite && batches.length > 1 && (
            <div className="px-3.5 py-2 rounded-[10px] bg-white border border-[#E7EBF2] text-[12px] text-[#64748B] flex items-center gap-2">
              <GripVertical className="h-3.5 w-3.5 text-[#4263EB] shrink-0" />
              <span>Drag any batch card to rearrange its serial order. Changes save automatically.</span>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {batches.map((b) => {
              const isDragging = batchDrag.isDragging(b.batchId);
              const isOver = batchDrag.isDragOver(b.batchId);
              return (
                <div
                  key={b.batchId}
                  data-batch-id={b.batchId}
                  {...batchDrag.getDragProps(b.batchId)}
                  className={`rounded-[12px] transition-all ${
                    isDragging
                      ? 'opacity-45 scale-[0.99]'
                      : isOver
                        ? 'ring-2 ring-[#4263EB] ring-offset-2'
                        : ''
                  }`}
                >
                  <Card className="p-5 h-full flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          {canWrite && (
                            <span
                              className="mt-0.5 text-[#94A3B8] hover:text-[#4263EB] cursor-grab active:cursor-grabbing shrink-0"
                              title="Drag to reorder batch card"
                            >
                              <GripVertical className="h-4 w-4" aria-label={`Drag to reorder ${b.name}`} />
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="font-mono text-[11px] font-semibold text-[#4263EB]">{b.batchId}</div>
                            <h3 className="text-[16px] font-semibold text-[#172033] mt-0.5 flex items-center gap-1.5">
                              {b.name}
                              {b.visibility === 'PRIVATE' && (
                                <Lock className="h-3.5 w-3.5 text-[#D99020]" aria-label="Private Batch" />
                              )}
                            </h3>
                          </div>
                        </div>
                        <StatusBadge status={b.status} />
                      </div>
                <p className="text-[12px] text-[#64748B] mt-1">
                  {b.category} · {b.className}
                  {b.courseId && courseMap.get(b.courseId) ? ` · ${courseMap.get(b.courseId)}` : ''}
                </p>
                <p className="text-[13px] text-[#172033] mt-2">{b.schedule}</p>

                {/* Subjects & Subject-Wise Teachers Strip */}
                {(() => {
                  const batchSubs = resolveBatchSubjects({ batch: b, subjects });
                  if (batchSubs.length === 0) return null;
                  return (
                    <div className="mt-3 pt-3 border-t border-[#F1F5F9]">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-1.5">
                        Subjects & Per-Subject Fees ({batchSubs.length})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {batchSubs.map((sub) => {
                          const tc = sub.teacherId ? teacherMap.get(sub.teacherId) : undefined;
                          const isShare =
                            b.revenueSharingEnabled && tc?.compensationCategory === 'REVENUE_SHARING';
                          return (
                            <span
                              key={sub.subjectId}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[#F8FAFC] border border-[#E7EBF2] text-[11px] text-[#172033]"
                            >
                              <span className="font-semibold">{sub.subjectName}</span>
                              <SensitiveAmount
                                amount={sub.monthlyFee}
                                size="sm"
                                label={`${sub.subjectName} monthly fee`}
                                className="text-[11px] text-[#64748B]"
                              />
                              {tc && (
                                <span className="text-[#475569]">
                                  ·{' '}
                                  {(() => {
                                    const parts = tc.fullName.trim().split(/\s+/);
                                    return parts.length > 1 && /^(dr|md|prof|mr|ms|mrs)\.?$/i.test(parts[0])
                                      ? `${parts[0]} ${parts[1]}`
                                      : parts[0];
                                  })()}
                                </span>
                              )}
                              {isShare && (
                                <span
                                  className={`text-[10px] font-bold px-1 rounded ${
                                    b.customRevenueShareEnabled
                                      ? 'text-[#B45309] bg-[#FEF3C7]'
                                      : 'text-[#4263EB] bg-[#EEF2FF]'
                                  }`}
                                >
                                  {b.customRevenueShareEnabled ? (b.teacherSharePercent ?? 66) : 66}%
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* Assigned Teachers Strip */}
                <div className="mt-3 pt-3 border-t border-[#F1F5F9]">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-1.5">
                    Assigned Teachers ({b.teacherIds.length})
                  </div>
                  {b.teacherIds.length === 0 ? (
                    <span className="text-[12px] text-[#94A3B8]">No teacher assigned</span>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {b.teacherIds.map((tid) => {
                        const tc = teacherMap.get(tid);
                        const isRevLead =
                          b.revenueSharingEnabled &&
                          (b.revenueTeacherId === tid ||
                            (tc?.compensationCategory === 'REVENUE_SHARING' &&
                              (b.subjectConfigs || []).some((sc) => sc.teacherId === tid)));
                        return (
                          <Link
                            key={tid}
                            to={`/mms-administration/teachers/${tid}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[#F8FAFC] border border-[#E7EBF2] hover:border-[#4263EB] text-[12px] font-medium text-[#172033]"
                          >
                            <span>{tc?.fullName || tid}</span>
                            {isRevLead && (
                              <span
                                className={`text-[10px] font-bold px-1 rounded ${
                                  b.customRevenueShareEnabled
                                    ? 'text-[#B45309] bg-[#FEF3C7]'
                                    : 'text-[#4263EB] bg-[#EEF2FF]'
                                }`}
                              >
                                {b.customRevenueShareEnabled ? (b.teacherSharePercent ?? 66) : 66}%
                              </span>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                {(() => {
                  const pricing = calculateBatchPackagePricing({ batch: b, subjects });
                  return (
                    <div className="pt-3 border-t border-[#E7EBF2] space-y-1.5 text-[13px]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <SensitiveAmount
                            amount={pricing.packageFee}
                            suffix="/mo"
                            size="md"
                            label={`${b.name} monthly package fee`}
                            className="text-[15px] font-bold text-[#172033]"
                          />
                          {pricing.hasPackageDiscount && (
                            <SensitiveAmount
                              size="sm"
                              label={`${b.name} subject-wise total fee`}
                              className="text-[12px] font-medium text-[#94A3B8]"
                            >
                              <span className="line-through">{formatBdt(pricing.subjectWiseTotal)}</span>
                            </SensitiveAmount>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {b.revenueSharingEnabled && (
                            <span
                              className={`text-[11px] font-semibold font-mono px-2 py-0.5 rounded-[5px] ${
                                b.customRevenueShareEnabled
                                  ? 'bg-[#FEF3C7] text-[#B45309]'
                                  : 'bg-[#EEF2FF] text-[#4263EB]'
                              }`}
                              title={
                                b.customRevenueShareEnabled
                                  ? 'Custom batch revenue split (Teacher : Mentorium : Charity)'
                                  : 'Default 66:33:1 revenue split (Teacher : Mentorium : Charity)'
                              }
                            >
                              {b.customRevenueShareEnabled
                                ? `Custom ${b.teacherSharePercent ?? 66}:${b.mentoriumSharePercent ?? 33}:${b.charitySharePercent ?? 1}`
                                : '66:33:1'}
                            </span>
                          )}
                          <span className="text-[12px] font-medium text-[#64748B] inline-flex items-center gap-1 whitespace-nowrap">
                            <Layers className="h-3.5 w-3.5" />
                            {b.studentCount} students
                          </span>
                        </div>
                      </div>
                      {pricing.hasPackageDiscount && (
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[7px] bg-[#ECFDF5] border border-[#A7F3D0]/80">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#047857] tabular-nums">
                            <span>{pricing.discountPercentLabel} OFF</span>
                            <span className="font-medium text-[#065F46]/80">· Full Batch Package</span>
                          </span>
                          <SensitiveAmount
                            amount={pricing.savingsAmount}
                            prefix="Save "
                            suffix="/mo"
                            size="sm"
                            label={`${b.name} monthly package savings`}
                            className="text-[11px] font-semibold text-[#047857]"
                          />
                        </div>
                      )}
                    </div>
                  );
                })()}

                {canWrite && (
                  <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[#F1F5F9]">
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setManageTeachersBatchId(b.batchId);
                          setTeacherToAssign('');
                          setAssignAsRevenueLead(false);
                        }}
                      >
                        <Users className="h-3.5 w-3.5" />
                        Teachers
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => openEditModal(b)}>
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleteTarget(b)}
                      aria-label={`Delete ${b.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#D94848]" />
                    </Button>
                  </div>
                )}
                    </div>
                  </Card>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Create / Edit Batch Modal */}
      <Modal
        open={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        title={editingBatch ? `Edit Batch — ${editingBatch.batchId}` : 'Create Batch'}
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setBatchModalOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              onClick={() => saveMutation.mutate()}
              loading={saveMutation.isPending}
              disabled={
                !name.trim() ||
                (revenueSharingEnabled &&
                  customRevenueShareEnabled &&
                  Math.abs(
                    (Number(teacherSharePercent) || 0) +
                      (Number(mentoriumSharePercent) || 0) +
                      (Number(charitySharePercent) || 0) -
                      100
                  ) > 0.01)
              }
            >
              {editingBatch ? 'Save Batch Changes' : 'Create Batch'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Batch Name" required>
              <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="e.g. SSC Science Evening Batch" />
            </Field>
            <Field label="Batch Category" required>
              <select value={category} onChange={(e) => setCategory(e.target.value as BatchCategory)} className={selectClass}>
                <option value="Regular Batch">Regular Batch</option>
                <option value="Specialized Batch">Specialized Batch</option>
                <option value="Subject-Specific Batch">Subject-Specific Batch</option>
                <option value="Examination Preparation Batch">Examination Preparation Batch</option>
                {canPrivate && <option value="Private Batch">Private Batch</option>}
                <option value="Custom Batch">Custom Batch</option>
              </select>
            </Field>
            <Field label="Course">
              <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className={selectClass}>
                <option value="">No linked course</option>
                {courses.map((c) => (
                  <option key={c.courseId} value={c.courseId}>{c.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Class" required>
              <input value={className} onChange={(e) => setClassName(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Class Schedule" required>
              <input value={schedule} onChange={(e) => setSchedule(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Monthly Fee (BDT)" required>
              <input type="number" value={monthlyFee} onChange={(e) => setMonthlyFee(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Fee Billing Model">
              <select value={feeType} onChange={(e) => setFeeType(e.target.value as FeeType)} className={selectClass}>
                <option value="BATCH_BASED">Batch-Based</option>
                <option value="FLAT_MONTHLY">Flat Monthly</option>
                <option value="PER_SUBJECT">Per-Subject</option>
                <option value="COURSE_BASED">Course-Based</option>
              </select>
            </Field>
            <Field label="Visibility">
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'PUBLIC' | 'PRIVATE')}
                className={selectClass}
              >
                <option value="PUBLIC">Standard Visibility</option>
                {canPrivate && <option value="PRIVATE">Private (Super Admin / Authorized Only)</option>}
              </select>
            </Field>
            {editingBatch && (
              <Field label="Batch Status">
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'Active' | 'Inactive' | 'Completed')}
                  className={selectClass}
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                  <option value="Completed">Completed</option>
                </select>
              </Field>
            )}
          </div>

          {/* Batch Subjects, Per-Subject Fees & Subject Teachers */}
          <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[12px] font-semibold text-[#243B64]">
                  Batch Subjects, Per-Subject Fees & Teachers
                </div>
                <p className="text-[11px] text-[#64748B]">
                  Assign each subject&apos;s fee and teacher. Students taking 1 or 2 subjects pay for their selected subjects, and 66% teachers earn from the subjects they teach.
                </p>
              </div>
              {subjectConfigs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMonthlyFee(String(subjectFeesTotal))}
                  className="text-[11px] font-semibold text-[#4263EB] hover:underline cursor-pointer"
                >
                  Apply Subject Total ({formatBdt(subjectFeesTotal)})
                </button>
              )}
            </div>

            {subjectConfigs.length > 0 && (() => {
              const draftPricing = calculateBatchPackagePricing({
                batch: {
                  batchId: editingBatch?.batchId || 'DRAFT',
                  monthlyFee: Number(monthlyFee) || 0,
                  subjectIds: subjectConfigs.map((c) => c.subjectId),
                  subjectConfigs,
                },
                subjects,
              });
              if (draftPricing.subjectWiseTotal <= 0) return null;
              return (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[8px] bg-white border border-[#E7EBF2] text-[12px]">
                  <span className="text-[#64748B]">Full Batch Package Preview</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {draftPricing.hasPackageDiscount && (
                      <span className="text-[#94A3B8] line-through tabular-nums">
                        {formatBdt(draftPricing.subjectWiseTotal)}
                      </span>
                    )}
                    <span className="font-bold text-[#172033] tabular-nums">
                      {formatBdt(draftPricing.packageFee)}/mo
                    </span>
                    {draftPricing.hasPackageDiscount ? (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-[5px] bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] text-[11px] font-bold tabular-nums">
                        {draftPricing.discountPercentLabel} OFF · Save {formatBdt(draftPricing.savingsAmount)}
                      </span>
                    ) : (
                      <span className="text-[11px] text-[#64748B]">No package discount</span>
                    )}
                  </div>
                </div>
              );
            })()}

            {subjects.length === 0 ? (
              <p className="text-[12px] text-[#64748B]">
                No subjects in catalog yet. Add subjects in the Subjects page first.
              </p>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Select subject to add to batch"
                    value={subjectToAdd}
                    onChange={(e) => setSubjectToAdd(e.target.value)}
                    className={selectClass}
                  >
                    <option value="">Add a subject to this batch...</option>
                    {availableSubjectsForBatch.map((s) => (
                      <option key={s.subjectId} value={s.subjectId}>
                        [{resolveSubjectClassName(s)}] {s.name} ({s.code}) — Default {formatBdt(s.defaultSubjectFee)}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!subjectToAdd}
                    onClick={() => handleAddSubjectToBatch(subjectToAdd)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Subject
                  </Button>
                </div>

                {subjectConfigs.length > 0 && (
                  <div className="space-y-2">
                    {subjectConfigs.map((cfg, idx) => {
                      const sub = subjectMap.get(cfg.subjectId);
                      return (
                        <div
                          key={cfg.subjectId}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-[8px] bg-white border border-[#E7EBF2]"
                        >
                          <div className="sm:col-span-4 min-w-0">
                            <div className="text-[13px] font-semibold text-[#172033] truncate">
                              {sub?.name || cfg.subjectId}
                            </div>
                            <div className="font-mono text-[10px] text-[#4263EB]">
                              {sub?.code || cfg.subjectId} · {resolveSubjectClassName(sub)}
                            </div>
                          </div>
                          <div className="sm:col-span-3">
                            <input
                              type="number"
                              min={0}
                              aria-label={`${sub?.name || cfg.subjectId} fee`}
                              value={cfg.monthlyFee ?? ''}
                              onChange={(e) => {
                                const val = e.target.value === '' ? undefined : Number(e.target.value);
                                setSubjectConfigs((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, monthlyFee: val } : item))
                                );
                              }}
                              className={inputClass}
                              placeholder="Fee (৳)"
                            />
                          </div>
                          <div className="sm:col-span-4">
                            <select
                              aria-label={`${sub?.name || cfg.subjectId} teacher`}
                              value={cfg.teacherId || ''}
                              onChange={(e) => {
                                const tid = e.target.value;
                                setSubjectConfigs((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, teacherId: tid } : item))
                                );
                              }}
                              className={selectClass}
                            >
                              <option value="">No teacher assigned</option>
                              {teachers.map((t) => (
                                <option key={t.teacherId} value={t.teacherId}>
                                  {t.fullName} ({t.compensationCategory === 'REVENUE_SHARING' ? '66% Share' : 'Fixed Salary'})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              aria-label={`Remove ${sub?.name || cfg.subjectId}`}
                              onClick={() =>
                                setSubjectConfigs((prev) => prev.filter((item) => item.subjectId !== cfg.subjectId))
                              }
                              className="p-1.5 rounded-[6px] text-[#64748B] hover:text-[#D94848] hover:bg-[#FFF0F0] cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    <div className="flex items-center justify-between text-[12px] text-[#64748B] pt-1">
                      <span>{subjectConfigs.length} subject(s) configured</span>
                      <span className="font-semibold text-[#243B64] tabular-nums">
                        Combined Subject Fees: {formatBdt(subjectFeesTotal)}/mo
                      </span>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Assigned Teachers Checkboxes (Additional Batch Teachers) */}
          {teachers.length > 0 && (
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] space-y-2">
              <div className="text-[12px] font-semibold text-[#243B64]">Additional Batch Teachers</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-28 overflow-y-auto">
                {teachers.map((t) => {
                  const assignedViaSubject = subjectConfigs.some((c) => c.teacherId === t.teacherId);
                  const checked = selectedTeacherIds.includes(t.teacherId) || assignedViaSubject;
                  return (
                    <label key={t.teacherId} className="flex items-center gap-2 text-[13px] text-[#172033]">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={assignedViaSubject}
                        onChange={() =>
                          setSelectedTeacherIds((prev) =>
                            prev.includes(t.teacherId)
                              ? prev.filter((id) => id !== t.teacherId)
                              : [...prev, t.teacherId]
                          )
                        }
                      />
                      <span className="truncate">
                        {t.fullName} <span className="font-mono text-[11px] text-[#64748B]">({t.teacherId})</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] space-y-3">
            <label className="flex items-center gap-2 text-[13px] font-medium text-[#172033]">
              <input
                type="checkbox"
                checked={revenueSharingEnabled}
                onChange={(e) => setRevenueSharingEnabled(e.target.checked)}
              />
              Enable Revenue Sharing for this batch
            </label>
            {revenueSharingEnabled && (
              <>
                <p className="text-[12px] text-[#64748B]">
                  Default split is <strong>66% Teacher : 33% Mentorium : 1% Charity</strong>. Switch to a custom split below if this batch has a special revenue-sharing agreement.
                </p>

                {/* Default vs Custom Batch Split Selector */}
                <div className="rounded-[8px] border border-[#E7EBF2] bg-white p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-[#243B64]">
                      Batch Revenue Share Policy
                    </span>
                    <div className="inline-flex rounded-[8px] border border-[#E7EBF2] bg-[#F8FAFC] p-0.5 text-[12px]">
                      <button
                        type="button"
                        onClick={() => {
                          setCustomRevenueShareEnabled(false);
                          setTeacherSharePercent('66');
                          setMentoriumSharePercent('33');
                          setCharitySharePercent('1');
                        }}
                        className={`px-2.5 py-1 rounded-[6px] font-medium transition-colors cursor-pointer ${
                          !customRevenueShareEnabled
                            ? 'bg-white text-[#4263EB] shadow-xs'
                            : 'text-[#64748B] hover:text-[#172033]'
                        }`}
                      >
                        Default (66:33:1)
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomRevenueShareEnabled(true)}
                        className={`px-2.5 py-1 rounded-[6px] font-medium transition-colors cursor-pointer ${
                          customRevenueShareEnabled
                            ? 'bg-white text-[#B45309] shadow-xs'
                            : 'text-[#64748B] hover:text-[#172033]'
                        }`}
                      >
                        Custom Split
                      </button>
                    </div>
                  </div>

                  {customRevenueShareEnabled && (() => {
                    const tPct = Number(teacherSharePercent) || 0;
                    const mPct = Number(mentoriumSharePercent) || 0;
                    const cPct = Number(charitySharePercent) || 0;
                    const totalPct = Math.round((tPct + mPct + cPct) * 100) / 100;
                    const valid = Math.abs(totalPct - 100) <= 0.01 && tPct >= 0 && mPct >= 0 && cPct >= 0;
                    return (
                      <div className="space-y-2">
                        <div className="grid grid-cols-3 gap-2.5">
                          <Field label="Teacher %">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              aria-label="Custom Teacher Share Percent"
                              value={teacherSharePercent}
                              onChange={(e) => setTeacherSharePercent(e.target.value)}
                              className={inputClass}
                            />
                          </Field>
                          <Field label="Mentorium %">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              aria-label="Custom Mentorium Share Percent"
                              value={mentoriumSharePercent}
                              onChange={(e) => setMentoriumSharePercent(e.target.value)}
                              className={inputClass}
                            />
                          </Field>
                          <Field label="Charity %">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              aria-label="Custom Charity Share Percent"
                              value={charitySharePercent}
                              onChange={(e) => setCharitySharePercent(e.target.value)}
                              className={inputClass}
                            />
                          </Field>
                        </div>
                        <div
                          className={`flex items-center justify-between text-[12px] px-2.5 py-1.5 rounded-[6px] ${
                            valid
                              ? 'bg-[#ECFDF5] text-[#047857]'
                              : 'bg-[#FEF2F2] text-[#B91C1C]'
                          }`}
                        >
                          <span>
                            {valid
                              ? `Active custom split: ${tPct}% Teacher : ${mPct}% Mentorium : ${cPct}% Charity`
                              : 'Teacher %, Mentorium %, and Charity % must add up to exactly 100%.'}
                          </span>
                          <span className="font-mono font-semibold tabular-nums">
                            Total: {totalPct}%
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <Field
                  label="Fallback Whole-Batch Revenue Teacher (Optional)"
                  helperText="Used when no individual subject teachers are assigned above, or for unmapped subjects."
                >
                  <select
                    value={revenueTeacherId}
                    onChange={(e) => setRevenueTeacherId(e.target.value)}
                    className={selectClass}
                  >
                    <option value="">Use subject-assigned / batch teachers</option>
                    {teachers
                      .filter((t) => t.compensationCategory === 'REVENUE_SHARING')
                      .map((t) => (
                        <option key={t.teacherId} value={t.teacherId}>
                          {t.fullName} ({t.teacherId})
                        </option>
                      ))}
                  </select>
                </Field>
              </>
            )}
          </div>
        </div>
      </Modal>

      {/* Manage Batch Teachers Modal */}
      <Modal
        open={Boolean(managedBatch)}
        onClose={() => setManageTeachersBatchId(null)}
        title={`Manage Batch Teachers — ${managedBatch?.name || ''}`}
        description="Assign teachers to this batch or remove existing teacher assignments."
      >
        {managedBatch && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[#64748B]">
                Assigned Teachers ({managedTeacherIds.length})
              </div>
              {managedTeacherIds.length === 0 ? (
                <div className="p-4 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] text-[13px] text-[#64748B]">
                  No teachers are currently assigned to this batch.
                </div>
              ) : (
                <div className="space-y-2">
                  {managedTeacherIds.map((tid) => {
                    const tc = teacherMap.get(tid);
                    const isRevLead = managedBatch.revenueSharingEnabled && managedBatch.revenueTeacherId === tid;
                    return (
                      <div
                        key={tid}
                        className="flex items-center justify-between gap-2 p-3 rounded-[10px] border border-[#E7EBF2] bg-[#F8FAFC]"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <Link
                              to={`/mms-administration/teachers/${tid}`}
                              className="font-semibold text-[13px] text-[#172033] hover:text-[#4263EB]"
                            >
                              {tc?.fullName || tid}
                            </Link>
                            {isRevLead && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EEF2FF] text-[#4263EB]">
                                66% Revenue Lead
                              </span>
                            )}
                          </div>
                          <div className="text-[12px] text-[#64748B]">
                            <span className="font-mono text-[#4263EB]">{tid}</span>
                            {tc?.specialization ? ` · ${tc.specialization}` : ''}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            removeTeacherMutation.mutate({ batchId: managedBatch.batchId, teacherId: tid })
                          }
                          loading={removeTeacherMutation.isPending}
                        >
                          <X className="h-3.5 w-3.5 text-[#D94848]" />
                          Remove
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-[#E7EBF2] space-y-3">
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[#64748B]">
                Assign a Teacher
              </div>
              {availableTeachersForBatch.length === 0 ? (
                <p className="text-[13px] text-[#64748B]">All registered teachers are already assigned to this batch.</p>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <select
                      value={teacherToAssign}
                      onChange={(e) => setTeacherToAssign(e.target.value)}
                      className={selectClass}
                    >
                      <option value="">Select teacher to assign</option>
                      {availableTeachersForBatch.map((t) => (
                        <option key={t.teacherId} value={t.teacherId}>
                          {t.fullName} ({t.teacherId}) — {t.specialization}
                          {t.status !== 'Active' ? ` [${t.status}]` : ''}
                        </option>
                      ))}
                    </select>
                    <Button
                      size="sm"
                      disabled={!teacherToAssign}
                      onClick={() =>
                        assignTeacherMutation.mutate({
                          batchId: managedBatch.batchId,
                          teacherId: teacherToAssign,
                          setAsRevenueTeacher: assignAsRevenueLead,
                        })
                      }
                      loading={assignTeacherMutation.isPending}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Assign
                    </Button>
                  </div>
                  {managedBatch.revenueSharingEnabled &&
                    selectedTeacherObj?.compensationCategory === 'REVENUE_SHARING' && (
                      <label className="flex items-center gap-2 text-[12px] text-[#243B64]">
                        <input
                          type="checkbox"
                          checked={assignAsRevenueLead}
                          onChange={(e) => setAssignAsRevenueLead(e.target.checked)}
                        />
                        Set as primary 66:33:1 revenue-sharing teacher for this batch
                      </label>
                    )}
                </>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Batch Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Batch"
        description={`Are you sure you want to delete "${deleteTarget?.name || ''}" (${deleteTarget?.batchId || ''})?`}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.batchId)}
              loading={deleteMutation.isPending}
            >
              Confirm Delete Batch
            </Button>
          </div>
        }
      >
        <p className="text-[13px] text-[#64748B]">
          Deleting this batch detaches {deleteTarget?.studentCount ?? 0} active student(s) and{' '}
          {deleteTarget?.teacherIds.length ?? 0} teacher assignment(s). All past fee obligations, payment receipts, and
          financial ledger records remain safely archived.
        </p>
      </Modal>
    </div>
  );
}

export function EnrollmentsPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [batchFilter, setBatchFilter] = useState('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | EnrollmentMode>('ALL');

  // Single enroll / transfer modal state
  const [studentId, setStudentId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [transferFromBatchId, setTransferFromBatchId] = useState('');
  const [singleMode, setSingleMode] = useState<EnrollmentMode>('COMPLETE_BATCH');
  const [singleSubjectIds, setSingleSubjectIds] = useState<string[]>([]);
  const [singleCustomFee, setSingleCustomFee] = useState('');

  const canRead = can('academics.read');
  const canWrite = can('academics.write');
  const academicsQuery = useAcademicsData(canRead);
  const studentsQuery = useQuery({
    queryKey: ['students-min'],
    queryFn: async () => (await apiRequest<{ students: Student[] }>('/students')).data!.students,
    enabled: canRead,
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['academics'] });
    queryClient.invalidateQueries({ queryKey: ['students'] });
    queryClient.invalidateQueries({ queryKey: ['students-min'] });
    queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const batches = academicsQuery.data?.batches || [];
  const subjects = academicsQuery.data?.subjects || [];
  const students = studentsQuery.data || [];
  const enrollments = academicsQuery.data?.enrollments || [];

  const selectedBatchForSingle = useMemo(
    () => batches.find((b) => b.batchId === batchId),
    [batches, batchId]
  );

  const singleBatchSubjects = useMemo(
    () => (selectedBatchForSingle ? resolveBatchSubjects({ batch: selectedBatchForSingle, subjects }) : []),
    [selectedBatchForSingle, subjects]
  );

  const singleParsedCustomFee =
    singleCustomFee.trim() !== '' && Number.isFinite(Number(singleCustomFee))
      ? Number(singleCustomFee)
      : undefined;

  const singlePolicy = useMemo(() => {
    if (!selectedBatchForSingle) return null;
    return resolveEnrollmentFeePolicy({
      enrollmentMode: singleMode,
      selectedSubjectIds: singleSubjectIds,
      customFeeAmount: singleParsedCustomFee,
      batch: selectedBatchForSingle,
      subjects,
    });
  }, [selectedBatchForSingle, singleMode, singleSubjectIds, singleParsedCustomFee, subjects]);

  const mutation = useMutation({
    mutationFn: () =>
      apiRequest('/enrollments', {
        method: 'POST',
        body: {
          studentId,
          batchId,
          transferFromBatchId: transferFromBatchId || undefined,
          enrollmentMode: singleMode,
          subjectIds: singleMode === 'SUBJECT_WISE' ? singleSubjectIds : undefined,
          customFeeAmount:
            singleMode === 'SUBJECT_WISE' && singleSubjectIds.length >= 3
              ? singleParsedCustomFee ?? null
              : null,
        },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      invalidateAll();
      setOpen(false);
      setStudentId('');
      setBatchId('');
      setTransferFromBatchId('');
      setSingleMode('COMPLETE_BATCH');
      setSingleSubjectIds([]);
      setSingleCustomFee('');
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Enrollment failed', description: err.message }),
  });

  const batchMap = useMemo(() => new Map(batches.map((b) => [b.batchId, b])), [batches]);
  const studentMap = useMemo(() => new Map(students.map((s) => [s.studentId, s])), [students]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.subjectId, s])), [subjects]);

  const filteredEnrollments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrollments.filter((enr) => {
      if (batchFilter !== 'ALL' && enr.batchId !== batchFilter) return false;
      const effectiveMode: EnrollmentMode = enr.enrollmentMode || 'COMPLETE_BATCH';
      if (modeFilter !== 'ALL' && effectiveMode !== modeFilter) return false;
      if (q) {
        const stName = studentMap.get(enr.studentId)?.fullName || '';
        const bName = batchMap.get(enr.batchId)?.name || '';
        const hit =
          enr.enrollmentId.toLowerCase().includes(q) ||
          enr.studentId.toLowerCase().includes(q) ||
          stName.toLowerCase().includes(q) ||
          bName.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [enrollments, batchFilter, modeFilter, searchQuery, studentMap, batchMap]);

  const reorderEnrollmentsMutation = useMutation({
    mutationFn: (orderedIds: string[]) =>
      apiRequest('/enrollments/reorder', { method: 'POST', body: { orderedIds } }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message || 'Enrollment order updated' });
      invalidateAll();
    },
    onError: (err: Error) => {
      enrollmentDrag.resetOptimistic();
      notify({ variant: 'error', title: 'Reorder failed', description: err.message });
    },
  });

  const enrollmentDrag = useDragReorder({
    items: filteredEnrollments,
    getId: (enr) => enr.enrollmentId,
    enabled: canWrite && !reorderEnrollmentsMutation.isPending,
    onCommit: (orderedIds) => reorderEnrollmentsMutation.mutate(orderedIds),
  });

  if (!canRead) return <AccessRestrictedPanel />;

  return (
    <div>
      <PageHeader
        title="Batch Enrollments & Transfers"
        description="Enroll multiple students at once or transfer individuals under Complete Batch pricing or Subject-Wise pricing (1–2 strict per-subject, 3+ custom fee)."
        actions={
          canWrite && (
            <>
              <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
                <ArrowRightLeft className="h-4 w-4" />
                Single / Transfer
              </Button>
              <HelpTooltip guide={FEATURE_GUIDES['action-bulk-enroll']} placement="bottom">
                <Button size="sm" onClick={() => setBulkOpen(true)}>
                  <Users className="h-4 w-4" />
                  Bulk Enroll Students
                </Button>
              </HelpTooltip>
            </>
          )
        }
      />

      {/* Filter Bar */}
      {enrollments.length > 0 && (
        <Card className="p-4 mb-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                aria-label="Search enrollments"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student ID, name, or batch..."
                className={`${inputClass} pl-9`}
              />
            </div>
            <select
              aria-label="Filter enrollments by batch"
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className={selectClass}
            >
              <option value="ALL">All Batches ({enrollments.length})</option>
              {batches.map((b) => (
                <option key={b.batchId} value={b.batchId}>
                  {b.name} ({b.className})
                </option>
              ))}
            </select>
            <select
              aria-label="Filter enrollments by fee mode"
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value as 'ALL' | EnrollmentMode)}
              className={selectClass}
            >
              <option value="ALL">All Fee Modes</option>
              <option value="COMPLETE_BATCH">Complete Batch</option>
              <option value="SUBJECT_WISE">Subject-Wise</option>
            </select>
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        {academicsQuery.isLoading ? (
          <LoadingSkeleton rows={5} />
        ) : enrollments.length === 0 ? (
          <EmptyState
            title="No enrollments recorded"
            description="Enroll multiple students into a batch at once using Complete Batch or Subject-Wise pricing."
            action={
              canWrite && (
                <Button size="sm" onClick={() => setBulkOpen(true)}>
                  <Users className="h-4 w-4" />
                  Bulk Enroll Students
                </Button>
              )
            }
          />
        ) : filteredEnrollments.length === 0 ? (
          <EmptyState
            title="No enrollments match your filter"
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setBatchFilter('ALL');
                  setModeFilter('ALL');
                }}
              >
                Clear Filters
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            {canWrite && enrollmentDrag.orderedItems.length > 1 && (
              <div className="px-4 py-2 bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] text-[#64748B] flex items-center gap-2">
                <GripVertical className="h-3.5 w-3.5 text-[#4263EB] shrink-0" />
                <span>Drag any enrollment row to reorder the list.</span>
              </div>
            )}
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  {canWrite && <th className="w-9 pl-3 pr-1 py-3" aria-label="Drag handle" />}
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Batch</th>
                  <th className="px-4 py-3">Fee Policy &amp; Subjects</th>
                  <th className="px-4 py-3 text-right">Monthly Fee</th>
                  <th className="px-4 py-3">Enrolled Date</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {enrollmentDrag.orderedItems.map((enr) => {
                  const st = studentMap.get(enr.studentId);
                  const batch = batchMap.get(enr.batchId);
                  const mode: EnrollmentMode = enr.enrollmentMode || 'COMPLETE_BATCH';
                  const subNames = (enr.subjectIds || [])
                    .map((sid) => subjectMap.get(sid)?.name || sid)
                    .filter(Boolean);
                  const displayFee =
                    enr.monthlyFee !== undefined
                      ? enr.monthlyFee
                      : batch?.monthlyFee;
                  const isDragging = enrollmentDrag.isDragging(enr.enrollmentId);
                  const isOver = enrollmentDrag.isDragOver(enr.enrollmentId);

                  return (
                    <tr
                      key={enr.enrollmentId}
                      data-enrollment-id={enr.enrollmentId}
                      {...enrollmentDrag.getDragProps(enr.enrollmentId)}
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
                          <GripVertical className="h-4 w-4" aria-label={`Drag to reorder enrollment ${enr.enrollmentId}`} />
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <Link
                          to={`/mms-administration/students/${enr.studentId}`}
                          className="font-mono font-semibold text-[#4263EB] hover:underline mr-2"
                        >
                          {enr.studentId}
                        </Link>
                        <span className="font-medium text-[#172033]">{st?.fullName || ''}</span>
                        {st?.currentClass && (
                          <div className="text-[11px] text-[#64748B]">{st.currentClass}</div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#172033]">{batch?.name || enr.batchId}</div>
                        {enr.transferredFromBatchId && (
                          <div className="text-[11px] text-[#64748B]">
                            Transferred from {batchMap.get(enr.transferredFromBatchId)?.name || enr.transferredFromBatchId}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {mode === 'SUBJECT_WISE' ? (
                          <div>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] bg-[#EEF2FF] text-[#4263EB] text-[11px] font-semibold">
                              Subject-Wise ({subNames.length} subject{subNames.length === 1 ? '' : 's'})
                            </span>
                            {subNames.length > 0 && (
                              <div className="text-[11px] text-[#64748B] mt-0.5 max-w-[260px] truncate">
                                {subNames.join(', ')}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] bg-[#EAF8F1] text-[#15966A] text-[11px] font-semibold">
                            Complete Batch
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {displayFee !== undefined ? (
                          <div className="flex flex-col items-end gap-0.5">
                            <SensitiveAmount
                              amount={displayFee}
                              suffix="/mo"
                              size="sm"
                              label="Student enrollment monthly fee"
                              className="font-semibold text-[#172033]"
                            />
                            {enr.customFeeAmount !== undefined && (
                              <div className="text-[10px] font-semibold text-[#4263EB]">Custom 3+ Package</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[#94A3B8]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{enr.enrolledAt}</td>
                      <td className="px-4 py-3"><StatusBadge status={enr.status} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Bulk Multi-Student Enrollment Modal */}
      <BulkEnrollmentModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        batches={batches}
        subjects={subjects}
        students={students}
        enrollments={enrollments}
        onSuccess={(message) => {
          notify({ variant: 'success', title: message });
          invalidateAll();
        }}
        onError={(message) => {
          notify({ variant: 'error', title: 'Bulk enrollment failed', description: message });
        }}
      />

      {/* Single Enroll or Transfer Modal */}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Assign or Transfer Batch"
        description="Assign a single student or transfer between batches using Complete Batch or Subject-Wise pricing."
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              disabled={!studentId || !batchId || (singleMode === 'SUBJECT_WISE' && singleSubjectIds.length === 0)}
              onClick={() => mutation.mutate()}
              loading={mutation.isPending}
            >
              Save Enrollment
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Student" required>
              <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className={selectClass}>
                <option value="">Select student</option>
                {students.map((s) => (
                  <option key={s.studentId} value={s.studentId}>
                    {s.studentId} — {s.fullName} ({s.currentClass})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Target Batch" required>
              <select
                value={batchId}
                onChange={(e) => {
                  setBatchId(e.target.value);
                  setSingleSubjectIds([]);
                  setSingleCustomFee('');
                }}
                className={selectClass}
              >
                <option value="">Select target batch</option>
                {batches.map((b) => (
                  <option key={b.batchId} value={b.batchId}>
                    {b.name} — Batch Fee {formatBdt(b.monthlyFee)}/mo
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field
            label="Transfer From Batch (Optional)"
            helperText="Leave blank to add an additional batch enrollment."
          >
            <select
              value={transferFromBatchId}
              onChange={(e) => setTransferFromBatchId(e.target.value)}
              className={selectClass}
            >
              <option value="">None (New Enrollment)</option>
              {batches.map((b) => (
                <option key={b.batchId} value={b.batchId}>{b.name}</option>
              ))}
            </select>
          </Field>

          {selectedBatchForSingle && (
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSingleMode('COMPLETE_BATCH');
                    setSingleCustomFee('');
                  }}
                  className={`px-3 py-2 rounded-[8px] border text-[12px] font-semibold text-left cursor-pointer ${
                    singleMode === 'COMPLETE_BATCH'
                      ? 'bg-white border-[#4263EB] text-[#4263EB]'
                      : 'bg-transparent border-[#E7EBF2] text-[#64748B]'
                  }`}
                >
                  Complete Batch ({formatBdt(selectedBatchForSingle.monthlyFee)}/mo)
                </button>
                <button
                  type="button"
                  onClick={() => setSingleMode('SUBJECT_WISE')}
                  className={`px-3 py-2 rounded-[8px] border text-[12px] font-semibold text-left cursor-pointer ${
                    singleMode === 'SUBJECT_WISE'
                      ? 'bg-white border-[#4263EB] text-[#4263EB]'
                      : 'bg-transparent border-[#E7EBF2] text-[#64748B]'
                  }`}
                >
                  Subject-Wise (1–2 strict · 3+ custom)
                </button>
              </div>

              {singleMode === 'SUBJECT_WISE' && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {singleBatchSubjects.map((sub) => {
                      const checked = singleSubjectIds.includes(sub.subjectId);
                      return (
                        <label
                          key={sub.subjectId}
                          className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-[8px] border text-[12px] cursor-pointer ${
                            checked ? 'bg-white border-[#4263EB] text-[#172033]' : 'bg-white/60 border-[#E7EBF2] text-[#64748B]'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSingleSubjectIds((prev) => {
                                  const next = checked
                                    ? prev.filter((id) => id !== sub.subjectId)
                                    : [...prev, sub.subjectId];
                                  if (next.length < 3) setSingleCustomFee('');
                                  return next;
                                })
                              }
                            />
                            <span className="font-medium">{sub.subjectName}</span>
                          </span>
                          <span className="font-semibold tabular-nums">{formatBdt(sub.monthlyFee)}</span>
                        </label>
                      );
                    })}
                  </div>

                  {singlePolicy && singleSubjectIds.length > 0 && (
                    <div className="p-2.5 rounded-[8px] bg-white border border-[#E7EBF2] space-y-2 text-[12px]">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#243B64]">{singlePolicy.feeRuleLabel}</span>
                        <span className="font-bold text-[#15966A] tabular-nums">
                          {formatBdt(singlePolicy.grossMonthlyFee)}/mo
                        </span>
                      </div>
                      {singlePolicy.customFeeAllowed ? (
                        <Field
                          label="Custom Fee for 3+ Subjects (Optional)"
                          helperText={`Leave blank for subject sum (${formatBdt(singlePolicy.subjectSum)}/mo)`}
                        >
                          <input
                            type="number"
                            min={0}
                            value={singleCustomFee}
                            onChange={(e) => setSingleCustomFee(e.target.value)}
                            className={inputClass}
                            placeholder={`Auto sum (${singlePolicy.subjectSum})`}
                          />
                        </Field>
                      ) : (
                        <p className="text-[11px] text-[#64748B]">
                          1–2 subjects follow strict per-subject fees. Select 3+ subjects to unlock a custom fee.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
