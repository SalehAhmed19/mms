import crypto from 'node:crypto';
import type {
  CustomExamConfig,
  ExamAttemptRecord,
  ExamGradeResult,
  ExamHubAccountRecord,
  ExamHubStoreData,
  ExamLeaderboardRow,
  ExamTrackId,
  NegativeMarkingScheme,
  PublicExamProfile,
} from '../../src/types/examHub';
import {
  aggregateSubjectMastery,
  buildExamLeaderboard,
  computeNextStreak,
  getDhakaDateKey,
  getExamLeagueForXp,
  gradeExamSubmission,
  round2,
} from '../../src/lib/examEngine';
import { EXAM_QUESTION_MAP } from '../../src/lib/examQuestionBank';
import { mmsRepository, type MmsDatabaseSchema } from '../repositories/mmsRepository';
import { hashPassword, verifyPassword } from './authService';
import { signSessionToken, verifySessionToken } from './sessionToken';

const EXAM_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_ATTEMPTS_PER_ACCOUNT = 40;
const MAX_TOTAL_ATTEMPTS = 500;
const FALLBACK_EXAM_SECRET = crypto.randomBytes(32).toString('hex');

function getExamSessionSecret(): string {
  return process.env.MMS_SESSION_SECRET?.trim() || FALLBACK_EXAM_SECRET;
}

function makeError(status: number, code: string, message: string): Error {
  return Object.assign(new Error(message), { status, code });
}

export function normalizeExamIdentifier(raw: string): {
  identifier: string;
  email?: string;
  phone?: string;
} {
  const trimmed = String(raw || '').trim();
  if (trimmed.includes('@')) {
    const email = trimmed.toLowerCase();
    return { identifier: email, email };
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length === 13) {
    const phone = `0${digits.slice(3)}`;
    return { identifier: phone, phone };
  }
  if (digits.length >= 10 && digits.length <= 14) {
    return { identifier: digits, phone: digits };
  }
  return { identifier: trimmed.toLowerCase() };
}

function ensureExamStore(db: MmsDatabaseSchema): ExamHubStoreData {
  if (!db.examHubData || typeof db.examHubData !== 'object') {
    db.examHubData = { accounts: [], attempts: [] };
  }
  if (!Array.isArray(db.examHubData.accounts)) {
    db.examHubData.accounts = [];
  }
  if (!Array.isArray(db.examHubData.attempts)) {
    db.examHubData.attempts = [];
  }
  return db.examHubData;
}

function inferTrackFromClass(className?: string): ExamTrackId {
  const text = String(className || '').toLowerCase();
  if (text.includes('admission') || text.includes('buet') || text.includes('medical') || text.includes('university')) {
    return 'admission';
  }
  if (text.includes('hsc') || text.includes('11') || text.includes('12') || text.includes('college')) {
    return 'hsc';
  }
  if (text.includes('ssc') || text.includes('9') || text.includes('10')) {
    return 'ssc';
  }
  return 'class68';
}

function issueExamToken(account: ExamHubAccountRecord): {
  token: string;
  expiresAt: string;
} {
  const now = Date.now();
  const exp = now + EXAM_SESSION_TTL_MS;
  const token = signSessionToken(
    {
      uid: account.accountId,
      role: 'STUDENT',
      studentId: account.linkedStudentId,
      examAccountId: account.accountId,
      scope: 'EXAM_HUB',
      iat: now,
      exp,
      jti: crypto.randomBytes(12).toString('hex'),
    },
    getExamSessionSecret(),
  );
  return { token, expiresAt: new Date(exp).toISOString() };
}

