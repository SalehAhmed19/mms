import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  LayoutGrid,
  ListChecks,
  RotateCcw,
  Send,
} from 'lucide-react';
import type { CustomExamConfig, ExamQuestion } from '../../types/examHub';
import { EXAM_SUBJECT_MAP, EXAM_TRACK_MAP } from '../../lib/examQuestionBank';
import { formatExamTimer } from '../../lib/examEngine';

const OPTION_LABELS_BN = ['ক', 'খ', 'গ', 'ঘ'] as const;
const OPTION_LABELS_EN = ['A', 'B', 'C', 'D'] as const;

interface ExamRunnerViewProps {
  lang: 'bn' | 'en';
  config: CustomExamConfig;
  questions: ExamQuestion[];
  bookmarkedIds: ReadonlySet<string>;
  onToggleBookmark: (questionId: string) => void;
  onExit: () => void;
  onSubmit: (payload: {
    answers: Record<string, number>;
    flaggedIds: string[];
    durationSeconds: number;
  }) => void;
}

export function ExamRunnerView({
  lang,
  config,
  questions,
  bookmarkedIds,
  onToggleBookmark,
  onExit,
  onSubmit,
}: ExamRunnerViewProps) {
  const isBn = lang === 'bn';
  const isTimed = config.durationMinutes > 0;
  const initialTotalSec = config.durationMinutes * 60;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'single' | 'omr'>('single');
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [secondsLeft, setSecondsLeft] = useState(initialTotalSec);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const submittedRef = useRef(false);
  const answersRef = useRef(answers);
  const flaggedRef = useRef(flagged);
  const elapsedRef = useRef(elapsedSeconds);
  answersRef.current = answers;
  flaggedRef.current = flagged;
  elapsedRef.current = elapsedSeconds;

  const finalizeSubmission = useCallback(() => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    const flaggedIds = Object.keys(flaggedRef.current).filter((k) => flaggedRef.current[k]);
    onSubmit({
      answers: answersRef.current,
      flaggedIds,
      durationSeconds: Math.max(1, elapsedRef.current),
    });
  }, [onSubmit]);

  // Countdown + elapsed timer
  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
      if (isTimed) {
        setSecondsLeft((prev) => {
          if (prev <= 1) {
            window.clearInterval(id);
            finalizeSubmission();
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [isTimed, finalizeSubmission]);

  const currentQuestion = questions[currentIndex] ?? questions[0];

  const selectOption = useCallback((questionId: string, optionIdx: number) => {
    setAnswers((prev) => ({ ...prev, [questionId]: optionIdx }));
  }, []);

  const clearSelection = useCallback((questionId: string) => {
    setAnswers((prev) => {
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  }, []);

  const toggleFlag = useCallback((questionId: string) => {
    setFlagged((prev) => ({ ...prev, [questionId]: !prev[questionId] }));
  }, []);

  // Keyboard shortcuts for serious speed practice in single-question mode
  useEffect(() => {
    if (viewMode !== 'single' || confirmOpen || !currentQuestion) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const key = e.key.toLowerCase();
      if (key === '1' || key === 'a') selectOption(currentQuestion.id, 0);
      else if (key === '2' || key === 'b') selectOption(currentQuestion.id, 1);
      else if (key === '3' || key === 'c') selectOption(currentQuestion.id, 2);
      else if (key === '4' || key === 'd') selectOption(currentQuestion.id, 3);
      else if (key === 'n' || key === 'arrowright') {
        setCurrentIndex((i) => Math.min(questions.length - 1, i + 1));
      } else if (key === 'p' || key === 'arrowleft') {
        setCurrentIndex((i) => Math.max(0, i - 1));
      } else if (key === 'f') {
        toggleFlag(currentQuestion.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMode, confirmOpen, currentQuestion, questions.length, selectOption, toggleFlag]);

  const stats = useMemo(() => {
    let answeredCount = 0;
    let flaggedCount = 0;
    for (const q of questions) {
      if (typeof answers[q.id] === 'number') answeredCount += 1;
      if (flagged[q.id]) flaggedCount += 1;
    }
    return {
      answeredCount,
      flaggedCount,
      unansweredCount: questions.length - answeredCount,
    };
  }, [questions, answers, flagged]);

  const isCriticalTime = isTimed && secondsLeft <= 30;
  const isWarningTime = isTimed && secondsLeft > 30 && secondsLeft <= 120;
  const optLabels = isBn ? OPTION_LABELS_BN : OPTION_LABELS_EN;

  const renderQuestionCard = (q: ExamQuestion, index: number) => {
    const selected = answers[q.id];
    const isFlagged = Boolean(flagged[q.id]);
    const isBookmarked = bookmarkedIds.has(q.id);
    const subjectMeta = EXAM_SUBJECT_MAP[q.subjectId];
    const trackMeta = EXAM_TRACK_MAP[q.track];
    const options = isBn ? q.optionsBn : q.optionsEn;

    return (
      <article
        key={q.id}
        className="rounded-2xl border border-[#111827]/10 bg-white p-5 sm:p-6"
      >
        {/* Clean unboxed metadata row */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#111827]/8 pb-3">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#4B5563]">
            <span className="font-mono font-bold text-[#111827] tabular-nums">
              {isBn ? `প্রশ্ন ${index + 1}/${questions.length}` : `Question ${index + 1}/${questions.length}`}
            </span>
            <span aria-hidden="true">·</span>
            <span>{isBn ? subjectMeta.labelBn : subjectMeta.labelEn}</span>
            <span aria-hidden="true">·</span>
            <span>{isBn ? q.chapterBn : q.chapterEn}</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#6B7280]">{q.sourceTag}</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#6B7280]">{isBn ? trackMeta.shortBn : trackMeta.shortEn}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => toggleFlag(q.id)}
              aria-pressed={isFlagged}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                isFlagged
                  ? 'bg-[#FEF3C7] text-[#B45309]'
                  : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]'
              }`}
            >
              <Flag className="h-3.5 w-3.5" />
              <span>{isFlagged ? (isBn ? 'রিভিউ মার্ক' : 'Flagged') : isBn ? 'রিভিউ' : 'Flag'}</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleBookmark(q.id)}
              aria-pressed={isBookmarked}
              aria-label={isBn ? 'বুকমার্ক করুন' : 'Bookmark question'}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                isBookmarked
                  ? 'bg-[#EEF2FF] text-[#4338CA]'
                  : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]'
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

        <h3 className="text-base font-bold leading-relaxed text-[#111827] sm:text-lg">
          {isBn ? q.questionBn : q.questionEn}
        </h3>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {options.map((optText, optIdx) => {
            const isSelected = selected === optIdx;
            return (
              <button
                key={optIdx}
                type="button"
                onClick={() => selectOption(q.id, optIdx)}
                aria-pressed={isSelected}
                className={`group flex min-h-[52px] items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-all ${
                  isSelected
                    ? 'border-[#111827] bg-[#111827] text-white shadow-xs'
                    : 'border-[#111827]/12 bg-[#FFFDF8] text-[#111827] hover:border-[#FF5A36]/50 hover:bg-[#FFF5F2]'
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold transition-colors ${
                    isSelected
                      ? 'bg-[#FF5A36] text-white'
                      : 'bg-white border border-[#111827]/15 text-[#374151] group-hover:border-[#FF5A36]/50'
                  }`}
                >
                  {optLabels[optIdx]}
                </span>
                <span className="font-medium leading-snug">{optText}</span>
              </button>
            );
          })}
        </div>

        {typeof selected === 'number' && (
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => clearSelection(q.id)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B7280] transition-colors hover:text-[#DC2626]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isBn ? 'উত্তর মুছে ফেলুন' : 'Clear choice'}</span>
            </button>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Top Exam Control Strip */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#111827]/10 bg-white px-5 py-3.5">
        <div className="min-w-0">
          <h1
            className="truncate text-base font-extrabold text-[#111827] sm:text-lg"
            style={{ fontFamily: "'Bricolage Grotesque', 'Hind Siliguri', sans-serif" }}
          >
            {isBn ? config.titleBn : config.titleEn}
          </h1>
          <p className="text-xs text-[#6B7280] tabular-nums">
            {isBn
              ? `মোট ${questions.length}টি প্রশ্ন · নেগেটিভ মার্কিং: ${config.negativeMarking === 0 ? 'নেই' : `-${config.negativeMarking}`}`
              : `${questions.length} Questions · Negative Marking: ${config.negativeMarking === 0 ? 'None' : `-${config.negativeMarking}`}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Single vs Full OMR View Toggle */}
          <div
            role="group"
            aria-label={isBn ? 'প্রশ্ন দেখার ধরন' : 'Question view mode'}
            className="inline-flex rounded-xl bg-[#F3F4F6] p-1 text-xs font-bold"
          >
            <button
              type="button"
              onClick={() => setViewMode('single')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors whitespace-nowrap ${
                viewMode === 'single'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              <ListChecks className="h-3.5 w-3.5" />
              <span>{isBn ? 'একটি করে' : 'Focus'}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('omr')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors whitespace-nowrap ${
                viewMode === 'omr'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>{isBn ? 'সম্পূর্ণ OMR' : 'Full OMR'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="rounded-xl border border-[#111827]/15 px-3.5 py-2 text-xs font-bold text-[#374151] transition-colors hover:bg-[#F3F4F6] whitespace-nowrap"
          >
            {isBn ? 'পরীক্ষা বাতিল' : 'Exit Exam'}
          </button>
        </div>
      </div>

      {/* Two-Zone Exam Workspace: 70% Stage + 30% OMR Control Deck */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Interactive Exam Stage */}
        <div className="space-y-4 lg:col-span-8">
          {viewMode === 'single' && currentQuestion ? (
            <>
              {renderQuestionCard(currentQuestion, currentIndex)}

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#111827]/10 bg-white px-4 py-3">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#111827]/15 px-4 py-2.5 text-sm font-bold text-[#111827] transition-colors hover:bg-[#F3F4F6] disabled:opacity-40 whitespace-nowrap"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>{isBn ? 'পূর্ববর্তী' : 'Previous'}</span>
                </button>

                <span className="hidden text-xs text-[#6B7280] sm:inline">
                  {isBn
                    ? 'কিবোর্ড শর্টকাট: 1–4 উত্তর · N/P পরের/আগের · F রিভিউ'
                    : 'Shortcuts: 1–4 Answer · N/P Next/Prev · F Flag'}
                </span>

                {currentIndex < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#111827] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#1F2937] whitespace-nowrap"
                  >
                    <span>{isBn ? 'পরবর্তী প্রশ্ন' : 'Next Question'}</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmOpen(true)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#FF5A36] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#E84723] whitespace-nowrap"
                  >
                    <Send className="h-4 w-4" />
                    <span>{isBn ? 'পরীক্ষা জমা দিন' : 'Submit Exam'}</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              {questions.map((q, idx) => renderQuestionCard(q, idx))}
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#FF5A36] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#E84723]"
                >
                  <Send className="h-4 w-4" />
                  <span>{isBn ? 'সম্পূর্ণ OMR জমা দিন' : 'Submit Exam Sheet'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Sticky OMR Control & Timer Deck */}
        <aside className="space-y-4 lg:sticky lg:top-20 lg:col-span-4">
          {/* Timer Panel */}
          <div
            className={`rounded-2xl border p-5 ${
              isCriticalTime
                ? 'border-[#DC2626]/40 bg-[#FEF2F2]'
                : isWarningTime
                  ? 'border-[#D97706]/35 bg-[#FFFBEB]'
                  : 'border-[#111827]/10 bg-white'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4B5563]">
                <Clock className="h-4 w-4" />
                <span>
                  {isTimed
                    ? isBn
                      ? 'অবশিষ্ট সময়'
                      : 'Time Remaining'
                    : isBn
                      ? 'অতিবাহিত সময় (আনটাইমড)'
                      : 'Elapsed Time (Untimed)'}
                </span>
              </span>
              {isCriticalTime && (
                <span className="text-xs font-extrabold text-[#DC2626]">
                  {isBn ? 'শেষ ৩০ সেকেন্ড' : 'FINAL 30s'}
                </span>
              )}
              {isWarningTime && (
                <span className="text-xs font-extrabold text-[#B45309]">
                  {isBn ? 'সময় কম' : 'LOW TIME'}
                </span>
              )}
            </div>
            <div
              className={`mt-2 font-mono text-3xl font-extrabold tracking-tight tabular-nums ${
                isCriticalTime
                  ? 'text-[#DC2626]'
                  : isWarningTime
                    ? 'text-[#B45309]'
                    : 'text-[#111827]'
              }`}
            >
              {isTimed ? formatExamTimer(secondsLeft) : formatExamTimer(elapsedSeconds)}
            </div>

            {/* Clean Progress Summary */}
            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[#111827]/10 pt-4 text-center tabular-nums">
              <div>
                <div className="text-lg font-extrabold text-[#059669]">
                  {stats.answeredCount}
                </div>
                <div className="text-[11px] font-semibold text-[#4B5563]">
                  {isBn ? 'উত্তরিত' : 'Answered'}
                </div>
              </div>
              <div>
                <div className="text-lg font-extrabold text-[#D97706]">
                  {stats.flaggedCount}
                </div>
                <div className="text-[11px] font-semibold text-[#4B5563]">
                  {isBn ? 'রিভিউ' : 'Flagged'}
                </div>
              </div>
              <div>
                <div className="text-lg font-extrabold text-[#6B7280]">
                  {stats.unansweredCount}
                </div>
                <div className="text-[11px] font-semibold text-[#4B5563]">
                  {isBn ? 'বাকি' : 'Left'}
                </div>
              </div>
            </div>
          </div>

          {/* OMR Navigator Palette */}
          <div className="rounded-2xl border border-[#111827]/10 bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-extrabold text-[#111827]">
                {isBn ? 'OMR প্রশ্ন প্যালেট' : 'OMR Question Palette'}
              </h2>
              <span className="font-mono text-xs text-[#6B7280] tabular-nums">
                {stats.answeredCount}/{questions.length}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-2 sm:grid-cols-6 lg:grid-cols-5">
              {questions.map((q, idx) => {
                const isAnswered = typeof answers[q.id] === 'number';
                const isFlagged = Boolean(flagged[q.id]);
                const isCurrent = viewMode === 'single' && idx === currentIndex;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx);
                      if (viewMode === 'omr') setViewMode('single');
                    }}
                    aria-label={`Question ${idx + 1}${isAnswered ? ', answered' : ''}${isFlagged ? ', flagged' : ''}`}
                    className={`relative flex h-10 items-center justify-center rounded-xl border font-mono text-xs font-bold tabular-nums transition-all ${
                      isCurrent
                        ? 'border-[#111827] bg-[#111827] text-white ring-2 ring-[#FF5A36]/40'
                        : isFlagged
                          ? 'border-[#D97706] bg-[#FEF3C7] text-[#92400E]'
                          : isAnswered
                            ? 'border-[#059669]/40 bg-[#ECFDF5] text-[#047857]'
                            : 'border-[#111827]/12 bg-[#FFFDF8] text-[#4B5563] hover:border-[#111827]/35'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#6B7280]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />
                {isBn ? 'উত্তরিত' : 'Answered'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Flag className="h-3.5 w-3.5 text-[#D97706]" />
                {isBn ? 'রিভিউ' : 'Flagged'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF5A36] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[#E84723]"
            >
              <Send className="h-4 w-4" />
              <span>{isBn ? 'পরীক্ষা শেষ ও ফলাফল দেখুন' : 'Submit & View Result'}</span>
            </button>
          </div>
        </aside>
      </div>

      {/* Submit Confirmation Modal */}
      {confirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="exam-submit-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/55 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#111827]/10 bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF5F2] text-[#FF5A36]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2
                  id="exam-submit-confirm-title"
                  className="text-lg font-extrabold text-[#111827]"
                >
                  {isBn ? 'উত্তরপত্র জমা দিতে নিশ্চিত?' : 'Submit your exam sheet?'}
                </h2>
                <p className="mt-1 text-sm text-[#4B5563]">
                  {isBn
                    ? `আপনি ${questions.length}টি প্রশ্নের মধ্যে ${stats.answeredCount}টির উত্তর দিয়েছেন।`
                    : `You have answered ${stats.answeredCount} out of ${questions.length} questions.`}
                  {stats.unansweredCount > 0 &&
                    (isBn
                      ? ` এখনো ${stats.unansweredCount}টি প্রশ্ন উত্তর ছাড়া বাকি আছে।`
                      : ` ${stats.unansweredCount} questions remain unanswered.`)}
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="rounded-xl border border-[#111827]/15 px-4 py-2.5 text-sm font-bold text-[#374151] transition-colors hover:bg-[#F3F4F6]"
              >
                {isBn ? 'আরও যাচাই করুন' : 'Keep Reviewing'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmOpen(false);
                  finalizeSubmission();
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#FF5A36] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#E84723]"
              >
                <Send className="h-4 w-4" />
                <span>{isBn ? 'হ্যাঁ, জমা দিন' : 'Yes, Submit Now'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
