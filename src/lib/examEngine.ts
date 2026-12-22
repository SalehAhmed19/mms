import type {
  CuratedModelTest,
  CustomExamConfig,
  ExamAttemptRecord,
  ExamDifficulty,
  ExamGradeResult,
  ExamHubAccountRecord,
  ExamLeaderboardRow,
  ExamLeague,
  ExamQuestion,
  ExamSubjectBreakdown,
  ExamSubjectId,
  ExamTrackId,
  GradedQuestionReview,
  NegativeMarkingScheme,
} from '../types/examHub';
import {
  CURATED_MODEL_TESTS,
  EXAM_QUESTION_BANK,
  EXAM_QUESTION_MAP,
} from './examQuestionBank';

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Deterministic Fisher-Yates shuffle when a numeric seed is provided,
 * or standard Math.random shuffle when omitted.
 */
export function shuffleQuestions<T>(items: readonly T[], seed?: number): T[] {
  const copy = [...items];
  let state = typeof seed === 'number' ? seed >>> 0 : 0;
  const nextRand = (): number => {
    if (typeof seed !== 'number') return Math.random();
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface QuestionBankFilter {
  track?: ExamTrackId | 'all';
  subjectIds?: ExamSubjectId[];
  chapterEn?: string;
  difficulty?: ExamDifficulty | 'all';
  search?: string;
  onlyIds?: readonly string[];
}

export function filterExamQuestions(
  filter: QuestionBankFilter,
  bank: readonly ExamQuestion[] = EXAM_QUESTION_BANK,
): ExamQuestion[] {
  const idSet = filter.onlyIds ? new Set(filter.onlyIds) : null;
  const searchTerm = (filter.search || '').trim().toLowerCase();

  return bank.filter((q) => {
    if (idSet && !idSet.has(q.id)) return false;
    if (filter.track && filter.track !== 'all' && q.track !== filter.track) return false;
    if (filter.subjectIds && filter.subjectIds.length > 0 && !filter.subjectIds.includes(q.subjectId)) {
      return false;
    }
    if (filter.chapterEn && filter.chapterEn !== 'all' && q.chapterEn !== filter.chapterEn) {
      return false;
    }
    if (filter.difficulty && filter.difficulty !== 'all' && q.difficulty !== filter.difficulty) {
      return false;
    }
    if (searchTerm) {
      const hay = [
        q.questionBn,
        q.questionEn,
        q.chapterBn,
        q.chapterEn,
        q.sourceTag,
        ...q.optionsBn,
        ...q.optionsEn,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(searchTerm)) return false;
    }
    return true;
  });
}

export function buildExamSessionQuestions(
  config: CustomExamConfig,
  options?: { mistakeIds?: readonly string[]; seed?: number },
): ExamQuestion[] {
  const pool = filterExamQuestions({
    track: config.track,
    subjectIds: config.subjectIds,
    chapterEn: config.chapter,
    difficulty: config.difficulty,
    onlyIds: config.mode === 'mistakes' ? options?.mistakeIds : undefined,
  });

  if (pool.length === 0) return [];
  const shuffled = shuffleQuestions(pool, options?.seed);
  const count = Math.max(1, Math.min(config.questionCount, shuffled.length));
  return shuffled.slice(0, count);
}

export function buildConfigFromModelTest(model: CuratedModelTest): CustomExamConfig {
  return {
    mode: 'model',
    modelTestId: model.id,
    titleBn: model.titleBn,
    titleEn: model.titleEn,
    track: model.track,
    subjectIds: [...model.subjectIds],
    difficulty: 'all',
    questionCount: model.questionCount,
    durationMinutes: model.durationMinutes,
    negativeMarking: model.negativeMarking,
  };
}

export function findModelTestById(id: string): CuratedModelTest | undefined {
  return CURATED_MODEL_TESTS.find((m) => m.id === id);
}

/**
 * Canonical exam grading engine used on BOTH client preview and authoritative server submission.
 * Enforces Bangladeshi Board / University Admission negative marking rules cleanly.
 */
export function gradeExamSubmission(params: {
  questionIds: readonly string[];
  answers: Record<string, number>;
  negativeMarking: NegativeMarkingScheme;
  durationSeconds: number;
  questionMap?: Record<string, ExamQuestion>;
}): ExamGradeResult {
  const qMap = params.questionMap ?? EXAM_QUESTION_MAP;
  const neg =
    params.negativeMarking === 0.25 || params.negativeMarking === 0.5
      ? params.negativeMarking
      : 0;

  const uniqueIds: string[] = [];
  const seen = new Set<string>();
  for (const id of params.questionIds) {
    if (!seen.has(id) && qMap[id]) {
      seen.add(id);
      uniqueIds.push(id);
    }
  }

  let correctCount = 0;
  let wrongCount = 0;
  let skippedCount = 0;
  const wrongQuestionIds: string[] = [];
  const reviews: GradedQuestionReview[] = [];
  const bySubject = new Map<
    ExamSubjectId,
    { total: number; correct: number; wrong: number; skipped: number }
  >();

  for (const qId of uniqueIds) {
    const q = qMap[qId];
    const sub = bySubject.get(q.subjectId) ?? {
      total: 0,
      correct: 0,
      wrong: 0,
      skipped: 0,
    };
    sub.total += 1;

    const rawSelection = params.answers[qId];
    const hasValidAnswer =
      typeof rawSelection === 'number' &&
      Number.isInteger(rawSelection) &&
      rawSelection >= 0 &&
      rawSelection <= 3;

    if (!hasValidAnswer) {
      skippedCount += 1;
      sub.skipped += 1;
      reviews.push({
        questionId: qId,
        selectedIndex: null,
        correctIndex: q.correctIndex,
        status: 'skipped',
        marksAwarded: 0,
      });
    } else if (rawSelection === q.correctIndex) {
      correctCount += 1;
      sub.correct += 1;
      reviews.push({
        questionId: qId,
        selectedIndex: rawSelection,
        correctIndex: q.correctIndex,
        status: 'correct',
        marksAwarded: 1,
      });
    } else {
      wrongCount += 1;
      sub.wrong += 1;
      wrongQuestionIds.push(qId);
      reviews.push({
        questionId: qId,
        selectedIndex: rawSelection,
        correctIndex: q.correctIndex,
        status: 'wrong',
        marksAwarded: -neg,
      });
    }

    bySubject.set(q.subjectId, sub);
  }

  const totalQuestions = uniqueIds.length;
  const answeredCount = correctCount + wrongCount;
  const rawScore = correctCount;
  const negativePenalty = round2(wrongCount * neg);
  const netScore = round2(rawScore - negativePenalty);
  const maxScore = totalQuestions;
  const percentage =
    maxScore > 0 ? round2(Math.max(0, (netScore / maxScore) * 100)) : 0;
  const accuracy =
    answeredCount > 0 ? round2((correctCount / answeredCount) * 100) : 0;

  // Serious XP reward: 10 XP per correct answer + completion bonus + high-accuracy bonus
  const baseXp = correctCount * 10;
  const completionBonus = answeredCount >= Math.ceil(totalQuestions * 0.5) ? 15 : 5;
  const masteryBonus = accuracy >= 80 && totalQuestions >= 5 ? 25 : accuracy >= 60 && totalQuestions >= 5 ? 10 : 0;
  const xpEarned = Math.max(0, baseXp + completionBonus + masteryBonus);

  const subjectBreakdown: ExamSubjectBreakdown[] = Array.from(bySubject.entries())
    .map(([subjectId, stat]) => {
      const attempted = stat.correct + stat.wrong;
      return {
        subjectId,
        total: stat.total,
        correct: stat.correct,
        wrong: stat.wrong,
        skipped: stat.skipped,
        accuracy: attempted > 0 ? round2((stat.correct / attempted) * 100) : 0,
      };
    })
    .sort((a, b) => b.total - a.total);

  return {
    totalQuestions,
    answeredCount,
    correctCount,
    wrongCount,
    skippedCount,
    rawScore,
    negativePenalty,
    netScore,
    maxScore,
    percentage,
    accuracy,
    xpEarned,
    durationSeconds: Math.max(1, Math.round(params.durationSeconds || 1)),
    wrongQuestionIds,
    subjectBreakdown,
    reviews,
  };
}

export function getExamLeagueForXp(totalXp: number): ExamLeague {
  if (totalXp >= 1500) return 'Champion';
  if (totalXp >= 800) return 'Sapphire';
  if (totalXp >= 400) return 'Gold';
  if (totalXp >= 150) return 'Silver';
  return 'Bronze';
}

export function getDhakaDateKey(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now); // YYYY-MM-DD
}

export function computeNextStreak(
  prevLastDate: string | undefined,
  prevStreak: number,
  todayDhaka: string,
): number {
  if (!prevLastDate) return 1;
  if (prevLastDate === todayDhaka) return Math.max(1, prevStreak);

  const prevMs = Date.parse(`${prevLastDate}T00:00:00Z`);
  const todayMs = Date.parse(`${todayDhaka}T00:00:00Z`);
  if (Number.isNaN(prevMs) || Number.isNaN(todayMs)) return 1;

  const dayDiff = Math.round((todayMs - prevMs) / 86_400_000);
  if (dayDiff === 1) return Math.max(1, prevStreak) + 1;
  return 1;
}

export function aggregateSubjectMastery(
  attempts: readonly ExamAttemptRecord[],
): ExamSubjectBreakdown[] {
  const map = new Map<
    ExamSubjectId,
    { total: number; correct: number; wrong: number; skipped: number }
  >();
  for (const att of attempts) {
    for (const s of att.subjectBreakdown || []) {
      const cur = map.get(s.subjectId) ?? {
        total: 0,
        correct: 0,
        wrong: 0,
        skipped: 0,
      };
      cur.total += s.total;
      cur.correct += s.correct;
      cur.wrong += s.wrong;
      cur.skipped += s.skipped;
      map.set(s.subjectId, cur);
    }
  }
  return Array.from(map.entries())
    .map(([subjectId, stat]) => {
      const attempted = stat.correct + stat.wrong;
      return {
        subjectId,
        total: stat.total,
        correct: stat.correct,
        wrong: stat.wrong,
        skipped: stat.skipped,
        accuracy: attempted > 0 ? round2((stat.correct / attempted) * 100) : 0,
      };
    })
    .sort((a, b) => b.total - a.total);
}

export function buildExamLeaderboard(
  accounts: readonly ExamHubAccountRecord[],
  attempts: readonly ExamAttemptRecord[],
  trackFilter: ExamTrackId | 'all' = 'all',
  limit: number = 25,
): ExamLeaderboardRow[] {
  const attemptsByAccount = new Map<string, ExamAttemptRecord[]>();
  for (const att of attempts) {
    const list = attemptsByAccount.get(att.accountId) ?? [];
    list.push(att);
    attemptsByAccount.set(att.accountId, list);
  }

  const rows = accounts
    .filter((acc) => trackFilter === 'all' || acc.targetTrack === trackFilter)
    .map((acc) => {
      const accAttempts = attemptsByAccount.get(acc.accountId) ?? [];
      const examsCompleted = accAttempts.length;
      const avgAccuracy =
        examsCompleted > 0
          ? round2(
              accAttempts.reduce((sum, a) => sum + a.accuracy, 0) / examsCompleted,
            )
          : 0;
      return {
        accountId: acc.accountId,
        displayName: acc.fullName,
        targetTrack: acc.targetTrack,
        institutionName: acc.institutionName,
        isMentoriumStudent: Boolean(acc.linkedStudentId),
        totalXp: acc.totalXp,
        avgAccuracy,
        examsCompleted,
        streakDays: acc.streakDays,
        league: getExamLeagueForXp(acc.totalXp),
      };
    })
    .filter((r) => r.examsCompleted > 0 || r.totalXp > 0)
    .sort((a, b) => {
      if (b.totalXp !== a.totalXp) return b.totalXp - a.totalXp;
      if (b.avgAccuracy !== a.avgAccuracy) return b.avgAccuracy - a.avgAccuracy;
      return b.examsCompleted - a.examsCompleted;
    })
    .slice(0, limit);

  return rows.map((row, idx) => ({
    ...row,
    rank: idx + 1,
  }));
}

export function formatExamTimer(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
