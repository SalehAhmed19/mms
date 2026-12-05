// import React, { useEffect, useRef, useState } from 'react';
// import QRCode from 'qrcode';
// import {
//   Check,
//   CheckCircle2,
//   Copy,
//   CreditCard,
//   Loader2,
//   Nfc,
//   Printer,
//   QrCode,
//   RefreshCw,
//   ShieldCheck,
//   Smartphone,
//   Trash2,
//   Wifi,
//   WifiOff,
//   X,
// } from 'lucide-react';
// import { useQuery, useQueryClient } from '@tanstack/react-query';
// import { Button, Modal } from './primitives';
// import { NfcCompanionPairModal, type CompanionStatusPayload } from './NfcCompanionPairModal';
// import { printCurrentReport } from '../../lib/utils';
// import { useAuth } from '../../contexts/AuthContext';
// import { apiRequest } from '../../services/api/apiClient';
// import {
//   getWebNfcSupportInfo,
//   writeAndRegisterMifareCard,
// } from '../../lib/nfcHelpers';
// import type { NfcCardBinding, NfcPairingRequest } from '../../types/mms';

// interface QrIdCardModalProps {
//   open: boolean;
//   onClose: () => void;
//   personId: string;
//   personName: string;
//   personType: 'STUDENT' | 'TEACHER' | 'STAFF';
//   subtitle?: string;
//   tokenValue?: string;
//   canRegenerate?: boolean;
//   regenerating?: boolean;
//   onRegenerate?: () => void;
// }

// export function QrIdCardModal({
//   open,
//   onClose,
//   personId,
//   personName,
//   personType,
//   subtitle,
//   tokenValue,
//   canRegenerate = false,
//   regenerating = false,
//   onRegenerate,
// }: QrIdCardModalProps) {
//   const { user, can, notify } = useAuth();
//   const queryClient = useQueryClient();

//   const [dataUrl, setDataUrl] = useState<string>('');
//   const [copied, setCopied] = useState(false);

//   // NFC Card Bridge State (admin/operator only; hidden on Student Portal)
//   const canManageNfc =
//     Boolean(user) &&
//     user?.role !== 'STUDENT' &&
//     (can('attendance.scan') || can('students.write')) &&
//     (personType !== 'TEACHER' || user?.role === 'SUPER_ADMIN');

//   const [activePairing, setActivePairing] = useState<NfcPairingRequest | null>(null);
//   const [pairingBusy, setPairingBusy] = useState(false);
//   const [directNfcBusy, setDirectNfcBusy] = useState(false);
//   const [directNfcPhase, setDirectNfcPhase] = useState<string>('');
//   const [pairModalOpen, setPairModalOpen] = useState(false);
//   const [showManualUid, setShowManualUid] = useState(false);
//   const [manualUidInput, setManualUidInput] = useState('');
//   const [manualLinkBusy, setManualLinkBusy] = useState(false);
//   const [unlinkBusy, setUnlinkBusy] = useState(false);
//   const [nfcBanner, setNfcBanner] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);
//   const directAbortRef = useRef<AbortController | null>(null);

//   const webNfcSupport = getWebNfcSupportInfo();

//   useEffect(() => {
//     if (!open || !tokenValue) {
//       setDataUrl('');
//       return;
//     }
//     let active = true;
//     QRCode.toDataURL(tokenValue, {
//       width: 220,
//       margin: 2,
//       color: { dark: '#172033', light: '#FFFFFF' },
//     })
//       .then((url) => {
//         if (active) setDataUrl(url);
//       })
//       .catch(() => {
//         if (active) setDataUrl('');
//       });
//     return () => {
//       active = false;
//     };
//   }, [open, tokenValue]);

//   // Reset transient NFC pairing UI when modal closes or switches person
//   useEffect(() => {
//     if (!open) {
//       directAbortRef.current?.abort();
//       setActivePairing(null);
//       setDirectNfcBusy(false);
//       setDirectNfcPhase('');
//       setShowManualUid(false);
//       setManualUidInput('');
//       setNfcBanner(null);
//     }
//   }, [open, personId]);

//   const nfcCardQuery = useQuery({
//     queryKey: ['nfc-card-binding', personId],
//     queryFn: async () => {
//       const res = await apiRequest<{ cards: NfcCardBinding[]; activeCard: NfcCardBinding | null }>(
//         `/nfc/cards?personId=${encodeURIComponent(personId)}`
//       );
//       return res.data?.activeCard || null;
//     },
//     enabled: open && canManageNfc && Boolean(personId),
//   });

//   const companionStatusQuery = useQuery({
//     queryKey: ['nfc-companion-status'],
//     queryFn: async () => {
//       const res = await apiRequest<CompanionStatusPayload>('/nfc/companion/status');
//       return res.data || { online: false, activeDevices: [] };
//     },
//     enabled: open && canManageNfc,
//     refetchInterval: open && canManageNfc ? (activePairing?.status === 'WAITING' ? 2000 : 5000) : false,
//   });

//   // Live poll active PC->Phone pairing request until completed/cancelled/expired
//   useEffect(() => {
//     if (!open || !activePairing || activePairing.status !== 'WAITING') return;
//     let cancelled = false;

//     const timer = window.setInterval(async () => {
//       try {
//         const res = await apiRequest<{
//           pairing: NfcPairingRequest | null;
//           activeCard: NfcCardBinding | null;
//         }>(`/nfc/pairing/${encodeURIComponent(activePairing.pairingId)}`);
//         if (cancelled) return;
//         const updated = res.data?.pairing;
//         if (!updated) return;

