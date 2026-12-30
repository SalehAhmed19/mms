import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useScroll, useSpring } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Calendar,
  Check,
  Clock,
  GraduationCap,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import type { PublicWebsitePayload } from "../../types/mms";
import { apiRequest } from "../../services/api/apiClient";
import {
  DEFAULT_WEBSITE_SETTINGS,
  buildSafeTelHref,
  buildSafeWhatsappHref,
} from "../../lib/publicWebsite";
import { AcademicHero3D } from "./AcademicHero3D";
import { AcademicQuiz3D } from "./AcademicQuiz3D";
import { CourseCardDiorama } from "./CourseCardDiorama";
import { LogicGateLab3D } from "./LogicGateLab3D";
import { PublicVisitCounter } from "./PublicVisitCounter";
import { SkyDash3DGame } from "./SkyDash3DGame";
import { TiltCard3D } from "./TiltCard3D";
import { PublicExamPromoSection } from "../exam-hub/PublicExamPromoSection";
import InstallAppSection from "../../pwa/InstallAppSection";
import { classifyCourseDioramaTheme } from "../../lib/courseThemes";
import { buildPublicSeoMetadata } from "../../lib/seoMeta";
import campusMentorshipImg from "../../assets/images/mentorium_campus_mentorship_1796169835851.jpg";
import heroStudyImg from "../../assets/images/mentorium_hero_study_1796169834061.jpg";

type Lang = "bn" | "en";

const CARD_PALETTES = [
  {
    bar: "from-[#FF5A36] to-[#FF8A5B]",
    glow: "rgba(255, 90, 54, 0.14)",
    accentText: "text-[#E14322]",
    softBg: "bg-[#FFF5F2]",
    iconBg: "bg-[#FF5A36]/12 text-[#E14322]",
  },
  {
    bar: "from-[#6366F1] to-[#8B5CF6]",
    glow: "rgba(99, 102, 241, 0.14)",
    accentText: "text-[#4F46E5]",
    softBg: "bg-[#F5F3FF]",
    iconBg: "bg-[#6366F1]/12 text-[#4F46E5]",
  },
  {
    bar: "from-[#059669] to-[#10B981]",
    glow: "rgba(16, 185, 129, 0.14)",
    accentText: "text-[#047857]",
    softBg: "bg-[#ECFDF5]",
    iconBg: "bg-[#10B981]/12 text-[#047857]",
  },
  {
    bar: "from-[#F59E0B] to-[#F97316]",
    glow: "rgba(245, 158, 11, 0.15)",
    accentText: "text-[#B45309]",
    softBg: "bg-[#FFFBEB]",
    iconBg: "bg-[#F59E0B]/15 text-[#B45309]",
  },
];

