import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  GraduationCap,
  Inbox,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AdmissionInquiry,
  AdmissionInquiryStatus,
  AdmissionOffer,
  WebsiteSettings,
} from '../../types/mms';
import { apiRequest } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import {
  Button,
  Card,
  EmptyState,
  Field,
  LoadingSkeleton,
  Modal,
  PageHeader,
  StatusBadge,
  inputClass,
} from '../../components/ui/primitives';
import { buildSafeTelHref, buildSafeWhatsappHref } from '../../lib/publicWebsite';

const INQUIRY_STATUSES: AdmissionInquiryStatus[] = [
  'New',
  'Contacted',
  'Visited',
  'Admitted',
  'Closed',
];

function inquiryStatusTone(status: AdmissionInquiryStatus): 'info' | 'warning' | 'success' | 'neutral' {
  if (status === 'New') return 'info';
  if (status === 'Contacted' || status === 'Visited') return 'warning';
  if (status === 'Admitted') return 'success';
  return 'neutral';
}

interface ExamHubLearnerLead {
  accountId: string;
  fullName: string;
  phone: string;
  targetTrack: 'class68' | 'ssc' | 'hsc' | 'admission';
  institutionName?: string;
  isMentoriumStudent: boolean;
  examsCompleted: number;
  totalXp: number;
  streakDays: number;
  lastExamDateDhaka?: string;
  createdAt: string;
}

const TRACK_LABELS: Record<ExamHubLearnerLead['targetTrack'], string> = {
  class68: 'Class 6–8',
  ssc: 'SSC (9–10)',
  hsc: 'HSC (11–12)',
  admission: 'Admission',
};

