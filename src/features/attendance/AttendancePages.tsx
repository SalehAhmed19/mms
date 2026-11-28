import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import jsQR from 'jsqr';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  XCircle,
  LogIn,
  LogOut,
  QrCode,
  Download,
  Printer,
  Edit3,
} from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import type { AttendanceEvent, AttendanceSession, AttendanceStatus, QRToken } from '../../types/mms';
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
} from '../../components/ui/primitives';
import {
  exportToCsv,
  exportToXlsx,
  formatDateTimeDhaka,
  formatTimeDhaka,
  printCurrentReport,
} from '../../lib/utils';
import { getDhakaDateString } from '../../lib/businessRules';

interface AttendancePayload {
  date: string;
  dailySessions: AttendanceSession[];
  allSessions: AttendanceSession[];
  recentEvents: AttendanceEvent[];
  qrTokens: QRToken[];
  students: Array<{ studentId: string; fullName: string; batchIds: string[]; status: string }>;
  teachers: Array<{ teacherId: string; fullName: string; status: string }>;
  staff: Array<{ staffId: string; fullName: string; status: string }>;
}

function useAttendanceData(date: string, enabled: boolean) {
  return useQuery({
    queryKey: ['attendance', date],
    queryFn: async () => {
      const res = await apiRequest<AttendancePayload>(`/attendance?date=${encodeURIComponent(date)}`);
      return res.data!;
    },
    enabled,
  });
}

