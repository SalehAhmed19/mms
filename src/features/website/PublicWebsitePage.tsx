import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { PublicWebsitePayload } from '../../types/mms';
import { apiRequest } from '../../services/api/apiClient';
import {
  buildSafeTelHref,
  buildSafeWhatsappHref,
  DEFAULT_WEBSITE_SETTINGS,
} from '../../lib/publicWebsite';
import heroStudyImg from '../../assets/images/mentorium_hero_study_1796169834061.jpg';
import campusMentorshipImg from '../../assets/images/mentorium_campus_mentorship_1796169835851.jpg';

type SiteLang = 'bn' | 'en';

const COPY = {
  bn: {
    nav: {
      courses: 'কোর্সসমূহ',
      batches: 'ব্যাচসমূহ',
      offers: 'ভর্তি সুবিধা',
      contact: 'যোগাযোগ',
      callNow: 'কল করুন',
    },
    hero: {
      subtitleTag: 'ইনস্টিটিউট অফ এক্সিলেন্স · ঢাকা',
      headline: 'নিয়মিত পাঠদান, সঠিক দিকনির্দেশনা ও একাডেমিক উৎকর্ষতা',
      callForFees: 'ফি জানতে কল করুন',
      whatsappCta: 'হোয়াটসঅ্যাপে জানুন',
      inquiryLink: 'ভর্তি অনুসন্ধান ফর্ম পূরণ করুন',
      feePolicyNote: 'প্রতিটি কোর্স ও ব্যাচের হালনাগাদ ফি জানতে সরাসরি কল বা হোয়াটসঅ্যাপ করুন।',
    },
    highlights: [
      {
        num: '০১.',
        title: 'বোর্ড সিলেবাসভিত্তিক সুশৃঙ্খল পাঠদান',
        desc: 'কনসেপ্ট ক্লিয়ার ক্লাস, সাপ্তাহিক কুইজ ও মাসিক মডেল টেস্টের মাধ্যমে ধারাবাহিক প্রস্তুতি।',
      },
      {
        num: '০২.',
        title: 'কিউআর উপস্থিতি ও অভিভাবক স্বচ্ছতা',
        desc: 'ডিজিটাল উপস্থিতি রেকর্ড, পরীক্ষার রিপোর্ট কার্ড এবং অভিভাবকদের সাথে নিয়মিত যোগাযোগ।',
      },
      {
        num: '০৩.',
        title: 'সীমিত আসনের ফোকাসড ব্যাচ',
        desc: 'প্রতিটি শিক্ষার্থীর অগ্রগতি ব্যক্তিগতভাবে পর্যবেক্ষণ ও দুর্বল বিষয়ে বিশেষ সহায়তা।',
      },
    ],
    offers: {
      eyebrow: 'ভর্তি ডিসকাউন্ট ও বৃত্তি',
      heading: 'ভর্তি সুবিধা ও বিশেষ অফারসমূহ',
      sub: 'যোগ্যতা ও বিস্তারিত শর্তাবলি জানতে আমাদের হেল্পলাইনে কল করুন।',
      callBtn: 'বিস্তারিত জানতে কল করুন',
      inquireBtn: 'অনুসন্ধান করুন',
    },
    courses: {
      eyebrow: 'একাডেমিক প্রোগ্রাম',
      heading: 'চলমান কোর্সসমূহ',
      sub: 'আমাদের সক্রিয় একাডেমিক প্রোগ্রামগুলো দেখুন। প্রতিটি কোর্সের ফি জানতে সরাসরি যোগাযোগ করুন।',
      activeBatches: 'সক্রিয় ব্যাচ',
      subjectsLabel: 'বিষয়সমূহ:',
      feeLabel: 'ফি জানতে কল করুন',
      whatsappBtn: 'হোয়াটসঅ্যাপ',
      inquireBtn: 'ভর্তি অনুসন্ধান',
      empty: 'এই মুহূর্তে কোনো সক্রিয় কোর্স প্রকাশিত নেই। নতুন ব্যাচের তথ্যের জন্য কল করুন।',
    },
    batches: {
      eyebrow: 'ক্লাস শিডিউল',
      heading: 'পাবলিক ব্যাচ ও ক্লাস সময়সূচি',
      sub: 'শ্রেণি অনুযায়ী আপনার উপযুক্ত ব্যাচ বেছে নিন। আসন ও ফি জানতে কল বা হোয়াটসঅ্যাপ করুন।',
      allClasses: 'সকল শ্রেণি',
      searchPlaceholder: 'ব্যাচ, কোর্স বা বিষয় খুঁজুন...',
      scheduleLabel: 'সময়সূচি',
      startLabel: 'শুরুর তারিখ',
      feeNotice: 'ফি জানতে কল করুন',
      inquireBtn: 'আসন ও ফি জানুন',
      empty: 'নির্বাচিত ফিল্টারে কোনো পাবলিক ব্যাচ পাওয়া যায়নি।',
    },
    about: {
      eyebrow: 'প্রতিষ্ঠান পরিচিতি',
      heading: 'কেন মেন্টোরিয়াম?',
      addressTitle: 'ক্যাম্পাস ঠিকানা',
      hoursTitle: 'অফিস সময়',
      helplineTitle: 'হেল্পলাইন নম্বর',
      emailTitle: 'ইমেইল',
    },
    contact: {
      eyebrow: 'ভর্তি ও ফি অনুসন্ধান',
      heading: 'ভর্তি বা ফি সংক্রান্ত যেকোনো প্রশ্নে যোগাযোগ করুন',
      sub: 'ফর্মটি পূরণ করলে আমাদের অ্যাডমিশন টিম শীঘ্রই আপনাকে কল করে ব্যাচ ও ফি সম্পর্কে বিস্তারিত জানাবে।',
      directCallTitle: 'সরাসরি হেল্পলাইনে কল করুন',
      directCallSub: 'কোর্স, ব্যাচ ও মাসিক ফি সম্পর্কে তাৎক্ষণিক তথ্য পান।',
      whatsappTitle: 'হোয়াটসঅ্যাপে মেসেজ দিন',
      whatsappSub: 'আপনার শ্রেণি ও পছন্দের ব্যাচ লিখে সরাসরি চ্যাট শুরু করুন।',
      formTitle: 'ভর্তি অনুসন্ধান ফর্ম',
      nameLabel: 'শিক্ষার্থীর নাম',
      namePlaceholder: 'যেমন: আরিফুল ইসলাম',
      classLabel: 'শ্রেণি',
      classPlaceholder: 'শ্রেণি নির্বাচন করুন',
      phoneLabel: 'মোবাইল নম্বর (অভিভাবক / শিক্ষার্থী)',
      phonePlaceholder: '017XXXXXXXX',
      courseLabel: 'পছন্দের কোর্স / ব্যাচ (ঐচ্ছিক)',
      coursePlaceholder: 'কোর্স বা ব্যাচ নির্বাচন করুন',
      messageLabel: 'অতিরিক্ত তথ্য বা প্রশ্ন (ঐচ্ছিক)',
      messagePlaceholder: 'কোন ব্যাচের সময়সূচি বা ভর্তি ডিসকাউন্ট সম্পর্কে জানতে চান...',
      submitBtn: 'অনুসন্ধান পাঠান',
      submittingBtn: 'পাঠানো হচ্ছে...',
      successTitle: 'আপনার ভর্তি অনুসন্ধান সফলভাবে জমা হয়েছে',
      successDesc: 'আমাদের অ্যাডমিশন অফিস শীঘ্রই আপনার নম্বরে যোগাযোগ করে বিস্তারিত জানাবে।',
      refLabel: 'অনুসন্ধান নম্বর:',
      submitAnother: 'আরেকটি অনুসন্ধান পাঠান',
    },
    footer: {
      portalLink: 'স্টুডেন্ট ও অ্যাডমিন পোর্টাল',
      rights: 'সর্বস্বত্ব সংরক্ষিত।',
    },
    mobileBar: {
      call: 'কল করুন',
      whatsapp: 'হোয়াটসঅ্যাপ',
    },
  },
  en: {
    nav: {
      courses: 'Courses',
      batches: 'Batches',
      offers: 'Offers',
      contact: 'Contact',
      callNow: 'Call Now',
    },
    hero: {
      subtitleTag: 'Institute of Excellence · Dhaka',
      headline: 'Structured Academic Mentorship Built for Excellence',
      callForFees: 'Call for Fees',
      whatsappCta: 'Chat on WhatsApp',
      inquiryLink: 'Submit an admission inquiry',
      feePolicyNote: 'Call or message us on WhatsApp for updated course & batch fee details.',
    },
    highlights: [
      {
        num: '01.',
        title: 'Board-Aligned Conceptual Teaching',
        desc: 'Disciplined syllabus coverage reinforced by weekly quizzes and monthly model tests.',
      },
      {
        num: '02.',
        title: 'QR Attendance & Guardian Clarity',
        desc: 'Digital campus attendance tracking, performance reports, and direct parent updates.',
      },
      {
        num: '03.',
        title: 'Focused Small-Cohort Batches',
        desc: 'Individual progress monitoring and targeted academic support for every student.',
      },
    ],
    offers: {
      eyebrow: 'Scholarships & Concessions',
      heading: 'Admission Offers & Discounts',
      sub: 'Call our admissions office to verify eligibility and current concession terms.',
      callBtn: 'Call for Details',
      inquireBtn: 'Inquire',
    },
    courses: {
      eyebrow: 'Academic Programs',
      heading: 'Active Courses',
      sub: 'Explore our live academic tracks. Contact our admissions helpline for fee details.',
      activeBatches: 'Active Batches',
      subjectsLabel: 'Subjects:',
      feeLabel: 'Call for Fees',
      whatsappBtn: 'WhatsApp',
      inquireBtn: 'Inquire',
      empty: 'No active courses are currently listed. Call our helpline for upcoming intake details.',
    },
    batches: {
      eyebrow: 'Class Schedules',
      heading: 'Public Batches & Timings',
      sub: 'Filter open cohorts by class. Call or WhatsApp us for seat availability and tuition fees.',
      allClasses: 'All Classes',
      searchPlaceholder: 'Search batch, course, or subject...',
      scheduleLabel: 'Schedule',
      startLabel: 'Starts',
      feeNotice: 'Call for Fees',
      inquireBtn: 'Ask About Batch',
      empty: 'No public batches match the current filter.',
    },
    about: {
      eyebrow: 'About Mentorium',
      heading: 'Why Families Trust Mentorium',
      addressTitle: 'Campus Address',
      hoursTitle: 'Office Hours',
      helplineTitle: 'Admissions Helpline',
      emailTitle: 'Email',
    },
    contact: {
      eyebrow: 'Admissions & Fee Desk',
      heading: 'Get in Touch for Admission & Fee Details',
      sub: 'Submit the form below and our academic office will call you back with batch timings, fee structure, and concession details.',
      directCallTitle: 'Call Admissions Directly',
      directCallSub: 'Speak with our coordinator for immediate fee and seat information.',
      whatsappTitle: 'Message on WhatsApp',
      whatsappSub: 'Share your class and preferred subject for a quick reply.',
      formTitle: 'Admission Inquiry Form',
      nameLabel: 'Student Name',
      namePlaceholder: 'e.g. Ariful Islam',
      classLabel: 'Class',
      classPlaceholder: 'Select class',
      phoneLabel: 'Mobile Number (Guardian / Student)',
      phonePlaceholder: '017XXXXXXXX',
      courseLabel: 'Preferred Course / Batch (Optional)',
      coursePlaceholder: 'Choose a course or batch',
      messageLabel: 'Additional Questions (Optional)',
      messagePlaceholder: 'Ask about batch schedule, scholarship eligibility, or campus visit...',
      submitBtn: 'Submit Inquiry',
      submittingBtn: 'Submitting...',
      successTitle: 'Admission Inquiry Received',
      successDesc: 'Our admissions team will reach out to your phone number shortly with full fee and batch details.',
      refLabel: 'Reference ID:',
      submitAnother: 'Submit another inquiry',
    },
    footer: {
      portalLink: 'Student & Admin Portal',
      rights: 'All rights reserved.',
    },
    mobileBar: {
      call: 'Call Now',
      whatsapp: 'WhatsApp',
    },
  },
} as const;