//         if (updated.status === 'COMPLETED') {
//           setActivePairing(updated);
//           setNfcBanner({
//             kind: 'success',
//             text: `MIFARE Classic 1K card (${updated.completedCardUid || 'Linked'}) registered successfully!`,
//           });
//           notify({
//             variant: 'success',
//             title: 'NFC Card Connected',
//             description: `${personName} is now linked to card ${updated.completedCardUid || ''}.`,
//           });
//           queryClient.invalidateQueries({ queryKey: ['nfc-card-binding', personId] });
//           queryClient.invalidateQueries({ queryKey: ['attendance'] });
//         } else if (updated.status === 'EXPIRED' || updated.status === 'CANCELLED') {
//           setActivePairing(updated);
//           setNfcBanner({
//             kind: 'info',
//             text:
//               updated.status === 'EXPIRED'
//                 ? 'Pairing request timed out. Click "Connect NFC Card" to try again.'
//                 : 'Pairing request was cancelled.',
//           });
//         }
//       } catch {
//         // Ignore transient network poll glitch
//       }
//     }, 1500);

//     return () => {
//       cancelled = true;
//       window.clearInterval(timer);
//     };
//   }, [open, activePairing, personId, personName, notify, queryClient]);

//   const handleCopyToken = () => {
//     if (!tokenValue) return;
//     navigator.clipboard?.writeText(tokenValue).then(() => {
//       setCopied(true);
//       setTimeout(() => setCopied(false), 1800);
//     });
//   };

//   const handleStartRemotePairing = async () => {
//     setPairingBusy(true);
//     setNfcBanner(null);
//     try {
//       const res = await apiRequest<{
//         pairing: NfcPairingRequest;
//         companionStatus: CompanionStatusPayload;
//       }>('/nfc/pairing/request', {
//         method: 'POST',
//         body: { personId, personType, subtitle },
//       });
//       setActivePairing(res.data!.pairing);
//       setNfcBanner({
//         kind: 'info',
//         text: res.data?.companionStatus?.online
//           ? 'Alert sent to your Samsung S24! Tap the MIFARE Classic 1K card on the back of your phone.'
//           : 'Waiting for phone companion. Scan "Pair Phone" QR on your Samsung S24 Chrome to tap the card.',
//       });
//     } catch (err) {
//       setNfcBanner({
//         kind: 'error',
//         text: err instanceof Error ? err.message : 'Unable to start NFC pairing.',
//       });
//     } finally {
//       setPairingBusy(false);
//     }
//   };

//   const handleCancelRemotePairing = async () => {
//     if (!activePairing) return;
//     try {
//       await apiRequest(`/nfc/pairing/${encodeURIComponent(activePairing.pairingId)}/cancel`, {
//         method: 'POST',
//       });
//     } catch {
//       // ignore
//     } finally {
//       setActivePairing(null);
//       setNfcBanner(null);
//     }
//   };

//   const handleDirectWebNfcLink = async () => {
//     if (!tokenValue) return;
//     directAbortRef.current?.abort();
//     const ctrl = new AbortController();
//     directAbortRef.current = ctrl;
//     setDirectNfcBusy(true);
//     setDirectNfcPhase('Hold MIFARE Classic 1K card against back of phone...');
//     setNfcBanner(null);

//     try {
//       const result = await writeAndRegisterMifareCard({
//         tokenValue,
//         signal: ctrl.signal,
//         onPhase: (phase) => {
//           if (phase === 'WRITING') setDirectNfcPhase('Writing opaque token to MIFARE Classic 1K...');
//           else if (phase === 'READING_UID') setDirectNfcPhase('Verifying card hardware UID...');
//           else if (phase === 'FALLBACK_UID_ONLY') setDirectNfcPhase('Reading hardware UID...');
//         },
//       });

//       await apiRequest('/nfc/cards/link', {
//         method: 'POST',
//         body: {
//           personId,
//           personType,
//           cardUid: result.cardUid,
//           cardType: result.cardType,
//           writeVerified: result.writeVerified,
//           forceReassign: false,
//         },
//       });
//       setNfcBanner({ kind: 'success', text: `${result.note} (UID: ${result.cardUid})` });
//       notify({ variant: 'success', title: 'NFC Card Linked', description: `UID: ${result.cardUid}` });
//       queryClient.invalidateQueries({ queryKey: ['nfc-card-binding', personId] });
//       queryClient.invalidateQueries({ queryKey: ['attendance'] });
//     } catch (err) {
//       setNfcBanner({
//         kind: 'error',
//         text: err instanceof Error ? err.message : 'Failed to register NFC card on this device.',
//       });
//     } finally {
//       setDirectNfcBusy(false);
//       setDirectNfcPhase('');
//     }
//   };

//   const handleManualUidLink = async (e: React.FormEvent, forceReassign = false) => {
//     e.preventDefault();
//     const uid = manualUidInput.trim();
//     if (!uid) return;
//     setManualLinkBusy(true);
//     setNfcBanner(null);
//     try {
//       const res = await apiRequest<{ nfcCard: NfcCardBinding }>('/nfc/cards/link', {
//         method: 'POST',
//         body: {
//           personId,
//           personType,
//           cardUid: uid,
//           cardType: 'MIFARE_CLASSIC_1K',
//           writeVerified: false,
//           forceReassign,
//         },
//       });
//       setManualUidInput('');
//       setShowManualUid(false);
//       setNfcBanner({
//         kind: 'success',
//         text: `Card UID ${res.data?.nfcCard.cardUid} linked to ${personName}.`,
//       });
//       notify({ variant: 'success', title: 'NFC Card Linked', description: res.message });
//       queryClient.invalidateQueries({ queryKey: ['nfc-card-binding', personId] });
//       queryClient.invalidateQueries({ queryKey: ['attendance'] });
//     } catch (err) {
//       setNfcBanner({
//         kind: 'error',
//         text: err instanceof Error ? err.message : 'Could not link card UID.',
//       });
//     } finally {
//       setManualLinkBusy(false);
//     }
//   };

