export type ExamTrackId = 'class68' | 'ssc' | 'hsc' | 'admission';

export type ExamDifficulty = 'easy' | 'medium' | 'hard';

export type ExamSubjectId =
  | 'physics'
  | 'chemistry'
  | 'biology'
  | 'math'
  | 'higher-math'
  | 'ict'
  | 'english'
  | 'science'
  | 'gk-bangla';

export type NegativeMarkingScheme = 0 | 0.25 | 0.5;

export type ExamLeague = 'Bronze' | 'Silver' | 'Gold' | 'Sapphire' | 'Champion';

export interface ExamQuestion {
  id: string;
  track: ExamTrackId;
  subjectId: ExamSubjectId;
  chapterBn: string;
  chapterEn: string;
  difficulty: ExamDifficulty;
  /** Display label. 'Mentorium Practice' unless source is verified below. */
  sourceTag: string;
  /** Serious-source metadata — required before any board/admission tag. */
  sourceBoard?: string;
  sourceYear?: number;
  sourceSet?: string;
  sourceQuestionNo?: number;
  sourceUrl?: string;
  verificationStatus?: 'practice' | 'teacher-check-needed' | 'teacher-checked' | 'flagged';
  needsImage?: boolean;
  questionBn: string;
  questionEn: string;
  optionsBn: [string, string, string, string];
  optionsEn: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  explanationBn: string;
  explanationEn: string;
}

export interface CuratedModelTest {
  id: string;
  track: ExamTrackId;
  titleBn: string;
  titleEn: string;
  subtitleBn: string;
  subtitleEn: string;
  subjectIds: ExamSubjectId[];
  questionCount: number;
  durationMinutes: number;
  negativeMarking: NegativeMarkingScheme;
  examTypeLabelBn: string;
  examTypeLabelEn: string;
  featured?: boolean;
}

export interface CustomExamConfig {
  mode: 'model' | 'custom' | 'mistakes' | 'chapter-drill';
  modelTestId?: string;
  titleBn: string;
  titleEn: string;
  track: ExamTrackId | 'all';
  subjectIds: ExamSubjectId[];
  chapter?: string;
  difficulty: ExamDifficulty | 'all';
  questionCount: number;
  durationMinutes: number; // 0 = untimed practice
  negativeMarking: NegativeMarkingScheme;
}

export interface ExamSubjectBreakdown {
  subjectId: ExamSubjectId;
  total: number;
  correct: number;
  wrong: number;
  skipped: number;
  accuracy: number;
}

export interface GradedQuestionReview {
  questionId: string;
  selectedIndex: number | null;
  correctIndex: number;
  status: 'correct' | 'wrong' | 'skipped';
  marksAwarded: number;
}

export interface ExamGradeResult {
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  rawScore: number;
  negativePenalty: number;
  netScore: number;
  maxScore: number;
  percentage: number;
  accuracy: number;
  xpEarned: number;
  durationSeconds: number;
  wrongQuestionIds: string[];
  subjectBreakdown: ExamSubjectBreakdown[];
  reviews: GradedQuestionReview[];
}

export interface ExamAttemptRecord {
  attemptId: string;
  accountId: string;
  mode: CustomExamConfig['mode'];
  modelTestId?: string;
  titleBn: string;
  titleEn: string;
  track: ExamTrackId | 'all';
  negativeMarking: NegativeMarkingScheme;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  netScore: number;
  maxScore: number;
  accuracy: number;
  percentage: number;
  xpEarned: number;
  durationSeconds: number;
  subjectBreakdown: ExamSubjectBreakdown[];
  wrongQuestionIds: string[];
  questionIds: string[];
  answers: Record<string, number>;
  submittedAt: string;
}

export interface ExamHubAccountRecord {
  accountId: string;
  fullName: string;
  identifier: string; // normalized email or BD phone
  phone?: string;
  email?: string;
  targetTrack: ExamTrackId;
  institutionName?: string;
  linkedStudentId?: string;
  passwordHash: string;
  passwordSalt: string;
  bookmarkedQuestionIds: string[];
  mistakeQuestionIds: string[];
  streakDays: number;
  bestStreakDays: number;
  lastExamDateDhaka?: string;
  totalXp: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicExamProfile {
  accountId: string;
  fullName: string;
  identifier: string;
  targetTrack: ExamTrackId;
  institutionName?: string;
  linkedStudentId?: string;
  isMentoriumStudent: boolean;
  bookmarkedQuestionIds: string[];
  mistakeQuestionIds: string[];
  streakDays: number;
  bestStreakDays: number;
  lastExamDateDhaka?: string;
  totalXp: number;
  league: ExamLeague;
  examsCompleted: number;
  avgAccuracy: number;
  totalQuestionsSolved: number;
  subjectMastery: ExamSubjectBreakdown[];
  recentAttempts: ExamAttemptRecord[];
}

export interface ExamLeaderboardRow {
  rank: number;
  accountId: string;
  displayName: string;
  targetTrack: ExamTrackId;
  institutionName?: string;
  isMentoriumStudent: boolean;
  totalXp: number;
  avgAccuracy: number;
  examsCompleted: number;
  streakDays: number;
  league: ExamLeague;
}

export interface ExamHubStoreData {
  accounts: ExamHubAccountRecord[];
  attempts: ExamAttemptRecord[];
}
