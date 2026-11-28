import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, RefreshCw, ShieldCheck, Copy, Check } from 'lucide-react';
import { Button, Modal } from './primitives';
import { printCurrentReport } from '../../lib/utils';

interface QrIdCardModalProps {
  open: boolean;
  onClose: () => void;
  personId: string;
  personName: string;
  personType: 'STUDENT' | 'TEACHER' | 'STAFF';
  subtitle?: string;
  tokenValue?: string;
  canRegenerate?: boolean;
  regenerating?: boolean;
  onRegenerate?: () => void;
}

export function QrIdCardModal({
  open,
  onClose,
  personId,
  personName,
  personType,
  subtitle,
  tokenValue,
  canRegenerate = false,
  regenerating = false,
  onRegenerate,
}: QrIdCardModalProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !tokenValue) {
      setDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(tokenValue, {
      width: 220,
      margin: 2,
      color: { dark: '#172033', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, tokenValue]);

  const handleCopyToken = () => {
    if (!tokenValue) return;
    navigator.clipboard?.writeText(tokenValue).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Institutional QR Identity Card"
      description="Opaque revocable QR token — contains zero personal information (SRS §12.2)."
      size="sm"
    >
      <div className="space-y-4">
        <div className="border border-[#E7EBF2] rounded-[12px] p-5 bg-[#F8FAFC] text-center">
          <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#4263EB]">
            Mentorium: Institute of Excellence
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            মেন্টোরিয়াম: ইনস্টিটিউট অফ এক্সিলেন্স
          </div>

          <div className="mt-4 flex justify-center">
            {dataUrl ? (
              <img
                src={dataUrl}
                alt={`QR Code for ${personId}`}
                className="w-48 h-48 rounded-[10px] border border-[#E7EBF2] bg-white p-2"
              />
            ) : (
              <div className="w-48 h-48 rounded-[10px] border border-[#E7EBF2] bg-white flex items-center justify-center text-[13px] text-[#94A3B8]">
                No active QR token
              </div>
            )}
          </div>

          <div className="mt-4 space-y-1">
            <div className="text-[16px] font-bold text-[#172033]">{personName}</div>
            <div className="font-mono text-[13px] font-semibold text-[#243B64]">{personId}</div>
            {subtitle && <div className="text-[12px] text-[#64748B]">{subtitle}</div>}
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#15966A] bg-[#EAF8F1] px-2.5 py-0.5 rounded-full mt-2">
              <ShieldCheck className="h-3.5 w-3.5" />
              {personType} · Active Token
            </div>
          </div>

          {tokenValue && (
            <div className="mt-4 pt-3 border-t border-[#E7EBF2] flex items-center justify-between gap-2 text-left">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                  Opaque Token Reference
                </div>
                <div className="font-mono text-[11px] text-[#64748B] truncate">{tokenValue}</div>
              </div>
              <button
                type="button"
                onClick={handleCopyToken}
                className="h-7 px-2 rounded-[6px] border border-[#E7EBF2] bg-white text-[11px] font-medium text-[#172033] hover:bg-[#F1F5F9] inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                {copied ? <Check className="h-3 w-3 text-[#15966A]" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 no-print">
          {canRegenerate && onRegenerate ? (
            <Button variant="outline" size="sm" onClick={onRegenerate} loading={regenerating}>
              <RefreshCw className="h-3.5 w-3.5" />
              Revoke & Regenerate
            </Button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
            <Button size="sm" onClick={printCurrentReport}>
              <Printer className="h-3.5 w-3.5" />
              Print Card
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
