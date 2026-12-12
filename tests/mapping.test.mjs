/**
 * Phase A core tests — run with:  node --test backend/tests/mapping.test.mjs
 * (Node >= 22.6 strips types from the imported .ts modules natively.)
 * No network: the Supabase client is exercised through a fake fetch.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  COLUMNS,
  PRIMARY_KEYS,
  TABLE_ORDER,
  diffRows,
  orderClauseFor,
  rowsToState,
  stateToRows,
} from '../server/repositories/stateMapping.ts';
import {
  SupabaseError,
  createSupabaseClient,
} from '../server/repositories/supabaseClient.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(
  join(HERE, '..', '..', 'import', 'fixture-state.json'), 'utf8'));
const NOW = '2026-12-12T00:00:00.000Z';

/** Fixture minus the documented normalisations (see stateMapping header). */
function expectedRoundTrip(state) {
  const copy = structuredClone(state);
  delete copy._comment;
  for (const s of copy.students) delete s.legacyUnknownField;
  // Normalisation 3: '' in a nullable reference column becomes absent.
  for (const a of copy.attendanceSessions) if (a.qrTokenId === '') delete a.qrTokenId;
  copy.publicVisitorHashes = [...new Set(copy.publicVisitorHashes)];
  return copy;
}

test('schema coverage: 45 tables, every table has columns + PK', () => {
  assert.equal(TABLE_ORDER.length, 45);
  assert.equal(new Set(TABLE_ORDER).size, 45);
  for (const table of TABLE_ORDER) {
    assert.ok(COLUMNS[table]?.size > 0, `${table} columns`);
    assert.ok(COLUMNS[table].has(PRIMARY_KEYS[table]), `${table} PK in columns`);
  }
});

test('round-trip on fixture-state.json is lossless (documented normalisations aside)', () => {
  const rows = stateToRows(fixture, { now: NOW });
  const back = rowsToState(rows);
  assert.deepStrictEqual(back, expectedRoundTrip(fixture));
});

test('installments explode and reassemble (teacher + expense)', () => {
  const rows = stateToRows(fixture, { now: NOW });
  // Fixture: settlement 500+400+200, salary 2000+1000 (per MIGRATION-PLAN).
  assert.equal(rows.teacher_payment_entries.length, 5);
  const settlementEntries = rows.teacher_payment_entries
    .filter((r) => r.settlement_id);
  const salaryEntries = rows.teacher_payment_entries.filter((r) => r.salary_id);
  assert.equal(settlementEntries.reduce((a, r) => a + r.amount, 0), 1100);
  assert.equal(salaryEntries.reduce((a, r) => a + r.amount, 0), 3000);
  for (const r of rows.teacher_payment_entries) {
    assert.ok(Boolean(r.settlement_id) !== Boolean(r.salary_id), 'XOR parent');
    assert.ok(r.entry_date, 'date -> entry_date');
  }
  assert.equal(rows.expense_payment_entries.length, 2);

  const back = rowsToState(rows);
  const settlement = back.teacherSettlements.find((s) => s.payments?.length);
  assert.deepStrictEqual(settlement.payments.map((p) => p.amount), [500, 400, 200]);
  assert.equal(settlement.payments[0].date, '2026-12-03');
  assert.ok(!('entryDate' in settlement.payments[0]));
  assert.deepStrictEqual(back.expenses[0].paymentHistory.map((p) => p.amount), [500, 200]);
});

test('nickname + nicknameEn survive (Bangla SMS name + English LCD name)', () => {
  const state = structuredClone(fixture);
  state.students[0].nickname = 'ওয়ান';
  state.students[0].nicknameEn = 'One';
  const rows = stateToRows(state, { now: NOW });
  assert.equal(rows.students[0].nickname, 'ওয়ান');
  assert.equal(rows.students[0].nickname_en, 'One');
  const back = rowsToState(rows);
  assert.equal(back.students[0].nickname, 'ওয়ান');
  assert.equal(back.students[0].nicknameEn, 'One');
});

