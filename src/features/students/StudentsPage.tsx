import React, { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { flexRender, type SortingState } from "@tanstack/react-table";
import {
  useLegacyTable,
  getCoreRowModel,
  getSortedRowModel,
  legacyCreateColumnHelper,
  type LegacyColumnDef,
} from "@tanstack/react-table/legacy";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useTranslation } from "react-i18next";
import {
  Plus,
  Search,
  QrCode,
  Eye,
  Download,
  ArrowUpDown,
  MessageCircle,
  UserCheck,
  Pencil,
  GripVertical,
  KeyRound,
  Copy,
} from "lucide-react";
import { useDragReorder } from "../../hooks/useDragReorder";
import { apiRequest } from "../../services/api/apiClient";
import { useAuth } from "../../contexts/AuthContext";
import type {
  Batch,
  Course,
  Student,
  StudentStatus,
  Subject,
} from "../../types/mms";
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
} from "../../components/ui/primitives";
import { QrIdCardModal } from "../../components/ui/QrIdCardModal";
import { HelpTooltip } from "../../components/ui/HelpTooltip";
import { SensitiveAmount } from "../../components/ui/SensitiveAmount";
import { FEATURE_GUIDES } from "../../lib/featureGuides";
import {
  buildWhatsAppLink,
  exportToCsv,
  exportToXlsx,
  formatBdt,
} from "../../lib/utils";
import { getDhakaDateString } from "../../lib/businessRules";
import {
  calculateSubjectFeeBreakdown,
  resolveBatchSubjects,
  resolveStudentMonthlyGrossFee,
} from "../../lib/subjectRevenue";

type StudentRow = Student & {
  latestPaymentStatus: string;
  totalOutstanding: number;
  activeQrToken?: string;
};

const addStudentSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required"),
  nickname: z.string().optional(),
  nicknameEn: z
    .string()
    .trim()
    .max(16, "Max 16 characters (LCD line)")
    .regex(/^[A-Za-z ]*$/, "English letters and spaces only")
    .optional(),
  dateOfBirth: z.string().optional(),
  gender: z
    .union([z.enum(["Male", "Female", "Other"]), z.literal("")])
    .optional(),
  presentAddress: z.string().optional(),
  institution: z.string().optional(),
  academicLevel: z.string().optional(),
  currentClass: z.string().optional(),
  sessionId: z.string().optional(),
  academicGroup: z
    .union([
      z.enum(["Science", "Commerce", "Humanities", "General"]),
      z.literal(""),
    ])
    .optional(),
  batchId: z.string().optional(),
  guardianName: z.string().optional(),
  guardianRelationship: z.string().optional(),
  guardianPhone: z.string().optional(),
  guardianWhatsapp: z.string().optional(),
  admissionDate: z.string().optional(),
  monthlyFeeOverride: z.string().optional(),
  discountType: z.enum(["NONE", "FIXED", "PERCENTAGE"]).optional(),
  discountValue: z.coerce.number().min(0).optional(),
  waiverAmount: z.coerce.number().min(0).optional(),
  scholarshipInfo: z.string().optional(),
  remarks: z.string().optional(),
  portalPassword: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || v.length >= 6,
      "Portal password must be at least 6 characters",
    )
    .optional(),
});

type AddStudentForm = z.infer<typeof addStudentSchema>;

const colHelper = legacyCreateColumnHelper<StudentRow>();