const CLASS_OPTIONS = [
  'Class 6',
  'Class 7',
  'Class 8',
  'Class 9',
  'Class 10',
  'SSC Candidate',
  'Class 11',
  'Class 12',
  'HSC Candidate',
];

export function PublicWebsitePage() {
  const [lang, setLang] = useState<SiteLang>('bn');
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedClass, setSelectedClass] = useState<string>('ALL');
  const [batchSearch, setBatchSearch] = useState('');

  // Inquiry form state
  const [studentName, setStudentName] = useState('');
  const [studentClass, setStudentClass] = useState('');
  const [phone, setPhone] = useState('');
  const [courseInterest, setCourseInterest] = useState('');
  const [batchInterest, setBatchInterest] = useState('');
  const [message, setMessage] = useState('');
  const [companyTrap, setCompanyTrap] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<{ inquiryId: string; studentName: string } | null>(null);

  const t = COPY[lang];

  useEffect(() => {
    const prevTitle = document.title;
    document.title =
      lang === 'bn'
        ? 'মেন্টোরিয়াম: ইনস্টিটিউট অফ এক্সিলেন্স'
        : 'Mentorium: Institute of Excellence';
    return () => {
      document.title = prevTitle;
    };
  }, [lang]);

  const { data: res, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-website'],
    queryFn: () => apiRequest<PublicWebsitePayload>('/public/website'),
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const payload = res?.data;
  const website = payload?.website ?? { ...DEFAULT_WEBSITE_SETTINGS, offers: [] };
  const courses = payload?.courses ?? [];
  const batches = payload?.batches ?? [];
  const availableClasses = payload?.availableClasses ?? [];
  const offers = payload?.website?.offers ?? [];

  const helplinePhone = website.helplinePhone || DEFAULT_WEBSITE_SETTINGS.helplinePhone;
  const whatsappNumber = website.whatsappNumber || helplinePhone;
  const telHref = buildSafeTelHref(helplinePhone);
  const genericWaMessage =
    lang === 'bn'
      ? 'আসসালামু আলাইকুম, আমি মেন্টোরিয়ামের কোর্স ও ফি সম্পর্কে জানতে চাই।'
      : 'Hello Mentorium, I would like to inquire about courses, batch timings, and tuition fees.';
  const genericWaHref = buildSafeWhatsappHref(whatsappNumber, genericWaMessage);

  const filteredBatches = useMemo(() => {
    const q = batchSearch.trim().toLowerCase();
    return batches.filter((b) => {
      if (selectedClass !== 'ALL' && b.className !== selectedClass) return false;
      if (q) {
        const hay = [b.name, b.className, b.courseName, b.category, b.schedule, ...b.subjectNames]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [batches, selectedClass, batchSearch]);

  const inquiryMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ inquiryId: string; studentName: string; createdAt: string }>('/public/inquiries', {
        method: 'POST',
        body: {
          studentName: studentName.trim(),
          studentClass: studentClass.trim(),
          phone: phone.trim(),
          courseInterest: courseInterest.trim() || undefined,
          batchInterest: batchInterest.trim() || undefined,
          message: message.trim() || undefined,
          companyTrap,
        },
      }),
    onSuccess: (response) => {
      if (response.data) {
        setSubmittedRef({
          inquiryId: response.data.inquiryId,
          studentName: response.data.studentName,
        });
      }
      setFormError(null);
      setStudentName('');
      setStudentClass('');
      setPhone('');
      setCourseInterest('');
      setBatchInterest('');
      setMessage('');
    },
    onError: (err: Error) => {
      setFormError(err.message || (lang === 'bn' ? 'অনুসন্ধান পাঠানো যায়নি। আবার চেষ্টা করুন।' : 'Could not submit inquiry. Please try again.'));
    },
  });

  const handleInquirySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (studentName.trim().length < 2) {
      setFormError(lang === 'bn' ? 'শিক্ষার্থীর পূর্ণ নাম লিখুন।' : 'Please enter the student full name.');
      return;
    }
    if (!studentClass.trim()) {
      setFormError(lang === 'bn' ? 'শ্রেণি নির্বাচন করুন।' : 'Please select the student class.');
      return;
    }
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 10) {
      setFormError(lang === 'bn' ? 'একটি সঠিক মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।' : 'Please enter a valid mobile number (e.g. 017XXXXXXXX).');
      return;
    }
    inquiryMutation.mutate();
  };

  const jumpToInquiry = (opts?: { course?: string; batch?: string; className?: string }) => {
    if (opts?.course) setCourseInterest(opts.course);
    if (opts?.batch) setBatchInterest(opts.batch);
    if (opts?.className) setStudentClass(opts.className);
    setSubmittedRef(null);
    const el = document.getElementById('contact');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const noticeText = lang === 'bn' ? website.noticeBannerBn : website.noticeBannerEn;
  const showNotice = website.noticeBannerEnabled && Boolean(noticeText?.trim()) && !noticeDismissed;

  const fontStackStyle = {
    fontFamily: "'Plus Jakarta Sans', 'Hind Siliguri', 'Inter', system-ui, sans-serif",
  };

  return (
    <div
      style={fontStackStyle}
      className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col pb-16 md:pb-0"
    >
      {/* Optional Dismissible Notice Strip */}
      {showNotice && (
        <div
          data-testid="public-notice-banner"
          className="bg-[#1B2E52] text-[#F8FAFC] border-b border-white/10"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-3 text-[13px] leading-snug">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="h-3.5 w-3.5 text-[#FBBF24] shrink-0" />
              <p className="truncate sm:whitespace-normal">{noticeText}</p>
            </div>
            <button
              type="button"
              onClick={() => setNoticeDismissed(true)}
              aria-label="Dismiss announcement"
              className="p-1 text-white/70 hover:text-white shrink-0 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 3-Zone Top Bar (Wordmark — 4 Links — 1 Primary CTA) */}
      <header className="sticky top-0 z-30 h-[60px] bg-white/95 backdrop-blur-sm border-b border-[#E2E8F0]">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          {/* Left: Single-line Wordmark */}
          <a href="#top" className="flex items-center gap-2.5 shrink-0">
            <span className="h-8 w-8 rounded-[8px] bg-[#1B2E52] text-white font-bold text-[15px] flex items-center justify-center">
              M
            </span>
            <span className="text-[17px] font-bold tracking-[-0.02em] text-[#1B2E52] whitespace-nowrap">
              {lang === 'bn' ? 'মেন্টোরিয়াম' : 'Mentorium'}
            </span>
          </a>

          {/* Center: 4 Single-line Anchors */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
            <a
              href="#courses"
              className="text-[14px] font-medium text-[#475569] hover:text-[#1B2E52] transition-colors whitespace-nowrap"
            >
              {t.nav.courses}
            </a>
            <a
              href="#batches"
              className="text-[14px] font-medium text-[#475569] hover:text-[#1B2E52] transition-colors whitespace-nowrap"
            >
              {t.nav.batches}
            </a>
            {offers.length > 0 && (
              <a
                href="#offers"
                className="text-[14px] font-medium text-[#475569] hover:text-[#1B2E52] transition-colors whitespace-nowrap"
              >
                {t.nav.offers}
              </a>
            )}
            <a
              href="#contact"
              className="text-[14px] font-medium text-[#475569] hover:text-[#1B2E52] transition-colors whitespace-nowrap"
            >
              {t.nav.contact}
            </a>
          </nav>

          {/* Right: 1 Primary CTA + Mobile Menu Button */}
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={telHref}
              className="h-9 px-3.5 sm:px-4 rounded-[8px] bg-[#1B2E52] hover:bg-[#152440] text-white text-[13.5px] font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Phone className="h-3.5 w-3.5 shrink-0" />
              <span>{t.nav.callNow}</span>
            </a>
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileNavOpen}
              className="md:hidden h-9 w-9 rounded-[8px] border border-[#E2E8F0] bg-white text-[#1B2E52] flex items-center justify-center cursor-pointer"
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Compact Mobile Dropdown Menu */}
        {mobileNavOpen && (
          <div className="md:hidden bg-white border-b border-[#E2E8F0] px-4 py-3 space-y-1 shadow-sm">
            {[
              { href: '#courses', label: t.nav.courses },
              { href: '#batches', label: t.nav.batches },
              ...(offers.length > 0 ? [{ href: '#offers', label: t.nav.offers }] : []),
              { href: '#contact', label: t.nav.contact },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileNavOpen(false)}
                className="block px-3 py-2 rounded-[8px] text-[14px] font-medium text-[#1E293B] hover:bg-[#F8FAFC]"
              >
                {item.label}
              </a>
            ))}
          </div>
        )}
      </header>

      <main id="top" className="flex-1">
        {isError && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-4">
            <div className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13.5px] text-[#991B1B]">
              <span>
                {lang === 'bn'
                  ? 'লাইভ কোর্স ও ব্যাচের তথ্য লোড করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
                  : 'Unable to load live course and batch data. Please try again.'}
              </span>
              <button
                type="button"
                onClick={() => refetch()}
                className="px-3 py-1 rounded-[6px] bg-[#991B1B] text-white text-[12.5px] font-semibold cursor-pointer"
              >
                {lang === 'bn' ? 'আবার চেষ্টা করুন' : 'Retry'}
              </button>
            </div>
          </div>
        )}
        {/* HERO SECTION — Asymmetric 2-Column Editorial Split */}
        <section className="bg-white border-b border-[#E2E8F0]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14 lg:py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
              {/* Left Copy Column */}
              <div className="lg:col-span-6 flex flex-col justify-between">
                <div>
                  {/* Language Switcher + Plain Unboxed Institutional Subtitle */}
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                    <span className="text-[12.5px] font-semibold tracking-[0.04em] uppercase text-[#2563EB]">
                      {t.hero.subtitleTag}
                    </span>
                    <div
                      role="group"
                      aria-label="Website language switcher"
                      className="inline-flex items-center bg-[#F1F5F9] border border-[#E2E8F0] rounded-[8px] p-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => setLang('bn')}
                        className={`h-7 px-2.5 rounded-[6px] text-[12px] font-semibold transition-colors cursor-pointer ${
                          lang === 'bn' ? 'bg-[#1B2E52] text-white' : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        বাংলা
                      </button>
                      <button
                        type="button"
                        onClick={() => setLang('en')}
                        className={`h-7 px-2.5 rounded-[6px] text-[12px] font-semibold transition-colors cursor-pointer ${
                          lang === 'en' ? 'bg-[#1B2E52] text-white' : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        EN
                      </button>
                    </div>
                  </div>

                  <h1 className="text-[clamp(1.95rem,3.6vw,3.05rem)] font-bold text-[#0F172A] leading-[1.15] tracking-[-0.025em] [text-wrap:balance]">
                    {t.hero.headline}
                  </h1>

                  <p className="mt-4 text-[16px] sm:text-[17px] text-[#475569] leading-[1.65] max-w-[56ch]">
                    {lang === 'bn' ? website.taglineBn : website.taglineEn}
                  </p>
                </div>

                <div className="mt-7 pt-6 border-t border-[#E2E8F0]">
                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={telHref}
                      className="h-11 px-5 rounded-[10px] bg-[#1B2E52] hover:bg-[#152440] text-white text-[14.5px] font-semibold inline-flex items-center gap-2.5 transition-colors"
                    >
                      <Phone className="h-4 w-4 shrink-0" />
                      <span>{t.hero.callForFees}</span>
                      <span className="font-mono text-[13px] opacity-90">{helplinePhone}</span>
                    </a>
                    <a
                      href={genericWaHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-11 px-5 rounded-[10px] bg-[#15803D] hover:bg-[#166534] text-white text-[14.5px] font-semibold inline-flex items-center gap-2 transition-colors"
                    >
                      <MessageCircle className="h-4 w-4 shrink-0" />
                      <span>{t.hero.whatsappCta}</span>
                    </a>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#64748B]">
                    <span>{t.hero.feePolicyNote}</span>
                    <button
                      type="button"
                      onClick={() => jumpToInquiry()}
                      className="font-semibold text-[#2563EB] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>{t.hero.inquiryLink}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Visual Frame */}
              <div className="lg:col-span-6 flex">
                <div className="w-full rounded-[16px] overflow-hidden border border-[#E2E8F0] bg-gradient-to-br from-[#1B2E52] to-[#334E7B] aspect-[16/10] lg:aspect-auto lg:min-h-[360px]">
                  <img
                    src={heroStudyImg}
                    alt={
                      lang === 'bn'
                        ? 'মেন্টোরিয়াম একাডেমিক শ্রেণিকক্ষ ও পাঠদান পরিবেশ'
                        : 'Mentorium focused academic study classroom environment'
                    }
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-center"
                  />
                </div>
              </div>
            </div>

            {/* Editorial Numbered Institutional Highlights Strip */}
            <div className="mt-10 pt-8 border-t border-[#E2E8F0] grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
              {t.highlights.map((item) => (
                <div key={item.num} className="space-y-1.5">
                  <p className="font-mono text-[13px] font-bold text-[#2563EB]">{item.num}</p>
                  <h2 className="text-[16px] font-bold text-[#0F172A] leading-snug">{item.title}</h2>
                  <p className="text-[13.5px] text-[#475569] leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ADMISSION OFFERS & DISCOUNTS SECTION */}
        {offers.length > 0 && (
          <section id="offers" className="py-12 sm:py-16 border-b border-[#E2E8F0] bg-[#F8FAFC]">
            <div className="max-w-6xl mx-auto px-4 sm:px-6">
              <div className="max-w-2xl mb-8">
                <p className="text-[12.5px] font-semibold uppercase tracking-[0.05em] text-[#B45309]">
                  {t.offers.eyebrow}
                </p>
                <h2 className="mt-1.5 text-[24px] sm:text-[28px] font-bold text-[#0F172A] tracking-[-0.02em]">
                  {t.offers.heading}
                </h2>
                <p className="mt-2 text-[14.5px] text-[#475569]">{t.offers.sub}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {offers.map((offer) => (
                  <article
                    key={offer.offerId}
                    className="bg-white border border-[#E2E8F0] rounded-[14px] p-5 sm:p-6 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-[#B45309]">
                        <span>{(lang === 'bn' ? offer.labelBn : offer.labelEn) || t.offers.eyebrow}</span>
                        {offer.validUntil && (
                          <span className="text-[#64748B] font-normal">{offer.validUntil}</span>
                        )}
                      </div>
                      <h3 className="mt-2.5 text-[18px] font-bold text-[#0F172A] leading-snug">
                        {lang === 'bn' ? offer.titleBn : offer.titleEn}
                      </h3>
                      <p className="mt-2 text-[14px] text-[#475569] leading-relaxed">
                        {lang === 'bn' ? offer.descriptionBn : offer.descriptionEn}
                      </p>
                    </div>

                    <div className="mt-5 pt-4 border-t border-[#E2E8F0] flex items-center justify-between gap-3">
                      <a
                        href={telHref}
                        className="text-[13px] font-semibold text-[#1B2E52] hover:text-[#2563EB] inline-flex items-center gap-1.5"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        <span>{t.offers.callBtn}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          jumpToInquiry({
                            course: lang === 'bn' ? offer.titleBn : offer.titleEn,
                          })
                        }
                        className="text-[13px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                      >
                        {t.offers.inquireBtn} →
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ACTIVE COURSES SECTION */}
        <section id="courses" className="py-12 sm:py-16 border-b border-[#E2E8F0] bg-white">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
              <div className="max-w-2xl">
                <p className="text-[12.5px] font-semibold uppercase tracking-[0.05em] text-[#2563EB]">
                  {t.courses.eyebrow}
                </p>
                <h2 className="mt-1.5 text-[24px] sm:text-[28px] font-bold text-[#0F172A] tracking-[-0.02em]">
                  {t.courses.heading}
                </h2>
                <p className="mt-2 text-[14.5px] text-[#475569]">{t.courses.sub}</p>
              </div>
              <a
                href={telHref}
                className="text-[13.5px] font-semibold text-[#1B2E52] hover:text-[#2563EB] inline-flex items-center gap-1.5 shrink-0"
              >
                <Phone className="h-4 w-4" />
                <span>
                  {t.courses.feeLabel}: <span className="font-mono">{helplinePhone}</span>
                </span>
              </a>
            </div>

            {isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-52 rounded-[14px] bg-[#F1F5F9] animate-pulse" />
                ))}
              </div>
            ) : courses.length === 0 ? (
              <div className="rounded-[14px] border border-[#E2E8F0] bg-[#F8FAFC] p-8 text-center text-[14.5px] text-[#475569]">
                {t.courses.empty}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {courses.map((course) => {
                  const courseWaMsg =
                    lang === 'bn'
                      ? `আসসালামু আলাইকুম, আমি "${course.name}" কোর্সটির ব্যাচ ও ফি সম্পর্কে জানতে চাই।`
                      : `Hello Mentorium, I would like to know the batch timings and fee details for "${course.name}".`;
                  return (
                    <article
                      key={course.courseId}
                      data-testid={`public-course-${course.courseId}`}
                      className="rounded-[14px] border border-[#E2E8F0] bg-[#F8FAFC] p-5 sm:p-6 flex flex-col justify-between hover:border-[#CBD5E1] transition-colors"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[#64748B]">
                          <span className="font-semibold text-[#2563EB]">
                            {course.category} · {course.academicLevel}
                          </span>
                          <span className="tabular-nums font-medium text-[#1E293B]">
                            {course.activeBatchCount} {t.courses.activeBatches}
                          </span>
                        </div>

                        <h3 className="mt-2 text-[19px] font-bold text-[#0F172A] leading-snug">
                          {course.name}
                        </h3>

                        {course.description && (
                          <p className="mt-2 text-[14px] text-[#475569] leading-relaxed">
                            {course.description}
                          </p>
                        )}

                        {course.subjectNames.length > 0 && (
                          <p className="mt-3 text-[13px] text-[#334155] leading-relaxed">
                            <span className="font-semibold text-[#0F172A]">{t.courses.subjectsLabel} </span>
                            {course.subjectNames.join(' · ')}
                          </p>
                        )}
                      </div>

                      <div className="mt-5 pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                        <a
                          href={telHref}
                          className="text-[13px] font-semibold text-[#1B2E52] hover:text-[#2563EB] inline-flex items-center gap-1.5"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          <span>{t.courses.feeLabel}</span>
                          <span className="font-mono text-[12.5px] text-[#475569]">{helplinePhone}</span>
                        </a>

                        <div className="flex items-center gap-2">
                          <a
                            href={buildSafeWhatsappHref(whatsappNumber, courseWaMsg)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-8 px-3 rounded-[8px] border border-[#BBF7D0] bg-white hover:bg-[#F0FDF4] text-[#15803D] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>{t.courses.whatsappBtn}</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => jumpToInquiry({ course: course.name })}
                            className="h-8 px-3 rounded-[8px] bg-[#1B2E52] hover:bg-[#152440] text-white text-[12.5px] font-semibold cursor-pointer transition-colors"
                          >
                            {t.courses.inquireBtn}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* PUBLIC BATCHES & SCHEDULES SECTION */}
        <section id="batches" className="py-12 sm:py-16 border-b border-[#E2E8F0] bg-[#F8FAFC]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-7">
              <div className="max-w-2xl">
                <p className="text-[12.5px] font-semibold uppercase tracking-[0.05em] text-[#2563EB]">
                  {t.batches.eyebrow}
                </p>
                <h2 className="mt-1.5 text-[24px] sm:text-[28px] font-bold text-[#0F172A] tracking-[-0.02em]">
                  {t.batches.heading}
                </h2>
                <p className="mt-2 text-[14.5px] text-[#475569]">{t.batches.sub}</p>
              </div>

              {/* Search Input */}
              <div className="relative w-full lg:w-72 shrink-0">
                <Search className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={batchSearch}
                  onChange={(e) => setBatchSearch(e.target.value)}
                  placeholder={t.batches.searchPlaceholder}
                  aria-label={t.batches.searchPlaceholder}
                  className="w-full h-10 pl-9 pr-3 rounded-[10px] border border-[#CBD5E1] bg-white text-[13.5px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15"
                />
              </div>
            </div>

            {/* Interactive Class Filter Tabs */}
            {availableClasses.length > 0 && (
              <div
                role="tablist"
                aria-label="Filter batches by class"
                className="flex flex-wrap items-center gap-2 mb-6"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedClass === 'ALL'}
                  onClick={() => setSelectedClass('ALL')}
                  className={`h-9 px-3.5 rounded-[8px] text-[13px] font-semibold border transition-colors cursor-pointer ${
                    selectedClass === 'ALL'
                      ? 'bg-[#1B2E52] text-white border-[#1B2E52]'
                      : 'bg-white text-[#475569] border-[#E2E8F0] hover:text-[#0F172A]'
                  }`}
                >
                  {t.batches.allClasses} ({batches.length})
                </button>
                {availableClasses.map((cls) => {
                  const count = batches.filter((b) => b.className === cls).length;
                  return (
                    <button
                      key={cls}
                      type="button"
                      role="tab"
                      aria-selected={selectedClass === cls}
                      onClick={() => setSelectedClass(cls)}
                      className={`h-9 px-3.5 rounded-[8px] text-[13px] font-semibold border transition-colors cursor-pointer ${
                        selectedClass === cls
                          ? 'bg-[#1B2E52] text-white border-[#1B2E52]'
                          : 'bg-white text-[#475569] border-[#E2E8F0] hover:text-[#0F172A]'
                      }`}
                    >
                      {cls} ({count})
                    </button>
                  );
                })}
              </div>
            )}

            {filteredBatches.length === 0 ? (
              <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-8 text-center text-[14.5px] text-[#475569]">
                {t.batches.empty}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredBatches.map((batch) => {
                  const batchWaMsg =
                    lang === 'bn'
                      ? `আসসালামু আলাইকুম, আমি "${batch.name}" (${batch.className}) ব্যাচের আসন ও ফি সম্পর্কে জানতে চাই।`
                      : `Hello Mentorium, I would like to know about seat availability and fees for "${batch.name}" (${batch.className}).`;
                  return (
                    <article
                      key={batch.batchId}
                      data-testid={`public-batch-${batch.batchId}`}
                      className="rounded-[14px] border border-[#E2E8F0] bg-white p-5 flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-[#2563EB]">
                          <span>{batch.className}</span>
                          <span className="text-[#64748B] font-medium">{batch.category}</span>
                        </div>
                        <h3 className="mt-1.5 text-[17px] font-bold text-[#0F172A] leading-snug">
                          {batch.name}
                        </h3>
                        {batch.courseName && (
                          <p className="mt-1 text-[13px] text-[#475569] inline-flex items-center gap-1.5">
                            <BookOpen className="h-3.5 w-3.5 text-[#64748B] shrink-0" />
                            <span>{batch.courseName}</span>
                          </p>
                        )}

                        <div className="mt-4 space-y-2 text-[13px] text-[#334155]">
                          <div className="flex items-start gap-2">
                            <Clock className="h-4 w-4 text-[#64748B] shrink-0 mt-0.5" />
                            <span>{batch.schedule}</span>
                          </div>
                          {batch.startDate && (
                            <div className="flex items-center gap-2 text-[#64748B]">
                              <Calendar className="h-4 w-4 shrink-0" />
                              <span>
                                {t.batches.startLabel}: {batch.startDate}
                              </span>
                            </div>
                          )}
                          {batch.subjectNames.length > 0 && (
                            <p className="text-[12.5px] text-[#475569] pt-1">
                              {batch.subjectNames.join(' · ')}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="mt-5 pt-4 border-t border-[#E2E8F0] space-y-2.5">
                        <div className="flex items-center justify-between text-[12.5px]">
                          <span className="text-[#64748B]">{t.batches.feeNotice}</span>
                          <a
                            href={telHref}
                            className="font-mono font-semibold text-[#1B2E52] hover:text-[#2563EB]"
                          >
                            {helplinePhone}
                          </a>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <a
                            href={buildSafeWhatsappHref(whatsappNumber, batchWaMsg)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-9 rounded-[8px] border border-[#BBF7D0] bg-[#F0FDF4] hover:bg-[#DCFCE7] text-[#15803D] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>{t.courses.whatsappBtn}</span>
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              jumpToInquiry({
                                course: batch.courseName || batch.name,
                                batch: batch.name,
                                className: batch.className,
                              })
                            }
                            className="h-9 rounded-[8px] bg-[#1B2E52] hover:bg-[#152440] text-white text-[12.5px] font-semibold cursor-pointer transition-colors"
                          >
                            {t.batches.inquireBtn}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* ABOUT MENTORIUM & CAMPUS DETAILS */}
        <section id="about" className="py-12 sm:py-16 border-b border-[#E2E8F0] bg-white">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-5">
              <div className="rounded-[16px] overflow-hidden border border-[#E2E8F0] bg-[#1B2E52] aspect-[4/3]">
                <img
                  src={campusMentorshipImg}
                  alt={
                    lang === 'bn'
                      ? 'মেন্টোরিয়াম একাডেমিক মেন্টরশিপ ও পরামর্শ কেন্দ্র'
                      : 'Mentorium student academic mentorship session'
                  }
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-7 space-y-5">
              <div>
                <p className="text-[12.5px] font-semibold uppercase tracking-[0.05em] text-[#2563EB]">
                  {t.about.eyebrow}
                </p>
                <h2 className="mt-1.5 text-[24px] sm:text-[28px] font-bold text-[#0F172A] tracking-[-0.02em]">
                  {t.about.heading}
                </h2>
                <p className="mt-3 text-[15px] text-[#475569] leading-[1.7]">
                  {lang === 'bn' ? website.aboutBn : website.aboutEn}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#E2E8F0]">
                <div className="flex items-start gap-3">
                  <MapPin className="h-4 w-4 text-[#2563EB] shrink-0 mt-1" />
                  <div>
                    <p className="text-[12px] font-semibold uppercase tracking-wide text-[#64748B]">
                      {t.about.addressTitle}
                    </p>
                    <p className="text-[14px] font-medium text-[#0F172A] mt-0.5">
                      {lang === 'bn' ? website.addressBn : website.addressEn}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Clock className="h-4 w-4 text-[#2563EB] shrink-0 mt-1" />
                  <div>
                    <p className="text-[12px] font-semibold uppercase tracking-wide text-[#64748B]">
                      {t.about.hoursTitle}
                    </p>
                    <p className="text-[14px] font-medium text-[#0F172A] mt-0.5">
                      {lang === 'bn' ? website.officeHoursBn : website.officeHoursEn}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Phone className="h-4 w-4 text-[#2563EB] shrink-0 mt-1" />
                  <div>
                    <p className="text-[12px] font-semibold uppercase tracking-wide text-[#64748B]">
                      {t.about.helplineTitle}
                    </p>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                      <a href={telHref} className="font-mono text-[14px] font-semibold text-[#1B2E52] hover:text-[#2563EB]">
                        {helplinePhone}
                      </a>
                      {website.secondaryPhone && (
                        <a
                          href={buildSafeTelHref(website.secondaryPhone)}
                          className="font-mono text-[14px] font-medium text-[#475569] hover:text-[#2563EB]"
                        >
                          {website.secondaryPhone}
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                {website.email && (
                  <div className="flex items-start gap-3">
                    <Mail className="h-4 w-4 text-[#2563EB] shrink-0 mt-1" />
                    <div>
                      <p className="text-[12px] font-semibold uppercase tracking-wide text-[#64748B]">
                        {t.about.emailTitle}
                      </p>
                      <a
                        href={`mailto:${website.email}`}
                        className="text-[14px] font-medium text-[#0F172A] hover:text-[#2563EB] mt-0.5 inline-block"
                      >
                        {website.email}
                      </a>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* CONTACT & ADMISSION INQUIRY FORM SECTION */}
        <section id="contact" className="py-12 sm:py-16 bg-[#F8FAFC]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* Left Direct Contact Channels */}
            <div className="lg:col-span-5 space-y-5">
              <div>
                <p className="text-[12.5px] font-semibold uppercase tracking-[0.05em] text-[#2563EB]">
                  {t.contact.eyebrow}
                </p>
                <h2 className="mt-1.5 text-[24px] sm:text-[28px] font-bold text-[#0F172A] tracking-[-0.02em]">
                  {t.contact.heading}
                </h2>
                <p className="mt-2.5 text-[14.5px] text-[#475569] leading-relaxed">
                  {t.contact.sub}
                </p>
              </div>

              <div className="space-y-3">
                <a
                  href={telHref}
                  className="block rounded-[14px] border border-[#E2E8F0] bg-white p-5 hover:border-[#1B2E52] transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-[10px] bg-[#EFF6FF] text-[#1B2E52] flex items-center justify-center shrink-0">
                      <Phone className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-[14.5px] font-bold text-[#0F172A]">{t.contact.directCallTitle}</p>
                      <p className="font-mono text-[15px] font-bold text-[#2563EB] mt-0.5">{helplinePhone}</p>
                    </div>
                  </div>
                  <p className="mt-2.5 text-[13px] text-[#475569]">{t.contact.directCallSub}</p>
                </a>

                <a
                  href={genericWaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block rounded-[14px] border border-[#BBF7D0] bg-white p-5 hover:border-[#15803D] transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-[10px] bg-[#F0FDF4] text-[#15803D] flex items-center justify-center shrink-0">
                      <MessageCircle className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-[14.5px] font-bold text-[#0F172A]">{t.contact.whatsappTitle}</p>
                      <p className="font-mono text-[14.5px] font-semibold text-[#15803D] mt-0.5">
                        {whatsappNumber}
                      </p>
                    </div>
                  </div>
                  <p className="mt-2.5 text-[13px] text-[#475569]">{t.contact.whatsappSub}</p>
                </a>
              </div>
            </div>

            {/* Right Admission Inquiry Form */}
            <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-[16px] p-6 sm:p-8">
              <h3 className="text-[19px] font-bold text-[#0F172A]">{t.contact.formTitle}</h3>

              {submittedRef ? (
                <div
                  data-testid="inquiry-confirmation"
                  className="mt-5 rounded-[12px] border border-[#BBF7D0] bg-[#F0FDF4] p-6 space-y-3"
                >
                  <div className="flex items-center gap-2.5 text-[#15803D]">
                    <CheckCircle2 className="h-5 w-5 shrink-0" />
                    <p className="text-[16px] font-bold">{t.contact.successTitle}</p>
                  </div>
                  <p className="text-[14px] text-[#166534] leading-relaxed">{t.contact.successDesc}</p>
                  <p className="text-[13.5px] font-semibold text-[#0F172A]">
                    {t.contact.refLabel}{' '}
                    <span className="font-mono text-[#15803D]">{submittedRef.inquiryId}</span>
                  </p>
                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSubmittedRef(null)}
                      className="h-9 px-4 rounded-[8px] bg-[#1B2E52] text-white text-[13px] font-semibold cursor-pointer"
                    >
                      {t.contact.submitAnother}
                    </button>
                    <a
                      href={telHref}
                      className="h-9 px-4 rounded-[8px] border border-[#CBD5E1] bg-white text-[#0F172A] text-[13px] font-semibold inline-flex items-center gap-1.5"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      <span>{helplinePhone}</span>
                    </a>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleInquirySubmit} className="mt-5 space-y-4" noValidate>
                  {formError && (
                    <div
                      role="alert"
                      className="rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[13px] text-[#B91C1C]"
                    >
                      {formError}
                    </div>
                  )}

                  {/* Invisible Honeypot Anti-Spam Field */}
                  <div className="sr-only" aria-hidden="true">
                    <label htmlFor="inq-company-trap">Company</label>
                    <input
                      id="inq-company-trap"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={companyTrap}
                      onChange={(e) => setCompanyTrap(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="inq-student-name" className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">
                        {t.contact.nameLabel} <span className="text-[#DC2626]">*</span>
                      </label>
                      <input
                        id="inq-student-name"
                        type="text"
                        required
                        value={studentName}
                        onChange={(e) => setStudentName(e.target.value)}
                        placeholder={t.contact.namePlaceholder}
                        className="w-full h-10 px-3.5 rounded-[8px] border border-[#CBD5E1] bg-white text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15"
                      />
                    </div>

                    <div>
                      <label htmlFor="inq-student-class" className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">
                        {t.contact.classLabel} <span className="text-[#DC2626]">*</span>
                      </label>
                      <select
                        id="inq-student-class"
                        required
                        value={studentClass}
                        onChange={(e) => setStudentClass(e.target.value)}
                        className="w-full h-10 px-3 rounded-[8px] border border-[#CBD5E1] bg-white text-[14px] text-[#0F172A] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15"
                      >
                        <option value="">{t.contact.classPlaceholder}</option>
                        {Array.from(new Set([...availableClasses, ...CLASS_OPTIONS])).map((cls) => (
                          <option key={cls} value={cls}>
                            {cls}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="inq-phone" className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">
                        {t.contact.phoneLabel} <span className="text-[#DC2626]">*</span>
                      </label>
                      <input
                        id="inq-phone"
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder={t.contact.phonePlaceholder}
                        className="w-full h-10 px-3.5 rounded-[8px] border border-[#CBD5E1] bg-white text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15"
                      />
                    </div>

                    <div>
                      <label htmlFor="inq-course" className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">
                        {t.contact.courseLabel}
                      </label>
                      <select
                        id="inq-course"
                        value={courseInterest}
                        onChange={(e) => setCourseInterest(e.target.value)}
                        className="w-full h-10 px-3 rounded-[8px] border border-[#CBD5E1] bg-white text-[14px] text-[#0F172A] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15"
                      >
                        <option value="">{t.contact.coursePlaceholder}</option>
                        {courses.map((c) => (
                          <option key={c.courseId} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                        {batches.map((b) => (
                          <option key={b.batchId} value={`${b.name} (${b.className})`}>
                            {b.name} ({b.className})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {batchInterest && (
                    <div className="text-[12.5px] text-[#334155] flex items-center justify-between bg-[#F8FAFC] border border-[#E2E8F0] rounded-[8px] px-3 py-2">
                      <span>
                        {lang === 'bn' ? 'নির্বাচিত ব্যাচ:' : 'Selected batch:'}{' '}
                        <strong className="text-[#0F172A]">{batchInterest}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setBatchInterest('')}
                        className="text-[#64748B] hover:text-[#0F172A] text-[12px] cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  )}

                  <div>
                    <label htmlFor="inq-message" className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">
                      {t.contact.messageLabel}
                    </label>
                    <textarea
                      id="inq-message"
                      rows={3}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder={t.contact.messagePlaceholder}
                      className="w-full px-3.5 py-2.5 rounded-[8px] border border-[#CBD5E1] bg-white text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={inquiryMutation.isPending}
                    className="w-full sm:w-auto h-11 px-6 rounded-[10px] bg-[#1B2E52] hover:bg-[#152440] disabled:opacity-60 text-white text-[14.5px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <span>{inquiryMutation.isPending ? t.contact.submittingBtn : t.contact.submitBtn}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* QUIET INSTITUTIONAL FOOTER */}
      <footer className="bg-white border-t border-[#E2E8F0]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[13px] text-[#64748B]">
          <div>
            <p className="font-bold text-[#1B2E52] text-[14.5px]">
              {lang === 'bn'
                ? payload?.institutionNameBn || 'মেন্টোরিয়াম: ইনস্টিটিউট অফ এক্সিলেন্স'
                : payload?.institutionNameEn || 'Mentorium: Institute of Excellence'}
            </p>
            <p className="mt-1">
              © {new Date().getFullYear()} Mentorium. {t.footer.rights}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <a href="#courses" className="hover:text-[#0F172A]">
              {t.nav.courses}
            </a>
            <a href="#batches" className="hover:text-[#0F172A]">
              {t.nav.batches}
            </a>
            {offers.length > 0 && (
              <a href="#offers" className="hover:text-[#0F172A]">
                {t.nav.offers}
              </a>
            )}
            <a href="#contact" className="hover:text-[#0F172A]">
              {t.nav.contact}
            </a>
            <Link
              to="/mms-administration"
              className="text-[#475569] hover:text-[#1B2E52] font-medium border-l border-[#E2E8F0] pl-5"
            >
              {t.footer.portalLink}
            </Link>
          </div>
        </div>
      </footer>

      {/* COMPACT MOBILE STICKY CALL / WHATSAPP ACTION BAR (md:hidden) */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-30 h-[54px] bg-white border-t border-[#E2E8F0] px-3 py-1.5 grid grid-cols-2 gap-2.5 shadow-[0_-2px_8px_rgba(15,23,42,0.06)]">
        <a
          href={telHref}
          className="h-full rounded-[8px] bg-[#1B2E52] text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2"
        >
          <Phone className="h-4 w-4 shrink-0" />
          <span>{t.mobileBar.call}</span>
        </a>
        <a
          href={genericWaHref}
          target="_blank"
          rel="noopener noreferrer"
          className="h-full rounded-[8px] bg-[#15803D] text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2"
        >
          <MessageCircle className="h-4 w-4 shrink-0" />
          <span>{t.mobileBar.whatsapp}</span>
        </a>
      </div>
    </div>
  );
}
