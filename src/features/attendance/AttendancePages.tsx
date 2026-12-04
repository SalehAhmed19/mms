// import React, { useMemo, useState } from 'react';
// import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
// import {
//   Clock,
//   QrCode,
//   Download,
//   Printer,
//   Edit3,
//   Plus,
//   ShieldCheck,
//   Trash2,
//   UserX,
// } from 'lucide-react';
// import { apiRequest } from '../../services/api/apiClient';
// import { useAuth } from '../../contexts/AuthContext';
// import type { AttendanceEvent, AttendanceSession, AttendanceStatus, QRToken } from '../../types/mms';
// import {
//   AccessRestrictedPanel,
//   Button,
//   Card,
//   EmptyState,
//   Field,
//   LoadingSkeleton,
//   Modal,
//   PageHeader,
//   StatusBadge,
//   inputClass,
//   selectClass,
//   textareaClass,
// } from '../../components/ui/primitives';
// import { QrIdCardModal } from '../../components/ui/QrIdCardModal';
// import {
//   exportToCsv,
//   exportToXlsx,
//   formatTimeDhaka,
//   printCurrentReport,
// } from '../../lib/utils';
// import { getDhakaDateString } from '../../lib/businessRules';
// export { QrScannerView as QrScannerPage } from './QrScannerView';
// import {
//   canRolePerformCustomAttendance,
//   canRoleTakeAttendanceForPerson,
//   computeDailyAbsentList,
//   extractDhakaTimeHHmm,
//   validateCustomAttendanceTimes,
//   type AttendancePersonType,
// } from '../../lib/attendanceHelpers';
// import {
//   CustomAttendanceModal,
//   type CustomAttendanceInitialPerson,
// } from './CustomAttendanceModal';

// interface AttendancePayload {
//   date: string;
//   dailySessions: AttendanceSession[];
//   allSessions: AttendanceSession[];
//   recentEvents: AttendanceEvent[];
//   qrTokens: QRToken[];
//   students: Array<{
//     studentId: string;
//     fullName: string;
//     batchIds: string[];
//     currentClass?: string;
//     status: string;
//   }>;
//   teachers: Array<{
//     teacherId: string;
//     fullName: string;
//     specialization?: string;
//     status: string;
//   }>;
//   staff: Array<{
//     staffId: string;
//     fullName: string;
//     designation?: string;
//     attendanceEligible?: boolean;
//     status: string;
//   }>;
// }

// interface QrModalTarget {
//   personId: string;
//   personName: string;
//   personType: AttendancePersonType;
//   subtitle?: string;
//   tokenValue?: string;
// }

// function useAttendanceData(date: string, enabled: boolean) {
//   return useQuery({
//     queryKey: ['attendance', date],
//     queryFn: async () => {
//       const res = await apiRequest<AttendancePayload>(`/attendance?date=${encodeURIComponent(date)}`);
//       return res.data!;
//     },
//     enabled,
//   });
// }

// export function AttendanceRecordsPage() {
//   const { user, can, notify } = useAuth();
//   const queryClient = useQueryClient();
//   const [date, setDate] = useState(getDhakaDateString());
//   const [personFilter, setPersonFilter] = useState<'ALL' | AttendancePersonType>('ALL');
//   const [dateScope, setDateScope] = useState<'all' | 'selected'>('all');
//   const [sectionTab, setSectionTab] = useState<'both' | 'sessions' | 'absent'>('both');
//   const [editTarget, setEditTarget] = useState<AttendanceSession | null>(null);
//   const [qrTarget, setQrTarget] = useState<QrModalTarget | null>(null);
//   const [newStatus, setNewStatus] = useState<AttendanceStatus>('Present');
//   const [editEntryTime, setEditEntryTime] = useState('');
//   const [editExitTime, setEditExitTime] = useState('');
//   const [reason, setReason] = useState('');
//   const [customModalOpen, setCustomModalOpen] = useState(false);
//   const [customInitialPerson, setCustomInitialPerson] =
//     useState<CustomAttendanceInitialPerson | null>(null);
//   const [deleteSessionTarget, setDeleteSessionTarget] = useState<AttendanceSession | null>(null);

//   const canRead = can('attendance.read');
//   const canCorrect = can('attendance.correct');
//   const isSuperAdmin = canRolePerformCustomAttendance(user?.role).allowed;
//   const query = useAttendanceData(date, canRead);

//   const editTimeValidation = useMemo(() => {
//     if (!editTarget || !isSuperAdmin) return { valid: true as const };
//     return validateCustomAttendanceTimes({
//       date: editTarget.date,
//       status: newStatus,
//       entryTime: editEntryTime,
//       exitTime: editExitTime,
//     });
//   }, [editTarget, isSuperAdmin, newStatus, editEntryTime, editExitTime]);

//   const correctMutation = useMutation({
//     mutationFn: () => {
//       const body: Record<string, unknown> = {
//         status: newStatus,
//         correctionReason: reason.trim(),
//       };
//       if (isSuperAdmin) {
//         body.entryTime = editEntryTime.trim();
//         body.exitTime = editExitTime.trim();
//         body.clearExit = !editExitTime.trim();
//       }
//       return apiRequest(`/attendance/${editTarget!.attendanceId}`, {
//         method: 'PATCH',
//         body,
//       });
//     },
//     onSuccess: (res) => {
//       notify({ variant: 'success', title: res.message });
//       queryClient.invalidateQueries({ queryKey: ['attendance'] });
//       queryClient.invalidateQueries({ queryKey: ['dashboard'] });
//       setEditTarget(null);
//       setReason('');
//     },
//     onError: (err: Error) => notify({ variant: 'error', title: 'Correction failed', description: err.message }),
//   });

//   const deleteSessionMutation = useMutation({
//     mutationFn: (attendanceId: string) =>
//       apiRequest(`/attendance/${attendanceId}`, {
//         method: 'DELETE',
//       }),
//     onSuccess: (res) => {
//       notify({ variant: 'success', title: res.message || 'Attendance session deleted' });
//       queryClient.invalidateQueries({ queryKey: ['attendance'] });
//       queryClient.invalidateQueries({ queryKey: ['dashboard'] });
//       setDeleteSessionTarget(null);
//     },
//     onError: (err: Error) => notify({ variant: 'error', title: 'Delete failed', description: err.message }),
//   });

//   const qrTokenByPersonId = useMemo(() => {
//     const map = new Map<string, string>();
//     for (const tk of query.data?.qrTokens || []) {
//       if (tk.status === 'Active' && !map.has(tk.personId)) {
//         map.set(tk.personId, tk.tokenValue);
//       }
//     }
//     return map;
//   }, [query.data?.qrTokens]);

//   const personSubtitleById = useMemo(() => {
//     const map = new Map<string, string>();
//     for (const s of query.data?.students || []) {
//       map.set(s.studentId, s.currentClass || 'Student');
//     }
//     for (const t of query.data?.teachers || []) {
//       map.set(t.teacherId, t.specialization || 'Faculty Member');
//     }
//     for (const st of query.data?.staff || []) {
//       map.set(st.staffId, st.designation || 'Staff Member');
//     }
//     return map;
//   }, [query.data?.students, query.data?.teachers, query.data?.staff]);

//   const absentList = useMemo(
//     () =>
//       computeDailyAbsentList({
//         date,
//         dailySessions: query.data?.dailySessions || [],
//         students: query.data?.students || [],
//         teachers: query.data?.teachers || [],
//         staff: query.data?.staff || [],
//         qrTokens: query.data?.qrTokens || [],
//         personFilter,
//       }),
//     [
//       date,
//       query.data?.dailySessions,
//       query.data?.students,
//       query.data?.teachers,
//       query.data?.staff,
//       query.data?.qrTokens,
//       personFilter,
//     ]
//   );

//   if (!canRead) return <AccessRestrictedPanel />;

//   const sourceSessions =
//     dateScope === 'selected' ? query.data?.dailySessions || [] : query.data?.allSessions || [];
//   const sessions = sourceSessions.filter(
//     (s) => personFilter === 'ALL' || s.personType === personFilter
//   );

//   const dailyFiltered = (query.data?.dailySessions || []).filter(
//     (s) => personFilter === 'ALL' || s.personType === personFilter
//   );
//   const dailyCompletedCount = dailyFiltered.filter((s) => s.status === 'Present').length;
//   const dailyIncompleteCount = dailyFiltered.filter((s) => s.status === 'Incomplete Session').length;

//   const openQrForPerson = (
//     personId: string,
//     personName: string,
//     personType: AttendancePersonType,
//     subtitle?: string
//   ) => {
//     setQrTarget({
//       personId,
//       personName,
//       personType,
//       subtitle: subtitle || personSubtitleById.get(personId),
//       tokenValue: qrTokenByPersonId.get(personId),
//     });
//   };

//   return (
//     <div className="space-y-5">
//       <PageHeader
//         title="Attendance Records"
//         description="Complete entry/exit session history, direct QR code access for quick exit scanning, and daily absent list."
//         actions={
//           <div className="flex flex-wrap items-center gap-2">
//             {isSuperAdmin && (
//               <Button
//                 size="sm"
//                 onClick={() => {
//                   setCustomInitialPerson(null);
//                   setCustomModalOpen(true);
//                 }}
//               >
//                 <Plus className="h-4 w-4" />
//                 Custom Attendance
//               </Button>
//             )}
//             <Button
//               variant="outline"
//               size="sm"
//               onClick={() =>
//                 exportToCsv(
//                   `mentorium-absent-${date}`,
//                   absentList.map((a) => ({
//                     Date: date,
//                     PersonID: a.personId,
//                     Name: a.fullName,
//                     Role: a.personType,
//                     Details: a.subtitle || '',
//                     Status: 'Absent',
//                   }))
//                 )
//               }
//             >
//               <Download className="h-4 w-4" />
//               Export Absent CSV
//             </Button>
//             <Button
//               variant="outline"
//               size="sm"
//               onClick={() =>
//                 exportToCsv(
//                   'mentorium-attendance-records',
//                   sessions.map((s) => ({
//                     Date: s.date,
//                     PersonID: s.personId,
//                     Name: s.personName,
//                     Type: s.personType,
//                     Entry: formatTimeDhaka(s.entryTimestamp),
//                     Exit: formatTimeDhaka(s.exitTimestamp),
//                     DurationMin: s.durationMinutes ?? '',
//                     Status: s.status,
//                   }))
//                 )
//               }
//             >
//               <Download className="h-4 w-4" />
//               Export Logs CSV
//             </Button>
//           </div>
//         }
//       />

