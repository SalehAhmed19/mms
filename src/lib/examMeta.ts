/*
 * QUESTION SOURCE POLICY (2026-12-22 verification)
 * -------------------------------------------------
 * Seed 72 + expanded batch: 762 HSC ICT real board MCQs (teacher-check-needed) + 846 NCTB-syllabus practice MCQs. Total 1680.
 * Their earlier board/university/NCTB source tags had no set,
 * question number or source URL, so they were NOT verifiable and
 * have been relabelled 'Mentorium Practice'.
 *
 * A question may carry a board/admission tag only when it also has
 * sourceBoard/sourceYear/sourceSet/sourceQuestionNo/sourceUrl and
 * verificationStatus: 'teacher-checked'. See
 * docs/EXAM-QUESTION-SOURCES-Bangla.md for the serious-source list
 * (Class 6-8, SSC, HSC, DU/BUET/Medical/GST/CKRUET admission) and
 * docs/question-import-all-subjects-template.csv for import format.
 * Do not scrape Chorcha or other copyrighted question banks.
 */
import type {
  CuratedModelTest,
  ExamSubjectId,
  ExamTrackId,
} from '../types/examHub';

export interface ExamTrackMeta {
  id: ExamTrackId;
  labelBn: string;
  labelEn: string;
  shortBn: string;
  shortEn: string;
  descriptionBn: string;
  descriptionEn: string;
  accentHex: string;
}

export interface ExamSubjectMeta {
  id: ExamSubjectId;
  labelBn: string;
  labelEn: string;
  shortEn: string;
}

export const EXAM_TRACKS: readonly ExamTrackMeta[] = [
  {
    id: 'class68',
    labelBn: '৬ষ্ঠ–৮ম শ্রেণি',
    labelEn: 'Class 6–8',
    shortBn: '৬ষ্ঠ–৮ম',
    shortEn: 'Class 6–8',
    descriptionBn: 'গণিত, সাধারণ বিজ্ঞান, ইংরেজি ও আইসিটির মজবুত ভিত্তি প্রস্তুতি',
    descriptionEn: 'Strong foundation drills across Math, Science, English & ICT',
    accentHex: '#059669',
  },
  {
    id: 'ssc',
    labelBn: 'এসএসসি (৯ম–১০ম)',
    labelEn: 'SSC (Class 9–10)',
    shortBn: 'এসএসসি',
    shortEn: 'SSC',
    descriptionBn: 'এনসিটিবি সিলেবাস অনুযায়ী অনুশীলনী — পদার্থ, রসায়ন, জীববিজ্ঞান, গণিত ও ইংরেজি (যাচাই করা বোর্ড প্রশ্ন পরে যোগ হবে)',
    descriptionEn: 'NCTB syllabus practice model tests (board questions added only after teacher verification)',
    accentHex: '#FF5A36',
  },
  {
    id: 'hsc',
    labelBn: 'এইচএসসি (১১শ–১২শ)',
    labelEn: 'HSC (Class 11–12)',
    shortBn: 'এইচএসসি',
    shortEn: 'HSC',
    descriptionBn: 'পদার্থ, রসায়ন, উচ্চতর গণিত, জীববিজ্ঞান ও আইসিটি চ্যাপ্টার-ওয়াইজ প্রস্তুতি',
    descriptionEn: 'Chapter-wise HSC 1st & 2nd paper mastery with step-by-step solutions',
    accentHex: '#4F46E5',
  },
  {
    id: 'admission',
    labelBn: 'বিশ্ববিদ্যালয় ভর্তি',
    labelEn: 'Admission Test',
    shortBn: 'এডমিশন',
    shortEn: 'Admission',
    descriptionBn: 'বুয়েট, মেডিকেল, ঢাবি ও গুচ্ছ ভর্তি পরীক্ষার ধাঁচে অনুশীলনী মক টেস্ট (নেগেটিভ মার্কিংসহ)',
    descriptionEn: 'Practice mocks in BUET, Medical, DU & GST admission style, with negative marking',
    accentHex: '#B45309',
  },
] as const;

export const EXAM_SUBJECTS: readonly ExamSubjectMeta[] = [
  { id: 'physics', labelBn: 'পদার্থবিজ্ঞান', labelEn: 'Physics', shortEn: 'PHY' },
  { id: 'chemistry', labelBn: 'রসায়ন', labelEn: 'Chemistry', shortEn: 'CHE' },
  { id: 'biology', labelBn: 'জীববিজ্ঞান', labelEn: 'Biology', shortEn: 'BIO' },
  { id: 'math', labelBn: 'সাধারণ গণিত', labelEn: 'General Math', shortEn: 'MTH' },
  { id: 'higher-math', labelBn: 'উচ্চতর গণিত', labelEn: 'Higher Math', shortEn: 'HMT' },
  { id: 'ict', labelBn: 'আইসিটি', labelEn: 'ICT', shortEn: 'ICT' },
  { id: 'english', labelBn: 'ইংরেজি', labelEn: 'English', shortEn: 'ENG' },
  { id: 'science', labelBn: 'সাধারণ বিজ্ঞান', labelEn: 'General Science', shortEn: 'SCI' },
  { id: 'gk-bangla', labelBn: 'বাংলা ও সাধারণ জ্ঞান', labelEn: 'Bangla & GK', shortEn: 'BGK' },
] as const;

export const EXAM_SUBJECT_MAP: Record<ExamSubjectId, ExamSubjectMeta> =
  Object.fromEntries(EXAM_SUBJECTS.map((s) => [s.id, s])) as Record<
    ExamSubjectId,
    ExamSubjectMeta
  >;

