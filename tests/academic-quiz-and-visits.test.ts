import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACADEMIC_QUESTION_BANK,
  QUIZ_ROUND_LENGTH,
  QUIZ_SUBJECTS,
  calculateQuestionScore,
  selectQuizQuestions,
  sortQuizLeaderboard,
  validateLeaderboardSubmission,
  type QuizLeaderboardEntry,
} from '../src/lib/academicQuizEngine';
import {
  isPublicWebsiteVisitPath,
  normalizeVisitorToken,
  recordUniquePublicVisitorHash,
} from '../src/lib/publicVisitTracker';

test('Academic 3D Quiz Engine & Leaderboard Logic', async (t) => {
  await t.test('covers all 7 academic subjects with 6 valid bilingual questions each', () => {
    const individualSubjects = QUIZ_SUBJECTS.filter((s) => s.id !== 'ALL');
    assert.equal(individualSubjects.length, 7);

    for (const subj of individualSubjects) {
      const qs = selectQuizQuestions(subj.id, QUIZ_ROUND_LENGTH);
      assert.equal(qs.length, QUIZ_ROUND_LENGTH, `Subject ${subj.id} must have 6 questions`);
      for (const q of qs) {
        assert.equal(q.optionsBn.length, 4);
        assert.equal(q.optionsEn.length, 4);
        assert.ok(q.correctIndex >= 0 && q.correctIndex <= 3);
      }
    }

    const mix = selectQuizQuestions('ALL', QUIZ_ROUND_LENGTH);
    assert.equal(mix.length, QUIZ_ROUND_LENGTH);
    assert.ok(ACADEMIC_QUESTION_BANK.length >= 42);
  });

  await t.test('calculates speed + streak bonuses accurately and rejects tampered scores', () => {
    assert.equal(calculateQuestionScore(false, 12, 0), 0);
    assert.equal(calculateQuestionScore(true, 15, 1), 150);
    assert.equal(calculateQuestionScore(true, 15, 4), 180);

    const valid = validateLeaderboardSubmission({
      playerName: '  আরিফ হাসান  ',
      className: 'Class 10',
      subject: 'MATH',
      score: 740,
      correctCount: 5,
      totalQuestions: 6,
      maxStreak: 4,
    });
    assert.equal(valid.valid, true);
    if (valid.valid) {
      assert.equal(valid.sanitized.playerName, 'আরিফ হাসান');
      assert.equal(valid.sanitized.score, 740);
    }

    // Tampered score higher than correctCount * 180 must be rejected
    const tampered = validateLeaderboardSubmission({
      playerName: 'Hacker',
      subject: 'MATH',
      score: 9999,
      correctCount: 2,
      totalQuestions: 6,
      maxStreak: 2,
    });
    assert.equal(tampered.valid, false);
  });

  await t.test('sorts leaderboard strictly by score descending, then accuracy', () => {
    const raw: QuizLeaderboardEntry[] = [
      {
        entryId: '1',
        playerName: 'Nadia',
        subject: 'ICT',
        score: 520,
        correctCount: 4,
        totalQuestions: 6,
        maxStreak: 2,
        createdAt: '2026-12-01T10:00:00Z',
      },
      {
        entryId: '2',
        playerName: 'Tanvir',
        subject: 'MATH',
        score: 860,
        correctCount: 6,
        totalQuestions: 6,
        maxStreak: 6,
        createdAt: '2026-12-01T11:00:00Z',
      },
      {
        entryId: '3',
        playerName: 'Rafi',
        subject: 'PHYSICS',
        score: 520,
        correctCount: 5,
        totalQuestions: 6,
        maxStreak: 3,
        createdAt: '2026-12-01T09:00:00Z',
      },
    ];
    const sorted = sortQuizLeaderboard(raw);
    assert.deepEqual(
      sorted.map((e) => e.playerName),
      ['Tanvir', 'Rafi', 'Nadia']
    );
  });
});

test('Public-Only Unique Visit Counter Logic', async (t) => {
  await t.test('strictly blocks MMS, admin, portal, and API paths from counting', () => {
    assert.equal(isPublicWebsiteVisitPath('/'), true);
    assert.equal(isPublicWebsiteVisitPath('/index.html'), true);
    assert.equal(isPublicWebsiteVisitPath('/mms-administration'), false);
    assert.equal(isPublicWebsiteVisitPath('/mms-administration/expenses'), false);
    assert.equal(isPublicWebsiteVisitPath('/admin'), false);
    assert.equal(isPublicWebsiteVisitPath('/portal'), false);
    assert.equal(isPublicWebsiteVisitPath('/student/dashboard'), false);
    assert.equal(isPublicWebsiteVisitPath('/api/v1/public/website'), false);
  });

  await t.test('deduplicates repeat visits from the same visitor and counts distinct public visitors', () => {
    const hashes: string[] = [];

    // First public visit
    const v1 = recordUniquePublicVisitorHash(hashes, 'hash_user_alpha', '/');
    assert.equal(v1.counted, true);
    assert.equal(v1.isNewVisitor, true);
    assert.equal(v1.uniqueVisits, 1);

    // Repeat visit by same user -> NOT double-counted
    const v1Repeat = recordUniquePublicVisitorHash(hashes, 'hash_user_alpha', '/');
    assert.equal(v1Repeat.counted, true);
    assert.equal(v1Repeat.isNewVisitor, false);
    assert.equal(v1Repeat.uniqueVisits, 1);

    // Staff visiting MMS -> NOT counted even with a brand new hash!
    const mmsVisit = recordUniquePublicVisitorHash(hashes, 'hash_staff_daily', '/mms-administration');
    assert.equal(mmsVisit.counted, false);
    assert.equal(mmsVisit.isNewVisitor, false);
    assert.equal(mmsVisit.uniqueVisits, 1);

    // Second unique public visitor -> increments to 2
    const v2 = recordUniquePublicVisitorHash(hashes, 'hash_user_beta', '/');
    assert.equal(v2.counted, true);
    assert.equal(v2.isNewVisitor, true);
    assert.equal(v2.uniqueVisits, 2);

    assert.equal(normalizeVisitorToken('abc'), null);
    assert.equal(normalizeVisitorToken('valid_uuid_12345678'), 'valid_uuid_12345678');
    assert.equal(normalizeVisitorToken('bad<script>token'), null);
  });
});