const COPY = {
  bn: {
    brandSub: "সেন্টার অফ এক্সিলেন্স",
    navGame: "৩ডি গেম",
    navCourses: "কোর্সসমূহ",
    navBatches: "ব্যাচ ও সময়সূচি",
    navOffers: "ভর্তি সুবিধা",
    navContact: "যোগাযোগ",
    navExam: "পরীক্ষা দিন",
    callNow: "কল করুন",
    gameKicker: "ইন্টারেক্টিভ ৩ডি মিনি-গেম",
    gameHeading: "মেন্টরিয়াম স্কাই ড্যাশ ৩ডি খেলুন",
    gameSub:
      "বাধা পেরিয়ে সোনালি স্টার ও A+ বই সংগ্রহ করুন — সর্বোচ্চ স্কোর গড়ে বন্ধুদের চ্যালেঞ্জ জানান!",
    jumpToLogicLab: "৩ডি লজিক গেট ল্যাবে যান",
    logicKicker: "ইন্টারেক্টিভ ৩ডি সিমুলেটর ও গেম",
    logicHeading: "লাইট ও সুইচ দিয়ে ৩ডি লজিক গেট শিখুন",
    logicSub:
      "সুইচ A ও B অন-অফ করে দেখুন AND, OR, NOT, NAND, NOR, XOR এবং XNOR গেট কীভাবে লাইট জ্বালায় — ৮টি মজার মিশন খেলে সহজেই মাস্টার হয়ে যান!",
    jumpToQuiz: "৩ডি কুইজ গেম ও লিডারবোর্ড",
    quizKicker: "৩ডি অ্যানিমেটেড একাডেমিক কুইজ গেম",
    quizHeading: "পড়াশোনার যেকোনো বিষয়ে ৩ডি কুইজ খেলুন ও লিডারবোর্ডে নাম তুলুন",
    quizSub:
      "গণিত, পদার্থবিজ্ঞান, রসায়ন, জীববিজ্ঞান, আইসিটি, ইংরেজি ও সাধারণ জ্ঞানে দ্রুত উত্তর দিয়ে পয়েন্ট জিতুন — আপনার নাম ও স্কোর র‍্যাংক অনুযায়ী লাইভ লিডারবোর্ডে দেখানো হবে!",
    heroEyebrow: "একাডেমিক কোচিং ও মেন্টরশিপ",
    heroTitleTop: "শেখার প্রতিটি ধাপে",
    heroTitleAccent: "আত্মবিশ্বাস ও শ্রেষ্ঠত্ব",
    heroPrimaryCta: "ফি ও ভর্তির জন্য কল করুন",
    heroSecondaryCta: "ভর্তি অনুসন্ধান করুন",
    statCourses: "সক্রিয় কোর্স",
    statBatches: "চলমান ব্যাচ",
    statClasses: "শ্রেণি কার্যক্রম",
    feeNote: "কোর্স ফি ও আসন সংখ্যা জানতে সরাসরি কল বা হোয়াটসঅ্যাপ করুন",
    studioKicker: "কেন মেন্টোরিয়াম",
    studioHeading:
      "আধুনিক পাঠদান, নিবিড় তত্ত্বাবধান আর আনন্দময় একাডেমিক পরিবেশ",
    studioPhotoCaption: "ছোট ব্যাচে সরাসরি মেন্টরশিপ ও ব্যক্তিগত গাইডলাইন",
    bento1Title: "সাপ্তাহিক মূল্যায়ন ও প্রগ্রেস ট্র্যাকিং",
    bento1Desc:
      "প্রতি সপ্তাহের পরীক্ষা ও বিশ্লেষণধর্মী ফিডব্যাকে শিক্ষার্থীর দুর্বলতা দ্রুত কাটিয়ে ওঠা হয়।",
    bento2Title: "কিউআর উপস্থিতি ও অভিভাবক আপডেট",
    bento2Desc:
      "ডিজিটাল উপস্থিতি ও নিয়মিত একাডেমিক রিপোর্ট অভিভাবকদের পূর্ণ নিশ্চিন্ততা দেয়।",
    bento3Title: "বোর্ড-কেন্দ্রিক স্টাডি প্ল্যান",
    bento3Desc:
      "৬ষ্ঠ–১২শ, এসএসসি ও এইচএসসি সিলেবাসের প্রতিটি অধ্যায় কনসেপ্ট-প্রথম পদ্ধতিতে পড়ানো হয়।",
    coursesKicker: "একাডেমিক প্রোগ্রাম",
    coursesTitle: "চলমান কোর্সসমূহ",
    coursesSub:
      "আমাদের সকল সক্রিয় কোর্স সরাসরি একাডেমিক সিস্টেম থেকে হালনাগাদ হয়।",
    coursesEmpty:
      "বর্তমানে নতুন সেশনের কোর্স হালনাগাদ করা হচ্ছে — বিস্তারিত জানতে সরাসরি কল করুন।",
    activeBatchesUnit: "টি সক্রিয় ব্যাচ",
    callForFees: "ফি জানতে কল করুন",
    inquireBtn: "অনুসন্ধান",
    offersKicker: "বিশেষ ভর্তি সুবিধা",
    offersTitle: "ডিসকাউন্ট ও মেধাবৃত্তি",
    offersSub: "ভর্তি ছাড় ও বৃত্তির শর্তাবলী জানতে অফিসে যোগাযোগ করুন।",
    callForOffer: "সুবিধা জানতে কল করুন",
    batchesKicker: "লাইভ ব্যাচ শিডিউল",
    batchesTitle: "ব্যাচ ও ক্লাস সময়সূচি",
    batchesSub: "শ্রেণি অনুযায়ী চলমান ব্যাচ ও ক্লাসের সময় দেখে নিন।",
    allClasses: "সব শ্রেণি",
    batchesEmpty:
      "এই শ্রেণির জন্য বর্তমানে কোনো পাবলিক ব্যাচ তালিকাভুক্ত নেই — নতুন ব্যাচের জন্য কল করুন।",
    scheduleLabel: "সময়সূচি",
    startLabel: "শুরু",
    whatsappFee: "হোয়াটসঅ্যাপ",
    contactKicker: "সরাসরি যোগাযোগ ও ভর্তি অনুসন্ধান",
    contactTitle: "আসন নিশ্চিত করতে আজই কথা বলুন",
    contactSub:
      "ফর্মটি পূরণ করলে আমাদের একাডেমিক কাউন্সিলর দ্রুত আপনার সাথে যোগাযোগ করবেন।",
    helplineLabel: "ভর্তি হেল্পলাইন",
    whatsappLabel: "হোয়াটসঅ্যাপ সাপোর্ট",
    emailLabel: "ইমেইল",
    addressLabel: "ক্যাম্পাস ঠিকানা",
    hoursLabel: "অফিস সময়",
    formTitle: "ভর্তি অনুসন্ধান ফর্ম",
    formDesc: "ফি, ব্যাচ সময়সূচি বা ভর্তির নিয়ম জানতে নিচের তথ্য দিন।",
    studentName: "শিক্ষার্থীর নাম",
    studentNamePh: "যেমন: তানভীর আহমেদ",
    studentClass: "শ্রেণি",
    studentClassPh: "যেমন: Class 10 / HSC 1st Year",
    phone: "মোবাইল নম্বর",
    phonePh: "01XXXXXXXXX",
    courseInterest: "পছন্দের কোর্স (ঐচ্ছিক)",
    batchInterest: "পছন্দের ব্যাচ (ঐচ্ছিক)",
    selectOptional: "নির্বাচন করুন (ঐচ্ছিক)",
    message: "আপনার প্রশ্ন বা বার্তা (ঐচ্ছিক)",
    messagePh: "ফি, সময়সূচি বা ভর্তি সংক্রান্ত যেকোনো প্রশ্ন লিখুন...",
    submitInquiry: "অনুসন্ধান পাঠান",
    submitting: "পাঠানো হচ্ছে...",
    successTitle: "আপনার অনুসন্ধান গৃহীত হয়েছে!",
    successSub: "আমাদের একাডেমিক টিম শীঘ্রই কল করে বিস্তারিত জানাবে।",
    refCode: "রেফারেন্স আইডি",
    sendAnother: "আরেকটি অনুসন্ধান পাঠান",
    footerRights: "সর্বস্বত্ব সংরক্ষিত",
    adminPortalLink: "অ্যাডমিন / পোর্টাল",
    noticeDismiss: "বন্ধ করুন",
    waPrefillCourse: (name: string) =>
      `আসসালামু আলাইকুম, আমি মেন্টোরিয়ামের "${name}" কোর্সের ফি ও ব্যাচ সম্পর্কে জানতে চাই।`,
    waPrefillBatch: (name: string) =>
      `আসসালামু আলাইকুম, আমি মেন্টোরিয়ামের "${name}" ব্যাচের ফি ও ভর্তি সম্পর্কে জানতে চাই।`,
    waPrefillGeneral:
      "আসসালামু আলাইকুম, আমি মেন্টোরিয়ামে ভর্তি ও কোর্স ফি সম্পর্কে জানতে চাই।",
  },
  en: {
    brandSub: "Center of Excellence",
    navGame: "3D Game",
    navCourses: "Courses",
    navBatches: "Batches",
    navOffers: "Offers",
    navContact: "Contact",
    navExam: "Take Exam",
    callNow: "Call Now",
    gameKicker: "Interactive 3D Mini-Game",
    gameHeading: "Play Mentorium Sky Dash 3D",
    gameSub:
      "Glide across lanes, leap over hurdles, collect golden stars & A+ shield books, and beat your high score right here!",
    jumpToLogicLab: "Try 3D Logic Gate Lab",
    logicKicker: "Interactive 3D Simulator & Game",
    logicHeading: "Learn Logic Gates in 3D with Lights & Switches",
    logicSub:
      "Flip 3D switches A & B to watch electric pulses light up the Edison bulb across AND, OR, NOT, NAND, NOR, XOR & XNOR — complete 8 playful missions!",
    jumpToQuiz: "Play 3D Quiz & Leaderboard",
    quizKicker: "3D Animated Academic Quiz Show",
    quizHeading: "Play the 3D Academic Quiz & Climb the Leaderboard",
    quizSub:
      "Pick Math, Physics, Chemistry, Biology, ICT, English, General Knowledge, or All-Subjects Mix — answer fast for streak bonuses and put your name on the ranked leaderboard!",
    heroEyebrow: "Academic Coaching & Mentorship",
    heroTitleTop: "Where Every Learner Builds",
    heroTitleAccent: "Clarity & Excellence",
    heroPrimaryCta: "Call for Fees & Admission",
    heroSecondaryCta: "Admission Inquiry",
    statCourses: "Active Courses",
    statBatches: "Live Batches",
    statClasses: "Class Levels",
    feeNote:
      "Call or WhatsApp our academic desk directly for fee structures & seat availability",
    studioKicker: "Why Mentorium",
    studioHeading:
      "Modern teaching, focused batches, and structured personal mentorship",
    studioPhotoCaption:
      "Small-group mentorship with guided conceptual problem solving",
    bento1Title: "Weekly Evaluation & Feedback",
    bento1Desc:
      "Regular chapter assessments and individual reviews turn weak areas into core strengths.",
    bento2Title: "QR Attendance & Guardian Sync",
    bento2Desc:
      "Verified classroom attendance and clear progress updates keep families informed.",
    bento3Title: "Board-Focused Study Plans",
    bento3Desc:
      "Concept-first academic coaching tailored for Class 6–12, SSC, and HSC milestones.",
    coursesKicker: "Academic Programs",
    coursesTitle: "Active Courses",
    coursesSub:
      "Every program below syncs live from our academic management system.",
    coursesEmpty:
      "Courses for the upcoming session are being finalized — call our helpline for details.",
    activeBatchesUnit: "active batches",
    callForFees: "Call for Fees",
    inquireBtn: "Inquire",
    offersKicker: "Admission Benefits",
    offersTitle: "Discounts & Scholarships",
    offersSub:
      "Reach out to our admissions desk to check eligibility and seat availability.",
    callForOffer: "Call for Details",
    batchesKicker: "Live Class Schedule",
    batchesTitle: "Public Batches & Timings",
    batchesSub:
      "Filter active classroom batches by class level and call directly for fee info.",
    allClasses: "All Classes",
    batchesEmpty:
      "No public batches are listed for this class yet — call us for upcoming schedules.",
    scheduleLabel: "Schedule",
    startLabel: "Starts",
    whatsappFee: "WhatsApp",
    contactKicker: "Admissions & Campus Desk",
    contactTitle: "Talk to Us to Reserve Your Seat",
    contactSub:
      "Submit an inquiry below and our admissions counselor will call you with batch & fee details.",
    helplineLabel: "Admission Helpline",
    whatsappLabel: "WhatsApp Support",
    emailLabel: "Email",
    addressLabel: "Campus Address",
    hoursLabel: "Office Hours",
    formTitle: "Admission Inquiry Form",
    formDesc:
      "Share your details and we will reach out with batch timings and fee information.",
    studentName: "Student Name",
    studentNamePh: "e.g., Tanvir Ahmed",
    studentClass: "Class / Level",
    studentClassPh: "e.g., Class 10 / HSC 1st Year",
    phone: "Mobile Number",
    phonePh: "01XXXXXXXXX",
    courseInterest: "Preferred Course (Optional)",
    batchInterest: "Preferred Batch (Optional)",
    selectOptional: "Select (Optional)",
    message: "Questions or Notes (Optional)",
    messagePh: "Ask about batch seats, timings, or fee details...",
    submitInquiry: "Send Inquiry",
    submitting: "Sending...",
    successTitle: "Inquiry Submitted!",
    successSub:
      "Our academic team will call you shortly with batch & fee details.",
    refCode: "Reference ID",
    sendAnother: "Submit Another Inquiry",
    footerRights: "All rights reserved",
    adminPortalLink: "Admin / Portal",
    noticeDismiss: "Dismiss",
    waPrefillCourse: (name: string) =>
      `Hello Mentorium, I would like to know the fee and batch details for "${name}".`,
    waPrefillBatch: (name: string) =>
      `Hello Mentorium, I would like to know the fee and admission details for batch "${name}".`,
    waPrefillGeneral:
      "Hello Mentorium, I would like to know about admission, batches, and fees.",
  },
} as const;

