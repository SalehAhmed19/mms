import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCourseDioramaTheme, createBurstParticles } from '../src/lib/courseThemes';

test('classifyCourseDioramaTheme matches ICT, Science, Exam Prep, Math, and Language courses accurately', () => {
  assert.equal(
    classifyCourseDioramaTheme({
      name: 'HSC ICT Intensive Program',
      category: 'HSC ICT',
      subjectNames: ['HSC ICT'],
    }),
    'ict'
  );

  assert.equal(
    classifyCourseDioramaTheme({
      name: 'Class 9–10 Science Comprehensive',
      category: 'Class 9-10',
      description: 'Complete board curriculum coverage with weekly model tests.',
      subjectNames: ['General Mathematics', 'Physics', 'Chemistry'],
    }),
    'science'
  );

  assert.equal(
    classifyCourseDioramaTheme({
      name: 'SSC Special Preparation Cohort',
      category: 'SSC Special Preparation',
      description: 'Exam-focused revision and past paper drills for SSC candidates.',
      subjectNames: ['General Mathematics', 'Physics'],
    }),
    'exam'
  );

  assert.equal(
    classifyCourseDioramaTheme({
      name: 'Class 6–8 Foundation Track',
      description: 'Strong conceptual foundation in Mathematics and English.',
      subjectNames: ['General Mathematics', 'English 1st & 2nd Paper'],
    }),
    'math'
  );

  assert.equal(
    classifyCourseDioramaTheme({
      name: 'Spoken English & Creative Writing',
      category: 'Language',
    }),
    'language'
  );
});

test('classifyCourseDioramaTheme falls back cleanly across themes when metadata is generic', () => {
  assert.equal(classifyCourseDioramaTheme({ name: 'General Mentoring' }, 0), 'science');
  assert.equal(classifyCourseDioramaTheme({ name: 'General Mentoring' }, 1), 'ict');
  assert.equal(classifyCourseDioramaTheme({ name: 'General Mentoring' }, 2), 'exam');
});

test('createBurstParticles returns bounded, themed burst particle specs', () => {
  const ictBurst = createBurstParticles('ict', 3, 8);
  assert.equal(ictBurst.length, 8);
  assert.ok(ictBurst.every((p) => Number.isFinite(p.dx) && Number.isFinite(p.dy)));
  assert.ok(ictBurst.some((p) => p.symbol === '</>' || p.symbol === '01' || p.symbol === '{ }'));

  const clamped = createBurstParticles('math', 1, 999);
  assert.equal(clamped.length, 20);
});
