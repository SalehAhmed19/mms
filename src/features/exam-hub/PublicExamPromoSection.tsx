import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Clock,
  LogIn,
  Play,
  SlidersHorizontal,
  Target,
  Trophy,
} from 'lucide-react';
import {
  CURATED_MODEL_TESTS,
  EXAM_QUESTION_COUNT,
  EXAM_TRACKS,
} from '../../lib/examMeta';
import { ExamErrorBoundary } from './ExamErrorBoundary';
import type { ExamTrackId } from '../../types/examHub';
import type { CourseDioramaTheme } from '../../lib/courseThemes';
import { CourseCardDiorama } from '../website/CourseCardDiorama';
import { TiltCard3D } from '../website/TiltCard3D';

const TRACK_VISUALS: Record<
  ExamTrackId,
  { theme: CourseDioramaTheme; glow: string }
> = {
  class68: { theme: 'language', glow: 'rgba(236, 72, 153, 0.16)' },
  ssc: { theme: 'science', glow: 'rgba(255, 90, 54, 0.16)' },
  hsc: { theme: 'ict', glow: 'rgba(99, 102, 241, 0.16)' },
  admission: { theme: 'medical', glow: 'rgba(225, 29, 72, 0.16)' },
};

interface PublicExamPromoSectionProps {
  lang: 'bn' | 'en';
}

