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
  ShieldAlert,
  Volume2,
  VolumeX,
  RefreshCw,
  Clock,
  Keyboard,
  Nfc,
  Smartphone,
  Wifi,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import type { AttendanceEvent, AttendanceSession, NfcCardBinding, QRToken, ScanMethod } from '../../types/mms';
import {
  NfcCompanionPairModal,
  type CompanionStatusPayload,
} from '../../components/ui/NfcCompanionPairModal';
import {
  getWebNfcSupportInfo,
  startContinuousWebNfcScanner,
} from '../../lib/nfcHelpers';
import {
  AccessRestrictedPanel,
  Button,
  EmptyState,
  LoadingSkeleton,
  PageHeader,
  selectClass,
} from '../../components/ui/primitives';
import { formatDateTimeDhaka, formatTimeDhaka } from '../../lib/utils';
import { getDhakaDateString } from '../../lib/businessRules';
import {
  canRoleTakeAttendanceForPerson,
  computeDailyAbsentList,
} from '../../lib/attendanceHelpers';

export interface ScannerAttendancePayload {
  date: string;
  dailySessions: AttendanceSession[];
  allSessions: AttendanceSession[];
  recentEvents: AttendanceEvent[];
  qrTokens: QRToken[];
  nfcCards?: NfcCardBinding[];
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

interface ScanVisualFeedback {
  status: 'idle' | 'scanning' | 'success' | 'error';
  mode?: 'ENTRY' | 'EXIT';
  personName?: string;
  personId?: string;
  personType?: string;
  message?: string;
  timestamp?: string;
  key?: number;
}

function playScanTone(kind: 'success' | 'error', enabled: boolean) {
  if (!enabled) return;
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
      osc.frequency.setValueAtTime(784, now);
      osc.frequency.setValueAtTime(1046.5, now + 0.085);
      gain.gain.setValueAtTime(0.075, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.25);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.setValueAtTime(175, now + 0.11);
      gain.gain.setValueAtTime(0.095, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.3);
    }
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 420);
  } catch {
    // Gracefully ignore audio errors in restricted or headless browsers
  }
}

function formatDhakaClock(date: Date): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Dhaka',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return date.toLocaleTimeString();
  }
}

