import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Flame,
  GraduationCap,
  History,
  LogIn,
  LogOut,
  Play,
  SlidersHorizontal,
  Target,
  Trophy,
  UserCheck,
} from 'lucide-react';
import type {
  CustomExamConfig,
  ExamAttemptRecord,
  ExamDifficulty,
  ExamGradeResult,
  ExamQuestion,
  ExamSubjectId,
  ExamTrackId,
  NegativeMarkingScheme,
  PublicExamProfile,
} from '../../types/examHub';
import {
  CURATED_MODEL_TESTS,
  EXAM_QUESTION_BANK,
  EXAM_SUBJECT_MAP,
  EXAM_SUBJECTS,
  EXAM_TRACK_MAP,
  EXAM_TRACKS,
  getChaptersForFilter,
} from '../../lib/examQuestionBank';
import {
  buildConfigFromModelTest,
  buildExamSessionQuestions,
  filterExamQuestions,
  formatExamTimer,
  gradeExamSubmission,
} from '../../lib/examEngine';
import {
  fetchExamLeaderboard,
  fetchExamProfile,
  getExamAuthToken,
  setExamAuthToken,
  submitExamAttemptApi,
  toggleExamBookmarkApi,
  updateExamProfile,
} from './examHubApi';
import { ExamAuthModal } from './ExamAuthModal';
import { ExamRunnerView } from './ExamRunnerView';
import { ExamResultView } from './ExamResultView';
import { QuestionBankPanel } from './QuestionBankPanel';
import { CourseCardDiorama } from '../website/CourseCardDiorama';
import { TiltCard3D } from '../website/TiltCard3D';
import type { CourseDioramaTheme } from '../../lib/courseThemes';

const MODEL_CARD_VISUALS: Record<
  string,
  { theme: CourseDioramaTheme; glow: string; accentText: string }
> = {
  'mt-ssc-science-full': {
    theme: 'science',
    glow: 'rgba(255, 90, 54, 0.16)',
    accentText: 'text-[#EA580C]',
  },
  'mt-hsc-science-final': {
    theme: 'exam',
    glow: 'rgba(5, 150, 105, 0.16)',
    accentText: 'text-[#059669]',
  },
  'mt-admission-buet-du': {
    theme: 'math',
    glow: 'rgba(245, 158, 11, 0.18)',
    accentText: 'text-[#D97706]',
  },
  'mt-medical-rapid': {
    theme: 'medical',
    glow: 'rgba(225, 29, 72, 0.16)',
    accentText: 'text-[#E11D48]',
  },
  'mt-hsc-ict-math': {
    theme: 'ict',
    glow: 'rgba(99, 102, 241, 0.18)',
    accentText: 'text-[#4F46E5]',
  },
  'mt-class68-talent': {
    theme: 'language',
    glow: 'rgba(236, 72, 153, 0.16)',
    accentText: 'text-[#DB2777]',
  },
};

function getModelCardVisual(modelId: string, track: ExamTrackId) {
  if (MODEL_CARD_VISUALS[modelId]) return MODEL_CARD_VISUALS[modelId];
  if (track === 'admission') return MODEL_CARD_VISUALS['mt-admission-buet-du'];
  if (track === 'hsc') return MODEL_CARD_VISUALS['mt-hsc-science-final'];
  if (track === 'class68') return MODEL_CARD_VISUALS['mt-class68-talent'];
  return MODEL_CARD_VISUALS['mt-ssc-science-full'];
}

type HubTab = 'overview' | 'custom' | 'bank' | 'leaderboard';

interface ActiveSession {
  config: CustomExamConfig;
  questions: ExamQuestion[];
}

interface CompletedSession {
  config: CustomExamConfig;
  grade: ExamGradeResult;
  flaggedIds: string[];
  savedToAccount: boolean;
}