export function PublicWebsitePage() {
  const [lang, setLang] = useState<Lang>(() => (typeof window !== "undefined" && window.localStorage.getItem("mentorium-lang") === "en" ? "en" : "bn"));
  const [selectedClass, setSelectedClass] = useState<string>("ALL");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [noticeDismissed, setNoticeDismissed] = useState(false);

  // Inquiry form state
  const [studentName, setStudentName] = useState("");
  const [studentClass, setStudentClass] = useState("");
  const [phone, setPhone] = useState("");
  const [courseInterest, setCourseInterest] = useState("");
  const [batchInterest, setBatchInterest] = useState("");
  const [message, setMessage] = useState("");
  const [companyTrap, setCompanyTrap] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const contactRef = useRef<HTMLElement | null>(null);

  const { scrollYProgress } = useScroll();
  const progressScaleX = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 30,
    restDelta: 0.001,
  });

  const { data: apiRes, isLoading } = useQuery({
    queryKey: ["public-website"],
    queryFn: () => apiRequest<PublicWebsitePayload>("/public/website"),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const payload = apiRes?.data;
  const website = payload?.website ?? DEFAULT_WEBSITE_SETTINGS;
  const courses = payload?.courses ?? [];
  const batches = payload?.batches ?? [];
  const availableClasses = payload?.availableClasses ?? [];
  const offers = website.offers ?? [];
  const contactReady = !isLoading && Boolean(payload);

  const t = COPY[lang];

  useEffect(() => {
    const seo = buildPublicSeoMetadata(website);
    document.title = seo.title;
    const descEl = document.querySelector('meta[name="description"]');
    if (descEl) descEl.setAttribute("content", seo.description);
    const ogTitleEl = document.querySelector('meta[property="og:title"]');
    if (ogTitleEl) ogTitleEl.setAttribute("content", seo.ogTitle);
    const ogDescEl = document.querySelector('meta[property="og:description"]');
    if (ogDescEl) ogDescEl.setAttribute("content", seo.ogDescription);
  }, [
    website.addressBn,
    website.addressEn,
    website.helplinePhone,
    website.email,
  ]);

  const helplinePhone = website.helplinePhone;
  const whatsappNumber = website.whatsappNumber || helplinePhone;
  const telHref = buildSafeTelHref(helplinePhone);
  const generalWaHref = buildSafeWhatsappHref(
    whatsappNumber,
    t.waPrefillGeneral,
  );

  const filteredBatches = useMemo(() => {
    if (selectedClass === "ALL") return batches;
    return batches.filter((b) => b.className === selectedClass);
  }, [batches, selectedClass]);

  const inquiryMutation = useMutation({
    mutationFn: (body: {
      studentName: string;
      studentClass: string;
      phone: string;
      courseInterest?: string;
      batchInterest?: string;
      message?: string;
      companyTrap?: string;
    }) =>
      apiRequest<{ inquiryId: string; status: string; createdAt: string }>(
        "/public/inquiries",
        {
          method: "POST",
          body,
        },
      ),
    onSuccess: (res) => {
      setFormError(null);
      setSubmittedRef(res.data?.inquiryId || "INQ-OK");
      setStudentName("");
      setStudentClass("");
      setPhone("");
      setCourseInterest("");
      setBatchInterest("");
      setMessage("");
    },
    onError: (err: Error) => {
      setFormError(
        err.message ||
          "Unable to submit inquiry. Please call our helpline directly.",
      );
    },
  });

  const scrollToInquiry = (prefill?: {
    course?: string;
    batch?: string;
    className?: string;
  }) => {
    if (prefill?.course) setCourseInterest(prefill.course);
    if (prefill?.batch) setBatchInterest(prefill.batch);
    if (prefill?.className) setStudentClass(prefill.className);
    setSubmittedRef(null);
    contactRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleInquirySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (studentName.trim().length < 2) {
      setFormError(
        lang === "bn"
          ? "অনুগ্রহ করে শিক্ষার্থীর সঠিক নাম লিখুন।"
          : "Please enter the student name (at least 2 characters).",
      );
      return;
    }
    if (!studentClass.trim()) {
      setFormError(
        lang === "bn"
          ? "অনুগ্রহ করে শিক্ষার্থীর শ্রেণি লিখুন।"
          : "Please enter the student class.",
      );
      return;
    }
    if (phone.replace(/\D/g, "").length < 10) {
      setFormError(
        lang === "bn"
          ? "অনুগ্রহ করে সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন।"
          : "Please enter a valid mobile number (e.g., 017XXXXXXXX).",
      );
      return;
    }

    inquiryMutation.mutate({
      studentName: studentName.trim(),
      studentClass: studentClass.trim(),
      phone: phone.trim(),
      courseInterest: courseInterest.trim() || undefined,
      batchInterest: batchInterest.trim() || undefined,
      message: message.trim() || undefined,
      companyTrap,
    });
  };

  const noticeText =
    lang === "bn" ? website.noticeBannerBn : website.noticeBannerEn;
  const showNotice = Boolean(
    website.noticeBannerEnabled && noticeText?.trim() && !noticeDismissed,
  );

  return (
    <div
      className="min-h-screen overflow-x-clip bg-[#FFFDF8] text-[#111827] pb-20 md:pb-0 selection:bg-[#FF5A36]/20 selection:text-[#111827]"
      style={{ fontFamily: "'Plus Jakarta Sans', 'Hind Siliguri', sans-serif" }}
    >
      {/* Top 2D Scroll Reading Progress Accent */}
      <motion.div
        aria-hidden="true"
        style={{ scaleX: progressScaleX }}
        className="fixed left-0 right-0 top-0 z-50 h-[3px] origin-left bg-gradient-to-r from-[#FF5A36] via-[#F59E0B] via-[#10B981] to-[#6366F1]"
      />

      {/* Slim Notice Strip (Zero pulsing dots) */}
      <AnimatePresence>
        {showNotice && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden border-b border-[#FF5A36]/15 bg-gradient-to-r from-[#FFF3EC] via-[#FFFBEB] to-[#F5F3FF]"
          >
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8">
              <div className="flex items-center gap-2.5 text-xs font-medium text-[#1F2937] sm:text-sm">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#FF5A36]" />
                <span>{noticeText}</span>
              </div>
              <button
                type="button"
                onClick={() => setNoticeDismissed(true)}
                aria-label={t.noticeDismiss}
                className="shrink-0 rounded-full p-1 text-[#6B7280] transition-colors hover:bg-black/5 hover:text-[#111827]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Minimal 3-Zone Top Bar (Wordmark — 4 Clean Links — Lang Switch + 1 Primary Coral CTA) */}
      <header className="sticky top-0 z-40 border-b border-[#111827]/[0.07] bg-[#FFFDF8]/92 backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Brand Wordmark */}
          <a href="#top" className="group flex shrink-0 items-center gap-2.5">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-[#111827] text-white shadow-sm transition-transform duration-300 group-hover:-rotate-6">
              <GraduationCap className="h-5 w-5 text-[#FF7A59]" />
              <span
                aria-hidden="true"
                className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-[#10B981] ring-2 ring-[#FFFDF8]"
              />
            </div>
            <span
              className="text-lg font-extrabold tracking-tight text-[#111827] sm:text-xl"
              style={{
                fontFamily:
                  "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
              }}
            >
              Mentorium
            </span>
          </a>

          {/* Zone 2: 5 Clean Navigation Links */}
          <nav
            className="hidden items-center gap-7 md:flex"
            aria-label="Primary Navigation"
          >
            <a
              href="#play-3d"
              className="whitespace-nowrap text-sm font-semibold text-[#4B5563] transition-colors hover:text-[#EC4899]"
            >
              {t.navGame}
            </a>
            <a
              href="#courses"
              className="whitespace-nowrap text-sm font-semibold text-[#4B5563] transition-colors hover:text-[#FF5A36]"
            >
              {t.navCourses}
            </a>
            <a
              href="#batches"
              className="whitespace-nowrap text-sm font-semibold text-[#4B5563] transition-colors hover:text-[#6366F1]"
            >
              {t.navBatches}
            </a>
            {offers.length > 0 && (
              <a
                href="#offers"
                className="whitespace-nowrap text-sm font-semibold text-[#4B5563] transition-colors hover:text-[#059669]"
              >
                {t.navOffers}
              </a>
            )}
            <a
              href="#contact"
              className="whitespace-nowrap text-sm font-semibold text-[#4B5563] transition-colors hover:text-[#111827]"
            >
              {t.navContact}
            </a>
            <Link
              to="/exam"
              className="whitespace-nowrap text-sm font-bold text-[#FF5A36] underline-offset-4 transition-colors hover:text-[#E84723] hover:underline"
            >
              {t.navExam}
            </Link>
          </nav>

          {/* Zone 3: Compact Language Toggle + Single Primary CTA */}
          <div className="flex items-center gap-2.5">
            <div
              role="group"
              aria-label="Language switcher"
              className="relative inline-flex rounded-full border border-[#111827]/12 bg-white p-0.5 text-xs font-semibold"
            >
              {(["bn", "en"] as const).map((code) => {
                const active = lang === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => { setLang(code); window.localStorage.setItem("mentorium-lang", code); }}
                    className={`relative z-10 rounded-full px-2.5 py-1 transition-colors ${
                      active
                        ? "text-white"
                        : "text-[#4B5563] hover:text-[#111827]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="public-lang-pill"
                        transition={{
                          type: "spring",
                          stiffness: 420,
                          damping: 32,
                        }}
                        className="absolute inset-0 -z-10 rounded-full bg-[#111827]"
                      />
                    )}
                    {code === "bn" ? "বাংলা" : "EN"}
                  </button>
                );
              })}
            </div>

            <a
              href={telHref}
              className="hidden items-center gap-2 rounded-full bg-[#FF5A36] px-4 py-2 text-sm font-bold text-white shadow-[0_8px_20px_-6px_rgba(255,90,54,0.55)] transition-all hover:-translate-y-0.5 hover:bg-[#E84723] sm:inline-flex"
            >
              <Phone className="h-4 w-4" />
              <span>{t.callNow}</span>
            </a>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle Menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#111827]/12 bg-white text-[#111827] md:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden border-t border-[#111827]/[0.07] bg-white md:hidden"
            >
              <div className="flex flex-col gap-1 px-4 py-3">
                <a
                  href="#play-3d"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-sm font-semibold text-[#1F2937] hover:bg-[#FDF2F8]"
                >
                  {t.navGame}
                </a>
                <a
                  href="#courses"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-sm font-semibold text-[#1F2937] hover:bg-[#FFF5F2]"
                >
                  {t.navCourses}
                </a>
                <a
                  href="#batches"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-sm font-semibold text-[#1F2937] hover:bg-[#F5F3FF]"
                >
                  {t.navBatches}
                </a>
                {offers.length > 0 && (
                  <a
                    href="#offers"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-xl px-3 py-2.5 text-sm font-semibold text-[#1F2937] hover:bg-[#ECFDF5]"
                  >
                    {t.navOffers}
                  </a>
                )}
                <a
                  href="#contact"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-sm font-semibold text-[#1F2937] hover:bg-[#FFFBEB]"
                >
                  {t.navContact}
                </a>
                <Link
                  to="/exam"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl bg-[#FFF5F2] px-3 py-2.5 text-sm font-bold text-[#FF5A36] hover:bg-[#FFE8E0]"
                >
                  {t.navExam}
                </Link>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* HERO SECTION: Expressive Editorial Typography + Interactive 3D Academic Sculpture */}
      <section
        id="top"
        className="relative overflow-hidden pt-8 pb-16 sm:pt-12 sm:pb-24"
      >
        {/* Animated 2D Geometric Background Arcs */}
        <motion.svg
          aria-hidden="true"
          viewBox="0 0 1200 600"
          fill="none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.9 }}
          className="pointer-events-none absolute -top-12 left-1/2 -z-10 h-[560px] w-[1240px] -translate-x-1/2 opacity-65"
        >
          <motion.path
            d="M-60 440 C 210 180, 560 520, 890 140 C 1020 -10, 1140 60, 1260 120"
            stroke="url(#heroRibbonA)"
            strokeWidth="2.5"
            strokeDasharray="10 10"
            animate={{ strokeDashoffset: [0, -80] }}
            transition={{ duration: 16, repeat: Infinity, ease: "linear" }}
          />
          <motion.circle
            cx="140"
            cy="120"
            r="62"
            stroke="#FF5A36"
            strokeOpacity="0.16"
            strokeWidth="2"
            animate={{ y: [0, -10, 0] }}
            transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.circle
            cx="1090"
            cy="460"
            r="84"
            stroke="#6366F1"
            strokeOpacity="0.14"
            strokeWidth="2"
            animate={{ y: [0, 12, 0] }}
            transition={{ duration: 8.5, repeat: Infinity, ease: "easeInOut" }}
          />
          <defs>
            <linearGradient
              id="heroRibbonA"
              x1="0"
              y1="0"
              x2="1200"
              y2="0"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FF5A36" stopOpacity="0.35" />
              <stop offset="48%" stopColor="#F59E0B" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#6366F1" stopOpacity="0.32" />
            </linearGradient>
          </defs>
        </motion.svg>

        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-8 lg:px-8">
          {/* Left Editorial Column */}
          <div className="lg:col-span-6">
            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className={`mb-4 text-xs font-bold text-[#FF5A36] ${
                lang === "en"
                  ? "uppercase tracking-[0.18em]"
                  : "tracking-normal"
              }`}
            >
              {t.heroEyebrow} · {t.brandSub}
            </motion.p>

            <motion.h1
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.06 }}
              className="text-4xl font-extrabold leading-[1.12] tracking-tight text-[#111827] sm:text-5xl lg:text-[3.55rem]"
              style={{
                fontFamily:
                  "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
              }}
            >
              {t.heroTitleTop}{" "}
              <span className="bg-gradient-to-r from-[#FF5A36] via-[#EC4899] to-[#6366F1] bg-clip-text text-transparent">
                {t.heroTitleAccent}
              </span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.14 }}
              className="mt-5 max-w-xl text-base leading-relaxed text-[#4B5563] sm:text-lg"
            >
              {lang === "bn" ? website.taglineBn : website.taglineEn}
            </motion.p>

            {/* Primary & Secondary Action Pair */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.22 }}
              className="mt-8 flex flex-wrap items-center gap-3.5"
            >
              <a
                href={telHref}
                className="inline-flex items-center gap-2.5 rounded-2xl bg-[#FF5A36] px-6 py-3.5 text-sm font-bold text-white shadow-[0_14px_28px_-10px_rgba(255,90,54,0.62)] transition-all hover:-translate-y-0.5 hover:bg-[#E84723] sm:text-base"
              >
                <Phone className="h-4 w-4 shrink-0" />
                <span>
                  {contactReady ? (
                    <>
                      {t.callNow} ·{" "}
                      <span className="font-mono tracking-tight">
                        {helplinePhone}
                      </span>
                    </>
                  ) : (
                    t.heroPrimaryCta
                  )}
                </span>
              </a>

              <button
                type="button"
                onClick={() => scrollToInquiry()}
                className="inline-flex items-center gap-2 rounded-2xl border border-[#111827]/15 bg-white px-6 py-3.5 text-sm font-bold text-[#111827] shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#6366F1]/40 hover:bg-[#F5F3FF] sm:text-base"
              >
                <span>{t.heroSecondaryCta}</span>
                <ArrowRight className="h-4 w-4 text-[#6366F1]" />
              </button>
            </motion.div>

            {/* Clean Unboxed Live Metrics Strip (Zero Pills!) */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.3 }}
              className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-3 border-t border-[#111827]/10 pt-6"
            >
              <div>
                <div
                  className="text-2xl font-extrabold text-[#111827] sm:text-3xl"
                  style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}
                >
                  {isLoading ? "—" : courses.length}
                </div>
                <div className="text-xs font-medium text-[#6B7280]">
                  {t.statCourses}
                </div>
              </div>
              <div className="h-8 w-px bg-[#111827]/10" aria-hidden="true" />
              <div>
                <div
                  className="text-2xl font-extrabold text-[#6366F1] sm:text-3xl"
                  style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}
                >
                  {isLoading ? "—" : batches.length}
                </div>
                <div className="text-xs font-medium text-[#6B7280]">
                  {t.statBatches}
                </div>
              </div>
              <div className="h-8 w-px bg-[#111827]/10" aria-hidden="true" />
              <div>
                <div
                  className="text-2xl font-extrabold text-[#059669] sm:text-3xl"
                  style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}
                >
                  {isLoading ? "—" : availableClasses.length || courses.length}
                </div>
                <div className="text-xs font-medium text-[#6B7280]">
                  {t.statClasses}
                </div>
              </div>
            </motion.div>

            <p className="mt-4 text-xs font-medium text-[#6B7280]">
              {t.feeNote}
            </p>
          </div>

          {/* Right Interactive Three.js 3D Academic Sculpture Column */}
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6"
          >
            <AcademicHero3D
              lang={lang}
              className="h-[340px] w-full sm:h-[430px] lg:h-[490px]"
            />
          </motion.div>
        </div>
      </section>

      {/* BRANDED MENTORIUM EXAM & PREPARATION HUB SECTION */}
      <PublicExamPromoSection lang={lang} />

      {/* PLAYABLE 3D MINI-GAME ARCADE SECTION (Mentorium Sky Dash 3D) */}
      <section id="play-3d" className="scroll-mt-20 py-10 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p
                className={`text-xs font-bold text-[#FF5A36] ${
                  lang === "en"
                    ? "uppercase tracking-[0.18em]"
                    : "tracking-normal"
                }`}
              >
                {t.gameKicker}
              </p>
              <h2
                className="mt-2 text-3xl font-extrabold tracking-tight text-[#111827] sm:text-4xl"
                style={{
                  fontFamily:
                    "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
                }}
              >
                {t.gameHeading}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#4B5563] sm:text-base">
                {t.gameSub}
              </p>
            </div>

            <a
              href="#logic-lab"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap self-start rounded-full border border-[#4F46E5]/20 bg-[#EEF2FF] px-4 py-2 text-xs font-bold text-[#4338CA] transition-colors hover:bg-[#E0E7FF] sm:self-end sm:text-sm"
            >
              <span>{t.jumpToLogicLab}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>

          <SkyDash3DGame
            lang={lang}
            helplinePhone={helplinePhone}
            onAdmissionInquire={() => {
              document
                .getElementById("contact")
                ?.scrollIntoView({ behavior: "smooth" });
            }}
          />
        </div>
      </section>

      {/* INTERACTIVE 3D LOGIC GATE SIMULATOR & PUZZLE GAME SECTION */}
      <section id="logic-lab" className="scroll-mt-20 py-10 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p
                className={`text-xs font-bold text-[#4F46E5] ${
                  lang === "en"
                    ? "uppercase tracking-[0.18em]"
                    : "tracking-normal"
                }`}
              >
                {t.logicKicker}
              </p>
              <h2
                className="mt-2 text-3xl font-extrabold tracking-tight text-[#111827] sm:text-4xl"
                style={{
                  fontFamily:
                    "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
                }}
              >
                {t.logicHeading}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#4B5563] sm:text-base">
                {t.logicSub}
              </p>
            </div>

            <a
              href="#quiz-arena"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap self-start rounded-full border border-[#F59E0B]/30 bg-[#FFFBEB] px-4 py-2 text-xs font-bold text-[#B45309] transition-colors hover:bg-[#FEF3C7] sm:self-end sm:text-sm"
            >
              <span>{t.jumpToQuiz}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>

          <LogicGateLab3D lang={lang} />
        </div>
      </section>

      {/* 3D ANIMATED ACADEMIC QUIZ GAME & RANKED LEADERBOARD SECTION */}
      <section id="quiz-arena" className="scroll-mt-20 py-10 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-6 max-w-2xl">
            <p
              className={`text-xs font-bold text-[#D97706] ${
                lang === "en"
                  ? "uppercase tracking-[0.18em]"
                  : "tracking-normal"
              }`}
            >
              {t.quizKicker}
            </p>
            <h2
              className="mt-2 text-3xl font-extrabold tracking-tight text-[#111827] sm:text-4xl"
              style={{
                fontFamily:
                  "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
              }}
            >
              {t.quizHeading}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#4B5563] sm:text-base">
              {t.quizSub}
            </p>
          </div>

          <AcademicQuiz3D lang={lang} />
        </div>
      </section>

      {/* ASYMMETRIC COLORFUL MINIMAL STUDIO BENTO (Why Mentorium) */}
      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.5 }}
            className="max-w-2xl"
          >
            <p
              className={`text-xs font-bold text-[#6366F1] ${
                lang === "en"
                  ? "uppercase tracking-[0.18em]"
                  : "tracking-normal"
              }`}
            >
              {t.studioKicker}
            </p>
            <h2
              className="mt-2.5 text-3xl font-extrabold tracking-tight text-[#111827] sm:text-4xl"
              style={{
                fontFamily:
                  "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
              }}
            >
              {t.studioHeading}
            </h2>
          </motion.div>

          <div className="mt-10 grid gap-5 lg:grid-cols-12">
            {/* Large Asymmetric Feature Photo Frame (7 cols) */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.55 }}
              className="lg:col-span-7"
            >
              <TiltCard3D glowColor="rgba(99, 102, 241, 0.14)" maxTilt={4}>
                <div className="group relative flex h-full flex-col justify-between overflow-hidden rounded-[2rem] border border-[#111827]/[0.08] bg-white p-5 shadow-[0_18px_45px_-28px_rgba(17,24,39,0.22)] sm:p-6">
                  <div className="overflow-hidden rounded-[1.45rem]">
                    <img
                      src={campusMentorshipImg}
                      alt={t.studioPhotoCaption}
                      className="h-64 w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04] sm:h-80"
                    />
                  </div>
                  <div className="mt-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                    <div>
                      <p className="text-base font-bold text-[#111827] sm:text-lg">
                        {t.studioPhotoCaption}
                      </p>
                      <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[#4B5563]">
                        {lang === "bn" ? website.aboutBn : website.aboutEn}
                      </p>
                    </div>
                  </div>
                </div>
              </TiltCard3D>
            </motion.div>

            {/* Right Colorful Minimal Stack (5 cols) */}
            <div className="flex flex-col gap-5 lg:col-span-5">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.45, delay: 0.06 }}
              >
                <TiltCard3D glowColor="rgba(255, 90, 54, 0.15)" maxTilt={5}>
                  <div className="rounded-[1.75rem] border border-[#FF5A36]/15 bg-[#FFF5F2] p-6">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FF5A36] text-white shadow-sm">
                      <BookOpen className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-lg font-bold text-[#111827]">
                      {t.bento1Title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#4B5563]">
                      {t.bento1Desc}
                    </p>
                  </div>
                </TiltCard3D>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.45, delay: 0.14 }}
              >
                <TiltCard3D glowColor="rgba(16, 185, 129, 0.15)" maxTilt={5}>
                  <div className="rounded-[1.75rem] border border-[#10B981]/20 bg-[#ECFDF5] p-6">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#059669] text-white shadow-sm">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-lg font-bold text-[#111827]">
                      {t.bento2Title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#4B5563]">
                      {t.bento2Desc}
                    </p>
                  </div>
                </TiltCard3D>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.45, delay: 0.22 }}
              >
                <TiltCard3D glowColor="rgba(99, 102, 241, 0.16)" maxTilt={5}>
                  <div className="rounded-[1.75rem] border border-[#6366F1]/20 bg-[#F5F3FF] p-6">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#6366F1] text-white shadow-sm">
                      <Users className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-lg font-bold text-[#111827]">
                      {t.bento3Title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#4B5563]">
                      {t.bento3Desc}
                    </p>
                  </div>
                </TiltCard3D>
              </motion.div>
            </div>
          </div>
        </div>
      </section>

      {/* ACTIVE COURSES SECTION (Live-synced from MMS, ZERO fees) */}
      <section id="courses" className="scroll-mt-20 py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p
                className={`text-xs font-bold text-[#FF5A36] ${
                  lang === "en"
                    ? "uppercase tracking-[0.18em]"
                    : "tracking-normal"
                }`}
              >
                {t.coursesKicker}
              </p>
              <h2
                className="mt-2 text-3xl font-extrabold tracking-tight text-[#111827] sm:text-4xl"
                style={{
                  fontFamily:
                    "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
                }}
              >
                {t.coursesTitle}
              </h2>
              <p className="mt-2 max-w-xl text-sm text-[#4B5563] sm:text-base">
                {t.coursesSub}
              </p>
            </div>
            <a
              href={telHref}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#FF5A36] transition-colors hover:text-[#111827]"
            >
              <span>{t.callForFees}</span>
              <ArrowUpRight className="h-4 w-4" />
            </a>
          </div>

          {isLoading ? (
            <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-64 animate-pulse rounded-[1.75rem] border border-[#111827]/[0.06] bg-white p-6"
                />
              ))}
            </div>
          ) : courses.length === 0 ? (
            <div className="mt-10 rounded-[1.75rem] border border-[#111827]/[0.08] bg-white p-10 text-center">
              <p className="text-sm font-medium text-[#4B5563]">
                {t.coursesEmpty}
              </p>
              <a
                href={telHref}
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#FF5A36] px-5 py-2.5 text-sm font-bold text-white"
              >
                <Phone className="h-4 w-4" />
                <span>{helplinePhone}</span>
              </a>
            </div>
          ) : (
            <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {courses.map((course, idx) => {
                const palette = CARD_PALETTES[idx % CARD_PALETTES.length];
                const dioramaTheme = classifyCourseDioramaTheme(course, idx);
                return (
                  <motion.div
                    key={course.courseId}
                    initial={{ opacity: 0, y: 24 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.12 }}
                    transition={{ duration: 0.45, delay: (idx % 3) * 0.07 }}
                  >
                    <TiltCard3D glowColor={palette.glow} maxTilt={6}>
                      <article className="flex h-full flex-col justify-between overflow-hidden rounded-[1.75rem] border border-[#111827]/[0.08] bg-white shadow-[0_16px_38px_-26px_rgba(17,24,39,0.22)] transition-shadow hover:shadow-[0_22px_50px_-24px_rgba(17,24,39,0.28)]">
                        <div>
                          <CourseCardDiorama
                            theme={dioramaTheme}
                            lang={lang}
                            courseName={course.name}
                          />
                          <div className="p-6">
                            <p
                              className={`text-xs font-bold uppercase tracking-wider ${palette.accentText}`}
                            >
                              {course.category} · {course.academicLevel}
                            </p>
                            <h3
                              className="mt-2 text-xl font-extrabold leading-snug text-[#111827]"
                              style={{
                                fontFamily:
                                  "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
                              }}
                            >
                              {course.name}
                            </h3>
                            {course.description && (
                              <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-[#4B5563]">
                                {course.description}
                              </p>
                            )}
                            {course.subjectNames.length > 0 && (
                              <p className="mt-4 text-xs font-medium leading-relaxed text-[#6B7280]">
                                {course.subjectNames.join(" · ")}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="border-t border-[#111827]/[0.06] bg-[#FAFAFC]/70 px-6 py-4">
                          <div className="mb-3 flex items-center justify-between text-xs font-semibold text-[#4B5563]">
                            <span>
                              {course.activeBatchCount} {t.activeBatchesUnit}
                            </span>
                            <span className="font-mono text-[#6B7280]">
                              {contactReady ? helplinePhone : "···"}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <a
                              href={telHref}
                              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#111827] px-3.5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#FF5A36]"
                            >
                              <Phone className="h-3.5 w-3.5" />
                              <span>{t.callForFees}</span>
                            </a>
                            <button
                              type="button"
                              onClick={() =>
                                scrollToInquiry({ course: course.name })
                              }
                              className="inline-flex items-center justify-center rounded-xl border border-[#111827]/12 bg-white px-3.5 py-2.5 text-xs font-bold text-[#111827] transition-colors hover:border-[#6366F1]/40 hover:text-[#4F46E5]"
                            >
                              {t.inquireBtn}
                            </button>
                          </div>
                        </div>
                      </article>
                    </TiltCard3D>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ADMISSION OFFERS & SCHOLARSHIPS (Only shown when real active offers exist in MMS) */}
      {offers.length > 0 && (
        <section id="offers" className="scroll-mt-20 py-14 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="relative overflow-hidden rounded-[2.5rem] border border-[#111827]/[0.07] bg-gradient-to-br from-[#FFF4ED] via-[#FFFFFF] to-[#F4F2FF] p-7 sm:p-11">
              <div className="max-w-2xl">
                <p
                  className={`text-xs font-bold text-[#059669] ${
                    lang === "en"
                      ? "uppercase tracking-[0.18em]"
                      : "tracking-normal"
                  }`}
                >
                  {t.offersKicker}
                </p>
                <h2
                  className="mt-2 text-3xl font-extrabold tracking-tight text-[#111827] sm:text-4xl"
                  style={{
                    fontFamily:
                      "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
                  }}
                >
                  {t.offersTitle}
                </h2>
                <p className="mt-2 text-sm text-[#4B5563] sm:text-base">
                  {t.offersSub}
                </p>
              </div>

              <div className="mt-9 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {offers.map((offer, idx) => {
                  const palette =
                    CARD_PALETTES[(idx + 1) % CARD_PALETTES.length];
                  return (
                    <motion.div
                      key={offer.offerId}
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.15 }}
                      transition={{ duration: 0.45, delay: idx * 0.08 }}
                    >
                      <TiltCard3D glowColor={palette.glow} maxTilt={5}>
                        <div className="flex h-full flex-col justify-between rounded-[1.75rem] border border-[#111827]/[0.08] bg-white p-6 shadow-xs">
                          <div>
                            <div className="flex items-baseline justify-between gap-2">
                              <span
                                className={`text-2xl font-extrabold ${palette.accentText}`}
                                style={{
                                  fontFamily:
                                    "'Bricolage Grotesque', sans-serif",
                                }}
                              >
                                {String(idx + 1).padStart(2, "0")}
                              </span>
                              {(lang === "bn"
                                ? offer.labelBn
                                : offer.labelEn) && (
                                <span className="text-xs font-semibold text-[#6B7280]">
                                  {lang === "bn"
                                    ? offer.labelBn
                                    : offer.labelEn}
                                </span>
                              )}
                            </div>
                            <h3 className="mt-3 text-lg font-extrabold text-[#111827]">
                              {lang === "bn" ? offer.titleBn : offer.titleEn}
                            </h3>
                            <p className="mt-2 text-sm leading-relaxed text-[#4B5563]">
                              {lang === "bn"
                                ? offer.descriptionBn
                                : offer.descriptionEn}
                            </p>
                          </div>

                          <div className="mt-5 flex items-center justify-between border-t border-[#111827]/[0.06] pt-4">
                            <span className="text-xs font-medium text-[#6B7280]">
                              {offer.validUntil || ""}
                            </span>
                            <a
                              href={telHref}
                              className={`inline-flex items-center gap-1 text-xs font-bold ${palette.accentText} hover:underline`}
                            >
                              <span>{t.callForOffer}</span>
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        </div>
                      </TiltCard3D>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* PUBLIC BATCHES & CLASS SCHEDULE SECTION */}
      <section id="batches" className="scroll-mt-20 py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <p
                className={`text-xs font-bold text-[#6366F1] ${
                  lang === "en"
                    ? "uppercase tracking-[0.18em]"
                    : "tracking-normal"
                }`}
              >
                {t.batchesKicker}
              </p>
              <h2
                className="mt-2 text-3xl font-extrabold tracking-tight text-[#111827] sm:text-4xl"
                style={{
                  fontFamily:
                    "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
                }}
              >
                {t.batchesTitle}
              </h2>
              <p className="mt-2 max-w-xl text-sm text-[#4B5563] sm:text-base">
                {t.batchesSub}
              </p>
            </div>

            {/* Shared-Layout Animated Class Filter Tabs */}
            {availableClasses.length > 0 && (
              <div
                role="tablist"
                aria-label="Filter batches by class"
                className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#111827]/[0.08] bg-white p-1.5"
              >
                {["ALL", ...availableClasses].map((cls) => {
                  const active = selectedClass === cls;
                  return (
                    <button
                      key={cls}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedClass(cls)}
                      className={`relative z-10 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                        active
                          ? "text-white"
                          : "text-[#4B5563] hover:text-[#111827]"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="active-class-tab"
                          transition={{
                            type: "spring",
                            stiffness: 420,
                            damping: 32,
                          }}
                          className="absolute inset-0 -z-10 rounded-xl bg-[#6366F1] shadow-sm"
                        />
                      )}
                      {cls === "ALL" ? t.allClasses : cls}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {isLoading ? (
            <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-56 animate-pulse rounded-[1.75rem] border border-[#111827]/[0.06] bg-white p-6"
                />
              ))}
            </div>
          ) : filteredBatches.length === 0 ? (
            <div className="mt-10 rounded-[1.75rem] border border-[#111827]/[0.08] bg-white p-10 text-center">
              <p className="text-sm font-medium text-[#4B5563]">
                {t.batchesEmpty}
              </p>
              <a
                href={telHref}
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#111827] px-5 py-2.5 text-sm font-bold text-white"
              >
                <Phone className="h-4 w-4" />
                <span>{helplinePhone}</span>
              </a>
            </div>
          ) : (
            <motion.div
              layout
              className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3"
            >
              <AnimatePresence mode="popLayout">
                {filteredBatches.map((batch, idx) => {
                  const palette =
                    CARD_PALETTES[(idx + 2) % CARD_PALETTES.length];
                  const batchTheme = classifyCourseDioramaTheme(
                    {
                      name: batch.name,
                      category: batch.category,
                      academicLevel: batch.className,
                      description: batch.courseName,
                      subjectNames: batch.subjectNames,
                    },
                    idx,
                  );
                  const batchWaHref = buildSafeWhatsappHref(
                    whatsappNumber,
                    t.waPrefillBatch(batch.name),
                  );
                  return (
                    <motion.div
                      key={batch.batchId}
                      layout
                      initial={{ opacity: 0, scale: 0.96, y: 12 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      transition={{ duration: 0.3 }}
                    >
                      <TiltCard3D glowColor={palette.glow} maxTilt={5}>
                        <article className="flex h-full flex-col justify-between overflow-hidden rounded-[1.75rem] border border-[#111827]/[0.08] bg-white shadow-[0_14px_34px_-24px_rgba(17,24,39,0.2)] transition-shadow hover:shadow-[0_22px_50px_-24px_rgba(17,24,39,0.28)]">
                          <div>
                            <CourseCardDiorama
                              theme={batchTheme}
                              lang={lang}
                              courseName={batch.name}
                            />
                            <div className="p-6">
                              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                                <span className={palette.accentText}>
                                  {batch.className}
                                </span>
                                {batch.category && (
                                  <span className="text-[#6B7280]">
                                    {batch.category}
                                  </span>
                                )}
                              </div>

                              <h3
                                className="mt-2 text-lg font-extrabold text-[#111827]"
                                style={{
                                  fontFamily:
                                    "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
                                }}
                              >
                                {batch.name}
                              </h3>

                              {batch.courseName && (
                                <p className="mt-1 text-xs font-medium text-[#6B7280]">
                                  {batch.courseName}
                                </p>
                              )}

                              <div className="mt-4 space-y-2 border-t border-[#111827]/[0.06] pt-4 text-xs text-[#374151]">
                                <div className="flex items-start gap-2">
                                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6366F1]" />
                                  <span>
                                    <strong className="font-semibold text-[#111827]">
                                      {t.scheduleLabel}:
                                    </strong>{" "}
                                    {batch.schedule || "—"}
                                  </span>
                                </div>
                                {batch.startDate && (
                                  <div className="flex items-center gap-2">
                                    <Calendar className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                                    <span>
                                      <strong className="font-semibold text-[#111827]">
                                        {t.startLabel}:
                                      </strong>{" "}
                                      {batch.startDate}
                                    </span>
                                  </div>
                                )}
                                {batch.subjectNames.length > 0 && (
                                  <p className="pt-1 text-[11px] font-medium text-[#6B7280]">
                                    {batch.subjectNames.join(" · ")}
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 border-t border-[#111827]/[0.06] bg-[#FAFAFC]/70 px-6 py-4">
                            <a
                              href={telHref}
                              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#FF5A36] px-3 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#E84723]"
                            >
                              <Phone className="h-3.5 w-3.5" />
                              <span>{t.callForFees}</span>
                            </a>
                            <a
                              href={batchWaHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={t.whatsappFee}
                              className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#10B981]/30 bg-[#ECFDF5] px-3 py-2.5 text-xs font-bold text-[#047857] transition-colors hover:bg-[#059669] hover:text-white"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">
                                {t.whatsappFee}
                              </span>
                            </a>
                            <button
                              type="button"
                              onClick={() =>
                                scrollToInquiry({
                                  course: batch.courseName || undefined,
                                  batch: batch.name,
                                  className: batch.className,
                                })
                              }
                              className="inline-flex items-center justify-center rounded-xl border border-[#111827]/12 bg-white px-3 py-2.5 text-xs font-bold text-[#111827] transition-colors hover:border-[#6366F1]/40 hover:text-[#4F46E5]"
                            >
                              {t.inquireBtn}
                            </button>
                          </div>
                        </article>
                      </TiltCard3D>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </motion.div>
          )}
        </div>
      </section>

      {/* CONTACT & ADMISSION INQUIRY SPLIT STUDIO SECTION */}
      <section
        id="contact"
        ref={contactRef}
        className="scroll-mt-20 py-14 sm:py-24"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-12">
            {/* Left Dark Ink-Studio Contact Card */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.55 }}
              className="relative overflow-hidden rounded-[2.25rem] bg-[#141229] p-7 text-white sm:p-9 lg:col-span-5"
            >
              {/* Soft colorful studio glow accents */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full opacity-40 blur-3xl"
                style={{
                  background:
                    "radial-gradient(circle, #FF5A36, transparent 70%)",
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-16 -left-12 h-56 w-56 rounded-full opacity-35 blur-3xl"
                style={{
                  background:
                    "radial-gradient(circle, #6366F1, transparent 70%)",
                }}
              />

              <div className="relative z-10 flex h-full flex-col justify-between gap-8">
                <div>
                  <p
                    className={`text-xs font-bold text-[#FF8A5B] ${
                      lang === "en"
                        ? "uppercase tracking-[0.18em]"
                        : "tracking-normal"
                    }`}
                  >
                    {t.contactKicker}
                  </p>
                  <h2
                    className="mt-2.5 text-3xl font-extrabold leading-tight text-white"
                    style={{
                      fontFamily:
                        "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
                    }}
                  >
                    {t.contactTitle}
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-[#CBD5E1]">
                    {t.contactSub}
                  </p>

                  <div className="mt-7 space-y-4">
                    <a
                      href={telHref}
                      className="group flex items-center gap-3.5 rounded-2xl border border-white/10 bg-white/[0.05] p-3.5 transition-colors hover:border-[#FF5A36]/50 hover:bg-white/[0.09]"
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FF5A36] text-white">
                        <Phone className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                          {t.helplineLabel}
                        </div>
                        <div className="mt-0.5 font-mono text-base font-bold text-white">
                          {contactReady ? helplinePhone : "···········"}
                        </div>
                      </div>
                    </a>

                    <a
                      href={generalWaHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-center gap-3.5 rounded-2xl border border-white/10 bg-white/[0.05] p-3.5 transition-colors hover:border-[#10B981]/50 hover:bg-white/[0.09]"
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#059669] text-white">
                        <MessageCircle className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                          {t.whatsappLabel}
                        </div>
                        <div className="mt-0.5 font-mono text-base font-bold text-white">
                          {contactReady ? whatsappNumber : "···········"}
                        </div>
                      </div>
                    </a>

                    {website.email && (
                      <a
                        href={`mailto:${website.email}`}
                        className="group flex items-center gap-3.5 rounded-2xl border border-white/10 bg-white/[0.05] p-3.5 transition-colors hover:border-[#8B5CF6]/50 hover:bg-white/[0.09]"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6366F1] text-white">
                          <Mail className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                            {t.emailLabel}
                          </div>
                          <div className="mt-0.5 truncate text-sm font-semibold text-white">
                            {contactReady
                              ? website.email
                              : "···················"}
                          </div>
                        </div>
                      </a>
                    )}

                    <div className="space-y-2.5 pt-2 text-xs text-[#CBD5E1]">
                      <div className="flex items-start gap-2.5">
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
                        <span>
                          {lang === "bn"
                            ? website.addressBn
                            : website.addressEn}
                        </span>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                        <span>
                          {lang === "bn"
                            ? website.officeHoursBn
                            : website.officeHoursEn}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="overflow-hidden rounded-2xl border border-white/10">
                  <img
                    src={heroStudyImg}
                    alt={
                      lang === "bn"
                        ? "মেন্টোরিয়াম ক্যাম্পাস"
                        : "Mentorium Campus"
                    }
                    className="h-32 w-full object-cover opacity-90"
                  />
                </div>
              </div>
            </motion.div>

            {/* Right Clean Sunlit Admission Inquiry Form */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.55, delay: 0.08 }}
              className="rounded-[2.25rem] border border-[#111827]/[0.08] bg-white p-7 shadow-[0_20px_50px_-30px_rgba(17,24,39,0.2)] sm:p-9 lg:col-span-7"
            >
              <AnimatePresence mode="wait">
                {submittedRef ? (
                  <motion.div
                    key="inquiry-success"
                    initial={{ opacity: 0, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="flex h-full min-h-[380px] flex-col items-center justify-center text-center"
                  >
                    <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#ECFDF5]">
                      <svg
                        viewBox="0 0 52 52"
                        className="h-12 w-12"
                        fill="none"
                      >
                        <motion.circle
                          cx="26"
                          cy="26"
                          r="23"
                          stroke="#10B981"
                          strokeWidth="3"
                          initial={{ pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ duration: 0.45 }}
                        />
                        <motion.path
                          d="M16 26.5 L23 33.5 L36.5 19"
                          stroke="#059669"
                          strokeWidth="3.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          initial={{ pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ duration: 0.4, delay: 0.25 }}
                        />
                      </svg>
                    </div>

                    <h3
                      className="mt-5 text-2xl font-extrabold text-[#111827]"
                      style={{
                        fontFamily:
                          "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
                      }}
                    >
                      {t.successTitle}
                    </h3>
                    <p className="mt-2 max-w-md text-sm text-[#4B5563]">
                      {t.successSub}
                    </p>

                    <div className="mt-5 rounded-2xl border border-[#10B981]/25 bg-[#ECFDF5] px-5 py-3">
                      <span className="text-xs font-semibold text-[#047857]">
                        {t.refCode}:{" "}
                      </span>
                      <span className="font-mono text-base font-extrabold text-[#065F46]">
                        {submittedRef}
                      </span>
                    </div>

                    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => setSubmittedRef(null)}
                        className="rounded-xl border border-[#111827]/15 bg-white px-5 py-2.5 text-sm font-bold text-[#111827] hover:bg-[#F9FAFB]"
                      >
                        {t.sendAnother}
                      </button>
                      <a
                        href={telHref}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#FF5A36] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#E84723]"
                      >
                        <Phone className="h-4 w-4" />
                        <span>{t.callNow}</span>
                      </a>
                    </div>
                  </motion.div>
                ) : (
                  <motion.form
                    key="inquiry-form"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onSubmit={handleInquirySubmit}
                    className="space-y-5"
                    noValidate
                  >
                    <div>
                      <h3
                        className="text-2xl font-extrabold text-[#111827]"
                        style={{
                          fontFamily:
                            "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
                        }}
                      >
                        {t.formTitle}
                      </h3>
                      <p className="mt-1 text-sm text-[#4B5563]">
                        {t.formDesc}
                      </p>
                    </div>

                    {/* Honeypot field hidden from human visitors */}
                    <input
                      type="text"
                      name="companyTrap"
                      value={companyTrap}
                      onChange={(e) => setCompanyTrap(e.target.value)}
                      tabIndex={-1}
                      autoComplete="off"
                      aria-hidden="true"
                      className="hidden"
                    />

                    {formError && (
                      <div
                        role="alert"
                        className="rounded-2xl border border-[#FF5A36]/30 bg-[#FFF5F2] px-4 py-3 text-xs font-semibold text-[#C83516]"
                      >
                        {formError}
                      </div>
                    )}

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="pub-student-name"
                          className="mb-1.5 block text-xs font-bold text-[#374151]"
                        >
                          {t.studentName} *
                        </label>
                        <input
                          id="pub-student-name"
                          type="text"
                          required
                          value={studentName}
                          onChange={(e) => setStudentName(e.target.value)}
                          placeholder={t.studentNamePh}
                          className="w-full rounded-xl border border-[#111827]/15 bg-[#FFFDF8] px-4 py-3 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#6366F1] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#6366F1]/15"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="pub-student-class"
                          className="mb-1.5 block text-xs font-bold text-[#374151]"
                        >
                          {t.studentClass} *
                        </label>
                        <input
                          id="pub-student-class"
                          type="text"
                          required
                          list="public-class-options"
                          value={studentClass}
                          onChange={(e) => setStudentClass(e.target.value)}
                          placeholder={t.studentClassPh}
                          className="w-full rounded-xl border border-[#111827]/15 bg-[#FFFDF8] px-4 py-3 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#6366F1] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#6366F1]/15"
                        />
                        <datalist id="public-class-options">
                          {availableClasses.map((cls) => (
                            <option key={cls} value={cls} />
                          ))}
                        </datalist>
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="pub-phone"
                          className="mb-1.5 block text-xs font-bold text-[#374151]"
                        >
                          {t.phone} *
                        </label>
                        <input
                          id="pub-phone"
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder={t.phonePh}
                          className="w-full rounded-xl border border-[#111827]/15 bg-[#FFFDF8] px-4 py-3 font-mono text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#6366F1] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#6366F1]/15"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="pub-course"
                          className="mb-1.5 block text-xs font-bold text-[#374151]"
                        >
                          {t.courseInterest}
                        </label>
                        <select
                          id="pub-course"
                          value={courseInterest}
                          onChange={(e) => setCourseInterest(e.target.value)}
                          className="w-full rounded-xl border border-[#111827]/15 bg-[#FFFDF8] px-4 py-3 text-sm text-[#111827] focus:border-[#6366F1] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#6366F1]/15"
                        >
                          <option value="">{t.selectOptional}</option>
                          {courses.map((c) => (
                            <option key={c.courseId} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {batches.length > 0 && (
                      <div>
                        <label
                          htmlFor="pub-batch"
                          className="mb-1.5 block text-xs font-bold text-[#374151]"
                        >
                          {t.batchInterest}
                        </label>
                        <select
                          id="pub-batch"
                          value={batchInterest}
                          onChange={(e) => setBatchInterest(e.target.value)}
                          className="w-full rounded-xl border border-[#111827]/15 bg-[#FFFDF8] px-4 py-3 text-sm text-[#111827] focus:border-[#6366F1] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#6366F1]/15"
                        >
                          <option value="">{t.selectOptional}</option>
                          {batches.map((b) => (
                            <option key={b.batchId} value={b.name}>
                              {b.name} ({b.className})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="pub-message"
                        className="mb-1.5 block text-xs font-bold text-[#374151]"
                      >
                        {t.message}
                      </label>
                      <textarea
                        id="pub-message"
                        rows={3}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder={t.messagePh}
                        className="w-full resize-none rounded-xl border border-[#111827]/15 bg-[#FFFDF8] px-4 py-3 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#6366F1] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#6366F1]/15"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={inquiryMutation.isPending}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF5A36] to-[#F97316] px-6 py-3.5 text-sm font-extrabold text-white shadow-[0_14px_26px_-10px_rgba(255,90,54,0.58)] transition-all hover:-translate-y-0.5 hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60 sm:text-base"
                    >
                      <Check className="h-4 w-4" />
                      <span>
                        {inquiryMutation.isPending
                          ? t.submitting
                          : t.submitInquiry}
                      </span>
                    </button>
                  </motion.form>
                )}
              </AnimatePresence>
            </motion.div>
          </div>
        </div>
      </section>

      <InstallAppSection />

      {/* MINIMAL FOOTER WITH DISCREET MMS PORTAL LINK */}
      <footer className="border-t border-[#111827]/[0.08] bg-white py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div>
            <div className="flex items-center gap-2">
              <span
                className="text-lg font-extrabold text-[#111827]"
                style={{
                  fontFamily:
                    "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
                }}
              >
                Mentorium
              </span>
              <span className="text-xs font-medium text-[#6B7280]">
                · {t.brandSub}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#6B7280]">
              © {new Date().getFullYear()} Mentorium: Institute of Excellence ·{" "}
              {t.footerRights}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-semibold text-[#4B5563]">
            <a href={telHref} className="font-mono hover:text-[#FF5A36]">
              {contactReady ? helplinePhone : "01410-419239"}
            </a>
            {website.email && (
              <a
                href={`mailto:${website.email}`}
                className="hover:text-[#6366F1]"
              >
                {contactReady ? website.email : "hello.mentorium@gmail.com"}
              </a>
            )}
            <Link
              to="/mms-administration"
              className="text-[#9CA3AF] transition-colors hover:text-[#111827]"
            >
              {t.adminPortalLink}
            </Link>
          </div>
        </div>
      </footer>

      {/* COMPACT MOBILE STICKY CALL / WHATSAPP ACTION BAR (54px, < 7% viewport height) */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#111827]/10 bg-[#FFFDF8]/95 px-3 py-2 backdrop-blur-md md:hidden">
        <div className="mx-auto flex max-w-md items-center gap-2.5">
          <a
            href={telHref}
            className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF5A36] text-xs font-bold text-white shadow-sm"
          >
            <Phone className="h-4 w-4" />
            <span>{t.callNow}</span>
          </a>
          <a
            href={generalWaHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#059669] text-xs font-bold text-white shadow-sm"
          >
            <MessageCircle className="h-4 w-4" />
            <span>{t.whatsappFee}</span>
          </a>
        </div>
      </div>
      {/* ANIMATED BOTTOM-LEFT UNIQUE PUBLIC WEBSITE VISIT COUNTER (PUBLIC SITE ONLY) */}
      <PublicVisitCounter lang={lang} />
    </div>
  );
}