//       {/* Selected-Date Summary Strip */}
//       <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
//         <Card className="p-4">
//           <div className="text-[12px] text-[#64748B]">Sessions ({date})</div>
//           <div className="text-[22px] font-bold text-[#243B64] tabular-nums mt-1">
//             {dailyFiltered.length}
//           </div>
//         </Card>
//         <Card className="p-4">
//           <div className="text-[12px] text-[#64748B]">Completed (Present)</div>
//           <div className="text-[22px] font-bold text-[#15966A] tabular-nums mt-1">
//             {dailyCompletedCount}
//           </div>
//         </Card>
//         <Card className="p-4">
//           <div className="text-[12px] text-[#64748B]">In Building (Exit Pending)</div>
//           <div className="text-[22px] font-bold text-[#D99020] tabular-nums mt-1">
//             {dailyIncompleteCount}
//           </div>
//         </Card>
//         <button
//           type="button"
//           onClick={() => setSectionTab('absent')}
//           className="text-left bg-white rounded-[12px] border border-[#F8C4C4] p-4 hover:bg-[#FFF8F8] transition-colors cursor-pointer"
//         >
//           <div className="text-[12px] text-[#9E2A2A] font-medium flex items-center justify-between">
//             <span>Absent on {date}</span>
//             <UserX className="h-4 w-4 text-[#D94848]" />
//           </div>
//           <div className="text-[22px] font-bold text-[#D94848] tabular-nums mt-1">
//             {absentList.length}
//           </div>
//         </button>
//       </div>

//       {/* Filters & Section Controls */}
//       <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
//         <div className="flex flex-wrap items-center gap-2">
//           {(['ALL', 'STUDENT', 'TEACHER', 'STAFF'] as const).map((pt) => (
//             <button
//               key={pt}
//               type="button"
//               onClick={() => setPersonFilter(pt)}
//               className={`h-8 px-3 rounded-[8px] text-[12px] font-semibold cursor-pointer ${
//                 personFilter === pt ? 'bg-[#EEF2FF] text-[#4263EB]' : 'text-[#64748B] hover:bg-[#F8FAFC]'
//               }`}
//             >
//               {pt}
//             </button>
//           ))}
//         </div>

//         <div className="flex flex-wrap items-center gap-2">
//           <div className="inline-flex rounded-[8px] border border-[#E7EBF2] bg-[#F8FAFC] p-0.5">
//             <button
//               type="button"
//               onClick={() => setSectionTab('both')}
//               className={`h-7 px-2.5 rounded-[6px] text-[12px] font-semibold cursor-pointer ${
//                 sectionTab === 'both' ? 'bg-white text-[#243B64] shadow-xs' : 'text-[#64748B]'
//               }`}
//             >
//               All
//             </button>
//             <button
//               type="button"
//               onClick={() => setSectionTab('sessions')}
//               className={`h-7 px-2.5 rounded-[6px] text-[12px] font-semibold cursor-pointer ${
//                 sectionTab === 'sessions' ? 'bg-white text-[#243B64] shadow-xs' : 'text-[#64748B]'
//               }`}
//             >
//               Recorded ({sessions.length})
//             </button>
//             <button
//               type="button"
//               onClick={() => setSectionTab('absent')}
//               className={`h-7 px-2.5 rounded-[6px] text-[12px] font-semibold cursor-pointer ${
//                 sectionTab === 'absent' ? 'bg-white text-[#D94848] shadow-xs' : 'text-[#64748B]'
//               }`}
//             >
//               Absent ({absentList.length})
//             </button>
//           </div>

//           <div className="inline-flex rounded-[8px] border border-[#E7EBF2] bg-[#F8FAFC] p-0.5">
//             <button
//               type="button"
//               onClick={() => setDateScope('all')}
//               className={`h-7 px-2.5 rounded-[6px] text-[12px] font-medium cursor-pointer ${
//                 dateScope === 'all' ? 'bg-white text-[#172033] shadow-xs' : 'text-[#64748B]'
//               }`}
//             >
//               All Dates
//             </button>
//             <button
//               type="button"
//               onClick={() => setDateScope('selected')}
//               className={`h-7 px-2.5 rounded-[6px] text-[12px] font-medium cursor-pointer ${
//                 dateScope === 'selected' ? 'bg-white text-[#172033] shadow-xs' : 'text-[#64748B]'
//               }`}
//             >
//               Selected Date
//             </button>
//           </div>

//           <input
//             type="date"
//             value={date}
//             onChange={(e) => setDate(e.target.value)}
//             aria-label="Attendance records date"
//             className="h-9 px-3 text-[13px] border border-[#E7EBF2] rounded-[8px] bg-white"
//           />
//         </div>
//       </Card>

//       {/* Recorded Attendance Sessions Table */}
//       {(sectionTab === 'both' || sectionTab === 'sessions') && (
//         <Card className="overflow-hidden">
//           <div className="px-4 py-3 border-b border-[#E7EBF2] bg-[#F8FAFC] flex items-center justify-between">
//             <div>
//               <h2 className="text-[14px] font-semibold text-[#243B64]">
//                 Recorded Attendance Sessions{' '}
//                 {dateScope === 'selected' ? `(${date})` : '(Recent History)'}
//               </h2>
//               <p className="text-[12px] text-[#64748B]">
//                 Open any student&apos;s QR code directly from their row to scan EXIT or ENTRY.
//               </p>
//             </div>
//             <span className="text-[12px] font-semibold text-[#4263EB] bg-[#EEF2FF] px-2.5 py-0.5 rounded-full">
//               {sessions.length} records
//             </span>
//           </div>
//           {query.isLoading ? (
//             <LoadingSkeleton rows={6} />
//           ) : sessions.length === 0 ? (
//             <EmptyState title="No attendance sessions found" />
//           ) : (
//             <div className="overflow-x-auto">
//               <table className="w-full text-left border-collapse text-[13px]">
//                 <thead>
//                   <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
//                     <th className="px-4 py-3">Date</th>
//                     <th className="px-4 py-3">Person</th>
//                     <th className="px-4 py-3">Role</th>
//                     <th className="px-4 py-3">Entry</th>
//                     <th className="px-4 py-3">Exit</th>
//                     <th className="px-4 py-3">Duration</th>
//                     <th className="px-4 py-3">Status</th>
//                     <th className="px-4 py-3">QR &amp; Action</th>
//                   </tr>
//                 </thead>
//                 <tbody className="divide-y divide-[#E7EBF2]">
//                   {sessions.map((s) => {
//                     const hasActiveQr = qrTokenByPersonId.has(s.personId);
//                     const canCorrectThisRow =
//                       canCorrect && canRoleTakeAttendanceForPerson(user?.role, s.personType).allowed;

//                     return (
//                       <tr key={s.attendanceId} className="hover:bg-[#F8FAFC]">
//                         <td className="px-4 py-3 font-medium whitespace-nowrap">{s.date}</td>
//                         <td className="px-4 py-3">
//                           <div className="font-semibold text-[#172033]">{s.personName}</div>
//                           <div className="font-mono text-[11px] text-[#4263EB]">{s.personId}</div>
//                         </td>
//                         <td className="px-4 py-3 text-[12px] text-[#64748B]">{s.personType}</td>
//                         <td className="px-4 py-3 tabular-nums">{formatTimeDhaka(s.entryTimestamp)}</td>
//                         <td className="px-4 py-3 tabular-nums">{formatTimeDhaka(s.exitTimestamp)}</td>
//                         <td className="px-4 py-3 tabular-nums">
//                           {s.durationMinutes !== undefined ? `${s.durationMinutes} min` : '—'}
//                         </td>
//                         <td className="px-4 py-3">
//                           <StatusBadge status={s.status} />
//                         </td>
//                         <td className="px-4 py-3">
//                           <div className="flex flex-wrap items-center gap-2">
//                             {hasActiveQr && (
//                               <Button
//                                 variant="secondary"
//                                 size="sm"
//                                 aria-label={`Open QR code for ${s.personName}`}
//                                 onClick={() =>
//                                   openQrForPerson(s.personId, s.personName, s.personType)
//                                 }
//                               >
//                                 <QrCode className="h-3.5 w-3.5" />
//                                 QR
//                               </Button>
//                             )}
//                             {canCorrectThisRow ? (
//                               <Button
//                                 variant="outline"
//                                 size="sm"
//                                 aria-label={
//                                   isSuperAdmin
//                                     ? `Edit time and status for ${s.personName} on ${s.date}`
//                                     : `Correct attendance for ${s.personName} on ${s.date}`
//                                 }
//                                 onClick={() => {
//                                   setEditTarget(s);
//                                   setNewStatus(s.status);
//                                   setEditEntryTime(extractDhakaTimeHHmm(s.entryTimestamp));
//                                   setEditExitTime(extractDhakaTimeHHmm(s.exitTimestamp));
//                                   setReason(s.correctionReason || '');
//                                 }}
//                               >
//                                 <Edit3 className="h-3.5 w-3.5" />
//                                 {isSuperAdmin ? 'Edit Time' : 'Correct'}
//                               </Button>
//                             ) : canCorrect && s.personType === 'TEACHER' ? (
//                               <span className="text-[11px] text-[#94A3B8] italic">Super Admin only</span>
//                             ) : null}
//                             {isSuperAdmin && (
//                               <Button
//                                 variant="outline"
//                                 size="sm"
//                                 className="text-[#D94848] border-[#FECACA] hover:bg-[#FEF2F2]"
//                                 aria-label={`Delete attendance record for ${s.personName} on ${s.date}`}
//                                 onClick={() => setDeleteSessionTarget(s)}
//                               >
//                                 <Trash2 className="h-3.5 w-3.5" />
//                                 Delete
//                               </Button>
//                             )}
//                           </div>
//                         </td>
//                       </tr>
//                     );
//                   })}
//                 </tbody>
//               </table>
//             </div>
//           )}
//         </Card>
//       )}

