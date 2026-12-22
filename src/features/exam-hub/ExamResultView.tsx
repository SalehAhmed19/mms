import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  LogIn,
  MinusCircle,
  RotateCcw,
  Target,
  XCircle,
} from 'lucide-react';
import type {
  CustomExamConfig,
  ExamGradeResult,
  ExamQuestion,
} from '../../types/examHub';
import { EXAM_QUESTION_MAP, EXAM_SUBJECT_MAP } from '../../lib/examQuestionBank';
import { formatExamTimer } from '../../lib/examEngine';

const OPT_BN = ['ক', 'খ', 'গ', 'ঘ'] as const;
const OPT_EN = ['A', 'B', 'C', 'D'] as const;

type ReviewFilter = 'all' | 'wrong' | 'correct' | 'skipped' | 'flagged';

interface ExamResultViewProps {
  lang: 'bn' | 'en';
  config: CustomExamConfig;
  grade: ExamGradeResult;
  flaggedIds: readonly string[];
  bookmarkedIds: ReadonlySet<string>;
  isSignedIn: boolean;
  savedToAccount: boolean;
  onToggleBookmark: (questionId: string) => void;
  onRetakeMistakes: (wrongQuestions: ExamQuestion[]) => void;
  onRetakeSameExam: () => void;
  onRequestAuth: () => void;
  onBackToHub: () => void;
}