export function ExamHubPageInner() {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const initialTrackParam = searchParams.get('track');
  const initialTrack: ExamTrackId | 'all' =
    initialTrackParam === 'class68' ||
    initialTrackParam === 'ssc' ||
    initialTrackParam === 'hsc' ||
    initialTrackParam === 'admission'
      ? initialTrackParam
      : 'all';

  const initialTabParam = searchParams.get('tab');
  const initialTab: HubTab =
    initialTabParam === 'custom' ||
    initialTabParam === 'bank' ||
    initialTabParam === 'leaderboard'
      ? initialTabParam
      : 'overview';

  const [lang, setLang] = useState<'bn' | 'en'>(() => (typeof window !== 'undefined' && window.localStorage.getItem('mentorium-lang') === 'en' ? 'en' : 'bn'));
  const [activeTab, setActiveTab] = useState<HubTab>(initialTab);
  const [trackFilter, setTrackFilter] = useState<ExamTrackId | 'all'>(initialTrack);
  const [leaderboardTrack, setLeaderboardTrack] = useState<ExamTrackId | 'all'>('all');

  // Learner auth & profile state
  const [profile, setProfile] = useState<PublicExamProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(
    searchParams.get('auth') === 'login' || searchParams.get('auth') === 'register',
  );
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>(
    searchParams.get('auth') === 'register' ? 'register' : 'login',
  );

  // Guest fallback bookmarks & mistakes (in-memory for current session before sign-in)
  const [guestBookmarks, setGuestBookmarks] = useState<string[]>([]);
  const [guestMistakes, setGuestMistakes] = useState<string[]>([]);

  // Custom Mock Builder state
  const [customTrack, setCustomTrack] = useState<ExamTrackId | 'all'>(
    initialTrack === 'all' ? 'ssc' : initialTrack,
  );
  const [customSubjects, setCustomSubjects] = useState<ExamSubjectId[]>([]);
  const [customChapter, setCustomChapter] = useState<string>('all');
  const [customDifficulty, setCustomDifficulty] = useState<ExamDifficulty | 'all'>('all');
  const [customCount, setCustomCount] = useState<number>(10);
  const [customTimeMode, setCustomTimeMode] = useState<'standard' | 'rapid' | 'relaxed' | 'untimed'>('standard');
  const [customNegative, setCustomNegative] = useState<NegativeMarkingScheme>(0.25);

  // Active exam runner / result view state
  const [activeSession, setActiveSession] = useState<ActiveSession | null>(null);
  const [completedSession, setCompletedSession] = useState<CompletedSession | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const isBn = lang === 'bn';

  // Restore profile if an in-memory token already exists (SPA navigation back to /exam)
  useEffect(() => {
    document.title = isBn
      ? 'মেন্টরিয়াম পরীক্ষা ও প্রস্তুতি হাব | Mentorium Exam Hub'
      : 'Mentorium Exam & Preparation Hub | SSC, HSC & Admission';
  }, [isBn]);

  useEffect(() => {
    if (getExamAuthToken() && !profile) {
      fetchExamProfile()
        .then((res) => setProfile(res.profile))
        .catch(() => setExamAuthToken(null));
    }
  }, [profile]);

  const { data: lbData, isLoading: lbLoading } = useQuery({
    queryKey: ['exam-hub-leaderboard', leaderboardTrack],
    queryFn: () => fetchExamLeaderboard(leaderboardTrack),
    staleTime: 10_000,
  });

  const bookmarkedIds = useMemo(
    () => new Set(profile ? profile.bookmarkedQuestionIds : guestBookmarks),
    [profile, guestBookmarks],
  );
  const mistakeIds = useMemo(
    () => (profile ? profile.mistakeQuestionIds : guestMistakes),
    [profile, guestMistakes],
  );

  // Matching pool for Custom Mock Builder
  const customChapters = useMemo(
    () => getChaptersForFilter(customTrack, customSubjects),
    [customTrack, customSubjects],
  );
  const customPool = useMemo(
    () =>
      filterExamQuestions({
        track: customTrack,
        subjectIds: customSubjects,
        chapterEn: customChapter,
        difficulty: customDifficulty,
      }),
    [customTrack, customSubjects, customChapter, customDifficulty],
  );

  const computedCustomMinutes = useMemo(() => {
    const qCount = Math.min(customCount, customPool.length);
    if (customTimeMode === 'untimed') return 0;
    if (customTimeMode === 'rapid') return Math.max(3, Math.ceil((qCount * 40) / 60));
    if (customTimeMode === 'relaxed') return Math.max(5, Math.ceil(qCount * 1.5));
    return Math.max(4, qCount);
  }, [customCount, customPool.length, customTimeMode]);

  const filteredModels = useMemo(() => {
    if (trackFilter === 'all') return CURATED_MODEL_TESTS;
    return CURATED_MODEL_TESTS.filter((m) => m.track === trackFilter);
  }, [trackFilter]);

  const handleToggleBookmark = async (questionId: string) => {
    if (profile) {
      try {
        const res = await toggleExamBookmarkApi(questionId);
        setProfile((prev) =>
          prev ? { ...prev, bookmarkedQuestionIds: res.bookmarkedQuestionIds } : prev,
        );
      } catch {
        // Ignore transient network errors gracefully
      }
      return;
    }
    setGuestBookmarks((prev) =>
      prev.includes(questionId)
        ? prev.filter((id) => id !== questionId)
        : [...prev, questionId],
    );
  };

  const startExamSession = (config: CustomExamConfig, explicitQuestions?: ExamQuestion[]) => {
    const qs =
      explicitQuestions && explicitQuestions.length > 0
        ? explicitQuestions
        : buildExamSessionQuestions(config, { mistakeIds });
    if (qs.length === 0) {
      setStatusNotice(
        isBn
          ? 'এই ফিল্টারে পর্যাপ্ত প্রশ্ন পাওয়া যায়নি। অন্য বিষয় বা অধ্যায় নির্বাচন করুন।'
          : 'No questions matched this configuration. Please widen your filter.',
      );
      return;
    }
    setStatusNotice(null);
    setCompletedSession(null);
    setActiveSession({ config: { ...config, questionCount: qs.length }, questions: qs });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExamSubmit = async (payload: {
    answers: Record<string, number>;
    flaggedIds: string[];
    durationSeconds: number;
  }) => {
    if (!activeSession) return;
    const { config, questions } = activeSession;
    const questionIds = questions.map((q) => q.id);

    if (profile && getExamAuthToken()) {
      try {
        const res = await submitExamAttemptApi({
          mode: config.mode,
          modelTestId: config.modelTestId,
          titleBn: config.titleBn,
          titleEn: config.titleEn,
          track: config.track,
          negativeMarking: config.negativeMarking,
          questionIds,
          answers: payload.answers,
          durationSeconds: payload.durationSeconds,
        });
        setProfile(res.profile);
        setActiveSession(null);
        setCompletedSession({
          config,
          grade: res.grade,
          flaggedIds: payload.flaggedIds,
          savedToAccount: true,
        });
        queryClient.invalidateQueries({ queryKey: ['exam-hub-leaderboard'] });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      } catch {
        // Fall through to local grading if session expired mid-exam
      }
    }

    const grade = gradeExamSubmission({
      questionIds,
      answers: payload.answers,
      negativeMarking: config.negativeMarking,
      durationSeconds: payload.durationSeconds,
    });
    setGuestMistakes((prev) => {
      const set = new Set(prev);
      for (const rev of grade.reviews) {
        if (rev.status === 'wrong') set.add(rev.questionId);
        else if (rev.status === 'correct') set.delete(rev.questionId);
      }
      return Array.from(set);
    });
    setActiveSession(null);
    setCompletedSession({
      config,
      grade,
      flaggedIds: payload.flaggedIds,
      savedToAccount: false,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleReviewPastAttempt = (att: ExamAttemptRecord) => {
    const grade = gradeExamSubmission({
      questionIds: att.questionIds,
      answers: att.answers,
      negativeMarking: att.negativeMarking,
      durationSeconds: att.durationSeconds,
    });
    setCompletedSession({
      config: {
        mode: att.mode,
        modelTestId: att.modelTestId,
        titleBn: att.titleBn,
        titleEn: att.titleEn,
        track: att.track,
        subjectIds: [],
        difficulty: 'all',
        questionCount: att.totalQuestions,
        durationMinutes: Math.max(1, Math.round(att.durationSeconds / 60)),
        negativeMarking: att.negativeMarking,
      },
      grade,
      flaggedIds: [],
      savedToAccount: true,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSignOut = () => {
    setExamAuthToken(null);
    setProfile(null);
  };

  const handleSwitchTargetTrack = async (nextTrack: ExamTrackId) => {
    setTrackFilter(nextTrack);
    setCustomTrack(nextTrack);
    if (profile) {
      try {
        const res = await updateExamProfile({ targetTrack: nextTrack });
        setProfile(res.profile);
      } catch {
        // Ignore gracefully
      }
    }
  };

  const toggleCustomSubject = (subId: ExamSubjectId) => {
    setCustomChapter('all');
    setCustomSubjects((prev) =>
      prev.includes(subId) ? prev.filter((id) => id !== subId) : [...prev, subId],
    );
  };

  return (
    <div
      className="min-h-screen bg-[#FFFDF8] text-[#111827]"
      style={{ fontFamily: "'Plus Jakarta Sans', 'Hind Siliguri', sans-serif" }}
    >
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-[#111827]/10 bg-[#FFFDF8]/95 backdrop-blur-md">
        <div className="mx-auto flex h-[64px] max-w-7xl items-center justify-between gap-2 px-3 sm:h-[68px] sm:gap-4 sm:px-6 lg:px-8">
          {/* Zone 1: Brand Wordmark + Return to Mentorium */}
          <div className="flex min-w-0 shrink items-center gap-2 sm:shrink-0 sm:gap-3">
            <Link
              to="/"
              aria-label={isBn ? 'মেন্টরিয়াম হোম পেজে ফিরুন' : 'Back to Mentorium Home'}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#111827]/12 bg-white text-[#374151] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827] sm:h-9 sm:w-9"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={() => {
                setActiveSession(null);
                setCompletedSession(null);
                setActiveTab('overview');
              }}
              className="flex min-w-0 items-center gap-2 whitespace-nowrap text-left"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#111827] text-white">
                <GraduationCap className="h-4 w-4 text-[#FF7A59]" />
              </span>
              <span
                className="truncate text-sm font-extrabold tracking-tight text-[#111827] sm:text-lg"
                style={{ fontFamily: "'Bricolage Grotesque', 'Hind Siliguri', sans-serif" }}
              >
                <span className="sm:hidden">{isBn ? 'মেন্টরিয়াম' : 'Exam Hub'}</span>
                <span className="hidden sm:inline">
                  {isBn ? 'মেন্টরিয়াম পরীক্ষা হাব' : 'Mentorium Exam Hub'}
                </span>
              </span>
            </button>
          </div>

          {/* Zone 2: 4 Clean Navigation Tabs (hidden during live timed exam to keep focus) */}
          {!activeSession && (
            <nav
              aria-label="Exam Hub Navigation"
              className="hidden items-center gap-6 md:flex"
            >
              {(
                [
                  ['overview', isBn ? 'মডেল টেস্ট' : 'Model Tests'],
                  ['custom', isBn ? 'কাস্টম মক' : 'Custom Mock'],
                  ['bank', isBn ? 'প্রশ্নব্যাংক' : 'Question Bank'],
                  ['leaderboard', isBn ? 'মেধাতালিকা' : 'Leaderboard'],
                ] as const
              ).map(([tabKey, label]) => {
                const active = !completedSession && activeTab === tabKey;
                return (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => {
                      setCompletedSession(null);
                      setActiveTab(tabKey);
                    }}
                    className={`whitespace-nowrap border-b-2 py-5 text-sm font-bold transition-colors ${
                      active
                        ? 'border-[#FF5A36] text-[#111827]'
                        : 'border-transparent text-[#4B5563] hover:text-[#111827]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </nav>
          )}

          {/* Zone 3: Language Switch + Learner Account Action */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <div
              role="group"
              aria-label="Language"
              className="inline-flex rounded-full border border-[#111827]/12 bg-white p-0.5 text-[11px] font-bold sm:text-xs"
            >
              {(['bn', 'en'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => { setLang(code); window.localStorage.setItem('mentorium-lang', code); }}
                  className={`rounded-full px-2 py-1 transition-colors sm:px-2.5 ${
                    lang === code
                      ? 'bg-[#111827] text-white'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  {code === 'bn' ? 'বাংলা' : 'EN'}
                </button>
              ))}
            </div>

            {profile ? (
              <div className="flex items-center gap-2">
                <div className="hidden text-right sm:block">
                  <div className="max-w-[140px] truncate text-xs font-extrabold text-[#111827]">
                    {profile.fullName}
                  </div>
                  <div className="font-mono text-[11px] font-semibold text-[#6B7280] tabular-nums">
                    {profile.totalXp} XP · {profile.league}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  aria-label={isBn ? 'লগআউট করুন' : 'Sign out'}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#111827]/15 bg-white px-2.5 py-2 text-xs font-bold text-[#374151] transition-colors hover:bg-[#F3F4F6] whitespace-nowrap sm:px-3"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{isBn ? 'লগআউট' : 'Sign Out'}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthModalMode('login');
                  setAuthModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#111827] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1F2937] whitespace-nowrap sm:px-4 sm:text-sm"
              >
                <LogIn className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                <span className="sm:hidden">{isBn ? 'লগইন' : 'Sign In'}</span>
                <span className="hidden sm:inline">
                  {isBn ? 'লগইন / একাউন্ট' : 'Sign In'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Tab Strip (hidden during active exam) */}
        {!activeSession && (
          <div className="flex items-center gap-1 overflow-x-auto border-t border-[#111827]/8 bg-white px-4 py-2 md:hidden">
            {(
              [
                ['overview', isBn ? 'মডেল টেস্ট' : 'Models'],
                ['custom', isBn ? 'কাস্টম মক' : 'Custom'],
                ['bank', isBn ? 'প্রশ্নব্যাংক' : 'Bank'],
                ['leaderboard', isBn ? 'মেধাতালিকা' : 'Ranks'],
              ] as const
            ).map(([tabKey, label]) => {
              const active = !completedSession && activeTab === tabKey;
              return (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => {
                    setCompletedSession(null);
                    setActiveTab(tabKey);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#111827] text-white'
                      : 'text-[#4B5563] hover:bg-[#F3F4F6]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* Route between Live Exam Runner, Result Analytics, or Hub Workspace */}
      {activeSession ? (
        <ExamRunnerView
          lang={lang}
          config={activeSession.config}
          questions={activeSession.questions}
          bookmarkedIds={bookmarkedIds}
          onToggleBookmark={handleToggleBookmark}
          onExit={() => setActiveSession(null)}
          onSubmit={handleExamSubmit}
        />
      ) : completedSession ? (
        <ExamResultView
          lang={lang}
          config={completedSession.config}
          grade={completedSession.grade}
          flaggedIds={completedSession.flaggedIds}
          bookmarkedIds={bookmarkedIds}
          isSignedIn={Boolean(profile)}
          savedToAccount={completedSession.savedToAccount}
          onToggleBookmark={handleToggleBookmark}
          onRetakeMistakes={(wrongQs) =>
            startExamSession(
              {
                mode: 'mistakes',
                titleBn: 'ভুলের খাতা রি-টেস্ট',
                titleEn: 'Missed Questions Retest',
                track: completedSession.config.track,
                subjectIds: [],
                difficulty: 'all',
                questionCount: wrongQs.length,
                durationMinutes: Math.max(3, wrongQs.length),
                negativeMarking: 0,
              },
              wrongQs,
            )
          }
          onRetakeSameExam={() => startExamSession(completedSession.config)}
          onRequestAuth={() => {
            setAuthModalMode('register');
            setAuthModalOpen(true);
          }}
          onBackToHub={() => setCompletedSession(null)}
        />
      ) : (
        <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
          {statusNotice && (
            <div className="mb-5 rounded-xl border border-[#D97706]/30 bg-[#FFFBEB] px-4 py-3 text-sm font-semibold text-[#92400E]">
              {statusNotice}
            </div>
          )}

          {/* Top Learner Progress & Readiness Strip */}
          <section className="mb-7 rounded-2xl border border-[#111827]/10 bg-white p-5 sm:p-6">
            <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
              <div className="max-w-2xl">
                <p className="text-xs font-bold text-[#FF5A36]">
                  {isBn
                    ? 'মেন্টরিয়াম সিরিয়াস এক্সাম ও প্রস্তুতি প্ল্যাটফর্ম'
                    : 'Mentorium Serious Exam & Preparation Platform'}
                  {' · '}
                  {EXAM_QUESTION_BANK.length}
                  {isBn ? '+ অনুশীলনী প্রশ্ন (শিক্ষক-যাচাইকৃত বোর্ড প্রশ্ন শীঘ্রই)' : '+ Practice Qs (teacher-verified board Qs coming)'}
                </p>
                <h1
                  className="mt-1.5 text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl"
                  style={{
                    fontFamily: "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
                    textWrap: 'balance',
                  }}
                >
                  {profile
                    ? isBn
                      ? `স্বাগতম, ${profile.fullName} — আজকের প্রস্তুতি শুরু করো`
                      : `Welcome back, ${profile.fullName} — Ready to test yourself?`
                    : isBn
                      ? 'প্রতিদিন নিয়মিত মক টেস্ট দিয়ে বোর্ড ও ভর্তি প্রস্তুতি নিখুঁত করো'
                      : 'Build Exam Mastery with Timed Model Tests & Chapter Drills'}
                </h1>
              </div>

              {profile ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-[#111827]/8 bg-[#FFFDF8] px-4 py-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6B7280]">
                      <Flame className="h-3.5 w-3.5 text-[#FF5A36]" />
                      <span>{isBn ? 'স্ট্রিক' : 'Streak'}</span>
                    </div>
                    <div className="mt-1 font-mono text-xl font-extrabold text-[#111827] tabular-nums">
                      {profile.streakDays} {isBn ? 'দিন' : 'd'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#111827]/8 bg-[#FFFDF8] px-4 py-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6B7280]">
                      <Award className="h-3.5 w-3.5 text-[#4F46E5]" />
                      <span>{profile.league}</span>
                    </div>
                    <div className="mt-1 font-mono text-xl font-extrabold text-[#4F46E5] tabular-nums">
                      {profile.totalXp} XP
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#111827]/8 bg-[#FFFDF8] px-4 py-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6B7280]">
                      <Target className="h-3.5 w-3.5 text-[#059669]" />
                      <span>{isBn ? 'সঠিকতা' : 'Accuracy'}</span>
                    </div>
                    <div className="mt-1 font-mono text-xl font-extrabold text-[#059669] tabular-nums">
                      {profile.avgAccuracy}%
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#111827]/8 bg-[#FFFDF8] px-4 py-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6B7280]">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#111827]" />
                      <span>{isBn ? 'পরীক্ষা' : 'Exams'}</span>
                    </div>
                    <div className="mt-1 font-mono text-xl font-extrabold text-[#111827] tabular-nums">
                      {profile.examsCompleted}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthModalMode('register');
                      setAuthModalOpen(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#FF5A36] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#E84723] whitespace-nowrap"
                  >
                    <span>{isBn ? 'ফ্রি একাউন্ট খুলুন' : 'Create Free Account'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('custom')}
                    className="inline-flex items-center gap-2 rounded-xl border border-[#111827]/15 bg-white px-4 py-3 text-sm font-bold text-[#111827] transition-colors hover:bg-[#F3F4F6] whitespace-nowrap"
                  >
                    <SlidersHorizontal className="h-4 w-4 text-[#4F46E5]" />
                    <span>{isBn ? 'কাস্টম মক বানান' : 'Build Custom Mock'}</span>
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* ==================== TAB 1: OVERVIEW & MODEL TESTS ==================== */}
          {activeTab === 'overview' && (
            <div className="space-y-8">
              {/* Academic Track Filter Bar */}
              <section>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2
                      className="text-xl font-extrabold text-[#111827]"
                      style={{ fontFamily: "'Bricolage Grotesque', 'Hind Siliguri', sans-serif" }}
                    >
                      {isBn ? 'ক্যাটাগরি অনুযায়ী লাইভ মডেল টেস্ট' : 'Curated Model Tests by Track'}
                    </h2>
                    <p className="text-xs text-[#6B7280]">
                      {isBn
                        ? 'বোর্ড ও ভর্তি পরীক্ষার ধাঁচে সময় এবং নেগেটিভ মার্কিংসহ অনুশীলনী মডেল টেস্ট দিন'
                        : 'Timed practice simulations in board & admission style, with instant diagnostic review'}
                    </p>
                  </div>

                  <div
                    role="tablist"
                    aria-label={isBn ? 'ক্যাটাগরি নির্বাচন' : 'Select exam track'}
                    className="inline-flex max-w-full flex-nowrap gap-1 overflow-x-auto rounded-xl bg-[#F3F4F6] p-1 text-xs font-bold"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={trackFilter === 'all'}
                      onClick={() => setTrackFilter('all')}
                      className={`rounded-lg px-3 py-1.5 transition-colors whitespace-nowrap ${
                        trackFilter === 'all'
                          ? 'bg-white text-[#111827] shadow-xs'
                          : 'text-[#4B5563] hover:text-[#111827]'
                      }`}
                    >
                      {isBn ? 'সব ক্যাটাগরি' : 'All Tracks'}
                    </button>
                    {EXAM_TRACKS.map((tr) => (
                      <button
                        key={tr.id}
                        type="button"
                        role="tab"
                        aria-selected={trackFilter === tr.id}
                        onClick={() => handleSwitchTargetTrack(tr.id)}
                        className={`rounded-lg px-3 py-1.5 transition-colors whitespace-nowrap ${
                          trackFilter === tr.id
                            ? 'bg-white text-[#111827] shadow-xs'
                            : 'text-[#4B5563] hover:text-[#111827]'
                        }`}
                      >
                        {isBn ? tr.shortBn : tr.shortEn}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Model Test Grid with Relatable 3D Animated Covers */}
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {filteredModels.map((model) => {
                    const trMeta = EXAM_TRACK_MAP[model.track];
                    const visual = getModelCardVisual(model.id, model.track);
                    return (
                      <TiltCard3D key={model.id} glowColor={visual.glow} maxTilt={5}>
                        <article className="flex h-full flex-col justify-between overflow-hidden rounded-[1.75rem] border border-[#111827]/[0.08] bg-white shadow-[0_16px_38px_-26px_rgba(17,24,39,0.22)] transition-shadow hover:shadow-[0_22px_50px_-24px_rgba(17,24,39,0.28)]">
                          <div>
                            <CourseCardDiorama
                              theme={visual.theme}
                              lang={lang}
                              courseName={isBn ? model.titleBn : model.titleEn}
                            />
                            <div className="p-5">
                              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                                <span className={visual.accentText}>
                                  {isBn ? trMeta.labelBn : trMeta.labelEn} ·{' '}
                                  {isBn ? model.examTypeLabelBn : model.examTypeLabelEn}
                                </span>
                                <span
                                  className={`shrink-0 font-bold text-[#111827] ${
                                    model.negativeMarking > 0 ? 'font-mono tabular-nums' : ''
                                  }`}
                                >
                                  {model.negativeMarking > 0
                                    ? `-${model.negativeMarking}`
                                    : isBn
                                      ? 'নেগেটিভ নেই'
                                      : 'No Neg'}
                                </span>
                              </div>

                              <h3
                                className="mt-2 text-lg font-extrabold leading-snug text-[#111827]"
                                style={{
                                  fontFamily: "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
                                }}
                              >
                                {isBn ? model.titleBn : model.titleEn}
                              </h3>
                              <p className="mt-1.5 text-xs leading-relaxed text-[#4B5563]">
                                {isBn ? model.subtitleBn : model.subtitleEn}
                              </p>
                            </div>
                          </div>

                          <div className="border-t border-[#111827]/[0.06] bg-[#FAFAFC]/75 px-5 py-4">
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs font-semibold text-[#4B5563] tabular-nums">
                              <span className="inline-flex items-center gap-1.5">
                                <BookOpen className="h-3.5 w-3.5 text-[#4F46E5]" />
                                {model.questionCount} {isBn ? 'টি প্রশ্ন' : 'Questions'}
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <Clock className="h-3.5 w-3.5 text-[#FF5A36]" />
                                {model.durationMinutes} {isBn ? 'মিনিট' : 'min'}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => startExamSession(buildConfigFromModelTest(model))}
                              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#111827] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#FF5A36]"
                            >
                              <Play className="h-4 w-4" />
                              <span>{isBn ? 'পরীক্ষা শুরু করুন' : 'Start Model Test'}</span>
                            </button>
                          </div>
                        </article>
                      </TiltCard3D>
                    );
                  })}
                </div>
              </section>

              {/* Actionable Quick Preparation Modes + Recent History Split */}
              <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Left: Mistake Notebook + Custom Mock Shortcuts with Compact 3D Animated Covers */}
                <div className="space-y-5 lg:col-span-5">
                  <TiltCard3D glowColor="rgba(99, 102, 241, 0.16)" maxTilt={4}>
                    <div className="overflow-hidden rounded-[1.5rem] border border-[#111827]/[0.08] bg-white shadow-[0_14px_34px_-24px_rgba(17,24,39,0.2)]">
                      <CourseCardDiorama
                        theme="ict"
                        size="compact"
                        lang={lang}
                        courseName={
                          isBn ? 'নিজের মতো কাস্টম পরীক্ষা তৈরি করুন' : 'Build Your Own Custom Mock'
                        }
                      />
                      <div className="p-5">
                        <h3 className="text-base font-extrabold text-[#111827]">
                          {isBn ? 'নিজের মতো কাস্টম পরীক্ষা তৈরি করুন' : 'Build Your Own Custom Mock'}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-[#4B5563]">
                          {isBn
                            ? 'নির্দিষ্ট বিষয়, অধ্যায়, কঠিনতার মাত্রা, প্রশ্ন সংখ্যা ও -০.২৫ নেগেটিভ মার্কিং বেছে নিয়ে তাৎক্ষণিক পরীক্ষা দিন।'
                            : 'Pick exact subjects, chapters, difficulty, time limit, and -0.25 negative marking for laser-focused drills.'}
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveTab('custom')}
                          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#FF5A36] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#E84723]"
                        >
                          <SlidersHorizontal className="h-4 w-4" />
                          <span>{isBn ? 'কাস্টম মক বিল্ডার খুলুন' : 'Open Custom Mock Builder'}</span>
                        </button>
                      </div>
                    </div>
                  </TiltCard3D>

                  <TiltCard3D glowColor="rgba(16, 185, 129, 0.16)" maxTilt={4}>
                    <div className="overflow-hidden rounded-[1.5rem] border border-[#111827]/[0.08] bg-white shadow-[0_14px_34px_-24px_rgba(17,24,39,0.2)]">
                      <CourseCardDiorama
                        theme="exam"
                        size="compact"
                        lang={lang}
                        courseName={isBn ? 'ভুলের খাতা ও বুকমার্ক' : 'Mistake Notebook & Saved'}
                      />
                      <div className="p-5">
                        <div className="flex items-center justify-between">
                          <h3 className="text-base font-extrabold text-[#111827]">
                            {isBn ? 'ভুলের খাতা ও বুকমার্ক' : 'Mistake Notebook & Saved'}
                          </h3>
                          <span className="font-mono text-xs font-bold text-[#B91C1C] tabular-nums">
                            {mistakeIds.length} {isBn ? 'টি ভুল' : 'mistakes'}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#4B5563]">
                          {isBn
                            ? 'আগের পরীক্ষায় যেসব প্রশ্ন ভুল হয়েছে, সেগুলো একসাথে রি-টেস্ট করে দুর্বলতা দূর করুন।'
                            : 'Every missed question is logged automatically so you can re-test mistakes until mastered.'}
                        </p>
                        <div className="mt-4 flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            disabled={mistakeIds.length === 0}
                            onClick={() =>
                              startExamSession({
                                mode: 'mistakes',
                                titleBn: 'ভুলের খাতা চ্যালেঞ্জ',
                                titleEn: 'Mistake Notebook Challenge',
                                track: 'all',
                                subjectIds: [],
                                difficulty: 'all',
                                questionCount: Math.min(20, mistakeIds.length),
                                durationMinutes: Math.max(4, mistakeIds.length),
                                negativeMarking: 0,
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#111827] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#1F2937] disabled:opacity-40"
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>{isBn ? 'ভুলগুলো পরীক্ষা দিন' : 'Retest Mistakes'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('bank')}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#111827]/15 px-4 py-2.5 text-xs font-bold text-[#374151] transition-colors hover:bg-[#F3F4F6]"
                          >
                            <BookOpen className="h-3.5 w-3.5" />
                            <span>{isBn ? 'প্রশ্নব্যাংক দেখুন' : 'Browse Question Bank'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </TiltCard3D>
                </div>

                {/* Right: Recent Exam History & Subject Mastery */}
                <div className="rounded-2xl border border-[#111827]/10 bg-white p-5 lg:col-span-7">
                  <div className="mb-4 flex items-center justify-between">
                    <h3 className="inline-flex items-center gap-2 text-base font-extrabold text-[#111827]">
                      <History className="h-4 w-4 text-[#4F46E5]" />
                      <span>{isBn ? 'সাম্প্রতিক পরীক্ষার ইতিহাস' : 'Recent Exam History'}</span>
                    </h3>
                    {profile && (
                      <span className="font-mono text-xs text-[#6B7280] tabular-nums">
                        {profile.totalQuestionsSolved}{' '}
                        {isBn ? 'টি প্রশ্ন সমাধান' : 'Qs solved'}
                      </span>
                    )}
                  </div>

                  {!profile ? (
                    <div className="rounded-xl border border-dashed border-[#111827]/15 bg-[#FFFDF8] p-6 text-center">
                      <UserCheck className="mx-auto h-7 w-7 text-[#6B7280]" />
                      <p className="mt-2 text-sm font-bold text-[#111827]">
                        {isBn
                          ? 'লগইন করলে আপনার প্রতিটি পরীক্ষার রেকর্ড ও বিষয়ভিত্তিক বিশ্লেষণ এখানে থাকবে'
                          : 'Sign in to track every exam attempt and subject mastery chart'}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthModalMode('login');
                          setAuthModalOpen(true);
                        }}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#111827] px-4 py-2 text-xs font-bold text-white hover:bg-[#1F2937]"
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        <span>{isBn ? 'এখনই লগইন করুন' : 'Sign In Now'}</span>
                      </button>
                    </div>
                  ) : profile.recentAttempts.length === 0 ? (
                    <p className="py-6 text-center text-sm text-[#6B7280]">
                      {isBn
                        ? 'আপনি এখনো কোনো পরীক্ষা দেননি। উপরের যেকোনো মডেল টেস্ট দিয়ে শুরু করুন!'
                        : 'No completed exams yet. Launch any model test above to get started!'}
                    </p>
                  ) : (
                    <div className="divide-y divide-[#111827]/8">
                      {profile.recentAttempts.slice(0, 6).map((att) => (
                        <div
                          key={att.attemptId}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-sm font-bold text-[#111827]">
                              {isBn ? att.titleBn : att.titleEn}
                            </div>
                            <div className="mt-0.5 text-xs text-[#6B7280] tabular-nums">
                              {new Date(att.submittedAt).toLocaleDateString(
                                isBn ? 'bn-BD' : 'en-US',
                                { month: 'short', day: 'numeric' },
                              )}{' '}
                              · {formatExamTimer(att.durationSeconds)} ·{' '}
                              {isBn
                                ? `সঠিক ${att.correctCount}/${att.totalQuestions}`
                                : `Correct ${att.correctCount}/${att.totalQuestions}`}
                            </div>
                          </div>

                          <div className="flex items-center gap-4">
                            <div className="text-right font-mono tabular-nums">
                              <div className="text-sm font-extrabold text-[#047857]">
                                {att.netScore}/{att.maxScore}
                              </div>
                              <div className="text-[11px] font-semibold text-[#6B7280]">
                                {att.accuracy}% · +{att.xpEarned} XP
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleReviewPastAttempt(att)}
                              className="rounded-lg border border-[#111827]/15 px-3 py-1.5 text-xs font-bold text-[#111827] transition-colors hover:bg-[#F3F4F6] whitespace-nowrap"
                            >
                              {isBn ? 'ব্যাখ্যা দেখুন' : 'Review'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Subject Mastery Bars for signed-in learners */}
                  {profile && profile.subjectMastery.length > 0 && (
                    <div className="mt-5 border-t border-[#111827]/10 pt-4">
                      <h4 className="mb-3 text-xs font-extrabold text-[#4B5563]">
                        {isBn ? 'বিষয়ভিত্তিক সামগ্রিক দক্ষতা' : 'Overall Subject Mastery'}
                      </h4>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {profile.subjectMastery.slice(0, 6).map((s) => {
                          const meta = EXAM_SUBJECT_MAP[s.subjectId];
                          return (
                            <div key={s.subjectId} className="space-y-1">
                              <div className="flex items-center justify-between text-xs font-bold">
                                <span className="text-[#111827]">
                                  {isBn ? meta.labelBn : meta.labelEn}
                                </span>
                                <span className="font-mono tabular-nums text-[#047857]">
                                  {s.accuracy}% ({s.correct}/{s.total})
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
                                <div
                                  className="h-full rounded-full bg-[#059669]"
                                  style={{ width: `${Math.max(4, s.accuracy)}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* ==================== TAB 2: CUSTOM MOCK TEST BUILDER ==================== */}
          {activeTab === 'custom' && (
            <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-6 rounded-2xl border border-[#111827]/10 bg-white p-6 lg:col-span-8">
                <div>
                  <h2
                    className="text-xl font-extrabold text-[#111827]"
                    style={{ fontFamily: "'Bricolage Grotesque', 'Hind Siliguri', sans-serif" }}
                  >
                    {isBn ? 'কাস্টম মক টেস্ট কনফিগারেশন' : 'Custom Mock Test Builder'}
                  </h2>
                  <p className="mt-1 text-xs text-[#6B7280]">
                    {isBn
                      ? 'ঠিক চর্চা স্টাইলে নিজের সিলেবাস, অধ্যায়, সময় ও নেগেটিভ মার্কিং নির্ধারণ করে আনলিমিটেড পরীক্ষা দিন।'
                      : 'Configure your exact track, subjects, chapters, timer pace, and negative marking rules.'}
                  </p>
                </div>

                {/* 1. Select Track */}
                <div>
                  <label className="mb-2 block text-xs font-extrabold text-[#374151]">
                    {isBn ? '১. শ্রেণি বা ভর্তি ক্যাটাগরি' : '1. Select Academic Track'}
                  </label>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomTrack('all');
                        setCustomChapter('all');
                      }}
                      className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                        customTrack === 'all'
                          ? 'border-[#111827] bg-[#111827] text-white'
                          : 'border-[#111827]/12 bg-[#FFFDF8] text-[#374151] hover:border-[#111827]/35'
                      }`}
                    >
                      {isBn ? 'সবগুলো' : 'All'}
                    </button>
                    {EXAM_TRACKS.map((tr) => (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => {
                          setCustomTrack(tr.id);
                          setCustomChapter('all');
                        }}
                        className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                          customTrack === tr.id
                            ? 'border-[#111827] bg-[#111827] text-white'
                            : 'border-[#111827]/12 bg-[#FFFDF8] text-[#374151] hover:border-[#111827]/35'
                        }`}
                      >
                        {isBn ? tr.shortBn : tr.shortEn}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Select Subjects (multi-select) */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <label className="text-xs font-extrabold text-[#374151]">
                      {isBn
                        ? '২. বিষয় নির্বাচন করুন (একাধিক নির্বাচন করা যাবে)'
                        : '2. Select Subjects (Multi-select; empty = all)'}
                    </label>
                    {customSubjects.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomSubjects([]);
                          setCustomChapter('all');
                        }}
                        className="text-xs font-bold text-[#FF5A36] hover:underline"
                      >
                        {isBn ? 'রিসেট করুন' : 'Clear'}
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {EXAM_SUBJECTS.map((sub) => {
                      const active = customSubjects.includes(sub.id);
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleCustomSubject(sub.id)}
                          className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                            active
                              ? 'border-[#4F46E5] bg-[#EEF2FF] text-[#4338CA]'
                              : 'border-[#111827]/12 bg-[#FFFDF8] text-[#374151] hover:border-[#111827]/35'
                          }`}
                        >
                          {isBn ? sub.labelBn : sub.labelEn}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Chapter & Difficulty */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="custom-chapter-select"
                      className="mb-2 block text-xs font-extrabold text-[#374151]"
                    >
                      {isBn ? '৩. নির্দিষ্ট অধ্যায় (ঐচ্ছিক)' : '3. Chapter Focus (Optional)'}
                    </label>
                    <select
                      id="custom-chapter-select"
                      value={customChapter}
                      onChange={(e) => setCustomChapter(e.target.value)}
                      className="w-full rounded-xl border border-[#111827]/15 bg-[#FFFDF8] px-3.5 py-2.5 text-sm font-medium text-[#111827] outline-none focus:border-[#FF5A36]"
                    >
                      <option value="all">{isBn ? 'সব অধ্যায়' : 'All Chapters'}</option>
                      {customChapters.map((ch) => (
                        <option key={ch.chapterEn} value={ch.chapterEn}>
                          {isBn ? `${ch.chapterBn} (${ch.count})` : `${ch.chapterEn} (${ch.count})`}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-2 block text-xs font-extrabold text-[#374151]">
                      {isBn ? '৪. প্রশ্নের মান (Difficulty)' : '4. Difficulty Level'}
                    </label>
                    <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-[#F3F4F6] p-1 text-xs font-bold">
                      {(['all', 'easy', 'medium', 'hard'] as const).map((diff) => (
                        <button
                          key={diff}
                          type="button"
                          onClick={() => setCustomDifficulty(diff)}
                          className={`rounded-lg py-2 transition-colors ${
                            customDifficulty === diff
                              ? 'bg-white text-[#111827] shadow-xs'
                              : 'text-[#4B5563] hover:text-[#111827]'
                          }`}
                        >
                          {diff === 'all'
                            ? isBn
                              ? 'মিশ্র'
                              : 'Mix'
                            : diff === 'easy'
                              ? isBn
                                ? 'সহজ'
                                : 'Easy'
                              : diff === 'medium'
                                ? isBn
                                  ? 'মাঝারি'
                                  : 'Med'
                                : isBn
                                  ? 'কঠিন'
                                  : 'Hard'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* 5. Question Count, Timer & Negative Marking */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-2 block text-xs font-extrabold text-[#374151]">
                      {isBn ? '৫. প্রশ্ন সংখ্যা' : '5. Questions'}
                    </label>
                    <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-[#F3F4F6] p-1 text-xs font-bold">
                      {[5, 10, 15, 20].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setCustomCount(n)}
                          className={`rounded-lg py-2 font-mono tabular-nums transition-colors ${
                            customCount === n
                              ? 'bg-white text-[#111827] shadow-xs'
                              : 'text-[#4B5563] hover:text-[#111827]'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-2 block text-xs font-extrabold text-[#374151]">
                      {isBn ? '৬. সময়সীমা' : '6. Time Pace'}
                    </label>
                    <select
                      aria-label={isBn ? 'সময়সীমা' : 'Time pace'}
                      value={customTimeMode}
                      onChange={(e) =>
                        setCustomTimeMode(
                          e.target.value as 'standard' | 'rapid' | 'relaxed' | 'untimed',
                        )
                      }
                      className="w-full rounded-xl border border-[#111827]/15 bg-[#FFFDF8] px-3 py-2.5 text-sm font-medium text-[#111827] outline-none focus:border-[#FF5A36]"
                    >
                      <option value="standard">
                        {isBn ? 'স্ট্যান্ডার্ড (১ মি./প্রশ্ন)' : 'Standard (1 min/Q)'}
                      </option>
                      <option value="rapid">
                        {isBn ? 'র‍্যাপিড (৪০ সে./প্রশ্ন)' : 'Rapid (40s/Q)'}
                      </option>
                      <option value="relaxed">
                        {isBn ? 'রিল্যাক্সড (৯০ সে./প্রশ্ন)' : 'Relaxed (90s/Q)'}
                      </option>
                      <option value="untimed">
                        {isBn ? 'সময়সীমা ছাড়া (অনুশীলন)' : 'Untimed Practice'}
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-2 block text-xs font-extrabold text-[#374151]">
                      {isBn ? '৭. নেগেটিভ মার্কিং' : '7. Negative Marking'}
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#F3F4F6] p-1 text-xs font-bold">
                      {([0, 0.25, 0.5] as const).map((neg) => (
                        <button
                          key={neg}
                          type="button"
                          onClick={() => setCustomNegative(neg)}
                          className={`rounded-lg py-2 font-mono tabular-nums transition-colors ${
                            customNegative === neg
                              ? 'bg-white text-[#111827] shadow-xs'
                              : 'text-[#4B5563] hover:text-[#111827]'
                          }`}
                        >
                          {neg === 0 ? '0' : `-${neg}`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Live Blueprint Summary & Launch Card */}
              <aside className="rounded-2xl border border-[#111827]/10 bg-white p-6 lg:col-span-4">
                <p className="text-xs font-bold text-[#FF5A36]">
                  {isBn ? 'পরীক্ষার সারসংক্ষেপ' : 'Exam Blueprint'}
                </p>
                <h3 className="mt-1 text-xl font-extrabold text-[#111827]">
                  {customTrack === 'all'
                    ? isBn
                      ? 'সমন্বিত কাস্টম মক টেস্ট'
                      : 'Combined Custom Mock'
                    : isBn
                      ? `${EXAM_TRACK_MAP[customTrack].labelBn} কাস্টম মক`
                      : `${EXAM_TRACK_MAP[customTrack].labelEn} Custom Mock`}
                </h3>

                <dl className="mt-5 space-y-3 border-y border-[#111827]/10 py-4 text-sm">
                  <div className="flex items-center justify-between">
                    <dt className="text-[#6B7280]">{isBn ? 'উপলব্ধ প্রশ্ন পুল' : 'Matching Pool'}</dt>
                    <dd className="font-mono font-extrabold text-[#111827] tabular-nums">
                      {customPool.length} {isBn ? 'টি' : 'Qs'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[#6B7280]">{isBn ? 'পরীক্ষার প্রশ্ন' : 'Exam Length'}</dt>
                    <dd className="font-mono font-extrabold text-[#111827] tabular-nums">
                      {Math.min(customCount, customPool.length)} {isBn ? 'টি' : 'Qs'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[#6B7280]">{isBn ? 'সময়সীমা' : 'Duration'}</dt>
                    <dd className="font-mono font-extrabold text-[#111827] tabular-nums">
                      {computedCustomMinutes === 0
                        ? isBn
                          ? 'আনটাইমড'
                          : 'Untimed'
                        : `${computedCustomMinutes} ${isBn ? 'মিনিট' : 'min'}`}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[#6B7280]">{isBn ? 'নেগেটিভ মার্কিং' : 'Negative Penalty'}</dt>
                    <dd className="font-mono font-extrabold text-[#B45309] tabular-nums">
                      {customNegative === 0 ? (isBn ? 'নেই' : 'None') : `-${customNegative} / wrong`}
                    </dd>
                  </div>
                </dl>

                <button
                  type="button"
                  disabled={customPool.length === 0}
                  onClick={() =>
                    startExamSession({
                      mode: 'custom',
                      titleBn:
                        customTrack === 'all'
                          ? 'সমন্বিত কাস্টম মক টেস্ট'
                          : `${EXAM_TRACK_MAP[customTrack].shortBn} কাস্টম মক টেস্ট`,
                      titleEn:
                        customTrack === 'all'
                          ? 'Combined Custom Mock Exam'
                          : `${EXAM_TRACK_MAP[customTrack].shortEn} Custom Mock Exam`,
                      track: customTrack,
                      subjectIds: customSubjects,
                      chapter: customChapter === 'all' ? undefined : customChapter,
                      difficulty: customDifficulty,
                      questionCount: Math.min(customCount, customPool.length),
                      durationMinutes: computedCustomMinutes,
                      negativeMarking: customNegative,
                    })
                  }
                  className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF5A36] px-5 py-3.5 text-sm font-bold text-white transition-colors hover:bg-[#E84723] disabled:opacity-40"
                >
                  <Play className="h-4 w-4" />
                  <span>{isBn ? 'কাস্টম পরীক্ষা শুরু করুন' : 'Launch Custom Exam'}</span>
                </button>
              </aside>
            </section>
          )}

          {/* ==================== TAB 3: DIGITAL QUESTION BANK ==================== */}
          {activeTab === 'bank' && (
            <QuestionBankPanel
              lang={lang}
              bookmarkedIds={bookmarkedIds}
              mistakeIds={mistakeIds}
              onToggleBookmark={handleToggleBookmark}
              onStartDrill={(cfg, qs) => startExamSession(cfg, qs)}
            />
          )}

          {/* ==================== TAB 4: MERIT LEADERBOARD ==================== */}
          {activeTab === 'leaderboard' && (
            <section className="rounded-2xl border border-[#111827]/10 bg-white p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2
                    className="inline-flex items-center gap-2 text-xl font-extrabold text-[#111827]"
                    style={{ fontFamily: "'Bricolage Grotesque', 'Hind Siliguri', sans-serif" }}
                  >
                    <Trophy className="h-5 w-5 text-[#FF5A36]" />
                    <span>{isBn ? 'মেন্টরিয়াম এক্সাম মেধাতালিকা' : 'Mentorium Exam Merit Leaderboard'}</span>
                  </h2>
                  <p className="mt-1 text-xs text-[#6B7280] tabular-nums">
                    {isBn
                      ? `মোট ${lbData?.totalLearners ?? 0} জন নিবন্ধিত শিক্ষার্থী · ${lbData?.totalAttempts ?? 0}টি সম্পূর্ণ পরীক্ষা`
                      : `${lbData?.totalLearners ?? 0} registered learners · ${lbData?.totalAttempts ?? 0} graded exam attempts`}
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label={isBn ? 'মেধাতালিকা ক্যাটাগরি' : 'Leaderboard track'}
                  className="inline-flex flex-wrap gap-1 rounded-xl bg-[#F3F4F6] p-1 text-xs font-bold"
                >
                  {(['all', 'class68', 'ssc', 'hsc', 'admission'] as const).map((tr) => (
                    <button
                      key={tr}
                      type="button"
                      role="tab"
                      aria-selected={leaderboardTrack === tr}
                      onClick={() => setLeaderboardTrack(tr)}
                      className={`rounded-lg px-3 py-1.5 transition-colors whitespace-nowrap ${
                        leaderboardTrack === tr
                          ? 'bg-white text-[#111827] shadow-xs'
                          : 'text-[#4B5563] hover:text-[#111827]'
                      }`}
                    >
                      {tr === 'all'
                        ? isBn
                          ? 'সকল'
                          : 'All'
                        : isBn
                          ? EXAM_TRACK_MAP[tr].shortBn
                          : EXAM_TRACK_MAP[tr].shortEn}
                    </button>
                  ))}
                </div>
              </div>

              {lbLoading ? (
                <p className="py-10 text-center text-sm text-[#6B7280]">
                  {isBn ? 'মেধাতালিকা লোড হচ্ছে...' : 'Loading leaderboard...'}
                </p>
              ) : !lbData || lbData.leaderboard.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#111827]/15 bg-[#FFFDF8] p-10 text-center">
                  <Trophy className="mx-auto h-8 w-8 text-[#FF5A36]" />
                  <h3 className="mt-3 text-base font-extrabold text-[#111827]">
                    {isBn
                      ? 'প্রথম পরীক্ষা দিয়েই মেধাতালিকার শীর্ষে উঠুন!'
                      : 'Be the first to claim #1 on the Mentorium Leaderboard!'}
                  </h3>
                  <p className="mt-1 text-xs text-[#6B7280]">
                    {isBn
                      ? 'লগইন করে যেকোনো একটি মডেল বা কাস্টম মক টেস্ট জমা দিলেই আপনার র‍্যাংক এখানে যুক্ত হবে।'
                      : 'Sign in and submit any Model Test or Custom Mock to publish your rank.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('overview')}
                    className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#FF5A36] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#E84723]"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>{isBn ? 'মডেল টেস্ট দিন' : 'Take a Model Test'}</span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#111827]/10 text-xs font-bold text-[#6B7280]">
                        <th className="py-3 pr-4">{isBn ? 'র‍্যাংক' : 'Rank'}</th>
                        <th className="py-3 pr-4">{isBn ? 'শিক্ষার্থী' : 'Learner'}</th>
                        <th className="py-3 pr-4">{isBn ? 'ক্যাটাগরি' : 'Track'}</th>
                        <th className="py-3 pr-4 text-right">{isBn ? 'সঠিকতা' : 'Accuracy'}</th>
                        <th className="py-3 pr-4 text-right">{isBn ? 'পরীক্ষা' : 'Exams'}</th>
                        <th className="py-3 pr-4 text-right">{isBn ? 'স্ট্রিক' : 'Streak'}</th>
                        <th className="py-3 text-right">{isBn ? 'মোট XP' : 'Total XP'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#111827]/8">
                      {lbData.leaderboard.map((row) => {
                        const isMe = profile?.accountId === row.accountId;
                        const trMeta = EXAM_TRACK_MAP[row.targetTrack];
                        return (
                          <tr
                            key={row.accountId}
                            className={isMe ? 'bg-[#FFF5F2]' : 'hover:bg-[#F9FAFB]'}
                          >
                            <td className="py-3.5 pr-4 font-mono font-extrabold text-[#111827] tabular-nums">
                              #{row.rank}
                            </td>
                            <td className="py-3.5 pr-4">
                              <div className="font-bold text-[#111827]">
                                {row.displayName}
                                {isMe && (
                                  <span className="ml-2 text-xs font-bold text-[#FF5A36]">
                                    ({isBn ? 'আপনি' : 'You'})
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-[#6B7280]">
                                {row.institutionName ||
                                  (row.isMentoriumStudent
                                    ? 'Mentorium Student'
                                    : row.league)}
                              </div>
                            </td>
                            <td className="py-3.5 pr-4 text-xs font-semibold text-[#4B5563]">
                              {isBn ? trMeta.shortBn : trMeta.shortEn} · {row.league}
                            </td>
                            <td className="py-3.5 pr-4 text-right font-mono font-bold text-[#047857] tabular-nums">
                              {row.avgAccuracy}%
                            </td>
                            <td className="py-3.5 pr-4 text-right font-mono text-[#374151] tabular-nums">
                              {row.examsCompleted}
                            </td>
                            <td className="py-3.5 pr-4 text-right font-mono text-[#B45309] tabular-nums">
                              {row.streakDays}d
                            </td>
                            <td className="py-3.5 text-right font-mono font-extrabold text-[#111827] tabular-nums">
                              {row.totalXp} XP
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </main>
      )}

      <ExamAuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        lang={lang}
        defaultTrack={trackFilter === 'all' ? 'ssc' : trackFilter}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(p) => {
          setProfile(p);
          setTrackFilter(p.targetTrack);
          setCustomTrack(p.targetTrack);
          queryClient.invalidateQueries({ queryKey: ['exam-hub-leaderboard'] });
        }}
      />
    </div>
  );
}
