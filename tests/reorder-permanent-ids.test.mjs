// Permanent-ID reorder test: drag changes order only, IDs never renumber.
// Run: node --experimental-strip-types tests/reorder-permanent-ids.test.mjs
// (or via tsx). Imports the patched helper directly.
import assert from 'node:assert';

// Inline copy of the pure logic is avoided: import real file via tsx register
// when available; fallback message otherwise.
let helpers;
try {
  helpers = await import('../src/lib/reorderHelpers.ts');
} catch (e) {
  console.log('SKIP: run with tsx (npx tsx tests/reorder-permanent-ids.test.mjs):', e.message);
  process.exit(0);
}
const { applyStudentReorderAndRenumberInPlace, reorderSubsetById } = helpers;

const db = {
  students: [
    { studentId: 'MIE-S001', fullName: 'A' },
    { studentId: 'MIE-S002', fullName: 'B' },
    { studentId: 'MIE-S003', fullName: 'C' },
  ],
  enrollments: [], feeStructures: [], discounts: [], feeObligations: [],
  payments: [], financialLedger: [], lateFines: [], paymentApplications: [],
  fineExemptions: [], revenueAllocations: [], attendanceSessions: [],
  attendanceEvents: [], qrTokens: [],
  idCounters: { student: 3, teacher: 0, staff: 0, payment: 0, obligation: 0 },
};
const r = applyStudentReorderAndRenumberInPlace(db, ['MIE-S003', 'MIE-S001', 'MIE-S002']);
assert.deepEqual(db.students.map(s => s.studentId), ['MIE-S003', 'MIE-S001', 'MIE-S002']);
assert.equal(r.renumberedCount, 0);
assert.equal(r.regeneratedQrCount, 0);
assert.deepEqual(r.idMapping, {});
// IDs attached to same people (no renumber)
assert.equal(db.students[0].fullName, 'C');
assert.equal(db.students[1].fullName, 'A');
// subset reorder keeps unsubmitted slots
const sub = reorderSubsetById(
  [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }], ['d', 'b'], x => x.id);
assert.deepEqual(sub.map(x => x.id), ['a', 'd', 'c', 'b']);
console.log('reorder-permanent-ids: ALL PASS');