function PublicExamPromoSectionInner({ lang }: PublicExamPromoSectionProps) {
  const isBn = lang === 'bn';

  return (
    <section
      id="exam-hub"
      aria-labelledby="exam-hub-promo-heading"
      className="scroll-mt-20 py-10 sm:py-16"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-[28px] border border-[#111827]/10 bg-white shadow-[0_24px_60px_-36px_rgba(17,24,39,0.22)]">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left Branded Editorial Column */}
            <div className="flex flex-col justify-between p-6 sm:p-10 lg:col-span-6 lg:p-12">
              <div>
                <p
                  className={`text-xs font-bold text-[#FF5A36] ${
                    lang === 'en' ? 'uppercase tracking-[0.18em]' : 'tracking-normal'
                  }`}
                >
                  {isBn
                    ? 'মেন্টরিয়াম পরীক্ষা ও প্রস্তুতি হাব · অনলাইন এক্সাম সিস্টেম'
                    : 'Mentorium Exam & Preparation Hub · Online Assessment'}
                </p>

                <h2
                  id="exam-hub-promo-heading"
                  className="mt-3 text-3xl font-extrabold leading-[1.15] tracking-tight text-[#111827] sm:text-4xl"
                  style={{
                    fontFamily: "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
                    textWrap: 'balance',
                  }}
                >
                  {isBn ? (
                    <>
                      এসএসসি, এইচএসসি ও এডমিশনের{' '}
                      <span className="text-[#FF5A36]">সিরিয়াস পরীক্ষা</span>{' '}
                      — এখন মেন্টরিয়ামেই
                    </>
                  ) : (
                    <>
                      Serious <span className="text-[#FF5A36]">Mock Exams</span> &
                      Exam Preparation — Right Inside Mentorium
                    </>
                  )}
                </h2>

                <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#4B5563] sm:text-base">
                  {isBn
                    ? 'বোর্ড ও বিশ্ববিদ্যালয় ভর্তি পরীক্ষার ধাঁচে টাইমড অনুশীলনী মডেল টেস্ট, -০.২৫ নেগেটিভ মার্কিংসহ কাস্টম মক টেস্ট, অধ্যায়ভিত্তিক প্রশ্নব্যাংক, বিস্তারিত ব্যাখ্যা, ভুলের খাতা ও লাইভ মেধাতালিকা — সবকিছু এক প্ল্যাটফর্মে।'
                    : 'Take timed practice model tests in board & admission style, build custom mocks with -0.25 negative marking, revise chapter-wise question banks with step-by-step solutions, track mistakes, and climb the live merit leaderboard.'}
                </p>

                {/* Primary & Secondary CTAs */}
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Link
                    to="/exam"
                    className="inline-flex items-center gap-2 rounded-2xl bg-[#FF5A36] px-6 py-3.5 text-sm font-bold text-white shadow-[0_12px_26px_-10px_rgba(255,90,54,0.65)] transition-all hover:-translate-y-0.5 hover:bg-[#E84723] whitespace-nowrap sm:text-base"
                  >
                    <Play className="h-4 w-4 shrink-0" />
                    <span>{isBn ? 'এখনই পরীক্ষা দিন' : 'Start Exam Now'}</span>
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </Link>

                  <Link
                    to="/exam?auth=login"
                    className="inline-flex items-center gap-2 rounded-2xl border border-[#111827]/15 bg-[#FFFDF8] px-5 py-3.5 text-sm font-bold text-[#111827] transition-all hover:-translate-y-0.5 hover:border-[#4F46E5]/40 hover:bg-[#EEF2FF] whitespace-nowrap sm:text-base"
                  >
                    <LogIn className="h-4 w-4 shrink-0 text-[#4F46E5]" />
                    <span>{isBn ? 'লগইন / ফ্রি একাউন্ট' : 'Sign In / Sign Up'}</span>
                  </Link>
                </div>
              </div>

              {/* Clean Unboxed Quantitative Proof Row */}
              <div className="mt-8 grid grid-cols-3 gap-4 border-t border-[#111827]/10 pt-6">
                <div>
                  <div
                    className="font-mono text-2xl font-extrabold text-[#111827] tabular-nums"
                    style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}
                  >
                    {EXAM_QUESTION_COUNT}+
                  </div>
                  <div className="text-xs font-medium text-[#6B7280]">
                    {isBn ? 'অনুশীলনী প্রশ্ন' : 'Practice Questions'}
                  </div>
                </div>
                <div>
                  <div
                    className="font-mono text-2xl font-extrabold text-[#4F46E5] tabular-nums"
                    style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}
                  >
                    {CURATED_MODEL_TESTS.length}
                  </div>
                  <div className="text-xs font-medium text-[#6B7280]">
                    {isBn ? 'পূর্ণাঙ্গ মডেল টেস্ট' : 'Live Model Tests'}
                  </div>
                </div>
                <div>
                  <div
                    className="font-mono text-2xl font-extrabold text-[#059669] tabular-nums"
                    style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}
                  >
                    4
                  </div>
                  <div className="text-xs font-medium text-[#6B7280]">
                    {isBn ? 'একাডেমিক ক্যাটাগরি' : 'Exam Tracks'}
                  </div>
                </div>
              </div>
            </div>

            {/* Right Interactive Exam Launchpad Column */}
            <div className="flex flex-col justify-between border-t border-[#111827]/8 bg-[#FFFDF8] p-6 sm:p-10 lg:col-span-6 lg:border-l lg:border-t-0 lg:p-12">
              <div>
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-[#111827]">
                    {isBn ? 'তোমার ক্যাটাগরি বেছে নাও' : 'Choose Your Preparation Track'}
                  </h3>
                  <span className="text-xs font-semibold text-[#6B7280]">
                    {isBn ? 'OMR · ব্যাখ্যা · র‍্যাংকিং' : 'OMR · Solutions · Ranks'}
                  </span>
                </div>

                {/* 4 Direct Track Entry Cards with Relatable 3D Animated Covers */}
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {EXAM_TRACKS.map((tr) => {
                    const visual = TRACK_VISUALS[tr.id];
                    return (
                      <TiltCard3D key={tr.id} glowColor={visual.glow} maxTilt={5}>
                        <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#111827]/10 bg-white shadow-[0_12px_28px_-22px_rgba(17,24,39,0.22)]">
                          <CourseCardDiorama
                            theme={visual.theme}
                            size="compact"
                            lang={lang}
                            courseName={isBn ? tr.labelBn : tr.labelEn}
                          />
                          <Link
                            to={`/exam?track=${tr.id}`}
                            className="group flex flex-1 flex-col justify-between p-4 transition-colors hover:bg-[#FFFDF8]"
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-extrabold text-[#111827]">
                                  {isBn ? tr.labelBn : tr.labelEn}
                                </span>
                                <ArrowRight className="h-4 w-4 shrink-0 text-[#9CA3AF] transition-transform group-hover:translate-x-0.5 group-hover:text-[#FF5A36]" />
                              </div>
                              <p className="mt-1.5 text-xs leading-relaxed text-[#4B5563]">
                                {isBn ? tr.descriptionBn : tr.descriptionEn}
                              </p>
                            </div>
                          </Link>
                        </div>
                      </TiltCard3D>
                    );
                  })}
                </div>
              </div>

              {/* 3 Direct Feature Mode Links */}
              <div className="mt-6 grid grid-cols-1 gap-2.5 border-t border-[#111827]/10 pt-5 sm:grid-cols-3">
                <Link
                  to="/exam?tab=custom"
                  className="flex items-center gap-2.5 rounded-xl border border-[#111827]/10 bg-white px-3.5 py-3 text-xs font-bold text-[#111827] transition-colors hover:border-[#FF5A36]/40 hover:bg-[#FFF5F2]"
                >
                  <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#FF5A36]" />
                  <span>{isBn ? 'কাস্টম মক টেস্ট' : 'Custom Mock'}</span>
                </Link>
                <Link
                  to="/exam?tab=bank"
                  className="flex items-center gap-2.5 rounded-xl border border-[#111827]/10 bg-white px-3.5 py-3 text-xs font-bold text-[#111827] transition-colors hover:border-[#4F46E5]/40 hover:bg-[#EEF2FF]"
                >
                  <BookOpen className="h-4 w-4 shrink-0 text-[#4F46E5]" />
                  <span>{isBn ? 'প্রশ্নব্যাংক ও সল্ভ' : 'Question Bank'}</span>
                </Link>
                <Link
                  to="/exam?tab=leaderboard"
                  className="flex items-center gap-2.5 rounded-xl border border-[#111827]/10 bg-white px-3.5 py-3 text-xs font-bold text-[#111827] transition-colors hover:border-[#059669]/40 hover:bg-[#ECFDF5]"
                >
                  <Trophy className="h-4 w-4 shrink-0 text-[#059669]" />
                  <span>{isBn ? 'মেধাতালিকা' : 'Leaderboard'}</span>
                </Link>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-medium text-[#6B7280]">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[#111827]" />
                  {isBn ? 'লাইভ কাউন্টডাউন OMR' : 'Live Countdown OMR'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Target className="h-3.5 w-3.5 text-[#059669]" />
                  {isBn ? 'ভুলের খাতা ও বিষয়ভিত্তিক বিশ্লেষণ' : 'Mistake Notebook & Subject Analytics'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function PublicExamPromoSection(props: PublicExamPromoSectionProps) {
  return (
    <ExamErrorBoundary>
      <PublicExamPromoSectionInner {...props} />
    </ExamErrorBoundary>
  );
}
