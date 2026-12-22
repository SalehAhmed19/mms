import type {
  CustomExamConfig,
  ExamAttemptRecord,
  ExamGradeResult,
  ExamLeaderboardRow,
  ExamTrackId,
  NegativeMarkingScheme,
  PublicExamProfile,
} from '../../types/examHub';

// Keep learner Bearer token strictly in JavaScript memory (never localStorage/sessionStorage)
let inMemoryExamToken: string | null = null;

export function getExamAuthToken(): string | null {
  return inMemoryExamToken;
}

export function setExamAuthToken(token: string | null): void {
  inMemoryExamToken = token;
}

interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data?: T;
  error?: { code?: string; message?: string };
}

async function examApiFetch<T>(
  path: string,
  options?: { method?: string; body?: unknown; auth?: boolean },
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (options?.auth && inMemoryExamToken) {
    headers.Authorization = `Bearer ${inMemoryExamToken}`;
  }

  const res = await fetch(`/api/v1${path}`, {
    method: options?.method ?? 'GET',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const json = (await res.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!res.ok || !json.success || !json.data) {
    throw new Error(json.error?.message || json.message || 'Request failed');
  }
  return json.data;
}

export async function registerExamLearner(payload: {
  fullName: string;
  identifier: string;
  password: string;
  targetTrack: ExamTrackId;
  institutionName?: string;
}): Promise<{ token: string; expiresAt: string; profile: PublicExamProfile }> {
  const data = await examApiFetch<{
    token: string;
    expiresAt: string;
    profile: PublicExamProfile;
  }>('/public/exam/register', { method: 'POST', body: payload });
  setExamAuthToken(data.token);
  return data;
}

export async function loginExamLearner(payload: {
  identifier: string;
  password: string;
}): Promise<{ token: string; expiresAt: string; profile: PublicExamProfile }> {
  const data = await examApiFetch<{
    token: string;
    expiresAt: string;
    profile: PublicExamProfile;
  }>('/public/exam/login', { method: 'POST', body: payload });
  setExamAuthToken(data.token);
  return data;
}

export async function fetchExamProfile(): Promise<{ profile: PublicExamProfile }> {
  return examApiFetch<{ profile: PublicExamProfile }>('/public/exam/me', {
    auth: true,
  });
}

export async function updateExamProfile(patch: {
  targetTrack?: ExamTrackId;
  institutionName?: string;
  fullName?: string;
}): Promise<{ profile: PublicExamProfile }> {
  return examApiFetch<{ profile: PublicExamProfile }>('/public/exam/profile', {
    method: 'PATCH',
    body: patch,
    auth: true,
  });
}

export async function submitExamAttemptApi(payload: {
  mode: CustomExamConfig['mode'];
  modelTestId?: string;
  titleBn: string;
  titleEn: string;
  track: ExamTrackId | 'all';
  negativeMarking: NegativeMarkingScheme;
  questionIds: string[];
  answers: Record<string, number>;
  durationSeconds: number;
}): Promise<{
  grade: ExamGradeResult;
  attempt: ExamAttemptRecord;
  profile: PublicExamProfile;
}> {
  return examApiFetch('/public/exam/attempts', {
    method: 'POST',
    body: payload,
    auth: true,
  });
}

export async function toggleExamBookmarkApi(questionId: string): Promise<{
  bookmarked: boolean;
  bookmarkedQuestionIds: string[];
}> {
  return examApiFetch('/public/exam/bookmarks/toggle', {
    method: 'POST',
    body: { questionId },
    auth: true,
  });
}

export async function fetchExamLeaderboard(
  track: ExamTrackId | 'all' = 'all',
): Promise<{
  leaderboard: ExamLeaderboardRow[];
  totalLearners: number;
  totalAttempts: number;
}> {
  const q = track && track !== 'all' ? `?track=${encodeURIComponent(track)}` : '';
  return examApiFetch(`/public/exam/leaderboard${q}`);
}