export const EXAM_TRACK_MAP: Record<ExamTrackId, ExamTrackMeta> =
  Object.fromEntries(EXAM_TRACKS.map((t) => [t.id, t])) as Record<
    ExamTrackId,
    ExamTrackMeta
  >;

export const CURATED_MODEL_TESTS: readonly CuratedModelTest[] = [
  {
    id: 'mt-ssc-science-full',
    track: 'ssc',
    titleBn: 'এসএসসি বিজ্ঞান পূর্ণাঙ্গ মডেল টেস্ট',
    titleEn: 'SSC Science Full Model Test',
    subtitleBn: 'পদার্থবিজ্ঞান, রসায়ন, জীববিজ্ঞান, গণিত ও আইসিটি সমন্বিত Mentorium Practice অনুশীলনী',
    subtitleEn: 'Mentorium Practice combined test covering Physics, Chemistry, Biology, Math & ICT',
    subjectIds: ['physics', 'chemistry', 'biology', 'math', 'ict', 'english'],
    questionCount: 16,
    durationMinutes: 16,
    negativeMarking: 0,
    examTypeLabelBn: 'প্র্যাকটিস মডেল টেস্ট',
    examTypeLabelEn: 'Practice Model Test',
    featured: true,
  },
  {
    id: 'mt-hsc-science-final',
    track: 'hsc',
    titleBn: 'এইচএসসি বিজ্ঞান প্র্যাকটিস টেস্ট',
    titleEn: 'HSC Science Practice Test',
    subtitleBn: 'ভেক্টর, জৈব রসায়ন, ক্যালকুলাস, কোষ বিভাজন ও ডিজিটাল ডিভাইস',
    subtitleEn: 'Vectors, Organic Chemistry, Calculus, Cell Biology & Digital Logic',
    subjectIds: ['physics', 'chemistry', 'biology', 'higher-math', 'ict'],
    questionCount: 16,
    durationMinutes: 18,
    negativeMarking: 0.25,
    examTypeLabelBn: 'প্র্যাকটিস মডেল',
    examTypeLabelEn: 'Practice Model',
    featured: true,
  },
  {
    id: 'mt-admission-buet-du',
    track: 'admission',
    titleBn: 'বুয়েট ও ঢাবি ক-ইউনিট ধাঁচের প্র্যাকটিস মক',
    titleEn: 'BUET & DU Ka Style Practice Mock',
    subtitleBn: 'নেগেটিভ মার্কিং (-০.২৫) সহ পদার্থ, রসায়ন, উচ্চতর গণিত ও জীববিজ্ঞান চ্যালেঞ্জ',
    subtitleEn: 'Admission-style practice mock with -0.25 negative marking across core sciences',
    subjectIds: ['physics', 'chemistry', 'higher-math', 'biology', 'english'],
    questionCount: 16,
    durationMinutes: 15,
    negativeMarking: 0.25,
    examTypeLabelBn: 'এডমিশন-ধাঁচের প্র্যাকটিস',
    examTypeLabelEn: 'Admission-Style Practice',
    featured: true,
  },
  {
    id: 'mt-medical-rapid',
    track: 'admission',
    titleBn: 'মেডিকেল ও ডেন্টাল ধাঁচের প্র্যাকটিস টেস্ট',
    titleEn: 'Medical & Dental Style Practice Test',
    subtitleBn: 'জীববিজ্ঞান, রসায়ন, পদার্থ ও ইংরেজির দ্রুত-গতির এডমিশন প্রস্তুতি',
    subtitleEn: 'Medical & Dental style practice test focusing on Biology, Chemistry & English',
    subjectIds: ['biology', 'chemistry', 'physics', 'english', 'gk-bangla'],
    questionCount: 12,
    durationMinutes: 10,
    negativeMarking: 0.25,
    examTypeLabelBn: 'মেডিকেল-ধাঁচের প্র্যাকটিস',
    examTypeLabelEn: 'Medical-Style Practice',
  },
  {
    id: 'mt-hsc-ict-math',
    track: 'hsc',
    titleBn: 'এইচএসসি আইসিটি ও উচ্চতর গণিত স্প্রিন্ট',
    titleEn: 'HSC ICT & Higher Math Sprint',
    subtitleBn: 'বুলিয়ান অ্যালজেবরা, সংখ্যা পদ্ধতি, অন্তরীকরণ ও সমাকলন অনুশীলন',
    subtitleEn: 'Boolean algebra, number systems, differentiation & integration sprint',
    subjectIds: ['ict', 'higher-math'],
    questionCount: 8,
    durationMinutes: 10,
    negativeMarking: 0,
    examTypeLabelBn: 'টপিক স্প্রিন্ট',
    examTypeLabelEn: 'Topic Sprint',
  },
  {
    id: 'mt-class68-talent',
    track: 'class68',
    titleBn: '৬ষ্ঠ–৮ম শ্রেণি মেধা যাচাই মডেল টেস্ট',
    titleEn: 'Class 6–8 Talent Assessment',
    subtitleBn: 'গণিত, সাধারণ বিজ্ঞান, ইংরেজি ও আইসিটির কনসেপ্ট-ভিত্তিক মূল্যায়ন',
    subtitleEn: 'Concept-first evaluation across Math, General Science, English & ICT',
    subjectIds: ['math', 'science', 'english', 'ict', 'gk-bangla'],
    questionCount: 12,
    durationMinutes: 14,
    negativeMarking: 0,
    examTypeLabelBn: 'ফাউন্ডেশন টেস্ট',
    examTypeLabelEn: 'Foundation Test',
  },
];

export const EXAM_QUESTION_COUNT = 1680;
export const EXAM_QUESTION_COUNT_BY_TRACK: Record<ExamTrackId, number> = {
  class68: 200,
  ssc: 259,
  hsc: 1022,
  admission: 199,
};
