import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, ExternalLink, RefreshCw, Smartphone, Wifi, WifiOff } from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { Button, Modal } from './primitives';

interface CompanionSessionPayload {
  bridgeToken: string;
  expiresAt: string;
  companionPath: string;
  operatorName: string;
  operatorRole: string;
}

export interface CompanionStatusPayload {
  online: boolean;
  activeDevices: Array<{
    deviceLabel: string;
    userName: string;
    webNfcReady: boolean;
    lastSeenAt: string;
  }>;
}

interface NfcCompanionPairModalProps {
  open: boolean;
  onClose: () => void;
  companionStatus?: CompanionStatusPayload | null;
}

/**
 * Generates a short-lived (2h), least-privilege Mobile NFC Companion Bridge QR code.
 * The scoped bridge token is passed strictly via URL fragment (#bridge=...) so it is
 * never logged in server access logs or HTTP referrers.
 */
export function NfcCompanionPairModal({
  open,
  onClose,
  companionStatus,
}: NfcCompanionPairModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pairUrl, setPairUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [copied, setCopied] = useState(false);

  const generateLink = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<CompanionSessionPayload>('/nfc/companion/session', {
        method: 'POST',
      });
      const payload = res.data!;
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const fullUrl = `${origin}${payload.companionPath}#bridge=${encodeURIComponent(payload.bridgeToken)}`;
      setPairUrl(fullUrl);
      setExpiresAt(payload.expiresAt);
      const imgUrl = await QRCode.toDataURL(fullUrl, {
        width: 240,
        margin: 2,
        color: { dark: '#0B1220', light: '#FFFFFF' },
      });
      setQrDataUrl(imgUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate companion link.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      generateLink();
    } else {
      setPairUrl('');
      setQrDataUrl('');
      setError(null);
    }
  }, [open]);

  const handleCopy = () => {
    if (!pairUrl) return;
    navigator.clipboard?.writeText(pairUrl).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  const isLocalhost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pair Samsung S24 NFC Companion"
      description="Scan this QR code with your Samsung Galaxy S24 camera and open in Google Chrome to use your phone as a wireless NFC card writer & attendance reader."
      size="sm"
    >
      <div className="space-y-4">
        <div
          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[10px] border text-[12px] ${
            companionStatus?.online
              ? 'bg-[#EAF8F1] border-[#BCEAD5] text-[#0E6245]'
              : 'bg-[#F8FAFC] border-[#E7EBF2] text-[#475569]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {companionStatus?.online ? (
              <Wifi className="h-4 w-4 text-[#15966A] shrink-0" />
            ) : (
              <WifiOff className="h-4 w-4 text-[#94A3B8] shrink-0" />
            )}
            <span className="font-semibold truncate">
              {companionStatus?.online
                ? `Phone Online: ${companionStatus.activeDevices[0]?.deviceLabel || 'Samsung S24'}`
                : 'No phone connected yet — scan below'}
            </span>
          </div>
          {companionStatus?.online && (
            <span className="text-[11px] font-mono bg-white/80 px-2 py-0.5 rounded border border-[#BCEAD5] shrink-0">
              LIVE
            </span>
          )}
        </div>

        <div className="border border-[#E7EBF2] rounded-[12px] p-5 bg-[#F8FAFC] text-center">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#4263EB] mb-3">
            <Smartphone className="h-3.5 w-3.5" />
            <span>Open in Android Chrome (Web NFC)</span>
          </div>

          <div className="flex justify-center">
            {loading ? (
              <div className="w-52 h-52 rounded-[10px] border border-[#E7EBF2] bg-white flex items-center justify-center text-[13px] text-[#64748B]">
                Generating secure QR...
              </div>
            ) : error ? (
              <div className="w-full rounded-[10px] border border-[#F8C4C4] bg-[#FFF0F0] p-4 text-[12px] text-[#9E2A2A]">
                {error}
              </div>
            ) : qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Scan to open Samsung S24 NFC Companion"
                className="w-52 h-52 rounded-[10px] border border-[#E7EBF2] bg-white p-2 shadow-xs"
              />
            ) : null}
          </div>

          <p className="text-[12px] text-[#475569] mt-3 leading-relaxed">
            Scoped 2-hour bridge link — only allows NFC card registration and attendance scanning (no finance or admin access).
          </p>
          {expiresAt && (
            <p className="text-[11px] text-[#94A3B8] mt-1 font-mono">
              Expires: {new Date(expiresAt).toLocaleTimeString()}
            </p>
          )}
        </div>

        {isLocalhost && (
          <div className="rounded-[9px] bg-[#FFF8EB] border border-[#F5D79E] px-3.5 py-2.5 text-[12px] text-[#8A5A0A] leading-relaxed">
            <strong>Tip for Samsung S24 Web NFC:</strong> Android Chrome requires <strong>HTTPS</strong> for NFC hardware access. On your deployed site (e.g., Netlify HTTPS URL), scanning this QR connects seamlessly over Wi-Fi or mobile data.
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleCopy} disabled={!pairUrl}>
              {copied ? <Check className="h-3.5 w-3.5 text-[#15966A]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Link Copied' : 'Copy Link'}
            </Button>
            {pairUrl && (
              <a
                href={pairUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[8px] border border-[#E7EBF2] bg-white hover:bg-[#F8FAFC] text-[12px] font-medium text-[#243B64]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open Companion</span>
              </a>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={generateLink} loading={loading}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh QR
            </Button>
            <Button size="sm" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
