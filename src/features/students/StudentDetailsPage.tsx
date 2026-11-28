import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
} from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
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
  Subject,
} from '../../types/mms';
import {
  AccessRestrictedPanel,
  Button,
  Card,
  EmptyState,
  LoadingSkeleton,
  StatusBadge,
} from '../../components/ui/primitives';
import { QrIdCardModal } from '../../components/ui/QrIdCardModal';
import { ReceiptPreviewModal } from '../../components/ui/ReceiptPreviewModal';
import {
  buildStudentPaymentReceipt,
  type InstitutionalReceiptData,
} from '../../lib/receiptBuilder';
import { downloadReceiptPdf } from '../../lib/receiptPdf';
import {
  buildWhatsAppLink,
  formatBdt,
  formatDateTimeDhaka,
  formatMonthYear,
  formatTimeDhaka,
} from '../../lib/utils';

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
  auditLogs: AuditLog[];
}

type DetailTab =
  | 'overview'
  | 'academic'
  | 'batches'
  | 'fees'
  | 'attendance'
  | 'guardian'
  | 'documents'
  | 'activity';

const TABS: Array<{ id: DetailTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: User },
  { id: 'academic', label: 'Academic Info', icon: BookOpen },
  { id: 'batches', label: 'Batch & Subjects', icon: Calendar },
  { id: 'fees', label: 'Fee History', icon: CreditCard },
  { id: 'attendance', label: 'Attendance', icon: Clock },
  { id: 'guardian', label: 'Guardian Info', icon: MessageCircle },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'activity', label: 'Activity Log', icon: Shield },
];