//   const handleUnlinkCard = async () => {
//     const activeCard = nfcCardQuery.data;
//     if (!activeCard) return;
//     setUnlinkBusy(true);
//     setNfcBanner(null);
//     try {
//       await apiRequest(`/nfc/cards/${encodeURIComponent(activeCard.nfcCardId)}`, {
//         method: 'DELETE',
//       });
//       setNfcBanner({ kind: 'info', text: `NFC card (${activeCard.cardUid}) unlinked.` });
//       notify({ variant: 'info', title: 'NFC Card Unlinked' });
//       queryClient.invalidateQueries({ queryKey: ['nfc-card-binding', personId] });
//       queryClient.invalidateQueries({ queryKey: ['attendance'] });
//     } catch (err) {
//       setNfcBanner({
//         kind: 'error',
//         text: err instanceof Error ? err.message : 'Failed to unlink NFC card.',
//       });
//     } finally {
//       setUnlinkBusy(false);
//     }
//   };

//   const activeCard = nfcCardQuery.data;
//   const companionOnline = Boolean(companionStatusQuery.data?.online);
//   const isWaitingForPhone = activePairing?.status === 'WAITING';

//   return (
//     <>
//       <Modal
//         open={open}
//         onClose={onClose}
//         title="Institutional QR & NFC Identity Card"
//         description="Opaque revocable QR token & MIFARE Classic 1K NFC card — contains zero personal information (SRS §12.2)."
//         size={canManageNfc ? 'lg' : 'sm'}
//       >
//         <div className="space-y-4">
//           <div className={canManageNfc ? 'grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch' : ''}>
//             {/* Left: Institutional QR Identity Card (Printable) */}
//             <div className="border border-[#E7EBF2] rounded-[12px] p-5 bg-[#F8FAFC] text-center flex flex-col justify-between">
//               <div>
//                 <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#4263EB]">
//                   Mentorium: Institute of Excellence
//                 </div>
//                 <div className="text-[11px] text-[#64748B] mt-0.5">
//                   মেন্টোরিয়াম: ইনস্টিটিউট অফ এক্সিলেন্স
//                 </div>

//                 <div className="mt-4 flex justify-center">
//                   {dataUrl ? (
//                     <img
//                       src={dataUrl}
//                       alt={`QR Code for ${personId}`}
//                       className="w-44 h-44 rounded-[10px] border border-[#E7EBF2] bg-white p-2"
//                     />
//                   ) : (
//                     <div className="w-44 h-44 rounded-[10px] border border-[#E7EBF2] bg-white flex items-center justify-center text-[13px] text-[#94A3B8]">
//                       No active QR token
//                     </div>
//                   )}
//                 </div>

//                 <div className="mt-3.5 space-y-1">
//                   <div className="text-[16px] font-bold text-[#172033]">{personName}</div>
//                   <div className="font-mono text-[13px] font-semibold text-[#243B64]">{personId}</div>
//                   {subtitle && <div className="text-[12px] text-[#64748B]">{subtitle}</div>}
//                   <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#15966A] bg-[#EAF8F1] px-2.5 py-0.5 rounded-full mt-2">
//                     <ShieldCheck className="h-3.5 w-3.5" />
//                     {personType} · Active Token
//                   </div>
//                 </div>
//               </div>

//               {tokenValue && (
//                 <div className="mt-4 pt-3 border-t border-[#E7EBF2] flex items-center justify-between gap-2 text-left">
//                   <div className="min-w-0">
//                     <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
//                       Opaque Token Reference
//                     </div>
//                     <div className="font-mono text-[11px] text-[#64748B] truncate">{tokenValue}</div>
//                   </div>
//                   <button
//                     type="button"
//                     onClick={handleCopyToken}
//                     className="h-7 px-2 rounded-[6px] border border-[#E7EBF2] bg-white text-[11px] font-medium text-[#172033] hover:bg-[#F1F5F9] inline-flex items-center gap-1 cursor-pointer shrink-0 no-print"
//                   >
//                     {copied ? <Check className="h-3 w-3 text-[#15966A]" /> : <Copy className="h-3 w-3" />}
//                     {copied ? 'Copied' : 'Copy'}
//                   </button>
//                 </div>
//               )}
//             </div>

//             {/* Right: NFC Card Connection & Samsung S24 Companion Bridge (Admin/Operator Only) */}
//             {canManageNfc && (
//               <div
//                 data-testid="nfc-card-panel"
//                 className="border border-[#E7EBF2] rounded-[12px] p-4 bg-white flex flex-col justify-between gap-3.5 no-print"
//               >
//                 <div className="space-y-3">
//                   <div className="flex flex-wrap items-center justify-between gap-2">
//                     <div className="flex items-center gap-2.5 min-w-0">
//                       <div className="h-9 w-9 rounded-[9px] bg-[#EEF2FF] text-[#4263EB] flex items-center justify-center shrink-0">
//                         <Nfc className="h-5 w-5" />
//                       </div>
//                       <div className="min-w-0">
//                         <div className="text-[14px] font-bold text-[#172033] leading-tight">
//                           NFC Smart Card
//                         </div>
//                         <div className="text-[11px] text-[#64748B] mt-0.5">
//                           MIFARE Classic 1K · Unified with QR
//                         </div>
//                       </div>
//                     </div>
//                     <span
//                       className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 ${
//                         companionOnline
//                           ? 'bg-[#EAF8F1] text-[#15966A]'
//                           : 'bg-[#F1F5F9] text-[#64748B]'
//                       }`}
//                     >
//                       {companionOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
//                       {companionOnline ? 'Phone Live' : 'Phone Offline'}
//                     </span>
//                   </div>