test('settings / meta / counters round-trip', () => {
  const rows = stateToRows(fixture, { now: NOW });
  assert.deepStrictEqual(rows.system_settings[0].data, fixture.systemSettings);
  assert.deepStrictEqual(rows.website_settings[0].data, fixture.websiteSettings);
  const meta = Object.fromEntries(rows.mms_meta.map((r) => [r.key, r.value]));
  assert.equal(meta.state_version, String(fixture.stateVersion));
  const back = rowsToState(rows);
  assert.equal(back.version, fixture.version);
  assert.equal(back.stateVersion, fixture.stateVersion);
  assert.equal(back.bootstrapped, fixture.bootstrapped);
  assert.deepStrictEqual(back.idCounters, fixture.idCounters);
});

test('reorder changes ONLY sort_order — permanent IDs unchanged', () => {
  const before = stateToRows(fixture, { now: NOW });
  const reordered = structuredClone(fixture);
  reordered.students.reverse();
  reordered.subjects.reverse();
  const after = stateToRows(reordered, { now: NOW });

  // Same ID sets in both tables.
  for (const table of ['students', 'subjects']) {
    assert.deepStrictEqual(
      after[table].map((r) => r[PRIMARY_KEYS[table]]).sort(),
      before[table].map((r) => r[PRIMARY_KEYS[table]]).sort(),
    );
  }
  const diff = diffRows(before, after);
  assert.deepStrictEqual(Object.keys(diff.deletes), []);
  assert.deepStrictEqual(Object.keys(diff.upserts).sort(), ['students', 'subjects']);
  // Every upserted row differs from its previous version in sort_order only.
  for (const [table, changed] of Object.entries(diff.upserts)) {
    const pk = PRIMARY_KEYS[table];
    for (const row of changed) {
      const prev = before[table].find((r) => r[pk] === row[pk]);
      const { sort_order: _a, ...restNew } = row;
      const { sort_order: _b, ...restPrev } = prev;
      assert.deepStrictEqual(restNew, restPrev, `${table} ${row[pk]} content unchanged`);
      assert.notEqual(row.sort_order, prev.sort_order);
    }
  }
  // Hydrate order follows sort_order, IDs intact.
  const back = rowsToState(after);
  assert.deepStrictEqual(
    back.students.map((s) => s.studentId),
    fixture.students.map((s) => s.studentId).reverse(),
  );
});

test('hydrate sorts sortable collections by sort_order regardless of row order', () => {
  const rows = stateToRows(fixture, { now: NOW });
  rows.students.reverse(); // simulate unordered SELECT result
  const back = rowsToState(rows);
  assert.deepStrictEqual(
    back.students.map((s) => s.studentId),
    fixture.students.map((s) => s.studentId),
  );
  assert.ok(!('sortOrder' in back.students[0]), 'sort_order not leaked into state');
  assert.match(orderClauseFor('students'), /^sort_order\.asc,student_id\.asc$/);
});

test('dirty-diff: unchanged state writes nothing (even with a new clock)', () => {
  const a = stateToRows(fixture, { now: NOW });
  const b = stateToRows(fixture, { now: '2027-01-01T00:00:00.000Z' });
  assert.equal(diffRows(a, b).isEmpty, true);
});

test('dirty-diff: one field change upserts exactly one row; removal deletes', () => {
  const before = stateToRows(fixture, { now: NOW });
  const mutated = structuredClone(fixture);
  mutated.students[0].guardianPhone = '01999999999';
  mutated.enrollments = mutated.enrollments.slice(1);
  mutated.stateVersion = fixture.stateVersion + 1;
  const diff = diffRows(before, stateToRows(mutated, { now: NOW }));
  // enrollments also upserts: removing row 0 shifts sort_order of the rest.
  assert.deepStrictEqual(
    Object.keys(diff.upserts).sort(), ['enrollments', 'mms_meta', 'students']);
  assert.equal(diff.upserts.students.length, 1);
  assert.equal(diff.upserts.students[0].guardian_phone, '01999999999');
  assert.deepStrictEqual(diff.deletes, {
    enrollments: [fixture.enrollments[0].enrollmentId],
  });
});

