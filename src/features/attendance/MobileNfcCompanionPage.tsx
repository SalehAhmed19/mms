import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Camera,
  CameraOff,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Loader2,
  LogIn,
  LogOut,
  Nfc,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import { apiRequest, ApiClientError } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import {
  getWebNfcSupportInfo,
  startContinuousWebNfcScanner,
  writeAndRegisterMifareCard,
  type RequestedScanMode,
} from '../../lib/nfcHelpers';
import { formatTimeDhaka } from '../../lib/utils';
import type { AttendanceEvent, AttendanceSession, NfcPairingRequest, ScanMethod } from '../../types/mms';

interface ScanHistoryEntry {
  id: string;
  ok: boolean;
  duplicateIgnored?: boolean;
  personName?: string;
  personId?: string;
  eventType?: 'ENTRY' | 'EXIT';
  scanMethod: ScanMethod;
  message: string;
  timestamp: string;
}

function playCompanionTone(kind: 'alert' | 'success' | 'info' | 'error', enabled: boolean) {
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

    if (kind === 'alert') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.setValueAtTime(880, now + 0.1);
      osc.frequency.setValueAtTime(1174.66, now + 0.2);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.start(now);
      osc.stop(now + 0.38);
    } else if (kind === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(784, now);
      osc.frequency.setValueAtTime(1046.5, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.25);
    } else if (kind === 'info') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.18);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.setValueAtTime(175, now + 0.11);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.3);
    }
    window.setTimeout(() => ctx.close().catch(() => {}), 450);
  } catch {
    // Ignore restricted audio environments
  }
}

function vibratePattern(pattern: number | number[]) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported devices
  }
}

function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Mobile Companion';
  const ua = navigator.userAgent || '';
  if (/SM-S92/i.test(ua)) return 'Samsung Galaxy S24 (Chrome)';
  if (/Samsung|SM-/i.test(ua)) return 'Samsung Galaxy (Chrome)';
  if (/Android/i.test(ua)) return 'Android Chrome NFC';
  return 'Companion Terminal';
}