export function ExamResultView({
  lang,
  config,
  grade,
  flaggedIds,
  bookmarkedIds,
  isSignedIn,
  savedToAccount,
  onToggleBookmark,
  onRetakeMistakes,
  onRetakeSameExam,
  onRequestAuth,
  onBackToHub,
}: ExamResultViewProps) {
  const isBn = lang === 'bn';
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const flaggedSet = useMemo(() => new Set(flaggedIds), [flaggedIds]);
  const optLabels = isBn ? OPT_BN : OPT_EN;

  const verdict = useMemo(() => {
    if (grade.percentage >= 85) {
      return {
        labelBn: 'অসাধারণ প্রস্তুতি (A+ মান)',
        labelEn: 'Outstanding Readiness (A+ Standard)',
        color: 'text-[#047857]',
      };
    }
    if (grade.percentage >= 65) {
      return {
        labelBn: 'ভালো অগ্রগতি — আরও অনুশীলনে শীর্ষে পৌঁছাবে',
        labelEn: 'Strong Progress — Keep Polishing Weak Chapters',
        color: 'text-[#4338CA]',
      };
    }
    if (grade.percentage >= 40) {
      return {
        labelBn: 'মাঝারি প্রস্তুতি — ভুল প্রশ্নগুলোর ব্যাখ্যা ভালো করে পড়ো',
        labelEn: 'Developing — Study Every Explanation Carefully',
        color: 'text-[#B45309]',
      };
    }
    return {
      labelBn: 'বেসিক ঝালাই প্রয়োজন — অধ্যায়ভিত্তিক প্রশ্নব্যাংক অনুশীলন করো',
      labelEn: 'Needs Core Revision — Practice Chapter Question Bank',
      color: 'text-[#B91C1C]',
    };
  }, [grade.percentage]);

  const filteredReviews = useMemo(() => {
    return grade.reviews.filter((r) => {
      if (filter === 'all') return true;
      if (filter === 'flagged') return flaggedSet.has(r.questionId);
      return r.status === filter;
    });
  }, [grade.reviews, filter, flaggedSet]);

  const wrongQuestions = useMemo(
    () =>
      grade.wrongQuestionIds
        .map((id) => EXAM_QUESTION_MAP[id])
        .filter((q): q is ExamQuestion => Boolean(q)),
    [grade.wrongQuestionIds],
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Top Action Bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToHub}
          className="inline-flex items-center gap-2 text-sm font-bold text-[#374151] transition-colors hover:text-[#111827]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{isBn ? 'এক্সাম ড্যাশবোর্ডে ফিরুন' : 'Back to Exam Hub'}</span>
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          {wrongQuestions.length > 0 && (
            <button
              type="button"
              onClick={() => onRetakeMistakes(wrongQuestions)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#DC2626]/25 bg-[#FEF2F2] px-4 py-2.5 text-xs font-bold text-[#B91C1C] transition-colors hover:bg-[#FEE2E2] whitespace-nowrap sm:text-sm"
            >
              <RotateCcw className="h-4 w-4" />
              <span>
                {isBn
                  ? `ভুল ${wrongQuestions.length}টি প্রশ্ন আবার দিন`
                  : `Retake ${wrongQuestions.length} Missed`}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onRetakeSameExam}
            className="inline-flex items-center gap-2 rounded-xl bg-[#111827] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#1F2937] whitespace-nowrap sm:text-sm"
          >
            <RotateCcw className="h-4 w-4" />
            <span>{isBn ? 'নতুন সেটে পরীক্ষা দিন' : 'New Attempt'}</span>
          </button>
        </div>
      </div>

      {/* Guest prompt to persist score & unlock leaderboard */}
      {!isSignedIn && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#4F46E5]/20 bg-[#EEF2FF] px-5 py-4">
          <div>
            <h2 className="text-sm font-extrabold text-[#111827]">
              {isBn
                ? 'ফলাফল, ভুলের খাতা ও মেধাতালিকায় স্কোর সংরক্ষণ করতে লগইন করুন'
                : 'Sign in to save your score, streak, mistake notebook & leaderboard rank'}
            </h2>
            <p className="mt-0.5 text-xs text-[#4B5563]">
              {isBn
                ? 'কোনো ওটিপি ছাড়াই শুধু মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে ফ্রি একাউন্ট খুলুন বা লগইন করুন।'
                : 'Sign up or sign in instantly with just your mobile number and password (no OTP required).'}
            </p>
          </div>
          <button
            type="button"
            onClick={onRequestAuth}
            className="inline-flex items-center gap-2 rounded-xl bg-[#4F46E5] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#4338CA] whitespace-nowrap"
          >
            <LogIn className="h-4 w-4" />
            <span>{isBn ? 'লগইন / ফ্রি একাউন্ট' : 'Sign In / Sign Up'}</span>
          </button>
        </div>
      )}

      {/* Main Score & Breakdown Summary */}
      <section className="rounded-2xl border border-[#111827]/10 bg-white p-6">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div>
            <p className="text-xs font-bold text-[#6B7280]">
              {isBn ? 'পরীক্ষার ফলাফল ও বিশ্লেষণ' : 'Exam Result & Diagnostic Report'}
              {' · '}
              {savedToAccount
                ? isBn
                  ? 'প্রোফাইলে সংরক্ষিত'
                  : 'Saved to profile'
                : isBn
                  ? 'অতিথি প্রিভিউ'
                  : 'Guest preview'}
            </p>
            <h1
              className="mt-1 text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl"
              style={{ fontFamily: "'Bricolage Grotesque', 'Hind Siliguri', sans-serif" }}
            >
              {isBn ? config.titleBn : config.titleEn}
            </h1>
            <p className={`mt-2 text-sm font-bold ${verdict.color}`}>
              {isBn ? verdict.labelBn : verdict.labelEn}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 border-t border-[#111827]/10 pt-4 lg:border-t-0 lg:pt-0">
            <div>
              <div className="text-xs font-semibold text-[#6B7280]">
                {isBn ? 'নিট স্কোর' : 'Net Score'}
              </div>
              <div className="font-mono text-3xl font-extrabold text-[#111827] tabular-nums">
                {grade.netScore}
                <span className="text-base font-semibold text-[#6B7280]">
                  /{grade.maxScore}
                </span>
              </div>
            </div>
            <div className="h-10 w-px bg-[#111827]/10" aria-hidden="true" />
            <div>
              <div className="text-xs font-semibold text-[#6B7280]">
                {isBn ? 'সঠিকতার হার' : 'Accuracy'}
              </div>
              <div className="font-mono text-3xl font-extrabold text-[#059669] tabular-nums">
                {grade.accuracy}%
              </div>
            </div>
            <div className="h-10 w-px bg-[#111827]/10" aria-hidden="true" />
            <div>
              <div className="text-xs font-semibold text-[#6B7280]">
                {isBn ? 'অর্জিত XP' : 'XP Earned'}
              </div>
              <div className="inline-flex items-center gap-1.5 font-mono text-3xl font-extrabold text-[#FF5A36] tabular-nums">
                <Award className="h-6 w-6" />+{grade.xpEarned}
              </div>
            </div>
          </div>
        </div>

        {/* 5-Column Tabular Diagnostic Strip */}
        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-[#111827]/10 pt-5 sm:grid-cols-5">
          <div className="rounded-xl bg-[#ECFDF5] px-4 py-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#047857]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{isBn ? 'সঠিক উত্তর' : 'Correct'}</span>
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold text-[#047857] tabular-nums">
              {grade.correctCount}
            </div>
          </div>

          <div className="rounded-xl bg-[#FEF2F2] px-4 py-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C]">
              <XCircle className="h-3.5 w-3.5" />
              <span>{isBn ? 'ভুল উত্তর' : 'Wrong'}</span>
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold text-[#B91C1C] tabular-nums">
              {grade.wrongCount}
            </div>
          </div>

          <div className="rounded-xl bg-[#F3F4F6] px-4 py-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#4B5563]">
              <MinusCircle className="h-3.5 w-3.5" />
              <span>{isBn ? 'অনুত্তরিত' : 'Skipped'}</span>
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold text-[#374151] tabular-nums">
              {grade.skippedCount}
            </div>
          </div>

          <div className="rounded-xl bg-[#FFFBEB] px-4 py-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#B45309]">
              <Target className="h-3.5 w-3.5" />
              <span>{isBn ? 'নেগেটিভ কাটা' : 'Penalty'}</span>
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold text-[#B45309] tabular-nums">
              -{grade.negativePenalty}
            </div>
          </div>

          <div className="rounded-xl bg-[#F5F3FF] px-4 py-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#4338CA]">
              <Clock className="h-3.5 w-3.5" />
              <span>{isBn ? 'সময় লেগেছে' : 'Time Taken'}</span>
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold text-[#4338CA] tabular-nums">
              {formatExamTimer(grade.durationSeconds)}
            </div>
          </div>
        </div>

        {/* Subject-wise Performance Breakdown */}
        {grade.subjectBreakdown.length > 0 && (
          <div className="mt-6 border-t border-[#111827]/10 pt-5">
            <h2 className="mb-3 text-sm font-extrabold text-[#111827]">
              {isBn ? 'বিষয়ভিত্তিক দক্ষতা বিশ্লেষণ' : 'Subject-wise Accuracy Breakdown'}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {grade.subjectBreakdown.map((sub) => {
                const meta = EXAM_SUBJECT_MAP[sub.subjectId];
                return (
                  <div
                    key={sub.subjectId}
                    className="rounded-xl border border-[#111827]/8 bg-[#FFFDF8] p-3.5"
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-[#111827]">
                      <span>{isBn ? meta.labelBn : meta.labelEn}</span>
                      <span className="font-mono tabular-nums text-[#047857]">
                        {sub.accuracy}%
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
                      <div
                        className={`h-full rounded-full transition-all ${
                          sub.accuracy >= 75
                            ? 'bg-[#059669]'
                            : sub.accuracy >= 45
                              ? 'bg-[#D97706]'
                              : 'bg-[#DC2626]'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(4, sub.accuracy))}%` }}
                      />
                    </div>
                    <p className="mt-2 text-[11px] font-medium text-[#6B7280] tabular-nums">
                      {isBn
                        ? `সঠিক ${sub.correct} · ভুল ${sub.wrong} · বাকি ${sub.skipped}`
                        : `Correct ${sub.correct} · Wrong ${sub.wrong} · Skipped ${sub.skipped}`}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Detailed Answer Sheet & Explanations */}
      <section className="mt-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2
            className="text-lg font-extrabold text-[#111827]"
            style={{ fontFamily: "'Bricolage Grotesque', 'Hind Siliguri', sans-serif" }}
          >
            {isBn ? 'উত্তরপত্র ও বিস্তারিত ব্যাখ্যা' : 'Full Answer Sheet & Explanations'}
          </h2>

          <div
            role="tablist"
            aria-label={isBn ? 'উত্তরপত্র ফিল্টার' : 'Filter answer sheet'}
            className="flex flex-wrap items-center gap-1 rounded-xl bg-[#F3F4F6] p-1 text-xs font-bold"
          >
            {(
              [
                ['all', isBn ? `সব (${grade.totalQuestions})` : `All (${grade.totalQuestions})`],
                ['wrong', isBn ? `ভুল (${grade.wrongCount})` : `Wrong (${grade.wrongCount})`],
                ['correct', isBn ? `সঠিক (${grade.correctCount})` : `Correct (${grade.correctCount})`],
                ['skipped', isBn ? `বাকি (${grade.skippedCount})` : `Skipped (${grade.skippedCount})`],
                ['flagged', isBn ? `রিভিউ (${flaggedIds.length})` : `Flagged (${flaggedIds.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                onClick={() => setFilter(key)}
                className={`rounded-lg px-3 py-1.5 transition-colors whitespace-nowrap tabular-nums ${
                  filter === key
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredReviews.length === 0 ? (
          <div className="rounded-2xl border border-[#111827]/10 bg-white p-8 text-center text-sm text-[#6B7280]">
            {isBn
              ? 'এই ফিল্টারে কোনো প্রশ্ন নেই।'
              : 'No questions match this filter.'}
          </div>
        ) : (
          <div className="space-y-4">
            {filteredReviews.map((rev, idx) => {
              const q = EXAM_QUESTION_MAP[rev.questionId];
              if (!q) return null;
              const options = isBn ? q.optionsBn : q.optionsEn;
              const subjectMeta = EXAM_SUBJECT_MAP[q.subjectId];
              const isBookmarked = bookmarkedIds.has(q.id);

              return (
                <article
                  key={q.id}
                  className="rounded-2xl border border-[#111827]/10 bg-white p-5"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#111827]/8 pb-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-[#4B5563]">
                      <span className="font-mono font-bold text-[#111827] tabular-nums">
                        #{idx + 1}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{isBn ? subjectMeta.labelBn : subjectMeta.labelEn}</span>
                      <span aria-hidden="true">·</span>
                      <span>{isBn ? q.chapterBn : q.chapterEn}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#6B7280]">{q.sourceTag}</span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`inline-flex items-center gap-1 font-bold ${
                          rev.status === 'correct'
                            ? 'text-[#047857]'
                            : rev.status === 'wrong'
                              ? 'text-[#B91C1C]'
                              : 'text-[#6B7280]'
                        }`}
                      >
                        {rev.status === 'correct' ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : rev.status === 'wrong' ? (
                          <XCircle className="h-3.5 w-3.5" />
                        ) : (
                          <MinusCircle className="h-3.5 w-3.5" />
                        )}
                        <span className="font-mono tabular-nums">
                          {rev.status === 'correct'
                            ? isBn
                              ? 'সঠিক (+1)'
                              : 'Correct (+1)'
                            : rev.status === 'wrong'
                              ? isBn
                                ? `ভুল (${rev.marksAwarded})`
                                : `Wrong (${rev.marksAwarded})`
                              : isBn
                                ? 'অনুত্তরিত (0)'
                                : 'Skipped (0)'}
                        </span>
                      </span>

                      <button
                        type="button"
                        onClick={() => onToggleBookmark(q.id)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold transition-colors ${
                          isBookmarked
                            ? 'bg-[#EEF2FF] text-[#4338CA]'
                            : 'text-[#4B5563] hover:bg-[#F3F4F6]'
                        }`}
                      >
                        {isBookmarked ? (
                          <BookmarkCheck className="h-3.5 w-3.5" />
                        ) : (
                          <Bookmark className="h-3.5 w-3.5" />
                        )}
                        <span>{isBn ? 'সেভ' : 'Save'}</span>
                      </button>
                    </div>
                  </div>

                  <h3 className="text-base font-bold text-[#111827]">
                    {isBn ? q.questionBn : q.questionEn}
                  </h3>

                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {options.map((opt, optIdx) => {
                      const isCorrect = optIdx === q.correctIndex;
                      const isSelected = rev.selectedIndex === optIdx;
                      let style = 'border-[#111827]/10 bg-[#FFFDF8] text-[#374151]';
                      if (isCorrect) {
                        style = 'border-[#059669]/45 bg-[#ECFDF5] text-[#065F46] font-semibold';
                      } else if (isSelected && !isCorrect) {
                        style = 'border-[#DC2626]/45 bg-[#FEF2F2] text-[#991B1B] font-semibold';
                      }

                      return (
                        <div
                          key={optIdx}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm ${style}`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono text-xs font-extrabold">
                              ({optLabels[optIdx]})
                            </span>
                            <span>{opt}</span>
                          </div>
                          {isCorrect && (
                            <span className="shrink-0 text-[11px] font-bold text-[#047857]">
                              {isBn ? 'সঠিক উত্তর' : 'Answer'}
                            </span>
                          )}
                          {isSelected && !isCorrect && (
                            <span className="shrink-0 text-[11px] font-bold text-[#B91C1C]">
                              {isBn ? 'তোমার উত্তর' : 'Your pick'}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Step-by-step explanation box (clean hairline, zero border-l-4) */}
                  <div className="mt-3.5 rounded-xl border border-[#111827]/10 bg-[#F8FAFC] px-4 py-3 text-xs leading-relaxed text-[#374151] sm:text-sm">
                    <span className="font-extrabold text-[#111827]">
                      {isBn ? 'ব্যাখ্যা: ' : 'Explanation: '}
                    </span>
                    <span>{isBn ? q.explanationBn : q.explanationEn}</span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