export function WebsiteAdminPage() {
  const { notify, language } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'inquiries' | 'exam-leads' | 'content'>('inquiries');
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Inquiries filter state
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [editingInquiry, setEditingInquiry] = useState<AdmissionInquiry | null>(null);
  const [editInquiryStatus, setEditInquiryStatus] = useState<AdmissionInquiryStatus>('New');
  const [editInquiryNotes, setEditInquiryNotes] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AdmissionInquiry | null>(null);

  // Exam Hub Leads filter state
  const [examLeadTrack, setExamLeadTrack] = useState<string>('all');
  const [examLeadSearch, setExamLeadSearch] = useState('');
  const [copiedPhones, setCopiedPhones] = useState(false);

  // CMS form state
  const [cmsForm, setCmsForm] = useState<WebsiteSettings | null>(null);
  const [offerModalOpen, setOfferModalOpen] = useState(false);
  const [editingOfferIndex, setEditingOfferIndex] = useState<number | null>(null);
  const [offerDraft, setOfferDraft] = useState<AdmissionOffer>({
    offerId: '',
    titleEn: '',
    titleBn: '',
    descriptionEn: '',
    descriptionBn: '',
    labelEn: '',
    labelBn: '',
    validUntil: '',
    active: true,
    createdAt: '',
  });

  const { data: inquiriesRes, isLoading: inquiriesLoading } = useQuery({
    queryKey: ['admin-inquiries', statusFilter, searchTerm],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (searchTerm.trim()) qs.set('search', searchTerm.trim());
      return apiRequest<{ inquiries: AdmissionInquiry[] }>(
        `/inquiries${qs.toString() ? `?${qs.toString()}` : ''}`
      );
    },
  });

  const { data: examLeadsRes, isLoading: examLeadsLoading } = useQuery({
    queryKey: ['admin-exam-hub-leads', examLeadTrack, examLeadSearch],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (examLeadTrack !== 'all') qs.set('track', examLeadTrack);
      if (examLeadSearch.trim()) qs.set('search', examLeadSearch.trim());
      return apiRequest<{ learners: ExamHubLearnerLead[] }>(
        `/exam-hub/learners${qs.toString() ? `?${qs.toString()}` : ''}`
      );
    },
  });

  const { data: websiteRes, isLoading: websiteLoading } = useQuery({
    queryKey: ['admin-website-settings'],
    queryFn: () => apiRequest<{ website: WebsiteSettings }>('/system/website'),
  });

  useEffect(() => {
    if (websiteRes?.data?.website) {
      setCmsForm(websiteRes.data.website);
    }
  }, [websiteRes]);

  const inquiries = inquiriesRes?.data?.inquiries ?? [];
  const examLeads = examLeadsRes?.data?.learners ?? [];

  const updateInquiryMutation = useMutation({
    mutationFn: (payload: { id: string; status?: AdmissionInquiryStatus; notes?: string }) =>
      apiRequest<{ inquiry: AdmissionInquiry }>(`/inquiries/${payload.id}`, {
        method: 'PATCH',
        body: { status: payload.status, notes: payload.notes },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['admin-inquiries'] });
      setEditingInquiry(null);
    },
    onError: (err: Error) =>
      notify({ variant: 'error', title: 'Update failed', description: err.message }),
  });

  const deleteInquiryMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/inquiries/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['admin-inquiries'] });
      setDeleteTarget(null);
    },
    onError: (err: Error) =>
      notify({ variant: 'error', title: 'Delete failed', description: err.message }),
  });

  const saveCmsMutation = useMutation({
    mutationFn: (payload: Partial<WebsiteSettings>) =>
      apiRequest<{ website: WebsiteSettings }>('/system/website', {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: (res) => {
      if (res.data?.website) {
        setCmsForm(res.data.website);
        queryClient.setQueryData(['admin-website-settings'], res);
      }
      notify({
        variant: 'success',
        title: language === 'bn' ? 'পাবলিক ওয়েবসাইট আপডেট হয়েছে' : 'Public Website Updated',
        description: res.message,
      });
      queryClient.invalidateQueries({ queryKey: ['public-website'] });
    },
    onError: (err: Error) =>
      notify({ variant: 'error', title: 'Could not save website settings', description: err.message }),
  });

  const handleCopyWebsiteUrl = () => {
    const url = `${window.location.origin}/`;
    navigator.clipboard?.writeText(url);
    setCopiedUrl(true);
    notify({ variant: 'success', title: 'Public website URL copied', description: url });
    window.setTimeout(() => setCopiedUrl(false), 2000);
  };

  const openNewOfferModal = () => {
    setEditingOfferIndex(null);
    setOfferDraft({
      offerId: `OFR-${Date.now().toString().slice(-4)}`,
      titleEn: '',
      titleBn: '',
      descriptionEn: '',
      descriptionBn: '',
      labelEn: 'Admission Offer',
      labelBn: 'ভর্তি সুবিধা',
      validUntil: '',
      active: true,
      createdAt: new Date().toISOString(),
    });
    setOfferModalOpen(true);
  };

  const openEditOfferModal = (offer: AdmissionOffer, idx: number) => {
    setEditingOfferIndex(idx);
    setOfferDraft({ ...offer });
    setOfferModalOpen(true);
  };

  const handleSaveOfferModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmsForm) return;
    if (
      !offerDraft.titleEn.trim() ||
      !offerDraft.titleBn.trim() ||
      !offerDraft.descriptionEn.trim() ||
      !offerDraft.descriptionBn.trim()
    ) {
      notify({
        variant: 'error',
        title: 'Fill both English and Bangla titles and descriptions',
      });
      return;
    }

    const nextOffers = [...(cmsForm.offers || [])];
    if (editingOfferIndex !== null) {
      nextOffers[editingOfferIndex] = { ...offerDraft };
    } else {
      nextOffers.unshift({ ...offerDraft });
    }
    setCmsForm({ ...cmsForm, offers: nextOffers });
    setOfferModalOpen(false);
    saveCmsMutation.mutate({ offers: nextOffers });
  };

  const handleToggleOfferActive = (idx: number) => {
    if (!cmsForm) return;
    const nextOffers = cmsForm.offers.map((o, i) => (i === idx ? { ...o, active: !o.active } : o));
    setCmsForm({ ...cmsForm, offers: nextOffers });
    saveCmsMutation.mutate({ offers: nextOffers });
  };

  const handleDeleteOffer = (idx: number) => {
    if (!cmsForm) return;
    const nextOffers = cmsForm.offers.filter((_, i) => i !== idx);
    setCmsForm({ ...cmsForm, offers: nextOffers });
    saveCmsMutation.mutate({ offers: nextOffers });
  };

  const handleSaveContentForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmsForm) return;
    saveCmsMutation.mutate({
      taglineEn: cmsForm.taglineEn,
      taglineBn: cmsForm.taglineBn,
      aboutEn: cmsForm.aboutEn,
      aboutBn: cmsForm.aboutBn,
      helplinePhone: cmsForm.helplinePhone,
      secondaryPhone: cmsForm.secondaryPhone || '',
      whatsappNumber: cmsForm.whatsappNumber,
      email: cmsForm.email || '',
      addressEn: cmsForm.addressEn,
      addressBn: cmsForm.addressBn,
      officeHoursEn: cmsForm.officeHoursEn,
      officeHoursBn: cmsForm.officeHoursBn,
      noticeBannerEnabled: cmsForm.noticeBannerEnabled,
      noticeBannerEn: cmsForm.noticeBannerEn,
      noticeBannerBn: cmsForm.noticeBannerBn,
    });
  };

  const newInquiryCount = inquiries.filter((i) => i.status === 'New').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={language === 'bn' ? 'পাবলিক ওয়েবসাইট ও ভর্তি অনুসন্ধান' : 'Public Website & Admissions Hub'}
        description={
          language === 'bn'
            ? 'পাবলিক ওয়েবসাইটের হেল্পলাইন, নোটিশ ব্যানার ও ভর্তি অফার পরিচালনা করুন এবং ওয়েবসাইট থেকে আসা ভর্তি অনুসন্ধান দেখুন।'
            : 'Manage public website helpline, notice banner, admission offers, and follow up on incoming admission inquiries.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleCopyWebsiteUrl}>
              {copiedUrl ? <Check className="h-4 w-4 text-[#15966A]" /> : <Copy className="h-4 w-4" />}
              <span>{copiedUrl ? 'Copied' : 'Copy Website Link'}</span>
            </Button>
            <Link to="/">
              <Button size="sm">
                <ExternalLink className="h-4 w-4" />
                <span>Open Public Website</span>
              </Button>
            </Link>
          </div>
        }
      />

      {websiteRes?.meta?.demoData && (
        <Card className="p-4 border-[#FDE68A] bg-[#FFFBEB] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-[13px] text-[#92400E]">
            <p className="font-semibold text-[#78350F]">
              {language === 'bn'
                ? 'এই পরিবেশে এখনো আপনার রিয়েল Google Sheet সংযুক্ত নেই'
                : 'Your live Google Sheet is not connected in this preview environment'}
            </p>
            <p className="mt-0.5">
              {language === 'bn'
                ? 'এখন স্টার্টার ডেমো ডেটা দেখাচ্ছে। আপনার আসল কোর্স ও ব্যাচ পাবলিক ওয়েবসাইটে দেখাতে Google Sheets Integration-এ গিয়ে আপনার Apps Script URL সংযুক্ত করে ডেটা Pull করুন (অথবা Netlify-তে ডিপ্লয় করুন যেখানে আপনার Google Sheet ইতিমধ্যে সংযুক্ত আছে)।'
                : 'Starter demo data is currently active here. Connect your Apps Script URL and pull your real courses & batches from Google Sheets, or deploy to your live Netlify site where Google Sheets is already configured.'}
            </p>
          </div>
          <Link to="/mms-administration/system/google-sheets" className="shrink-0">
            <Button size="sm" variant="outline">
              {language === 'bn' ? 'Google Sheet সংযুক্ত করুন' : 'Connect Google Sheet'}
            </Button>
          </Link>
        </Card>
      )}

      {/* Tab Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E7EBF2] pb-3" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'inquiries'}
          onClick={() => setActiveTab('inquiries')}
          className={`h-9 px-4 rounded-[8px] text-[13.5px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors ${
            activeTab === 'inquiries'
              ? 'bg-[#243B64] text-white'
              : 'bg-white border border-[#E7EBF2] text-[#64748B] hover:text-[#172033]'
          }`}
        >
          <Inbox className="h-4 w-4" />
          <span>Admission Inquiries</span>
          {newInquiryCount > 0 && (
            <span className="px-1.5 py-0.5 text-[11px] font-bold rounded bg-[#4263EB] text-white tabular-nums">
              {newInquiryCount}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'exam-leads'}
          onClick={() => setActiveTab('exam-leads')}
          className={`h-9 px-4 rounded-[8px] text-[13.5px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors ${
            activeTab === 'exam-leads'
              ? 'bg-[#243B64] text-white'
              : 'bg-white border border-[#E7EBF2] text-[#64748B] hover:text-[#172033]'
          }`}
        >
          <GraduationCap className="h-4 w-4" />
          <span>Exam Hub Leads</span>
          {examLeads.length > 0 && (
            <span className="px-1.5 py-0.5 text-[11px] font-bold rounded bg-[#059669] text-white tabular-nums">
              {examLeads.length}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'content'}
          onClick={() => setActiveTab('content')}
          className={`h-9 px-4 rounded-[8px] text-[13.5px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors ${
            activeTab === 'content'
              ? 'bg-[#243B64] text-white'
              : 'bg-white border border-[#E7EBF2] text-[#64748B] hover:text-[#172033]'
          }`}
        >
          <Globe className="h-4 w-4" />
          <span>Website Content &amp; Offers</span>
        </button>
      </div>

      {/* TAB 1: ADMISSION INQUIRIES INBOX */}
      {activeTab === 'inquiries' && (
        <div className="space-y-4">
          <Card className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {['ALL', ...INQUIRY_STATUSES].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`h-8 px-3 rounded-[8px] text-[12.5px] font-semibold cursor-pointer transition-colors ${
                    statusFilter === st
                      ? 'bg-[#EEF2FF] text-[#4263EB] border border-[#C7D2FE]'
                      : 'bg-[#F8FAFC] text-[#64748B] border border-transparent hover:text-[#172033]'
                  }`}
                >
                  {st === 'ALL' ? 'All' : st}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search student, phone, course..."
                aria-label="Search admission inquiries"
                className="w-full h-9 pl-9 pr-3 rounded-[8px] border border-[#E7EBF2] bg-[#F8FAFC] text-[13px] focus:outline-none focus:bg-white focus:border-[#4263EB]"
              />
            </div>
          </Card>

          <Card className="overflow-hidden">
            {inquiriesLoading ? (
              <div className="p-6">
                <LoadingSkeleton rows={4} />
              </div>
            ) : inquiries.length === 0 ? (
              <EmptyState
                title="No admission inquiries found"
                description="Leads submitted through your public institutional website (/) will appear here automatically."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E7EBF2] bg-[#F8FAFC] text-[12px] font-semibold text-[#64748B]">
                      <th className="px-4 py-3">ID &amp; Date</th>
                      <th className="px-4 py-3">Student &amp; Class</th>
                      <th className="px-4 py-3">Contact</th>
                      <th className="px-4 py-3">Course / Batch Interest</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7EBF2] text-[13.5px]">
                    {inquiries.map((inq) => (
                      <tr key={inq.inquiryId} className="hover:bg-[#F8FAFC]/70">
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <p className="font-mono font-semibold text-[#4263EB] text-[12.5px]">
                            {inq.inquiryId}
                          </p>
                          <p className="text-[11.5px] text-[#64748B] mt-0.5">
                            {new Date(inq.createdAt).toLocaleDateString()}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-[#172033]">{inq.studentName}</p>
                          <p className="text-[12px] text-[#64748B]">{inq.studentClass}</p>
                          {inq.message && (
                            <p className="text-[12px] text-[#475569] mt-1 max-w-xs line-clamp-2">
                              “{inq.message}”
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <p className="font-mono text-[13px] font-medium text-[#172033]">{inq.phone}</p>
                          <div className="flex items-center gap-2 mt-1.5">
                            <a
                              href={buildSafeTelHref(inq.phone)}
                              className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#243B64] hover:text-[#4263EB]"
                            >
                              <Phone className="h-3 w-3" />
                              Call
                            </a>
                            <a
                              href={buildSafeWhatsappHref(
                                inq.phone,
                                `Assalamu Alaikum ${inq.studentName}, this is Mentorium Admissions Office regarding your inquiry (${inq.inquiryId}).`
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#15803D] hover:underline"
                            >
                              <MessageCircle className="h-3 w-3" />
                              WhatsApp
                            </a>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="text-[13px] font-medium text-[#172033]">
                            {inq.courseInterest || 'General Inquiry'}
                          </p>
                          {inq.batchInterest && (
                            <p className="text-[12px] text-[#64748B]">{inq.batchInterest}</p>
                          )}
                          {inq.notes && (
                            <p className="text-[11.5px] text-[#4263EB] mt-1">Note: {inq.notes}</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <StatusBadge status={inq.status} tone={inquiryStatusTone(inq.status)} />
                            <select
                              aria-label={`Change status for ${inq.inquiryId}`}
                              value={inq.status}
                              onChange={(e) =>
                                updateInquiryMutation.mutate({
                                  id: inq.inquiryId,
                                  status: e.target.value as AdmissionInquiryStatus,
                                })
                              }
                              className="h-7 px-2 rounded-[6px] border border-[#E7EBF2] bg-white text-[12px] text-[#172033]"
                            >
                              {INQUIRY_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              aria-label={`Edit notes for ${inq.inquiryId}`}
                              onClick={() => {
                                setEditingInquiry(inq);
                                setEditInquiryStatus(inq.status);
                                setEditInquiryNotes(inq.notes || '');
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Notes</span>
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              aria-label={`Delete inquiry ${inq.inquiryId}`}
                              onClick={() => setDeleteTarget(inq)}
                              className="text-[#D94848] hover:bg-[#FFF0F0] hover:border-[#FAD4D4]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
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
      )}

      {/* TAB 2: EXAM HUB REGISTERED LEARNER CONTACTS (FOR PROMOTIONAL OFFERS) */}
      {activeTab === 'exam-leads' && (
        <div className="space-y-4">
          <Card className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', 'All Tracks'],
                  ['class68', 'Class 6–8'],
                  ['ssc', 'SSC'],
                  ['hsc', 'HSC'],
                  ['admission', 'Admission'],
                ] as const
              ).map(([trackKey, label]) => (
                <button
                  key={trackKey}
                  type="button"
                  onClick={() => setExamLeadTrack(trackKey)}
                  className={`h-8 px-3 rounded-[8px] text-[12.5px] font-semibold cursor-pointer transition-colors ${
                    examLeadTrack === trackKey
                      ? 'bg-[#EEF2FF] text-[#4263EB] border border-[#C7D2FE]'
                      : 'bg-[#F8FAFC] text-[#64748B] border border-transparent hover:text-[#172033]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={examLeadSearch}
                  onChange={(e) => setExamLeadSearch(e.target.value)}
                  placeholder="Search name, mobile, institution..."
                  aria-label="Search exam hub leads"
                  className={`${inputClass} pl-9`}
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={examLeads.length === 0}
                onClick={async () => {
                  const uniquePhones = Array.from(new Set(examLeads.map((l) => l.phone))).join(', ');
                  try {
                    await navigator.clipboard.writeText(uniquePhones);
                    setCopiedPhones(true);
                    notify({
                      variant: 'success',
                      title: 'Mobile numbers copied',
                      description: `Copied ${examLeads.length} mobile number(s) for promotional campaigns.`,
                    });
                    window.setTimeout(() => setCopiedPhones(false), 2200);
                  } catch {
                    notify({
                      variant: 'error',
                      title: 'Copy failed',
                      description: 'Could not access clipboard.',
                    });
                  }
                }}
              >
                {copiedPhones ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedPhones ? 'Copied!' : 'Copy All Numbers'}</span>
              </Button>
            </div>
          </Card>

          <Card className="overflow-hidden">
            {examLeadsLoading ? (
              <div className="p-5">
                <LoadingSkeleton rows={5} />
              </div>
            ) : examLeads.length === 0 ? (
              <EmptyState
                title="No Exam Hub registrations yet"
                description="Students who register with their mobile number on /exam will appear here for counseling and promotional offers."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E7EBF2] bg-[#F8FAFC] text-[12px] font-semibold text-[#64748B] uppercase tracking-wider">
                      <th className="py-3 px-4">Learner</th>
                      <th className="py-3 px-4">Mobile Number</th>
                      <th className="py-3 px-4">Target Track</th>
                      <th className="py-3 px-4">Activity</th>
                      <th className="py-3 px-4">Registered</th>
                      <th className="py-3 px-4 text-right">Quick Outreach</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F7] text-[13.5px]">
                    {examLeads.map((lead) => (
                      <tr key={lead.accountId} className="hover:bg-[#F8FAFC]/80">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#172033]">{lead.fullName}</div>
                          {lead.institutionName && (
                            <div className="text-[12px] text-[#64748B]">{lead.institutionName}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-[13px] font-semibold text-[#243B64] tabular-nums">
                          {lead.phone}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusBadge
                            status={TRACK_LABELS[lead.targetTrack] || lead.targetTrack}
                            tone="info"
                          />
                        </td>
                        <td className="py-3.5 px-4 text-[12.5px] text-[#475569] tabular-nums">
                          {lead.examsCompleted} exams · {lead.totalXp} XP
                        </td>
                        <td className="py-3.5 px-4 text-[12.5px] text-[#64748B] tabular-nums">
                          {new Date(lead.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <a
                              href={buildSafeTelHref(lead.phone)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#E7EBF2] bg-white text-[#243B64] hover:bg-[#F1F5F9]"
                              aria-label={`Call ${lead.fullName}`}
                            >
                              <Phone className="h-3.5 w-3.5" />
                            </a>
                            <a
                              href={buildSafeWhatsappHref(
                                lead.phone,
                                `Assalamu Alaikum ${lead.fullName}, Mentorium Exam Hub theke shubheccha!`,
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] hover:bg-[#DCFCE7]"
                              aria-label={`WhatsApp ${lead.fullName}`}
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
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
      )}

      {/* TAB 3: WEBSITE CONTENT & ADMISSION OFFERS CMS */}
      {activeTab === 'content' && (
        <div className="space-y-6">
          {websiteLoading || !cmsForm ? (
            <Card className="p-6">
              <LoadingSkeleton rows={6} />
            </Card>
          ) : (
            <>
              <Card className="p-5 sm:p-6">
                <div className="mb-5">
                  <h2 className="text-[16px] font-semibold text-[#243B64]">
                    Public Contact, Notice Banner &amp; Institutional Copy
                  </h2>
                  <p className="text-[13px] text-[#64748B] mt-0.5">
                    Active courses and PUBLIC active batches sync automatically from MMS without displaying fee amounts.
                  </p>
                </div>

                <form onSubmit={handleSaveContentForm} className="space-y-5">
                  {/* Contact Channels */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <Field label="Helpline Phone (Call for Fees)" htmlFor="cms-helpline" required>
                      <input
                        id="cms-helpline"
                        type="text"
                        value={cmsForm.helplinePhone}
                        onChange={(e) => setCmsForm({ ...cmsForm, helplinePhone: e.target.value })}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Secondary Phone (Optional)" htmlFor="cms-secondary">
                      <input
                        id="cms-secondary"
                        type="text"
                        value={cmsForm.secondaryPhone || ''}
                        onChange={(e) => setCmsForm({ ...cmsForm, secondaryPhone: e.target.value })}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="WhatsApp Number" htmlFor="cms-whatsapp" required>
                      <input
                        id="cms-whatsapp"
                        type="text"
                        value={cmsForm.whatsappNumber}
                        onChange={(e) => setCmsForm({ ...cmsForm, whatsappNumber: e.target.value })}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Public Email (Optional)" htmlFor="cms-email">
                      <input
                        id="cms-email"
                        type="email"
                        value={cmsForm.email || ''}
                        onChange={(e) => setCmsForm({ ...cmsForm, email: e.target.value })}
                        className={inputClass}
                      />
                    </Field>
                  </div>

                  {/* Notice Banner */}
                  <div className="p-4 rounded-[12px] border border-[#E7EBF2] bg-[#F8FAFC] space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-[#D99020]" />
                        <span className="text-[13.5px] font-semibold text-[#243B64]">
                          Top Announcement / Notice Banner
                        </span>
                      </div>
                      <label className="inline-flex items-center gap-2 text-[13px] font-medium text-[#172033] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cmsForm.noticeBannerEnabled}
                          onChange={(e) =>
                            setCmsForm({ ...cmsForm, noticeBannerEnabled: e.target.checked })
                          }
                          className="h-4 w-4 rounded border-[#CBD5E1]"
                        />
                        Show on Public Website
                      </label>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <Field label="Notice Banner (বাংলা)" htmlFor="cms-notice-bn">
                        <input
                          id="cms-notice-bn"
                          type="text"
                          value={cmsForm.noticeBannerBn}
                          onChange={(e) => setCmsForm({ ...cmsForm, noticeBannerBn: e.target.value })}
                          className={inputClass}
                        />
                      </Field>
                      <Field label="Notice Banner (English)" htmlFor="cms-notice-en">
                        <input
                          id="cms-notice-en"
                          type="text"
                          value={cmsForm.noticeBannerEn}
                          onChange={(e) => setCmsForm({ ...cmsForm, noticeBannerEn: e.target.value })}
                          className={inputClass}
                        />
                      </Field>
                    </div>
                  </div>

                  {/* Tagline & About */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Field label="Hero Tagline (বাংলা)" htmlFor="cms-tagline-bn" required>
                      <input
                        id="cms-tagline-bn"
                        type="text"
                        value={cmsForm.taglineBn}
                        onChange={(e) => setCmsForm({ ...cmsForm, taglineBn: e.target.value })}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Hero Tagline (English)" htmlFor="cms-tagline-en" required>
                      <input
                        id="cms-tagline-en"
                        type="text"
                        value={cmsForm.taglineEn}
                        onChange={(e) => setCmsForm({ ...cmsForm, taglineEn: e.target.value })}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="About Mentorium (বাংলা)" htmlFor="cms-about-bn" required>
                      <textarea
                        id="cms-about-bn"
                        rows={3}
                        value={cmsForm.aboutBn}
                        onChange={(e) => setCmsForm({ ...cmsForm, aboutBn: e.target.value })}
                        className={`${inputClass} h-auto py-2`}
                      />
                    </Field>
                    <Field label="About Mentorium (English)" htmlFor="cms-about-en" required>
                      <textarea
                        id="cms-about-en"
                        rows={3}
                        value={cmsForm.aboutEn}
                        onChange={(e) => setCmsForm({ ...cmsForm, aboutEn: e.target.value })}
                        className={`${inputClass} h-auto py-2`}
                      />
                    </Field>
                  </div>

                  {/* Campus Address & Office Hours */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Field label="Campus Address (বাংলা)" htmlFor="cms-addr-bn" required>
                      <input
                        id="cms-addr-bn"
                        type="text"
                        value={cmsForm.addressBn}
                        onChange={(e) => setCmsForm({ ...cmsForm, addressBn: e.target.value })}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Campus Address (English)" htmlFor="cms-addr-en" required>
                      <input
                        id="cms-addr-en"
                        type="text"
                        value={cmsForm.addressEn}
                        onChange={(e) => setCmsForm({ ...cmsForm, addressEn: e.target.value })}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Office Hours (বাংলা)" htmlFor="cms-hours-bn" required>
                      <input
                        id="cms-hours-bn"
                        type="text"
                        value={cmsForm.officeHoursBn}
                        onChange={(e) => setCmsForm({ ...cmsForm, officeHoursBn: e.target.value })}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Office Hours (English)" htmlFor="cms-hours-en" required>
                      <input
                        id="cms-hours-en"
                        type="text"
                        value={cmsForm.officeHoursEn}
                        onChange={(e) => setCmsForm({ ...cmsForm, officeHoursEn: e.target.value })}
                        className={inputClass}
                      />
                    </Field>
                  </div>

                  <div className="flex justify-end pt-2 border-t border-[#E7EBF2]">
                    <Button type="submit" loading={saveCmsMutation.isPending}>
                      Save Website Content
                    </Button>
                  </div>
                </form>
              </Card>

              {/* ADMISSION OFFERS & DISCOUNTS MANAGER */}
              <Card className="p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                  <div>
                    <h2 className="text-[16px] font-semibold text-[#243B64]">
                      Admission Discounts, Concessions &amp; Scholarship Offers
                    </h2>
                    <p className="text-[13px] text-[#64748B] mt-0.5">
                      Highlighted publicly on the website without revealing private fee tables.
                    </p>
                  </div>
                  <Button size="sm" onClick={openNewOfferModal}>
                    <Plus className="h-4 w-4" />
                    <span>Add Offer</span>
                  </Button>
                </div>

                {cmsForm.offers.length === 0 ? (
                  <EmptyState
                    title="No admission offers configured"
                    description="Add an Early Bird, Sibling Concession, or Merit Scholarship card to highlight on the public website."
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {cmsForm.offers.map((offer, idx) => (
                      <div
                        key={offer.offerId}
                        className="rounded-[12px] border border-[#E7EBF2] bg-[#F8FAFC] p-4 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <StatusBadge
                              status={offer.active ? 'Active' : 'Hidden'}
                              tone={offer.active ? 'success' : 'neutral'}
                            />
                            <span className="text-[11.5px] text-[#64748B] font-mono">{offer.offerId}</span>
                          </div>
                          <h3 className="mt-2 font-semibold text-[#172033] text-[14.5px]">
                            {offer.titleBn}
                          </h3>
                          <p className="text-[12.5px] font-medium text-[#475569]">{offer.titleEn}</p>
                          <p className="mt-2 text-[12.5px] text-[#64748B] line-clamp-3">
                            {offer.descriptionBn}
                          </p>
                        </div>

                        <div className="pt-3 border-t border-[#E7EBF2] flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleOfferActive(idx)}
                            className="text-[12px] font-semibold text-[#4263EB] hover:underline cursor-pointer"
                          >
                            {offer.active ? 'Hide' : 'Activate'}
                          </button>
                          <div className="flex items-center gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              aria-label={`Edit offer ${offer.offerId}`}
                              onClick={() => openEditOfferModal(offer, idx)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              aria-label={`Delete offer ${offer.offerId}`}
                              onClick={() => handleDeleteOffer(idx)}
                              className="text-[#D94848] hover:bg-[#FFF0F0]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </>
          )}
        </div>
      )}

      {/* Edit Inquiry Notes Modal */}
      <Modal
        open={Boolean(editingInquiry)}
        onClose={() => setEditingInquiry(null)}
        title={`Follow-up Notes — ${editingInquiry?.inquiryId || ''}`}
      >
        {editingInquiry && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateInquiryMutation.mutate({
                id: editingInquiry.inquiryId,
                status: editInquiryStatus,
                notes: editInquiryNotes,
              });
            }}
            className="space-y-4"
          >
            <div className="text-[13px] text-[#475569] bg-[#F8FAFC] rounded-[8px] p-3 border border-[#E7EBF2]">
              <p className="font-semibold text-[#172033]">
                {editingInquiry.studentName} ({editingInquiry.studentClass})
              </p>
              <p className="font-mono mt-0.5">{editingInquiry.phone}</p>
            </div>
            <Field label="Lead Status" htmlFor="edit-inq-status">
              <select
                id="edit-inq-status"
                value={editInquiryStatus}
                onChange={(e) => setEditInquiryStatus(e.target.value as AdmissionInquiryStatus)}
                className={inputClass}
              >
                {INQUIRY_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Admin Follow-up Notes" htmlFor="edit-inq-notes">
              <textarea
                id="edit-inq-notes"
                rows={4}
                value={editInquiryNotes}
                onChange={(e) => setEditInquiryNotes(e.target.value)}
                placeholder="e.g. Called guardian, scheduled campus visit on Sunday at 4 PM"
                className={`${inputClass} h-auto py-2`}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditingInquiry(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={updateInquiryMutation.isPending}>
                Save Update
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Add / Edit Admission Offer Modal */}
      <Modal
        open={offerModalOpen}
        onClose={() => setOfferModalOpen(false)}
        title={editingOfferIndex !== null ? 'Edit Admission Offer' : 'Add Admission Offer'}
      >
        <form onSubmit={handleSaveOfferModal} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Title (বাংলা)" htmlFor="offer-title-bn" required>
              <input
                id="offer-title-bn"
                type="text"
                value={offerDraft.titleBn}
                onChange={(e) => setOfferDraft({ ...offerDraft, titleBn: e.target.value })}
                placeholder="যেমন: আর্লি বার্ড ভর্তি সুবিধা"
                className={inputClass}
              />
            </Field>
            <Field label="Title (English)" htmlFor="offer-title-en" required>
              <input
                id="offer-title-en"
                type="text"
                value={offerDraft.titleEn}
                onChange={(e) => setOfferDraft({ ...offerDraft, titleEn: e.target.value })}
                placeholder="e.g. Early Bird Admission Benefit"
                className={inputClass}
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Label (বাংলা)" htmlFor="offer-label-bn">
              <input
                id="offer-label-bn"
                type="text"
                value={offerDraft.labelBn || ''}
                onChange={(e) => setOfferDraft({ ...offerDraft, labelBn: e.target.value })}
                placeholder="ভর্তি সুবিধা"
                className={inputClass}
              />
            </Field>
            <Field label="Label (English)" htmlFor="offer-label-en">
              <input
                id="offer-label-en"
                type="text"
                value={offerDraft.labelEn || ''}
                onChange={(e) => setOfferDraft({ ...offerDraft, labelEn: e.target.value })}
                placeholder="Admission Offer"
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="Description (বাংলা)" htmlFor="offer-desc-bn" required>
            <textarea
              id="offer-desc-bn"
              rows={2}
              value={offerDraft.descriptionBn}
              onChange={(e) => setOfferDraft({ ...offerDraft, descriptionBn: e.target.value })}
              className={`${inputClass} h-auto py-2`}
            />
          </Field>
          <Field label="Description (English)" htmlFor="offer-desc-en" required>
            <textarea
              id="offer-desc-en"
              rows={2}
              value={offerDraft.descriptionEn}
              onChange={(e) => setOfferDraft({ ...offerDraft, descriptionEn: e.target.value })}
              className={`${inputClass} h-auto py-2`}
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <Field label="Validity Note (Optional)" htmlFor="offer-valid">
              <input
                id="offer-valid"
                type="text"
                value={offerDraft.validUntil || ''}
                onChange={(e) => setOfferDraft({ ...offerDraft, validUntil: e.target.value })}
                placeholder="e.g. Limited seats per batch"
                className={inputClass}
              />
            </Field>
            <label className="inline-flex items-center gap-2 text-[13.5px] font-medium text-[#172033] pt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={offerDraft.active}
                onChange={(e) => setOfferDraft({ ...offerDraft, active: e.target.checked })}
                className="h-4 w-4 rounded border-[#CBD5E1]"
              />
              Display publicly on website
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOfferModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saveCmsMutation.isPending}>
              {editingOfferIndex !== null ? 'Update Offer' : 'Add Offer'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Inquiry Confirmation */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete inquiry ${deleteTarget?.inquiryId || ''}?`}
        description={`This will permanently remove the admission inquiry from ${deleteTarget?.studentName || ''}.`}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={deleteInquiryMutation.isPending}
              onClick={() => {
                if (deleteTarget) deleteInquiryMutation.mutate(deleteTarget.inquiryId);
              }}
            >
              Delete Inquiry
            </Button>
          </div>
        }
      >
        <p className="text-[13.5px] text-[#475569]">
          Are you sure you want to permanently delete this inquiry record? This action cannot be undone.
        </p>
      </Modal>
    </div>
  );
}