export function QrScannerPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const today = getDhakaDateString();

  // Manual ENTRY / EXIT mode selector — NEVER auto-alternates (SRS §12.3)
  const [scanMode, setScanMode] = useState<'ENTRY' | 'EXIT'>('ENTRY');
  const [manualToken, setManualToken] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{
    ok: boolean;
    message: string;
    timestamp: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{ token: string; at: number } | null>(null);

  const canScan = can('attendance.scan');
  const dataQuery = useAttendanceData(today, canScan || can('attendance.read'));

  const scanMutation = useMutation({
    mutationFn: async (tokenValue: string) =>
      apiRequest<{ session: AttendanceSession; event: AttendanceEvent }>('/attendance/scan', {
        method: 'POST',
        body: {
          tokenValue,
          eventType: scanMode,
          deviceReference: cameraActive ? 'Browser Camera Scanner' : 'Manual / Hardware Scanner',
        },
      }),
    onSuccess: (res) => {
      setLastResult({
        ok: true,
        message: res.message,
        timestamp: new Date().toISOString(),
      });
      notify({ variant: 'success', title: res.message });
      setManualToken('');
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => {
      setLastResult({
        ok: false,
        message: err.message,
        timestamp: new Date().toISOString(),
      });
      notify({ variant: 'error', title: 'Attendance scan rejected', description: err.message });
    },
  });

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Browser Camera API is unavailable on this device. Use manual token input below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `Camera permission or device error: ${err.message}`
          : 'Unable to access camera.'
      );
      stopCamera();
    }
  };

  useEffect(() => {
    if (!cameraActive) return;

    const tick = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const decoded = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
          if (decoded?.data) {
            const now = Date.now();
            const prev = lastScannedRef.current;
            if (!prev || prev.token !== decoded.data || now - prev.at > 3000) {
              lastScannedRef.current = { token: decoded.data, at: now };
              scanMutation.mutate(decoded.data);
            }
          }
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [cameraActive, scanMode]);

  useEffect(() => {
    return () => stopCamera();
  }, []);

  if (!canScan) return <AccessRestrictedPanel />;

  const personLabel = (personId: string) => {
    const s = dataQuery.data?.students.find((x) => x.studentId === personId);
    if (s) return `${s.fullName} (${s.studentId})`;
    const t = dataQuery.data?.teachers.find((x) => x.teacherId === personId);
    if (t) return `${t.fullName} (${t.teacherId})`;
    const st = dataQuery.data?.staff.find((x) => x.staffId === personId);
    if (st) return `${st.fullName} (${st.staffId})`;
    return personId;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="QR Attendance Scanner"
        description="Explicit manual ENTRY / EXIT selection (never auto-alternates). Rejects duplicate ENTRY, EXIT without ENTRY, and revoked tokens (SRS §12)."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Scanner Control Panel */}
        <Card className="lg:col-span-7 p-5 space-y-5">
          {/* Mandatory Manual Mode Selector */}
          <div>
            <div className="text-[12px] font-semibold uppercase tracking-wider text-[#64748B] mb-2">
              1. Select Attendance Event Mode (Manual Control)
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setScanMode('ENTRY')}
                className={`h-14 rounded-[10px] border-2 font-bold text-[15px] flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  scanMode === 'ENTRY'
                    ? 'border-[#15966A] bg-[#EAF8F1] text-[#15966A]'
                    : 'border-[#E7EBF2] bg-white text-[#64748B] hover:bg-[#F8FAFC]'
                }`}
              >
                <LogIn className="h-5 w-5" />
                ENTRY MODE
              </button>
              <button
                type="button"
                onClick={() => setScanMode('EXIT')}
                className={`h-14 rounded-[10px] border-2 font-bold text-[15px] flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  scanMode === 'EXIT'
                    ? 'border-[#4263EB] bg-[#EEF2FF] text-[#4263EB]'
                    : 'border-[#E7EBF2] bg-white text-[#64748B] hover:bg-[#F8FAFC]'
                }`}
              >
                <LogOut className="h-5 w-5" />
                EXIT MODE
              </button>
            </div>
          </div>

          {/* Camera Viewport */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-[#64748B]">
                2. Camera QR Scanner (Browser Camera API)
              </span>
              {cameraActive ? (
                <Button variant="outline" size="sm" onClick={stopCamera}>
                  <CameraOff className="h-4 w-4 text-[#D94848]" />
                  Stop Camera
                </Button>
              ) : (
                <Button variant="secondary" size="sm" onClick={startCamera}>
                  <Camera className="h-4 w-4" />
                  Start Camera
                </Button>
              )}
            </div>

            <div className="relative rounded-[12px] overflow-hidden bg-[#172033] aspect-video flex items-center justify-center border border-[#E7EBF2]">
              <video
                ref={videoRef}
                playsInline
                muted
                className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
              />
              <canvas ref={canvasRef} className="hidden" />
              {!cameraActive && (
                <div className="text-center p-6 text-white/80 space-y-2">
                  <QrCode className="h-10 w-10 mx-auto text-[#93C5FD]" />
                  <p className="text-[14px] font-medium">Camera standby — ready for {scanMode} scanning</p>
                  <p className="text-[12px] text-white/60">
                    Click &ldquo;Start Camera&rdquo; or use USB barcode scanner / manual token input below.
                  </p>
                </div>
              )}
            </div>

            {cameraError && (
              <div className="p-3 rounded-[8px] bg-[#FFF0F0] border border-[#F8C4C4] text-[12px] text-[#D94848]">
                {cameraError}
              </div>
            )}
          </div>

          {/* Manual / USB Scanner Input + Quick Active Token Selector */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualToken.trim()) scanMutation.mutate(manualToken.trim());
            }}
            className="space-y-3 pt-2 border-t border-[#E7EBF2]"
          >
            <Field
              label={`Manual / USB Scanner Opaque Token (${scanMode})`}
              helperText="Paste or scan an opaque institutional QR token (e.g. MIEQR-S-...)."
            >
              <div className="flex gap-2">
                <input
                  value={manualToken}
                  onChange={(e) => setManualToken(e.target.value)}
                  className={`${inputClass} font-mono`}
                  placeholder="Enter or scan QR token..."
                />
                <Button type="submit" loading={scanMutation.isPending} disabled={!manualToken.trim()}>
                  Record {scanMode}
                </Button>
              </div>
            </Field>

            <div>
              <label className="block text-[12px] font-medium text-[#64748B] mb-1">
                Quick-Fill Active Institutional QR Token (Demo Testing)
              </label>
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) setManualToken(e.target.value);
                }}
                className={selectClass}
                aria-label="Quick fill active QR token"
              >
                <option value="">Select a student, teacher, or staff QR token...</option>
                {(dataQuery.data?.qrTokens || []).map((tk) => (
                  <option key={tk.qrTokenId} value={tk.tokenValue}>
                    [{tk.personType}] {personLabel(tk.personId)} — {tk.tokenValue}
                  </option>
                ))}
              </select>
            </div>
          </form>

          {/* Last Scan Feedback */}
          {lastResult && (
            <div
              role="status"
              className={`p-4 rounded-[10px] border flex items-start gap-3 ${
                lastResult.ok
                  ? 'bg-[#EAF8F1] border-[#A7E3C7] text-[#0E6245]'
                  : 'bg-[#FFF0F0] border-[#F8C4C4] text-[#9E2A2A]'
              }`}
            >
              {lastResult.ok ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-[#15966A]" />
              ) : (
                <XCircle className="h-5 w-5 shrink-0 mt-0.5 text-[#D94848]" />
              )}
              <div>
                <div className="text-[14px] font-semibold">{lastResult.message}</div>
                <div className="text-[11px] opacity-80 mt-0.5">
                  {formatDateTimeDhaka(lastResult.timestamp)} (Asia/Dhaka)
                </div>
              </div>
            </div>
          )}
        </Card>

        {/* Right: Live Recent Scan Stream */}
        <Card className="lg:col-span-5 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[16px] font-semibold text-[#243B64]">Recent Gate Events ({today})</h2>
            <span className="text-[12px] font-semibold text-[#4263EB] bg-[#EEF2FF] px-2.5 py-0.5 rounded-full">
              {dataQuery.data?.recentEvents.length || 0} events
            </span>
          </div>

          {dataQuery.isLoading ? (
            <LoadingSkeleton rows={5} />
          ) : (dataQuery.data?.recentEvents || []).length === 0 ? (
            <EmptyState title="No scan events yet today" />
          ) : (
            <div className="divide-y divide-[#E7EBF2] max-h-[540px] overflow-y-auto">
              {(dataQuery.data?.recentEvents || []).slice(0, 20).map((ev) => (
                <div key={ev.attendanceEventId} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[#172033] truncate">
                      {personLabel(ev.personId)}
                    </div>
                    <div className="text-[11px] text-[#64748B]">
                      {ev.personType} · {ev.deviceReference}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <StatusBadge
                      status={ev.eventType}
                      tone={ev.eventType === 'ENTRY' ? 'success' : 'info'}
                    />
                    <div className="text-[11px] text-[#94A3B8] mt-0.5 tabular-nums">
                      {formatTimeDhaka(ev.eventTimestamp)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export function AttendanceRecordsPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const [date, setDate] = useState(getDhakaDateString());
  const [personFilter, setPersonFilter] = useState<'ALL' | 'STUDENT' | 'TEACHER' | 'STAFF'>('ALL');
  const [editTarget, setEditTarget] = useState<AttendanceSession | null>(null);
  const [newStatus, setNewStatus] = useState<AttendanceStatus>('Present');
  const [reason, setReason] = useState('');

  const canRead = can('attendance.read');
  const canCorrect = can('attendance.correct');
  const query = useAttendanceData(date, canRead);

  const correctMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/attendance/${editTarget!.attendanceId}`, {
        method: 'PATCH',
        body: { status: newStatus, correctionReason: reason },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
      setEditTarget(null);
      setReason('');
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Correction failed', description: err.message }),
  });

  if (!canRead) return <AccessRestrictedPanel />;

  const sessions = (query.data?.allSessions || []).filter(
    (s) => personFilter === 'ALL' || s.personType === personFilter
  );

  return (
    <div>
      <PageHeader
        title="Attendance Records"
        description="Complete entry/exit session history across students, teachers, and staff with audited corrections."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              exportToCsv(
                'mentorium-attendance-records',
                sessions.map((s) => ({
                  Date: s.date,
                  PersonID: s.personId,
                  Name: s.personName,
                  Type: s.personType,
                  Entry: formatTimeDhaka(s.entryTimestamp),
                  Exit: formatTimeDhaka(s.exitTimestamp),
                  DurationMin: s.durationMinutes ?? '',
                  Status: s.status,
                }))
              )
            }
          >
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
        }
      />

      <Card className="p-4 mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(['ALL', 'STUDENT', 'TEACHER', 'STAFF'] as const).map((pt) => (
            <button
              key={pt}
              type="button"
              onClick={() => setPersonFilter(pt)}
              className={`h-8 px-3 rounded-[8px] text-[12px] font-semibold cursor-pointer ${
                personFilter === pt ? 'bg-[#EEF2FF] text-[#4263EB]' : 'text-[#64748B] hover:bg-[#F8FAFC]'
              }`}
            >
              {pt}
            </button>
          ))}
        </div>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="h-9 px-3 text-[13px] border border-[#E7EBF2] rounded-[8px] bg-white"
        />
      </Card>

      <Card className="overflow-hidden">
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
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {sessions.map((s) => (
                  <tr key={s.attendanceId} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-medium">{s.date}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#172033]">{s.personName}</div>
                      <div className="font-mono text-[11px] text-[#4263EB]">{s.personId}</div>
                    </td>
                    <td className="px-4 py-3 text-[12px] text-[#64748B]">{s.personType}</td>
                    <td className="px-4 py-3 tabular-nums">{formatTimeDhaka(s.entryTimestamp)}</td>
                    <td className="px-4 py-3 tabular-nums">{formatTimeDhaka(s.exitTimestamp)}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {s.durationMinutes !== undefined ? `${s.durationMinutes} min` : '—'}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
                    <td className="px-4 py-3">
                      {canCorrect && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditTarget(s);
                            setNewStatus(s.status);
                            setReason(s.correctionReason || '');
                          }}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Correct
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

      <Modal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title="Correct Attendance Session">
        <div className="space-y-4">
          <Field label="Corrected Status" required>
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as AttendanceStatus)}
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
          <Field label="Audit Correction Reason" required>
            <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={textareaClass} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditTarget(null)}>Cancel</Button>
            <Button
              onClick={() => correctMutation.mutate()}
              loading={correctMutation.isPending}
              disabled={reason.trim().length < 3}
            >
              Save Correction
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function DailyAttendancePage() {
  const { can } = useAuth();
  const [date, setDate] = useState(getDhakaDateString());
  const canRead = can('attendance.read');
  const query = useAttendanceData(date, canRead);

  if (!canRead) return <AccessRestrictedPanel />;

  const sessions = query.data?.dailySessions || [];
  const present = sessions.filter((s) => s.status === 'Present').length;
  const incomplete = sessions.filter((s) => s.status === 'Incomplete Session').length;
  const late = sessions.filter((s) => s.status === 'Late').length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Daily Attendance Monitor"
        description="Real-time daily entry/exit status for Asia/Dhaka operational date."
        actions={
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-9 px-3 text-[13px] border border-[#E7EBF2] rounded-[8px] bg-white"
          />
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Sessions Logged</div>
          <div className="text-[22px] font-bold text-[#243B64] tabular-nums mt-1">{sessions.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Completed (Present)</div>
          <div className="text-[22px] font-bold text-[#15966A] tabular-nums mt-1">{present}</div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">In Building (Incomplete)</div>
          <div className="text-[22px] font-bold text-[#D99020] tabular-nums mt-1">{incomplete}</div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Late Arrivals</div>
          <div className="text-[22px] font-bold text-[#D94848] tabular-nums mt-1">{late}</div>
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
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {sessions.map((s) => (
                  <tr key={s.attendanceId}>
                    <td className="px-4 py-3">
                      <span className="font-mono text-[#4263EB] font-semibold mr-2">{s.personId}</span>
                      <span className="font-medium text-[#172033]">{s.personName}</span>
                    </td>
                    <td className="px-4 py-3">{s.personType}</td>
                    <td className="px-4 py-3 tabular-nums">{formatTimeDhaka(s.entryTimestamp)}</td>
                    <td className="px-4 py-3 tabular-nums">{formatTimeDhaka(s.exitTimestamp)}</td>
                    <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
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

export function AttendanceReportsPage() {
  const { can } = useAuth();
  const today = getDhakaDateString();
  const canRead = can('reports.attendance') || can('attendance.read');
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
            <Button variant="outline" size="sm" onClick={() => exportToCsv('attendance-report', rows)}>
              <Download className="h-4 w-4" />
              CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => exportToXlsx('attendance-report', 'Attendance', rows)}>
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
                    <td className="px-4 py-3 font-mono text-[#4263EB] font-semibold">{s.personId}</td>
                    <td className="px-4 py-3 font-medium">{s.personName}</td>
                    <td className="px-4 py-3">{s.personType}</td>
                    <td className="px-4 py-3 tabular-nums">{formatTimeDhaka(s.entryTimestamp)}</td>
                    <td className="px-4 py-3 tabular-nums">{formatTimeDhaka(s.exitTimestamp)}</td>
                    <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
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