//                   {/* Active Linked Card Status */}
//                   {activeCard ? (
//                     <div className="rounded-[10px] border border-[#BCEAD5] bg-[#F2FBF7] p-3.5 space-y-2.5">
//                       <div className="flex items-center justify-between gap-2">
//                         <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#0E6245] whitespace-nowrap">
//                           <CheckCircle2 className="h-4 w-4 text-[#15966A] shrink-0" />
//                           NFC Card Connected
//                         </span>
//                         <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-white border border-[#BCEAD5] text-[#15966A] whitespace-nowrap shrink-0">
//                           {activeCard.writeVerified ? 'Chip Written' : 'UID Linked'}
//                         </span>
//                       </div>
//                       <div className="flex items-center justify-between text-[12px]">
//                         <span className="text-[#475569]">Card UID</span>
//                         <span
//                           data-testid="linked-nfc-uid"
//                           className="font-mono font-bold text-[#172033]"
//                         >
//                           {activeCard.cardUid}
//                         </span>
//                       </div>
//                       <div className="text-[11px] text-[#64748B]">
//                         Works seamlessly alongside QR code — Entry by QR + Exit by NFC (or vice versa) with zero conflict.
//                       </div>
//                       <div className="pt-1 flex items-center gap-2">
//                         <Button
//                           variant="outline"
//                           size="sm"
//                           onClick={handleStartRemotePairing}
//                           loading={pairingBusy}
//                           className="flex-1 text-[12px]"
//                         >
//                           <RefreshCw className="h-3.5 w-3.5" />
//                           Replace Card
//                         </Button>
//                         <Button
//                           variant="outline"
//                           size="sm"
//                           onClick={handleUnlinkCard}
//                           loading={unlinkBusy}
//                           className="text-[#D94848] border-[#F8C4C4] hover:bg-[#FFF0F0]"
//                           aria-label="Unlink NFC card"
//                         >
//                           <Trash2 className="h-3.5 w-3.5" />
//                         </Button>
//                       </div>
//                     </div>
//                   ) : (
//                     <div className="rounded-[10px] border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3.5 text-center space-y-1.5">
//                       <CreditCard className="h-6 w-6 text-[#94A3B8] mx-auto" />
//                       <div className="text-[12px] font-semibold text-[#334155]">
//                         No NFC Card Linked Yet
//                       </div>
//                       <div className="text-[11px] text-[#64748B] leading-relaxed">
//                         Click Connect NFC Card below to send a live tap prompt to your Samsung S24 and register a MIFARE Classic 1K card.
//                       </div>
//                     </div>
//                   )}

//                   {/* Live Waiting / Connecting Banner */}
//                   {isWaitingForPhone && (
//                     <div
//                       data-testid="nfc-pairing-waiting"
//                       className="rounded-[10px] border border-[#93C5FD] bg-[#EFF6FF] p-3 space-y-2"
//                     >
//                       <div className="flex items-center justify-between gap-2">
//                         <div className="flex items-center gap-2 text-[12px] font-bold text-[#1E40AF]">
//                           <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
//                           <span>Connecting… Waiting for Phone Tap</span>
//                         </div>
//                         <button
//                           type="button"
//                           onClick={handleCancelRemotePairing}
//                           className="text-[#64748B] hover:text-[#172033] p-0.5 rounded cursor-pointer"
//                           aria-label="Cancel NFC pairing"
//                         >
//                           <X className="h-4 w-4" />
//                         </button>
//                       </div>
//                       <p className="text-[11px] text-[#1E3A8A] leading-relaxed">
//                         Tap the MIFARE Classic 1K card on the back of your <strong>Samsung S24</strong> companion screen to write the token and bind it automatically.
//                       </p>
//                       {!companionOnline && (
//                         <button
//                           type="button"
//                           onClick={() => setPairModalOpen(true)}
//                           className="w-full h-8 rounded-[7px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
//                         >
//                           <QrCode className="h-3.5 w-3.5" />
//                           <span>Scan QR to Open Samsung S24 Companion</span>
//                         </button>
//                       )}
//                     </div>
//                   )}

//                   {/* Direct Phone NFC Writing Progress */}
//                   {directNfcBusy && (
//                     <div className="rounded-[10px] border border-[#C7D2FE] bg-[#EEF2FF] p-3 flex items-center justify-between gap-2">
//                       <div className="flex items-center gap-2 text-[12px] font-semibold text-[#3730A3]">
//                         <Loader2 className="h-4 w-4 animate-spin shrink-0" />
//                         <span>{directNfcPhase}</span>
//                       </div>
//                       <button
//                         type="button"
//                         onClick={() => directAbortRef.current?.abort()}
//                         className="text-[11px] font-semibold text-[#4338CA] underline cursor-pointer"
//                       >
//                         Cancel
//                       </button>
//                     </div>
//                   )}

//                   {/* Status / Error Banner */}
//                   {nfcBanner && (
//                     <div
//                       role="status"
//                       className={`rounded-[9px] px-3 py-2 text-[12px] leading-snug border ${
//                         nfcBanner.kind === 'success'
//                           ? 'bg-[#EAF8F1] border-[#BCEAD5] text-[#0E6245]'
//                           : nfcBanner.kind === 'error'
//                             ? 'bg-[#FFF0F0] border-[#F8C4C4] text-[#9E2A2A]'
//                             : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#334155]'
//                       }`}
//                     >
//                       {nfcBanner.text}
//                     </div>
//                   )}

//                   {/* Primary Connect Actions */}
//                   {!isWaitingForPhone && (
//                     <div className="space-y-2">
//                       {!activeCard && (
//                         <Button
//                           size="sm"
//                           onClick={handleStartRemotePairing}
//                           loading={pairingBusy}
//                           disabled={!tokenValue}
//                           className="w-full justify-center"
//                           data-testid="connect-nfc-card-btn"
//                         >
//                           <Nfc className="h-4 w-4" />
//                           Connect NFC Card (via Phone)
//                         </Button>
//                       )}

//                       {webNfcSupport.supported && (
//                         <Button
//                           variant="outline"
//                           size="sm"
//                           onClick={handleDirectWebNfcLink}
//                           loading={directNfcBusy}
//                           disabled={!tokenValue}
//                           className="w-full justify-center border-[#4263EB]/40 text-[#243B64]"
//                         >
//                           <Smartphone className="h-4 w-4 text-[#4263EB]" />
//                           Tap Card Directly on This Phone
//                         </Button>
//                       )}
//                     </div>
//                   )}
//                 </div>

