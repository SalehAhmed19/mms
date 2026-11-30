export interface FeatureGuideCopy {
  title: string;
  what: string;
  how: string;
}

export interface BilingualGuide {
  en: FeatureGuideCopy;
  bn: FeatureGuideCopy;
}

export interface TourStepConfig {
  id: string;
  targetSelector?: string;
  navId?: string;
  placement?: 'right' | 'bottom' | 'left' | 'top' | 'center';
  en: {
    kicker: string;
    title: string;
    description: string;
    howTo: string;
  };
  bn: {
    kicker: string;
    title: string;
    description: string;
    howTo: string;
  };
}

/**
 * Contextual bilingual guides ("What it does" & "How to use") keyed by sidebar nav ID,
 * topbar utility ID, or action ID. Shown on hover/focus across the application.
 */
export const FEATURE_GUIDES: Record<string, BilingualGuide> = {
  // Navigation items
  dashboard: {
    en: {
      title: 'Executive Dashboard',
      what: 'Live snapshot of active students, monthly fee collection, overdue balances, 66:33:1 revenue split, and pending approvals.',
      how: 'Use quick action buttons at the top or click any pending item to jump straight to that workflow.',
    },
    bn: {
      title: 'ড্যাশবোর্ড ওভারভিউ',
      what: 'মোট স্টুডেন্ট, চলতি মাসের ফি কালেকশন, বকেয়া টাকা, ৬৬:৩৩:১ আয় বণ্টন ও পেন্ডিং কাজ এক নজরে দেখায়।',
      how: 'ওপরের কুইক অ্যাকশন বাটন অথবা পেন্ডিং অ্যাকশন আইটেমে ক্লিক করে সরাসরি কাজ শুরু করুন।',
    },
  },
  students: {
    en: {
      title: 'Students Directory',
      what: 'Register students with automatic MIE-SXXX IDs, custom class names, batch & subject enrollment, and QR attendance cards.',
      how: 'Click "+ Add Student" to register, use filters to narrow down, or click "Profile" to edit details and view fee history.',
    },
    bn: {
      title: 'স্টুডেন্ট ডিরেক্টরি',
      what: 'নতুন স্টুডেন্ট রেজিস্ট্রেশন (অটো MIE-SXXX আইডি), যেকোনো ক্লাস লেখা, ব্যাচ/সাবজেক্ট এনরোলমেন্ট ও QR কার্ড পরিচালনা করুন।',
      how: '"+ Add Student" বাটনে ক্লিক করে ভর্তি করুন, অথবা নির্দিষ্ট স্টুডেন্টের "Profile"-এ ঢুকে তথ্য ও ফি দেখুন।',
    },
  },
  teachers: {
    en: {
      title: 'Teachers & Staff',
      what: 'Manage teachers (Fixed Salary or 66:33:1 Revenue Sharing) and support staff with MIE-T / MIE-ST IDs and QR cards.',
      how: 'Click "+ Register Teacher" to add a teacher, choose their compensation model, then assign them to batches/subjects.',
    },
    bn: {
      title: 'শিক্ষক ও স্টাফ',
      what: 'ফিক্সড স্যালারি বা ৬৬:৩৩:১ রেভিনিউ শেয়ারিং টিচার এবং স্টাফদের প্রোফাইল, আইডি ও QR কার্ড পরিচালনা করুন।',
      how: '"+ Register Teacher"-এ ক্লিক করে টিচার যোগ করুন এবং Fixed Salary বা Revenue-Sharing নির্বাচন করুন।',
    },
  },
  courses: {
    en: {
      title: 'Courses & Programs',
      what: 'Define overarching academic programs (e.g., SSC Science, HSC Foundation) with default fees and linked teachers.',
      how: 'Click "+ Add Course" to create a program, use "Teachers" to assign instructors, or Edit/Delete existing courses.',
    },
    bn: {
      title: 'কোর্স ও প্রোগ্রাম',
      what: 'প্রতিষ্ঠানের মূল প্রোগ্রাম (যেমন SSC Science, HSC) এবং তার ডিফল্ট ফি ও দায়িত্বপ্রাপ্ত শিক্ষক নির্ধারণ করুন।',
      how: '"+ Add Course" দিয়ে কোর্স তৈরি করুন; তালিকা থেকে Edit, Teachers বা Delete বাটন ব্যবহার করুন।',
    },
  },
  subjects: {
    en: {
      title: 'Subjects Catalog',
      what: 'Maintain all subjects with codes and default per-subject monthly fees used for multi-subject and 66% teacher billing.',
      how: 'Click "+ Add Subject" to create one, or use the Edit / Delete icons on any row to update fees or remove unused subjects.',
    },
    bn: {
      title: 'সাবজেক্ট ক্যাটালগ',
      what: 'প্রতিটি বিষয়ের কোড ও মাসিক ফি সেট করুন — প্রতি-সাবজেক্ট পেমেন্ট এবং ৬৬% টিচার শেয়ার এখান থেকেই হিসাব হয়।',
      how: '"+ Add Subject" দিয়ে নতুন বিষয় যোগ করুন, আর প্রতিটি সারির Edit / Delete বাটনে ক্লিক করে পরিবর্তন বা মুছে ফেলুন।',
    },
  },
  batches: {
    en: {
      title: 'Batches & Private Cohorts',
      what: 'Create public or restricted private batches, attach subjects with per-subject fees & teachers, and enable 66:33:1 sharing.',
      how: 'Click "+ Create Batch", pick subjects and assign the subject teacher to automatically calculate 66% shares.',
    },
    bn: {
      title: 'ব্যাচ ম্যানেজমেন্ট',
      what: 'রেগুলার ও প্রাইভেট ব্যাচ তৈরি করুন, প্রতিটি সাবজেক্টের ফি ও টিচার অ্যাসাইন করুন এবং ৬৬:৩৩:১ শেয়ার চালু করুন।',
      how: '"+ Create Batch"-এ ক্লিক করে ব্যাচে সাবজেক্ট ও টিচার যুক্ত করুন; পরে Edit বা Teachers দিয়ে আপডেট করুন।',
    },
  },
  enrollments: {
    en: {
      title: 'Batch Enrollments',
      what: 'View active student-to-batch enrollments, transfer students between batches, or manage subject selections.',
      how: 'Select a student and target batch to enroll or transfer without losing prior payment records.',
    },
    bn: {
      title: 'ব্যাচ এনরোলমেন্ট',
      what: 'কোন স্টুডেন্ট কোন ব্যাচে ভর্তি আছে তা দেখুন এবং প্রয়োজনে এক ব্যাচ থেকে অন্য ব্যাচে ট্রান্সফার করুন।',
      how: 'স্টুডেন্ট ও নতুন ব্যাচ নির্বাচন করে এনরোল বা ট্রান্সফার করুন — পুরনো পেমেন্ট রেকর্ড নিরাপদ থাকবে।',
    },
  },
  'academic-report-generator': {
    en: {
      title: 'Academic Report Generator & Leaderboards',
      what: 'Record Weekly, Monthly, and Model Test marks, generate printable student report cards, view Class-Wise Leaderboards, and crown Student of the Month & Student of the Year across all classes.',
      how: 'Create an exam, click "Enter Marks" to grade students, then open Class Leaderboard or Overall Coaching Leaderboard.',
    },
    bn: {
      title: 'একাডেমিক রিপোর্ট জেনারেটর ও লিডারবোর্ড',
      what: 'সাপ্তাহিক, মাসিক ও মডেল টেস্টের মার্ক এন্ট্রি করুন, রিপোর্ট কার্ড প্রিন্ট করুন এবং ক্লাসভিত্তিক ও ওভারওল কোচিং লিডারবোর্ড (Student of the Month ও Year) দেখুন।',
      how: 'নতুন পরীক্ষা তৈরি করে "Enter Marks"-এ মার্ক বসান — র‍্যাঙ্ক ও লিডারবোর্ড স্বয়ংক্রিয়ভাবে আপডেট হবে।',
    },
  },
  'class-routine': {
    en: {
      title: 'Class Routine Builder',
      what: 'Schedule weekly classes (Saturday–Friday) by batch, subject, teacher, and room with automatic time-overlap conflict detection and clean print/PDF export.',
      how: 'Click "+ Add Class Slot" to schedule classes, filter by batch or teacher, edit anytime, and click "Print / PDF Routine".',
    },
    bn: {
      title: 'ক্লাস রুটিন বিল্ডার',
      what: 'ব্যাচ, বিষয়, শিক্ষক ও রুম অনুযায়ী সাপ্তাহিক ক্লাস রুটিন তৈরি, এডিট এবং প্রিন্ট করুন — সময় কনফ্লিক্ট হলে স্বয়ংক্রিয় সতর্কতা দেখায়।',
      how: '"+ Add Class Slot" দিয়ে সময়সূচী যোগ করুন এবং "Print / PDF Routine" বাটনে ক্লিক করে রুটিন প্রিন্ট করুন।',
    },
  },
  'fee-management': {
    en: {
      title: 'Fee Management',
      what: 'Configure batch fee structures, generate monthly fee obligations, and adjust individual student fee amounts.',
      how: 'Click "Generate Monthly Fees" at the start of a billing month or edit an obligation to apply custom adjustments.',
    },
    bn: {
      title: 'ফি ম্যানেজমেন্ট',
      what: 'মাসিক ফি স্ট্রাকচার পরিচালনা করুন, সবার মাসিক বিল জেনারেট করুন এবং প্রয়োজনে ফি এডজাস্ট করুন।',
      how: 'মাসের শুরুতে মাসিক ফি জেনারেট করুন এবং প্রয়োজনে নির্দিষ্ট স্টুডেন্টের ফি পরিবর্তন করুন।',
    },
  },
  payments: {
    en: {
      title: 'Payments & Receipts',
      what: 'Record student payments (Cash, bKash, Nagad, Bank), auto-split 66:33:1 shares per subject, and print receipts.',
      how: 'Click "+ Record Payment", pick the student & month, enter amount paid, then download or print the auto-generated receipt.',
    },
    bn: {
      title: 'পেমেন্ট ও রসিদ',
      what: 'স্টুডেন্টদের ফি গ্রহণ করুন (ক্যাশ, বিকাশ, নগদ, ব্যাংক), স্বয়ংক্রিয়ভাবে ৬৬:৩৩:১ ভাগ করুন এবং রসিদ প্রিন্ট করুন।',
      how: '"+ Record Payment"-এ ক্লিক করে স্টুডেন্ট ও মাস সিলেক্ট করে টাকা জমা নিন এবং Receipt বাটনে রসিদ দেখুন।',
    },
  },
  obligations: {
    en: {
      title: 'Monthly Fee Obligations',
      what: 'Track every student’s monthly gross fee, proportional discounts, waivers, paid amount, and remaining due balance.',
      how: 'Filter by month or payment status (Paid, Partial, Overdue) and collect or adjust fees directly from each row.',
    },
    bn: {
      title: 'মাসিক ফি তালিকা',
      what: 'প্রতি মাসে কার কত টাকা বিল, ডিসকাউন্ট, জমা ও বকেয়া আছে তার সম্পূর্ণ তালিকা দেখুন।',
      how: 'মাস বা স্ট্যাটাস (Paid / Partial / Overdue) দিয়ে ফিল্টার করে বকেয়া স্টুডেন্ট শনাক্ত করুন।',
    },
  },
  'late-fines': {
    en: {
      title: 'Late Fines Ledger',
      what: 'Tracks automatic ৳50/day late fines accrued after the 15th of the billing month for unpaid obligations.',
      how: 'Review accrued fines by student and click to waive or link an approved fine exemption application.',
    },
    bn: {
      title: 'লেট ফাইন (জরিমানা)',
      what: 'মাসের ১৫ তারিখের পর বকেয়া থাকলে প্রতিদিন ৳৫০ করে যে লেট ফাইন যুক্ত হয় তার হিসাব এখানে থাকে।',
      how: 'জরিমানার তালিকা দেখুন এবং অনুমোদিত আবেদন থাকলে ফাইন মওকুফ করুন।',
    },
  },
  'fee-applications': {
    en: {
      title: 'Fee Delay Applications',
      what: 'Log and review student/guardian requests for payment deadline extensions to pause late fines provisionally.',
      how: 'Submit a new application or click Approve / Reject to update the student’s late fine eligibility.',
    },
    bn: {
      title: 'ফি সময় বৃদ্ধির আবেদন',
      what: 'ফি দিতে দেরি হলে অভিভাবকের আবেদন নথিভুক্ত ও অনুমোদন করুন, যাতে অটো জরিমানা সাময়িকভাবে বন্ধ থাকে।',
      how: 'নতুন আবেদন যোগ করুন এবং Approve বা Reject বাটনে ক্লিক করে সিদ্ধান্ত দিন।',
    },
  },
  'fine-exemptions': {
    en: {
      title: 'Fine Exemptions',
      what: 'Grant full or partial late-fine waivers with documented justification and audit trail.',
      how: 'Select an obligation with fines, choose full or partial exemption, and save with a reason.',
    },
    bn: {
      title: 'জরিমানা মওকুফ',
      what: 'যৌক্তিক কারণসহ স্টুডেন্টের সম্পূর্ণ বা আংশিক লেট ফাইন মওকুফ করার রেকর্ড সংরক্ষণ করুন।',
      how: 'সংশ্লিষ্ট স্টুডেন্ট বেছে নিয়ে মওকুফের পরিমাণ ও কারণ লিখে অনুমোদন করুন।',
    },
  },
  'teacher-settlements': {
    en: {
      title: 'Teacher Settlements',
      what: 'View subject-wise 66% teacher earnings (students × subjects taught after proportional discounts) and settle payouts.',
      how: 'Review each teacher’s Subject-Wise Breakdown, then click "Settle Payout" to record payment and generate a voucher.',
    },
    bn: {
      title: 'টিচার সেটেলমেন্ট (৬৬% হিসাব)',
      what: 'প্রতিটি টিচার কোন ব্যাচে কোন সাবজেক্টে কতজন ছাত্র পড়িয়ে ৬৬% হারে কত টাকা পেলেন তা দেখুন ও পরিশোধ করুন।',
      how: 'টিচারের Subject-Wise Breakdown মিলিয়ে নিয়ে "Settle" বাটনে ক্লিক করে পেমেন্ট সম্পন্ন ও ভাউচার প্রিন্ট করুন।',
    },
  },
  'charity-ledger': {
    en: {
      title: 'Charity Ledger (1%)',
      what: 'Dedicated institutional ledger tracking the automatic 1% charity allocation from all revenue-sharing collections.',
      how: 'Review monthly inflows and export the ledger for transparent institutional reporting.',
    },
    bn: {
      title: 'চ্যারিটি লেজার (১%)',
      what: '৬৬:৩৩:১ শেয়ারিং থেকে স্বয়ংক্রিয়ভাবে জমা হওয়া ১% চ্যারিটি ফান্ডের সম্পূর্ণ হিসাব এখানে সংরক্ষিত থাকে।',
      how: 'মাসভিত্তিক জমা দেখুন এবং প্রয়োজনে CSV/Excel রিপোর্ট ডাউনলোড করুন।',
    },
  },
  'qr-scanner': {
    en: {
      title: 'QR Attendance Scanner',
      what: 'Scan student or teacher QR cards via camera or manual ID entry to log Entry/Exit attendance timestamps.',
      how: 'Choose Entry or Exit mode, scan a QR code or type MIE-S001, and submit to mark attendance instantly.',
    },
    bn: {
      title: 'QR উপস্থিতি স্ক্যানার',
      what: 'ক্যামেরা দিয়ে QR কার্ড স্ক্যান করে বা আইডি লিখে স্টুডেন্ট ও টিচারের প্রবেশ/প্রস্থান (Entry/Exit) হাজিরা নিন।',
      how: 'Entry বা Exit বেছে নিয়ে ক্যামেরায় QR ধরুন অথবা আইডি লিখে সাবমিট করুন।',
    },
  },
  'attendance-records': {
    en: {
      title: 'Attendance Logs',
      what: 'Searchable history of every scanned entry, exit, duration, and status across students and teachers.',
      how: 'Filter by date, person type, or search ID/name to audit attendance sessions.',
    },
    bn: {
      title: 'উপস্থিতি রেকর্ড',
      what: 'স্টুডেন্ট ও টিচারদের প্রতিদিনের প্রবেশ-প্রস্থানের সময় ও উপস্থিতির পূর্ণ ইতিহাস দেখুন।',
      how: 'তারিখ, ধরন বা নাম/আইডি দিয়ে সার্চ করে যেকোনো দিনের রেকর্ড খুঁজুন।',
    },
  },
  'daily-attendance': {
    en: {
      title: 'Daily Attendance Sheet',
      what: 'Date-based roster showing who is Present, Late, Incomplete, or Absent on a given day.',
      how: 'Pick a date and batch to quickly review daily attendance counts.',
    },
    bn: {
      title: 'দৈনিক উপস্থিতি শিট',
      what: 'নির্দিষ্ট দিনে কে উপস্থিত, দেরিতে এসেছে বা অনুপস্থিত আছে তা এক তালিকাতেই দেখুন।',
      how: 'তারিখ ও ব্যাচ নির্বাচন করে প্রতিদিনের হাজিরা যাচাই করুন।',
    },
  },
  'attendance-reports': {
    en: {
      title: 'Attendance Reports',
      what: 'Aggregated attendance percentages and monthly summaries ready for guardian review or export.',
      how: 'Filter by period and export CSV/Excel reports for management meetings.',
    },
    bn: {
      title: 'উপস্থিতি রিপোর্ট',
      what: 'মাসভিত্তিক উপস্থিতির শতকরা হার ও সারসংক্ষেপ রিপোর্ট দেখুন এবং ডাউনলোড করুন।',
      how: 'সময়কাল সিলেক্ট করে CSV বা Excel ফরম্যাটে রিপোর্ট সংরক্ষণ করুন।',
    },
  },
  'whatsapp-contacts': {
    en: {
      title: 'WhatsApp Guardian Directory',
      what: 'One-click WhatsApp directory for guardians filtered by any class, batch, or fee status.',
      how: 'Filter by class or status and click the WhatsApp button to message a guardian directly.',
    },
    bn: {
      title: 'হোয়াটসঅ্যাপ কন্টাক্টস',
      what: 'অভিভাবকদের হোয়াটসঅ্যাপ নম্বর ক্লাস ও ব্যাচ অনুযায়ী সাজানো থাকে, এক ক্লিকেই মেসেজ পাঠানো যায়।',
      how: 'ক্লাস বা স্ট্যাটাস ফিল্টার করে অভিভাবকের পাশে থাকা WhatsApp বাটনে ক্লিক করুন।',
    },
  },
  'payment-reminders': {
    en: {
      title: 'Payment Reminders',
      what: 'Pre-formatted bilingual fee reminder messages for students with pending or overdue monthly dues.',
      how: 'Choose a student with due balance and click Send on WhatsApp to open a pre-filled reminder message.',
    },
    bn: {
      title: 'পেমেন্ট রিমাইন্ডার',
      what: 'বকেয়া থাকা স্টুডেন্টদের অভিভাবকের জন্য তৈরি করা রিমাইন্ডার মেসেজ সরাসরি হোয়াটসঅ্যাপে পাঠান।',
      how: 'তালিকা থেকে বকেয়া স্টুডেন্ট বেছে নিয়ে WhatsApp বাটনে ক্লিক করুন — মেসেজ অটো টাইপ হয়ে যাবে।',
    },
  },
  'academic-reports': {
    en: {
      title: 'Academic Reports',
      what: 'Enrollment breakdown across courses, batches, classes, and subject popularity.',
      how: 'Inspect batch fill rates and export academic summaries to CSV or Excel.',
    },
    bn: {
      title: 'একাডেমিক রিপোর্ট',
      what: 'কোর্স, ব্যাচ, ক্লাস ও সাবজেক্ট অনুযায়ী স্টুডেন্ট সংখ্যার বিশ্লেষণ দেখুন।',
      how: 'বিভিন্ন ব্যাচের ভর্তি পরিসংখ্যান দেখুন এবং প্রয়োজনে রিপোর্ট এক্সপোর্ট করুন।',
    },
  },
  'financial-reports': {
    en: {
      title: 'Financial Reports',
      what: 'Comprehensive income statements covering principal collected, late fines, teacher payouts, and charity fund.',
      how: 'Select a reporting period to compare collected vs. outstanding revenue and export.',
    },
    bn: {
      title: 'আর্থিক রিপোর্ট',
      what: 'মোট ফি আদায়, জরিমানা, টিচার শেয়ার, প্রতিষ্ঠানের আয় ও চ্যারিটি ফান্ডের পূর্ণাঙ্গ আর্থিক বিবরণী দেখুন।',
      how: 'সময়কাল নির্বাচন করে আয়-ব্যয়ের রিপোর্ট দেখুন ও এক্সপোর্ট করুন।',
    },
  },
  'collection-analytics': {
    en: {
      title: 'Collection Analytics',
      what: 'Month-over-month fee collection trends, payment method mix, and recovery efficiency.',
      how: 'Hover over chart bars/lines to compare monthly collection trends.',
    },
    bn: {
      title: 'কালেকশন অ্যানালিটিক্স',
      what: 'মাসওয়ারি ফি আদায়ের গ্রাফ, পেমেন্ট মাধ্যম (ক্যাশ/বিকাশ/ব্যাংক) ও আদায়ের হার বিশ্লেষণ করুন।',
      how: 'চার্টের ওপর মাউস ধরলে প্রতি মাসের বিস্তারিত সংখ্যা দেখতে পারবেন।',
    },
  },
  'attendance-analytics': {
    en: {
      title: 'Attendance Analytics',
      what: 'Visual trends of daily attendance rates across batches and sessions.',
      how: 'Use charts to spot attendance drops early and follow up with guardians.',
    },
    bn: {
      title: 'উপস্থিতি অ্যানালিটিক্স',
      what: 'প্রতিদিন ও মাসওয়ারি উপস্থিতির হার চার্টের মাধ্যমে বিশ্লেষণ করুন।',
      how: 'গ্রাফ দেখে কোন ব্যাচে অনুপস্থিতি বাড়ছে তা দ্রুত চিহ্নিত করুন।',
    },
  },
  'user-management': {
    en: {
      title: 'User Management',
      what: 'Create and manage administrator, accounts officer, coordinator, and attendance operator logins.',
      how: 'Click "+ Add User", assign an appropriate role, and activate or deactivate accounts anytime.',
    },
    bn: {
      title: 'ইউজার ম্যানেজমেন্ট',
      what: 'অ্যাডমিন, অ্যাকাউন্টস অফিসার, কো-অর্ডিনেটর ও অ্যাটেনডেন্স অপারেটরদের লগইন একাউন্ট পরিচালনা করুন।',
      how: '"+ Add User" দিয়ে নতুন ইউজার তৈরি করুন এবং প্রয়োজন অনুযায়ী রোল নির্ধারণ করুন।',
    },
  },
  'roles-permissions': {
    en: {
      title: 'Roles & Permissions',
      what: 'Inspect the Role-Based Access Control (RBAC) matrix controlling who can view private batches, finance, or settings.',
      how: 'Review each role’s permission badges before assigning roles to staff members.',
    },
    bn: {
      title: 'রোল ও পারমিশন',
      what: 'কোন রোলের ইউজার কোন মডিউল দেখতে বা পরিবর্তন করতে পারবেন তার পূর্ণ তালিকা দেখুন।',
      how: 'নতুন স্টাফকে রোল দেওয়ার আগে এখান থেকে তাদের অনুমোদিত ক্ষমতা যাচাই করুন।',
    },
  },
  'audit-logs': {
    en: {
      title: 'Audit Logs',
      what: 'Immutable chronological record of every registration, edit, deletion, payment, and setting change.',
      how: 'Filter by action or actor to trace when and by whom any record was modified.',
    },
    bn: {
      title: 'অডিট লগস',
      what: 'সিস্টেমে কে কখন কোনো ডেটা যোগ, এডিট, ডিলিট বা পেমেন্ট করেছে তার সম্পূর্ণ নিরাপদ ইতিহাস।',
      how: 'সার্চ করে নির্দিষ্ট তারিখ বা ইউজারের কাজের বিবরণ যাচাই করুন।',
    },
  },
  'google-sheets': {
    en: {
      title: 'Google Sheets Sync',
      what: 'Two-way cloud backup & persistence connecting Mentorium MMS to your private Google Spreadsheet via Apps Script.',
      how: 'Paste your Apps Script Web App URL, click "Test & Save", and enable automatic live sync.',
    },
    bn: {
      title: 'গুগল শিট সিঙ্ক',
      what: 'আপনার ব্যক্তিগত গুগল শিটের সাথে ওয়েবসাইটের সমস্ত ডেটা অটোমেটিক সিঙ্ক ও ব্যাকআপ রাখুন।',
      how: 'Apps Script Web App URL বসিয়ে "Test & Save" দিন — এরপর প্রতিটি পরিবর্তন শিটে অটো সেভ হবে।',
    },
  },
  'system-settings': {
    en: {
      title: 'System Settings & Go-Live',
      what: 'Configure institution name, late fine rules, 66:33:1 default splits, or clear demo data for live production.',
      how: 'Update settings and click Save, or use "Clear Demo Data" once ready to enter real student records.',
    },
    bn: {
      title: 'সিস্টেম সেটিংস ও গো-লাইভ',
      what: 'প্রতিষ্ঠানের নাম, লেট ফাইন, ৬৬:৩৩:১ নিয়ম পরিবর্তন করুন এবং লাইভ শুরুর আগে ডেমো ডেটা মুছে ফেলুন।',
      how: 'প্রয়োজনীয় তথ্য বদলে Save করুন; ডেমো ডেটা সরাতে "Clear Demo Data" বাটন ব্যবহার করুন।',
    },
  },

  // Topbar & Shell Controls
  'global-search': {
    en: {
      title: 'Global Quick Search',
      what: 'Instantly find any student by name, institutional ID (MIE-S001), phone number, or school.',
      how: 'Type a name or ID and press Enter to jump straight to filtered results.',
    },
    bn: {
      title: 'গ্লোবাল কুইক সার্চ',
      what: 'নাম, আইডি (যেমন MIE-S001) বা মোবাইল নম্বর লিখে সাথে সাথে স্টুডেন্ট খুঁজে বের করুন।',
      how: 'সার্চ বক্সে লিখে Enter চাপুন — সরাসরি ফলাফলে নিয়ে যাবে।',
    },
  },
  'language-switcher': {
    en: {
      title: 'Bilingual Switcher (EN / বাংলা)',
      what: 'Switch the entire interface, tooltips, and guided tutorial between English and Bangla.',
      how: 'Click EN or বাংলা anytime — your preference is saved automatically.',
    },
    bn: {
      title: 'ভাষা পরিবর্তন (EN / বাংলা)',
      what: 'পুরো সফটওয়্যার, হেল্প টিপস এবং টিউটোরিয়াল এক ক্লিকেই ইংরেজি বা বাংলায় পরিবর্তন করুন।',
      how: 'যেকোনো সময় EN অথবা বাংলা বাটনে ক্লিক করুন।',
    },
  },
  'replay-tour': {
    en: {
      title: 'Interactive Guided Tour',
      what: 'Replays the step-by-step animated walkthrough of all Mentorium MMS modules.',
      how: 'Click anytime to get a quick visual refresher — you can step through with Next or Skip.',
    },
    bn: {
      title: 'অ্যানিমেটেড টিউটোরিয়াল গাইড',
      what: 'পুরো ওয়েবসাইটের প্রতিটি অংশের কাজ ধাপে ধাপে অ্যানিমেটেড গাইডের মাধ্যমে আবার দেখুন।',
      how: 'ক্লিক করলে শুরু থেকে Next / Skip করে পুরো সিস্টেমের ওভারভিউ দেখতে পারবেন।',
    },
  },
  notifications: {
    en: {
      title: 'Pending Action Alerts',
      what: 'Shows items needing admin attention such as overdue fees, fee applications, or unsettled teacher payouts.',
      how: 'Click the bell icon, then click any pending item to open and resolve it.',
    },
    bn: {
      title: 'পেন্ডিং নোটিফিকেশন',
      what: 'বকেয়া ফি, নতুন আবেদন বা টিচার সেটেলমেন্টের মতো জরুরি কাজগুলোর সংখ্যা এখানে দেখায়।',
      how: 'ঘণ্টা আইকনে ক্লিক করে যেকোনো পেন্ডিং আইটেমে ক্লিক করলেই সংশ্লিষ্ট পেইজে চলে যাবে।',
    },
  },
  'user-profile': {
    en: {
      title: 'Admin Account & Sign Out',
      what: 'Shows your active role, email, quick language toggle, and secure sign-out button.',
      how: 'Click to view your account details or sign out safely on shared computers.',
    },
    bn: {
      title: 'ইউজার প্রোফাইল ও লগআউট',
      what: 'আপনার অ্যাকাউন্টের নাম, রোল, ভাষা পরিবর্তন এবং নিরাপদে লগআউট করার অপশন।',
      how: 'ক্লিক করে প্রোফাইল দেখুন অথবা কাজ শেষে Sign Out করুন।',
    },
  },
  'collapse-sidebar': {
    en: {
      title: 'Expand / Collapse Sidebar',
      what: 'Frees up extra horizontal screen space for wide financial tables and reports.',
      how: 'Click to shrink the sidebar to icons only, and click again to expand.',
    },
    bn: {
      title: 'সাইডবার ছোট/বড় করুন',
      what: 'বড় টেবিল বা রিপোর্ট সহজে দেখার জন্য বাম পাশের মেনু ছোট করে স্ক্রিনে জায়গা বাড়ান।',
      how: 'ক্লিক করলে মেনু আইকন মোডে চলে যাবে, আবার ক্লিক করলে পূর্ণ আকারে ফিরবে।',
    },
  },

  // Action-level tooltips (Subjects & Key Pages)
  'action-add-subject': {
    en: {
      title: 'Add Single Subject',
      what: 'Creates one class-specific subject with automatic code generation (e.g. MATH-C8) and monthly fee.',
      how: 'Pick a class & common subject (or type custom), review the auto-generated code, and save.',
    },
    bn: {
      title: 'একটি সাবজেক্ট যোগ করুন',
      what: 'নির্দিষ্ট ক্লাস অনুযায়ী অটো কোড (যেমন MATH-C8) ও মাসিক ফিসহ একটি সাবজেক্ট তৈরি করুন।',
      how: 'ক্লাস ও সাবজেক্ট বেছে নিন বা লিখুন — কোড অটোমেটিক তৈরি হবে, প্রয়োজনে বদলে Save করুন।',
    },
  },
  'action-bulk-subjects': {
    en: {
      title: 'Quick Add by Class (Bulk)',
      what: 'Create multiple common subjects (Math, Science, English) for one class, or one subject across Classes 6–12 in a single click.',
      how: 'Choose a class & tick subjects (or pick a subject & tick classes), adjust fees/codes in the preview, and create all at once.',
    },
    bn: {
      title: 'ক্লাস অনুযায়ী একসাথে সাবজেক্ট যোগ',
      what: 'একই নাম বারবার না লিখে এক ক্লাসের সব কমন সাবজেক্ট (Math, Science, English) অথবা একটি সাবজেক্ট একাধিক ক্লাসের জন্য একবারে তৈরি করুন।',
      how: 'ক্লাস ও সাবজেক্টগুলোতে টিক দিন — প্রতিটির ক্লাসভিত্তিক কোড অটো তৈরি হবে, ফি মিলিয়ে এক ক্লিকে সেভ করুন।',
    },
  },
  'action-edit-subject': {
    en: {
      title: 'Edit Subject',
      what: 'Update this subject’s code, name, category, default monthly fee, or Active/Inactive status.',
      how: 'Click Edit, modify the fields in the dialog, and click Save Changes.',
    },
    bn: {
      title: 'সাবজেক্ট এডিট করুন',
      what: 'এই বিষয়ের কোড, নাম, ক্যাটাগরি, মাসিক ফি অথবা Active/Inactive স্ট্যাটাস পরিবর্তন করুন।',
      how: 'ক্লিক করে প্রয়োজনীয় তথ্য আপডেট করুন এবং Save Changes বাটনে চাপুন।',
    },
  },
  'action-delete-subject': {
    en: {
      title: 'Remove Subject',
      what: 'Deletes this subject from the catalog and cleanly unlinks it from batches, courses, and students.',
      how: 'Click the trash icon and confirm — all past payment and revenue history stays safely archived.',
    },
    bn: {
      title: 'সাবজেক্ট মুছে ফেলুন',
      what: 'ক্যাটালগ থেকে এই বিষয়টি রিমুভ করে এবং ব্যাচ, কোর্স ও স্টুডেন্ট থেকে নিরাপদে আনলিঙ্ক করে।',
      how: 'ডিলিট আইকনে ক্লিক করে কনফার্ম করুন — পুরনো পেমেন্ট ও অডিট রেকর্ড সুরক্ষিত থাকবে।',
    },
  },
  'action-add-student': {
    en: {
      title: 'Register New Student',
      what: 'Admits a new student with automatic MIE-SXXX ID, custom class, subject enrollment, and QR code.',
      how: 'Click, type any class name, pick batch/subjects and guardian phone, then submit.',
    },
    bn: {
      title: 'নতুন স্টুডেন্ট ভর্তি',
      what: 'অটো MIE-SXXX আইডি, যেকোনো ক্লাস, সাবজেক্ট নির্বাচন ও QR কোডসহ নতুন স্টুডেন্ট রেজিস্টার করুন।',
      how: 'ক্লিক করে নাম, ক্লাস, ব্যাচ/সাবজেক্ট ও অভিভাবকের নম্বর দিয়ে ফর্ম সাবমিট করুন।',
    },
  },
  'action-edit-student': {
    en: {
      title: 'Edit Student Profile',
      what: 'Correct or update student personal details, custom class, school/college, status, or guardian contact info.',
      how: 'Click Edit, fix any incorrect details in the dialog, and save — the permanent MIE-SXXX ID stays unchanged.',
    },
    bn: {
      title: 'স্টুডেন্ট প্রোফাইল এডিট করুন',
      what: 'স্টুডেন্টের নাম, ক্লাস, স্কুল/কলেজ, ঠিকানা, স্ট্যাটাস বা অভিভাবকের মোবাইল নম্বর সংশোধন ও আপডেট করুন।',
      how: 'Edit বাটনে ক্লিক করে ভুল তথ্য ঠিক করুন এবং Save করুন — স্থায়ী MIE-SXXX আইডি অপরিবর্তিত থাকবে।',
    },
  },
  'action-edit-teacher': {
    en: {
      title: 'Edit Teacher Profile',
      what: 'Update teacher name, phone/WhatsApp, email, qualification, specialization, status, or salary/66:33:1 model.',
      how: 'Click Edit, adjust the required fields, and save — permanent MIE-TXXX ID and history stay intact.',
    },
    bn: {
      title: 'টিচার প্রোফাইল এডিট করুন',
      what: 'শিক্ষকের নাম, ফোন/হোয়াটসঅ্যাপ, ইমেইল, যোগ্যতা, বিষয়, স্ট্যাটাস অথবা স্যালারি/৬৬:৩৩:১ মডেল পরিবর্তন করুন।',
      how: 'Edit বাটনে ক্লিক করে তথ্য সংশোধন করুন এবং Save করুন — স্থায়ী MIE-TXXX আইডি অপরিবর্তিত থাকবে।',
    },
  },
  'action-add-course': {
    en: {
      title: 'Add New Course',
      what: 'Creates an institutional program to group related batches, default fees, and teachers.',
      how: 'Click, set the program name, level, and fee, and optionally assign teachers.',
    },
    bn: {
      title: 'নতুন কোর্স তৈরি',
      what: 'একই ধারার ব্যাচ ও শিক্ষকদের একসাথে সাজাতে নতুন কোর্স বা প্রোগ্রাম তৈরি করুন।',
      how: 'ক্লিক করে কোর্সের নাম, লেভেল ও ডিফল্ট ফি দিয়ে Save করুন।',
    },
  },
  'action-add-batch': {
    en: {
      title: 'Create Academic Batch',
      what: 'Sets up a class schedule, per-subject fees, assigned teachers, and optional 66:33:1 revenue sharing.',
      how: 'Click, add subjects from your catalog, assign a teacher per subject, and save.',
    },
    bn: {
      title: 'নতুন ব্যাচ তৈরি',
      what: 'ক্লাস রুটিন, প্রতি সাবজেক্টের ফি, সাবজেক্ট টিচার এবং ৬৬:৩৩:১ শেয়ারিংসহ নতুন ব্যাচ খুলুন।',
      how: 'ক্লিক করে ক্যাটালগ থেকে সাবজেক্ট যোগ করুন, টিচার নির্ধারণ করুন ও Save করুন।',
    },
  },
  'action-bulk-enroll': {
    en: {
      title: 'Bulk Enroll Multiple Students',
      what: 'Enroll multiple students into a batch at once using Complete Batch Fee or Subject-Wise pricing (1–2 subjects strict per-subject sum, 3+ subjects custom fee allowed).',
      how: 'Choose a batch, pick Complete Batch or Subject-Wise, check multiple students, review the monthly fee, and enroll in one click.',
    },
    bn: {
      title: 'একাধিক স্টুডেন্ট একসাথে ব্যাচে এনরোল',
      what: 'কমপ্লিট ব্যাচ ফি অথবা সাবজেক্ট-ওয়াইজ পলিসিতে (১–২ সাবজেক্টে ফিক্সড সাবজেক্ট ফি, ৩+ সাবজেক্টে কাস্টম ফি) একাধিক স্টুডেন্টকে একসাথে ভর্তি করুন।',
      how: 'ব্যাচ নির্বাচন করুন, Complete Batch বা Subject-Wise বেছে নিন, একাধিক স্টুডেন্টে টিক দিয়ে এক ক্লিকে এনরোল করুন।',
    },
  },
};