//       {/* Absent List Section */}
//       {(sectionTab === 'both' || sectionTab === 'absent') && (
//         <Card className="overflow-hidden" data-testid="attendance-absent-section">
//           <div className="px-4 py-3 border-b border-[#F8C4C4] bg-[#FFF8F8] flex flex-wrap items-center justify-between gap-2">
//             <div className="flex items-center gap-2.5">
//               <UserX className="h-4 w-4 text-[#D94848]" />
//               <div>
//                 <h2 className="text-[14px] font-semibold text-[#9E2A2A]">
//                   Absent List ({date})
//                 </h2>
//                 <p className="text-[12px] text-[#B94A48]">
//                   Active students, teachers, and eligible staff with no attendance logged (or marked Absent) on {date}.
//                 </p>
//               </div>
//             </div>
//             <span className="text-[12px] font-semibold text-[#D94848] bg-[#FFF0F0] border border-[#F8C4C4] px-2.5 py-0.5 rounded-full">
//               {absentList.length} absent
//             </span>
//           </div>

//           {query.isLoading ? (
//             <LoadingSkeleton rows={4} />
//           ) : absentList.length === 0 ? (
//             <EmptyState
//               title={`Zero absences recorded on ${date}`}
//               description="All active people matching the selected filter have logged attendance on this date."
//             />
//           ) : (
//             <div className="overflow-x-auto">
//               <table className="w-full text-left border-collapse text-[13px]">
//                 <thead>
//                   <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
//                     <th className="px-4 py-3">Person</th>
//                     <th className="px-4 py-3">Role</th>
//                     <th className="px-4 py-3">Class / Details</th>
//                     <th className="px-4 py-3">Status</th>
//                     <th className="px-4 py-3">QR &amp; Action</th>
//                   </tr>
//                 </thead>
//                 <tbody className="divide-y divide-[#E7EBF2]">
//                   {absentList.map((person) => (
//                     <tr key={`${person.personType}-${person.personId}`} className="hover:bg-[#FFFDFD]">
//                       <td className="px-4 py-3">
//                         <div className="font-semibold text-[#172033]">{person.fullName}</div>
//                         <div className="font-mono text-[11px] text-[#4263EB]">{person.personId}</div>
//                       </td>
//                       <td className="px-4 py-3 text-[12px] text-[#64748B]">{person.personType}</td>
//                       <td className="px-4 py-3 text-[12px] text-[#475569]">
//                         {person.subtitle || '—'}
//                       </td>
//                       <td className="px-4 py-3">
//                         <StatusBadge
//                           status={person.markedAbsentExplicitly ? 'Absent (Marked)' : 'Absent'}
//                           tone="danger"
//                         />
//                       </td>
//                       <td className="px-4 py-3">
//                         <div className="flex flex-wrap items-center gap-2">
//                           {person.activeQrToken ? (
//                             <Button
//                               variant="secondary"
//                               size="sm"
//                               aria-label={`Open QR code for ${person.fullName}`}
//                               onClick={() =>
//                                 openQrForPerson(
//                                   person.personId,
//                                   person.fullName,
//                                   person.personType,
//                                   person.subtitle
//                                 )
//                               }
//                             >
//                               <QrCode className="h-3.5 w-3.5" />
//                               QR
//                             </Button>
//                           ) : (
//                             <span className="text-[12px] text-[#94A3B8]">No token</span>
//                           )}
//                           {isSuperAdmin && (
//                             <Button
//                               variant="outline"
//                               size="sm"
//                               aria-label={`Record custom attendance for ${person.fullName}`}
//                               onClick={() => {
//                                 setCustomInitialPerson({
//                                   personType: person.personType,
//                                   personId: person.personId,
//                                   personName: person.fullName,
//                                 });
//                                 setCustomModalOpen(true);
//                               }}
//                             >
//                               <Clock className="h-3.5 w-3.5" />
//                               Take Attendance
//                             </Button>
//                           )}
//                         </div>
//                       </td>
//                     </tr>
//                   ))}
//                 </tbody>
//               </table>
//             </div>
//           )}
//         </Card>
//       )}

//       <Modal
//         open={Boolean(editTarget)}
//         onClose={() => setEditTarget(null)}
//         title={isSuperAdmin ? 'Edit Check-In / Check-Out & Status' : 'Correct Attendance Session'}
//         description={
//           editTarget
//             ? `${editTarget.personName} (${editTarget.personId}) · ${editTarget.date}`
//             : undefined
//         }
//       >
//         <div className="space-y-4">
//           {isSuperAdmin && (
//             <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] bg-[#EEF2FF] border border-[#D8E1FB] text-[12px] text-[#243B64]">
//               <span className="inline-flex items-center gap-1.5 font-semibold">
//                 <ShieldCheck className="h-4 w-4 text-[#4263EB]" />
//                 Super Admin Time Adjustment
//               </span>
//               <span className="text-[#475569]">Asia/Dhaka (UTC+6)</span>
//             </div>
//           )}

//           <Field label="Attendance Status" htmlFor="edit-att-status" required>
//             <select
//               id="edit-att-status"
//               value={newStatus}
//               onChange={(e) => {
//                 const next = e.target.value as AttendanceStatus;
//                 setNewStatus(next);
//                 if (isSuperAdmin) {
//                   if (next === 'Absent' || next === 'Excused') {
//                     setEditEntryTime('');
//                     setEditExitTime('');
//                   } else if (next === 'Incomplete Session') {
//                     setEditExitTime('');
//                   }
//                 }
//               }}
//               className={selectClass}
//             >
//               <option value="Present">Present</option>
//               <option value="Late">Late</option>
//               <option value="Left Early">Left Early</option>
//               <option value="Incomplete Session">Incomplete Session</option>
//               <option value="Excused">Excused</option>
//               <option value="Absent">Absent</option>
//             </select>
//           </Field>

//           {isSuperAdmin && (
//             <>
//               <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
//                 <Field
//                   label="Check-In Time"
//                   htmlFor="edit-att-entry"
//                   required={
//                     newStatus === 'Present' ||
//                     newStatus === 'Late' ||
//                     newStatus === 'Left Early' ||
//                     newStatus === 'Incomplete Session'
//                   }
//                 >
//                   <div className="flex items-center gap-1.5">
//                     <input
//                       id="edit-att-entry"
//                       type="time"
//                       value={editEntryTime}
//                       onChange={(e) => setEditEntryTime(e.target.value)}
//                       className={`${inputClass} tabular-nums`}
//                     />
//                     {editEntryTime && (
//                       <button
//                         type="button"
//                         onClick={() => setEditEntryTime('')}
//                         className="text-[11px] font-medium text-[#64748B] hover:text-[#D94848] px-1.5 cursor-pointer"
//                       >
//                         Clear
//                       </button>
//                     )}
//                   </div>
//                 </Field>
//                 <Field label="Check-Out Time" htmlFor="edit-att-exit" helperText="Optional">
//                   <div className="flex items-center gap-1.5">
//                     <input
//                       id="edit-att-exit"
//                       type="time"
//                       value={editExitTime}
//                       onChange={(e) => setEditExitTime(e.target.value)}
//                       className={`${inputClass} tabular-nums`}
//                     />
//                     {editExitTime && (
//                       <button
//                         type="button"
//                         onClick={() => setEditExitTime('')}
//                         className="text-[11px] font-medium text-[#64748B] hover:text-[#D94848] px-1.5 cursor-pointer"
//                       >
//                         Clear
//                       </button>
//                     )}
//                   </div>
//                 </Field>
//               </div>

//               {editTimeValidation.valid &&
//                 'durationMinutes' in editTimeValidation &&
//                 editTimeValidation.durationMinutes !== undefined && (
//                   <div className="flex items-center gap-2 px-3 py-2 rounded-[8px] bg-[#EAF8F1] border border-[#B7EBD2] text-[12px] text-[#0E6245] font-medium">
//                     <Clock className="h-3.5 w-3.5 shrink-0" />
//                     <span>
//                       Updated Duration: <strong>{editTimeValidation.durationMinutes} min</strong>
//                     </span>
//                   </div>
//                 )}

//               {!editTimeValidation.valid && (
//                 <div
//                   role="alert"
//                   className="px-3 py-2 rounded-[8px] bg-[#FFF0F0] border border-[#FAD4D4] text-[12px] text-[#D94848] font-medium"
//                 >
//                   {editTimeValidation.message}
//                 </div>
//               )}
//             </>
//           )}

//           <Field label="Audit Correction Reason" htmlFor="edit-att-reason" required>
//             <textarea
//               id="edit-att-reason"
//               rows={3}
//               value={reason}
//               onChange={(e) => setReason(e.target.value)}
//               placeholder="Explain why this attendance record is being adjusted..."
//               className={textareaClass}
//             />
//           </Field>
//           <div className="flex justify-end gap-2">
//             <Button variant="outline" onClick={() => setEditTarget(null)}>Cancel</Button>
//             <Button
//               onClick={() => correctMutation.mutate()}
//               loading={correctMutation.isPending}
//               disabled={reason.trim().length < 3 || !editTimeValidation.valid}
//             >
//               Save Changes
//             </Button>
//           </div>
//         </div>
//       </Modal>

//       {isSuperAdmin && (
//         <CustomAttendanceModal
//           open={customModalOpen}
//           onClose={() => {
//             setCustomModalOpen(false);
//             setCustomInitialPerson(null);
//           }}
//           defaultDate={date}
//           initialPerson={customInitialPerson}
//           students={query.data?.students || []}
//           teachers={query.data?.teachers || []}
//           staff={query.data?.staff || []}
//         />
//       )}

//       <Modal
//         open={Boolean(deleteSessionTarget)}
//         onClose={() => setDeleteSessionTarget(null)}
//         title={`Delete Attendance Session — ${deleteSessionTarget?.date || ''}`}
//         description="Super Admin cleanup action: permanently removes this attendance session and its linked scan events."
//         size="sm"
//       >
//         {deleteSessionTarget && (
//           <div className="space-y-4">
//             <div className="p-3.5 rounded-[10px] bg-[#FEF2F2] border border-[#FECACA] text-[12.5px] text-[#991B1B] space-y-1">
//               <div className="font-semibold">
//                 {deleteSessionTarget.personName} (<span className="font-mono">{deleteSessionTarget.personId}</span>)
//               </div>
//               <div>
//                 Role: {deleteSessionTarget.personType} · Status: <strong>{deleteSessionTarget.status}</strong>
//               </div>
//             </div>
//             <div className="flex justify-end gap-2">
//               <Button variant="outline" size="sm" onClick={() => setDeleteSessionTarget(null)}>
//                 Cancel
//               </Button>
//               <Button
//                 variant="danger"
//                 size="sm"
//                 loading={deleteSessionMutation.isPending}
//                 onClick={() => deleteSessionMutation.mutate(deleteSessionTarget.attendanceId)}
//               >
//                 <Trash2 className="h-4 w-4" />
//                 Delete Session
//               </Button>
//             </div>
//           </div>
//         )}
//       </Modal>

