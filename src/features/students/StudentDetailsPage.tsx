import React, { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  QrCode,
  MessageCircle,
  Calendar,
  BookOpen,
  CreditCard,
  Shield,
  FileText,
  Clock,
  User,
  Receipt,
  Download,
  Pencil,
  KeyRound,
  Copy,
} from "lucide-react";
import { apiRequest } from "../../services/api/apiClient";
import { useAuth } from "../../contexts/AuthContext";
import type {
  AttendanceSession,
  AuditLog,
  Batch,
  FeeObligation,
  FinancialLedgerEntry,
  LateFineRecord,
  Payment,
  PaymentApplication,
  QRToken,
  Student,
  StudentPortalAccountSummary,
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
  StatusBadge,
  inputClass,
  selectClass,
} from "../../components/ui/primitives";
import { QrIdCardModal } from "../../components/ui/QrIdCardModal";
import { ReceiptPreviewModal } from "../../components/ui/ReceiptPreviewModal";
import { HelpTooltip } from "../../components/ui/HelpTooltip";
import { SensitiveAmount } from "../../components/ui/SensitiveAmount";
import { FEATURE_GUIDES } from "../../lib/featureGuides";
import {
  buildStudentPaymentReceipt,
  type InstitutionalReceiptData,
} from "../../lib/receiptBuilder";
import { downloadReceiptPdf } from "../../lib/receiptPdf";
import {
  buildWhatsAppLink,
  formatBdt,
  formatDateTimeDhaka,
  formatMonthYear,
  formatTimeDhaka,
} from "../../lib/utils";
import {
  calculateSubjectFeeBreakdown,
  resolveBatchSubjects,
  resolveStudentMonthlyGrossFee,
} from "../../lib/subjectRevenue";

interface StudentDetailResponse {
  student: Student;
  batches: Batch[];
  subjects: Subject[];
  obligations: FeeObligation[];
  payments: Payment[];
  ledger: FinancialLedgerEntry[];
  fines: LateFineRecord[];
  applications: PaymentApplication[];
  attendance: AttendanceSession[];
  qrToken: QRToken | null;
  portalAccount?: StudentPortalAccountSummary | null;
  auditLogs: AuditLog[];
}

type DetailTab =
  | "overview"
  | "academic"
  | "batches"
  | "fees"
  | "attendance"
  | "guardian"
  | "documents"
  | "activity";

const TABS: Array<{
  id: DetailTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "overview", label: "Overview", icon: User },
  { id: "academic", label: "Academic Info", icon: BookOpen },
  { id: "batches", label: "Batch & Subjects", icon: Calendar },
  { id: "fees", label: "Fee History", icon: CreditCard },
  { id: "attendance", label: "Attendance", icon: Clock },
  { id: "guardian", label: "Guardian Info", icon: MessageCircle },
  { id: "documents", label: "Documents", icon: FileText },
  { id: "activity", label: "Activity Log", icon: Shield },
];

const STUDENT_STATUSES: StudentStatus[] = [
  "Active",
  "Inactive",
  "Suspended",
  "Completed",
  "Withdrawn",
];

const CLASS_SUGGESTIONS = [
  "Class 6",
  "Class 7",
  "Class 8",
  "Class 9",
  "Class 10 (SSC)",
  "Class 11 (HSC 1st Year)",
  "Class 12 (HSC 2nd Year)",
  "O Level",
  "A Level",
  "Admission Candidate",
];