function toPublicProfile(
  account: ExamHubAccountRecord,
  allAttempts: readonly ExamAttemptRecord[],
): PublicExamProfile {
  const mine = allAttempts
    .filter((a) => a.accountId === account.accountId)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

  const examsCompleted = mine.length;
  const avgAccuracy =
    examsCompleted > 0
      ? round2(mine.reduce((sum, a) => sum + a.accuracy, 0) / examsCompleted)
      : 0;
  const totalQuestionsSolved = mine.reduce(
    (sum, a) => sum + (a.correctCount + a.wrongCount),
    0,
  );

  return {
    accountId: account.accountId,
    fullName: account.fullName,
    identifier: account.identifier,
    targetTrack: account.targetTrack,
    institutionName: account.institutionName,
    linkedStudentId: account.linkedStudentId,
    isMentoriumStudent: Boolean(account.linkedStudentId),
    bookmarkedQuestionIds: [...(account.bookmarkedQuestionIds || [])],
    mistakeQuestionIds: [...(account.mistakeQuestionIds || [])],
    streakDays: account.streakDays || 0,
    bestStreakDays: account.bestStreakDays || 0,
    lastExamDateDhaka: account.lastExamDateDhaka,
    totalXp: account.totalXp || 0,
    league: getExamLeagueForXp(account.totalXp || 0),
    examsCompleted,
    avgAccuracy,
    totalQuestionsSolved,
    subjectMastery: aggregateSubjectMastery(mine),
    recentAttempts: mine.slice(0, 15),
  };
}