//       <QrIdCardModal
//         open={Boolean(qrTarget)}
//         onClose={() => setQrTarget(null)}
//         personId={qrTarget?.personId || ''}
//         personName={qrTarget?.personName || ''}
//         personType={qrTarget?.personType || 'STUDENT'}
//         subtitle={qrTarget?.subtitle}
//         tokenValue={qrTarget?.tokenValue}
//       />
//     </div>
//   );
// }

// export function DailyAttendancePage() {
//   const { user, can } = useAuth();
//   const [date, setDate] = useState(getDhakaDateString());
//   const [qrTarget, setQrTarget] = useState<QrModalTarget | null>(null);
//   const [customModalOpen, setCustomModalOpen] = useState(false);
//   const [customInitialPerson, setCustomInitialPerson] =
//     useState<CustomAttendanceInitialPerson | null>(null);
//   const canRead = can('attendance.read');
//   const isSuperAdmin = canRolePerformCustomAttendance(user?.role).allowed;
//   const query = useAttendanceData(date, canRead);

//   const qrTokenByPersonId = useMemo(() => {
//     const map = new Map<string, string>();
//     for (const tk of query.data?.qrTokens || []) {
//       if (tk.status === 'Active' && !map.has(tk.personId)) {
//         map.set(tk.personId, tk.tokenValue);
//       }
//     }
//     return map;
//   }, [query.data?.qrTokens]);

//   const absentList = useMemo(
//     () =>
//       computeDailyAbsentList({
//         date,
//         dailySessions: query.data?.dailySessions || [],
//         students: query.data?.students || [],
//         teachers: query.data?.teachers || [],
//         staff: query.data?.staff || [],
//         qrTokens: query.data?.qrTokens || [],
//         personFilter: 'ALL',
//       }),
//     [
//       date,
//       query.data?.dailySessions,
//       query.data?.students,
//       query.data?.teachers,
//       query.data?.staff,
//       query.data?.qrTokens,
//     ]
//   );

//   if (!canRead) return <AccessRestrictedPanel />;

//   const sessions = query.data?.dailySessions || [];
//   const present = sessions.filter((s) => s.status === 'Present').length;
//   const incomplete = sessions.filter((s) => s.status === 'Incomplete Session').length;
//   const late = sessions.filter((s) => s.status === 'Late').length;

//   return (
//     <div className="space-y-5">
//       <PageHeader
//         title="Daily Attendance Monitor"
//         description="Real-time daily entry/exit status, QR access, and absent roster for Asia/Dhaka operational date."
//         actions={
//           <div className="flex flex-wrap items-center gap-2">
//             {isSuperAdmin && (
//               <Button
//                 size="sm"
//                 onClick={() => {
//                   setCustomInitialPerson(null);
//                   setCustomModalOpen(true);
//                 }}
//               >
//                 <Plus className="h-4 w-4" />
//                 Custom Attendance
//               </Button>
//             )}
//             <input
//               type="date"
//               value={date}
//               onChange={(e) => setDate(e.target.value)}
//               className="h-9 px-3 text-[13px] border border-[#E7EBF2] rounded-[8px] bg-white"
//             />
//           </div>
//         }
//       />

//       <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
//         <Card className="p-4">
//           <div className="text-[12px] text-[#64748B]">Sessions Logged</div>
//           <div className="text-[22px] font-bold text-[#243B64] tabular-nums mt-1">{sessions.length}</div>
//         </Card>
//         <Card className="p-4">
//           <div className="text-[12px] text-[#64748B]">Completed (Present)</div>
//           <div className="text-[22px] font-bold text-[#15966A] tabular-nums mt-1">{present}</div>
//         </Card>
//         <Card className="p-4">
//           <div className="text-[12px] text-[#64748B]">In Building (Incomplete)</div>
//           <div className="text-[22px] font-bold text-[#D99020] tabular-nums mt-1">{incomplete}</div>
//         </Card>
//         <Card className="p-4">
//           <div className="text-[12px] text-[#64748B]">Late Arrivals</div>
//           <div className="text-[22px] font-bold text-[#3978D6] tabular-nums mt-1">{late}</div>
//         </Card>
//         <Card className="p-4 border-[#F8C4C4]">
//           <div className="text-[12px] text-[#9E2A2A]">Absent ({date})</div>
//           <div className="text-[22px] font-bold text-[#D94848] tabular-nums mt-1">{absentList.length}</div>
//         </Card>
//       </div>

//       <Card className="overflow-hidden">
//         {query.isLoading ? (
//           <LoadingSkeleton rows={5} />
//         ) : sessions.length === 0 ? (
//           <EmptyState title={`No attendance recorded on ${date}`} />
//         ) : (
//           <div className="overflow-x-auto">
//             <table className="w-full text-left border-collapse text-[13px]">
//               <thead>
//                 <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
//                   <th className="px-4 py-3">Person</th>
//                   <th className="px-4 py-3">Type</th>
//                   <th className="px-4 py-3">Entry Time</th>
//                   <th className="px-4 py-3">Exit Time</th>
//                   <th className="px-4 py-3">Status</th>
//                   <th className="px-4 py-3">QR</th>
//                 </tr>
//               </thead>
//               <tbody className="divide-y divide-[#E7EBF2]">
//                 {sessions.map((s) => (
//                   <tr key={s.attendanceId}>
//                     <td className="px-4 py-3">
//                       <span className="font-mono text-[#4263EB] font-semibold mr-2">{s.personId}</span>
//                       <span className="font-medium text-[#172033]">{s.personName}</span>
//                     </td>
//                     <td className="px-4 py-3">{s.personType}</td>
//                     <td className="px-4 py-3 tabular-nums">{formatTimeDhaka(s.entryTimestamp)}</td>
//                     <td className="px-4 py-3 tabular-nums">{formatTimeDhaka(s.exitTimestamp)}</td>
//                     <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
//                     <td className="px-4 py-3">
//                       {qrTokenByPersonId.has(s.personId) && (
//                         <Button
//                           variant="secondary"
//                           size="sm"
//                           onClick={() =>
//                             setQrTarget({
//                               personId: s.personId,
//                               personName: s.personName,
//                               personType: s.personType,
//                               tokenValue: qrTokenByPersonId.get(s.personId),
//                             })
//                           }
//                         >
//                           <QrCode className="h-3.5 w-3.5" />
//                           QR
//                         </Button>
//                       )}
//                     </td>
//                   </tr>
//                 ))}
//               </tbody>
//             </table>
//           </div>
//         )}
//       </Card>

//       {/* Absent List for the Day */}
//       <Card className="overflow-hidden">
//         <div className="px-4 py-3 border-b border-[#F8C4C4] bg-[#FFF8F8] flex items-center justify-between">
//           <div className="flex items-center gap-2">
//             <UserX className="h-4 w-4 text-[#D94848]" />
//             <h2 className="text-[14px] font-semibold text-[#9E2A2A]">
//               Absent Today ({date})
//             </h2>
//           </div>
//           <span className="text-[12px] font-semibold text-[#D94848] bg-[#FFF0F0] border border-[#F8C4C4] px-2.5 py-0.5 rounded-full">
//             {absentList.length} absent
//           </span>
//         </div>
//         {query.isLoading ? (
//           <LoadingSkeleton rows={4} />
//         ) : absentList.length === 0 ? (
//           <EmptyState title={`Everyone is present on ${date}`} />
//         ) : (
//           <div className="overflow-x-auto">
//             <table className="w-full text-left border-collapse text-[13px]">
//               <thead>
//                 <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
//                   <th className="px-4 py-3">Person</th>
//                   <th className="px-4 py-3">Role</th>
//                   <th className="px-4 py-3">Details</th>
//                   <th className="px-4 py-3">Status</th>
//                   <th className="px-4 py-3">QR &amp; Action</th>
//                 </tr>
//               </thead>
//               <tbody className="divide-y divide-[#E7EBF2]">
//                 {absentList.map((a) => (
//                   <tr key={`${a.personType}-${a.personId}`}>
//                     <td className="px-4 py-3">
//                       <span className="font-mono text-[#4263EB] font-semibold mr-2">{a.personId}</span>
//                       <span className="font-medium text-[#172033]">{a.fullName}</span>
//                     </td>
//                     <td className="px-4 py-3 text-[12px] text-[#64748B]">{a.personType}</td>
//                     <td className="px-4 py-3 text-[12px] text-[#475569]">{a.subtitle || '—'}</td>
//                     <td className="px-4 py-3">
//                       <StatusBadge status="Absent" tone="danger" />
//                     </td>
//                     <td className="px-4 py-3">
//                       <div className="flex flex-wrap items-center gap-2">
//                         {a.activeQrToken && (
//                           <Button
//                             variant="secondary"
//                             size="sm"
//                             onClick={() =>
//                               setQrTarget({
//                                 personId: a.personId,
//                                 personName: a.fullName,
//                                 personType: a.personType,
//                                 subtitle: a.subtitle,
//                                 tokenValue: a.activeQrToken,
//                               })
//                             }
//                           >
//                             <QrCode className="h-3.5 w-3.5" />
//                             QR
//                           </Button>
//                         )}
//                         {isSuperAdmin && (
//                           <Button
//                             variant="outline"
//                             size="sm"
//                             aria-label={`Record custom attendance for ${a.fullName}`}
//                             onClick={() => {
//                               setCustomInitialPerson({
//                                 personType: a.personType,
//                                 personId: a.personId,
//                                 personName: a.fullName,
//                               });
//                               setCustomModalOpen(true);
//                             }}
//                           >
//                             <Clock className="h-3.5 w-3.5" />
//                             Take Attendance
//                           </Button>
//                         )}
//                       </div>
//                     </td>
//                   </tr>
//                 ))}
//               </tbody>
//             </table>
//           </div>
//         )}
//       </Card>

//       {isSuperAdmin && (
//         <CustomAttendanceModal
//           open={customModalOpen}
//           onClose={() => {
//             setCustomModalOpen(false);
//             setCustomInitialPerson(null);
//           }}
//           defaultDate={date}
//           initialPerson={customInitialPerson}
//           students={query.data?.students || []}
//           teachers={query.data?.teachers || []}
//           staff={query.data?.staff || []}
//         />
//       )}