export function StudentDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<DetailTab>("overview");
  const [qrOpen, setQrOpen] = useState(false);
  const [selectedReceipt, setSelectedReceipt] =
    useState<InstitutionalReceiptData | null>(null);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [portalModalOpen, setPortalModalOpen] = useState(false);
  const [customPortalPassword, setCustomPortalPassword] = useState("");
  const [issuedPortalPassword, setIssuedPortalPassword] = useState<
    string | null
  >(null);
  const [profileForm, setProfileForm] = useState({
    fullName: "",
    nickname: "",
    nicknameEn: "",
    status: "Active" as StudentStatus,
    dateOfBirth: "",
    gender: "" as "" | "Male" | "Female" | "Other",
    bloodGroup: "",
    presentAddress: "",
    permanentAddress: "",
    institution: "",
    academicLevel: "",
    currentClass: "",
    academicGroup: "Science" as Student["academicGroup"],
    sessionId: "",
    admissionDate: "",
    guardianName: "",
    guardianRelationship: "",
    guardianPhone: "",
    guardianWhatsapp: "",
    guardianSecondaryPhone: "",
    emergencyContact: "",
    scholarshipInfo: "",
    remarks: "",
  });
  const [editSubjectsOpen, setEditSubjectsOpen] = useState(false);
  const [editSubjectIds, setEditSubjectIds] = useState<string[]>([]);
  const [editOverride, setEditOverride] = useState("");
  const [editDiscountType, setEditDiscountType] =
    useState<Student["discountType"]>("NONE");
  const [editDiscountValue, setEditDiscountValue] = useState("0");
  const [editWaiverAmount, setEditWaiverAmount] = useState("0");

  const canRead = can("students.read");
  const canWrite = can("students.write");

  const detailQuery = useQuery({
    queryKey: ["student-detail", id],
    queryFn: async () => {
      const res = await apiRequest<StudentDetailResponse>(`/students/${id}`);
      return res.data!;
    },
    enabled: canRead && Boolean(id),
  });

  const academicsQuery = useQuery({
    queryKey: ["academics"],
    queryFn: async () => {
      const res = await apiRequest<{ subjects: Subject[]; batches: Batch[] }>(
        "/academics",
      );
      return res.data!;
    },
    enabled: canRead,
  });

  const updateProfileMutation = useMutation({
    mutationFn: async () => {
      const fullName = profileForm.fullName.trim();
      const nickname = profileForm.nickname.trim();
      const nicknameEn = profileForm.nicknameEn.trim();
      if (nicknameEn && !/^[A-Za-z ]{1,16}$/.test(nicknameEn))
        throw new Error(
          "English nickname: English letters and spaces only, max 16 characters.",
        );
      const currentClass = profileForm.currentClass.trim();
      const institution = profileForm.institution.trim();
      const presentAddress = profileForm.presentAddress.trim();
      const guardianName = profileForm.guardianName.trim();
      const guardianRelationship = profileForm.guardianRelationship.trim();
      const guardianPhone = profileForm.guardianPhone.trim();
      const guardianWhatsapp =
        profileForm.guardianWhatsapp.trim() || guardianPhone;

      if (fullName.length < 2)
        throw new Error("Full name must be at least 2 characters.");

      const payload: Record<string, unknown> = {
        fullName,
        nickname,
        nicknameEn,
        status: profileForm.status,
        dateOfBirth: profileForm.dateOfBirth.trim(),
        bloodGroup: profileForm.bloodGroup.trim(),
        presentAddress,
        permanentAddress: profileForm.permanentAddress.trim(),
        institution,
        academicLevel: profileForm.academicLevel.trim(),
        currentClass,
        academicGroup: profileForm.academicGroup,
        sessionId: profileForm.sessionId.trim(),
        admissionDate: profileForm.admissionDate.trim(),
        guardianName,
        guardianRelationship,
        guardianPhone,
        guardianWhatsapp,
        guardianSecondaryPhone: profileForm.guardianSecondaryPhone.trim(),
        emergencyContact: profileForm.emergencyContact.trim(),
        scholarshipInfo: profileForm.scholarshipInfo.trim(),
        remarks: profileForm.remarks.trim(),
        gender: profileForm.gender || "",
      };

      return apiRequest(`/students/${id}`, {
        method: "PATCH",
        body: payload,
      });
    },
    onSuccess: (res) => {
      notify({
        variant: "success",
        title: res.message || "Student profile updated",
      });
      queryClient.invalidateQueries({ queryKey: ["student-detail", id] });
      queryClient.invalidateQueries({ queryKey: ["students"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary-shell"] });
      setEditProfileOpen(false);
    },
    onError: (err: Error) => {
      notify({
        variant: "error",
        title: "Profile update failed",
        description: err.message,
      });
    },
  });

  const updateSubjectsMutation = useMutation({
    mutationFn: async () => {
      return apiRequest(`/students/${id}`, {
        method: "PATCH",
        body: {
          subjectIds: editSubjectIds,
          monthlyFeeOverride:
            editOverride.trim() === "" ? null : Number(editOverride),
          discountType: editDiscountType,
          discountValue: Number(editDiscountValue) || 0,
          waiverAmount: Number(editWaiverAmount) || 0,
        },
      });
    },
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      queryClient.invalidateQueries({ queryKey: ["student-detail", id] });
      queryClient.invalidateQueries({ queryKey: ["students"] });
      queryClient.invalidateQueries({ queryKey: ["finance-overview"] });
      setEditSubjectsOpen(false);
    },
    onError: (err: Error) => {
      notify({
        variant: "error",
        title: "Update failed",
        description: err.message,
      });
    },
  });

  const regenQrMutation = useMutation({
    mutationFn: async () => {
      return apiRequest<{ qrToken: QRToken }>(`/qr/${id}/regenerate`, {
        method: "POST",
        body: { personType: "STUDENT" },
      });
    },
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      queryClient.invalidateQueries({ queryKey: ["student-detail", id] });
    },
    onError: (err: Error) => {
      notify({
        variant: "error",
        title: "QR regeneration failed",
        description: err.message,
      });
    },
  });

  const portalPasswordMutation = useMutation({
    mutationFn: async (opts: {
      password?: string;
      autoGenerate?: boolean;
      status?: "Active" | "Disabled";
    }) => {
      return apiRequest<{
        account: StudentPortalAccountSummary;
        issuedPassword?: string;
      }>(`/students/${id}/portal-password`, {
        method: "POST",
        body: opts,
      });
    },
    onSuccess: (res) => {
      notify({
        variant: "success",
        title: res.message || "Student portal credentials updated",
      });
      if (res.data?.issuedPassword) {
        setIssuedPortalPassword(res.data.issuedPassword);
        setCustomPortalPassword("");
      }
      queryClient.invalidateQueries({ queryKey: ["student-detail", id] });
    },
    onError: (err: Error) => {
      notify({
        variant: "error",
        title: "Portal update failed",
        description: err.message,
      });
    },
  });

  const populateProfileForm = (st: Student) => {
    setProfileForm({
      fullName: st.fullName || "",
      nickname: st.nickname || "",
      nicknameEn: st.nicknameEn || "",
      status: st.status,
      dateOfBirth: st.dateOfBirth || "",
      gender: st.gender || "",
      bloodGroup: st.bloodGroup || "",
      presentAddress: st.presentAddress || "",
      permanentAddress: st.permanentAddress || "",
      institution: st.institution || "",
      academicLevel: st.academicLevel || "",
      currentClass: st.currentClass || "",
      academicGroup: st.academicGroup || "General",
      sessionId: st.sessionId || "",
      admissionDate: st.admissionDate || "",
      guardianName: st.guardianName || "",
      guardianRelationship: st.guardianRelationship || "",
      guardianPhone: st.guardianPhone || "",
      guardianWhatsapp: st.guardianWhatsapp || st.guardianPhone || "",
      guardianSecondaryPhone: st.guardianSecondaryPhone || "",
      emergencyContact: st.emergencyContact || "",
      scholarshipInfo: st.scholarshipInfo || "",
      remarks: st.remarks || "",
    });
  };

  useEffect(() => {
    if (
      searchParams.get("edit") === "1" &&
      canWrite &&
      detailQuery.data?.student
    ) {
      populateProfileForm(detailQuery.data.student);
      setEditProfileOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete("edit");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, canWrite, detailQuery.data?.student, setSearchParams]);

  if (!canRead) return <AccessRestrictedPanel />;
  if (detailQuery.isLoading) return <LoadingSkeleton rows={8} />;

  const data = detailQuery.data;
  if (!data) {
    return (
      <Card className="p-8">
        <EmptyState
          title="Student record not found"
          description="The requested institutional student ID could not be located."
          action={
            <Link
              to="/mms-administration/students"
              className="text-[14px] font-semibold text-[#4263EB] hover:underline"
            >
              Back to Students
            </Link>
          }
        />
      </Card>
    );
  }

  const {
    student,
    batches,
    subjects,
    obligations,
    payments,
    fines,
    applications,
    attendance,
    qrToken,
    auditLogs,
  } = data;
  const totalOutstanding = obligations.reduce(
    (s, o) => s + o.totalOutstanding,
    0,
  );
  const totalOutstandingPrincipal = obligations.reduce(
    (s, o) => s + o.outstandingPrincipal,
    0,
  );
  const totalOutstandingFine = obligations.reduce(
    (s, o) => s + Math.max(0, o.finalFine - o.paidFine),
    0,
  );
  const unpaidBillCount = obligations.filter(
    (o) => o.totalOutstanding > 0,
  ).length;
  const totalPaid = payments
    .filter((p) => p.status === "Completed")
    .reduce((s, p) => s + p.totalAmount, 0);
  const presentDays = attendance.filter(
    (a) => a.status === "Present" || a.status === "Late",
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/mms-administration/students"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#64748B] hover:text-[#172033]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Students
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {(student.guardianWhatsapp || student.guardianPhone) && (
            <a
              href={buildWhatsAppLink(
                student.guardianWhatsapp || student.guardianPhone,
                `Assalamu Alaikum${student.guardianName ? ` ${student.guardianName}` : ""}, Mentorium: Institute of Excellence update regarding ${student.fullName} (${student.studentId}).`,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 px-3.5 rounded-[8px] border border-[#E7EBF2] bg-white text-[13px] font-semibold text-[#15966A] hover:bg-[#EAF8F1] inline-flex items-center gap-1.5"
            >
              <MessageCircle className="h-4 w-4" />
              WhatsApp Guardian
            </a>
          )}
          {canWrite && (
            <HelpTooltip
              guide={FEATURE_GUIDES["action-edit-student"]}
              placement="bottom"
            >
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  populateProfileForm(student);
                  setEditProfileOpen(true);
                }}
              >
                <Pencil className="h-4 w-4" />
                Edit Profile
              </Button>
            </HelpTooltip>
          )}
          {canWrite && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setIssuedPortalPassword(null);
                setCustomPortalPassword("");
                setPortalModalOpen(true);
              }}
            >
              <KeyRound className="h-4 w-4" />
              Portal Access
            </Button>
          )}
          <Button size="sm" onClick={() => setQrOpen(true)}>
            <QrCode className="h-4 w-4" />
            QR ID Card
          </Button>
        </div>
      </div>

      {/* Header Summary Card */}
      <Card className="p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="h-14 w-14 rounded-[12px] bg-[#EEF2FF] text-[#4263EB] flex items-center justify-center text-[20px] font-bold shrink-0">
              {student.fullName.charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-[22px] font-bold text-[#243B64]">
                  {student.fullName}
                </h1>
                <StatusBadge status={student.status} />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[#64748B] mt-1">
                <span className="font-mono font-semibold text-[#4263EB]">
                  {student.studentId}
                </span>
                {(student.currentClass || student.academicGroup) && (
                  <span>
                    {[student.currentClass, student.academicGroup]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
                {student.institution && <span>{student.institution}</span>}
                {student.admissionDate && (
                  <span>Admitted {student.admissionDate}</span>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 sm:gap-6 pt-3 md:pt-0 border-t md:border-t-0 border-[#E7EBF2]">
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                Total Paid
              </div>
              <div className="mt-0.5">
                <SensitiveAmount
                  amount={totalPaid}
                  size="lg"
                  label="Total paid"
                  className="text-[18px] font-bold text-[#15966A]"
                />
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                Outstanding
              </div>
              <div className="mt-0.5">
                <SensitiveAmount
                  amount={totalOutstanding}
                  size="lg"
                  label="Total outstanding"
                  className="text-[18px] font-bold text-[#D94848]"
                />
              </div>
              {totalOutstanding > 0 && (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveTab("fees")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setActiveTab("fees");
                    }
                  }}
                  className="mt-1 text-left text-[11px] text-[#64748B] hover:text-[#4263EB] transition-colors cursor-pointer flex flex-wrap items-center gap-1"
                  title="Open Fee History to see monthly fee and late fine breakdown"
                >
                  {totalOutstandingFine > 0 ? (
                    <>
                      <span>Fee</span>
                      <span onClick={(e) => e.stopPropagation()}>
                        <SensitiveAmount
                          amount={totalOutstandingPrincipal}
                          size="sm"
                          label="Outstanding monthly fee principal"
                          className="font-semibold text-[#243B64]"
                        />
                      </span>
                      <span>+ Fine</span>
                      <span onClick={(e) => e.stopPropagation()}>
                        <SensitiveAmount
                          amount={totalOutstandingFine}
                          size="sm"
                          label="Outstanding late fine"
                          className="font-semibold text-[#D99020]"
                        />
                      </span>
                    </>
                  ) : (
                    <span>
                      {unpaidBillCount} unpaid{" "}
                      {unpaidBillCount === 1 ? "bill" : "bills"} · View Fee
                      History
                    </span>
                  )}
                </div>
              )}
            </div>
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                Sessions
              </div>
              <div className="text-[18px] font-bold text-[#172033] tabular-nums">
                {presentDays} / {attendance.length}
              </div>
            </div>
          </div>
        </div>

        {/* 8-Tab Navigation per UI Spec §6 */}
        <div className="flex items-center gap-1 overflow-x-auto border-t border-[#E7EBF2] mt-5 pt-3 -mb-2">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? "bg-[#EEF2FF] text-[#4263EB] font-semibold"
                    : "text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Tab Content */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-[#243B64]">
                Personal Profile
              </h2>
              {canWrite && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    populateProfileForm(student);
                    setEditProfileOpen(true);
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </Button>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-y-3 text-[13px]">
              <dt className="text-[#64748B]">Institutional ID</dt>
              <dd className="font-mono font-semibold text-[#172033]">
                {student.studentId}
              </dd>
              <dt className="text-[#64748B]">Date of Birth</dt>
              <dd className="text-[#172033]">{student.dateOfBirth || "—"}</dd>
              <dt className="text-[#64748B]">Gender</dt>
              <dd className="text-[#172033]">{student.gender || "—"}</dd>
              <dt className="text-[#64748B]">Blood Group</dt>
              <dd className="text-[#172033]">{student.bloodGroup || "—"}</dd>
              <dt className="text-[#64748B]">Present Address</dt>
              <dd className="text-[#172033]">
                {student.presentAddress || "—"}
              </dd>
              <dt className="text-[#64748B]">Permanent Address</dt>
              <dd className="text-[#172033]">
                {student.permanentAddress || "—"}
              </dd>
              <dt className="text-[#64748B]">Remarks</dt>
              <dd className="text-[#172033]">{student.remarks || "—"}</dd>
            </dl>
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="text-[15px] font-semibold text-[#243B64]">
              Fee & Discount Summary
            </h2>
            <dl className="grid grid-cols-2 gap-y-3 text-[13px]">
              <dt className="text-[#64748B]">Monthly Fee Override</dt>
              <dd className="font-semibold text-[#172033] tabular-nums">
                {student.monthlyFeeOverride ? (
                  <SensitiveAmount
                    amount={student.monthlyFeeOverride}
                    size="sm"
                    label="Monthly fee override"
                  />
                ) : (
                  "Batch Default"
                )}
              </dd>
              <dt className="text-[#64748B]">Discount Policy</dt>
              <dd className="text-[#172033]">
                {student.discountType === "PERCENTAGE" ? (
                  `${student.discountValue || 0}%`
                ) : student.discountType === "FIXED" ? (
                  <SensitiveAmount
                    amount={student.discountValue || 0}
                    size="sm"
                    label="Fixed discount"
                  />
                ) : (
                  "None"
                )}
              </dd>
              <dt className="text-[#64748B]">Waiver Amount</dt>
              <dd className="text-[#172033] tabular-nums">
                <SensitiveAmount
                  amount={student.waiverAmount || 0}
                  size="sm"
                  label="Waiver amount"
                />
              </dd>
              <dt className="text-[#64748B]">Scholarship Info</dt>
              <dd className="text-[#172033]">
                {student.scholarshipInfo || "—"}
              </dd>
              <dt className="text-[#64748B]">Active QR Token</dt>
              <dd className="font-mono text-[12px] text-[#4263EB]">
                {qrToken?.tokenValue || "Not Issued"}
              </dd>
            </dl>
          </Card>
        </div>
      )}

      {activeTab === "academic" && (
        <Card className="p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-[15px] font-semibold text-[#243B64]">
              Academic Information
            </h2>
            {canWrite && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  populateProfileForm(student);
                  setEditProfileOpen(true);
                }}
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Academic Info
              </Button>
            )}
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-[13px]">
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2]">
              <dt className="text-[#64748B]">School / College</dt>
              <dd className="font-semibold text-[#172033] mt-1">
                {student.institution || "Not provided"}
              </dd>
            </div>
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2]">
              <dt className="text-[#64748B]">Academic Level</dt>
              <dd className="font-semibold text-[#172033] mt-1">
                {student.academicLevel || "Not provided"}
              </dd>
            </div>
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2]">
              <dt className="text-[#64748B]">Current Class & Group</dt>
              <dd className="font-semibold text-[#172033] mt-1">
                {student.currentClass
                  ? `${student.currentClass}${student.academicGroup ? ` (${student.academicGroup})` : ""}`
                  : student.academicGroup || "Not provided"}
              </dd>
            </div>
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2]">
              <dt className="text-[#64748B]">Academic Session</dt>
              <dd className="font-semibold text-[#172033] mt-1">
                {student.sessionId || "Not provided"}
              </dd>
            </div>
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2]">
              <dt className="text-[#64748B]">Admission Date</dt>
              <dd className="font-semibold text-[#172033] mt-1">
                {student.admissionDate || "Not provided"}
              </dd>
            </div>
          </dl>
        </Card>
      )}

      {activeTab === "batches" &&
        (() => {
          const primaryBatch = batches[0];
          const catalogSubjects = academicsQuery.data?.subjects || subjects;
          const resolvedFee = resolveStudentMonthlyGrossFee({
            enrollmentMode: student.enrollmentMode,
            monthlyFeeOverride: student.monthlyFeeOverride,
            studentSubjectIds: student.subjectIds,
            batch: primaryBatch,
            subjects: catalogSubjects,
          });
          const breakdown = calculateSubjectFeeBreakdown({
            takenSubjects: resolvedFee.takenSubjects,
            grossOverride: resolvedFee.grossFee,
            discountType: student.discountType,
            discountValue: student.discountValue ?? 0,
            waiverAmount: student.waiverAmount ?? 0,
          });

          const openEditModal = () => {
            setEditSubjectIds(student.subjectIds || []);
            setEditOverride(
              student.monthlyFeeOverride !== undefined
                ? String(student.monthlyFeeOverride)
                : "",
            );
            setEditDiscountType(student.discountType);
            setEditDiscountValue(String(student.discountValue || 0));
            setEditWaiverAmount(String(student.waiverAmount || 0));
            setEditSubjectsOpen(true);
          };

          return (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <Card className="p-5">
                  <h2 className="text-[15px] font-semibold text-[#243B64] mb-3">
                    Enrolled Batches
                  </h2>
                  {batches.length === 0 ? (
                    <EmptyState title="No active batch enrollments" />
                  ) : (
                    <div className="space-y-3">
                      {batches.map((b) => (
                        <div
                          key={b.batchId}
                          className="p-3.5 rounded-[10px] border border-[#E7EBF2] bg-[#F8FAFC]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#172033]">
                              {b.name}
                            </span>
                            <StatusBadge
                              status={
                                b.visibility === "PRIVATE"
                                  ? "Private"
                                  : b.status
                              }
                            />
                          </div>
                          <div className="text-[12px] text-[#64748B] mt-1 flex flex-wrap items-center gap-1.5">
                            <span>
                              {b.category} · {b.schedule} · Batch Fee
                            </span>
                            <SensitiveAmount
                              amount={b.monthlyFee}
                              suffix="/mo"
                              size="sm"
                              label={`${b.name} monthly fee`}
                              className="text-[12px] text-[#243B64]"
                            />
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11.5px]">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-[5px] font-medium bg-[#EEF2FF] text-[#3550C4] border border-[#C7D2FE]">
                              {student.enrollmentMode === "SUBJECT_WISE"
                                ? "Subject-Wise Plan"
                                : "Complete Batch Plan"}
                            </span>
                            <span className="text-[#243B64] font-semibold tabular-nums inline-flex items-center gap-1">
                              <span>Effective Gross:</span>
                              <SensitiveAmount
                                amount={resolvedFee.grossFee}
                                suffix="/mo"
                                size="sm"
                                label="Effective monthly gross fee"
                                className="text-[11.5px] font-semibold text-[#243B64]"
                              />
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card className="p-5">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h2 className="text-[15px] font-semibold text-[#243B64]">
                      Assigned Subjects &amp; Proportional Net Fee
                    </h2>
                    {canWrite && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={openEditModal}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit Subjects &amp; Fee
                      </Button>
                    )}
                  </div>
                  {breakdown.items.length === 0 && subjects.length === 0 ? (
                    <EmptyState title="No individual subjects assigned" />
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {(breakdown.items.length > 0
                          ? breakdown.items
                          : subjects.map((sub) => ({
                              subjectId: sub.subjectId,
                              subjectCode: sub.code,
                              subjectName: sub.name,
                              allocatedGross: sub.defaultSubjectFee,
                              allocatedDiscount: 0,
                              allocatedNet: sub.defaultSubjectFee,
                            }))
                        ).map((item) => (
                          <div
                            key={item.subjectId}
                            className="p-3 rounded-[10px] border border-[#E7EBF2]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[11px] font-semibold text-[#4263EB]">
                                {item.subjectCode}
                              </span>
                              <SensitiveAmount
                                amount={item.allocatedNet}
                                withDecimals={item.allocatedNet % 1 !== 0}
                                suffix="/mo"
                                size="sm"
                                label={`${item.subjectName} monthly fee`}
                                className="text-[12px] font-semibold text-[#15966A]"
                              />
                            </div>
                            <div className="text-[13px] font-semibold text-[#172033] mt-0.5">
                              {item.subjectName}
                            </div>
                            {item.allocatedDiscount > 0 && (
                              <div className="text-[11px] text-[#D99020] tabular-nums mt-1 flex flex-wrap items-center gap-1">
                                <span>Gross</span>
                                <SensitiveAmount
                                  amount={item.allocatedGross}
                                  withDecimals={item.allocatedGross % 1 !== 0}
                                  size="sm"
                                  label={`${item.subjectName} gross fee`}
                                  className="text-[11px] text-[#D99020]"
                                />
                                <span>− Discount</span>
                                <SensitiveAmount
                                  amount={item.allocatedDiscount}
                                  withDecimals={
                                    item.allocatedDiscount % 1 !== 0
                                  }
                                  size="sm"
                                  label={`${item.subjectName} discount`}
                                  className="text-[11px] text-[#D99020]"
                                />
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                      {breakdown.items.length > 0 && (
                        <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E7EBF2] flex flex-wrap items-center justify-between gap-2 text-[12px]">
                          <span className="text-[#64748B]">
                            Total Monthly Payable ({breakdown.items.length}{" "}
                            subject
                            {breakdown.items.length === 1 ? "" : "s"})
                          </span>
                          <span className="font-semibold text-[#243B64] tabular-nums inline-flex flex-wrap items-center gap-1.5">
                            <SensitiveAmount
                              amount={breakdown.netPrincipal}
                              suffix="/mo"
                              size="sm"
                              label="Total monthly payable"
                              className="font-semibold text-[#243B64]"
                            />
                            {breakdown.discountAmount + breakdown.waiverAmount >
                              0 && (
                              <span className="text-[#D99020] inline-flex items-center gap-1">
                                <span>(saved</span>
                                <SensitiveAmount
                                  amount={
                                    breakdown.discountAmount +
                                    breakdown.waiverAmount
                                  }
                                  size="sm"
                                  label="Total monthly savings"
                                  className="text-[11.5px] font-semibold text-[#D99020]"
                                />
                                <span>proportionally)</span>
                              </span>
                            )}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              </div>
            </div>
          );
        })()}

      {activeTab === "fees" && (
        <div className="space-y-5">
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E7EBF2]">
              <h2 className="text-[15px] font-semibold text-[#243B64]">
                Monthly Fee Obligations
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                    <th className="px-4 py-3">Period</th>
                    <th className="px-4 py-3 text-right">Net Principal</th>
                    <th className="px-4 py-3 text-right">Paid Principal</th>
                    <th className="px-4 py-3 text-right">Final Fine</th>
                    <th className="px-4 py-3 text-right">Total Due</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EBF2] text-[13px]">
                  {obligations.map((o) => (
                    <tr key={o.obligationId}>
                      <td className="px-4 py-3 font-medium text-[#172033]">
                        {formatMonthYear(o.billingMonth, o.billingYear)}
                        <div className="text-[11px] text-[#64748B]">
                          Due: {o.dueDate}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <div className="inline-flex flex-col items-end">
                          <SensitiveAmount
                            amount={o.netPrincipal}
                            size="sm"
                            label="Net principal"
                          />
                          {(o.discountAmount > 0 || o.waiverAmount > 0) && (
                            <span className="text-[11px] text-[#64748B] mt-0.5">
                              Gross {formatBdt(o.principalAmount)} −{" "}
                              {formatBdt(o.discountAmount + o.waiverAmount)} off
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-[#15966A]">
                        <SensitiveAmount
                          amount={o.paidPrincipal}
                          size="sm"
                          label="Paid principal"
                          className="text-[#15966A]"
                        />
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-[#D99020]">
                        <div className="inline-flex flex-col items-end">
                          <SensitiveAmount
                            amount={o.finalFine}
                            size="sm"
                            label="Late fine"
                            className="text-[#D99020]"
                          />
                          {o.chargeableLateDays > 0 && (
                            <span className="block text-[10.5px] text-[#B7791F] mt-0.5">
                              {o.chargeableLateDays} late{" "}
                              {o.chargeableLateDays === 1 ? "day" : "days"}
                            </span>
                          )}
                          {o.fineProvisional && (
                            <span className="block text-[10px] mt-0.5">
                              Provisional
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#D94848]">
                        <SensitiveAmount
                          amount={o.totalOutstanding}
                          size="sm"
                          label="Total due"
                          className="font-semibold text-[#D94848]"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={o.paymentStatus} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E7EBF2]">
              <h2 className="text-[15px] font-semibold text-[#243B64]">
                Payment Receipts ({payments.length})
              </h2>
            </div>
            {payments.length === 0 ? (
              <EmptyState title="No payments recorded yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                      <th className="px-4 py-3">Payment ID</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Method</th>
                      <th className="px-4 py-3 text-right">Principal</th>
                      <th className="px-4 py-3 text-right">Fine</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7EBF2]">
                    {payments.map((p) => {
                      const obl = obligations.find(
                        (o) => o.obligationId === p.obligationId,
                      );
                      const batchName = batches.find(
                        (b) => b.batchId === p.batchId,
                      )?.name;
                      const receiptObj = buildStudentPaymentReceipt({
                        payment: p,
                        obligation: obl,
                        student,
                        batchName,
                      });
                      return (
                        <tr key={p.paymentId}>
                          <td className="px-4 py-3 font-mono font-semibold text-[#4263EB]">
                            {p.paymentId}
                          </td>
                          <td className="px-4 py-3">{p.paymentDate}</td>
                          <td className="px-4 py-3">{p.paymentMethod}</td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <SensitiveAmount
                              amount={p.principalPaid}
                              size="sm"
                              label="Principal paid"
                            />
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <SensitiveAmount
                              amount={p.finePaid}
                              size="sm"
                              label="Fine paid"
                            />
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold">
                            <SensitiveAmount
                              amount={p.totalAmount}
                              size="sm"
                              label="Total payment"
                              className="font-semibold text-[#172033]"
                            />
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge status={p.status} />
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setSelectedReceipt(receiptObj)}
                              >
                                <Receipt className="h-3.5 w-3.5" />
                                View
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  const fileName =
                                    downloadReceiptPdf(receiptObj);
                                  notify({
                                    variant: "success",
                                    title: "Receipt PDF downloaded",
                                    description: fileName,
                                  });
                                }}
                              >
                                <Download className="h-3.5 w-3.5" />
                                PDF
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === "attendance" && (
        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E7EBF2]">
            <h2 className="text-[15px] font-semibold text-[#243B64]">
              QR Attendance History
            </h2>
          </div>
          {attendance.length === 0 ? (
            <EmptyState title="No attendance sessions recorded yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Entry Time</th>
                    <th className="px-4 py-3">Exit Time</th>
                    <th className="px-4 py-3">Duration</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EBF2]">
                  {attendance.map((a) => (
                    <tr key={a.attendanceId}>
                      <td className="px-4 py-3 font-medium">{a.date}</td>
                      <td className="px-4 py-3 tabular-nums">
                        {formatTimeDhaka(a.entryTimestamp)}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {formatTimeDhaka(a.exitTimestamp)}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {a.durationMinutes !== undefined
                          ? `${a.durationMinutes} min`
                          : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={a.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {activeTab === "guardian" && (
        <Card className="p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-[15px] font-semibold text-[#243B64]">
              Guardian &amp; Emergency Contact
            </h2>
            {canWrite && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  populateProfileForm(student);
                  setEditProfileOpen(true);
                }}
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Guardian Info
              </Button>
            )}
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px]">
            <div>
              <dt className="text-[#64748B]">Guardian Name</dt>
              <dd className="font-semibold text-[#172033] mt-0.5">
                {student.guardianName || "Not provided"}
              </dd>
            </div>
            <div>
              <dt className="text-[#64748B]">Relationship</dt>
              <dd className="font-semibold text-[#172033] mt-0.5">
                {student.guardianRelationship || "Not provided"}
              </dd>
            </div>
            <div>
              <dt className="text-[#64748B]">Primary Mobile</dt>
              <dd className="font-semibold text-[#172033] tabular-nums mt-0.5">
                {student.guardianPhone || "Not provided"}
              </dd>
            </div>
            <div>
              <dt className="text-[#64748B]">WhatsApp Number</dt>
              <dd className="font-semibold text-[#15966A] tabular-nums mt-0.5">
                {student.guardianWhatsapp || "Not provided"}
              </dd>
            </div>
            <div>
              <dt className="text-[#64748B]">Secondary / Emergency Contact</dt>
              <dd className="text-[#172033] mt-0.5">
                {student.guardianSecondaryPhone ||
                  student.emergencyContact ||
                  "Not provided"}
              </dd>
            </div>
          </dl>
        </Card>
      )}

      {activeTab === "documents" && (
        <Card className="p-5 space-y-4">
          <h2 className="text-[15px] font-semibold text-[#243B64]">
            Applications & Supporting References
          </h2>
          {applications.length === 0 && fines.length === 0 ? (
            <EmptyState
              title="No fee delay applications or fine documents"
              description="Submitted payment delay applications and exemption references will appear here."
            />
          ) : (
            <div className="space-y-3">
              {applications.map((app) => (
                <div
                  key={app.applicationId}
                  className="p-3.5 rounded-[10px] border border-[#E7EBF2] bg-[#F8FAFC]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#172033]">
                      Delay Application ·{" "}
                      {formatMonthYear(app.billingMonth, app.billingYear)}
                    </span>
                    <StatusBadge status={app.reviewStatus} />
                  </div>
                  <p className="text-[13px] text-[#64748B] mt-1">
                    {app.reason}
                  </p>
                  <div className="text-[11px] text-[#94A3B8] mt-1">
                    Ref: {app.referenceNumber || app.applicationId} · Submitted{" "}
                    {app.submissionDate}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {activeTab === "activity" && (
        <Card className="p-5">
          <h2 className="text-[15px] font-semibold text-[#243B64] mb-3">
            Audit Activity Log
          </h2>
          {auditLogs.length === 0 ? (
            <EmptyState title="No audit events logged yet" />
          ) : (
            <div className="divide-y divide-[#E7EBF2]">
              {auditLogs.map((log) => (
                <div
                  key={log.auditId}
                  className="py-3 flex items-center justify-between gap-3 text-[13px]"
                >
                  <div>
                    <span className="font-semibold text-[#172033]">
                      {log.actionType.replace(/_/g, " ")}
                    </span>
                    <div className="text-[12px] text-[#64748B]">
                      By {log.userName} ({log.userRole}) · {log.requestId}
                    </div>
                  </div>
                  <span className="text-[12px] text-[#94A3B8] whitespace-nowrap">
                    {formatDateTimeDhaka(log.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      <QrIdCardModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        personId={student.studentId}
        personName={student.fullName}
        personType="STUDENT"
        subtitle={`${student.currentClass} · ${student.academicGroup}`}
        tokenValue={qrToken?.tokenValue}
        canRegenerate={canWrite}
        regenerating={regenQrMutation.isPending}
        onRegenerate={() => regenQrMutation.mutate()}
      />

      <Modal
        open={editSubjectsOpen}
        onClose={() => setEditSubjectsOpen(false)}
        title={`Edit Subjects & Discount — ${student.fullName}`}
        description="Update which subjects this student takes and any batch-level discount. Discounts cut proportionally from every taken subject."
        size="lg"
      >
        {(() => {
          const primaryBatch = batches[0];
          const catalogSubjects = academicsQuery.data?.subjects || subjects;
          const batchSubjects = primaryBatch
            ? resolveBatchSubjects({
                batch: primaryBatch,
                subjects: catalogSubjects,
              })
            : [];
          const options =
            batchSubjects.length > 0
              ? batchSubjects
              : catalogSubjects.map((s) => ({
                  subjectId: s.subjectId,
                  subjectCode: s.code,
                  subjectName: s.name,
                  monthlyFee: s.defaultSubjectFee,
                  teacherId: undefined,
                }));
          const parsedOverride =
            editOverride.trim() !== "" && Number.isFinite(Number(editOverride))
              ? Number(editOverride)
              : undefined;
          const resolved = resolveStudentMonthlyGrossFee({
            enrollmentMode: student.enrollmentMode,
            monthlyFeeOverride: parsedOverride,
            studentSubjectIds: editSubjectIds,
            batch: primaryBatch,
            subjects: catalogSubjects,
          });
          const preview = calculateSubjectFeeBreakdown({
            takenSubjects:
              resolved.takenSubjects.length > 0
                ? resolved.takenSubjects
                : options.filter((o) => editSubjectIds.includes(o.subjectId)),
            grossOverride: resolved.grossFee,
            discountType: editDiscountType,
            discountValue: Number(editDiscountValue) || 0,
            waiverAmount: Number(editWaiverAmount) || 0,
          });

          return (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="text-[12px] font-semibold text-[#243B64]">
                  Enrolled Subjects ({editSubjectIds.length} / {options.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {options.map((sub) => {
                    const checked = editSubjectIds.includes(sub.subjectId);
                    return (
                      <label
                        key={sub.subjectId}
                        className={`flex items-center justify-between gap-2 p-2.5 rounded-[8px] border text-[13px] cursor-pointer ${
                          checked
                            ? "bg-[#EEF2FF]/60 border-[#4263EB]/40 text-[#172033]"
                            : "bg-white border-[#E7EBF2] text-[#64748B]"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setEditSubjectIds((prev) =>
                                checked
                                  ? prev.filter((sid) => sid !== sub.subjectId)
                                  : [...prev, sub.subjectId],
                              )
                            }
                          />
                          <span className="font-medium">{sub.subjectName}</span>
                        </span>
                        <span className="text-[12px] font-semibold text-[#243B64] tabular-nums">
                          {formatBdt(sub.monthlyFee)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-[#E7EBF2]">
                <Field label="Fee Override (৳)">
                  <input
                    type="number"
                    min={0}
                    value={editOverride}
                    onChange={(e) => setEditOverride(e.target.value)}
                    className={inputClass}
                    placeholder={`Auto (${formatBdt(resolved.grossFee)})`}
                  />
                </Field>
                <Field label="Discount Type">
                  <select
                    value={editDiscountType}
                    onChange={(e) =>
                      setEditDiscountType(
                        e.target.value as Student["discountType"],
                      )
                    }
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
                    min={0}
                    value={editDiscountValue}
                    onChange={(e) => setEditDiscountValue(e.target.value)}
                    className={inputClass}
                  />
                </Field>
                <Field label="Waiver (৳)">
                  <input
                    type="number"
                    min={0}
                    value={editWaiverAmount}
                    onChange={(e) => setEditWaiverAmount(e.target.value)}
                    className={inputClass}
                  />
                </Field>
              </div>

              {preview.items.length > 0 && (
                <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E7EBF2] text-[12px] space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#243B64]">
                      Updated Proportional Fee Preview
                    </span>
                    <span className="font-semibold text-[#15966A] tabular-nums">
                      Net {formatBdt(preview.netPrincipal)}/mo
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {preview.items.map((item) => (
                      <span
                        key={item.subjectId}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-white border border-[#E7EBF2] text-[11px] tabular-nums"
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

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E7EBF2]">
                <Button
                  variant="outline"
                  onClick={() => setEditSubjectsOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  onClick={() => updateSubjectsMutation.mutate()}
                  loading={updateSubjectsMutation.isPending}
                >
                  Save Subjects &amp; Fee Settings
                </Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      <Modal
        open={editProfileOpen}
        onClose={() => setEditProfileOpen(false)}
        title={`Edit Student Profile — ${student.studentId}`}
        description="Only Full Name is required. Add or update personal, academic, and guardian details anytime as documents arrive."
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditProfileOpen(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => updateProfileMutation.mutate()}
              loading={updateProfileMutation.isPending}
            >
              Save Profile Changes
            </Button>
          </div>
        }
      >
        <div className="space-y-5">
          {/* Section 1: Personal Details */}
          <div>
            <h3 className="text-[12px] font-semibold uppercase tracking-wider text-[#64748B] mb-3">
              Personal Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Full Name" required>
                <input
                  value={profileForm.fullName}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, fullName: e.target.value })
                  }
                  className={inputClass}
                  placeholder="Student full name"
                />
              </Field>
              <Field label="Nickname (বাসায় ডাকা নাম)">
                <input
                  value={profileForm.nickname}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, nickname: e.target.value })
                  }
                  className={inputClass}
                  placeholder="বাসায় ডাকা নাম — guardian SMS-এ এই নাম যাবে (optional)"
                />
              </Field>
              <Field label="Nickname (English — LCD display)">
                <input
                  value={profileForm.nicknameEn}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      nicknameEn: e.target.value,
                    })
                  }
                  className={inputClass}
                  maxLength={16}
                  placeholder="e.g. Nafisa — attendance machine LCD will show this (optional)"
                />
              </Field>
              <Field label="Status">
                <select
                  value={profileForm.status}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      status: e.target.value as StudentStatus,
                    })
                  }
                  className={selectClass}
                >
                  {STUDENT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Date of Birth">
                <input
                  type="date"
                  value={profileForm.dateOfBirth}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      dateOfBirth: e.target.value,
                    })
                  }
                  className={inputClass}
                />
              </Field>
              <Field label="Gender">
                <select
                  value={profileForm.gender}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      gender: e.target.value as
                        | ""
                        | "Male"
                        | "Female"
                        | "Other",
                    })
                  }
                  className={selectClass}
                >
                  <option value="">Not specified</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </Field>
              <Field label="Blood Group">
                <input
                  value={profileForm.bloodGroup}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      bloodGroup: e.target.value,
                    })
                  }
                  className={inputClass}
                  placeholder="e.g. A+, B+, O+"
                />
              </Field>
              <Field label="Admission Date">
                <input
                  type="date"
                  value={profileForm.admissionDate}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      admissionDate: e.target.value,
                    })
                  }
                  className={inputClass}
                />
              </Field>
              <Field label="Present Address">
                <input
                  value={profileForm.presentAddress}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      presentAddress: e.target.value,
                    })
                  }
                  className={inputClass}
                  placeholder="House, Road, Area (optional)"
                />
              </Field>
              <Field label="Permanent Address">
                <input
                  value={profileForm.permanentAddress}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      permanentAddress: e.target.value,
                    })
                  }
                  className={inputClass}
                  placeholder="Optional permanent address"
                />
              </Field>
            </div>
          </div>

          {/* Section 2: Academic Details */}
          <div className="pt-3 border-t border-[#E7EBF2]">
            <h3 className="text-[12px] font-semibold uppercase tracking-wider text-[#64748B] mb-3">
              Academic Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="School / College">
                <input
                  value={profileForm.institution}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      institution: e.target.value,
                    })
                  }
                  className={inputClass}
                  placeholder="School or college name (optional)"
                />
              </Field>
              <Field
                label="Current Class"
                helperText="Type any custom class or choose a suggestion"
              >
                <input
                  type="text"
                  list="edit-student-class-suggestions"
                  value={profileForm.currentClass}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      currentClass: e.target.value,
                    })
                  }
                  className={inputClass}
                  placeholder="e.g. Class 8, Class 9 (EV), HSC 1st Year (optional)"
                />
                <datalist id="edit-student-class-suggestions">
                  {CLASS_SUGGESTIONS.map((cls) => (
                    <option key={cls} value={cls} />
                  ))}
                </datalist>
              </Field>
              <Field label="Academic Group">
                <select
                  value={profileForm.academicGroup}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      academicGroup: e.target.value as Student["academicGroup"],
                    })
                  }
                  className={selectClass}
                >
                  <option value="Science">Science</option>
                  <option value="Commerce">Commerce</option>
                  <option value="Humanities">Humanities</option>
                  <option value="General">General</option>
                </select>
              </Field>
              <Field label="Academic Level">
                <input
                  value={profileForm.academicLevel}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      academicLevel: e.target.value,
                    })
                  }
                  className={inputClass}
                  placeholder="e.g. Secondary, Higher Secondary"
                />
              </Field>
              <Field label="Academic Session">
                <input
                  value={profileForm.sessionId}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      sessionId: e.target.value,
                    })
                  }
                  className={inputClass}
                  placeholder="e.g. 2026"
                />
              </Field>
              <Field label="Scholarship Info">
                <input
                  value={profileForm.scholarshipInfo}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      scholarshipInfo: e.target.value,
                    })
                  }
                  className={inputClass}
                  placeholder="Optional scholarship note"
                />
              </Field>
            </div>
          </div>

          {/* Section 3: Guardian & Contact Details */}
          <div className="pt-3 border-t border-[#E7EBF2]">
            <h3 className="text-[12px] font-semibold uppercase tracking-wider text-[#64748B] mb-3">
              Guardian &amp; Emergency Contact
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Guardian Name">
                <input
                  value={profileForm.guardianName}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      guardianName: e.target.value,
                    })
                  }
                  className={inputClass}
                  placeholder="Father / Mother / Guardian name (optional)"
                />
              </Field>
              <Field label="Relationship">
                <input
                  value={profileForm.guardianRelationship}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      guardianRelationship: e.target.value,
                    })
                  }
                  className={inputClass}
                  placeholder="e.g. Father, Mother (optional)"
                />
              </Field>
              <Field label="Guardian Primary Mobile">
                <input
                  value={profileForm.guardianPhone}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      guardianPhone: e.target.value,
                    })
                  }
                  className={inputClass}
                  placeholder="+8801XXXXXXXXX (optional)"
                />
              </Field>
              <Field label="Guardian WhatsApp">
                <input
                  value={profileForm.guardianWhatsapp}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      guardianWhatsapp: e.target.value,
                    })
                  }
                  className={inputClass}
                  placeholder="+8801XXXXXXXXX (optional)"
                />
              </Field>
              <Field label="Secondary Phone">
                <input
                  value={profileForm.guardianSecondaryPhone}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      guardianSecondaryPhone: e.target.value,
                    })
                  }
                  className={inputClass}
                  placeholder="Optional backup number"
                />
              </Field>
              <Field label="Emergency Contact">
                <input
                  value={profileForm.emergencyContact}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      emergencyContact: e.target.value,
                    })
                  }
                  className={inputClass}
                  placeholder="Optional emergency number"
                />
              </Field>
            </div>
          </div>

          <div className="pt-3 border-t border-[#E7EBF2]">
            <Field label="Administrative Remarks">
              <input
                value={profileForm.remarks}
                onChange={(e) =>
                  setProfileForm({ ...profileForm, remarks: e.target.value })
                }
                className={inputClass}
                placeholder="Optional administrative notes"
              />
            </Field>
          </div>
        </div>
      </Modal>

      {/* Student Portal Access & Password Reset Modal */}
      <Modal
        open={portalModalOpen}
        onClose={() => setPortalModalOpen(false)}
        title={`Student Portal Access — ${student.studentId}`}
        description="Manage student login access, issue a fresh one-time password, or temporarily disable portal sign-in."
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPortalModalOpen(false)}
            >
              Close
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] flex items-center justify-between gap-3 text-[13px]">
            <div>
              <div className="text-[12px] text-[#64748B]">Portal Login ID</div>
              <div className="font-mono font-bold text-[#4263EB] text-[15px]">
                {student.studentId}
              </div>
              <div className="text-[11px] text-[#64748B] mt-0.5">
                {data.portalAccount?.lastLoginAt
                  ? `Last login: ${formatDateTimeDhaka(data.portalAccount.lastLoginAt)}`
                  : "Student has not logged in yet"}
              </div>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <StatusBadge status={data.portalAccount?.status || "Active"} />
              <button
                type="button"
                onClick={() =>
                  portalPasswordMutation.mutate({
                    status:
                      data.portalAccount?.status === "Disabled"
                        ? "Active"
                        : "Disabled",
                  })
                }
                className="text-[11px] font-semibold text-[#4263EB] hover:underline cursor-pointer"
              >
                {data.portalAccount?.status === "Disabled"
                  ? "Enable Login"
                  : "Disable Login"}
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-[10px] bg-[#EEF2FF]/60 border border-[#D8E1FB] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-[#243B64]">
                Direct Student Portal Login Link
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const link = `${window.location.origin}/mms-administration/portal?id=${encodeURIComponent(student.studentId)}`;
                  navigator.clipboard?.writeText(link);
                  notify({
                    variant: "success",
                    title: "Student login link copied to clipboard",
                  });
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Login Link
              </Button>
            </div>
            <div className="font-mono text-[12px] text-[#4263EB] bg-white px-2.5 py-1.5 rounded-[6px] border border-[#D8E1FB] break-all select-all">
              {`${window.location.origin}/mms-administration/portal?id=${encodeURIComponent(student.studentId)}`}
            </div>
            <p className="text-[11px] text-[#64748B]">
              Opening this link automatically opens the Student Portal login tab
              with {student.studentId} pre-filled.
            </p>
          </div>

          {issuedPortalPassword && (
            <div className="p-4 rounded-[10px] bg-[#EAF8F1] border border-[#A7E3C7] space-y-2">
              <div className="text-[12px] font-semibold text-[#0E6245]">
                New Student Portal Password Issued (shown once):
              </div>
              <div className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-[8px] border border-[#A7E3C7]">
                <span className="font-mono font-bold text-[15px] text-[#172033]">
                  {issuedPortalPassword}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const link = `${window.location.origin}/mms-administration/portal?id=${encodeURIComponent(student.studentId)}`;
                    navigator.clipboard?.writeText(
                      `Mentorium Student Portal\nLogin Link: ${link}\nStudent ID: ${student.studentId}\nPassword: ${issuedPortalPassword}`,
                    );
                    notify({
                      variant: "success",
                      title: "Copied Login Link, Student ID & Password",
                    });
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy All
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-3 pt-2 border-t border-[#E7EBF2]">
            <Field
              label="Set Custom Password (Min 6 characters)"
              helperText="Enter a password to assign manually, or use Auto-Generate below."
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={customPortalPassword}
                  onChange={(e) => setCustomPortalPassword(e.target.value)}
                  placeholder="Enter custom password"
                  className={`${inputClass} font-mono`}
                />
                <Button
                  size="sm"
                  disabled={customPortalPassword.trim().length < 6}
                  loading={portalPasswordMutation.isPending}
                  onClick={() =>
                    portalPasswordMutation.mutate({
                      password: customPortalPassword.trim(),
                    })
                  }
                >
                  Set Password
                </Button>
              </div>
            </Field>

            <Button
              variant="secondary"
              size="sm"
              className="w-full"
              loading={portalPasswordMutation.isPending}
              onClick={() =>
                portalPasswordMutation.mutate({ autoGenerate: true })
              }
            >
              <KeyRound className="h-4 w-4" />
              Auto-Generate New Password
            </Button>
          </div>
        </div>
      </Modal>

      <ReceiptPreviewModal
        receipt={selectedReceipt}
        onClose={() => setSelectedReceipt(null)}
      />
    </div>
  );
}