export function QrScannerView() {
  const { user, can, notify } = useAuth();
  const queryClient = useQueryClient();
  const today = getDhakaDateString();

  // Explicit manual ENTRY / EXIT selector — NEVER auto-alternates (SRS §12.3)
  const [scanMode, setScanMode] = useState<'ENTRY' | 'EXIT'>('ENTRY');
  const [manualToken, setManualToken] = useState('');
  const [inputFocused, setInputFocused] = useState(false);
  const [autoSubmitQuickPick, setAutoSubmitQuickPick] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [streamFilter, setStreamFilter] = useState<'ALL' | 'ENTRY' | 'EXIT'>('ALL');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [qrLockedInCamera, setQrLockedInCamera] = useState(false);
  const [clockText, setClockText] = useState(() => formatDhakaClock(new Date()));
  const [scanFeedback, setScanFeedback] = useState<ScanVisualFeedback>({ status: 'idle' });
  const [pairModalOpen, setPairModalOpen] = useState(false);
  const [webNfcActive, setWebNfcActive] = useState(false);
  const [webNfcError, setWebNfcError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{
    ok: boolean;
    message: string;
    timestamp: string;
    mode: 'ENTRY' | 'EXIT';
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const tokenInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{ token: string; at: number } | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const lockTimerRef = useRef<number | null>(null);
  const nfcAbortRef = useRef<AbortController | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  const webNfcSupport = getWebNfcSupportInfo();

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    const id = window.setInterval(() => setClockText(formatDhakaClock(new Date())), 1000);
    return () => window.clearInterval(id);
  }, []);

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const canScan = can('attendance.scan');

  const companionStatusQuery = useQuery({
    queryKey: ['nfc-companion-status'],
    queryFn: async () => {
      const res = await apiRequest<CompanionStatusPayload>('/nfc/companion/status');
      return res.data || { online: false, activeDevices: [] };
    },
    enabled: canScan,
    refetchInterval: 6000,
  });

  const companionOnline = Boolean(companionStatusQuery.data?.online);

  const dataQuery = useQuery({
    queryKey: ['attendance', today],
    queryFn: async () => {
      const res = await apiRequest<ScannerAttendancePayload>(
        `/attendance?date=${encodeURIComponent(today)}`
      );
      return res.data!;
    },
    enabled: canScan || can('attendance.read'),
    refetchInterval: companionOnline ? 4000 : false,
  });

  const clearFeedbackTimer = () => {
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
  };

  type ScanSubmitPayload =
    | string
    | {
        tokenValue?: string;
        cardUid?: string;
        scanMethod?: ScanMethod;
        deviceReference?: string;
      };

  const scanMutation = useMutation({
    mutationFn: async (input: ScanSubmitPayload) => {
      clearFeedbackTimer();
      setScanFeedback({ status: 'scanning', mode: scanMode, key: Date.now() });
      const normalized =
        typeof input === 'string'
          ? {
              tokenValue: input,
              deviceReference: cameraActive ? 'Browser Camera Scanner' : 'Manual / USB Scanner',
            }
          : input;

      return apiRequest<{
        session: AttendanceSession;
        event: AttendanceEvent | null;
        duplicateIgnored?: boolean;
        resolvedEventType?: 'ENTRY' | 'EXIT';
        scanMethod?: ScanMethod;
      }>('/attendance/scan', {
        method: 'POST',
        body: {
          tokenValue: normalized.tokenValue,
          cardUid: normalized.cardUid,
          eventType: scanMode,
          scanMethod: normalized.scanMethod,
          deviceReference: normalized.deviceReference || 'Web Gate Terminal',
        },
      });
    },
    onSuccess: (res) => {
      const nowIso = new Date().toISOString();
      const effectiveMode = res.data?.resolvedEventType || scanMode;
      playScanTone('success', soundEnabledRef.current);
      setLastResult({
        ok: true,
        message: res.message,
        timestamp: nowIso,
        mode: effectiveMode,
      });
      setScanFeedback({
        status: 'success',
        mode: effectiveMode,
        personName: res.data?.session.personName,
        personId: res.data?.session.personId,
        personType: res.data?.session.personType,
        message: res.message,
        timestamp: nowIso,
        key: Date.now(),
      });
      clearFeedbackTimer();
      feedbackTimerRef.current = window.setTimeout(() => {
        setScanFeedback({ status: 'idle' });
      }, 2600);

      notify({
        variant: res.data?.duplicateIgnored ? 'info' : 'success',
        title: res.message,
      });
      setManualToken('');
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => {
      const nowIso = new Date().toISOString();
      playScanTone('error', soundEnabledRef.current);
      setLastResult({
        ok: false,
        message: err.message,
        timestamp: nowIso,
        mode: scanMode,
      });
      setScanFeedback({
        status: 'error',
        mode: scanMode,
        message: err.message,
        timestamp: nowIso,
        key: Date.now(),
      });
      clearFeedbackTimer();
      feedbackTimerRef.current = window.setTimeout(() => {
        setScanFeedback({ status: 'idle' });
      }, 3000);

      notify({ variant: 'error', title: 'Attendance scan rejected', description: err.message });
    },
  });

  const stopWebNfc = () => {
    nfcAbortRef.current?.abort();
    nfcAbortRef.current = null;
    setWebNfcActive(false);
  };

  const startWebNfc = async () => {
    setWebNfcError(null);
    stopWebNfc();
    const ctrl = new AbortController();
    nfcAbortRef.current = ctrl;
    try {
      await startContinuousWebNfcScanner({
        signal: ctrl.signal,
        onTagRead: ({ cardUid, tokenPayload }) => {
          const dedupeKey = cardUid || tokenPayload || '';
          const now = Date.now();
          const prev = lastScannedRef.current;
          if (!prev || prev.token !== dedupeKey || now - prev.at > 3500) {
            lastScannedRef.current = { token: dedupeKey, at: now };
            scanMutation.mutate({
              cardUid: cardUid || undefined,
              tokenValue: tokenPayload || undefined,
              scanMethod: 'NFC',
              deviceReference: 'Samsung S24 Web NFC',
            });
          }
        },
        onReadError: (msg) => {
          setWebNfcError(msg);
          playScanTone('error', soundEnabledRef.current);
        },
      });
      setWebNfcActive(true);
    } catch (err) {
      setWebNfcError(err instanceof Error ? err.message : 'Unable to start Web NFC reader.');
      setWebNfcActive(false);
    }
  };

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

  const startCamera = async (requestedFacing: 'environment' | 'user' = facingMode) => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Browser Camera API is unavailable on this device. Use a USB barcode scanner or manual token input below.'
      );
      return;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: requestedFacing },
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

  const handleFlipCamera = () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    if (cameraActive) {
      startCamera(nextFacing);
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
                  scanMode === 'ENTRY' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(99, 102, 241, 0.2)';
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
      stopWebNfc();
    };
  }, []);

  const personInfoMap = useMemo(() => {
    const map = new Map<string, { name: string; role: string }>();
    for (const s of dataQuery.data?.students || []) {
      map.set(s.studentId, { name: s.fullName, role: s.currentClass || 'Student' });
    }
    for (const t of dataQuery.data?.teachers || []) {
      map.set(t.teacherId, { name: t.fullName, role: t.specialization || 'Teacher' });
    }
    for (const st of dataQuery.data?.staff || []) {
      map.set(st.staffId, { name: st.fullName, role: st.designation || 'Staff' });
    }
    return map;
  }, [dataQuery.data?.students, dataQuery.data?.teachers, dataQuery.data?.staff]);

  const dailyMetrics = useMemo(() => {
    const sessions = dataQuery.data?.dailySessions || [];
    const inBuilding = sessions.filter((s) => s.status === 'Incomplete Session').length;
    const completed = sessions.filter((s) => s.status === 'Present').length;
    const absent = computeDailyAbsentList({
      date: today,
      dailySessions: sessions,
      students: dataQuery.data?.students || [],
      teachers: dataQuery.data?.teachers || [],
      staff: dataQuery.data?.staff || [],
      qrTokens: dataQuery.data?.qrTokens || [],
      personFilter: 'ALL',
    }).length;
    return {
      inBuilding,
      completed,
      totalScans: dataQuery.data?.recentEvents.length || 0,
      absent,
    };
  }, [
    today,
    dataQuery.data?.dailySessions,
    dataQuery.data?.students,
    dataQuery.data?.teachers,
    dataQuery.data?.staff,
    dataQuery.data?.qrTokens,
    dataQuery.data?.recentEvents.length,
  ]);

  if (!canScan) return <AccessRestrictedPanel />;

  const personLabel = (personId: string) => {
    const found = personInfoMap.get(personId);
    return found ? `${found.name} (${personId})` : personId;
  };

  // Non-Super Admin roles cannot scan teacher QR codes
  const quickFillTokens = (dataQuery.data?.qrTokens || []).filter((tk) =>
    canRoleTakeAttendanceForPerson(user?.role, tk.personType).allowed
  );

  const filteredEvents = (dataQuery.data?.recentEvents || [])
    .filter((ev) => streamFilter === 'ALL' || ev.eventType === streamFilter)
    .slice(0, 24);

  const isSuccess = scanFeedback.status === 'success';
  const isError = scanFeedback.status === 'error';
  const isScanning = scanFeedback.status === 'scanning';
  const isEntryMode = scanMode === 'ENTRY';

  const activeAccentText = isEntryMode ? 'text-[#15966A]' : 'text-[#4263EB]';
  const reticleBracketClass = isSuccess
    ? scanFeedback.mode === 'EXIT'
      ? 'border-[#818CF8]'
      : 'border-[#34D399]'
    : isError
      ? 'border-[#F87171]'
      : isEntryMode
        ? 'border-[#34D399]'
        : 'border-[#818CF8]';

  const reticleTransformClass = isScanning
    ? 'scale-[0.95]'
    : isSuccess
      ? 'scale-[1.04]'
      : qrLockedInCamera
        ? 'scale-[0.97]'
        : inputFocused
          ? 'scale-[0.98]'
          : 'animate-qr-reticle-breathe';

  const laserBarClass = isEntryMode
    ? 'bg-gradient-to-r from-transparent via-[#34D399] to-transparent'
    : 'bg-gradient-to-r from-transparent via-[#818CF8] to-transparent';

  const laserTrailClass = isEntryMode
    ? 'bg-gradient-to-b from-[#10B981]/25 via-[#10B981]/6 to-transparent'
    : 'bg-gradient-to-b from-[#6366F1]/25 via-[#6366F1]/6 to-transparent';

  const statusReadout = isScanning
    ? 'Verifying token'
    : isSuccess
      ? scanFeedback.mode === 'EXIT'
        ? 'Exit recorded'
        : 'Entry recorded'
      : isError
        ? 'Scan rejected'
        : qrLockedInCamera
          ? 'QR code detected'
          : cameraActive
            ? `Camera live · ${isEntryMode ? 'Entry' : 'Exit'}`
            : `Standby · ${isEntryMode ? 'Entry' : 'Exit'} mode`;

  return (
    <div className="space-y-5">
      <PageHeader
        title="QR & NFC Attendance Scanner"
        description="Unified gate terminal supporting Camera QR, MIFARE Classic 1K NFC cards (via Samsung S24 Companion or USB reader), and zero-conflict Entry/Exit sync."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPairModalOpen(true)}
              className={`h-9 ${
                companionOnline
                  ? 'border-[#15966A]/45 bg-[#F2FBF7] text-[#0E6245]'
                  : 'border-[#CBD5E1] text-[#243B64]'
              }`}
              data-testid="open-phone-nfc-companion-btn"
            >
              {companionOnline ? (
                <Wifi className="h-4 w-4 text-[#15966A]" />
              ) : (
                <Smartphone className="h-4 w-4 text-[#4263EB]" />
              )}
              <span>{companionOnline ? 'S24 NFC Live' : 'Pair Phone NFC'}</span>
            </Button>
            <div className="hidden sm:flex items-center gap-2 text-[13px] font-mono tabular-nums text-[#243B64] px-3 h-9 rounded-[8px] bg-white border border-[#E7EBF2]">
              <Clock className="h-3.5 w-3.5 text-[#64748B]" />
              <span>{clockText}</span>
              <span className="text-[#94A3B8]">·</span>
              <span className="text-[#64748B] font-sans text-[12px]">Dhaka</span>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSoundEnabled((prev) => !prev)}
              aria-label={soundEnabled ? 'Mute scanner sound' : 'Unmute scanner sound'}
              className="h-9"
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 text-[#243B64]" />
              ) : (
                <VolumeX className="h-4 w-4 text-[#94A3B8]" />
              )}
              <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
            </Button>
          </div>
        }
      />

      {/* Unified Operational Summary Strip (Single Elevation, Hairline Dividers, Tabular Numerals) */}
      <div className="bg-white rounded-[12px] border border-[#E7EBF2] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E7EBF2]">
        <div className="px-5 py-3.5">
          <div className="text-[12px] text-[#64748B]">In Building Now</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[22px] font-bold text-[#D99020] tabular-nums">
              {dailyMetrics.inBuilding}
            </span>
            <span className="text-[12px] text-[#94A3B8]">exit pending</span>
          </div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-[12px] text-[#64748B]">Completed Sessions</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[22px] font-bold text-[#15966A] tabular-nums">
              {dailyMetrics.completed}
            </span>
            <span className="text-[12px] text-[#94A3B8]">present today</span>
          </div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-[12px] text-[#64748B]">Total Gate Scans</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[22px] font-bold text-[#243B64] tabular-nums">
              {dailyMetrics.totalScans}
            </span>
            <span className="text-[12px] text-[#94A3B8]">{today}</span>
          </div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-[12px] text-[#64748B]">Absent / Not Scanned</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[22px] font-bold text-[#D94848] tabular-nums">
              {dailyMetrics.absent}
            </span>
            <span className="text-[12px] text-[#94A3B8]">active roster</span>
          </div>
        </div>
      </div>

      {/* Super Admin-Only Teacher Restriction Banner */}
      {!isSuperAdmin && (
        <div
          role="note"
          className="flex items-start gap-3 px-4 py-3 rounded-[10px] bg-[#FFF8EB] border border-[#F5D79E] text-[#8A5A0A] text-[13px]"
        >
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-[#D99020]" />
          <div>
            <span className="font-semibold">Teacher Attendance Restricted:</span> Only{' '}
            <span className="font-semibold">Super Administrator</span> can record or edit Teacher
            attendance. Student and Staff QR scanning is enabled for your account.
          </div>
        </div>
      )}

      {/* Main 2-Column Gate Terminal + Live Activity Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Precision Optical Scanner Terminal */}
        <section className="lg:col-span-7 bg-white rounded-[14px] border border-[#E7EBF2] overflow-hidden flex flex-col">
          {/* Terminal Top Bar: Sliding Mode Selector + Camera Hardware Actions */}
          <div className="bg-[#0B1220] px-4 sm:px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            {/* Sliding Animated Segmented Mode Control (Manual Control Only) */}
            <div
              role="group"
              aria-label="Attendance event mode"
              className="relative grid grid-cols-2 p-1 rounded-[10px] bg-white/[0.07] border border-white/10 w-full sm:w-[280px]"
            >
              <div
                aria-hidden="true"
                className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-[7px] transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  isEntryMode
                    ? 'translate-x-0 bg-[#15966A]'
                    : 'translate-x-full bg-[#4263EB]'
                }`}
              />
              <button
                type="button"
                onClick={() => setScanMode('ENTRY')}
                aria-pressed={isEntryMode}
                className={`relative z-10 h-10 px-3 rounded-[7px] text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${
                  isEntryMode ? 'text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                <LogIn className="h-4 w-4" />
                <span>Entry Mode</span>
              </button>
              <button
                type="button"
                onClick={() => setScanMode('EXIT')}
                aria-pressed={!isEntryMode}
                className={`relative z-10 h-10 px-3 rounded-[7px] text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${
                  !isEntryMode ? 'text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                <LogOut className="h-4 w-4" />
                <span>Exit Mode</span>
              </button>
            </div>

            {/* Camera & Direct Web NFC Controls */}
            <div className="flex items-center gap-2 ml-auto">
              {webNfcSupport.supported && (
                <button
                  type="button"
                  onClick={webNfcActive ? stopWebNfc : startWebNfc}
                  className={`h-10 px-3.5 rounded-[8px] text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    webNfcActive
                      ? 'bg-[#15966A] text-white border border-[#34D399]'
                      : 'bg-white/[0.08] hover:bg-white/[0.15] border border-white/12 text-slate-100'
                  }`}
                >
                  <Nfc className="h-4 w-4" />
                  <span>{webNfcActive ? 'NFC Tap Live' : 'Enable NFC'}</span>
                </button>
              )}
              {cameraActive && (
                <button
                  type="button"
                  onClick={handleFlipCamera}
                  aria-label="Switch camera lens"
                  className="h-10 px-3 rounded-[8px] bg-white/[0.08] hover:bg-white/[0.15] border border-white/12 text-slate-200 text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span className="hidden sm:inline">Flip</span>
                </button>
              )}
              {cameraActive ? (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="h-10 px-4 rounded-[8px] bg-[#D94848]/18 hover:bg-[#D94848]/28 border border-[#F87171]/35 text-[#FCA5A5] text-[13px] font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                >
                  <CameraOff className="h-4 w-4" />
                  <span>Stop Camera</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => startCamera(facingMode)}
                  className="h-10 px-4 rounded-[8px] bg-white text-[#0B1220] hover:bg-slate-100 text-[13px] font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                >
                  <Camera className="h-4 w-4" />
                  <span>Start Camera</span>
                </button>
              )}
            </div>
          </div>

          {/* Center Optical Viewfinder Stage */}
          <div
            className={`relative bg-[#0B1220] qr-optical-grid aspect-[16/10] min-h-[320px] flex items-center justify-center overflow-hidden transition-shadow duration-300 ${
              isSuccess
                ? scanFeedback.mode === 'EXIT'
                  ? 'shadow-[inset_0_0_0_2px_rgba(99,102,241,0.75)]'
                  : 'shadow-[inset_0_0_0_2px_rgba(16,185,129,0.75)]'
                : isError
                  ? 'shadow-[inset_0_0_0_2px_rgba(239,68,68,0.8)]'
                  : ''
            }`}
          >
            {/* Subtle Ambient Optical Glow matching active mode */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
                isError
                  ? 'bg-[radial-gradient(circle_at_center,rgba(239,68,68,0.16)_0%,transparent_68%)]'
                  : isEntryMode
                    ? 'bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.13)_0%,transparent_66%)]'
                    : 'bg-[radial-gradient(circle_at_center,rgba(99,102,241,0.15)_0%,transparent_66%)]'
              }`}
            />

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

            {/* Measured Top-Left Instrument Readout Scrim */}
            <div className="pointer-events-none absolute top-3.5 left-4 z-10 flex items-center gap-2 px-3 py-1.5 rounded-[8px] bg-[#0B1220]/82 backdrop-blur-sm border border-white/10 text-[12px] font-medium text-slate-100">
              {cameraActive && !isError && !isSuccess && (
                <Camera className={`h-3.5 w-3.5 ${isEntryMode ? 'text-[#34D399]' : 'text-[#818CF8]'}`} />
              )}
              <span>{statusReadout}</span>
            </div>

            {/* Top-Right Active Mode Hint */}
            <div className="pointer-events-none absolute top-3.5 right-4 z-10 text-[12px] font-mono text-slate-300/85 bg-[#0B1220]/75 px-2.5 py-1 rounded-[6px] border border-white/10">
              {isEntryMode ? 'GATE IN' : 'GATE OUT'}
            </div>

            {/* Precision Optical Reticle & Sweeping Laser Beam */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div
                className={`relative w-52 h-52 sm:w-60 sm:h-60 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${reticleTransformClass}`}
              >
                {/* 4 Precision Corner Brackets */}
                <span
                  className={`absolute top-0 left-0 w-8 h-8 border-t-[3px] border-l-[3px] rounded-tl-[8px] transition-colors duration-200 ${reticleBracketClass}`}
                />
                <span
                  className={`absolute top-0 right-0 w-8 h-8 border-t-[3px] border-r-[3px] rounded-tr-[8px] transition-colors duration-200 ${reticleBracketClass}`}
                />
                <span
                  className={`absolute bottom-0 left-0 w-8 h-8 border-b-[3px] border-l-[3px] rounded-bl-[8px] transition-colors duration-200 ${reticleBracketClass}`}
                />
                <span
                  className={`absolute bottom-0 right-0 w-8 h-8 border-b-[3px] border-r-[3px] rounded-br-[8px] transition-colors duration-200 ${reticleBracketClass}`}
                />

                {/* Subtle Center Hairline Optical Crosshair */}
                {scanFeedback.status === 'idle' && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 flex items-center justify-center opacity-20"
                  >
                    <div className="w-5 h-[1px] bg-white" />
                    <div className="absolute h-5 w-[1px] bg-white" />
                  </div>
                )}

                {/* Compositor-Only Sweeping Optical Scan Beam (Active Camera, Verifying, or Focused Input) */}
                {(cameraActive || isScanning || inputFocused) && !isSuccess && !isError && (
                  <div className="absolute inset-x-2.5 top-2 bottom-2 overflow-hidden">
                    <div className="animate-qr-sweep">
                      <div className={`h-[2px] w-full rounded-full ${laserBarClass}`} />
                      <div className={`h-10 w-full ${laserTrailClass}`} />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Interactive Standby Callout inside Optical Reticle */}
            {!cameraActive && scanFeedback.status === 'idle' && (
              <div className="relative z-10 text-center px-6 py-4 max-w-xs">
                <button
                  type="button"
                  onClick={() => startCamera(facingMode)}
                  className="group mx-auto mb-3 h-14 w-14 rounded-[14px] bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 flex items-center justify-center text-white transition-transform duration-200 hover:scale-105 active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                  aria-label="Activate camera QR scanner"
                >
                  <QrCode
                    className={`h-7 w-7 transition-colors ${
                      isEntryMode
                        ? 'text-[#34D399] group-hover:text-[#6EE7B7]'
                        : 'text-[#818CF8] group-hover:text-[#A5B4FC]'
                    }`}
                  />
                </button>
                <p className="text-[14px] font-semibold text-white">
                  Ready for {isEntryMode ? 'Entry' : 'Exit'} QR Scan
                </p>
                <p className="text-[12px] text-slate-300/80 mt-1 leading-relaxed">
                  Click the viewfinder to start the camera, or scan directly with a USB reader below.
                </p>
              </div>
            )}

            {/* Animated Interactive Detection Overlay (Camera + Manual + USB) */}
            {scanFeedback.status !== 'idle' && (
              <div
                key={scanFeedback.key}
                data-testid="qr-scan-feedback-overlay"
                data-scan-state={scanFeedback.status}
                className={`absolute inset-0 z-20 flex items-center justify-center p-5 backdrop-blur-[3px] transition-colors ${
                  isSuccess
                    ? scanFeedback.mode === 'EXIT'
                      ? 'bg-[#1E1B4B]/80'
                      : 'bg-[#064E3B]/80'
                    : isError
                      ? 'bg-[#7F1D1D]/82'
                      : 'bg-[#0B1220]/76'
                }`}
              >
                {isScanning && (
                  <div className="flex flex-col items-center gap-3.5 text-white animate-qr-pop-in">
                    <div className="relative flex items-center justify-center">
                      <span
                        className={`absolute h-20 w-20 rounded-full border-2 animate-qr-pulse-ring ${
                          isEntryMode ? 'border-[#34D399]' : 'border-[#818CF8]'
                        }`}
                      />
                      <svg className="h-14 w-14 animate-spin" viewBox="0 0 56 56" fill="none">
                        <circle
                          cx="28"
                          cy="28"
                          r="24"
                          stroke="rgba(255,255,255,0.18)"
                          strokeWidth="3"
                        />
                        <path
                          d="M28 4 A24 24 0 0 1 52 28"
                          stroke={isEntryMode ? '#34D399' : '#818CF8'}
                          strokeWidth="3.5"
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>
                    <div className="text-[14px] font-semibold tracking-wide">
                      Verifying institutional QR token...
                    </div>
                  </div>
                )}

                {isSuccess && (
                  <div className="relative flex flex-col items-center text-center max-w-sm w-full animate-qr-pop-in">
                    <div className="relative flex items-center justify-center mb-3.5">
                      <span
                        className={`absolute h-20 w-20 rounded-full border-[3px] animate-qr-pulse-ring ${
                          scanFeedback.mode === 'EXIT' ? 'border-[#818CF8]' : 'border-[#34D399]'
                        }`}
                      />
                      <span
                        className={`absolute h-20 w-20 rounded-full border-2 animate-qr-pulse-ring-delayed ${
                          scanFeedback.mode === 'EXIT' ? 'border-[#A5B4FC]' : 'border-[#6EE7B7]'
                        }`}
                      />
                      <div
                        className={`h-16 w-16 rounded-full flex items-center justify-center shadow-lg ${
                          scanFeedback.mode === 'EXIT'
                            ? 'bg-[#4263EB] text-white'
                            : 'bg-[#15966A] text-white'
                        }`}
                      >
                        <svg className="h-9 w-9" viewBox="0 0 36 36" fill="none">
                          <path
                            d="M9 18.5L15.2 24.5L27 12"
                            stroke="currentColor"
                            strokeWidth="3.4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="animate-qr-stroke-draw"
                          />
                        </svg>
                      </div>
                    </div>

                    <div className="bg-white text-[#172033] rounded-[12px] shadow-xl overflow-hidden w-full">
                      <div className="px-5 py-4">
                        <div
                          className={`text-[12px] font-bold tracking-[0.06em] uppercase ${
                            scanFeedback.mode === 'EXIT' ? 'text-[#4263EB]' : 'text-[#15966A]'
                          }`}
                        >
                          {scanFeedback.mode === 'EXIT' ? 'Exit Recorded' : 'Entry Recorded'}
                        </div>
                        {scanFeedback.personName && (
                          <div className="text-[18px] font-bold text-[#172033] mt-1 leading-snug">
                            {scanFeedback.personName}
                          </div>
                        )}
                        <div className="mt-1 flex items-center justify-center gap-2 text-[12px] text-[#64748B]">
                          <span className="font-mono font-semibold text-[#243B64]">
                            {scanFeedback.personId || ''}
                          </span>
                          {scanFeedback.personType && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{scanFeedback.personType}</span>
                            </>
                          )}
                          {scanFeedback.timestamp && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {formatTimeDhaka(scanFeedback.timestamp)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="h-1 w-full bg-[#EEF2F7]">
                        <div
                          className={`h-full w-full animate-qr-countdown-success ${
                            scanFeedback.mode === 'EXIT' ? 'bg-[#4263EB]' : 'bg-[#15966A]'
                          }`}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {isError && (
                  <div className="relative flex flex-col items-center text-center max-w-sm w-full animate-qr-shake">
                    <div className="h-16 w-16 rounded-full bg-[#D94848] text-white flex items-center justify-center shadow-lg mb-3.5">
                      <svg className="h-8 w-8" viewBox="0 0 36 36" fill="none">
                        <path
                          d="M11 11L25 25M25 11L11 25"
                          stroke="currentColor"
                          strokeWidth="3.4"
                          strokeLinecap="round"
                          className="animate-qr-stroke-draw"
                        />
                      </svg>
                    </div>
                    <div className="bg-white text-[#172033] rounded-[12px] shadow-xl overflow-hidden w-full">
                      <div className="px-5 py-4">
                        <div className="text-[12px] font-bold tracking-[0.06em] uppercase text-[#D94848]">
                          Scan Rejected
                        </div>
                        <div className="text-[13px] font-semibold text-[#9E2A2A] mt-1.5 leading-snug">
                          {scanFeedback.message}
                        </div>
                      </div>
                      <div className="h-1 w-full bg-[#FDE8E8]">
                        <div className="h-full w-full bg-[#D94848] animate-qr-countdown-error" />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {(cameraError || webNfcError) && (
            <div className="px-5 py-2.5 bg-[#FFF0F0] border-t border-[#F8C4C4] text-[12px] text-[#9E2A2A]">
              {cameraError || webNfcError}
            </div>
          )}

          {/* Bottom Integrated Input & Quick-Scan Dock */}
          <div className="p-5 space-y-4 border-t border-[#E7EBF2] bg-white flex-1 flex flex-col justify-between">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (manualToken.trim()) scanMutation.mutate(manualToken.trim());
              }}
              className="space-y-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="qr-manual-token-input"
                    className="text-[13px] font-semibold text-[#172033] flex items-center gap-1.5"
                  >
                    <Keyboard className="h-4 w-4 text-[#64748B]" />
                    <span>USB Barcode / RFID Reader / Manual Token</span>
                  </label>
                  <span className={`text-[12px] font-semibold ${activeAccentText}`}>
                    Mode: {scanMode}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <input
                      id="qr-manual-token-input"
                      ref={tokenInputRef}
                      value={manualToken}
                      onFocus={() => setInputFocused(true)}
                      onBlur={() => setInputFocused(false)}
                      onChange={(e) => setManualToken(e.target.value)}
                      className={`w-full h-11 pl-3.5 pr-9 rounded-[9px] border bg-[#F8FAFC] focus:bg-white font-mono text-[13px] text-[#172033] placeholder:text-[#94A3B8] transition-colors focus:outline-none focus:ring-2 ${
                        isEntryMode
                          ? 'border-[#CBD5E1] focus:border-[#15966A] focus:ring-[#15966A]/20'
                          : 'border-[#CBD5E1] focus:border-[#4263EB] focus:ring-[#4263EB]/20'
                      }`}
                      placeholder="Scan QR token or NFC card UID (e.g. 04:A1:2B:3C)..."
                    />
                    {manualToken && (
                      <button
                        type="button"
                        onClick={() => {
                          setManualToken('');
                          tokenInputRef.current?.focus();
                        }}
                        aria-label="Clear token input"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 h-6 w-6 rounded-md text-[#94A3B8] hover:text-[#475569] hover:bg-[#E2E8F0]/60 flex items-center justify-center cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={scanMutation.isPending || !manualToken.trim()}
                    className={`h-11 px-5 rounded-[9px] text-[14px] font-semibold text-white inline-flex items-center justify-center gap-2 transition-all duration-150 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                      isEntryMode
                        ? 'bg-[#15966A] hover:bg-[#117D58] focus-visible:ring-[#15966A]'
                        : 'bg-[#4263EB] hover:bg-[#3451C7] focus-visible:ring-[#4263EB]'
                    }`}
                  >
                    {isEntryMode ? <LogIn className="h-4 w-4" /> : <LogOut className="h-4 w-4" />}
                    <span>Record {scanMode}</span>
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-[#F1F5F9] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="qr-quick-fill-select"
                    className="text-[12px] font-medium text-[#64748B]"
                  >
                    Quick-Fill Active Institutional QR Token
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[12px] text-[#64748B] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoSubmitQuickPick}
                      onChange={(e) => setAutoSubmitQuickPick(e.target.checked)}
                      className="rounded border-[#CBD5E1] text-[#4263EB] focus:ring-[#4263EB]"
                    />
                    <span>Auto-scan on select</span>
                  </label>
                </div>

                <select
                  id="qr-quick-fill-select"
                  value=""
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    if (autoSubmitQuickPick) {
                      scanMutation.mutate(val);
                    } else {
                      setManualToken(val);
                      tokenInputRef.current?.focus();
                    }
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

            {/* Persistent Last Scan Result Strip */}
            {lastResult && (
              <div
                role="status"
                className={`mt-1 pt-3.5 border-t border-[#E7EBF2] flex items-start gap-2.5 text-[13px] ${
                  lastResult.ok ? 'text-[#0E6245]' : 'text-[#9E2A2A]'
                }`}
              >
                {lastResult.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#15966A]" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#D94848]" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-semibold leading-snug">{lastResult.message}</div>
                  <div className="text-[11px] text-[#64748B] mt-0.5 tabular-nums">
                    {formatDateTimeDhaka(lastResult.timestamp)} · Asia/Dhaka
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right: Live Gate Activity Stream */}
        <section className="lg:col-span-5 bg-white rounded-[14px] border border-[#E7EBF2] flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E7EBF2] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold text-[#243B64]">Gate Activity Stream</h2>
              <div className="text-[12px] text-[#64748B] mt-0.5 flex items-center gap-1.5 tabular-nums">
                <span>{today}</span>
                <span aria-hidden="true">·</span>
                <span>{dataQuery.data?.recentEvents.length || 0} events</span>
              </div>
            </div>

            {/* Interactive Stream Filter */}
            <div className="inline-flex p-0.5 rounded-[8px] bg-[#F1F5F9] border border-[#E7EBF2]">
              {(['ALL', 'ENTRY', 'EXIT'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStreamFilter(tab)}
                  className={`h-8 px-2.5 rounded-[6px] text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    streamFilter === tab
                      ? 'bg-white text-[#172033] shadow-xs'
                      : 'text-[#64748B] hover:text-[#172033]'
                  }`}
                >
                  {tab === 'ALL' ? 'All' : tab === 'ENTRY' ? 'Entry' : 'Exit'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto max-h-[590px]">
            {dataQuery.isLoading ? (
              <div className="p-5">
                <LoadingSkeleton rows={6} />
              </div>
            ) : filteredEvents.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title={
                    streamFilter === 'ALL'
                      ? 'No gate scans recorded yet today'
                      : `No ${streamFilter.toLowerCase()} scans yet today`
                  }
                  description="Completed QR scans appear here immediately in chronological order."
                />
              </div>
            ) : (
              <div className="divide-y divide-[#F1F5F9]">
                {filteredEvents.map((ev, index) => {
                  const isEntryEv = ev.eventType === 'ENTRY';
                  const info = personInfoMap.get(ev.personId);
                  return (
                    <div
                      key={ev.attendanceEventId}
                      className={`px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors ${
                        index === 0 ? 'animate-gate-row-in' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`h-9 w-9 rounded-[9px] flex items-center justify-center shrink-0 ${
                            isEntryEv
                              ? 'bg-[#EAF8F1] text-[#15966A]'
                              : 'bg-[#EEF2FF] text-[#4263EB]'
                          }`}
                        >
                          {isEntryEv ? (
                            <LogIn className="h-4 w-4" />
                          ) : (
                            <LogOut className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[13px] font-semibold text-[#172033] truncate">
                              {info?.name || ev.personId}
                            </span>
                            <span
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                                ev.scanMethod === 'NFC'
                                  ? 'bg-[#EEF2FF] text-[#4263EB] border border-[#C7D2FE]'
                                  : 'bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0]'
                              }`}
                            >
                              {ev.scanMethod === 'NFC' ? 'NFC' : 'QR'}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#64748B] flex items-center gap-1.5 truncate mt-0.5">
                            <span className="font-mono text-[#4263EB] font-medium">
                              {ev.personId}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{ev.personType}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{ev.deviceReference}</span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-[12px] font-semibold ${
                            isEntryEv ? 'text-[#15966A]' : 'text-[#4263EB]'
                          }`}
                        >
                          {isEntryEv ? 'Entry' : 'Exit'}
                        </div>
                        <div className="text-[11px] text-[#64748B] mt-0.5 tabular-nums font-mono">
                          {formatTimeDhaka(ev.eventTimestamp)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      <NfcCompanionPairModal
        open={pairModalOpen}
        onClose={() => setPairModalOpen(false)}
        companionStatus={companionStatusQuery.data}
      />
    </div>
  );
}