/**
 * Resolves a bilingual feature guide from a route pathname (for PageHeader hover help).
 */
const ROUTE_TO_GUIDE_ID: Array<{ prefix: string; id: string }> = [
  { prefix: '/students', id: 'students' },
  { prefix: '/teachers', id: 'teachers' },
  { prefix: '/staff', id: 'teachers' },
  { prefix: '/courses', id: 'courses' },
  { prefix: '/subjects', id: 'subjects' },
  { prefix: '/batches', id: 'batches' },
  { prefix: '/enrollments', id: 'enrollments' },
  { prefix: '/academics/reports', id: 'academic-report-generator' },
  { prefix: '/academics/routine', id: 'class-routine' },
  { prefix: '/fees', id: 'fee-management' },
  { prefix: '/payments', id: 'payments' },
  { prefix: '/obligations', id: 'obligations' },
  { prefix: '/late-fines', id: 'late-fines' },
  { prefix: '/fee-applications', id: 'fee-applications' },
  { prefix: '/fine-exemptions', id: 'fine-exemptions' },
  { prefix: '/teacher-settlements', id: 'teacher-settlements' },
  { prefix: '/charity-ledger', id: 'charity-ledger' },
  { prefix: '/attendance/scanner', id: 'qr-scanner' },
  { prefix: '/attendance/records', id: 'attendance-records' },
  { prefix: '/attendance/daily', id: 'daily-attendance' },
  { prefix: '/attendance/reports', id: 'attendance-reports' },
  { prefix: '/communication/whatsapp', id: 'whatsapp-contacts' },
  { prefix: '/communication/reminders', id: 'payment-reminders' },
  { prefix: '/reports/academic', id: 'academic-reports' },
  { prefix: '/reports/financial', id: 'financial-reports' },
  { prefix: '/reports/collection', id: 'collection-analytics' },
  { prefix: '/reports/attendance', id: 'attendance-analytics' },
  { prefix: '/system/users', id: 'user-management' },
  { prefix: '/system/roles', id: 'roles-permissions' },
  { prefix: '/system/audit-logs', id: 'audit-logs' },
  { prefix: '/system/google-sheets', id: 'google-sheets' },
  { prefix: '/system/settings', id: 'system-settings' },
];