//       <QrIdCardModal
//         open={Boolean(qrTarget)}
//         onClose={() => setQrTarget(null)}
//         personId={qrTarget?.personId || ''}
//         personName={qrTarget?.personName || ''}
//         personType={qrTarget?.personType || 'STUDENT'}
//         subtitle={qrTarget?.subtitle}
//         tokenValue={qrTarget?.tokenValue}
//       />
//     </div>
//   );
// }

// export function AttendanceReportsPage() {
//   const { can } = useAuth();
//   const today = getDhakaDateString();
//   const canRead = can('reports.attendance') || can('attendance.read');
//   const query = useAttendanceData(today, canRead);

//   if (!canRead) return <AccessRestrictedPanel />;

//   const sessions = query.data?.allSessions || [];
//   const rows = sessions.map((s) => ({
//     Date: s.date,
//     PersonID: s.personId,
//     Name: s.personName,
//     Category: s.personType,
//     EntryTime: formatTimeDhaka(s.entryTimestamp),
//     ExitTime: formatTimeDhaka(s.exitTimestamp),
//     DurationMinutes: s.durationMinutes ?? 0,
//     Status: s.status,
//   }));

//   return (
//     <div>
//       <PageHeader
//         title="Attendance Reports"
//         description="Export institutional attendance logs in CSV, Excel (.xlsx), or printable PDF format."
//         actions={
//           <>
//             <Button variant="outline" size="sm" onClick={() => exportToCsv('attendance-report', rows)}>
//               <Download className="h-4 w-4" />
//               CSV
//             </Button>
//             <Button variant="outline" size="sm" onClick={() => exportToXlsx('attendance-report', 'Attendance', rows)}>
//               <Download className="h-4 w-4" />
//               Excel
//             </Button>
//             <Button size="sm" onClick={printCurrentReport}>
//               <Printer className="h-4 w-4" />
//               Print / PDF
//             </Button>
//           </>
//         }
//       />

//       <Card className="overflow-hidden">
//         {query.isLoading ? (
//           <LoadingSkeleton rows={6} />
//         ) : (
//           <div className="overflow-x-auto">
//             <table className="w-full text-left border-collapse text-[13px]">
//               <thead>
//                 <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
//                   <th className="px-4 py-3">Date</th>
//                   <th className="px-4 py-3">ID</th>
//                   <th className="px-4 py-3">Name</th>
//                   <th className="px-4 py-3">Category</th>
//                   <th className="px-4 py-3">Entry</th>
//                   <th className="px-4 py-3">Exit</th>
//                   <th className="px-4 py-3">Status</th>
//                 </tr>
//               </thead>
//               <tbody className="divide-y divide-[#E7EBF2]">
//                 {sessions.map((s) => (
//                   <tr key={s.attendanceId}>
//                     <td className="px-4 py-3">{s.date}</td>
//                     <td className="px-4 py-3 font-mono text-[#4263EB] font-semibold">{s.personId}</td>
//                     <td className="px-4 py-3 font-medium">{s.personName}</td>
//                     <td className="px-4 py-3">{s.personType}</td>
//                     <td className="px-4 py-3 tabular-nums">{formatTimeDhaka(s.entryTimestamp)}</td>
//                     <td className="px-4 py-3 tabular-nums">{formatTimeDhaka(s.exitTimestamp)}</td>
//                     <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
//                   </tr>
//                 ))}
//               </tbody>
//             </table>
//           </div>
//         )}
//       </Card>
//     </div>
//   );
// }
import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Clock,
  QrCode,
  Download,
  Printer,
  Edit3,
  Plus,
  ShieldCheck,
  Trash2,
  UserX,
  RefreshCw,
} from "lucide-react";
import { apiRequest } from "../../services/api/apiClient";
import { useAuth } from "../../contexts/AuthContext";
import type {
  AttendanceEvent,
  AttendanceSession,
  AttendanceStatus,
  QRToken,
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
  textareaClass,
} from "../../components/ui/primitives";
import { QrIdCardModal } from "../../components/ui/QrIdCardModal";
import {
  exportToCsv,
  exportToXlsx,
  formatTimeDhaka,
  printCurrentReport,
} from "../../lib/utils";
import { getDhakaDateString } from "../../lib/businessRules";
export { QrScannerView as QrScannerPage } from "./QrScannerView";
import {
  canRolePerformCustomAttendance,
  canRoleTakeAttendanceForPerson,
  computeDailyAbsentList,
  extractDhakaTimeHHmm,
  validateCustomAttendanceTimes,
  type AttendancePersonType,
} from "../../lib/attendanceHelpers";
import {
  CustomAttendanceModal,
  type CustomAttendanceInitialPerson,
} from "./CustomAttendanceModal";

const NFC_APPS_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbxYlymUdnUvOoGpZJLGRhTQfX3B4mndDdX8agipc2bGjeQw9OwZZKouwi3Rd3gx_ocX/exec";

interface AttendancePayload {
  date: string;
  dailySessions: AttendanceSession[];
  allSessions: AttendanceSession[];
  recentEvents: AttendanceEvent[];
  qrTokens: QRToken[];
  students: Array<{
    studentId: string;
    fullName: string;
    batchIds: string[];
    currentClass?: string;
    status: string;
  }>;
  teachers: Array<{
    teacherId: string;
    fullName: string;
    specialization?: string;
    status: string;
  }>;
  staff: Array<{
    staffId: string;
    fullName: string;
    designation?: string;
    attendanceEligible?: boolean;
    status: string;
  }>;
}

interface QrModalTarget {
  personId: string;
  personName: string;
  personType: AttendancePersonType;
  subtitle?: string;
  tokenValue?: string;
}

function normalizeNfcStatus(rawStatus: unknown): AttendanceStatus {
  const s = String(rawStatus || "")
    .trim()
    .toUpperCase();
  if (s === "PRESENT") return "Present";
  if (s === "LATE") return "Late";
  if (s === "ABSENT") return "Absent";
  if (s === "EXCUSED") return "Excused";
  if (s === "LEFT EARLY" || s === "LEFT_EARLY") return "Left Early";
  return "Incomplete Session";
}

function normalizeNfcPersonType(rawType: unknown): AttendancePersonType {
  const t = String(rawType || "STUDENT")
    .trim()
    .toUpperCase();
  if (t === "TEACHER") return "TEACHER";
  if (t === "STAFF") return "STAFF";
  return "STUDENT";
}

async function fetchNfcSessionsFromSheet(
  date: string,
): Promise<AttendanceSession[]> {
  try {
    const url = `${NFC_APPS_SCRIPT_URL}?action=attendance.sessions&date=${encodeURIComponent(date)}`;
    const res = await fetch(url, { method: "GET", cache: "no-store" });
    if (!res.ok) return [];

    const json = await res.json();
    const rawList = Array.isArray(json?.data?.sessions)
      ? json.data.sessions
      : Array.isArray(json?.sessions)
        ? json.sessions
        : [];

    const sessions: AttendanceSession[] = [];

    for (const entry of rawList) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const personId = String(item.personId || item.studentId || "").trim();
      if (!personId) continue;

      const sessionDate = String(item.date || date).trim();
      const status = normalizeNfcStatus(item.status);
      const personType = normalizeNfcPersonType(item.personType);
      const entryTimestamp = item.entryTimestamp
        ? String(item.entryTimestamp)
        : undefined;
      const exitTimestamp = item.exitTimestamp
        ? String(item.exitTimestamp)
        : undefined;
      const durationMinutes =
        typeof item.durationMinutes === "number" &&
        Number.isFinite(item.durationMinutes)
          ? item.durationMinutes
          : undefined;

      const sessionObj: AttendanceSession = {
        attendanceId:
          String(item.attendanceId || "").trim() ||
          `ATT-${sessionDate.replace(/-/g, "")}-${personId}`,
        qrTokenId: item.qrTokenId ? String(item.qrTokenId) : `NFC-${personId}`,
        personId,
        personName: String(
          item.personName || item.studentName || personId,
        ).trim(),
        personType,
        batchId: item.batchId ? String(item.batchId) : undefined,
        date: sessionDate,
        entryTimestamp,
        exitTimestamp,
        durationMinutes,
        status,
        createdAt: item.createdAt
          ? String(item.createdAt)
          : new Date().toISOString(),
        updatedAt: item.updatedAt
          ? String(item.updatedAt)
          : new Date().toISOString(),
      };

      sessions.push(sessionObj);
    }

    return sessions;
  } catch {
    return [];
  }
}

function mergeSessionLists(
  baseSessions: AttendanceSession[],
  incomingSessions: AttendanceSession[],
): AttendanceSession[] {
  const map = new Map<string, AttendanceSession>();

  for (const s of baseSessions) {
    map.set(`${s.date}__${s.personId}`, s);
  }

  for (const inc of incomingSessions) {
    const key = `${inc.date}__${inc.personId}`;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, inc);
    } else {
      map.set(key, {
        ...prev,
        personName:
          inc.personName && inc.personName !== inc.personId
            ? inc.personName
            : prev.personName,
        entryTimestamp: inc.entryTimestamp || prev.entryTimestamp,
        exitTimestamp: inc.exitTimestamp || prev.exitTimestamp,
        durationMinutes: inc.durationMinutes ?? prev.durationMinutes,
        status: inc.status || prev.status,
        updatedAt: inc.updatedAt || prev.updatedAt,
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.date !== a.date) return b.date.localeCompare(a.date);
    return (b.updatedAt || b.createdAt || "").localeCompare(
      a.updatedAt || a.createdAt || "",
    );
  });
}

function useAttendanceData(date: string, enabled: boolean) {
  return useQuery({
    queryKey: ["attendance", date],
    queryFn: async (): Promise<AttendancePayload> => {
      const res = await apiRequest<AttendancePayload>(
        `/attendance?date=${encodeURIComponent(date)}`,
      );
      const base = res.data!;

      const nfcSessions = await fetchNfcSessionsFromSheet(date);
      if (nfcSessions.length === 0) {
        return base;
      }

      const nameMap = new Map<string, string>();
      for (const s of base.students || []) nameMap.set(s.studentId, s.fullName);
      for (const t of base.teachers || []) nameMap.set(t.teacherId, t.fullName);
      for (const st of base.staff || []) nameMap.set(st.staffId, st.fullName);

      const enrichedNfc = nfcSessions.map((s) => ({
        ...s,
        personName:
          s.personName && s.personName !== s.personId
            ? s.personName
            : nameMap.get(s.personId) || s.personId,
      }));

      const todayNfc = enrichedNfc.filter((s) => s.date === date);

      return {
        ...base,
        dailySessions: mergeSessionLists(base.dailySessions || [], todayNfc),
        allSessions: mergeSessionLists(base.allSessions || [], enrichedNfc),
      };
    },
    enabled,
    refetchInterval: 8000,
  });
}