export class ExamHubService {
  public async registerLearner(input: {
    fullName: string;
    identifier: string;
    password: string;
    targetTrack: ExamTrackId;
    institutionName?: string;
  }): Promise<{ token: string; expiresAt: string; profile: PublicExamProfile }> {
    const norm = normalizeExamIdentifier(input.identifier);
    if (!norm.identifier || norm.identifier.length < 4) {
      throw makeError(
        400,
        'VALIDATION_ERROR',
        'Please enter a valid email address or mobile number.',
      );
    }

    return mmsRepository.withWriteLock((db) => {
      const store = ensureExamStore(db);
      const exists = store.accounts.some(
        (acc) => acc.identifier.toLowerCase() === norm.identifier.toLowerCase(),
      );
      if (exists) {
        throw makeError(
          409,
          'DUPLICATE_ACCOUNT',
          'An Exam Hub account already exists with this email or mobile number. Please sign in.',
        );
      }

      const nowIso = new Date().toISOString();
      const { hash, salt } = hashPassword(input.password);
      const account: ExamHubAccountRecord = {
        accountId: `EXM-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
        fullName: input.fullName.trim(),
        identifier: norm.identifier,
        email: norm.email,
        phone: norm.phone,
        targetTrack: input.targetTrack,
        institutionName: input.institutionName?.trim() || undefined,
        passwordHash: hash,
        passwordSalt: salt,
        bookmarkedQuestionIds: [],
        mistakeQuestionIds: [],
        streakDays: 0,
        bestStreakDays: 0,
        totalXp: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      store.accounts.push(account);
      const session = issueExamToken(account);
      return {
        ...session,
        profile: toPublicProfile(account, store.attempts),
      };
    });
  }

  public async loginLearner(input: {
    identifier: string;
    password: string;
  }): Promise<{ token: string; expiresAt: string; profile: PublicExamProfile }> {
    const rawTrimmed = input.identifier.trim();
    const norm = normalizeExamIdentifier(rawTrimmed);

    return mmsRepository.withWriteLock((db) => {
      const store = ensureExamStore(db);

      // 1. Check dedicated Exam Hub accounts
      const existing = store.accounts.find(
        (acc) =>
          acc.identifier.toLowerCase() === norm.identifier.toLowerCase() ||
          (acc.linkedStudentId &&
            acc.linkedStudentId.toLowerCase() === rawTrimmed.toLowerCase()),
      );

      if (existing) {
        if (!verifyPassword(input.password, existing.passwordHash, existing.passwordSalt)) {
          throw makeError(
            401,
            'INVALID_CREDENTIALS',
            'Incorrect email/mobile or password.',
          );
        }
        const session = issueExamToken(existing);
        return {
          ...session,
          profile: toPublicProfile(existing, store.attempts),
        };
      }

      // 2. Fallback: Seamless Mentorium Enrolled Student Portal credential sign-in
      const upperId = rawTrimmed.toUpperCase();
      const matchedStudent = db.students.find((s) => {
        if (s.studentId.toUpperCase() === upperId) return true;
        const gPhone = normalizeExamIdentifier(s.guardianPhone || '').identifier;
        const gWa = normalizeExamIdentifier(s.guardianWhatsapp || '').identifier;
        const gSec = normalizeExamIdentifier(s.guardianSecondaryPhone || '').identifier;
        return (
          (gPhone && gPhone === norm.identifier) ||
          (gWa && gWa === norm.identifier) ||
          (gSec && gSec === norm.identifier)
        );
      });

      if (matchedStudent) {
        const portalAcc = db.studentAccounts.find(
          (a) => a.studentId === matchedStudent.studentId && a.status === 'Active',
        );
        if (
          portalAcc &&
          verifyPassword(input.password, portalAcc.passwordHash, portalAcc.passwordSalt)
        ) {
          const nowIso = new Date().toISOString();
          const linkedAccount: ExamHubAccountRecord = {
            accountId: `EXM-STU-${matchedStudent.studentId}`,
            fullName: matchedStudent.fullName,
            identifier: matchedStudent.studentId,
            phone: matchedStudent.guardianPhone || matchedStudent.guardianWhatsapp,
            targetTrack: inferTrackFromClass(matchedStudent.currentClass),
            institutionName:
              matchedStudent.institution || 'Mentorium: Institute of Excellence',
            linkedStudentId: matchedStudent.studentId,
            passwordHash: portalAcc.passwordHash,
            passwordSalt: portalAcc.passwordSalt,
            bookmarkedQuestionIds: [],
            mistakeQuestionIds: [],
            streakDays: 0,
            bestStreakDays: 0,
            totalXp: 0,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          store.accounts.push(linkedAccount);
          const session = issueExamToken(linkedAccount);
          return {
            ...session,
            profile: toPublicProfile(linkedAccount, store.attempts),
          };
        }
      }

      throw makeError(
        401,
        'INVALID_CREDENTIALS',
        'Incorrect email/mobile or password.',
      );
    });
  }

  public verifyExamToken(token: string): PublicExamProfile | null {
    const payload = verifySessionToken(token, getExamSessionSecret());
    if (!payload || payload.scope !== 'EXAM_HUB' || !payload.examAccountId) {
      return null;
    }
    const db = mmsRepository.load();
    const store = db.examHubData;
    if (!store) return null;
    const account = store.accounts.find((a) => a.accountId === payload.examAccountId);
    if (!account) return null;
    return toPublicProfile(account, store.attempts);
  }

  public async updateProfile(
    accountId: string,
    patch: { targetTrack?: ExamTrackId; institutionName?: string; fullName?: string },
  ): Promise<PublicExamProfile> {
    return mmsRepository.withWriteLock((db) => {
      const store = ensureExamStore(db);
      const account = store.accounts.find((a) => a.accountId === accountId);
      if (!account) {
        throw makeError(404, 'RECORD_NOT_FOUND', 'Exam account not found.');
      }
      if (patch.targetTrack) account.targetTrack = patch.targetTrack;
      if (typeof patch.institutionName === 'string') {
        account.institutionName = patch.institutionName.trim() || undefined;
      }
      if (typeof patch.fullName === 'string' && patch.fullName.trim().length >= 2) {
        account.fullName = patch.fullName.trim();
      }
      account.updatedAt = new Date().toISOString();
      return toPublicProfile(account, store.attempts);
    });
  }

  public async toggleBookmark(
    accountId: string,
    questionId: string,
  ): Promise<{ bookmarked: boolean; bookmarkedQuestionIds: string[] }> {
    if (!EXAM_QUESTION_MAP[questionId]) {
      throw makeError(400, 'VALIDATION_ERROR', 'Invalid question ID.');
    }
    return mmsRepository.withWriteLock((db) => {
      const store = ensureExamStore(db);
      const account = store.accounts.find((a) => a.accountId === accountId);
      if (!account) {
        throw makeError(404, 'RECORD_NOT_FOUND', 'Exam account not found.');
      }
      const list = new Set(account.bookmarkedQuestionIds || []);
      let bookmarked: boolean;
      if (list.has(questionId)) {
        list.delete(questionId);
        bookmarked = false;
      } else {
        list.add(questionId);
        bookmarked = true;
      }
      account.bookmarkedQuestionIds = Array.from(list);
      account.updatedAt = new Date().toISOString();
      return {
        bookmarked,
        bookmarkedQuestionIds: account.bookmarkedQuestionIds,
      };
    });
  }

  public async submitAttempt(
    accountId: string,
    input: {
      mode: CustomExamConfig['mode'];
      modelTestId?: string;
      titleBn: string;
      titleEn: string;
      track: ExamTrackId | 'all';
      negativeMarking: NegativeMarkingScheme;
      questionIds: string[];
      answers: Record<string, number>;
      durationSeconds: number;
    },
  ): Promise<{
    grade: ExamGradeResult;
    attempt: ExamAttemptRecord;
    profile: PublicExamProfile;
  }> {
    const validIds = input.questionIds.filter((id) => Boolean(EXAM_QUESTION_MAP[id]));
    if (validIds.length === 0) {
      throw makeError(400, 'VALIDATION_ERROR', 'No valid exam questions were submitted.');
    }

    const grade = gradeExamSubmission({
      questionIds: validIds,
      answers: input.answers,
      negativeMarking: input.negativeMarking,
      durationSeconds: input.durationSeconds,
    });

    return mmsRepository.withWriteLock((db) => {
      const store = ensureExamStore(db);
      const account = store.accounts.find((a) => a.accountId === accountId);
      if (!account) {
        throw makeError(404, 'RECORD_NOT_FOUND', 'Exam account not found.');
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const todayDhaka = getDhakaDateKey(now);

      const attempt: ExamAttemptRecord = {
        attemptId: `ATT-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
        accountId: account.accountId,
        mode: input.mode,
        modelTestId: input.modelTestId,
        titleBn: input.titleBn.trim().slice(0, 120),
        titleEn: input.titleEn.trim().slice(0, 120),
        track: input.track,
        negativeMarking: input.negativeMarking,
        totalQuestions: grade.totalQuestions,
        correctCount: grade.correctCount,
        wrongCount: grade.wrongCount,
        skippedCount: grade.skippedCount,
        netScore: grade.netScore,
        maxScore: grade.maxScore,
        accuracy: grade.accuracy,
        percentage: grade.percentage,
        xpEarned: grade.xpEarned,
        durationSeconds: grade.durationSeconds,
        subjectBreakdown: grade.subjectBreakdown,
        wrongQuestionIds: grade.wrongQuestionIds,
        questionIds: validIds,
        answers: input.answers,
        submittedAt: nowIso,
      };

      store.attempts.unshift(attempt);

      // Keep attempt storage compact per account and globally
      const keptForAccount = new Set<string>();
      let mineCount = 0;
      store.attempts = store.attempts.filter((a) => {
        if (a.accountId !== account.accountId) return true;
        mineCount += 1;
        if (mineCount <= MAX_ATTEMPTS_PER_ACCOUNT) {
          keptForAccount.add(a.attemptId);
          return true;
        }
        return false;
      });
      if (store.attempts.length > MAX_TOTAL_ATTEMPTS) {
        store.attempts = store.attempts.slice(0, MAX_TOTAL_ATTEMPTS);
      }

      // Update personal Mistake Notebook: add newly missed questions, graduate mastered ones
      const mistakes = new Set(account.mistakeQuestionIds || []);
      for (const rev of grade.reviews) {
        if (rev.status === 'wrong') {
          mistakes.add(rev.questionId);
        } else if (rev.status === 'correct') {
          mistakes.delete(rev.questionId);
        }
      }
      account.mistakeQuestionIds = Array.from(mistakes);

      // Update daily streak and XP
      account.streakDays = computeNextStreak(
        account.lastExamDateDhaka,
        account.streakDays || 0,
        todayDhaka,
      );
      account.bestStreakDays = Math.max(account.bestStreakDays || 0, account.streakDays);
      account.lastExamDateDhaka = todayDhaka;
      account.totalXp = (account.totalXp || 0) + grade.xpEarned;
      account.updatedAt = nowIso;

      return {
        grade,
        attempt,
        profile: toPublicProfile(account, store.attempts),
      };
    });
  }

  public getLeaderboard(
    trackFilter: ExamTrackId | 'all' = 'all',
  ): {
    leaderboard: ExamLeaderboardRow[];
    totalLearners: number;
    totalAttempts: number;
  } {
    const db = mmsRepository.load();
    const store = db.examHubData ?? { accounts: [], attempts: [] };
    return {
      leaderboard: buildExamLeaderboard(store.accounts, store.attempts, trackFilter, 30),
      totalLearners: store.accounts.length,
      totalAttempts: store.attempts.length,
    };
  }
}

export const examHubService = new ExamHubService();
