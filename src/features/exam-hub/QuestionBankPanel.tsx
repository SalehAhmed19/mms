import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  Play,
  Search,
  XCircle,
} from 'lucide-react';
import type {
  CustomExamConfig,
  ExamDifficulty,
  ExamQuestion,
  ExamSubjectId,
  ExamTrackId,
} from '../../types/examHub';
import {
  EXAM_SUBJECT_MAP,
  EXAM_SUBJECTS,
  EXAM_TRACK_MAP,
  EXAM_TRACKS,
  getChaptersForFilter,
} from '../../lib/examQuestionBank';
import { filterExamQuestions } from '../../lib/examEngine';

const OPT_BN = ['ক', 'খ', 'গ', 'ঘ'] as const;
const OPT_EN = ['A', 'B', 'C', 'D'] as const;

type BankScope = 'all' | 'bookmarks' | 'mistakes';

interface QuestionBankPanelProps {
  lang: 'bn' | 'en';
  bookmarkedIds: ReadonlySet<string>;
  mistakeIds: readonly string[];
  onToggleBookmark: (questionId: string) => void;
  onStartDrill: (config: CustomExamConfig, questions: ExamQuestion[]) => void;
}

export function QuestionBankPanel({
  lang,
  bookmarkedIds,
  mistakeIds,
  onToggleBookmark,
  onStartDrill,
}: QuestionBankPanelProps) {
  const isBn = lang === 'bn';
  const [scope, setScope] = useState<BankScope>('all');
  const [track, setTrack] = useState<ExamTrackId | 'all'>('all');
  const [subject, setSubject] = useState<ExamSubjectId | 'all'>('all');
  const [chapter, setChapter] = useState<string>('all');
  const [difficulty, setDifficulty] = useState<ExamDifficulty | 'all'>('all');
  const [search, setSearch] = useState('');
  const [showAllAnswers, setShowAllAnswers] = useState(false);
  const [practicePicks, setPracticePicks] = useState<Record<string, number>>({});

  const chapters = useMemo(
    () => getChaptersForFilter(track, subject === 'all' ? [] : [subject]),
    [track, subject],
  );

  const filteredQuestions = useMemo(() => {
    const onlyIds =
      scope === 'bookmarks'
        ? Array.from(bookmarkedIds)
        : scope === 'mistakes'
          ? mistakeIds
          : undefined;

    return filterExamQuestions({
      track,
      subjectIds: subject === 'all' ? [] : [subject],
      chapterEn: chapter,
      difficulty,
      search,
      onlyIds,
    });
  }, [scope, track, subject, chapter, difficulty, search, bookmarkedIds, mistakeIds]);

  const optLabels = isBn ? OPT_BN : OPT_EN;

  const handleLaunchDrill = () => {
    if (filteredQuestions.length === 0) return;
    const picked = filteredQuestions.slice(0, Math.min(20, filteredQuestions.length));
    onStartDrill(
      {
        mode: scope === 'mistakes' ? 'mistakes' : 'chapter-drill',
        titleBn:
          scope === 'mistakes'
            ? 'ভুলের খাতা রিভিশন পরীক্ষা'
            : scope === 'bookmarks'
              ? 'বুকমার্ক করা প্রশ্ন পরীক্ষা'
              : 'প্রশ্নব্যাংক অনুশীলন টেস্ট',
        titleEn:
          scope === 'mistakes'
            ? 'Mistake Notebook Revision Exam'
            : scope === 'bookmarks'
              ? 'Saved Questions Practice Test'
              : 'Question Bank Practice Test',
        track,
        subjectIds: subject === 'all' ? [] : [subject],
        chapter: chapter === 'all' ? undefined : chapter,
        difficulty,
        questionCount: picked.length,
        durationMinutes: Math.max(5, picked.length),
        negativeMarking: track === 'admission' ? 0.25 : 0,
      },
      picked,
    );
  };

  return (
    <div className="space-y-5">
      {/* Scope & Quick Action Header */}
      <div className="rounded-2xl border border-[#111827]/10 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label={isBn ? 'প্রশ্নব্যাংক বিভাগ' : 'Question bank scope'}
            className="inline-flex flex-wrap gap-1 rounded-xl bg-[#F3F4F6] p-1 text-xs font-bold"
          >
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'all'}
              onClick={() => setScope('all')}
              className={`rounded-lg px-3.5 py-2 transition-colors whitespace-nowrap ${
                scope === 'all'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {isBn ? 'সব প্রশ্নব্যাংক' : 'All Question Bank'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'bookmarks'}
              onClick={() => setScope('bookmarks')}
              className={`rounded-lg px-3.5 py-2 transition-colors whitespace-nowrap tabular-nums ${
                scope === 'bookmarks'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {isBn ? `বুকমার্ক (${bookmarkedIds.size})` : `Saved (${bookmarkedIds.size})`}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'mistakes'}
              onClick={() => setScope('mistakes')}
              className={`rounded-lg px-3.5 py-2 transition-colors whitespace-nowrap tabular-nums ${
                scope === 'mistakes'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {isBn ? `ভুলের খাতা (${mistakeIds.length})` : `Mistakes (${mistakeIds.length})`}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAllAnswers((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#111827]/15 bg-white px-3.5 py-2 text-xs font-bold text-[#374151] transition-colors hover:bg-[#F3F4F6] whitespace-nowrap"
            >
              {showAllAnswers ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              <span>
                {showAllAnswers
                  ? isBn
                    ? 'সমাধান লুকান'
                    : 'Hide Answers'
                  : isBn
                    ? 'সব উত্তর ও ব্যাখ্যা দেখুন'
                    : 'Show All Solutions'}
              </span>
            </button>

            <button
              type="button"
              disabled={filteredQuestions.length === 0}
              onClick={handleLaunchDrill}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF5A36] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#E84723] disabled:opacity-40 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" />
              <span>
                {isBn
                  ? `এই ${Math.min(20, filteredQuestions.length)}টি প্রশ্ন দিয়ে পরীক্ষা দিন`
                  : `Take Exam (${Math.min(20, filteredQuestions.length)} Qs)`}
              </span>
            </button>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                isBn
                  ? 'প্রশ্ন, অধ্যায় বা বোর্ড (যেমন: Dhaka Board, BUET) খুঁজুন...'
                  : 'Search topic, chapter, or board (e.g., BUET, Dhaka Board)...'
              }
              aria-label={isBn ? 'প্রশ্ন খুঁজুন' : 'Search questions'}
              className="w-full rounded-xl border border-[#111827]/15 bg-[#FFFDF8] py-2.5 pl-9 pr-3 text-sm text-[#111827] outline-none transition-colors focus:border-[#FF5A36] focus:bg-white"
            />
          </div>

          <select
            aria-label={isBn ? 'ক্যাটাগরি ফিল্টার' : 'Filter by track'}
            value={track}
            onChange={(e) => {
              setTrack(e.target.value as ExamTrackId | 'all');
              setChapter('all');
            }}
            className="rounded-xl border border-[#111827]/15 bg-[#FFFDF8] px-3 py-2.5 text-sm font-medium text-[#111827] outline-none focus:border-[#FF5A36]"
          >
            <option value="all">{isBn ? 'সব ক্যাটাগরি' : 'All Tracks'}</option>
            {EXAM_TRACKS.map((tr) => (
              <option key={tr.id} value={tr.id}>
                {isBn ? tr.labelBn : tr.labelEn}
              </option>
            ))}
          </select>

          <select
            aria-label={isBn ? 'বিষয় ফিল্টার' : 'Filter by subject'}
            value={subject}
            onChange={(e) => {
              setSubject(e.target.value as ExamSubjectId | 'all');
              setChapter('all');
            }}
            className="rounded-xl border border-[#111827]/15 bg-[#FFFDF8] px-3 py-2.5 text-sm font-medium text-[#111827] outline-none focus:border-[#FF5A36]"
          >
            <option value="all">{isBn ? 'সব বিষয়' : 'All Subjects'}</option>
            {EXAM_SUBJECTS.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {isBn ? sub.labelBn : sub.labelEn}
              </option>
            ))}
          </select>

          <select
            aria-label={isBn ? 'অধ্যায় ফিল্টার' : 'Filter by chapter'}
            value={chapter}
            onChange={(e) => setChapter(e.target.value)}
            className="rounded-xl border border-[#111827]/15 bg-[#FFFDF8] px-3 py-2.5 text-sm font-medium text-[#111827] outline-none focus:border-[#FF5A36]"
          >
            <option value="all">{isBn ? 'সব অধ্যায়' : 'All Chapters'}</option>
            {chapters.map((ch) => (
              <option key={ch.chapterEn} value={ch.chapterEn}>
                {isBn ? `${ch.chapterBn} (${ch.count})` : `${ch.chapterEn} (${ch.count})`}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280]">
          <span className="tabular-nums">
            {isBn
              ? `মোট ${filteredQuestions.length}টি প্রশ্ন পাওয়া গেছে · অপশনে ক্লিক করে তাৎক্ষণিক অনুশীলন করুন`
              : `${filteredQuestions.length} questions matched · Tap any option for instant self-check`}
          </span>

          <div className="flex items-center gap-1.5">
            {(['all', 'easy', 'medium', 'hard'] as const).map((diff) => (
              <button
                key={diff}
                type="button"
                onClick={() => setDifficulty(diff)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  difficulty === diff
                    ? 'bg-[#111827] text-white'
                    : 'text-[#4B5563] hover:bg-[#F3F4F6]'
                }`}
              >
                {diff === 'all'
                  ? isBn
                    ? 'সব লেভেল'
                    : 'All'
                  : diff === 'easy'
                    ? isBn
                      ? 'সহজ'
                      : 'Easy'
                    : diff === 'medium'
                      ? isBn
                        ? 'মাঝারি'
                        : 'Medium'
                      : isBn
                        ? 'কঠিন'
                        : 'Hard'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Question Cards */}
      {filteredQuestions.length === 0 ? (
        <div className="rounded-2xl border border-[#111827]/10 bg-white p-10 text-center">
          <BookOpen className="mx-auto h-8 w-8 text-[#9CA3AF]" />
          <h3 className="mt-3 text-base font-bold text-[#111827]">
            {scope === 'mistakes'
              ? isBn
                ? 'আপনার ভুলের খাতা বর্তমানে খালি!'
                : 'Your Mistake Notebook is currently empty!'
              : scope === 'bookmarks'
                ? isBn
                  ? 'এখনো কোনো প্রশ্ন বুকমার্ক করা হয়নি'
                  : 'No saved questions yet'
                : isBn
                  ? 'এই ফিল্টারে কোনো প্রশ্ন পাওয়া যায়নি'
                  : 'No questions matched your filters'}
          </h3>
          <p className="mt-1 text-xs text-[#6B7280]">
            {scope === 'mistakes'
              ? isBn
                ? 'মক টেস্টে কোনো প্রশ্ন ভুল হলে তা স্বয়ংক্রিয়ভাবে এখানে জমা হবে।'
                : 'Any question you miss in a Mock Exam will automatically appear here for targeted review.'
              : isBn
                ? 'ফিল্টার পরিবর্তন করে আবার চেষ্টা করুন।'
                : 'Try adjusting your track, subject, or search term.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredQuestions.map((q, idx) => {
            const picked = practicePicks[q.id];
            const hasPicked = typeof picked === 'number';
            const reveal = showAllAnswers || hasPicked;
            const isBookmarked = bookmarkedIds.has(q.id);
            const subjectMeta = EXAM_SUBJECT_MAP[q.subjectId];
            const trackMeta = EXAM_TRACK_MAP[q.track];
            const options = isBn ? q.optionsBn : q.optionsEn;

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
                    <span>{isBn ? trackMeta.shortBn : trackMeta.shortEn}</span>
                    <span aria-hidden="true">·</span>
                    <span>{isBn ? subjectMeta.labelBn : subjectMeta.labelEn}</span>
                    <span aria-hidden="true">·</span>
                    <span>{isBn ? q.chapterBn : q.chapterEn}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#6B7280]">{q.sourceTag}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleBookmark(q.id)}
                    aria-pressed={isBookmarked}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition-colors ${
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
                    <span>{isBn ? 'বুকমার্ক' : 'Bookmark'}</span>
                  </button>
                </div>

                <h3 className="text-base font-bold leading-relaxed text-[#111827]">
                  {isBn ? q.questionBn : q.questionEn}
                </h3>

                <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {options.map((opt, optIdx) => {
                    const isCorrect = optIdx === q.correctIndex;
                    const isPicked = picked === optIdx;
                    let cls =
                      'border-[#111827]/12 bg-[#FFFDF8] text-[#111827] hover:border-[#FF5A36]/45 hover:bg-[#FFF5F2]';
                    if (reveal && isCorrect) {
                      cls = 'border-[#059669]/50 bg-[#ECFDF5] text-[#065F46] font-semibold';
                    } else if (hasPicked && isPicked && !isCorrect) {
                      cls = 'border-[#DC2626]/50 bg-[#FEF2F2] text-[#991B1B] font-semibold';
                    }

                    return (
                      <button
                        key={optIdx}
                        type="button"
                        onClick={() =>
                          setPracticePicks((prev) => ({ ...prev, [q.id]: optIdx }))
                        }
                        className={`flex min-h-[46px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors ${cls}`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono text-xs font-extrabold">
                            ({optLabels[optIdx]})
                          </span>
                          <span>{opt}</span>
                        </div>
                        {reveal && isCorrect && (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#059669]" />
                        )}
                        {hasPicked && isPicked && !isCorrect && (
                          <XCircle className="h-4 w-4 shrink-0 text-[#DC2626]" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {reveal && (
                  <div className="mt-3.5 rounded-xl border border-[#111827]/10 bg-[#F8FAFC] px-4 py-3 text-xs leading-relaxed text-[#374151] sm:text-sm">
                    <span className="font-extrabold text-[#111827]">
                      {isBn ? 'সমাধান ও ব্যাখ্যা: ' : 'Solution & Explanation: '}
                    </span>
                    <span>{isBn ? q.explanationBn : q.explanationEn}</span>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
