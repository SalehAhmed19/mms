import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  ShieldAlert,
  UserX,
  ScanLine,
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
import { QrIdCardModal } from '../../components/ui/QrIdCardModal';
import {
  exportToCsv,
  exportToXlsx,
  formatDateTimeDhaka,
  formatTimeDhaka,
  printCurrentReport,
} from '../../lib/utils';
import { getDhakaDateString } from '../../lib/businessRules';
import {
  canRoleTakeAttendanceForPerson,
  computeDailyAbsentList,
  type AttendancePersonType,
} from '../../lib/attendanceHelpers';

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

interface ScanVisualFeedback {
  status: 'idle' | 'scanning' | 'success' | 'error';
  mode?: 'ENTRY' | 'EXIT';
  personName?: string;
  personId?: string;
  message?: string;
  timestamp?: string;
}

function playScanTone(kind: 'success' | 'error') {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (kind === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(740, now);
      osc.frequency.setValueAtTime(1046, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.25);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.setValueAtTime(180, now + 0.11);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.3);
    }
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 400);
  } catch {
    // Ignore audio context errors on restricted/headless environments
  }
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
  const { user, can, notify } = useAuth();
  const queryClient = useQueryClient();
  const today = getDhakaDateString();

  // Manual ENTRY / EXIT mode selector — NEVER auto-alternates (SRS §12.3)
  const [scanMode, setScanMode] = useState<'ENTRY' | 'EXIT'>('ENTRY');
  const [manualToken, setManualToken] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [qrLockedInCamera, setQrLockedInCamera] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<ScanVisualFeedback>({ status: 'idle' });
  const [lastResult, setLastResult] = useState<{
    ok: boolean;
    message: string;
    timestamp: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{ token: string; at: number } | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const lockTimerRef = useRef<number | null>(null);

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const canScan = can('attendance.scan');
  const dataQuery = useAttendanceData(today, canScan || can('attendance.read'));

  const clearFeedbackTimer = () => {
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
  };

  const scanMutation = useMutation({
    mutationFn: async (tokenValue: string) => {
      clearFeedbackTimer();
      setScanFeedback({ status: 'scanning', mode: scanMode });
      return apiRequest<{ session: AttendanceSession; event: AttendanceEvent }>('/attendance/scan', {
        method: 'POST',
        body: {
          tokenValue,
          eventType: scanMode,
          deviceReference: cameraActive ? 'Browser Camera Scanner' : 'Manual / Hardware Scanner',
        },
      });
    },
    onSuccess: (res) => {
      const nowIso = new Date().toISOString();
      playScanTone('success');
      setLastResult({
        ok: true,
        message: res.message,
        timestamp: nowIso,
      });
      setScanFeedback({
        status: 'success',
        mode: scanMode,
        personName: res.data?.session.personName,
        personId: res.data?.session.personId,
        message: res.message,
        timestamp: nowIso,
      });
      clearFeedbackTimer();
      feedbackTimerRef.current = window.setTimeout(() => {
        setScanFeedback({ status: 'idle' });
      }, 2600);

      notify({ variant: 'success', title: res.message });
      setManualToken('');
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => {
      const nowIso = new Date().toISOString();
      playScanTone('error');
      setLastResult({
        ok: false,
        message: err.message,
        timestamp: nowIso,
      });
      setScanFeedback({
        status: 'error',
        mode: scanMode,
        message: err.message,
        timestamp: nowIso,
      });
      clearFeedbackTimer();
      feedbackTimerRef.current = window.setTimeout(() => {
        setScanFeedback({ status: 'idle' });
      }, 3000);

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
    const overlay = overlayCanvasRef.current;
    if (overlay) {
      const octx = overlay.getContext('2d');
      octx?.clearRect(0, 0, overlay.width, overlay.height);
    }
    setQrLockedInCamera(false);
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
      const overlay = overlayCanvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const decoded = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });

          if (overlay) {
            if (overlay.width !== video.videoWidth || overlay.height !== video.videoHeight) {
              overlay.width = video.videoWidth;
              overlay.height = video.videoHeight;
            }
            const octx = overlay.getContext('2d');
            if (octx) {
              octx.clearRect(0, 0, overlay.width, overlay.height);
              if (decoded?.location) {
                const { topLeftCorner, topRightCorner, bottomRightCorner, bottomLeftCorner } =
                  decoded.location;
                const strokeColor = scanMode === 'ENTRY' ? '#10B981' : '#6366F1';
                octx.save();
                octx.beginPath();
                octx.moveTo(topLeftCorner.x, topLeftCorner.y);
                octx.lineTo(topRightCorner.x, topRightCorner.y);
                octx.lineTo(bottomRightCorner.x, bottomRightCorner.y);
                octx.lineTo(bottomLeftCorner.x, bottomLeftCorner.y);
                octx.closePath();
                octx.fillStyle =
                  scanMode === 'ENTRY' ? 'rgba(16, 185, 129, 0.18)' : 'rgba(99, 102, 241, 0.18)';
                octx.fill();
                octx.lineWidth = 4;
                octx.strokeStyle = strokeColor;
                octx.stroke();

                for (const pt of [topLeftCorner, topRightCorner, bottomRightCorner, bottomLeftCorner]) {
                  octx.beginPath();
                  octx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
                  octx.fillStyle = strokeColor;
                  octx.fill();
                }
                octx.restore();
              }
            }
          }

          if (decoded?.data) {
            setQrLockedInCamera(true);
            if (lockTimerRef.current) window.clearTimeout(lockTimerRef.current);
            lockTimerRef.current = window.setTimeout(() => setQrLockedInCamera(false), 900);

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
    return () => {
      clearFeedbackTimer();
      if (lockTimerRef.current) window.clearTimeout(lockTimerRef.current);
      stopCamera();
    };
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

  // Non-Super Admin roles cannot scan teacher QR codes
  const quickFillTokens = (dataQuery.data?.qrTokens || []).filter((tk) =>
    canRoleTakeAttendanceForPerson(user?.role, tk.personType).allowed
  );

  const isSuccess = scanFeedback.status === 'success';
  const isError = scanFeedback.status === 'error';
  const isScanning = scanFeedback.status === 'scanning';

  const frameBorderColor = isSuccess
    ? scanFeedback.mode === 'EXIT'
      ? 'border-[#6366F1] shadow-[0_0_0_3px_rgba(99,102,241,0.35)]'
      : 'border-[#10B981] shadow-[0_0_0_3px_rgba(16,185,129,0.35)]'
    : isError
      ? 'border-[#EF4444] shadow-[0_0_0_3px_rgba(239,68,68,0.35)]'
      : qrLockedInCamera
        ? 'border-[#10B981]'
        : 'border-[#E7EBF2]';

  const bracketColor = isSuccess
    ? scanFeedback.mode === 'EXIT'
      ? 'border-[#818CF8]'
      : 'border-[#34D399]'
    : isError
      ? 'border-[#F87171]'
      : scanMode === 'ENTRY'
        ? 'border-[#34D399]'
        : 'border-[#818CF8]';

  const laserGradient =
    scanMode === 'ENTRY'
      ? 'bg-gradient-to-r from-transparent via-[#34D399] to-transparent shadow-[0_0_16px_2px_rgba(52,211,153,0.85)]'
      : 'bg-gradient-to-r from-transparent via-[#818CF8] to-transparent shadow-[0_0_16px_2px_rgba(129,140,248,0.85)]';

  return (
    <div className="space-y-6">
      <PageHeader
        title="QR Attendance Scanner"
        description="Explicit manual ENTRY / EXIT selection (never auto-alternates). Rejects duplicate ENTRY, EXIT without ENTRY, and revoked tokens (SRS §12)."
      />

      {!isSuperAdmin && (
        <div
          role="note"
          className="flex items-start gap-3 px-4 py-3 rounded-[10px] bg-[#FFF6E5] border border-[#F5D79E] text-[#8A5A0A] text-[13px]"
        >
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-[#D99020]" />
          <div>
            <span className="font-semibold">Teacher Attendance Restricted:</span> Only{' '}
            <span className="font-semibold">Super Administrator</span> can record or edit Teacher
            attendance. Student and Staff QR scanning is enabled for your account.
          </div>
        </div>
      )}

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

          {/* Camera Viewport with Live Detection Overlay & Animations */}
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

            <div
              className={`relative rounded-[12px] overflow-hidden bg-[#172033] aspect-video flex items-center justify-center border-2 transition-all duration-300 ${frameBorderColor}`}
            >
              <video
                ref={videoRef}
                playsInline
                muted
                className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
              />
              <canvas ref={canvasRef} className="hidden" />
              {/* Live QR Bounding Polygon Overlay */}
              <canvas
                ref={overlayCanvasRef}
                className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                  cameraActive ? 'block' : 'hidden'
                }`}
              />

              {/* Viewfinder Reticle Corner Brackets + Animated Scanning Laser */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative w-52 h-52 sm:w-56 sm:h-56">
                  <span
                    className={`absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] rounded-tl-[6px] transition-colors duration-200 ${bracketColor}`}
                  />
                  <span
                    className={`absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] rounded-tr-[6px] transition-colors duration-200 ${bracketColor}`}
                  />
                  <span
                    className={`absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] rounded-bl-[6px] transition-colors duration-200 ${bracketColor}`}
                  />
                  <span
                    className={`absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] rounded-br-[6px] transition-colors duration-200 ${bracketColor}`}
                  />

                  {/* Animated Laser Sweep when camera active or verifying */}
                  {(cameraActive || isScanning) && !isSuccess && !isError && (
                    <div
                      className={`absolute left-2 right-2 h-[3px] rounded-full animate-qr-laser ${laserGradient}`}
                    />
                  )}
                </div>
              </div>

              {/* Live Scanner Status Pill (Top-Left of Viewport) */}
              <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2 px-2.5 py-1 rounded-[8px] bg-[#0F172A]/80 backdrop-blur-sm border border-white/10 text-[11px] font-semibold text-white">
                <span
                  className={`h-2 w-2 rounded-full ${
                    isError
                      ? 'bg-[#EF4444]'
                      : isSuccess || qrLockedInCamera
                        ? 'bg-[#10B981] animate-ping'
                        : cameraActive
                          ? 'bg-[#34D399] animate-pulse'
                          : 'bg-[#94A3B8]'
                  }`}
                />
                <span>
                  {isScanning
                    ? 'VERIFYING QR...'
                    : isSuccess
                      ? 'QR DETECTED & RECORDED'
                      : isError
                        ? 'SCAN REJECTED'
                        : qrLockedInCamera
                          ? 'QR CODE LOCKED'
                          : cameraActive
                            ? `LIVE SCANNING · ${scanMode}`
                            : `STANDBY · ${scanMode} MODE`}
                </span>
              </div>

              {!cameraActive && scanFeedback.status === 'idle' && (
                <div className="text-center p-6 text-white/85 space-y-2 relative z-10">
                  <QrCode className="h-10 w-10 mx-auto text-[#93C5FD]" />
                  <p className="text-[14px] font-medium">
                    Camera standby — ready for {scanMode} scanning
                  </p>
                  <p className="text-[12px] text-white/60">
                    Click &ldquo;Start Camera&rdquo; or use USB barcode scanner / manual token input below.
                  </p>
                </div>
              )}

              {/* Animated Detection Confirmation / Rejection Overlay (Camera + Manual + USB) */}
              {scanFeedback.status !== 'idle' && (
                <div
                  data-testid="qr-scan-feedback-overlay"
                  data-scan-state={scanFeedback.status}
                  className={`absolute inset-0 z-20 flex items-center justify-center p-4 backdrop-blur-[2px] transition-colors ${
                    isSuccess
                      ? scanFeedback.mode === 'EXIT'
                        ? 'bg-[#1E1B4B]/75'
                        : 'bg-[#064E3B]/75'
                      : isError
                        ? 'bg-[#7F1D1D]/78'
                        : 'bg-[#0F172A]/70'
                  }`}
                >
                  {isScanning && (
                    <div className="flex flex-col items-center gap-3 text-white animate-qr-pop-in">
                      <div className="relative flex items-center justify-center">
                        <span className="absolute h-16 w-16 rounded-full border-2 border-[#34D399] animate-qr-pulse-ring" />
                        <div className="h-14 w-14 rounded-full bg-white/15 border border-white/30 flex items-center justify-center">
                          <ScanLine className="h-7 w-7 text-[#93C5FD] animate-pulse" />
                        </div>
                      </div>
                      <div className="text-[14px] font-semibold tracking-wide">
                        Detecting &amp; verifying QR token...
                      </div>
                    </div>
                  )}

                  {isSuccess && (
                    <div className="relative flex flex-col items-center text-center max-w-sm w-full animate-qr-pop-in">
                      <div className="relative flex items-center justify-center mb-3">
                        <span
                          className={`absolute h-20 w-20 rounded-full border-4 animate-qr-pulse-ring ${
                            scanFeedback.mode === 'EXIT' ? 'border-[#818CF8]' : 'border-[#34D399]'
                          }`}
                        />
                        <div
                          className={`h-16 w-16 rounded-full flex items-center justify-center shadow-lg ${
                            scanFeedback.mode === 'EXIT'
                              ? 'bg-[#4263EB] text-white'
                              : 'bg-[#15966A] text-white'
                          }`}
                        >
                          <CheckCircle2 className="h-9 w-9" />
                        </div>
                      </div>
                      <div className="bg-white/95 text-[#172033] rounded-[12px] px-5 py-3.5 shadow-xl border border-white/60 w-full">
                        <div
                          className={`text-[11px] font-bold uppercase tracking-[0.1em] ${
                            scanFeedback.mode === 'EXIT' ? 'text-[#4263EB]' : 'text-[#15966A]'
                          }`}
                        >
                          {scanFeedback.mode === 'EXIT' ? 'EXIT RECORDED' : 'ENTRY RECORDED'}
                        </div>
                        {scanFeedback.personName && (
                          <div className="text-[16px] font-bold text-[#172033] mt-0.5">
                            {scanFeedback.personName}
                          </div>
                        )}
                        <div className="text-[12px] text-[#64748B] mt-0.5 font-mono">
                          {scanFeedback.personId || scanFeedback.message}
                        </div>
                        {scanFeedback.timestamp && (
                          <div className="text-[11px] text-[#94A3B8] mt-1 tabular-nums">
                            {formatTimeDhaka(scanFeedback.timestamp)} · Asia/Dhaka
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {isError && (
                    <div className="relative flex flex-col items-center text-center max-w-sm w-full animate-qr-shake">
                      <div className="h-16 w-16 rounded-full bg-[#D94848] text-white flex items-center justify-center shadow-lg mb-3">
                        <XCircle className="h-9 w-9" />
                      </div>
                      <div className="bg-white/95 text-[#172033] rounded-[12px] px-5 py-3.5 shadow-xl border border-[#F8C4C4] w-full">
                        <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#D94848]">
                          SCAN REJECTED
                        </div>
                        <div className="text-[13px] font-semibold text-[#9E2A2A] mt-1">
                          {scanFeedback.message}
                        </div>
                      </div>
                    </div>
                  )}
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
                <option value="">
                  {isSuperAdmin
                    ? 'Select a student, teacher, or staff QR token...'
                    : 'Select a student or staff QR token (teachers require Super Admin)...'}
                </option>
                {quickFillTokens.map((tk) => (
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
  const { user, can, notify } = useAuth();
  const queryClient = useQueryClient();
  const [date, setDate] = useState(getDhakaDateString());
  const [personFilter, setPersonFilter] = useState<'ALL' | AttendancePersonType>('ALL');
  const [dateScope, setDateScope] = useState<'all' | 'selected'>('all');
  const [sectionTab, setSectionTab] = useState<'both' | 'sessions' | 'absent'>('both');
  const [editTarget, setEditTarget] = useState<AttendanceSession | null>(null);
  const [qrTarget, setQrTarget] = useState<QrModalTarget | null>(null);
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

  const qrTokenByPersonId = useMemo(() => {
    const map = new Map<string, string>();
    for (const tk of query.data?.qrTokens || []) {
      if (tk.status === 'Active' && !map.has(tk.personId)) {
        map.set(tk.personId, tk.tokenValue);
      }
    }
    return map;
  }, [query.data?.qrTokens]);

  const personSubtitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of query.data?.students || []) {
      map.set(s.studentId, s.currentClass || 'Student');
    }
    for (const t of query.data?.teachers || []) {
      map.set(t.teacherId, t.specialization || 'Faculty Member');
    }
    for (const st of query.data?.staff || []) {
      map.set(st.staffId, st.designation || 'Staff Member');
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
    ]
  );

  if (!canRead) return <AccessRestrictedPanel />;

  const sourceSessions =
    dateScope === 'selected' ? query.data?.dailySessions || [] : query.data?.allSessions || [];
  const sessions = sourceSessions.filter(
    (s) => personFilter === 'ALL' || s.personType === personFilter
  );

  const dailyFiltered = (query.data?.dailySessions || []).filter(
    (s) => personFilter === 'ALL' || s.personType === personFilter
  );
  const dailyCompletedCount = dailyFiltered.filter((s) => s.status === 'Present').length;
  const dailyIncompleteCount = dailyFiltered.filter((s) => s.status === 'Incomplete Session').length;

  const openQrForPerson = (
    personId: string,
    personName: string,
    personType: AttendancePersonType,
    subtitle?: string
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
              onClick={() =>
                exportToCsv(
                  `mentorium-absent-${date}`,
                  absentList.map((a) => ({
                    Date: date,
                    PersonID: a.personId,
                    Name: a.fullName,
                    Role: a.personType,
                    Details: a.subtitle || '',
                    Status: 'Absent',
                  }))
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
          <div className="text-[12px] text-[#64748B]">In Building (Exit Pending)</div>
          <div className="text-[22px] font-bold text-[#D99020] tabular-nums mt-1">
            {dailyIncompleteCount}
          </div>
        </Card>
        <button
          type="button"
          onClick={() => setSectionTab('absent')}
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[8px] border border-[#E7EBF2] bg-[#F8FAFC] p-0.5">
            <button
              type="button"
              onClick={() => setSectionTab('both')}
              className={`h-7 px-2.5 rounded-[6px] text-[12px] font-semibold cursor-pointer ${
                sectionTab === 'both' ? 'bg-white text-[#243B64] shadow-xs' : 'text-[#64748B]'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('sessions')}
              className={`h-7 px-2.5 rounded-[6px] text-[12px] font-semibold cursor-pointer ${
                sectionTab === 'sessions' ? 'bg-white text-[#243B64] shadow-xs' : 'text-[#64748B]'
              }`}
            >
              Recorded ({sessions.length})
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('absent')}
              className={`h-7 px-2.5 rounded-[6px] text-[12px] font-semibold cursor-pointer ${
                sectionTab === 'absent' ? 'bg-white text-[#D94848] shadow-xs' : 'text-[#64748B]'
              }`}
            >
              Absent ({absentList.length})
            </button>
          </div>

          <div className="inline-flex rounded-[8px] border border-[#E7EBF2] bg-[#F8FAFC] p-0.5">
            <button
              type="button"
              onClick={() => setDateScope('all')}
              className={`h-7 px-2.5 rounded-[6px] text-[12px] font-medium cursor-pointer ${
                dateScope === 'all' ? 'bg-white text-[#172033] shadow-xs' : 'text-[#64748B]'
              }`}
            >
              All Dates
            </button>
            <button
              type="button"
              onClick={() => setDateScope('selected')}
              className={`h-7 px-2.5 rounded-[6px] text-[12px] font-medium cursor-pointer ${
                dateScope === 'selected' ? 'bg-white text-[#172033] shadow-xs' : 'text-[#64748B]'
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
      {(sectionTab === 'both' || sectionTab === 'sessions') && (
        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E7EBF2] bg-[#F8FAFC] flex items-center justify-between">
            <div>
              <h2 className="text-[14px] font-semibold text-[#243B64]">
                Recorded Attendance Sessions{' '}
                {dateScope === 'selected' ? `(${date})` : '(Recent History)'}
              </h2>
              <p className="text-[12px] text-[#64748B]">
                Open any student&apos;s QR code directly from their row to scan EXIT or ENTRY.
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
                      canCorrect && canRoleTakeAttendanceForPerson(user?.role, s.personType).allowed;

                    return (
                      <tr key={s.attendanceId} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 font-medium whitespace-nowrap">{s.date}</td>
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
                                  openQrForPerson(s.personId, s.personName, s.personType)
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
                                onClick={() => {
                                  setEditTarget(s);
                                  setNewStatus(s.status);
                                  setReason(s.correctionReason || '');
                                }}
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                Correct
                              </Button>
                            ) : canCorrect && s.personType === 'TEACHER' ? (
                              <span className="text-[11px] text-[#94A3B8] italic">Super Admin only</span>
                            ) : null}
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
      {(sectionTab === 'both' || sectionTab === 'absent') && (
        <Card className="overflow-hidden" data-testid="attendance-absent-section">
          <div className="px-4 py-3 border-b border-[#F8C4C4] bg-[#FFF8F8] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <UserX className="h-4 w-4 text-[#D94848]" />
              <div>
                <h2 className="text-[14px] font-semibold text-[#9E2A2A]">
                  Absent List ({date})
                </h2>
                <p className="text-[12px] text-[#B94A48]">
                  Active students, teachers, and eligible staff with no attendance logged (or marked Absent) on {date}.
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
                    <th className="px-4 py-3">QR Code</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EBF2]">
                  {absentList.map((person) => (
                    <tr key={`${person.personType}-${person.personId}`} className="hover:bg-[#FFFDFD]">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#172033]">{person.fullName}</div>
                        <div className="font-mono text-[11px] text-[#4263EB]">{person.personId}</div>
                      </td>
                      <td className="px-4 py-3 text-[12px] text-[#64748B]">{person.personType}</td>
                      <td className="px-4 py-3 text-[12px] text-[#475569]">
                        {person.subtitle || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          status={person.markedAbsentExplicitly ? 'Absent (Marked)' : 'Absent'}
                          tone="danger"
                        />
                      </td>
                      <td className="px-4 py-3">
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
                                person.subtitle
                              )
                            }
                          >
                            <QrCode className="h-3.5 w-3.5" />
                            QR
                          </Button>
                        ) : (
                          <span className="text-[12px] text-[#94A3B8]">No token</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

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

      <QrIdCardModal
        open={Boolean(qrTarget)}
        onClose={() => setQrTarget(null)}
        personId={qrTarget?.personId || ''}
        personName={qrTarget?.personName || ''}
        personType={qrTarget?.personType || 'STUDENT'}
        subtitle={qrTarget?.subtitle}
        tokenValue={qrTarget?.tokenValue}
      />
    </div>
  );
}

export function DailyAttendancePage() {
  const { can } = useAuth();
  const [date, setDate] = useState(getDhakaDateString());
  const [qrTarget, setQrTarget] = useState<QrModalTarget | null>(null);
  const canRead = can('attendance.read');
  const query = useAttendanceData(date, canRead);

  const qrTokenByPersonId = useMemo(() => {
    const map = new Map<string, string>();
    for (const tk of query.data?.qrTokens || []) {
      if (tk.status === 'Active' && !map.has(tk.personId)) {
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
        personFilter: 'ALL',
      }),
    [
      date,
      query.data?.dailySessions,
      query.data?.students,
      query.data?.teachers,
      query.data?.staff,
      query.data?.qrTokens,
    ]
  );

  if (!canRead) return <AccessRestrictedPanel />;

  const sessions = query.data?.dailySessions || [];
  const present = sessions.filter((s) => s.status === 'Present').length;
  const incomplete = sessions.filter((s) => s.status === 'Incomplete Session').length;
  const late = sessions.filter((s) => s.status === 'Late').length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Daily Attendance Monitor"
        description="Real-time daily entry/exit status, QR access, and absent roster for Asia/Dhaka operational date."
        actions={
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-9 px-3 text-[13px] border border-[#E7EBF2] rounded-[8px] bg-white"
          />
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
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
          <div className="text-[22px] font-bold text-[#3978D6] tabular-nums mt-1">{late}</div>
        </Card>
        <Card className="p-4 border-[#F8C4C4]">
          <div className="text-[12px] text-[#9E2A2A]">Absent ({date})</div>
          <div className="text-[22px] font-bold text-[#D94848] tabular-nums mt-1">{absentList.length}</div>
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
                      <span className="font-mono text-[#4263EB] font-semibold mr-2">{s.personId}</span>
                      <span className="font-medium text-[#172033]">{s.personName}</span>
                    </td>
                    <td className="px-4 py-3">{s.personType}</td>
                    <td className="px-4 py-3 tabular-nums">{formatTimeDhaka(s.entryTimestamp)}</td>
                    <td className="px-4 py-3 tabular-nums">{formatTimeDhaka(s.exitTimestamp)}</td>
                    <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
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
                  <th className="px-4 py-3">QR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {absentList.map((a) => (
                  <tr key={`${a.personType}-${a.personId}`}>
                    <td className="px-4 py-3">
                      <span className="font-mono text-[#4263EB] font-semibold mr-2">{a.personId}</span>
                      <span className="font-medium text-[#172033]">{a.fullName}</span>
                    </td>
                    <td className="px-4 py-3 text-[12px] text-[#64748B]">{a.personType}</td>
                    <td className="px-4 py-3 text-[12px] text-[#475569]">{a.subtitle || '—'}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status="Absent" tone="danger" />
                    </td>
                    <td className="px-4 py-3">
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <QrIdCardModal
        open={Boolean(qrTarget)}
        onClose={() => setQrTarget(null)}
        personId={qrTarget?.personId || ''}
        personName={qrTarget?.personName || ''}
        personType={qrTarget?.personType || 'STUDENT'}
        subtitle={qrTarget?.subtitle}
        tokenValue={qrTarget?.tokenValue}
      />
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