function extractBridgeTokenFromHash(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash || '';
  const match = /(?:^#|&)bridge=([^&]+)/.exec(hash);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function MobileNfcCompanionPage() {
  const { user, loading: authLoading } = useAuth();

  // Extract scoped bridge token strictly into React memory and immediately strip from URL fragment
  const [bridgeToken, setBridgeToken] = useState<string | null>(() => extractBridgeTokenFromHash());
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash.includes('bridge=')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const [bridgeVerified, setBridgeVerified] = useState<boolean>(false);
  const [bridgeError, setBridgeError] = useState<string | null>(null);
  const [operatorLabel, setOperatorLabel] = useState<string>('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  // Incoming PC -> Phone Registration Pairing State
  const [pendingRequest, setPendingRequest] = useState<NfcPairingRequest | null>(null);
  const [pairingPhase, setPairingPhase] = useState<string>('');
  const [pairingBusy, setPairingBusy] = useState(false);
  const [pairingFeedback, setPairingFeedback] = useState<{
    kind: 'success' | 'error' | 'conflict';
    text: string;
    pendingUid?: string;
    pendingWriteVerified?: boolean;
  } | null>(null);
  const [manualPairingUid, setManualPairingUid] = useState('');
  const [showManualPairingUid, setShowManualPairingUid] = useState(false);

  // Attendance Reader Mode (NFC + Camera QR unified!)
  const [captureTab, setCaptureTab] = useState<'NFC' | 'QR'>('NFC');
  const [scanMode, setScanMode] = useState<RequestedScanMode>('AUTO');
  const [nfcListening, setNfcListening] = useState(false);
  const [nfcReaderError, setNfcReaderError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [manualScanInput, setManualScanInput] = useState('');
  const [lastScan, setLastScan] = useState<ScanHistoryEntry | null>(null);
  const [recentScans, setRecentScans] = useState<ScanHistoryEntry[]>([]);
  const [guideOpen, setGuideOpen] = useState(false);

  const nfcAbortRef = useRef<AbortController | null>(null);
  const pairingAbortRef = useRef<AbortController | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ key: string; at: number } | null>(null);
  const lastAlertedPairingIdRef = useRef<string | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  const scanModeRef = useRef(scanMode);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    scanModeRef.current = scanMode;
  }, [scanMode]);

  const webNfcSupport = getWebNfcSupportInfo();
  const deviceLabel = detectDeviceLabel();
  const hasSessionAuth = Boolean(user && user.role !== 'STUDENT' && user.permissions.includes('attendance.scan'));
  const canOperate = Boolean(bridgeToken || hasSessionAuth);

  // Heartbeat loop: tells PC that Samsung S24 Companion is LIVE
  useEffect(() => {
    if (!canOperate) return;
    let active = true;

    const sendHeartbeat = async () => {
      try {
        const res = await apiRequest<{
          online: boolean;
          operatorName?: string;
          operatorRole?: string;
        }>('/nfc/companion/heartbeat', {
          method: 'POST',
          body: {
            deviceLabel,
            webNfcReady: webNfcSupport.supported,
          },
          nfcBridgeToken: bridgeToken,
        });
        if (!active) return;
        setBridgeVerified(true);
        setBridgeError(null);
        if (res.data?.operatorName) {
          setOperatorLabel(`${res.data.operatorName} (${res.data.operatorRole || ''})`);
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
          setBridgeVerified(false);
          setBridgeError(
            bridgeToken
              ? 'This Companion Bridge QR session expired or is invalid. Scan a fresh "Pair Phone" QR code from your PC.'
              : 'Your account does not have attendance scanning permission.'
          );
        }
      }
    };

    sendHeartbeat();
    const timer = window.setInterval(sendHeartbeat, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [canOperate, bridgeToken, deviceLabel, webNfcSupport.supported]);

  // Poll pending PC -> Phone registration requests every 1.5s
  useEffect(() => {
    if (!canOperate || bridgeError) return;
    let active = true;

    const pollPending = async () => {
      try {
        const res = await apiRequest<{
          activeRequest: NfcPairingRequest | null;
        }>('/nfc/pairing/pending', {
          nfcBridgeToken: bridgeToken,
        });
        if (!active) return;
        const incoming = res.data?.activeRequest || null;
        setPendingRequest(incoming);

        if (incoming && incoming.pairingId !== lastAlertedPairingIdRef.current) {
          lastAlertedPairingIdRef.current = incoming.pairingId;
          setPairingFeedback(null);
          playCompanionTone('alert', soundEnabledRef.current);
          vibratePattern([140, 70, 140]);

          if (
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted'
          ) {
            try {
              new Notification('Mentorium NFC Card Registration', {
                body: `Tap MIFARE 1K card for ${incoming.personName} (${incoming.personId})`,
              });
            } catch {
              // Ignore notification errors in restricted contexts
            }
          }
        }
      } catch {
        // Ignore transient poll glitches
      }
    };

    pollPending();
    const timer = window.setInterval(pollPending, 1500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [canOperate, bridgeToken, bridgeError]);

  const requestNotificationPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
    } catch {
      // ignore
    }
  };

  // Stop continuous attendance NFC reader cleanly before writing a new card (prevents Android NFC lock clash!)
  const stopAttendanceNfc = () => {
    nfcAbortRef.current?.abort();
    nfcAbortRef.current = null;
    setNfcListening(false);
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
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopAttendanceNfc();
      stopCamera();
      pairingAbortRef.current?.abort();
    };
  }, []);

  const submitAttendanceScan = async (params: {
    cardUid?: string;
    tokenValue?: string;
    scanMethod: ScanMethod;
    deviceReference: string;
  }) => {
    setScanBusy(true);
    try {
      const res = await apiRequest<{
        session: AttendanceSession;
        event: AttendanceEvent | null;
        duplicateIgnored?: boolean;
        resolvedEventType?: 'ENTRY' | 'EXIT';
        scanMethod?: ScanMethod;
      }>('/attendance/scan', {
        method: 'POST',
        body: {
          cardUid: params.cardUid,
          tokenValue: params.tokenValue,
          eventType: scanModeRef.current,
          scanMethod: params.scanMethod,
          deviceReference: params.deviceReference,
        },
        nfcBridgeToken: bridgeToken,
      });

      const dup = Boolean(res.data?.duplicateIgnored);
      playCompanionTone(dup ? 'info' : 'success', soundEnabledRef.current);
      vibratePattern(dup ? 40 : [80, 40, 80]);

      const entry: ScanHistoryEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ok: true,
        duplicateIgnored: dup,
        personName: res.data?.session.personName,
        personId: res.data?.session.personId,
        eventType: res.data?.resolvedEventType,
        scanMethod: res.data?.scanMethod || params.scanMethod,
        message: res.message,
        timestamp: new Date().toISOString(),
      };
      setLastScan(entry);
      setRecentScans((prev) => [entry, ...prev].slice(0, 12));
    } catch (err) {
      playCompanionTone('error', soundEnabledRef.current);
      vibratePattern([180, 60, 180]);
      const msg = err instanceof Error ? err.message : 'Attendance scan failed.';
      const entry: ScanHistoryEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ok: false,
        scanMethod: params.scanMethod,
        message: msg,
        timestamp: new Date().toISOString(),
      };
      setLastScan(entry);
      setRecentScans((prev) => [entry, ...prev].slice(0, 12));
    } finally {
      setScanBusy(false);
    }
  };

  const startAttendanceNfc = async () => {
    setNfcReaderError(null);
    stopAttendanceNfc();
    const ctrl = new AbortController();
    nfcAbortRef.current = ctrl;
    try {
      await startContinuousWebNfcScanner({
        signal: ctrl.signal,
        onTagRead: ({ cardUid, tokenPayload }) => {
          const key = cardUid || tokenPayload || '';
          const now = Date.now();
          const prev = lastTapRef.current;
          // 3.5-second client debounce so holding the card on the S24 coil never fires twice
          if (prev && prev.key === key && now - prev.at < 3500) return;
          lastTapRef.current = { key, at: now };

          submitAttendanceScan({
            cardUid: cardUid || undefined,
            tokenValue: tokenPayload || undefined,
            scanMethod: 'NFC',
            deviceReference: deviceLabel,
          });
        },
        onReadError: (msg) => {
          setNfcReaderError(msg);
          playCompanionTone('error', soundEnabledRef.current);
          vibratePattern(160);
        },
      });
      setNfcListening(true);
    } catch (err) {
      setNfcReaderError(err instanceof Error ? err.message : 'Unable to start Web NFC reader.');
      setNfcListening(false);
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API is unavailable on this browser.');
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
      setCameraError(err instanceof Error ? err.message : 'Unable to access rear camera.');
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
            const prev = lastTapRef.current;
            if (!prev || prev.key !== decoded.data || now - prev.at > 3500) {
              lastTapRef.current = { key: decoded.data, at: now };
              submitAttendanceScan({
                tokenValue: decoded.data,
                scanMethod: 'QR',
                deviceReference: `${deviceLabel} QR`,
              });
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
  }, [cameraActive, deviceLabel]);

  // Complete an incoming PC -> Phone NFC card registration request
  const completePairingWithServer = async (params: {
    pairingId: string;
    cardUid: string;
    writeVerified: boolean;
    forceReassign?: boolean;
    note?: string;
  }) => {
    setPairingBusy(true);
    try {
      const res = await apiRequest<{
        pairing: NfcPairingRequest;
      }>(`/nfc/pairing/${encodeURIComponent(params.pairingId)}/complete`, {
        method: 'POST',
        body: {
          cardUid: params.cardUid,
          cardType: 'MIFARE_CLASSIC_1K',
          writeVerified: params.writeVerified,
          forceReassign: params.forceReassign,
          note: params.note,
        },
        nfcBridgeToken: bridgeToken,
      });
      playCompanionTone('success', soundEnabledRef.current);
      vibratePattern([100, 50, 100]);
      setPairingFeedback({
        kind: 'success',
        text: res.message,
      });
      setManualPairingUid('');
      setShowManualPairingUid(false);
      setPendingRequest(null);
    } catch (err) {
      playCompanionTone('error', soundEnabledRef.current);
      vibratePattern(200);
      if (err instanceof ApiClientError && err.status === 409 && err.code === 'CONFLICT_ERROR') {
        setPairingFeedback({
          kind: 'conflict',
          text: err.message,
          pendingUid: params.cardUid,
          pendingWriteVerified: params.writeVerified,
        });
      } else {
        setPairingFeedback({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Unable to register card.',
        });
      }
    } finally {
      setPairingBusy(false);
      setPairingPhase('');
    }
  };

  const handleTapToRegisterPending = async () => {
    if (!pendingRequest) return;
    stopAttendanceNfc();
    pairingAbortRef.current?.abort();
    const ctrl = new AbortController();
    pairingAbortRef.current = ctrl;
    setPairingBusy(true);
    setPairingFeedback(null);
    setPairingPhase('Hold MIFARE Classic 1K card flat against back of Samsung S24...');

    try {
      const result = await writeAndRegisterMifareCard({
        tokenValue: pendingRequest.tokenValue,
        signal: ctrl.signal,
        onPhase: (phase) => {
          if (phase === 'WRITING') setPairingPhase('Writing opaque token onto MIFARE Classic 1K...');
          else if (phase === 'READING_UID') setPairingPhase('Verifying hardware UID...');
          else if (phase === 'FALLBACK_UID_ONLY') setPairingPhase('Card is read-only — linking by hardware UID...');
        },
      });
      await completePairingWithServer({
        pairingId: pendingRequest.pairingId,
        cardUid: result.cardUid,
        writeVerified: result.writeVerified,
        note: result.note,
      });
    } catch (err) {
      playCompanionTone('error', soundEnabledRef.current);
      setPairingFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'NFC registration failed.',
      });
      setPairingBusy(false);
      setPairingPhase('');
    }
  };

  const handleCancelPending = async () => {
    if (!pendingRequest) return;
    pairingAbortRef.current?.abort();
    try {
      await apiRequest(`/nfc/pairing/${encodeURIComponent(pendingRequest.pairingId)}/cancel`, {
        method: 'POST',
        nfcBridgeToken: bridgeToken,
      });
    } catch {
      // ignore
    } finally {
      setPendingRequest(null);
      setPairingBusy(false);
      setPairingPhase('');
    }
  };

  if (authLoading && !bridgeToken) {
    return (
      <div className="min-h-screen bg-[#0B1220] text-white flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-slate-300 text-[14px]">
          <Loader2 className="h-5 w-5 animate-spin text-[#34D399]" />
          <span>Connecting to Mentorium NFC Hub...</span>
        </div>
      </div>
    );
  }

  if (!canOperate || bridgeError) {
    return (
      <div className="min-h-screen bg-[#0B1220] text-white flex items-center justify-center p-5">
        <div className="w-full max-w-md rounded-[16px] bg-[#111B2E] border border-white/10 p-6 space-y-4 text-center">
          <div className="h-14 w-14 rounded-[14px] bg-[#4263EB]/20 border border-[#818CF8]/30 text-[#A5B4FC] flex items-center justify-center mx-auto">
            <Smartphone className="h-7 w-7" />
          </div>
          <div>
            <h1 className="text-[18px] font-bold text-white">Samsung S24 NFC Companion</h1>
            <p className="text-[13px] text-slate-300 mt-1.5 leading-relaxed">
              {bridgeError ||
                'To connect your phone, click "Pair Phone NFC" on your PC Scanner or inside any student QR modal and scan the QR code with your Samsung S24.'}
            </p>
          </div>
          <div className="pt-2 flex flex-col gap-2">
            <Link
              to="/mms-administration/attendance/scanner"
              className="h-11 rounded-[10px] bg-[#4263EB] hover:bg-[#3451C7] text-white text-[14px] font-semibold flex items-center justify-center gap-2"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Sign in to MMS Administration</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B1220] text-white pb-10">
      {/* Top Sticky Status Header */}
      <header className="sticky top-0 z-30 bg-[#0B1220]/95 backdrop-blur-md border-b border-white/10 px-4 py-3">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-[10px] bg-[#15966A]/20 border border-[#34D399]/35 text-[#34D399] flex items-center justify-center shrink-0">
              <Nfc className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-bold text-white truncate">
                Mentorium NFC Companion
              </div>
              <div className="text-[11px] text-slate-400 flex items-center gap-1.5 truncate">
                <Wifi className={`h-3 w-3 shrink-0 ${bridgeVerified ? 'text-[#34D399]' : 'text-amber-400'}`} />
                <span className="truncate">
                  {bridgeVerified ? `Connected · ${operatorLabel || deviceLabel}` : 'Connecting...'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {notifPermission === 'default' && (
              <button
                type="button"
                onClick={requestNotificationPermission}
                className="h-9 px-2.5 rounded-[9px] bg-white/[0.08] hover:bg-white/[0.14] border border-white/12 text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                title="Enable registration alerts"
              >
                <Bell className="h-3.5 w-3.5 text-[#34D399]" />
                <span>Alerts</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              className="h-9 w-9 rounded-[9px] bg-white/[0.08] hover:bg-white/[0.14] border border-white/12 flex items-center justify-center text-slate-200 cursor-pointer"
              aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-slate-400" />}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 pt-4 space-y-4">
        {/* Hardware Readiness Strip */}
        <div
          className={`rounded-[12px] px-3.5 py-2.5 border text-[12px] flex items-center justify-between gap-2 ${
            webNfcSupport.supported
              ? 'bg-[#064E3B]/50 border-[#10B981]/35 text-[#A7F3D0]'
              : 'bg-amber-950/50 border-amber-500/35 text-amber-200'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0">
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
            <span className="leading-snug">
              {webNfcSupport.supported
                ? 'Web NFC Ready · MIFARE Classic 1K Supported'
                : webNfcSupport.reason}
            </span>
          </div>
        </div>

        {/* LIVE PC -> PHONE CARD REGISTRATION ALERT CARD */}
        {pendingRequest && (
          <section
            data-testid="companion-pending-pairing-card"
            className="rounded-[16px] bg-gradient-to-br from-[#1E3A8A] via-[#1D4ED8] to-[#312E81] border border-[#93C5FD]/40 p-4 shadow-xl space-y-3.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[#34D399] animate-ping shrink-0" />
                <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#BFDBFE]">
                  PC Registration Request
                </span>
              </div>
              <button
                type="button"
                onClick={handleCancelPending}
                className="h-7 w-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
                aria-label="Dismiss registration request"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-[12px] bg-[#0B1220]/45 border border-white/15 p-3.5">
              <div className="text-[18px] font-bold text-white leading-snug">
                {pendingRequest.personName}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-blue-100">
                <span className="font-mono font-semibold bg-white/15 px-2 py-0.5 rounded">
                  {pendingRequest.personId}
                </span>
                <span>{pendingRequest.personType}</span>
                {pendingRequest.subtitle && <span>· {pendingRequest.subtitle}</span>}
              </div>
            </div>

            {pairingPhase && (
              <div className="rounded-[10px] bg-white/15 px-3 py-2.5 flex items-center gap-2.5 text-[12px] font-semibold text-white">
                <Loader2 className="h-4 w-4 animate-spin shrink-0 text-[#6EE7B7]" />
                <span>{pairingPhase}</span>
              </div>
            )}

            {pairingFeedback && pairingFeedback.kind === 'conflict' && pairingFeedback.pendingUid && (
              <div className="rounded-[10px] bg-amber-950/80 border border-amber-400/50 p-3 space-y-2.5 text-[12px] text-amber-100">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                  <span>{pairingFeedback.text}</span>
                </div>
                <button
                  type="button"
                  disabled={pairingBusy}
                  onClick={() =>
                    completePairingWithServer({
                      pairingId: pendingRequest.pairingId,
                      cardUid: pairingFeedback.pendingUid!,
                      writeVerified: Boolean(pairingFeedback.pendingWriteVerified),
                      forceReassign: true,
                    })
                  }
                  className="w-full h-10 rounded-[9px] bg-amber-400 hover:bg-amber-300 text-[#0B1220] font-bold text-[13px] cursor-pointer"
                >
                  Confirm & Reassign Card to {pendingRequest.personName}
                </button>
              </div>
            )}

            {pairingFeedback && pairingFeedback.kind === 'error' && (
              <div className="rounded-[10px] bg-red-950/80 border border-red-400/50 px-3 py-2 text-[12px] text-red-100">
                {pairingFeedback.text}
              </div>
            )}

            <button
              type="button"
              onClick={handleTapToRegisterPending}
              disabled={pairingBusy || !webNfcSupport.supported}
              className="w-full h-12 rounded-[12px] bg-[#15966A] hover:bg-[#117D58] disabled:opacity-50 text-white font-bold text-[14px] flex items-center justify-center gap-2 shadow-lg cursor-pointer"
            >
              {pairingBusy ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Nfc className="h-5 w-5" />
              )}
              <span>
                {webNfcSupport.supported
                  ? 'Tap MIFARE 1K Card to Write & Link'
                  : 'Open on Samsung S24 Chrome to Tap Card'}
              </span>
            </button>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowManualPairingUid((prev) => !prev)}
                className="text-[11px] font-medium text-blue-200 hover:text-white underline cursor-pointer"
              >
                {showManualPairingUid ? 'Hide manual / USB card UID input' : 'Or enter / scan card UID manually'}
              </button>
              {showManualPairingUid && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!manualPairingUid.trim()) return;
                    completePairingWithServer({
                      pairingId: pendingRequest.pairingId,
                      cardUid: manualPairingUid.trim(),
                      writeVerified: false,
                    });
                  }}
                  className="mt-2 flex gap-2"
                >
                  <input
                    value={manualPairingUid}
                    onChange={(e) => setManualPairingUid(e.target.value)}
                    placeholder="Card UID e.g. 04:A1:2B:3C"
                    data-testid="companion-manual-uid-input"
                    className="flex-1 h-10 px-3 rounded-[9px] bg-[#0B1220]/70 border border-white/20 text-white font-mono text-[13px] placeholder:text-slate-400 focus:outline-none focus:border-[#6EE7B7]"
                  />
                  <button
                    type="submit"
                    disabled={pairingBusy || !manualPairingUid.trim()}
                    data-testid="companion-manual-uid-submit"
                    className="h-10 px-4 rounded-[9px] bg-white text-[#0B1220] font-bold text-[13px] disabled:opacity-50 cursor-pointer"
                  >
                    Bind
                  </button>
                </form>
              )}
            </div>
          </section>
        )}

        {/* Registration Success Confirmation Banner */}
        {!pendingRequest && pairingFeedback?.kind === 'success' && (
          <div
            data-testid="companion-pairing-success"
            className="rounded-[12px] bg-[#064E3B]/70 border border-[#34D399]/50 p-3.5 flex items-start justify-between gap-2 text-[13px] text-[#D1FAE5]"
          >
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="h-5 w-5 text-[#34D399] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">NFC Card Registered!</div>
                <div className="text-[12px] mt-0.5">{pairingFeedback.text}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPairingFeedback(null)}
              className="text-emerald-200 hover:text-white cursor-pointer"
              aria-label="Dismiss success notice"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* ATTENDANCE READER PANEL (NFC CARD + PHONE CAMERA QR UNIFIED) */}
        <section className="rounded-[16px] bg-[#111B2E] border border-white/10 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-bold text-white">Unified Gate Attendance</h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                NFC Card & QR share one daily session — zero conflict.
              </p>
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md bg-white/[0.06] border border-white/10 text-[#6EE7B7] whitespace-nowrap shrink-0">
              Zero-Conflict
            </span>
          </div>

          {/* Scan Mode Selector: Smart Auto vs Explicit Entry vs Explicit Exit */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-[11px] bg-[#0B1220] border border-white/10">
            {(
              [
                { id: 'AUTO', label: 'Smart Auto', icon: Sparkles, activeClass: 'bg-[#4263EB] text-white' },
                { id: 'ENTRY', label: 'Entry Only', icon: LogIn, activeClass: 'bg-[#15966A] text-white' },
                { id: 'EXIT', label: 'Exit Only', icon: LogOut, activeClass: 'bg-[#6366F1] text-white' },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = scanMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScanMode(opt.id)}
                  className={`h-10 rounded-[8px] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    active ? opt.activeClass : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Capture Method Tabs: NFC Card Tap vs Camera QR */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setCaptureTab('NFC');
              }}
              className={`h-10 rounded-[10px] border text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                captureTab === 'NFC'
                  ? 'bg-white text-[#0B1220] border-white'
                  : 'bg-white/[0.05] text-slate-300 border-white/10 hover:bg-white/[0.1]'
              }`}
            >
              <CreditCard className="h-4 w-4" />
              <span>NFC Card Tap</span>
            </button>
            <button
              type="button"
              onClick={() => {
                stopAttendanceNfc();
                setCaptureTab('QR');
              }}
              className={`h-10 rounded-[10px] border text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                captureTab === 'QR'
                  ? 'bg-white text-[#0B1220] border-white'
                  : 'bg-white/[0.05] text-slate-300 border-white/10 hover:bg-white/[0.1]'
              }`}
            >
              <QrCode className="h-4 w-4" />
              <span>Phone QR Camera</span>
            </button>
          </div>

          {/* NFC Card Tap Stage */}
          {captureTab === 'NFC' && (
            <div className="space-y-3">
              <div
                className={`rounded-[14px] border p-5 text-center transition-colors ${
                  nfcListening
                    ? 'bg-[#064E3B]/35 border-[#34D399]/50'
                    : 'bg-[#0B1220]/70 border-white/10'
                }`}
              >
                <div className="relative mx-auto mb-3 h-16 w-16 flex items-center justify-center">
                  {nfcListening && (
                    <span className="absolute inset-0 rounded-full border-2 border-[#34D399] animate-ping opacity-40" />
                  )}
                  <div
                    className={`h-16 w-16 rounded-full flex items-center justify-center ${
                      nfcListening
                        ? 'bg-[#15966A] text-white shadow-lg shadow-emerald-950/60'
                        : 'bg-white/[0.08] text-slate-300'
                    }`}
                  >
                    <Nfc className="h-8 w-8" />
                  </div>
                </div>

                <div className="text-[15px] font-bold text-white">
                  {nfcListening
                    ? 'NFC Reader Live — Tap MIFARE 1K Card'
                    : 'NFC Attendance Reader Standby'}
                </div>
                <p className="text-[12px] text-slate-300 mt-1 leading-relaxed">
                  {nfcListening
                    ? `Mode: ${scanMode === 'AUTO' ? 'Smart Auto (Entry → Exit)' : scanMode}. Touch student card to back of Samsung S24.`
                    : 'Start the NFC reader to take rapid tap-and-go attendance with MIFARE Classic 1K cards.'}
                </p>

                <div className="mt-4">
                  {nfcListening ? (
                    <button
                      type="button"
                      onClick={stopAttendanceNfc}
                      className="w-full h-11 rounded-[10px] bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 text-red-200 font-semibold text-[13px] cursor-pointer"
                    >
                      Stop NFC Reader
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={startAttendanceNfc}
                      disabled={!webNfcSupport.supported}
                      className="w-full h-12 rounded-[11px] bg-[#15966A] hover:bg-[#117D58] disabled:opacity-45 text-white font-bold text-[14px] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Nfc className="h-5 w-5" />
                      <span>Start NFC Attendance Reader</span>
                    </button>
                  )}
                </div>
              </div>

              {nfcReaderError && (
                <div className="rounded-[10px] bg-amber-950/70 border border-amber-400/40 px-3.5 py-2.5 text-[12px] text-amber-200">
                  {nfcReaderError}
                </div>
              )}

              {/* Quick Manual / USB RFID UID fallback */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = manualScanInput.trim();
                  if (!v) return;
                  setManualScanInput('');
                  submitAttendanceScan({
                    tokenValue: v,
                    scanMethod: 'NFC',
                    deviceReference: `${deviceLabel} Manual/USB`,
                  });
                }}
                className="flex gap-2"
              >
                <input
                  value={manualScanInput}
                  onChange={(e) => setManualScanInput(e.target.value)}
                  placeholder="Tap USB RFID or enter card UID / QR token..."
                  data-testid="companion-scan-input"
                  className="flex-1 h-10 px-3 rounded-[9px] bg-[#0B1220] border border-white/15 font-mono text-[12px] text-white placeholder:text-slate-500 focus:outline-none focus:border-[#34D399]"
                />
                <button
                  type="submit"
                  disabled={scanBusy || !manualScanInput.trim()}
                  data-testid="companion-scan-submit"
                  className="h-10 px-4 rounded-[9px] bg-[#4263EB] hover:bg-[#3451C7] disabled:opacity-50 text-white text-[13px] font-semibold cursor-pointer shrink-0"
                >
                  {scanBusy ? '...' : 'Scan'}
                </button>
              </form>
            </div>
          )}

          {/* Phone Camera QR Stage */}
          {captureTab === 'QR' && (
            <div className="space-y-3">
              <div className="relative rounded-[14px] overflow-hidden bg-[#0B1220] border border-white/10 aspect-[4/3] flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                />
                <canvas ref={canvasRef} className="hidden" />
                {!cameraActive && (
                  <div className="text-center p-5 space-y-3">
                    <QrCode className="h-10 w-10 text-[#818CF8] mx-auto" />
                    <div className="text-[13px] text-slate-300">
                      Scan student QR codes using your phone camera
                    </div>
                    <button
                      type="button"
                      onClick={startCamera}
                      className="h-11 px-5 rounded-[10px] bg-white text-[#0B1220] font-bold text-[13px] inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Camera className="h-4 w-4" />
                      <span>Start Rear Camera</span>
                    </button>
                  </div>
                )}
                {cameraActive && (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="absolute bottom-3 right-3 h-9 px-3.5 rounded-[9px] bg-red-600/90 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CameraOff className="h-4 w-4" />
                    <span>Stop</span>
                  </button>
                )}
              </div>
              {cameraError && (
                <div className="rounded-[10px] bg-red-950/70 border border-red-400/40 px-3.5 py-2.5 text-[12px] text-red-200">
                  {cameraError}
                </div>
              )}
            </div>
          )}

          {/* Latest Scan Result Banner */}
          {lastScan && (
            <div
              data-testid="companion-last-scan-result"
              className={`rounded-[12px] p-3.5 border flex items-start gap-3 ${
                !lastScan.ok
                  ? 'bg-red-950/70 border-red-400/45 text-red-100'
                  : lastScan.duplicateIgnored
                    ? 'bg-amber-950/60 border-amber-400/45 text-amber-100'
                    : lastScan.eventType === 'EXIT'
                      ? 'bg-[#1E1B4B]/85 border-[#818CF8]/50 text-indigo-100'
                      : 'bg-[#064E3B]/80 border-[#34D399]/50 text-emerald-100'
              }`}
            >
              {lastScan.ok ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-[#34D399]" />
              ) : (
                <XCircle className="h-5 w-5 shrink-0 mt-0.5 text-red-400" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[14px] font-bold text-white truncate">
                    {lastScan.personName || (lastScan.ok ? 'Recorded' : 'Scan Rejected')}
                  </span>
                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white/15 shrink-0">
                    {lastScan.scanMethod} {lastScan.eventType ? `· ${lastScan.eventType}` : ''}
                  </span>
                </div>
                <div className="text-[12px] mt-0.5 leading-snug opacity-95">{lastScan.message}</div>
                <div className="text-[11px] opacity-70 mt-1 font-mono">
                  {formatTimeDhaka(lastScan.timestamp)}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Recent Companion Activity */}
        {recentScans.length > 0 && (
          <section className="rounded-[16px] bg-[#111B2E] border border-white/10 overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <h3 className="text-[13px] font-bold text-slate-200">Recent Taps on This Phone</h3>
              <span className="text-[11px] text-slate-400 font-mono">{recentScans.length}</span>
            </div>
            <div className="divide-y divide-white/[0.06]">
              {recentScans.map((item) => (
                <div key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-white truncate">
                      {item.personName || item.message}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {item.personId ? `${item.personId} · ` : ''}
                      {item.scanMethod}
                      {item.duplicateIgnored ? ' · Cooldown' : ''}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`text-[11px] font-bold ${
                        !item.ok
                          ? 'text-red-400'
                          : item.eventType === 'EXIT'
                            ? 'text-[#818CF8]'
                            : 'text-[#34D399]'
                      }`}
                    >
                      {!item.ok ? 'Error' : item.eventType || 'OK'}
                    </span>
                    <div className="text-[10px] text-slate-500 font-mono">
                      {formatTimeDhaka(item.timestamp)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Collapsible Samsung S24 + MIFARE Classic 1K Hardware Tip */}
        <section className="rounded-[14px] bg-[#111B2E] border border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={() => setGuideOpen((prev) => !prev)}
            className="w-full px-4 py-3 flex items-center justify-between text-left cursor-pointer"
          >
            <div className="flex items-center gap-2 text-[13px] font-semibold text-slate-200">
              <RefreshCw className="h-4 w-4 text-[#818CF8]" />
              <span>Samsung S24 + MIFARE Classic 1K Tips</span>
            </div>
            {guideOpen ? (
              <ChevronUp className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            )}
          </button>
          {guideOpen && (
            <div className="px-4 pb-4 text-[12px] text-slate-300 space-y-2 leading-relaxed border-t border-white/10 pt-3">
              <p>
                <strong>1. NFC Antenna Spot:</strong> On the Samsung Galaxy S24, the NFC coil is right in the middle-upper back (near the camera edge). Hold the MIFARE Classic 1K card flat for 1 second.
              </p>
              <p>
                <strong>2. Brand-New Blank Cards:</strong> Clicking <em>Connect NFC Card</em> on PC and tapping <em>Write & Link</em> here automatically NDEF-formats factory-blank MIFARE Classic 1K cards and writes a zero-PII revocable token.
              </p>
              <p>
                <strong>3. Zero-Conflict Attendance:</strong> A student can check in with their QR code and check out with their MIFARE 1K card (or vice versa). Smart Auto mode ignores rapid double-taps for 60 seconds so accidental extra taps never create conflicts.
              </p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