export function StudentsPage() {
  const { t } = useTranslation();
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [classFilter, setClassFilter] = useState("ALL");
  const [batchFilter, setBatchFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sorting, setSorting] = useState<SortingState>([]);
  const [addOpen, setAddOpen] = useState(searchParams.get("action") === "add");
  const [qrTarget, setQrTarget] = useState<StudentRow | null>(null);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [issuedCredentials, setIssuedCredentials] = useState<{
    studentId: string;
    fullName: string;
    password: string;
  } | null>(null);

  const canRead = can("students.read");
  const canWrite = can("students.write");

  const studentsQuery = useQuery({
    queryKey: ["students", search, classFilter, batchFilter, statusFilter],
    queryFn: async () => {
      const qs = new URLSearchParams({
        search,
        className: classFilter,
        batchId: batchFilter,
        status: statusFilter,
      }).toString();
      const res = await apiRequest<{ students: StudentRow[] }>(
        `/students?${qs}`,
      );
      return res.data!.students;
    },
    enabled: canRead,
  });

  const academicsQuery = useQuery({
    queryKey: ["academics"],
    queryFn: async () => {
      const res = await apiRequest<{
        courses: Course[];
        subjects: Subject[];
        batches: Batch[];
        sessions: Array<{ sessionId: string; name: string }>;
      }>("/academics");
      return res.data!;
    },
    enabled: canRead,
  });

  const batchMap = useMemo(() => {
    const map = new Map<string, Batch>();
    (academicsQuery.data?.batches || []).forEach((b) => map.set(b.batchId, b));
    return map;
  }, [academicsQuery.data]);

  const classSuggestions = useMemo(() => {
    const defaults = [
      "Play",
      "Nursery",
      "KG",
      "Class 1",
      "Class 2",
      "Class 3",
      "Class 4",
      "Class 5",
      "Class 6",
      "Class 7",
      "Class 8",
      "Class 9",
      "Class 10",
      "SSC Candidate",
      "HSC 1st Year",
      "HSC 2nd Year",
      "HSC Candidate",
      "O Level",
      "A Level",
      "Admission",
      "Honours",
    ];
    const dynamic = [
      ...(studentsQuery.data || []).map((s) => s.currentClass),
      ...(academicsQuery.data?.batches || []).map((b) => b.className),
    ].filter((c): c is string => Boolean(c && c.trim()));
    return Array.from(new Set([...dynamic, ...defaults]));
  }, [studentsQuery.data, academicsQuery.data]);

  const filterClassOptions = useMemo(() => {
    const set = new Set<string>();
    (studentsQuery.data || []).forEach((s) => {
      if (s.currentClass?.trim()) set.add(s.currentClass.trim());
    });
    (academicsQuery.data?.batches || []).forEach((b) => {
      if (b.className?.trim()) set.add(b.className.trim());
    });
    if (classFilter !== "ALL" && classFilter.trim()) {
      set.add(classFilter.trim());
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );
  }, [studentsQuery.data, academicsQuery.data, classFilter]);

  const form = useForm<AddStudentForm>({
    resolver: zodResolver(addStudentSchema) as never,
    defaultValues: {
      fullName: "",
      nickname: "",
      nicknameEn: "",
      dateOfBirth: "",
      gender: "",
      presentAddress: "",
      institution: "",
      academicLevel: "",
      currentClass: "",
      sessionId: "SES-2026",
      academicGroup: "",
      batchId: "",
      guardianName: "",
      guardianRelationship: "",
      guardianPhone: "",
      guardianWhatsapp: "",
      admissionDate: getDhakaDateString(),
      monthlyFeeOverride: "",
      discountType: "NONE",
      discountValue: 0,
      waiverAmount: 0,
      scholarshipInfo: "",
      remarks: "",
      portalPassword: "",
    },
  });

  const watchedBatchId = form.watch("batchId");
  const watchedOverride = form.watch("monthlyFeeOverride");
  const watchedDiscountType = form.watch("discountType");
  const watchedDiscountValue = form.watch("discountValue");
  const watchedWaiverAmount = form.watch("waiverAmount");

  const selectedBatch = watchedBatchId
    ? batchMap.get(watchedBatchId)
    : undefined;
  const allSubjects = academicsQuery.data?.subjects || [];
  const availableSubjectOptions = useMemo(() => {
    if (selectedBatch) {
      const batchSubs = resolveBatchSubjects({
        batch: selectedBatch,
        subjects: allSubjects,
      });
      if (batchSubs.length > 0) return batchSubs;
    }
    return allSubjects.map((s) => ({
      subjectId: s.subjectId,
      subjectCode: s.code,
      subjectName: s.name,
      monthlyFee: s.defaultSubjectFee,
      teacherId: undefined,
    }));
  }, [selectedBatch, allSubjects]);

  useEffect(() => {
    if (selectedBatch) {
      const batchSubs = resolveBatchSubjects({
        batch: selectedBatch,
        subjects: allSubjects,
      });
      setSelectedSubjectIds(batchSubs.map((s) => s.subjectId));
    } else {
      setSelectedSubjectIds([]);
    }
  }, [selectedBatch?.batchId, allSubjects.length]);

  const feePreview = useMemo(() => {
    const parsedOverride =
      watchedOverride &&
      watchedOverride.trim() !== "" &&
      Number.isFinite(Number(watchedOverride))
        ? Number(watchedOverride)
        : undefined;
    const resolved = resolveStudentMonthlyGrossFee({
      monthlyFeeOverride: parsedOverride,
      studentSubjectIds: selectedSubjectIds,
      batch: selectedBatch,
      subjects: allSubjects,
    });
    const taken = selectedBatch
      ? resolved.takenSubjects
      : availableSubjectOptions.filter((s) =>
          selectedSubjectIds.includes(s.subjectId),
        );
    const breakdown = calculateSubjectFeeBreakdown({
      takenSubjects: taken,
      grossOverride: resolved.grossFee,
      discountType: watchedDiscountType || "NONE",
      discountValue: Number(watchedDiscountValue) || 0,
      waiverAmount: Number(watchedWaiverAmount) || 0,
    });
    return { ...resolved, breakdown };
  }, [
    watchedOverride,
    selectedSubjectIds,
    selectedBatch,
    allSubjects,
    availableSubjectOptions,
    watchedDiscountType,
    watchedDiscountValue,
    watchedWaiverAmount,
  ]);

  const createMutation = useMutation({
    mutationFn: async (values: AddStudentForm) => {
      const batch = values.batchId ? batchMap.get(values.batchId) : undefined;
      const res = await apiRequest<{
        student: Student;
        qrToken: { tokenValue: string };
        issuedPortalPassword?: string;
      }>("/students", {
        method: "POST",
        body: {
          fullName: values.fullName.trim(),
          nickname: values.nickname?.trim() || undefined,
          nicknameEn: values.nicknameEn?.trim() || undefined,
          dateOfBirth: values.dateOfBirth?.trim() || "",
          gender: values.gender || undefined,
          presentAddress: values.presentAddress?.trim() || "",
          institution: values.institution?.trim() || "",
          academicLevel: values.academicLevel?.trim() || "",
          currentClass: values.currentClass?.trim() || "",
          sessionId: values.sessionId?.trim() || "",
          academicGroup: values.academicGroup || undefined,
          courseIds: batch?.courseId ? [batch.courseId] : [],
          subjectIds:
            selectedSubjectIds.length > 0
              ? selectedSubjectIds
              : batch
                ? batch.subjectIds
                : [],
          batchIds: values.batchId ? [values.batchId] : [],
          guardianName: values.guardianName?.trim() || "",
          guardianRelationship: values.guardianRelationship?.trim() || "",
          guardianPhone: values.guardianPhone?.trim() || "",
          guardianWhatsapp: values.guardianWhatsapp?.trim() || "",
          admissionDate: values.admissionDate?.trim() || "",
          status: "Active",
          monthlyFeeOverride: values.monthlyFeeOverride
            ? Number(values.monthlyFeeOverride)
            : undefined,
          discountType: values.discountType || "NONE",
          discountValue: Number(values.discountValue) || 0,
          waiverAmount: Number(values.waiverAmount) || 0,
          scholarshipInfo: values.scholarshipInfo?.trim() || undefined,
          remarks: values.remarks?.trim() || undefined,
          portalPassword: values.portalPassword?.trim() || undefined,
        },
      });
      return res;
    },
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      queryClient.invalidateQueries({ queryKey: ["students"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setAddOpen(false);
      setSelectedSubjectIds([]);
      form.reset();
      if (res.data?.student && res.data.issuedPortalPassword) {
        setIssuedCredentials({
          studentId: res.data.student.studentId,
          fullName: res.data.student.fullName,
          password: res.data.issuedPortalPassword,
        });
      }
    },
    onError: (err: Error) => {
      notify({
        variant: "error",
        title: "Registration failed",
        description: err.message,
      });
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({
      id,
      status,
    }: {
      id: string;
      status: StudentStatus;
    }) => {
      return apiRequest(`/students/${id}/status`, {
        method: "PATCH",
        body: { status },
      });
    },
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      queryClient.invalidateQueries({ queryKey: ["students"] });
    },
    onError: (err: Error) => {
      notify({
        variant: "error",
        title: "Status update failed",
        description: err.message,
      });
    },
  });

  const regenQrMutation = useMutation({
    mutationFn: async (personId: string) => {
      const res = await apiRequest<{ qrToken: { tokenValue: string } }>(
        `/qr/${personId}/regenerate`,
        {
          method: "POST",
          body: { personType: "STUDENT" },
        },
      );
      return res.data!.qrToken;
    },
    onSuccess: (qrToken) => {
      notify({
        variant: "success",
        title: "New QR token generated and previous token revoked.",
      });
      setQrTarget((prev) =>
        prev ? { ...prev, activeQrToken: qrToken.tokenValue } : null,
      );
      queryClient.invalidateQueries({ queryKey: ["students"] });
    },
    onError: (err: Error) => {
      notify({
        variant: "error",
        title: "QR regeneration failed",
        description: err.message,
      });
    },
  });

  const reorderStudentsMutation = useMutation({
    mutationFn: async (orderedIds: string[]) =>
      apiRequest<{ renumberedCount: number; regeneratedQrCount: number }>(
        "/students/reorder",
        {
          method: "POST",
          body: { orderedIds },
        },
      ),
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      queryClient.invalidateQueries({ queryKey: ["students"] });
      queryClient.invalidateQueries({ queryKey: ["academics"] });
      queryClient.invalidateQueries({ queryKey: ["finance-overview"] });
      queryClient.invalidateQueries({ queryKey: ["attendance"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["student-detail"] });
    },
    onError: (err: Error) => {
      notify({
        variant: "error",
        title: "Reorder failed",
        description: err.message,
      });
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const columns = useMemo<LegacyColumnDef<StudentRow, any>[]>(
    () => [
      colHelper.accessor("studentId", {
        header: "Student ID",
        cell: (info) => (
          <Link
            to={`/mms-administration/students/${info.getValue()}`}
            className="font-mono text-[13px] font-semibold text-[#4263EB] hover:underline"
          >
            {info.getValue()}
          </Link>
        ),
      }),
      colHelper.accessor("fullName", {
        header: "Student Name",
        cell: (info) => (
          <div>
            <Link
              to={`/mms-administration/students/${info.row.original.studentId}`}
              className="font-semibold text-[#172033] hover:text-[#4263EB]"
            >
              {info.getValue()}
            </Link>
            <div className="text-[12px] text-[#64748B]">
              {info.row.original.institution || "School/College not added"}
            </div>
          </div>
        ),
      }),
      colHelper.accessor("currentClass", {
        header: "Class & Batch",
        cell: (info) => (
          <div>
            <div className="text-[13px] font-medium text-[#172033]">
              {info.getValue() || (
                <span className="text-[#94A3B8] font-normal">
                  Class not set
                </span>
              )}
            </div>
            <div className="text-[12px] text-[#64748B] truncate max-w-[200px]">
              {info.row.original.batchIds
                .map((bid) => batchMap.get(bid)?.name || bid)
                .join(", ") || "Unassigned"}
            </div>
          </div>
        ),
      }),
      colHelper.accessor("guardianPhone", {
        header: "Guardian Contact",
        cell: (info) => {
          const gName = info.row.original.guardianName;
          const gPhone = info.getValue();
          const gWhatsapp = info.row.original.guardianWhatsapp || gPhone;
          if (!gName && !gPhone) {
            return (
              <span className="text-[12px] text-[#94A3B8]">Not added yet</span>
            );
          }
          return (
            <div>
              <div className="text-[13px] text-[#172033]">{gName || "—"}</div>
              <div className="flex items-center gap-2 text-[12px] text-[#64748B] tabular-nums">
                <span>{gPhone || "—"}</span>
                {gWhatsapp && (
                  <a
                    href={buildWhatsAppLink(
                      gWhatsapp,
                      `Assalamu Alaikum, this is Mentorium: Institute of Excellence regarding ${info.row.original.fullName} (${info.row.original.studentId}).`,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#15966A] hover:underline inline-flex items-center gap-0.5"
                    title="Open WhatsApp"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>
          );
        },
      }),
      colHelper.accessor("latestPaymentStatus", {
        header: "Fee Status",
        cell: (info) => (
          <div className="space-y-0.5">
            <StatusBadge status={info.getValue()} />
            {info.row.original.totalOutstanding > 0 && (
              <div className="pt-0.5">
                <SensitiveAmount
                  amount={info.row.original.totalOutstanding}
                  prefix="Due: "
                  size="sm"
                  label={`${info.row.original.fullName} outstanding due`}
                  className="text-[11px] font-medium text-[#D94848]"
                />
              </div>
            )}
          </div>
        ),
      }),
      colHelper.accessor("status", {
        header: "Status",
        cell: (info) => <StatusBadge status={info.getValue()} />,
      }),
      colHelper.display({
        id: "actions",
        header: "Actions",
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <Link
              to={`/mms-administration/students/${row.original.studentId}`}
              className="h-8 px-2.5 rounded-[8px] border border-[#E7EBF2] bg-white text-[12px] font-medium text-[#172033] hover:bg-[#F8FAFC] inline-flex items-center gap-1"
            >
              <Eye className="h-3.5 w-3.5 text-[#64748B]" />
              Profile
            </Link>
            {canWrite && (
              <HelpTooltip
                guide={FEATURE_GUIDES["action-edit-student"]}
                placement="top"
              >
                <Link
                  to={`/mms-administration/students/${row.original.studentId}?edit=1`}
                  aria-label={`Edit ${row.original.fullName}`}
                  className="h-8 px-2.5 rounded-[8px] border border-[#E7EBF2] bg-white text-[12px] font-medium text-[#243B64] hover:bg-[#EEF2FF] hover:text-[#4263EB] hover:border-[#4263EB]/30 inline-flex items-center gap-1 transition-colors"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </Link>
              </HelpTooltip>
            )}
            <button
              type="button"
              onClick={() => setQrTarget(row.original)}
              className="h-8 w-8 rounded-[8px] border border-[#E7EBF2] bg-white flex items-center justify-center text-[#243B64] hover:bg-[#EEF2FF] hover:text-[#4263EB] cursor-pointer"
              title="View QR Card"
            >
              <QrCode className="h-4 w-4" />
            </button>
            {canWrite && (
              <select
                aria-label={`Change status for ${row.original.studentId}`}
                value={row.original.status}
                onChange={(e) =>
                  statusMutation.mutate({
                    id: row.original.studentId,
                    status: e.target.value as StudentStatus,
                  })
                }
                className="h-8 px-2 text-[12px] border border-[#E7EBF2] rounded-[8px] bg-white text-[#172033]"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
                <option value="Suspended">Suspended</option>
                <option value="Completed">Completed</option>
                <option value="Withdrawn">Withdrawn</option>
              </select>
            )}
          </div>
        ),
      }),
    ],
    [batchMap, canWrite, statusMutation],
  );

  const studentDrag = useDragReorder<StudentRow>({
    items: studentsQuery.data || [],
    getId: (s) => s.studentId,
    enabled: canWrite && !reorderStudentsMutation.isPending,
    onCommit: (orderedIds) => {
      if (sorting.length > 0) setSorting([]);
      reorderStudentsMutation.mutate(orderedIds);
    },
  });

  const table = useLegacyTable({
    data: studentDrag.orderedItems,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (!canRead) return <AccessRestrictedPanel />;

  const students = studentDrag.orderedItems;
  const handleExportCsv = () => {
    exportToCsv(
      "mentorium-students",
      students.map((s) => ({
        StudentID: s.studentId,
        FullName: s.fullName,
        Class: s.currentClass,
        Group: s.academicGroup,
        Institution: s.institution,
        GuardianName: s.guardianName,
        GuardianPhone: s.guardianPhone,
        WhatsApp: s.guardianWhatsapp,
        Status: s.status,
        FeeStatus: s.latestPaymentStatus,
        TotalOutstandingBDT: s.totalOutstanding,
      })),
    );
  };

  const handleExportXlsx = () => {
    exportToXlsx(
      "mentorium-students",
      "Students",
      students.map((s) => ({
        StudentID: s.studentId,
        FullName: s.fullName,
        Class: s.currentClass,
        Group: s.academicGroup,
        GuardianPhone: s.guardianPhone,
        Status: s.status,
        OutstandingBDT: s.totalOutstanding,
      })),
    );
  };

  return (
    <div>
      <PageHeader
        title={t("students.title")}
        description={t("students.subtitle")}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExportCsv}>
              <Download className="h-4 w-4" />
              CSV
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportXlsx}>
              <Download className="h-4 w-4" />
              Excel
            </Button>
            {canWrite && (
              <HelpTooltip
                guide={FEATURE_GUIDES["action-add-student"]}
                placement="bottom"
              >
                <Button size="sm" onClick={() => setAddOpen(true)}>
                  <Plus className="h-4 w-4" />
                  {t("students.addStudent")}
                </Button>
              </HelpTooltip>
            )}
          </>
        }
      />

      {/* Filter Bar */}
      <Card className="p-4 mb-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, name, phone, school..."
              className={`${inputClass} pl-9`}
            />
          </div>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className={selectClass}
            aria-label="Filter by Class"
          >
            <option value="ALL">All Classes</option>
            {filterClassOptions.map((cls) => (
              <option key={cls} value={cls}>
                {cls}
              </option>
            ))}
          </select>

          <select
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            className={selectClass}
            aria-label="Filter by Batch"
          >
            <option value="ALL">All Batches</option>
            {(academicsQuery.data?.batches || []).map((b) => (
              <option key={b.batchId} value={b.batchId}>
                {b.name} {b.visibility === "PRIVATE" ? "(Private)" : ""}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={selectClass}
            aria-label="Filter by Status"
          >
            <option value="ALL">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
            <option value="Suspended">Suspended</option>
            <option value="Completed">Completed</option>
            <option value="Withdrawn">Withdrawn</option>
          </select>
        </div>
      </Card>

      {/* Desktop Data Table + Mobile Cards */}
      <Card className="overflow-hidden">
        {studentsQuery.isLoading ? (
          <LoadingSkeleton rows={6} />
        ) : students.length === 0 ? (
          <EmptyState
            title="No students match your filter"
            description="Adjust search criteria or register a new student with an automatic institutional ID."
            action={
              canWrite && (
                <Button size="sm" onClick={() => setAddOpen(true)}>
                  <Plus className="h-4 w-4" />
                  {t("students.addStudent")}
                </Button>
              )
            }
          />
        ) : (
          <>
            {canWrite && students.length > 1 && (
              <div className="px-4 py-2 bg-[#F8FAFC] border-b border-[#E7EBF2] flex items-center justify-between gap-2 text-[12px] text-[#64748B]">
                <span className="inline-flex items-center gap-1.5">
                  <GripVertical className="h-3.5 w-3.5 text-[#94A3B8]" />
                  Drag rows to change student serial — Student IDs (MIE-S001…)
                  and QR codes update automatically.
                </span>
                {reorderStudentsMutation.isPending && (
                  <span className="text-[#4263EB] font-semibold">
                    Updating IDs &amp; QR…
                  </span>
                )}
              </div>
            )}

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  {table.getHeaderGroups().map((hg) => (
                    <tr
                      key={hg.id}
                      className="bg-[#F8FAFC] border-b border-[#E7EBF2]"
                    >
                      {canWrite && (
                        <th
                          className="w-9 pl-3 pr-1 py-3 text-[12px] font-semibold uppercase text-[#94A3B8]"
                          aria-label="Drag handle"
                        />
                      )}
                      {hg.headers.map((header) => (
                        <th
                          key={header.id}
                          onClick={header.column.getToggleSortingHandler()}
                          className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.04em] text-[#64748B] cursor-pointer select-none whitespace-nowrap"
                        >
                          <div className="inline-flex items-center gap-1">
                            {flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )}
                            {header.column.getCanSort() && (
                              <ArrowUpDown className="h-3 w-3 text-[#94A3B8]" />
                            )}
                          </div>
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-[#E7EBF2]">
                  {table.getRowModel().rows.map((row) => {
                    const sid = row.original.studentId;
                    const isDragging = studentDrag.isDragging(sid);
                    const isOver = studentDrag.isDragOver(sid);
                    return (
                      <tr
                        key={sid}
                        data-student-id={sid}
                        {...studentDrag.getDragProps(sid)}
                        className={`transition-colors ${
                          isDragging
                            ? "opacity-45 bg-[#EEF2FF]/60"
                            : isOver
                              ? "bg-[#EEF2FF]/80 shadow-[inset_0_2px_0_0_#4263EB]"
                              : "hover:bg-[#F8FAFC]"
                        }`}
                      >
                        {canWrite && (
                          <td className="w-9 pl-3 pr-1 py-3.5 align-middle text-[#94A3B8] hover:text-[#4263EB] cursor-grab active:cursor-grabbing">
                            <GripVertical
                              className="h-4 w-4"
                              aria-label={`Drag to reorder ${row.original.fullName}`}
                            />
                          </td>
                        )}
                        {row.getVisibleCells().map((cell) => (
                          <td
                            key={cell.id}
                            className="px-4 py-3.5 text-[14px] align-middle"
                          >
                            {flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext(),
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card View */}
            <div className="md:hidden divide-y divide-[#E7EBF2]">
              {students.map((s) => {
                const isDragging = studentDrag.isDragging(s.studentId);
                const isOver = studentDrag.isDragOver(s.studentId);
                return (
                  <div
                    key={s.studentId}
                    {...studentDrag.getDragProps(s.studentId)}
                    className={`p-4 space-y-2.5 transition-colors ${
                      isDragging
                        ? "opacity-45 bg-[#EEF2FF]/60"
                        : isOver
                          ? "bg-[#EEF2FF]/80 shadow-[inset_0_2px_0_0_#4263EB]"
                          : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        {canWrite && (
                          <GripVertical className="h-4 w-4 text-[#94A3B8] mt-1 shrink-0 cursor-grab" />
                        )}
                        <div>
                          <Link
                            to={`/mms-administration/students/${s.studentId}`}
                            className="text-[15px] font-semibold text-[#172033]"
                          >
                            {s.fullName}
                          </Link>
                          <div className="font-mono text-[12px] font-semibold text-[#4263EB]">
                            {s.studentId}
                            {s.currentClass ? ` · ${s.currentClass}` : ""}
                          </div>
                        </div>
                      </div>
                      <StatusBadge status={s.status} />
                    </div>
                    <div className="text-[12px] text-[#64748B]">
                      {s.guardianName || s.guardianPhone
                        ? `Guardian: ${s.guardianName || "—"}${s.guardianPhone ? ` (${s.guardianPhone})` : ""}`
                        : "Guardian details not added yet"}
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={s.latestPaymentStatus} />
                        {s.totalOutstanding > 0 && (
                          <SensitiveAmount
                            amount={s.totalOutstanding}
                            size="sm"
                            label={`${s.fullName} outstanding due`}
                            className="text-[12px] font-semibold text-[#D94848]"
                          />
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setQrTarget(s)}
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          QR
                        </Button>
                        {canWrite && (
                          <Link
                            to={`/mms-administration/students/${s.studentId}?edit=1`}
                            className="h-8 px-2.5 rounded-[8px] border border-[#E7EBF2] bg-white text-[#243B64] text-[12px] font-semibold inline-flex items-center gap-1"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Link>
                        )}
                        <Link
                          to={`/mms-administration/students/${s.studentId}`}
                          className="h-8 px-3 rounded-[8px] bg-[#EEF2FF] text-[#4263EB] text-[12px] font-semibold inline-flex items-center"
                        >
                          Open
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Card>

      {/* Register Student Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Register New Student"
        description="Only Student Full Name is required — you can save now and update documents & other details anytime later."
        size="lg"
      >
        <form
          onSubmit={form.handleSubmit((v) => createMutation.mutate(v))}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field
              label="Student Full Name"
              required
              error={form.formState.errors.fullName?.message}
            >
              <input
                {...form.register("fullName")}
                className={inputClass}
                placeholder="e.g. Nafisa Tabassum"
              />
            </Field>
            <Field
              label="Nickname (বাসায় ডাকা নাম)"
              error={form.formState.errors.nickname?.message}
            >
              <input
                {...form.register("nickname")}
                className={inputClass}
                placeholder="যেমন: নাফিসা — guardian SMS-এ এই নাম যাবে (optional)"
              />
            </Field>
            <Field
              label="Nickname (English — LCD display)"
              error={form.formState.errors.nicknameEn?.message}
            >
              <input
                {...form.register("nicknameEn")}
                className={inputClass}
                maxLength={16}
                placeholder="e.g. Nafisa — attendance machine LCD will show this (optional)"
              />
            </Field>
            <Field
              label="Date of Birth"
              error={form.formState.errors.dateOfBirth?.message}
            >
              <input
                type="date"
                {...form.register("dateOfBirth")}
                className={inputClass}
              />
            </Field>
            <Field label="Gender">
              <select {...form.register("gender")} className={selectClass}>
                <option value="">Not specified (optional)</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </Field>
            <Field
              label="School / College"
              error={form.formState.errors.institution?.message}
            >
              <input
                {...form.register("institution")}
                className={inputClass}
                placeholder="e.g. Viqarunnisa Noon School (optional)"
              />
            </Field>
            <Field
              label="Current Class"
              error={form.formState.errors.currentClass?.message}
            >
              <input
                type="text"
                list="student-class-suggestions"
                {...form.register("currentClass")}
                className={inputClass}
                placeholder="e.g. Class 5, Class 8, SSC, HSC 1st Year (optional)"
              />
              <datalist id="student-class-suggestions">
                {classSuggestions.map((cls) => (
                  <option key={cls} value={cls} />
                ))}
              </datalist>
            </Field>
            <Field label="Academic Group">
              <select
                {...form.register("academicGroup")}
                className={selectClass}
              >
                <option value="">Not specified (optional)</option>
                <option value="Science">Science</option>
                <option value="Commerce">Commerce</option>
                <option value="Humanities">Humanities</option>
                <option value="General">General</option>
              </select>
            </Field>
            <Field label="Assign Primary Batch">
              <select {...form.register("batchId")} className={selectClass}>
                <option value="">Select batch (optional)</option>
                {(academicsQuery.data?.batches || []).map((b) => (
                  <option key={b.batchId} value={b.batchId}>
                    {b.name} — {formatBdt(b.monthlyFee)}/mo
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Admission Date">
              <input
                type="date"
                {...form.register("admissionDate")}
                className={inputClass}
              />
            </Field>
          </div>

          {availableSubjectOptions.length > 0 && (
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[12px] font-semibold text-[#243B64]">
                    Enrolled Subjects ({selectedSubjectIds.length} /{" "}
                    {availableSubjectOptions.length})
                  </div>
                  <p className="text-[11px] text-[#64748B]">
                    Select 1, 2, or all subjects this student attends. Monthly
                    fee &amp; 66% teacher shares calculate from selected
                    subjects.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedSubjectIds(
                      selectedSubjectIds.length ===
                        availableSubjectOptions.length
                        ? []
                        : availableSubjectOptions.map((s) => s.subjectId),
                    )
                  }
                  className="text-[11px] font-semibold text-[#4263EB] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  {selectedSubjectIds.length === availableSubjectOptions.length
                    ? "Clear All"
                    : "Select All"}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {availableSubjectOptions.map((sub) => {
                  const checked = selectedSubjectIds.includes(sub.subjectId);
                  return (
                    <label
                      key={sub.subjectId}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-[8px] border text-[13px] cursor-pointer ${
                        checked
                          ? "bg-[#EEF2FF]/60 border-[#4263EB]/40 text-[#172033]"
                          : "bg-white border-[#E7EBF2] text-[#64748B]"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedSubjectIds((prev) =>
                              checked
                                ? prev.filter((id) => id !== sub.subjectId)
                                : [...prev, sub.subjectId],
                            )
                          }
                        />
                        <span className="font-medium truncate">
                          {sub.subjectName}
                        </span>
                      </span>
                      <span className="text-[12px] font-semibold text-[#243B64] tabular-nums shrink-0">
                        {formatBdt(sub.monthlyFee)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <Field
            label="Present Address"
            error={form.formState.errors.presentAddress?.message}
          >
            <input
              {...form.register("presentAddress")}
              className={inputClass}
              placeholder="House, Road, Area, Dhaka (optional)"
            />
          </Field>

          <div className="pt-2 border-t border-[#E7EBF2]">
            <h3 className="text-[13px] font-semibold text-[#243B64] mb-3">
              Guardian Information (Optional)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field
                label="Guardian Name"
                error={form.formState.errors.guardianName?.message}
              >
                <input
                  {...form.register("guardianName")}
                  className={inputClass}
                  placeholder="Father / Mother Name (optional)"
                />
              </Field>
              <Field label="Relationship">
                <select
                  {...form.register("guardianRelationship")}
                  className={selectClass}
                >
                  <option value="">Not specified (optional)</option>
                  <option value="Father">Father</option>
                  <option value="Mother">Mother</option>
                  <option value="Brother">Brother</option>
                  <option value="Guardian">Legal Guardian</option>
                </select>
              </Field>
              <Field
                label="Guardian Mobile"
                error={form.formState.errors.guardianPhone?.message}
              >
                <input
                  {...form.register("guardianPhone")}
                  className={inputClass}
                  placeholder="017XXXXXXXX (optional)"
                />
              </Field>
              <Field
                label="Guardian WhatsApp"
                error={form.formState.errors.guardianWhatsapp?.message}
              >
                <input
                  {...form.register("guardianWhatsapp")}
                  className={inputClass}
                  placeholder="017XXXXXXXX (optional)"
                />
              </Field>
            </div>
          </div>

          <div className="pt-2 border-t border-[#E7EBF2] space-y-3">
            <h3 className="text-[13px] font-semibold text-[#243B64]">
              Fee &amp; Discount Configuration (BDT)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <Field label="Fee Override (৳)">
                <input
                  type="number"
                  {...form.register("monthlyFeeOverride")}
                  className={inputClass}
                  placeholder={`Auto (${formatBdt(feePreview.grossFee)})`}
                />
              </Field>
              <Field label="Discount Type">
                <select
                  {...form.register("discountType")}
                  className={selectClass}
                >
                  <option value="NONE">None</option>
                  <option value="FIXED">Fixed (৳)</option>
                  <option value="PERCENTAGE">Percentage (%)</option>
                </select>
              </Field>
              <Field label="Discount Value">
                <input
                  type="number"
                  {...form.register("discountValue")}
                  className={inputClass}
                  min={0}
                />
              </Field>
              <Field label="Waiver (৳)">
                <input
                  type="number"
                  {...form.register("waiverAmount")}
                  className={inputClass}
                  min={0}
                />
              </Field>
            </div>

            {feePreview.breakdown.items.length > 0 && (
              <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E7EBF2] text-[12px] space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#243B64]">
                    Monthly Fee Preview ({feePreview.breakdown.items.length}{" "}
                    subject
                    {feePreview.breakdown.items.length === 1 ? "" : "s"})
                  </span>
                  <span className="tabular-nums font-semibold text-[#15966A]">
                    Gross {formatBdt(feePreview.breakdown.grossTotal)}
                    {feePreview.breakdown.discountAmount +
                      feePreview.breakdown.waiverAmount >
                      0 && (
                      <span className="text-[#D99020]">
                        {" "}
                        −{" "}
                        {formatBdt(
                          feePreview.breakdown.discountAmount +
                            feePreview.breakdown.waiverAmount,
                        )}
                      </span>
                    )}{" "}
                    = Net {formatBdt(feePreview.breakdown.netPrincipal)}/mo
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {feePreview.breakdown.items.map((item) => (
                    <span
                      key={item.subjectId}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-white border border-[#E7EBF2] text-[11px] text-[#172033] tabular-nums"
                    >
                      <span className="font-medium">{item.subjectName}:</span>
                      <span>
                        {formatBdt(
                          item.allocatedNet,
                          item.allocatedNet % 1 !== 0,
                        )}
                      </span>
                      {item.allocatedDiscount > 0 && (
                        <span className="text-[#D99020]">
                          (−
                          {formatBdt(
                            item.allocatedDiscount,
                            item.allocatedDiscount % 1 !== 0,
                          )}
                          )
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#E7EBF2]">
            <Field
              label="Student Portal Initial Password (Optional)"
              helperText="A Student Portal profile is created automatically. Leave blank to auto-generate a secure password."
            >
              <input
                type="text"
                {...form.register("portalPassword")}
                className={`${inputClass} font-mono`}
                placeholder="Auto-generate (e.g. MIE-XXXXXX)"
              />
            </Field>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E7EBF2]">
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createMutation.isPending}>
              <UserCheck className="h-4 w-4" />
              Register Student
            </Button>
          </div>
        </form>
      </Modal>

      {/* Auto-Created Student Portal Credentials Modal */}
      <Modal
        open={Boolean(issuedCredentials)}
        onClose={() => setIssuedCredentials(null)}
        title="Student Portal Account Ready"
        description="Share these login credentials with the student. For security, this password is shown once."
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (!issuedCredentials) return;
                const link = `${window.location.origin}/mms-administration/portal?id=${encodeURIComponent(issuedCredentials.studentId)}`;
                navigator.clipboard?.writeText(
                  `Mentorium Student Portal\nLogin Link: ${link}\nStudent ID: ${issuedCredentials.studentId}\nPassword: ${issuedCredentials.password}`,
                );
                notify({
                  variant: "success",
                  title: "Login link & credentials copied to clipboard",
                });
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Link &amp; Credentials
            </Button>
            <Button size="sm" onClick={() => setIssuedCredentials(null)}>
              Done
            </Button>
          </div>
        }
      >
        {issuedCredentials && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#243B64]">
              <KeyRound className="h-4 w-4 text-[#4263EB]" />
              <span>{issuedCredentials.fullName}</span>
            </div>
            <div className="p-4 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] space-y-2.5 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="text-[#64748B]">Student ID</span>
                <span className="font-mono font-bold text-[#4263EB] text-[14px]">
                  {issuedCredentials.studentId}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#64748B]">Portal Password</span>
                <span className="font-mono font-bold text-[#172033] text-[15px]">
                  {issuedCredentials.password}
                </span>
              </div>
              <div className="pt-2 border-t border-[#E7EBF2] space-y-1">
                <span className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wide">
                  Direct Student Login Link
                </span>
                <div className="font-mono text-[11.5px] text-[#4263EB] bg-white px-2.5 py-1.5 rounded-[6px] border border-[#E7EBF2] break-all select-all">
                  {`${window.location.origin}/mms-administration/portal?id=${encodeURIComponent(issuedCredentials.studentId)}`}
                </div>
              </div>
            </div>
            <p className="text-[12px] text-[#64748B]">
              Share the direct link above — it opens the{" "}
              <strong>Student Portal</strong> login tab automatically with their
              Student ID ready.
            </p>
          </div>
        )}
      </Modal>

      {/* QR Identity Card Modal */}
      <QrIdCardModal
        open={Boolean(qrTarget)}
        onClose={() => setQrTarget(null)}
        personId={qrTarget?.studentId || ""}
        personName={qrTarget?.fullName || ""}
        personType="STUDENT"
        subtitle={
          qrTarget
            ? `${qrTarget.currentClass} · ${qrTarget.academicGroup}`
            : undefined
        }
        tokenValue={qrTarget?.activeQrToken}
        canRegenerate={canWrite}
        regenerating={regenQrMutation.isPending}
        onRegenerate={() =>
          qrTarget && regenQrMutation.mutate(qrTarget.studentId)
        }
      />
    </div>
  );
}
