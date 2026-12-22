import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CURATED_MODEL_TESTS,
  EXAM_QUESTION_BANK,
  EXAM_TRACKS,
} from '../src/lib/examQuestionBank';
import {
  buildConfigFromModelTest,
  buildExamSessionQuestions,
  computeNextStreak,
  filterExamQuestions,
  formatExamTimer,
  getExamLeagueForXp,
  gradeExamSubmission,
} from '../src/lib/examEngine';
import {
  examHubService,
  normalizeBdMobileNumber,
  normalizeExamIdentifier,
} from '../server/services/examHubService';
import { mmsRepository } from '../server/repositories/mmsRepository';
import { rowsToState, stateToRows } from '../server/repositories/stateMapping';

describe('Mentorium Exam Hub — Question Bank & Pure Engine', () => {
  it('validates all curated questions and model tests have clean bilingual structure', () => {
    assert.ok(EXAM_QUESTION_BANK.length >= 65, 'Expected rich curated question bank');
    const seenIds = new Set<string>();
    const trackCounts = new Map<string, number>();

    for (const q of EXAM_QUESTION_BANK) {
      assert.ok(!seenIds.has(q.id), `Duplicate question id: ${q.id}`);
      seenIds.add(q.id);
      assert.equal(q.optionsBn.length, 4);
      assert.equal(q.optionsEn.length, 4);
      assert.ok(q.correctIndex >= 0 && q.correctIndex <= 3);
      assert.ok(q.questionBn.trim().length > 5);
      assert.ok(q.questionEn.trim().length > 5);
      assert.ok(q.explanationBn.trim().length > 5);
      assert.ok(q.explanationEn.trim().length > 5);
      trackCounts.set(q.track, (trackCounts.get(q.track) ?? 0) + 1);
    }

    for (const track of EXAM_TRACKS) {
      assert.ok(
        (trackCounts.get(track.id) ?? 0) >= 12,
        `Track ${track.id} should have at least 12 questions`,
      );
    }

    for (const model of CURATED_MODEL_TESTS) {
      const picked = buildExamSessionQuestions(buildConfigFromModelTest(model), { seed: 42 });
      assert.ok(
        picked.length >= Math.min(model.questionCount, 6),
        `Model test ${model.id} must yield questions`,
      );
    }
  });

  it('grades submissions accurately with 0, -0.25, and -0.50 negative marking', () => {
    const sample = EXAM_QUESTION_BANK.slice(0, 5);
    const ids = sample.map((q) => q.id);
    // 3 correct, 1 wrong, 1 skipped
    const answers: Record<string, number> = {
      [sample[0].id]: sample[0].correctIndex,
      [sample[1].id]: sample[1].correctIndex,
      [sample[2].id]: sample[2].correctIndex,
      [sample[3].id]: (sample[3].correctIndex + 1) % 4,
    };

    const gZero = gradeExamSubmission({
      questionIds: ids,
      answers,
      negativeMarking: 0,
      durationSeconds: 120,
    });
    assert.equal(gZero.correctCount, 3);
    assert.equal(gZero.wrongCount, 1);
    assert.equal(gZero.skippedCount, 1);
    assert.equal(gZero.negativePenalty, 0);
    assert.equal(gZero.netScore, 3);
    assert.equal(gZero.accuracy, 75);
    assert.deepEqual(gZero.wrongQuestionIds, [sample[3].id]);

    const gQuarter = gradeExamSubmission({
      questionIds: ids,
      answers,
      negativeMarking: 0.25,
      durationSeconds: 120,
    });
    assert.equal(gQuarter.negativePenalty, 0.25);
    assert.equal(gQuarter.netScore, 2.75);
    assert.equal(gQuarter.percentage, 55);

    const gHalf = gradeExamSubmission({
      questionIds: ids,
      answers,
      negativeMarking: 0.5,
      durationSeconds: 120,
    });
    assert.equal(gHalf.negativePenalty, 0.5);
    assert.equal(gHalf.netScore, 2.5);
  });

  it('filters questions by track, subject, difficulty, search, and mistake IDs', () => {
    const hscPhysics = filterExamQuestions({
      track: 'hsc',
      subjectIds: ['physics'],
    });
    assert.ok(hscPhysics.length >= 4);
    assert.ok(hscPhysics.every((q) => q.track === 'hsc' && q.subjectId === 'physics'));

    const searchRes = filterExamQuestions({ search: 'BUET' });
    assert.ok(searchRes.length >= 2);

    const mistakeDrill = buildExamSessionQuestions(
      {
        mode: 'mistakes',
        titleBn: 'ভুলের খাতা',
        titleEn: 'Mistakes',
        track: 'all',
        subjectIds: [],
        difficulty: 'all',
        questionCount: 10,
        durationMinutes: 5,
        negativeMarking: 0,
      },
      { mistakeIds: [EXAM_QUESTION_BANK[0].id, EXAM_QUESTION_BANK[5].id], seed: 7 },
    );
    assert.equal(mistakeDrill.length, 2);
  });

  it('computes daily streaks, XP league tiers, and mm:ss timers cleanly', () => {
    assert.equal(computeNextStreak(undefined, 0, '2026-12-20'), 1);
    assert.equal(computeNextStreak('2026-12-20', 3, '2026-12-20'), 3);
    assert.equal(computeNextStreak('2026-12-19', 3, '2026-12-20'), 4);
    assert.equal(computeNextStreak('2026-12-15', 5, '2026-12-20'), 1);

    assert.equal(getExamLeagueForXp(0), 'Bronze');
    assert.equal(getExamLeagueForXp(180), 'Silver');
    assert.equal(getExamLeagueForXp(450), 'Gold');
    assert.equal(getExamLeagueForXp(900), 'Sapphire');
    assert.equal(getExamLeagueForXp(1600), 'Champion');

    assert.equal(formatExamTimer(0), '00:00');
    assert.equal(formatExamTimer(125), '02:05');
  });
});

