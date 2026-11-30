import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MessageCircle, Copy, Download, Check } from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import type { Student } from '../../types/mms';
import {
  AccessRestrictedPanel,
  Button,
  Card,
  EmptyState,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
  selectClass,
} from '../../components/ui/primitives';
import { useFinanceData } from '../finance/useFinanceData';
import { SensitiveAmount } from '../../components/ui/SensitiveAmount';
import {
  buildWhatsAppLink,
  exportToCsv,
  exportToXlsx,
  formatBdt,
  formatMonthYear,
} from '../../lib/utils';
import { resolveBillingSchedule } from '../../lib/businessRules';

export function WhatsAppContactsPage() {
  const { can, notify } = useAuth();
  const [classFilter, setClassFilter] = useState('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const canManage = can('communication.manage');
  const studentsQuery = useQuery({
    queryKey: ['students-whatsapp'],
    queryFn: async () => (await apiRequest<{ students: Student[] }>('/students')).data!.students,
    enabled: canManage,
  });

  if (!canManage) return <AccessRestrictedPanel />;

  const students = (studentsQuery.data || []).filter(
    (s) => classFilter === 'ALL' || s.currentClass === classFilter
  );

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(key);
      notify({ variant: 'success', title: 'Copied to clipboard' });
      setTimeout(() => setCopiedKey(null), 1800);
    });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const copySelectedNumbers = () => {
    const nums = students
      .filter((s) => selectedIds.length === 0 || selectedIds.includes(s.studentId))
      .map((s) => s.guardianWhatsapp)
      .join(', ');
    copyText('bulk', nums);
  };

  const exportRows = students.map((s) => ({
    StudentID: s.studentId,
    StudentName: s.fullName,
    Class: s.currentClass,
    GuardianName: s.guardianName,
    GuardianPhone: s.guardianPhone,
    WhatsApp: s.guardianWhatsapp,
  }));

  return (
    <div>
      <PageHeader
        title="WhatsApp Guardian Directory"
        description="Filter guardian WhatsApp contacts, copy numbers for manual broadcasts, or launch verified click-to-chat links (SRS §11)."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={copySelectedNumbers}>
              {copiedKey === 'bulk' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              Copy {selectedIds.length > 0 ? `Selected (${selectedIds.length})` : 'Filtered Numbers'}
            </Button>
            <Button variant="outline" size="sm" onClick={() => exportToCsv('whatsapp-contacts', exportRows)}>
              <Download className="h-4 w-4" />
              CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => exportToXlsx('whatsapp-contacts', 'Contacts', exportRows)}>
              <Download className="h-4 w-4" />
              Excel
            </Button>
          </>
        }
      />

      <Card className="p-4 mb-5 flex items-center gap-3">
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className={`${selectClass} max-w-xs`}
          aria-label="Filter by Class"
        >
          <option value="ALL">All Classes</option>
          {Array.from(
            new Set(
              (studentsQuery.data || [])
                .map((s) => s.currentClass?.trim())
                .filter((c): c is string => Boolean(c))
            )
          )
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
            .map((cls) => (
              <option key={cls} value={cls}>
                {cls}
              </option>
            ))}
        </select>
        <span className="text-[13px] text-[#64748B]">{students.length} guardian contacts</span>
      </Card>

      <Card className="overflow-hidden">
        {studentsQuery.isLoading ? (
          <LoadingSkeleton rows={5} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3 w-10">Sel</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Guardian</th>
                  <th className="px-4 py-3">WhatsApp</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {students.map((s) => (
                  <tr key={s.studentId} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(s.studentId)}
                        onChange={() => toggleSelect(s.studentId)}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#172033]">{s.fullName}</div>
                      <div className="font-mono text-[11px] text-[#4263EB]">{s.studentId}</div>
                    </td>
                    <td className="px-4 py-3">{s.currentClass}</td>
                    <td className="px-4 py-3">{s.guardianName} ({s.guardianRelationship})</td>
                    <td className="px-4 py-3 font-mono tabular-nums text-[#15966A]">{s.guardianWhatsapp}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => copyText(s.studentId, s.guardianWhatsapp)}
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </Button>
                        <a
                          href={buildWhatsAppLink(
                            s.guardianWhatsapp,
                            `Assalamu Alaikum ${s.guardianName}, this is Mentorium: Institute of Excellence regarding ${s.fullName} (${s.studentId}).`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 px-3 rounded-[8px] bg-[#EAF8F1] text-[#15966A] text-[12px] font-semibold hover:bg-[#D4F2E3] inline-flex items-center gap-1"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WhatsApp
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export function PaymentRemindersPage() {
  const { can } = useAuth();
  const [templateType, setTemplateType] = useState<'MONTHLY_FEE' | 'LATE_FINE'>('MONTHLY_FEE');
  const canManage = can('communication.manage');
  const query = useFinanceData(canManage);

  const studentMap = useMemo(
    () => new Map((query.data?.students || []).map((s) => [s.studentId, s])),
    [query.data]
  );

  if (!canManage) return <AccessRestrictedPanel />;

  const dueObligations = (query.data?.obligations || []).filter((o) =>
    templateType === 'LATE_FINE' ? o.finalFine > o.paidFine : o.totalOutstanding > 0
  );

  const buildTemplateMessage = (o: (typeof dueObligations)[number]) => {
    const st = studentMap.get(o.studentId);
    const period = formatMonthYear(o.billingMonth, o.billingYear);
    const schedule = resolveBillingSchedule(o.billingYear, o.billingMonth);
    if (templateType === 'LATE_FINE') {
      // SRS §11.5 Late Fine Notification Template
      return `Assalamu Alaikum. Dear Guardian of ${st?.fullName || o.studentId} (ID: ${o.studentId}), your monthly tuition fee for ${period} at Mentorium: Institute of Excellence is past the payment window (${schedule.windowLabelEn}). Outstanding Principal: ${formatBdt(o.outstandingPrincipal)}, Late Fine (${o.chargeableLateDays} days @ ৳50/day): ${formatBdt(o.finalFine)}, Total Payable: ${formatBdt(o.totalOutstanding)}. Please contact the office or submit a payment delay application if needed.`;
    }
    // SRS §11.4 Monthly Fee Reminder Template
    return `Assalamu Alaikum. Dear Guardian of ${st?.fullName || o.studentId} (ID: ${o.studentId}), this is a polite reminder from Mentorium: Institute of Excellence for ${period} monthly fee. Principal Due: ${formatBdt(o.outstandingPrincipal)}, Payment Window: ${schedule.windowLabelEn} (${o.paymentWindowStart} to ${o.dueDate}). Thank you for your cooperation.`;
  };

  return (
    <div>
      <PageHeader
        title="WhatsApp Payment & Late Fine Reminders"
        description="Launch prefilled institutional WhatsApp click-to-chat messages following SRS §11.4 & §11.5 templates."
      />

      <div className="flex flex-wrap items-center gap-2 mb-5">
        <button
          type="button"
          onClick={() => setTemplateType('MONTHLY_FEE')}
          className={`h-9 px-4 rounded-[8px] text-[13px] font-semibold cursor-pointer ${
            templateType === 'MONTHLY_FEE'
              ? 'bg-[#4263EB] text-white'
              : 'bg-white border border-[#E7EBF2] text-[#64748B]'
          }`}
        >
          Monthly Fee Reminder (§11.4)
        </button>
        <button
          type="button"
          onClick={() => setTemplateType('LATE_FINE')}
          className={`h-9 px-4 rounded-[8px] text-[13px] font-semibold cursor-pointer ${
            templateType === 'LATE_FINE'
              ? 'bg-[#D99020] text-white'
              : 'bg-white border border-[#E7EBF2] text-[#64748B]'
          }`}
        >
          Late Fine Notice (§11.5)
        </button>
      </div>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <LoadingSkeleton rows={5} />
        ) : dueObligations.length === 0 ? (
          <EmptyState title="No pending reminders for this template" />
        ) : (
          <div className="divide-y divide-[#E7EBF2]">
            {dueObligations.map((o) => {
              const st = studentMap.get(o.studentId);
              const msg = buildTemplateMessage(o);
              return (
                <div key={o.obligationId} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1 max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#172033]">{st?.fullName || o.studentId}</span>
                      <span className="font-mono text-[12px] text-[#4263EB]">{o.studentId}</span>
                      <StatusBadge status={o.paymentStatus} />
                      <SensitiveAmount
                        amount={o.totalOutstanding}
                        prefix="Due: "
                        size="sm"
                        label={`${st?.fullName || o.studentId} outstanding due`}
                        className="text-[12px] font-bold text-[#D94848]"
                      />
                    </div>
                    <p className="text-[12px] text-[#64748B] leading-relaxed">{msg}</p>
                  </div>
                  <div className="shrink-0">
                    <a
                      href={buildWhatsAppLink(st?.guardianWhatsapp || '', msg)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 px-4 rounded-[8px] bg-[#15966A] text-white text-[13px] font-semibold hover:bg-[#117A56] inline-flex items-center gap-1.5"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Send via WhatsApp
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