export function StudentDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [qrOpen, setQrOpen] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<InstitutionalReceiptData | null>(null);

  const canRead = can('students.read');
  const canWrite = can('students.write');

  const detailQuery = useQuery({
    queryKey: ['student-detail', id],
    queryFn: async () => {
      const res = await apiRequest<StudentDetailResponse>(`/students/${id}`);
      return res.data!;
    },
    enabled: canRead && Boolean(id),
  });

  const regenQrMutation = useMutation({
    mutationFn: async () => {
      return apiRequest<{ qrToken: QRToken }>(`/qr/${id}/regenerate`, {
        method: 'POST',
        body: { personType: 'STUDENT' },
      });
    },
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['student-detail', id] });
    },
    onError: (err: Error) => {
      notify({ variant: 'error', title: 'QR regeneration failed', description: err.message });
    },
  });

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
            <Link to="/students" className="text-[14px] font-semibold text-[#4263EB] hover:underline">
              Back to Students
            </Link>
          }
        />
      </Card>
    );
  }

  const { student, batches, subjects, obligations, payments, fines, applications, attendance, qrToken, auditLogs } =
    data;
  const totalOutstanding = obligations.reduce((s, o) => s + o.totalOutstanding, 0);
  const totalPaid = payments.filter((p) => p.status === 'Completed').reduce((s, p) => s + p.totalAmount, 0);
  const presentDays = attendance.filter((a) => a.status === 'Present' || a.status === 'Late').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/students"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#64748B] hover:text-[#172033]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Students
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={buildWhatsAppLink(
              student.guardianWhatsapp,
              `Assalamu Alaikum ${student.guardianName}, Mentorium: Institute of Excellence update regarding ${student.fullName} (${student.studentId}).`
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3.5 rounded-[8px] border border-[#E7EBF2] bg-white text-[13px] font-semibold text-[#15966A] hover:bg-[#EAF8F1] inline-flex items-center gap-1.5"
          >
            <MessageCircle className="h-4 w-4" />
            WhatsApp Guardian
          </a>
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
                <h1 className="text-[22px] font-bold text-[#243B64]">{student.fullName}</h1>
                <StatusBadge status={student.status} />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[#64748B] mt-1">
                <span className="font-mono font-semibold text-[#4263EB]">{student.studentId}</span>
                <span>{student.currentClass} · {student.academicGroup}</span>
                <span>{student.institution}</span>
                <span>Admitted {student.admissionDate}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 sm:gap-6 pt-3 md:pt-0 border-t md:border-t-0 border-[#E7EBF2]">
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">Total Paid</div>
              <div className="text-[18px] font-bold text-[#15966A] tabular-nums">{formatBdt(totalPaid)}</div>
            </div>
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">Outstanding</div>
              <div className="text-[18px] font-bold text-[#D94848] tabular-nums">{formatBdt(totalOutstanding)}</div>
            </div>
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">Sessions</div>
              <div className="text-[18px] font-bold text-[#172033] tabular-nums">{presentDays} / {attendance.length}</div>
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
                    ? 'bg-[#EEF2FF] text-[#4263EB] font-semibold'
                    : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]'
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
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="p-5 space-y-3">
            <h2 className="text-[15px] font-semibold text-[#243B64]">Personal Profile</h2>
            <dl className="grid grid-cols-2 gap-y-3 text-[13px]">
              <dt className="text-[#64748B]">Institutional ID</dt>
              <dd className="font-mono font-semibold text-[#172033]">{student.studentId}</dd>
              <dt className="text-[#64748B]">Date of Birth</dt>
              <dd className="text-[#172033]">{student.dateOfBirth}</dd>
              <dt className="text-[#64748B]">Gender</dt>
              <dd className="text-[#172033]">{student.gender || '—'}</dd>
              <dt className="text-[#64748B]">Blood Group</dt>
              <dd className="text-[#172033]">{student.bloodGroup || '—'}</dd>
              <dt className="text-[#64748B]">Present Address</dt>
              <dd className="text-[#172033]">{student.presentAddress}</dd>
              <dt className="text-[#64748B]">Remarks</dt>
              <dd className="text-[#172033]">{student.remarks || '—'}</dd>
            </dl>
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="text-[15px] font-semibold text-[#243B64]">Fee & Discount Summary</h2>
            <dl className="grid grid-cols-2 gap-y-3 text-[13px]">
              <dt className="text-[#64748B]">Monthly Fee Override</dt>
              <dd className="font-semibold text-[#172033] tabular-nums">
                {student.monthlyFeeOverride ? formatBdt(student.monthlyFeeOverride) : 'Batch Default'}
              </dd>
              <dt className="text-[#64748B]">Discount Policy</dt>
              <dd className="text-[#172033]">
                {student.discountType === 'PERCENTAGE'
                  ? `${student.discountValue || 0}%`
                  : student.discountType === 'FIXED'
                    ? formatBdt(student.discountValue || 0)
                    : 'None'}
              </dd>
              <dt className="text-[#64748B]">Waiver Amount</dt>
              <dd className="text-[#172033] tabular-nums">{formatBdt(student.waiverAmount || 0)}</dd>
              <dt className="text-[#64748B]">Scholarship Info</dt>
              <dd className="text-[#172033]">{student.scholarshipInfo || '—'}</dd>
              <dt className="text-[#64748B]">Active QR Token</dt>
              <dd className="font-mono text-[12px] text-[#4263EB]">{qrToken?.tokenValue || 'Not Issued'}</dd>
            </dl>
          </Card>
        </div>
      )}

      {activeTab === 'academic' && (
        <Card className="p-5">
          <h2 className="text-[15px] font-semibold text-[#243B64] mb-4">Academic Information</h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-[13px]">
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2]">
              <dt className="text-[#64748B]">School / College</dt>
              <dd className="font-semibold text-[#172033] mt-1">{student.institution}</dd>
            </div>
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2]">
              <dt className="text-[#64748B]">Academic Level</dt>
              <dd className="font-semibold text-[#172033] mt-1">{student.academicLevel}</dd>
            </div>
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2]">
              <dt className="text-[#64748B]">Current Class & Group</dt>
              <dd className="font-semibold text-[#172033] mt-1">
                {student.currentClass} ({student.academicGroup})
              </dd>
            </div>
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2]">
              <dt className="text-[#64748B]">Academic Session</dt>
              <dd className="font-semibold text-[#172033] mt-1">{student.sessionId}</dd>
            </div>
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2]">
              <dt className="text-[#64748B]">Admission Date</dt>
              <dd className="font-semibold text-[#172033] mt-1">{student.admissionDate}</dd>
            </div>
          </dl>
        </Card>
      )}

      {activeTab === 'batches' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="p-5">
            <h2 className="text-[15px] font-semibold text-[#243B64] mb-3">Enrolled Batches</h2>
            {batches.length === 0 ? (
              <EmptyState title="No active batch enrollments" />
            ) : (
              <div className="space-y-3">
                {batches.map((b) => (
                  <div key={b.batchId} className="p-3.5 rounded-[10px] border border-[#E7EBF2] bg-[#F8FAFC]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#172033]">{b.name}</span>
                      <StatusBadge status={b.visibility === 'PRIVATE' ? 'Private' : b.status} />
                    </div>
                    <div className="text-[12px] text-[#64748B] mt-1">
                      {b.category} · {b.schedule} · {formatBdt(b.monthlyFee)}/mo
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="text-[15px] font-semibold text-[#243B64] mb-3">Assigned Subjects</h2>
            {subjects.length === 0 ? (
              <EmptyState title="No individual subjects assigned" />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {subjects.map((sub) => (
                  <div key={sub.subjectId} className="p-3 rounded-[10px] border border-[#E7EBF2]">
                    <div className="font-mono text-[11px] font-semibold text-[#4263EB]">{sub.code}</div>
                    <div className="text-[13px] font-semibold text-[#172033]">{sub.name}</div>
                    <div className="text-[12px] text-[#64748B]">{sub.category}</div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'fees' && (
        <div className="space-y-5">
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E7EBF2]">
              <h2 className="text-[15px] font-semibold text-[#243B64]">Monthly Fee Obligations</h2>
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
                        <div className="text-[11px] text-[#64748B]">Due: {o.dueDate}</div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatBdt(o.netPrincipal)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-[#15966A]">{formatBdt(o.paidPrincipal)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-[#D99020]">
                        {formatBdt(o.finalFine)}
                        {o.fineProvisional && <span className="block text-[10px]">Provisional</span>}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#D94848]">
                        {formatBdt(o.totalOutstanding)}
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
              <h2 className="text-[15px] font-semibold text-[#243B64]">Payment Receipts ({payments.length})</h2>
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
                      const obl = obligations.find((o) => o.obligationId === p.obligationId);
                      const batchName = batches.find((b) => b.batchId === p.batchId)?.name;
                      const receiptObj = buildStudentPaymentReceipt({
                        payment: p,
                        obligation: obl,
                        student,
                        batchName,
                      });
                      return (
                        <tr key={p.paymentId}>
                          <td className="px-4 py-3 font-mono font-semibold text-[#4263EB]">{p.paymentId}</td>
                          <td className="px-4 py-3">{p.paymentDate}</td>
                          <td className="px-4 py-3">{p.paymentMethod}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{formatBdt(p.principalPaid)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{formatBdt(p.finePaid)}</td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold">{formatBdt(p.totalAmount)}</td>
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
                                  const fileName = downloadReceiptPdf(receiptObj);
                                  notify({ variant: 'success', title: 'Receipt PDF downloaded', description: fileName });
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

      {activeTab === 'attendance' && (
        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E7EBF2]">
            <h2 className="text-[15px] font-semibold text-[#243B64]">QR Attendance History</h2>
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
                      <td className="px-4 py-3 tabular-nums">{formatTimeDhaka(a.entryTimestamp)}</td>
                      <td className="px-4 py-3 tabular-nums">{formatTimeDhaka(a.exitTimestamp)}</td>
                      <td className="px-4 py-3 tabular-nums">
                        {a.durationMinutes !== undefined ? `${a.durationMinutes} min` : '—'}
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

      {activeTab === 'guardian' && (
        <Card className="p-5">
          <h2 className="text-[15px] font-semibold text-[#243B64] mb-4">Guardian & Emergency Contact</h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px]">
            <div>
              <dt className="text-[#64748B]">Guardian Name</dt>
              <dd className="font-semibold text-[#172033] mt-0.5">{student.guardianName}</dd>
            </div>
            <div>
              <dt className="text-[#64748B]">Relationship</dt>
              <dd className="font-semibold text-[#172033] mt-0.5">{student.guardianRelationship}</dd>
            </div>
            <div>
              <dt className="text-[#64748B]">Primary Mobile</dt>
              <dd className="font-semibold text-[#172033] tabular-nums mt-0.5">{student.guardianPhone}</dd>
            </div>
            <div>
              <dt className="text-[#64748B]">WhatsApp Number</dt>
              <dd className="font-semibold text-[#15966A] tabular-nums mt-0.5">{student.guardianWhatsapp}</dd>
            </div>
            <div>
              <dt className="text-[#64748B]">Secondary / Emergency Contact</dt>
              <dd className="text-[#172033] mt-0.5">
                {student.guardianSecondaryPhone || student.emergencyContact || 'Not provided'}
              </dd>
            </div>
          </dl>
        </Card>
      )}

      {activeTab === 'documents' && (
        <Card className="p-5 space-y-4">
          <h2 className="text-[15px] font-semibold text-[#243B64]">Applications & Supporting References</h2>
          {applications.length === 0 && fines.length === 0 ? (
            <EmptyState
              title="No fee delay applications or fine documents"
              description="Submitted payment delay applications and exemption references will appear here."
            />
          ) : (
            <div className="space-y-3">
              {applications.map((app) => (
                <div key={app.applicationId} className="p-3.5 rounded-[10px] border border-[#E7EBF2] bg-[#F8FAFC]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#172033]">
                      Delay Application · {formatMonthYear(app.billingMonth, app.billingYear)}
                    </span>
                    <StatusBadge status={app.reviewStatus} />
                  </div>
                  <p className="text-[13px] text-[#64748B] mt-1">{app.reason}</p>
                  <div className="text-[11px] text-[#94A3B8] mt-1">
                    Ref: {app.referenceNumber || app.applicationId} · Submitted {app.submissionDate}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {activeTab === 'activity' && (
        <Card className="p-5">
          <h2 className="text-[15px] font-semibold text-[#243B64] mb-3">Audit Activity Log</h2>
          {auditLogs.length === 0 ? (
            <EmptyState title="No audit events logged yet" />
          ) : (
            <div className="divide-y divide-[#E7EBF2]">
              {auditLogs.map((log) => (
                <div key={log.auditId} className="py-3 flex items-center justify-between gap-3 text-[13px]">
                  <div>
                    <span className="font-semibold text-[#172033]">{log.actionType.replace(/_/g, ' ')}</span>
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

      <ReceiptPreviewModal
        receipt={selectedReceipt}
        onClose={() => setSelectedReceipt(null)}
      />
    </div>
  );
}