describe('Mentorium Exam Hub — Mobile-Only Auth, Secure Service & Persistence', () => {
  it('validates Bangladeshi mobile numbers strictly and rejects emails or invalid prefixes', () => {
    assert.equal(normalizeBdMobileNumber('01712345678'), '01712345678');
    assert.equal(normalizeBdMobileNumber('+8801712345678'), '01712345678');
    assert.equal(normalizeBdMobileNumber('880 1812-345678'), '01812345678');
    assert.equal(normalizeBdMobileNumber('০১৯১২৩৪৫৬৭৮'), '01912345678');
    assert.equal(normalizeBdMobileNumber('student@example.com'), null);
    assert.equal(normalizeBdMobileNumber('01212345678'), null);
    assert.equal(normalizeBdMobileNumber('0171234'), null);
    assert.equal(normalizeExamIdentifier('+8801712345678').phone, '01712345678');
  });

  it('registers via mobile only, authenticates, grades authoritatively, hides phone on leaderboard, and exposes leads to admin', async () => {
    await mmsRepository.ensureHydrated({ allowDuringTestingMode: true });
    const prevTesting = mmsRepository.isTestingMode();
    if (!prevTesting) {
      await mmsRepository.setTestingMode(true, 'Exam Hub Test');
    }

    const tail = String(Date.now()).slice(-8);
    const uniqueMobile = `017${tail}`;
    try {
      // Email registration must be rejected
      await assert.rejects(
        () =>
          examHubService.registerLearner({
            fullName: 'Email Attempt',
            identifier: 'email_only@example.com',
            password: 'StrongPassword123',
            targetTrack: 'hsc',
          }),
        /mobile number/i,
      );

      const reg = await examHubService.registerLearner({
        fullName: 'Nafis Rahman',
        identifier: `+88${uniqueMobile}`,
        password: 'StrongPassword123',
        targetTrack: 'hsc',
        institutionName: 'Dhaka College',
      });
      assert.ok(reg.token.includes('.'));
      assert.equal(reg.profile.fullName, 'Nafis Rahman');
      assert.equal(reg.profile.identifier, uniqueMobile);
      assert.equal(reg.profile.targetTrack, 'hsc');

      await assert.rejects(
        () =>
          examHubService.registerLearner({
            fullName: 'Duplicate User',
            identifier: uniqueMobile,
            password: 'AnotherPassword123',
            targetTrack: 'ssc',
          }),
        /already exists/i,
      );

      await assert.rejects(
        () =>
          examHubService.loginLearner({
            identifier: uniqueMobile,
            password: 'WrongPassword',
          }),
        /incorrect/i,
      );

      const login = await examHubService.loginLearner({
        identifier: uniqueMobile,
        password: 'StrongPassword123',
      });
      const verified = examHubService.verifyExamToken(login.token);
      assert.ok(verified);
      assert.equal(verified!.accountId, reg.profile.accountId);

      // Submit an exam: 2 correct + 1 wrong
      const q0 = EXAM_QUESTION_BANK[0];
      const q1 = EXAM_QUESTION_BANK[1];
      const q2 = EXAM_QUESTION_BANK[2];

      const sub1 = await examHubService.submitAttempt(reg.profile.accountId, {
        mode: 'custom',
        titleBn: 'টেস্ট ১',
        titleEn: 'Test 1',
        track: 'hsc',
        negativeMarking: 0.25,
        questionIds: [q0.id, q1.id, q2.id],
        answers: {
          [q0.id]: q0.correctIndex,
          [q1.id]: q1.correctIndex,
          [q2.id]: (q2.correctIndex + 1) % 4,
        },
        durationSeconds: 95,
      });

      assert.equal(sub1.grade.netScore, 1.75);
      assert.equal(sub1.profile.streakDays, 1);
      assert.equal(sub1.profile.examsCompleted, 1);
      assert.ok(sub1.profile.mistakeQuestionIds.includes(q2.id));

      // Re-test missed question and answer correctly -> graduates out of mistake notebook
      const sub2 = await examHubService.submitAttempt(reg.profile.accountId, {
        mode: 'mistakes',
        titleBn: 'ভুলের খাতা',
        titleEn: 'Mistake Drill',
        track: 'hsc',
        negativeMarking: 0,
        questionIds: [q2.id],
        answers: { [q2.id]: q2.correctIndex },
        durationSeconds: 20,
      });
      assert.ok(!sub2.profile.mistakeQuestionIds.includes(q2.id));

      // Bookmark toggle
      const bm1 = await examHubService.toggleBookmark(reg.profile.accountId, q0.id);
      assert.equal(bm1.bookmarked, true);
      const bm2 = await examHubService.toggleBookmark(reg.profile.accountId, q0.id);
      assert.equal(bm2.bookmarked, false);

      // Public leaderboard privacy check (phone & credentials strictly omitted)
      const lb = examHubService.getLeaderboard('hsc');
      const row = lb.leaderboard.find((r) => r.accountId === reg.profile.accountId);
      assert.ok(row, 'Submitted learner should appear on HSC leaderboard');
      assert.equal(row!.displayName, 'Nafis Rahman');
      assert.equal((row as unknown as Record<string, unknown>).passwordHash, undefined);
      assert.equal((row as unknown as Record<string, unknown>).identifier, undefined);
      assert.equal((row as unknown as Record<string, unknown>).phone, undefined);

      // Admin leads directory check (exposes mobile for promotional outreach, never passwordHash)
      const adminLeads = examHubService.listRegisteredLearnersForAdmin({
        track: 'hsc',
        search: uniqueMobile,
      });
      assert.equal(adminLeads.length, 1);
      assert.equal(adminLeads[0].phone, uniqueMobile);
      assert.equal(adminLeads[0].examsCompleted, 2);
      assert.equal((adminLeads[0] as unknown as Record<string, unknown>).passwordHash, undefined);

      // Verify stateMapping round-trip preserves examHubData through mms_meta
      const liveDb = mmsRepository.load();
      const rows = stateToRows(liveDb as unknown as Record<string, unknown>);
      const metaRow = rows.mms_meta.find((r) => r.key === 'exam_hub_data');
      assert.ok(metaRow, 'exam_hub_data should serialize into mms_meta');
      const restored = rowsToState(rows);
      const restoredHub = restored.examHubData as { accounts: Array<{ accountId: string }> };
      assert.ok(restoredHub.accounts.some((a) => a.accountId === reg.profile.accountId));
    } finally {
      // Remove test account cleanly before restoring testing mode
      await mmsRepository.withWriteLock((db) => {
        if (db.examHubData) {
          db.examHubData.accounts = db.examHubData.accounts.filter(
            (a) => a.identifier !== uniqueMobile,
          );
          const validAccs = new Set(db.examHubData.accounts.map((a) => a.accountId));
          db.examHubData.attempts = db.examHubData.attempts.filter((att) =>
            validAccs.has(att.accountId),
          );
        }
      });
      if (!prevTesting) {
        await mmsRepository.setTestingMode(false, 'Exam Hub Test');
      }
    }
  });
});
