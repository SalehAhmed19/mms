import type {
  AdmissionOffer,
  Batch,
  Course,
  PublicWebsiteBatch,
  PublicWebsiteCourse,
  PublicWebsitePayload,
  Subject,
  SystemSettings,
  WebsiteSettings,
} from "../types/mms";

export const DEFAULT_ADMISSION_OFFERS: AdmissionOffer[] = [
  {
    offerId: "OFR-001",
    titleEn: "Early Bird Admission Benefit",
    titleBn: "আর্লি বার্ড ভর্তি সুবিধা",
    descriptionEn:
      "Students enrolling before the new academic session starts receive priority batch placement and a special admission concession. Call our office for eligibility details.",
    descriptionBn:
      "নতুন শিক্ষাবর্ষ শুরুর আগে ভর্তি হলে পছন্দের ব্যাচে অগ্রাধিকার এবং বিশেষ ভর্তি সুবিধা পাওয়া যাবে। বিস্তারিত জানতে অফিসে কল করুন।",
    labelEn: "Session 2026",
    labelBn: "সেশন ২০২৬",
    validUntil: "Limited seats per batch",
    active: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    offerId: "OFR-002",
    titleEn: "Sibling Concession Policy",
    titleBn: "সহোদর বিশেষ ডিসকাউন্ট",
    descriptionEn:
      "Families with two or more siblings studying at Mentorium qualify for an ongoing monthly tuition concession across active academic batches.",
    descriptionBn:
      "একই পরিবারের একাধিক ভাই-বোন মেন্টোরিয়ামে অধ্যয়নরত থাকলে নিয়মিত মাসিক টিউশনে বিশেষ ছাড় সুবিধা প্রযোজ্য।",
    labelEn: "Family Benefit",
    labelBn: "পারিবারিক সুবিধা",
    validUntil: "Available all year",
    active: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    offerId: "OFR-003",
    titleEn: "Merit & Board Achiever Scholarship",
    titleBn: "মেধা ও বোর্ড কৃতী শিক্ষার্থী বৃত্তি",
    descriptionEn:
      "High-performing learners based on school results or Mentorium assessment tests can apply for merit-based scholarships directly through the academic office.",
    descriptionBn:
      "স্কুল পরীক্ষা বা মেন্টোরিয়াম মূল্যায়ন পরীক্ষায় কৃতিত্বপূর্ণ ফলাফলের ভিত্তিতে মেধাবৃত্তির সুযোগ রয়েছে।",
    labelEn: "Merit Award",
    labelBn: "মেধাবৃত্তি",
    validUntil: "Subject to assessment",
    active: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
];

export const DEFAULT_WEBSITE_SETTINGS: WebsiteSettings = {
  taglineEn:
    "Structured academic mentorship for Class 1–12, SSC, and HSC excellence.",
  taglineBn:
    "১ম–১২শ শ্রেণি, এসএসসি ও এইচএসসি শিক্ষার্থীদের জন্য সুশৃঙ্খল একাডেমিক মেন্টরশিপ।",
  aboutEn:
    "Mentorium: Institute of Excellence blends disciplined classroom instruction, weekly evaluation tests, QR-verified attendance, and direct guardian communication so every student builds lasting conceptual mastery.",
  aboutBn:
    "মেন্টোরিয়াম: ইনস্টিটিউট অফ এক্সিলেন্স-এ নিয়মিত পাঠদান, সাপ্তাহিক ও মাসিক মডেল টেস্ট, কিউআর-ভিত্তিক উপস্থিতি এবং অভিভাবকদের সাথে সরাসরি যোগাযোগের মাধ্যমে প্রতিটি শিক্ষার্থীর শক্ত একাডেমিক ভিত্তি তৈরি করা হয়।",
  helplinePhone: "01410-419239",
  secondaryPhone: "",
  whatsappNumber: "01410-419239",
  email: "hello.mentorium@gmail.com",
  addressEn: "Khandakar Para, Hazrat Shah Jamal Majar Road, Sherpur, Bogura",
  addressBn: "খন্দকার পাড়া, হযরত শাহ জামাল মাজারের দক্ষিণে, শেরপুর, বগুড়া",
  officeHoursEn: "Saturday – Thursday · 09:00 AM – 08:00 PM",
  officeHoursBn: "শনিবার – বৃহস্পতিবার · সকাল ৯:০০ – রাত ৮:০০",
  noticeBannerEnabled: true,
  noticeBannerEn:
    "Admissions open for upcoming academic batches — call our helpline for batch availability and fee details.",
  noticeBannerBn:
    "নতুন ব্যাচে ভর্তি চলছে — ব্যাচের আসন ও ফি সংক্রান্ত বিস্তারিত জানতে সরাসরি কল করুন।",
  offers: DEFAULT_ADMISSION_OFFERS,
};

export function normalizeWebsiteSettings(
  raw?: Partial<WebsiteSettings> | null,
  options?: { includeDefaultOffers?: boolean },
): WebsiteSettings {
  const defaultOffers = options?.includeDefaultOffers
    ? DEFAULT_ADMISSION_OFFERS.map((o) => ({ ...o }))
    : [];
  if (!raw || typeof raw !== "object") {
    return {
      ...DEFAULT_WEBSITE_SETTINGS,
      offers: defaultOffers,
    };
  }
  return {
    taglineEn:
      typeof raw.taglineEn === "string" && raw.taglineEn.trim()
        ? raw.taglineEn.trim()
        : DEFAULT_WEBSITE_SETTINGS.taglineEn,
    taglineBn:
      typeof raw.taglineBn === "string" && raw.taglineBn.trim()
        ? raw.taglineBn.trim()
        : DEFAULT_WEBSITE_SETTINGS.taglineBn,
    aboutEn:
      typeof raw.aboutEn === "string" && raw.aboutEn.trim()
        ? raw.aboutEn.trim()
        : DEFAULT_WEBSITE_SETTINGS.aboutEn,
    aboutBn:
      typeof raw.aboutBn === "string" && raw.aboutBn.trim()
        ? raw.aboutBn.trim()
        : DEFAULT_WEBSITE_SETTINGS.aboutBn,
    helplinePhone:
      typeof raw.helplinePhone === "string" &&
      raw.helplinePhone.trim() &&
      raw.helplinePhone.trim() !== "01700-000000"
        ? raw.helplinePhone.trim()
        : DEFAULT_WEBSITE_SETTINGS.helplinePhone,
    secondaryPhone:
      typeof raw.secondaryPhone === "string" ? raw.secondaryPhone.trim() : "",
    whatsappNumber:
      typeof raw.whatsappNumber === "string" &&
      raw.whatsappNumber.trim() &&
      raw.whatsappNumber.trim() !== "01700-000000"
        ? raw.whatsappNumber.trim()
        : DEFAULT_WEBSITE_SETTINGS.whatsappNumber,
    email:
      typeof raw.email === "string" &&
      raw.email.trim() &&
      raw.email.trim() !== "admissions@mentorium.edu.bd"
        ? raw.email.trim()
        : DEFAULT_WEBSITE_SETTINGS.email,
    addressEn:
      typeof raw.addressEn === "string" && raw.addressEn.trim()
        ? raw.addressEn.trim()
        : DEFAULT_WEBSITE_SETTINGS.addressEn,
    addressBn:
      typeof raw.addressBn === "string" && raw.addressBn.trim()
        ? raw.addressBn.trim()
        : DEFAULT_WEBSITE_SETTINGS.addressBn,
    officeHoursEn:
      typeof raw.officeHoursEn === "string" && raw.officeHoursEn.trim()
        ? raw.officeHoursEn.trim()
        : DEFAULT_WEBSITE_SETTINGS.officeHoursEn,
    officeHoursBn:
      typeof raw.officeHoursBn === "string" && raw.officeHoursBn.trim()
        ? raw.officeHoursBn.trim()
        : DEFAULT_WEBSITE_SETTINGS.officeHoursBn,
    noticeBannerEnabled:
      typeof raw.noticeBannerEnabled === "boolean"
        ? raw.noticeBannerEnabled
        : DEFAULT_WEBSITE_SETTINGS.noticeBannerEnabled,
    noticeBannerEn:
      typeof raw.noticeBannerEn === "string"
        ? raw.noticeBannerEn.trim()
        : DEFAULT_WEBSITE_SETTINGS.noticeBannerEn,
    noticeBannerBn:
      typeof raw.noticeBannerBn === "string"
        ? raw.noticeBannerBn.trim()
        : DEFAULT_WEBSITE_SETTINGS.noticeBannerBn,
    offers: Array.isArray(raw.offers)
      ? raw.offers
          .filter((o): o is AdmissionOffer =>
            Boolean(o && typeof o === "object" && o.offerId),
          )
          .map((o) => ({
            offerId: String(o.offerId),
            titleEn: String(o.titleEn || "").trim(),
            titleBn: String(o.titleBn || "").trim(),
            descriptionEn: String(o.descriptionEn || "").trim(),
            descriptionBn: String(o.descriptionBn || "").trim(),
            labelEn: o.labelEn ? String(o.labelEn).trim() : undefined,
            labelBn: o.labelBn ? String(o.labelBn).trim() : undefined,
            validUntil: o.validUntil ? String(o.validUntil).trim() : undefined,
            active: Boolean(o.active),
            createdAt: o.createdAt || new Date().toISOString(),
          }))
      : defaultOffers,
    updatedAt: raw.updatedAt,
  };
}

/**
 * Normalizes a Bangladesh or international phone string into a safe tel: href.
 * Strips all characters except digits and a single leading +.
 */
export function buildSafeTelHref(phone: string | undefined | null): string {
  const raw = (phone || "").trim();
  const hasPlus = raw.startsWith("+");
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "tel:";
  return `tel:${hasPlus ? "+" : ""}${digits}`;
}

/**
 * Converts a local BD number (01XXXXXXXXX) or international number into a safe
 * https://wa.me/ URL with pre-filled text. Never outputs javascript: or invalid schemes.
 */
export function buildSafeWhatsappHref(
  phone: string | undefined | null,
  prefillMessage?: string,
): string {
  const digits = (phone || "").replace(/\D/g, "");
  if (!digits) return "#contact";
  let intl = digits;
  if (digits.startsWith("01") && digits.length === 11) {
    intl = `88${digits}`;
  } else if (digits.startsWith("1") && digits.length === 10) {
    intl = `880${digits}`;
  }
  const base = `https://wa.me/${intl}`;
  const msg = (prefillMessage || "").trim();
  if (!msg) return base;
  return `${base}?text=${encodeURIComponent(msg)}`;
}

/**
 * Pure allowlist sanitizer that constructs the unauthenticated public website payload.
 * Security invariants enforced by construction:
 *  - ZERO fee amounts (monthlyFee, defaultFee, defaultSubjectFee, subjectConfigs[].monthlyFee)
 *  - ZERO revenue share fields (revenueTeacherId, teacherSharePercent, mentoriumSharePercent, charitySharePercent)
 *  - ZERO PRIVATE or non-Active batches (only status === 'Active' && visibility === 'PUBLIC')
 *  - ZERO Inactive courses
 *  - ZERO student, guardian, teacher, staff, payment, or ledger PII
 */
export function buildPublicWebsitePayload(input: {
  systemSettings: Pick<
    SystemSettings,
    | "institutionNameEn"
    | "institutionNameBn"
    | "testingModeEnabled"
    | "demoMode"
  >;
  websiteSettings?: Partial<WebsiteSettings> | null;
  courses: Course[];
  batches: Batch[];
  subjects: Subject[];
  testingMode?: boolean;
  includeDefaultOffers?: boolean;
}): PublicWebsitePayload {
  const includeDefaultOffers =
    input.includeDefaultOffers ?? Boolean(input.systemSettings.demoMode);
  const website = normalizeWebsiteSettings(input.websiteSettings, {
    includeDefaultOffers,
  });
  const subjectNameById = new Map<string, string>();
  for (const sub of input.subjects || []) {
    if (sub && sub.subjectId && sub.name) {
      subjectNameById.set(sub.subjectId, sub.name);
    }
  }

  const activeCourses = (input.courses || []).filter(
    (c) =>
      String(c.status || "")
        .trim()
        .toLowerCase() === "active",
  );
  const courseNameById = new Map<string, string>();
  for (const c of activeCourses) {
    courseNameById.set(c.courseId, c.name);
  }

  // Include active non-PRIVATE batches (defaulting legacy batches with missing visibility to PUBLIC,
  // while strictly excluding PRIVATE or non-Active batches).
  const publicActiveBatches = (input.batches || []).filter(
    (b) =>
      String(b.status || "")
        .trim()
        .toLowerCase() === "active" &&
      String(b.visibility || "PUBLIC")
        .trim()
        .toUpperCase() !== "PRIVATE",
  );

  const batchCountByCourse = new Map<string, number>();
  for (const b of publicActiveBatches) {
    batchCountByCourse.set(
      b.courseId,
      (batchCountByCourse.get(b.courseId) || 0) + 1,
    );
  }

  const sanitizedCourses: PublicWebsiteCourse[] = activeCourses.map((c) => ({
    courseId: c.courseId,
    name: c.name,
    category: c.category,
    academicLevel: c.academicLevel,
    ...(c.description ? { description: c.description } : {}),
    subjectNames: (c.subjectIds || [])
      .map((id) => subjectNameById.get(id))
      .filter((n): n is string => Boolean(n)),
    activeBatchCount: batchCountByCourse.get(c.courseId) || 0,
  }));

  const sanitizedBatches: PublicWebsiteBatch[] = publicActiveBatches.map(
    (b) => ({
      batchId: b.batchId,
      name: b.name,
      category: b.category,
      className: b.className,
      courseId: b.courseId,
      courseName: courseNameById.get(b.courseId) || "",
      schedule: b.schedule,
      startDate: b.startDate,
      subjectNames: (b.subjectIds || [])
        .map((id) => subjectNameById.get(id))
        .filter((n): n is string => Boolean(n)),
    }),
  );

  const classSet = new Set<string>();
  for (const b of sanitizedBatches) {
    if (b.className?.trim()) classSet.add(b.className.trim());
  }
  const availableClasses = Array.from(classSet).sort((a, b) => {
    const numA = Number(a.replace(/\D/g, ""));
    const numB = Number(b.replace(/\D/g, ""));
    if (Number.isFinite(numA) && Number.isFinite(numB) && numA !== numB) {
      return numA - numB;
    }
    return a.localeCompare(b);
  });

  const activeOffers = website.offers.filter((o) => o.active);

  return {
    institutionNameEn: input.systemSettings.institutionNameEn,
    institutionNameBn: input.systemSettings.institutionNameBn,
    testingMode: Boolean(
      input.testingMode ?? input.systemSettings.testingModeEnabled,
    ),
    website: {
      ...website,
      offers: activeOffers,
    },
    courses: sanitizedCourses,
    batches: sanitizedBatches,
    availableClasses,
  };
}

export interface InquiryValidationResult {
  valid: boolean;
  spamDetected?: boolean;
  error?: string;
  sanitized?: {
    studentName: string;
    studentClass: string;
    phone: string;
    courseInterest?: string;
    batchInterest?: string;
    message?: string;
  };
}

/**
 * Validates and sanitizes public admission inquiry payloads.
 * Rejects invalid phone numbers, empty names, oversized text, and honeypot traps.
 */
export function validateAdmissionInquiryInput(raw: {
  studentName?: string;
  studentClass?: string;
  phone?: string;
  courseInterest?: string;
  batchInterest?: string;
  message?: string;
  companyTrap?: string;
}): InquiryValidationResult {
  if (raw.companyTrap && raw.companyTrap.trim().length > 0) {
    return {
      valid: false,
      spamDetected: true,
      error: "Spam submission rejected.",
    };
  }

  const studentName = (raw.studentName || "").trim();
  if (studentName.length < 2 || studentName.length > 100) {
    return {
      valid: false,
      error: "Please enter the student name (2–100 characters).",
    };
  }

  const studentClass = (raw.studentClass || "").trim();
  if (studentClass.length < 1 || studentClass.length > 60) {
    return { valid: false, error: "Please select or enter the student class." };
  }

  const phoneRaw = (raw.phone || "").trim();
  const digits = phoneRaw.replace(/\D/g, "");
  const isValidBdOrIntl =
    (digits.length === 11 && digits.startsWith("01")) ||
    (digits.length === 13 && digits.startsWith("8801")) ||
    (digits.length >= 10 && digits.length <= 15);
  if (!isValidBdOrIntl) {
    return {
      valid: false,
      error: "Please enter a valid mobile number (e.g. 017XXXXXXXX).",
    };
  }

  const courseInterest =
    (raw.courseInterest || "").trim().slice(0, 140) || undefined;
  const batchInterest =
    (raw.batchInterest || "").trim().slice(0, 140) || undefined;
  const message = (raw.message || "").trim().slice(0, 600) || undefined;

  return {
    valid: true,
    sanitized: {
      studentName,
      studentClass,
      phone: phoneRaw.slice(0, 24),
      courseInterest,
      batchInterest,
      message,
    },
  };
}

/**
 * Prevents stale remote Google Sheet snapshots from reverting newer local writes
 * (e.g. phone/email CMS updates that just saved locally while remote Apps Script was still settling).
 */
export function shouldAcceptRemoteSnapshot(input: {
  hasHydratedBefore: boolean;
  localStateVersion?: number;
  remoteStateVersion?: number;
  localWebsiteUpdatedAt?: string;
  remoteWebsiteUpdatedAt?: string;
}): boolean {
  const localVer =
    typeof input.localStateVersion === "number" ? input.localStateVersion : 0;
  const remoteVer =
    typeof input.remoteStateVersion === "number" ? input.remoteStateVersion : 0;

  // On initial cold hydration (before any local writes in this process), accept remote if local is untouched (ver 0)
  if (!input.hasHydratedBefore && localVer === 0) {
    return true;
  }

  // Never downgrade to an older stateVersion once local mutations exist
  if (localVer > 0 && remoteVer < localVer) {
    return false;
  }

  // If versions tie, protect a newer websiteSettings edit from being overwritten by an older copy
  if (
    localVer > 0 &&
    remoteVer === localVer &&
    input.localWebsiteUpdatedAt &&
    (!input.remoteWebsiteUpdatedAt ||
      input.localWebsiteUpdatedAt > input.remoteWebsiteUpdatedAt)
  ) {
    return false;
  }

  return true;
}