//                 {/* Footer Companion Helper + Optional USB RFID UID Input */}
//                 <div className="pt-2.5 border-t border-[#F1F5F9] space-y-2">
//                   <div className="flex items-center justify-between gap-2 text-[11px]">
//                     <button
//                       type="button"
//                       onClick={() => setPairModalOpen(true)}
//                       className="inline-flex items-center gap-1 font-semibold text-[#4263EB] hover:underline cursor-pointer"
//                       data-testid="pair-phone-qr-btn"
//                     >
//                       <Smartphone className="h-3.5 w-3.5" />
//                       <span>Pair Phone QR</span>
//                     </button>
//                     <button
//                       type="button"
//                       onClick={() => setShowManualUid((prev) => !prev)}
//                       className="text-[#64748B] hover:text-[#172033] font-medium cursor-pointer"
//                     >
//                       {showManualUid ? 'Hide USB/Manual UID' : 'USB Reader / Manual UID'}
//                     </button>
//                   </div>

//                   {showManualUid && (
//                     <form onSubmit={(e) => handleManualUidLink(e, false)} className="flex gap-1.5">
//                       <input
//                         value={manualUidInput}
//                         onChange={(e) => setManualUidInput(e.target.value)}
//                         placeholder="e.g. 04:A1:2B:3C"
//                         className="flex-1 h-8 px-2.5 rounded-[7px] border border-[#CBD5E1] font-mono text-[12px] text-[#172033] focus:outline-none focus:border-[#4263EB]"
//                       />
//                       <Button type="submit" size="sm" loading={manualLinkBusy} disabled={!manualUidInput.trim()}>
//                         Link
//                       </Button>
//                     </form>
//                   )}
//                 </div>
//               </div>
//             )}
//           </div>

//           <div className="flex flex-wrap items-center justify-between gap-2 no-print">
//             {canRegenerate && onRegenerate ? (
//               <Button variant="outline" size="sm" onClick={onRegenerate} loading={regenerating}>
//                 <RefreshCw className="h-3.5 w-3.5" />
//                 Revoke & Regenerate
//               </Button>
//             ) : (
//               <span />
//             )}
//             <div className="flex items-center gap-2">
//               <Button variant="outline" size="sm" onClick={onClose}>
//                 Close
//               </Button>
//               <Button size="sm" onClick={printCurrentReport}>
//                 <Printer className="h-3.5 w-3.5" />
//                 Print Card
//               </Button>
//             </div>
//           </div>
//         </div>
//       </Modal>

//       {canManageNfc && (
//         <NfcCompanionPairModal
//           open={pairModalOpen}
//           onClose={() => setPairModalOpen(false)}
//           companionStatus={companionStatusQuery.data}
//         />
//       )}
//     </>
//   );
// }
import React, { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Loader2,
  Nfc,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Modal } from "./primitives";
import {
  NfcCompanionPairModal,
  type CompanionStatusPayload,
} from "./NfcCompanionPairModal";
import { printCurrentReport } from "../../lib/utils";
import { useAuth } from "../../contexts/AuthContext";
import { apiRequest } from "../../services/api/apiClient";
import {
  getWebNfcSupportInfo,
  readAndLinkMifareCardUid,
} from "../../lib/nfcHelpers";
import type { NfcCardBinding, NfcPairingRequest } from "../../types/mms";

interface QrIdCardModalProps {
  open: boolean;
  onClose: () => void;
  personId: string;
  personName: string;
  personType: "STUDENT" | "TEACHER" | "STAFF";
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
  const { user, can, notify } = useAuth();
  const queryClient = useQueryClient();