export function AttendanceRecordsPage() {
  const { user, can, notify } = useAuth();
  const queryClient = useQueryClient();
  const [date, setDate] = useState(getDhakaDateString());
  const [personFilter, setPersonFilter] = useState<
    "ALL" | AttendancePersonType
  >("ALL");
  const [dateScope, setDateScope] = useState<"all" | "selected">("all");
  const [sectionTab, setSectionTab] = useState<"both" | "sessions" | "absent">(
    "both",
  );
  const [editTarget, setEditTarget] = useState<AttendanceSession | null>(null);
  const [qrTarget, setQrTarget] = useState<QrModalTarget | null>(null);
  const [newStatus, setNewStatus] = useState<AttendanceStatus>("Present");
  const [editEntryTime, setEditEntryTime] = useState("");
  const [editExitTime, setEditExitTime] = useState("");
  const [reason, setReason] = useState("");
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customInitialPerson, setCustomInitialPerson] =
    useState<CustomAttendanceInitialPerson | null>(null);
  const [deleteSessionTarget, setDeleteSessionTarget] =
    useState<AttendanceSession | null>(null);

  const canRead = can("attendance.read");
  const canCorrect = can("attendance.correct");
  const isSuperAdmin = canRolePerformCustomAttendance(user?.role).allowed;
  const query = useAttendanceData(date, canRead);

  const editTimeValidation = useMemo(() => {
    if (!editTarget || !isSuperAdmin) return { valid: true as const };
    return validateCustomAttendanceTimes({
      date: editTarget.date,
      status: newStatus,
      entryTime: editEntryTime,
      exitTime: editExitTime,
    });
  }, [editTarget, isSuperAdmin, newStatus, editEntryTime, editExitTime]);

  const correctMutation = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {
        status: newStatus,
        correctionReason: reason.trim(),
      };
      if (isSuperAdmin) {
        body.entryTime = editEntryTime.trim();
        body.exitTime = editExitTime.trim();
        body.clearExit = !editExitTime.trim();
      }
      return apiRequest(`/attendance/${editTarget!.attendanceId}`, {
        method: "PATCH",
        body,
      });
    },
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      queryClient.invalidateQueries({ queryKey: ["attendance"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setEditTarget(null);
      setReason("");
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Correction failed",
        description: err.message,
      }),
  });

  const deleteSessionMutation = useMutation({
    mutationFn: (attendanceId: string) =>
      apiRequest(`/attendance/${attendanceId}`, {
        method: "DELETE",
      }),
    onSuccess: (res) => {
      notify({
        variant: "success",
        title: res.message || "Attendance session deleted",
      });
      queryClient.invalidateQueries({ queryKey: ["attendance"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setDeleteSessionTarget(null);
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Delete failed",
        description: err.message,
      }),
  });

  const qrTokenByPersonId = useMemo(() => {
    const map = new Map<string, string>();
    for (const tk of query.data?.qrTokens || []) {
      if (tk.status === "Active" && !map.has(tk.personId)) {
        map.set(tk.personId, tk.tokenValue);
      }
    }
    return map;
  }, [query.data?.qrTokens]);

  const personSubtitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of query.data?.students || []) {
      map.set(s.studentId, s.currentClass || "Student");
    }
    for (const t of query.data?.teachers || []) {
      map.set(t.teacherId, t.specialization || "Faculty Member");
    }
    for (const st of query.data?.staff || []) {
      map.set(st.staffId, st.designation || "Staff Member");
    }
    return map;
  }, [query.data?.students, query.data?.teachers, query.data?.staff]);

  const absentList = useMemo(
    () =>
      computeDailyAbsentList({
        date,
        dailySessions: query.data?.dailySessions || [],
        students: query.data?.students || [],
        teachers: query.data?.teachers || [],
        staff: query.data?.staff || [],
        qrTokens: query.data?.qrTokens || [],
        personFilter,
      }),
    [
      date,
      query.data?.dailySessions,
      query.data?.students,
      query.data?.teachers,
      query.data?.staff,
      query.data?.qrTokens,
      personFilter,
    ],
  );

  if (!canRead) return <AccessRestrictedPanel />;

  const sourceSessions =
    dateScope === "selected"
      ? query.data?.dailySessions || []
      : query.data?.allSessions || [];
  const sessions = sourceSessions.filter(
    (s) => personFilter === "ALL" || s.personType === personFilter,
  );

  const dailyFiltered = (query.data?.dailySessions || []).filter(
    (s) => personFilter === "ALL" || s.personType === personFilter,
  );
  const dailyCompletedCount = dailyFiltered.filter(
    (s) => s.status === "Present",
  ).length;
  const dailyIncompleteCount = dailyFiltered.filter(
    (s) => s.status === "Incomplete Session",
  ).length;

  const openQrForPerson = (
    personId: string,
    personName: string,
    personType: AttendancePersonType,
    subtitle?: string,
  ) => {
    setQrTarget({
      personId,
      personName,
      personType,
      subtitle: subtitle || personSubtitleById.get(personId),
      tokenValue: qrTokenByPersonId.get(personId),
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Attendance Records"
        description="Complete entry/exit session history, direct QR code access for quick exit scanning, and daily absent list."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => query.refetch()}
              disabled={query.isFetching}
            >
              <RefreshCw
                className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`}
              />
              Refresh NFC
            </Button>
            {isSuperAdmin && (
              <Button
                size="sm"
                onClick={() => {
                  setCustomInitialPerson(null);
                  setCustomModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Custom Attendance
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                exportToCsv(
                  `mentorium-absent-${date}`,
                  absentList.map((a) => ({
                    Date: date,
                    PersonID: a.personId,
                    Name: a.fullName,
                    Role: a.personType,
                    Details: a.subtitle || "",
                    Status: "Absent",
                  })),
                )
              }
            >
              <Download className="h-4 w-4" />
              Export Absent CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                exportToCsv(
                  "mentorium-attendance-records",
                  sessions.map((s) => ({
                    Date: s.date,
                    PersonID: s.personId,
                    Name: s.personName,
                    Type: s.personType,
                    Entry: formatTimeDhaka(s.entryTimestamp),
                    Exit: formatTimeDhaka(s.exitTimestamp),
                    DurationMin: s.durationMinutes ?? "",
                    Status: s.status,
                  })),
                )
              }
            >
              <Download className="h-4 w-4" />
              Export Logs CSV
            </Button>
          </div>
        }
      />

      {/* Selected-Date Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Sessions ({date})</div>
          <div className="text-[22px] font-bold text-[#243B64] tabular-nums mt-1">
            {dailyFiltered.length}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Completed (Present)</div>
          <div className="text-[22px] font-bold text-[#15966A] tabular-nums mt-1">
            {dailyCompletedCount}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">
            In Building (Exit Pending)
          </div>
          <div className="text-[22px] font-bold text-[#D99020] tabular-nums mt-1">
            {dailyIncompleteCount}
          </div>
        </Card>
        <button
          type="button"
          onClick={() => setSectionTab("absent")}
          className="text-left bg-white rounded-[12px] border border-[#F8C4C4] p-4 hover:bg-[#FFF8F8] transition-colors cursor-pointer"
        >
          <div className="text-[12px] text-[#9E2A2A] font-medium flex items-center justify-between">
            <span>Absent on {date}</span>
            <UserX className="h-4 w-4 text-[#D94848]" />
          </div>
          <div className="text-[22px] font-bold text-[#D94848] tabular-nums mt-1">
            {absentList.length}
          </div>
        </button>
      </div>

      {/* Filters & Section Controls */}
      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(["ALL", "STUDENT", "TEACHER", "STAFF"] as const).map((pt) => (
            <button
              key={pt}
              type="button"
              onClick={() => setPersonFilter(pt)}
              className={`h-8 px-3 rounded-[8px] text-[12px] font-semibold cursor-pointer ${
                personFilter === pt
                  ? "bg-[#EEF2FF] text-[#4263EB]"
                  : "text-[#64748B] hover:bg-[#F8FAFC]"
              }`}
            >
              {pt}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[8px] border border-[#E7EBF2] bg-[#F8FAFC] p-0.5">
            <button
              type="button"
              onClick={() => setSectionTab("both")}
              className={`h-7 px-2.5 rounded-[6px] text-[12px] font-semibold cursor-pointer ${
                sectionTab === "both"
                  ? "bg-white text-[#243B64] shadow-xs"
                  : "text-[#64748B]"
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setSectionTab("sessions")}
              className={`h-7 px-2.5 rounded-[6px] text-[12px] font-semibold cursor-pointer ${
                sectionTab === "sessions"
                  ? "bg-white text-[#243B64] shadow-xs"
                  : "text-[#64748B]"
              }`}
            >
              Recorded ({sessions.length})
            </button>
            <button
              type="button"
              onClick={() => setSectionTab("absent")}
              className={`h-7 px-2.5 rounded-[6px] text-[12px] font-semibold cursor-pointer ${
                sectionTab === "absent"
                  ? "bg-white text-[#D94848] shadow-xs"
                  : "text-[#64748B]"
              }`}
            >
              Absent ({absentList.length})
            </button>
          </div>

          <div className="inline-flex rounded-[8px] border border-[#E7EBF2] bg-[#F8FAFC] p-0.5">
            <button
              type="button"
              onClick={() => setDateScope("all")}
              className={`h-7 px-2.5 rounded-[6px] text-[12px] font-medium cursor-pointer ${
                dateScope === "all"
                  ? "bg-white text-[#172033] shadow-xs"
                  : "text-[#64748B]"
              }`}
            >
              All Dates
            </button>
            <button
              type="button"
              onClick={() => setDateScope("selected")}
              className={`h-7 px-2.5 rounded-[6px] text-[12px] font-medium cursor-pointer ${
                dateScope === "selected"
                  ? "bg-white text-[#172033] shadow-xs"
                  : "text-[#64748B]"
              }`}
            >
              Selected Date
            </button>
          </div>

          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label="Attendance records date"
            className="h-9 px-3 text-[13px] border border-[#E7EBF2] rounded-[8px] bg-white"
          />
        </div>
      </Card>

      {/* Recorded Attendance Sessions Table */}
      {(sectionTab === "both" || sectionTab === "sessions") && (
        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E7EBF2] bg-[#F8FAFC] flex items-center justify-between">
            <div>
              <h2 className="text-[14px] font-semibold text-[#243B64]">
                Recorded Attendance Sessions{" "}
                {dateScope === "selected" ? `(${date})` : "(Recent History)"}
              </h2>
              <p className="text-[12px] text-[#64748B]">
                Open any student&apos;s QR code directly from their row to scan
                EXIT or ENTRY.
              </p>
            </div>
            <span className="text-[12px] font-semibold text-[#4263EB] bg-[#EEF2FF] px-2.5 py-0.5 rounded-full">
              {sessions.length} records
            </span>
          </div>
          {query.isLoading ? (
            <LoadingSkeleton rows={6} />
          ) : sessions.length === 0 ? (
            <EmptyState title="No attendance sessions found" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Person</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Entry</th>
                    <th className="px-4 py-3">Exit</th>
                    <th className="px-4 py-3">Duration</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">QR &amp; Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EBF2]">
                  {sessions.map((s) => {
                    const hasActiveQr = qrTokenByPersonId.has(s.personId);
                    const canCorrectThisRow =
                      canCorrect &&
                      canRoleTakeAttendanceForPerson(user?.role, s.personType)
                        .allowed;

                    return (
                      <tr key={s.attendanceId} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 font-medium whitespace-nowrap">
                          {s.date}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#172033]">
                            {s.personName}
                          </div>
                          <div className="font-mono text-[11px] text-[#4263EB]">
                            {s.personId}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[12px] text-[#64748B]">
                          {s.personType}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          {formatTimeDhaka(s.entryTimestamp)}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          {formatTimeDhaka(s.exitTimestamp)}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          {s.durationMinutes !== undefined
                            ? `${s.durationMinutes} min`
                            : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={s.status} />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            {hasActiveQr && (
                              <Button
                                variant="secondary"
                                size="sm"
                                aria-label={`Open QR code for ${s.personName}`}
                                onClick={() =>
                                  openQrForPerson(
                                    s.personId,
                                    s.personName,
                                    s.personType,
                                  )
                                }
                              >
                                <QrCode className="h-3.5 w-3.5" />
                                QR
                              </Button>
                            )}
                            {canCorrectThisRow ? (
                              <Button
                                variant="outline"
                                size="sm"
                                aria-label={
                                  isSuperAdmin
                                    ? `Edit time and status for ${s.personName} on ${s.date}`
                                    : `Correct attendance for ${s.personName} on ${s.date}`
                                }
                                onClick={() => {
                                  setEditTarget(s);
                                  setNewStatus(s.status);
                                  setEditEntryTime(
                                    extractDhakaTimeHHmm(s.entryTimestamp),
                                  );
                                  setEditExitTime(
                                    extractDhakaTimeHHmm(s.exitTimestamp),
                                  );
                                  setReason(s.correctionReason || "");
                                }}
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                {isSuperAdmin ? "Edit Time" : "Correct"}
                              </Button>
                            ) : canCorrect && s.personType === "TEACHER" ? (
                              <span className="text-[11px] text-[#94A3B8] italic">
                                Super Admin only
                              </span>
                            ) : null}
                            {isSuperAdmin && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="text-[#D94848] border-[#FECACA] hover:bg-[#FEF2F2]"
                                aria-label={`Delete attendance record for ${s.personName} on ${s.date}`}
                                onClick={() => setDeleteSessionTarget(s)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Delete
                              </Button>
                            )}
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
      )}

      {/* Absent List Section */}
      {(sectionTab === "both" || sectionTab === "absent") && (
        <Card
          className="overflow-hidden"
          data-testid="attendance-absent-section"
        >
          <div className="px-4 py-3 border-b border-[#F8C4C4] bg-[#FFF8F8] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <UserX className="h-4 w-4 text-[#D94848]" />
              <div>
                <h2 className="text-[14px] font-semibold text-[#9E2A2A]">
                  Absent List ({date})
                </h2>
                <p className="text-[12px] text-[#B94A48]">
                  Active students, teachers, and eligible staff with no
                  attendance logged (or marked Absent) on {date}.
                </p>
              </div>
            </div>
            <span className="text-[12px] font-semibold text-[#D94848] bg-[#FFF0F0] border border-[#F8C4C4] px-2.5 py-0.5 rounded-full">
              {absentList.length} absent
            </span>
          </div>

          {query.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : absentList.length === 0 ? (
            <EmptyState
              title={`Zero absences recorded on ${date}`}
              description="All active people matching the selected filter have logged attendance on this date."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                    <th className="px-4 py-3">Person</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Class / Details</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">QR &amp; Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EBF2]">
                  {absentList.map((person) => (
                    <tr
                      key={`${person.personType}-${person.personId}`}
                      className="hover:bg-[#FFFDFD]"
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#172033]">
                          {person.fullName}
                        </div>
                        <div className="font-mono text-[11px] text-[#4263EB]">
                          {person.personId}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[12px] text-[#64748B]">
                        {person.personType}
                      </td>
                      <td className="px-4 py-3 text-[12px] text-[#475569]">
                        {person.subtitle || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          status={
                            person.markedAbsentExplicitly
                              ? "Absent (Marked)"
                              : "Absent"
                          }
                          tone="danger"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {person.activeQrToken ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              aria-label={`Open QR code for ${person.fullName}`}
                              onClick={() =>
                                openQrForPerson(
                                  person.personId,
                                  person.fullName,
                                  person.personType,
                                  person.subtitle,
                                )
                              }
                            >
                              <QrCode className="h-3.5 w-3.5" />
                              QR
                            </Button>
                          ) : (
                            <span className="text-[12px] text-[#94A3B8]">
                              No token
                            </span>
                          )}
                          {isSuperAdmin && (
                            <Button
                              variant="outline"
                              size="sm"
                              aria-label={`Record custom attendance for ${person.fullName}`}
                              onClick={() => {
                                setCustomInitialPerson({
                                  personType: person.personType,
                                  personId: person.personId,
                                  personName: person.fullName,
                                });
                                setCustomModalOpen(true);
                              }}
                            >
                              <Clock className="h-3.5 w-3.5" />
                              Take Attendance
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={
          isSuperAdmin
            ? "Edit Check-In / Check-Out & Status"
            : "Correct Attendance Session"
        }
        description={
          editTarget
            ? `${editTarget.personName} (${editTarget.personId}) · ${editTarget.date}`
            : undefined
        }
      >
        <div className="space-y-4">
          {isSuperAdmin && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] bg-[#EEF2FF] border border-[#D8E1FB] text-[12px] text-[#243B64]">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-4 w-4 text-[#4263EB]" />
                Super Admin Time Adjustment
              </span>
              <span className="text-[#475569]">Asia/Dhaka (UTC+6)</span>
            </div>
          )}

          <Field label="Attendance Status" htmlFor="edit-att-status" required>
            <select
              id="edit-att-status"
              value={newStatus}
              onChange={(e) => {
                const next = e.target.value as AttendanceStatus;
                setNewStatus(next);
                if (isSuperAdmin) {
                  if (next === "Absent" || next === "Excused") {
                    setEditEntryTime("");
                    setEditExitTime("");
                  } else if (next === "Incomplete Session") {
                    setEditExitTime("");
                  }
                }
              }}
              className={selectClass}
            >
              <option value="Present">Present</option>
              <option value="Late">Late</option>
              <option value="Left Early">Left Early</option>
              <option value="Incomplete Session">Incomplete Session</option>
              <option value="Excused">Excused</option>
              <option value="Absent">Absent</option>
            </select>
          </Field>

          {isSuperAdmin && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field
                  label="Check-In Time"
                  htmlFor="edit-att-entry"
                  required={
                    newStatus === "Present" ||
                    newStatus === "Late" ||
                    newStatus === "Left Early" ||
                    newStatus === "Incomplete Session"
                  }
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      id="edit-att-entry"
                      type="time"
                      value={editEntryTime}
                      onChange={(e) => setEditEntryTime(e.target.value)}
                      className={`${inputClass} tabular-nums`}
                    />
                    {editEntryTime && (
                      <button
                        type="button"
                        onClick={() => setEditEntryTime("")}
                        className="text-[11px] font-medium text-[#64748B] hover:text-[#D94848] px-1.5 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </Field>
                <Field
                  label="Check-Out Time"
                  htmlFor="edit-att-exit"
                  helperText="Optional"
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      id="edit-att-exit"
                      type="time"
                      value={editExitTime}
                      onChange={(e) => setEditExitTime(e.target.value)}
                      className={`${inputClass} tabular-nums`}
                    />
                    {editExitTime && (
                      <button
                        type="button"
                        onClick={() => setEditExitTime("")}
                        className="text-[11px] font-medium text-[#64748B] hover:text-[#D94848] px-1.5 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </Field>
              </div>

              {editTimeValidation.valid &&
                "durationMinutes" in editTimeValidation &&
                editTimeValidation.durationMinutes !== undefined && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-[8px] bg-[#EAF8F1] border border-[#B7EBD2] text-[12px] text-[#0E6245] font-medium">
                    <Clock className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Updated Duration:{" "}
                      <strong>{editTimeValidation.durationMinutes} min</strong>
                    </span>
                  </div>
                )}

              {!editTimeValidation.valid && (
                <div
                  role="alert"
                  className="px-3 py-2 rounded-[8px] bg-[#FFF0F0] border border-[#FAD4D4] text-[12px] text-[#D94848] font-medium"
                >
                  {editTimeValidation.message}
                </div>
              )}
            </>
          )}

          <Field
            label="Audit Correction Reason"
            htmlFor="edit-att-reason"
            required
          >
            <textarea
              id="edit-att-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this attendance record is being adjusted..."
              className={textareaClass}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => correctMutation.mutate()}
              loading={correctMutation.isPending}
              disabled={reason.trim().length < 3 || !editTimeValidation.valid}
            >
              Save Changes
            </Button>
          </div>
        </div>
      </Modal>

      {isSuperAdmin && (
        <CustomAttendanceModal
          open={customModalOpen}
          onClose={() => {
            setCustomModalOpen(false);
            setCustomInitialPerson(null);
          }}
          defaultDate={date}
          initialPerson={customInitialPerson}
          students={query.data?.students || []}
          teachers={query.data?.teachers || []}
          staff={query.data?.staff || []}
        />
      )}

      <Modal
        open={Boolean(deleteSessionTarget)}
        onClose={() => setDeleteSessionTarget(null)}
        title={`Delete Attendance Session — ${deleteSessionTarget?.date || ""}`}
        description="Super Admin cleanup action: permanently removes this attendance session and its linked scan events."
        size="sm"
      >
        {deleteSessionTarget && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-[10px] bg-[#FEF2F2] border border-[#FECACA] text-[12.5px] text-[#991B1B] space-y-1">
              <div className="font-semibold">
                {deleteSessionTarget.personName} (
                <span className="font-mono">
                  {deleteSessionTarget.personId}
                </span>
                )
              </div>
              <div>
                Role: {deleteSessionTarget.personType} · Status:{" "}
                <strong>{deleteSessionTarget.status}</strong>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDeleteSessionTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={deleteSessionMutation.isPending}
                onClick={() =>
                  deleteSessionMutation.mutate(deleteSessionTarget.attendanceId)
                }
              >
                <Trash2 className="h-4 w-4" />
                Delete Session
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <QrIdCardModal
        open={Boolean(qrTarget)}
        onClose={() => setQrTarget(null)}
        personId={qrTarget?.personId || ""}
        personName={qrTarget?.personName || ""}
        personType={qrTarget?.personType || "STUDENT"}
        subtitle={qrTarget?.subtitle}
        tokenValue={qrTarget?.tokenValue}
      />
    </div>
  );
}

export function DailyAttendancePage() {
  const { user, can } = useAuth();
  const [date, setDate] = useState(getDhakaDateString());
  const [qrTarget, setQrTarget] = useState<QrModalTarget | null>(null);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customInitialPerson, setCustomInitialPerson] =
    useState<CustomAttendanceInitialPerson | null>(null);
  const canRead = can("attendance.read");
  const isSuperAdmin = canRolePerformCustomAttendance(user?.role).allowed;
  const query = useAttendanceData(date, canRead);

  const qrTokenByPersonId = useMemo(() => {
    const map = new Map<string, string>();
    for (const tk of query.data?.qrTokens || []) {
      if (tk.status === "Active" && !map.has(tk.personId)) {
        map.set(tk.personId, tk.tokenValue);
      }
    }
    return map;
  }, [query.data?.qrTokens]);

  const absentList = useMemo(
    () =>
      computeDailyAbsentList({
        date,
        dailySessions: query.data?.dailySessions || [],
        students: query.data?.students || [],
        teachers: query.data?.teachers || [],
        staff: query.data?.staff || [],
        qrTokens: query.data?.qrTokens || [],
        personFilter: "ALL",
      }),
    [
      date,
      query.data?.dailySessions,
      query.data?.students,
      query.data?.teachers,
      query.data?.staff,
      query.data?.qrTokens,
    ],
  );

  if (!canRead) return <AccessRestrictedPanel />;

  const sessions = query.data?.dailySessions || [];
  const present = sessions.filter((s) => s.status === "Present").length;
  const incomplete = sessions.filter(
    (s) => s.status === "Incomplete Session",
  ).length;
  const late = sessions.filter((s) => s.status === "Late").length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Daily Attendance Monitor"
        description="Real-time daily entry/exit status, QR access, and absent roster for Asia/Dhaka operational date."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => query.refetch()}
              disabled={query.isFetching}
            >
              <RefreshCw
                className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`}
              />
              Refresh NFC
            </Button>
            {isSuperAdmin && (
              <Button
                size="sm"
                onClick={() => {
                  setCustomInitialPerson(null);
                  setCustomModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Custom Attendance
              </Button>
            )}
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-9 px-3 text-[13px] border border-[#E7EBF2] rounded-[8px] bg-white"
            />
          </div>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Sessions Logged</div>
          <div className="text-[22px] font-bold text-[#243B64] tabular-nums mt-1">
            {sessions.length}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Completed (Present)</div>
          <div className="text-[22px] font-bold text-[#15966A] tabular-nums mt-1">
            {present}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">
            In Building (Incomplete)
          </div>
          <div className="text-[22px] font-bold text-[#D99020] tabular-nums mt-1">
            {incomplete}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Late Arrivals</div>
          <div className="text-[22px] font-bold text-[#3978D6] tabular-nums mt-1">
            {late}
          </div>
        </Card>
        <Card className="p-4 border-[#F8C4C4]">
          <div className="text-[12px] text-[#9E2A2A]">Absent ({date})</div>
          <div className="text-[22px] font-bold text-[#D94848] tabular-nums mt-1">
            {absentList.length}
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <LoadingSkeleton rows={5} />
        ) : sessions.length === 0 ? (
          <EmptyState title={`No attendance recorded on ${date}`} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3">Person</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Entry Time</th>
                  <th className="px-4 py-3">Exit Time</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">QR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {sessions.map((s) => (
                  <tr key={s.attendanceId}>
                    <td className="px-4 py-3">
                      <span className="font-mono text-[#4263EB] font-semibold mr-2">
                        {s.personId}
                      </span>
                      <span className="font-medium text-[#172033]">
                        {s.personName}
                      </span>
                    </td>
                    <td className="px-4 py-3">{s.personType}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {formatTimeDhaka(s.entryTimestamp)}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {formatTimeDhaka(s.exitTimestamp)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={s.status} />
                    </td>
                    <td className="px-4 py-3">
                      {qrTokenByPersonId.has(s.personId) && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            setQrTarget({
                              personId: s.personId,
                              personName: s.personName,
                              personType: s.personType,
                              tokenValue: qrTokenByPersonId.get(s.personId),
                            })
                          }
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          QR
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Absent List for the Day */}
      <Card className="overflow-hidden">
        <div className="px-4 py-3 border-b border-[#F8C4C4] bg-[#FFF8F8] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserX className="h-4 w-4 text-[#D94848]" />
            <h2 className="text-[14px] font-semibold text-[#9E2A2A]">
              Absent Today ({date})
            </h2>
          </div>
          <span className="text-[12px] font-semibold text-[#D94848] bg-[#FFF0F0] border border-[#F8C4C4] px-2.5 py-0.5 rounded-full">
            {absentList.length} absent
          </span>
        </div>
        {query.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : absentList.length === 0 ? (
          <EmptyState title={`Everyone is present on ${date}`} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3">Person</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Details</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">QR &amp; Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {absentList.map((a) => (
                  <tr key={`${a.personType}-${a.personId}`}>
                    <td className="px-4 py-3">
                      <span className="font-mono text-[#4263EB] font-semibold mr-2">
                        {a.personId}
                      </span>
                      <span className="font-medium text-[#172033]">
                        {a.fullName}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[12px] text-[#64748B]">
                      {a.personType}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-[#475569]">
                      {a.subtitle || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status="Absent" tone="danger" />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {a.activeQrToken && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              setQrTarget({
                                personId: a.personId,
                                personName: a.fullName,
                                personType: a.personType,
                                subtitle: a.subtitle,
                                tokenValue: a.activeQrToken,
                              })
                            }
                          >
                            <QrCode className="h-3.5 w-3.5" />
                            QR
                          </Button>
                        )}
                        {isSuperAdmin && (
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`Record custom attendance for ${a.fullName}`}
                            onClick={() => {
                              setCustomInitialPerson({
                                personType: a.personType,
                                personId: a.personId,
                                personName: a.fullName,
                              });
                              setCustomModalOpen(true);
                            }}
                          >
                            <Clock className="h-3.5 w-3.5" />
                            Take Attendance
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {isSuperAdmin && (
        <CustomAttendanceModal
          open={customModalOpen}
          onClose={() => {
            setCustomModalOpen(false);
            setCustomInitialPerson(null);
          }}
          defaultDate={date}
          initialPerson={customInitialPerson}
          students={query.data?.students || []}
          teachers={query.data?.teachers || []}
          staff={query.data?.staff || []}
        />
      )}

      <QrIdCardModal
        open={Boolean(qrTarget)}
        onClose={() => setQrTarget(null)}
        personId={qrTarget?.personId || ""}
        personName={qrTarget?.personName || ""}
        personType={qrTarget?.personType || "STUDENT"}
        subtitle={qrTarget?.subtitle}
        tokenValue={qrTarget?.tokenValue}
      />
    </div>
  );
}

export function AttendanceReportsPage() {
  const { can } = useAuth();
  const today = getDhakaDateString();
  const canRead = can("reports.attendance") || can("attendance.read");
  const query = useAttendanceData(today, canRead);

  if (!canRead) return <AccessRestrictedPanel />;

  const sessions = query.data?.allSessions || [];
  const rows = sessions.map((s) => ({
    Date: s.date,
    PersonID: s.personId,
    Name: s.personName,
    Category: s.personType,
    EntryTime: formatTimeDhaka(s.entryTimestamp),
    ExitTime: formatTimeDhaka(s.exitTimestamp),
    DurationMinutes: s.durationMinutes ?? 0,
    Status: s.status,
  }));

  return (
    <div>
      <PageHeader
        title="Attendance Reports"
        description="Export institutional attendance logs in CSV, Excel (.xlsx), or printable PDF format."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportToCsv("attendance-report", rows)}
            >
              <Download className="h-4 w-4" />
              CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                exportToXlsx("attendance-report", "Attendance", rows)
              }
            >
              <Download className="h-4 w-4" />
              Excel
            </Button>
            <Button size="sm" onClick={printCurrentReport}>
              <Printer className="h-4 w-4" />
              Print / PDF
            </Button>
          </>
        }
      />

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <LoadingSkeleton rows={6} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Entry</th>
                  <th className="px-4 py-3">Exit</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {sessions.map((s) => (
                  <tr key={s.attendanceId}>
                    <td className="px-4 py-3">{s.date}</td>
                    <td className="px-4 py-3 font-mono text-[#4263EB] font-semibold">
                      {s.personId}
                    </td>
                    <td className="px-4 py-3 font-medium">{s.personName}</td>
                    <td className="px-4 py-3">{s.personType}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {formatTimeDhaka(s.entryTimestamp)}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {formatTimeDhaka(s.exitTimestamp)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={s.status} />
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