test('dirty-diff: DB nulls / numeric strings compare equal to state values', () => {
  const before = stateToRows(fixture, { now: NOW });
  const fromDb = structuredClone(before);
  fromDb.students[0].nickname_en = null; // absent in state, null from Postgres
  fromDb.payments[0].total_amount = String(fromDb.payments[0].total_amount);
  assert.equal(diffRows(fromDb, before).isEmpty, true);
});

// ---------------------------------------------------------------------------
// Supabase client (fake fetch, no network)
// ---------------------------------------------------------------------------
function fakeFetch(handler) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    return handler(url, init, calls.length);
  };
  return { impl, calls };
}
const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (body === null ? '' : JSON.stringify(body)),
});

test('client: sb_secret_ key is apikey-only; legacy JWT also sends Bearer', async () => {
  for (const [key, expectAuth] of [['sb_secret_test', false], ['eyJlegacy.jwt', true]]) {
    const { impl, calls } = fakeFetch(() => jsonResponse([]));
    const client = createSupabaseClient({
      url: 'https://example.supabase.co/', key, fetchImpl: impl,
    });
    await client.selectAll('students', 'sort_order.asc,student_id.asc');
    assert.equal(calls[0].init.headers.apikey, key);
    assert.equal('Authorization' in calls[0].init.headers, expectAuth);
    assert.match(calls[0].url, /^https:\/\/example\.supabase\.co\/rest\/v1\/students\?/);
  }
});

test('client: selectAll paginates past the 1000-row PostgREST cap', async () => {
  const page = (n, from) => Array.from({ length: n }, (_, i) => ({ id: from + i }));
  const { impl, calls } = fakeFetch((url, init, nth) =>
    jsonResponse(nth === 1 ? page(1000, 0) : page(3, 1000)));
  const client = createSupabaseClient({
    url: 'https://example.supabase.co', key: 'sb_secret_test', fetchImpl: impl,
  });
  const rows = await client.selectAll('attendance_sessions');
  assert.equal(rows.length, 1003);
  assert.equal(calls[0].init.headers.Range, '0-999');
  assert.equal(calls[1].init.headers.Range, '1000-1999');
});

test('client: upsert/delete shapes and typed errors', async () => {
  const { impl, calls } = fakeFetch((url) =>
    url.includes('fee_obligations')
      ? jsonResponse({ message: 'duplicate key', code: '23505' }, 409)
      : jsonResponse(null, 201));
  const client = createSupabaseClient({
    url: 'https://example.supabase.co', key: 'sb_secret_test', fetchImpl: impl,
  });
  await client.upsert('students', [{ student_id: 'MIE-S001' }], 'student_id');
  assert.match(calls[0].url, /students\?on_conflict=student_id$/);
  assert.match(calls[0].init.headers.Prefer, /resolution=merge-duplicates/);

  await client.deleteByIds('enrollments', 'enrollment_id', ['ENR-001', 'ENR-002']);
  assert.equal(calls[1].init.method, 'DELETE');
  assert.match(decodeURIComponent(calls[1].url), /enrollment_id=in\.\("ENR-001","ENR-002"\)/);

  await assert.rejects(
    client.upsert('fee_obligations', [{ obligation_id: 'OBL-1' }], 'obligation_id'),
    (err) => err instanceof SupabaseError && err.status === 409 && err.code === '23505',
  );
});

test('client: missing env config fails loudly, no hardcoded fallback', () => {
  const saved = { ...process.env };
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SECRET_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    assert.throws(() => createSupabaseClient(), SupabaseError);
  } finally {
    Object.assign(process.env, saved);
  }
});