  const [dataUrl, setDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  const canManageNfc =
    Boolean(user) &&
    user?.role !== "STUDENT" &&
    (can("attendance.scan") || can("students.write")) &&
    (personType !== "TEACHER" || user?.role === "SUPER_ADMIN");

  const [activePairing, setActivePairing] = useState<NfcPairingRequest | null>(
    null,
  );
  const [pairingBusy, setPairingBusy] = useState(false);
  const [directNfcBusy, setDirectNfcBusy] = useState(false);
  const [directNfcPhase, setDirectNfcPhase] = useState<string>("");
  const [pairModalOpen, setPairModalOpen] = useState(false);
  const [showManualUid, setShowManualUid] = useState(false);
  const [manualUidInput, setManualUidInput] = useState("");
  const [manualLinkBusy, setManualLinkBusy] = useState(false);
  const [unlinkBusy, setUnlinkBusy] = useState(false);
  const [nfcBanner, setNfcBanner] = useState<{
    kind: "success" | "error" | "info";
    text: string;
  } | null>(null);
  const directAbortRef = useRef<AbortController | null>(null);

  const webNfcSupport = getWebNfcSupportInfo();

  useEffect(() => {
    if (!open || !tokenValue) {
      setDataUrl("");
      return;
    }
    let active = true;
    QRCode.toDataURL(tokenValue, {
      width: 220,
      margin: 2,
      color: { dark: "#172033", light: "#FFFFFF" },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [open, tokenValue]);

  useEffect(() => {
    if (!open) {
      directAbortRef.current?.abort();
      setActivePairing(null);
      setDirectNfcBusy(false);
      setDirectNfcPhase("");
      setShowManualUid(false);
      setManualUidInput("");
      setNfcBanner(null);
    }
  }, [open, personId]);

  const nfcCardQuery = useQuery({
    queryKey: ["nfc-card-binding", personId],
    queryFn: async () => {
      const res = await apiRequest<{
        cards: NfcCardBinding[];
        activeCard: NfcCardBinding | null;
      }>(`/nfc/cards?personId=${encodeURIComponent(personId)}`);
      return res.data || { cards: [], activeCard: null };
    },
    enabled: open && canManageNfc && Boolean(personId),
  });

  const companionStatusQuery = useQuery({
    queryKey: ["nfc-companion-status"],
    queryFn: async () => {
      const res = await apiRequest<CompanionStatusPayload>(
        "/nfc/companion/status",
      );
      return res.data || { online: false, activeDevices: [] };
    },
    enabled: open && canManageNfc,
    refetchInterval:
      open && canManageNfc
        ? activePairing?.status === "WAITING"
          ? 2000
          : 5000
        : false,
  });

  useEffect(() => {
    if (!open || !activePairing || activePairing.status !== "WAITING") return;
    let cancelled = false;

    const timer = window.setInterval(async () => {
      try {
        const res = await apiRequest<{
          pairing: NfcPairingRequest | null;
          activeCard: NfcCardBinding | null;
        }>(`/nfc/pairing/${encodeURIComponent(activePairing.pairingId)}`);
        if (cancelled) return;
        const updated = res.data?.pairing;
        if (!updated) return;

        if (updated.status === "COMPLETED") {
          setActivePairing(updated);
          setNfcBanner({
            kind: "success",
            text: `MIFARE Classic 1K card (${updated.completedCardUid || "Linked"}) registered successfully!`,
          });
          notify({
            variant: "success",
            title: "NFC Card Connected",
            description: `${personName} is now linked to card ${updated.completedCardUid || ""}.`,
          });
          queryClient.invalidateQueries({
            queryKey: ["nfc-card-binding", personId],
          });
          queryClient.invalidateQueries({ queryKey: ["attendance"] });
        } else if (
          updated.status === "EXPIRED" ||
          updated.status === "CANCELLED"
        ) {
          setActivePairing(updated);
          setNfcBanner({
            kind: "info",
            text:
              updated.status === "EXPIRED"
                ? 'Pairing request timed out. Click "Connect NFC Card" to try again.'
                : "Pairing request was cancelled.",
          });
        }
      } catch {
        // Ignore transient network poll glitch
      }
    }, 1500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [open, activePairing, personId, personName, notify, queryClient]);

  const handleCopyToken = () => {
    if (!tokenValue) return;
    navigator.clipboard?.writeText(tokenValue).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  const handleStartRemotePairing = async () => {
    setPairingBusy(true);
    setNfcBanner(null);
    try {
      const res = await apiRequest<{
        pairing: NfcPairingRequest;
        companionStatus: CompanionStatusPayload;
      }>("/nfc/pairing/request", {
        method: "POST",
        body: { personId, personType, subtitle },
      });
      setActivePairing(res.data!.pairing);
      setNfcBanner({
        kind: "info",
        text: res.data?.companionStatus?.online
          ? "Alert sent to your Samsung S24! Tap the MIFARE Classic 1K card on the back of your phone."
          : 'Waiting for phone companion. Scan "Pair Phone" QR on your Samsung S24 Chrome to tap the card.',
      });
    } catch (err) {
      setNfcBanner({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Unable to start NFC pairing.",
      });
    } finally {
      setPairingBusy(false);
    }
  };

  const handleCancelRemotePairing = async () => {
    if (!activePairing) return;
    try {
      await apiRequest(
        `/nfc/pairing/${encodeURIComponent(activePairing.pairingId)}/cancel`,
        {
          method: "POST",
        },
      );
    } catch {
      // ignore
    } finally {
      setActivePairing(null);
      setNfcBanner(null);
    }
  };

  const handleDirectWebNfcLink = async () => {
    directAbortRef.current?.abort();
    const ctrl = new AbortController();
    directAbortRef.current = ctrl;
    setDirectNfcBusy(true);
    setDirectNfcPhase("Hold MIFARE Classic 1K card against back of phone...");
    setNfcBanner(null);

    try {
      const result = await readAndLinkMifareCardUid({
        signal: ctrl.signal,
        onPhase: (phase) => {
          if (phase === "WAITING_TAP")
            setDirectNfcPhase(
              "Hold MIFARE Classic 1K card against back of phone...",
            );
          else if (phase === "READING_UID")
            setDirectNfcPhase("Reading card hardware UID...");
        },
      });

      await apiRequest("/nfc/cards/link", {
        method: "POST",
        body: {
          personId,
          personType,
          cardUid: result.cardUid,
          cardType: result.cardType,
          writeVerified: result.writeVerified,
          forceReassign: false,
        },
      });
      setNfcBanner({
        kind: "success",
        text: `${result.note} (UID: ${result.cardUid})`,
      });
      notify({
        variant: "success",
        title: "NFC Card Linked",
        description: `UID: ${result.cardUid}`,
      });
      queryClient.invalidateQueries({
        queryKey: ["nfc-card-binding", personId],
      });
      queryClient.invalidateQueries({ queryKey: ["attendance"] });
    } catch (err) {
      setNfcBanner({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to link NFC card on this device.",
      });
    } finally {
      setDirectNfcBusy(false);
      setDirectNfcPhase("");
    }
  };

  const handleManualUidLink = async (
    e: React.FormEvent,
    forceReassign = false,
  ) => {
    e.preventDefault();
    const uid = manualUidInput.trim();
    if (!uid) return;
    setManualLinkBusy(true);
    setNfcBanner(null);
    try {
      const res = await apiRequest<{ nfcCard: NfcCardBinding }>(
        "/nfc/cards/link",
        {
          method: "POST",
          body: {
            personId,
            personType,
            cardUid: uid,
            cardType: "MIFARE_CLASSIC_1K",
            writeVerified: false,
            forceReassign,
          },
        },
      );
      setManualUidInput("");
      setShowManualUid(false);
      setNfcBanner({
        kind: "success",
        text: `Card UID ${res.data?.nfcCard.cardUid} linked to ${personName}.`,
      });
      notify({
        variant: "success",
        title: "NFC Card Linked",
        description: res.message,
      });
      queryClient.invalidateQueries({
        queryKey: ["nfc-card-binding", personId],
      });
      queryClient.invalidateQueries({ queryKey: ["attendance"] });
    } catch (err) {
      setNfcBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not link card UID.",
      });
    } finally {
      setManualLinkBusy(false);
    }
  };

  const handleUnlinkCard = async (cardOverride?: NfcCardBinding) => {
    const activeCard = cardOverride || nfcCardQuery.data?.activeCard;
    if (!activeCard) return;
    setUnlinkBusy(true);
    setNfcBanner(null);
    try {
      await apiRequest(
        `/nfc/cards/${encodeURIComponent(activeCard.nfcCardId)}`,
        {
          method: "DELETE",
        },
      );
      setNfcBanner({
        kind: "info",
        text: `NFC card (${activeCard.cardUid}) unlinked.`,
      });
      notify({ variant: "info", title: "NFC Card Unlinked" });
      queryClient.invalidateQueries({
        queryKey: ["nfc-card-binding", personId],
      });
      queryClient.invalidateQueries({ queryKey: ["attendance"] });
    } catch (err) {
      setNfcBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to unlink NFC card.",
      });
    } finally {
      setUnlinkBusy(false);
    }
  };

  const activeCard = nfcCardQuery.data?.activeCard || null;
  const activeCards = (nfcCardQuery.data?.cards || []).filter(
    (c) => c.status === "Active",
  );
  const extraCards = activeCards.filter(
    (c) => c.nfcCardId !== activeCard?.nfcCardId,
  );
  // Only the institute owner (MIE-T001) may hold a second Active NFC item
  // (ID card + key-tag); the backend enforces the same rule.
  const canLinkAnother =
    personId === "MIE-T001" &&
    activeCards.length >= 1 &&
    activeCards.length < 2;
  const companionOnline = Boolean(companionStatusQuery.data?.online);
  const isWaitingForPhone = activePairing?.status === "WAITING";

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Institutional QR & NFC Identity Card"
        description="Opaque revocable QR token & MIFARE Classic 1K NFC card — contains zero personal information (SRS §12.2)."
        size={canManageNfc ? "lg" : "sm"}
      >
        <div className="space-y-4">
          <div
            className={
              canManageNfc
                ? "grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch"
                : ""
            }
          >
            {/* Left: Institutional QR Identity Card (Printable) */}
            <div className="border border-[#E7EBF2] rounded-[12px] p-5 bg-[#F8FAFC] text-center flex flex-col justify-between">
              <div>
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
                      className="w-44 h-44 rounded-[10px] border border-[#E7EBF2] bg-white p-2"
                    />
                  ) : (
                    <div className="w-44 h-44 rounded-[10px] border border-[#E7EBF2] bg-white flex items-center justify-center text-[13px] text-[#94A3B8]">
                      No active QR token
                    </div>
                  )}
                </div>

                <div className="mt-3.5 space-y-1">
                  <div className="text-[16px] font-bold text-[#172033]">
                    {personName}
                  </div>
                  <div className="font-mono text-[13px] font-semibold text-[#243B64]">
                    {personId}
                  </div>
                  {subtitle && (
                    <div className="text-[12px] text-[#64748B]">{subtitle}</div>
                  )}
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#15966A] bg-[#EAF8F1] px-2.5 py-0.5 rounded-full mt-2">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {personType} · Active Token
                  </div>
                </div>
              </div>

              {tokenValue && (
                <div className="mt-4 pt-3 border-t border-[#E7EBF2] flex items-center justify-between gap-2 text-left">
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                      Opaque Token Reference
                    </div>
                    <div className="font-mono text-[11px] text-[#64748B] truncate">
                      {tokenValue}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyToken}
                    className="h-7 px-2 rounded-[6px] border border-[#E7EBF2] bg-white text-[11px] font-medium text-[#172033] hover:bg-[#F1F5F9] inline-flex items-center gap-1 cursor-pointer shrink-0 no-print"
                  >
                    {copied ? (
                      <Check className="h-3 w-3 text-[#15966A]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              )}
            </div>

            {/* Right: NFC Card Connection & Samsung S24 Companion Bridge (Admin/Operator Only) */}
            {canManageNfc && (
              <div
                data-testid="nfc-card-panel"
                className="border border-[#E7EBF2] rounded-[12px] p-4 bg-white flex flex-col justify-between gap-3.5 no-print"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-9 w-9 rounded-[9px] bg-[#EEF2FF] text-[#4263EB] flex items-center justify-center shrink-0">
                        <Nfc className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[14px] font-bold text-[#172033] leading-tight">
                          NFC Smart Card
                        </div>
                        <div className="text-[11px] text-[#64748B] mt-0.5">
                          MIFARE Classic 1K · Unified with QR
                        </div>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                        companionOnline
                          ? "bg-[#EAF8F1] text-[#15966A]"
                          : "bg-[#F1F5F9] text-[#64748B]"
                      }`}
                    >
                      {companionOnline ? (
                        <Wifi className="h-3 w-3" />
                      ) : (
                        <WifiOff className="h-3 w-3" />
                      )}
                      {companionOnline ? "Phone Live" : "Phone Offline"}
                    </span>
                  </div>

                  {/* Active Linked Card Status */}
                  {activeCard ? (
                    <div className="rounded-[10px] border border-[#BCEAD5] bg-[#F2FBF7] p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#0E6245] whitespace-nowrap">
                          <CheckCircle2 className="h-4 w-4 text-[#15966A] shrink-0" />
                          NFC Card Connected
                        </span>
                        <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-white border border-[#BCEAD5] text-[#15966A] whitespace-nowrap shrink-0">
                          {activeCard.writeVerified
                            ? "Chip Written"
                            : "UID Linked"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="text-[#475569]">Card UID</span>
                        <span
                          data-testid="linked-nfc-uid"
                          className="font-mono font-bold text-[#172033]"
                        >
                          {activeCard.cardUid}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        Works seamlessly alongside QR code — Entry by QR + Exit
                        by NFC (or vice versa) with zero conflict.
                      </div>
                      <div className="pt-1 flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleStartRemotePairing}
                          loading={pairingBusy}
                          className="flex-1 text-[12px]"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Replace Card
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleUnlinkCard()}
                          loading={unlinkBusy}
                          className="text-[#D94848] border-[#F8C4C4] hover:bg-[#FFF0F0]"
                          aria-label="Unlink NFC card"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-[10px] border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3.5 text-center space-y-1.5">
                      <CreditCard className="h-6 w-6 text-[#94A3B8] mx-auto" />
                      <div className="text-[12px] font-semibold text-[#334155]">
                        No NFC Card Linked Yet
                      </div>
                      <div className="text-[11px] text-[#64748B] leading-relaxed">
                        Click Tap Card Directly on This Phone or Connect NFC
                        Card to bind a MIFARE Classic 1K card UID.
                      </div>
                    </div>
                  )}

                  {/* Additional Active Cards/Tags (owner's second item) */}
                  {extraCards.map((card) => (
                    <div
                      key={card.nfcCardId}
                      className="rounded-[10px] border border-[#BCEAD5] bg-[#F2FBF7] px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#0E6245]">
                        <CheckCircle2 className="h-4 w-4 text-[#15966A] shrink-0" />
                        {card.label || "NFC Tag"}
                      </span>
                      <span className="font-mono font-bold text-[12px] text-[#172033]">
                        {card.cardUid}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleUnlinkCard(card)}
                        loading={unlinkBusy}
                        className="text-[#D94848] border-[#F8C4C4] hover:bg-[#FFF0F0]"
                        aria-label="Unlink additional NFC item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}

                  {/* Live Waiting / Connecting Banner */}
                  {isWaitingForPhone && (
                    <div
                      data-testid="nfc-pairing-waiting"
                      className="rounded-[10px] border border-[#93C5FD] bg-[#EFF6FF] p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-[12px] font-bold text-[#1E40AF]">
                          <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
                          <span>Connecting… Waiting for Phone Tap</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleCancelRemotePairing}
                          className="text-[#64748B] hover:text-[#172033] p-0.5 rounded cursor-pointer"
                          aria-label="Cancel NFC pairing"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <p className="text-[11px] text-[#1E3A8A] leading-relaxed">
                        Tap the MIFARE Classic 1K card on the back of your{" "}
                        <strong>Samsung S24</strong> companion screen to bind it
                        automatically.
                      </p>
                      {!companionOnline && (
                        <button
                          type="button"
                          onClick={() => setPairModalOpen(true)}
                          className="w-full h-8 rounded-[7px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          <span>Scan QR to Open Samsung S24 Companion</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Direct Phone NFC Scanning Progress */}
                  {directNfcBusy && (
                    <div className="rounded-[10px] border border-[#C7D2FE] bg-[#EEF2FF] p-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[12px] font-semibold text-[#3730A3]">
                        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                        <span>{directNfcPhase}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => directAbortRef.current?.abort()}
                        className="text-[11px] font-semibold text-[#4338CA] underline cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  {/* Status / Error Banner */}
                  {nfcBanner && (
                    <div
                      role="status"
                      className={`rounded-[9px] px-3 py-2 text-[12px] leading-snug border ${
                        nfcBanner.kind === "success"
                          ? "bg-[#EAF8F1] border-[#BCEAD5] text-[#0E6245]"
                          : nfcBanner.kind === "error"
                            ? "bg-[#FFF0F0] border-[#F8C4C4] text-[#9E2A2A]"
                            : "bg-[#F8FAFC] border-[#E2E8F0] text-[#334155]"
                      }`}
                    >
                      {nfcBanner.text}
                    </div>
                  )}

                  {/* Primary Connect Actions */}
                  {!isWaitingForPhone && (
                    <div className="space-y-2">
                      {(!activeCard || canLinkAnother) && (
                        <Button
                          size="sm"
                          onClick={handleStartRemotePairing}
                          loading={pairingBusy}
                          disabled={!tokenValue}
                          className="w-full justify-center"
                          data-testid="connect-nfc-card-btn"
                        >
                          <Nfc className="h-4 w-4" />
                          {activeCard && canLinkAnother
                            ? "Connect Another Tag (via Phone)"
                            : "Connect NFC Card (via Phone)"}
                        </Button>
                      )}

                      {webNfcSupport.supported && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleDirectWebNfcLink}
                          loading={directNfcBusy}
                          className="w-full justify-center border-[#4263EB]/40 text-[#243B64]"
                        >
                          <Smartphone className="h-4 w-4 text-[#4263EB]" />
                          Tap Card Directly on This Phone
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                {/* Footer Companion Helper + Optional USB RFID UID Input */}
                <div className="pt-2.5 border-t border-[#F1F5F9] space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPairModalOpen(true)}
                      className="inline-flex items-center gap-1 font-semibold text-[#4263EB] hover:underline cursor-pointer"
                      data-testid="pair-phone-qr-btn"
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      <span>Pair Phone QR</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowManualUid((prev) => !prev)}
                      className="text-[#64748B] hover:text-[#172033] font-medium cursor-pointer"
                    >
                      {showManualUid
                        ? "Hide USB/Manual UID"
                        : "USB Reader / Manual UID"}
                    </button>
                  </div>

                  {showManualUid && (
                    <form
                      onSubmit={(e) => handleManualUidLink(e, false)}
                      className="flex gap-1.5"
                    >
                      <input
                        value={manualUidInput}
                        onChange={(e) => setManualUidInput(e.target.value)}
                        placeholder="e.g. 04:A1:2B:3C"
                        className="flex-1 h-8 px-2.5 rounded-[7px] border border-[#CBD5E1] font-mono text-[12px] text-[#172033] focus:outline-none focus:border-[#4263EB]"
                      />
                      <Button
                        type="submit"
                        size="sm"
                        loading={manualLinkBusy}
                        disabled={!manualUidInput.trim()}
                      >
                        Link
                      </Button>
                    </form>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 no-print">
            {canRegenerate && onRegenerate ? (
              <Button
                variant="outline"
                size="sm"
                onClick={onRegenerate}
                loading={regenerating}
              >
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

      {canManageNfc && (
        <NfcCompanionPairModal
          open={pairModalOpen}
          onClose={() => setPairModalOpen(false)}
          companionStatus={companionStatusQuery.data}
        />
      )}
    </>
  );
}