export function getGuideByPathname(pathname: string): BilingualGuide | undefined {
  if (pathname === '/') return FEATURE_GUIDES.dashboard;
  const match = ROUTE_TO_GUIDE_ID.find(
    (entry) => pathname === entry.prefix || pathname.startsWith(entry.prefix + '/')
  );
  return match ? FEATURE_GUIDES[match.id] : undefined;
}

export const ONBOARDING_TOUR_STEPS: TourStepConfig[] = [
  {
    id: 'welcome',
    placement: 'center',
    en: {
      kicker: 'Quick Interactive Overview',
      title: 'Welcome to Mentorium MMS',
      description:
        'Manage your entire institute from one workspace: students, subject-wise 66:33:1 teacher shares, monthly fees, QR attendance, WhatsApp reminders, and live Google Sheets sync.',
      howTo: 'Click "Next" for a 30-second guided tour of every section, or "Skip" anytime to jump right in.',
    },
    bn: {
      kicker: 'দ্রুত ইন্টারেক্টিভ ওভারভিউ',
      title: 'Mentorium MMS-এ স্বাগতম',
      description:
        'একই জায়গা থেকে পুরো প্রতিষ্ঠান পরিচালনা করুন — স্টুডেন্ট ভর্তি, সাবজেক্টভিত্তিক ৬৬:৩৩:১ টিচার শেয়ার, মাসিক ফি, QR হাজিরা, হোয়াটসঅ্যাপ রিমাইন্ডার ও গুগল শিট সিঙ্ক।',
      howTo: '৩০ সেকেন্ডে প্রতিটি অপশনের কাজ জানতে "পরবর্তী" চাপুন, অথবা সরাসরি কাজ শুরু করতে "স্কিপ করুন"।',
    },
  },
  {
    id: 'academic',
    targetSelector: '[data-tour="nav-group-academic"]',
    placement: 'right',
    en: {
      kicker: 'Step 2 · Academic Setup',
      title: 'Students, Teachers, Courses & Batches',
      description:
        'Start here to register teachers (Fixed Salary or 66:33:1 Revenue Sharing), create subjects & batches, and enroll students with custom class names.',
      howTo: 'Recommended order: Add Teachers → Add Subjects → Create Batches → Register Students.',
    },
    bn: {
      kicker: 'ধাপ ২ · একাডেমিক সেটআপ',
      title: 'স্টুডেন্ট, টিচার, কোর্স ও ব্যাচ',
      description:
        'এখান থেকেই টিচার (Fixed Salary বা ৬৬:৩৩:১ শেয়ার), সাবজেক্ট, ব্যাচ এবং যেকোনো ক্লাসের স্টুডেন্ট রেজিস্ট্রেশন করবেন।',
      howTo: 'সঠিক ধাপ: প্রথমে Teachers → এরপর Subjects → তারপর Batches → শেষে Students যোগ করুন।',
    },
  },
  {
    id: 'subjects',
    targetSelector: '[data-tour="nav-item-subjects"]',
    placement: 'right',
    en: {
      kicker: 'Step 3 · Per-Subject Billing',
      title: 'Subjects Catalog (Add, Edit & Remove)',
      description:
        'Set each subject’s code and monthly fee here. When a student takes 1, 2, or all subjects in a batch, fees and 66% teacher shares calculate automatically from this catalog.',
      howTo: 'Open Subjects to add new subjects, update monthly fees with Edit, or safely delete unused ones.',
    },
    bn: {
      kicker: 'ধাপ ৩ · সাবজেক্টভিত্তিক ফি',
      title: 'সাবজেক্ট ক্যাটালগ (অ্যাড, এডিট ও ডিলিট)',
      description:
        'প্রতিটি বিষয়ের কোড ও মাসিক ফি এখানে সেট করুন। কোনো স্টুডেন্ট ১, ২ বা সব সাবজেক্ট নিলে ফি এবং টিচারের ৬৬% শেয়ার এখান থেকেই অটো হিসাব হয়।',
      howTo: 'Subjects পেইজে গিয়ে নতুন সাবজেক্ট যোগ করুন অথবা Edit / Delete বাটনে ক্লিক করে পরিবর্তন করুন।',
    },
  },
  {
    id: 'finance',
    targetSelector: '[data-tour="nav-group-finance"]',
    placement: 'right',
    en: {
      kicker: 'Step 4 · Finance & 66:33:1',
      title: 'Fees, Payments & Teacher Settlements',
      description:
        'Collect monthly fees with instant receipts, apply proportional batch discounts across subjects, track late fines, and settle each teacher’s 66% share & 1% charity fund.',
      howTo: 'Use "Payments" to record collections and "Teacher Settlements" to review subject-wise teacher payouts.',
    },
    bn: {
      kicker: 'ধাপ ৪ · ফাইন্যান্স ও ৬৬:৩৩:১ শেয়ার',
      title: 'ফি কালেকশন, পেমেন্ট ও টিচার সেটেলমেন্ট',
      description:
        'মাসিক ফি গ্রহণ ও রসিদ প্রিন্ট করুন, ডিসকাউন্ট সব সাবজেক্টে আনুপাতিকভাবে ভাগ করুন, এবং টিচারের ৬৬% আয় ও ১% চ্যারিটি ফান্ড হিসাব রাখুন।',
      howTo: '"Payments" থেকে ফি নিন আর "Teacher Settlements" থেকে টিচারদের সাবজেক্টভিত্তিক পাওনা পরিশোধ করুন।',
    },
  },
  {
    id: 'attendance',
    targetSelector: '[data-tour="nav-group-attendance"]',
    placement: 'right',
    en: {
      kicker: 'Step 5 · Smart Attendance',
      title: 'QR Attendance Scanner & Daily Sheets',
      description:
        'Every student and teacher automatically receives a unique QR card. Scan via camera or enter IDs to record Entry & Exit times with zero manual paperwork.',
      howTo: 'Open "QR Attendance Scanner" at class start/end and view summaries under "Daily Attendance".',
    },
    bn: {
      kicker: 'ধাপ ৫ · স্মার্ট হাজিরা',
      title: 'QR অ্যাটেনডেন্স স্ক্যানার ও দৈনিক শিট',
      description:
        'প্রতিটি স্টুডেন্ট ও টিচারের জন্য অটো QR কার্ড তৈরি হয়। ক্যামেরায় স্ক্যান করে বা আইডি লিখে সাথে সাথে Entry/Exit হাজিরা নিন।',
      howTo: 'ক্লাসের শুরুতে "QR Attendance Scanner" চালু করুন এবং "Daily Attendance"-এ উপস্থিতি দেখুন।',
    },
  },
  {
    id: 'communication',
    targetSelector: '[data-tour="nav-group-communication"]',
    placement: 'right',
    en: {
      kicker: 'Step 6 · Guardian Outreach',
      title: 'WhatsApp Contacts & Fee Reminders',
      description:
        'Reach guardians in one click and send ready-made fee reminder messages to anyone with a pending or overdue monthly balance.',
      howTo: 'Open "Payment Reminders" to send pre-filled WhatsApp reminders without typing manually.',
    },
    bn: {
      kicker: 'ধাপ ৬ · অভিভাবক যোগাযোগ',
      title: 'হোয়াটসঅ্যাপ কন্টাক্টস ও রিমাইন্ডার',
      description:
        'ক্লাস অনুযায়ী অভিভাবকদের হোয়াটসঅ্যাপ নম্বর খুঁজুন এবং বকেয়া স্টুডেন্টদের জন্য তৈরি করা রিমাইন্ডার এক ক্লিকেই পাঠান।',
      howTo: '"Payment Reminders"-এ গিয়ে বকেয়া স্টুডেন্টের পাশে WhatsApp বাটনে ক্লিক করুন।',
    },
  },
  {
    id: 'system',
    targetSelector: '[data-tour="nav-group-system"]',
    placement: 'right',
    en: {
      kicker: 'Step 7 · Cloud Sync & Go-Live',
      title: 'Google Sheets Sync & Settings',
      description:
        'Keep every record permanently synced with your own Google Sheet, manage staff user roles, audit every change, or clear demo records before going live.',
      howTo: 'Visit "Google Sheets Sync" to link your sheet, and "System Settings" to clear demo data.',
    },
    bn: {
      kicker: 'ধাপ ৭ · গুগল শিট ও সেটিংস',
      title: 'গুগল শিট সিঙ্ক ও সিস্টেম সেটিংস',
      description:
        'আপনার ব্যক্তিগত গুগল শিটে সব ডেটা অটো ব্যাকআপ রাখুন, স্টাফ ইউজার তৈরি করুন, অডিট লগ দেখুন এবং লাইভের আগে ডেমো ডেটা ক্লিয়ার করুন।',
      howTo: '"Google Sheets Sync"-এ শিট যুক্ত করুন এবং "System Settings" থেকে ডেমো ডেটা রিসেট করুন।',
    },
  },
  {
    id: 'topbar',
    targetSelector: '[data-tour="topbar-tools"]',
    placement: 'bottom',
    en: {
      kicker: 'Step 8 · Always-On Help',
      title: 'Instant Hover Tooltips, Search & Replay',
      description:
        'Hover over any menu item, button, or the "?" help icon on any page header to see what it does and how to use it. Switch EN/বাংলা or replay this tour anytime right here!',
      howTo: 'Click "Finish Tour" to start managing your institute — hover anywhere if you ever need guidance.',
    },
    bn: {
      kicker: 'ধাপ ৮ · সার্বক্ষণিক হেল্প গাইড',
      title: 'হোভার টুলটিপ, ভাষা বদল ও টিউটোরিয়াল রিপ্লে',
      description:
        'যেকোনো মেনু, বাটন বা পেইজের "?" আইকনের ওপর মাউস ধরলেই তার কাজ ও ব্যবহারবিধি দেখতে পাবেন। যেকোনো সময় এখান থেকে EN/বাংলা বদলাতে বা টিউটোরিয়াল আবার চালাতে পারবেন।',
      howTo: 'কাজ শুরু করতে "শুরু করুন" বাটনে ক্লিক করুন!',
    },
  },
];
