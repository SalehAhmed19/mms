import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createStudentPayloadSchema,
  normalizeNewStudentInput,
  updateStudentPayloadSchema,
} from '../src/lib/studentValidation';

test('createStudentPayloadSchema accepts name-only student creation with all other fields omitted or blank', () => {
  const minimal = createStudentPayloadSchema.parse({ fullName: 'Nadia Akter' });
  const normalized = normalizeNewStudentInput(minimal);

  assert.equal(normalized.fullName, 'Nadia Akter');
  assert.equal(normalized.dateOfBirth, '');
  assert.equal(normalized.gender, undefined);
  assert.equal(normalized.institution, '');
  assert.equal(normalized.currentClass, '');
  assert.equal(normalized.presentAddress, '');
  assert.equal(normalized.guardianName, '');
  assert.equal(normalized.guardianPhone, '');
  assert.equal(normalized.guardianWhatsapp, '');
  assert.equal(normalized.academicGroup, 'General');
  assert.equal(normalized.status, 'Active');
  assert.deepEqual(normalized.batchIds, []);

  // Also accepts explicit empty strings from form inputs
  const emptyForm = createStudentPayloadSchema.parse({
    fullName: '  Tariqul Islam  ',
    dateOfBirth: '',
    gender: '',
    presentAddress: '',
    institution: '',
    academicLevel: '',
    currentClass: '',
    sessionId: '',
    academicGroup: '',
    guardianName: '',
    guardianRelationship: '',
    guardianPhone: '',
    guardianWhatsapp: '',
    admissionDate: '',
    monthlyFeeOverride: '',
    portalPassword: '',
  });
  const normEmpty = normalizeNewStudentInput(emptyForm);
  assert.equal(normEmpty.fullName, 'Tariqul Islam');
  assert.equal(normEmpty.gender, undefined);
  assert.equal(normEmpty.monthlyFeeOverride, undefined);
});

test('createStudentPayloadSchema still rejects missing or too-short fullName and short portalPassword', () => {
  assert.throws(() => createStudentPayloadSchema.parse({}));
  assert.throws(() => createStudentPayloadSchema.parse({ fullName: '   ' }));
  assert.throws(() => createStudentPayloadSchema.parse({ fullName: 'A' }));
  assert.throws(() => createStudentPayloadSchema.parse({ fullName: 'Nadia Akter', portalPassword: '123' }));
});

test('updateStudentPayloadSchema supports partial document updates later without overwriting omitted fields', () => {
  const partialPatch = updateStudentPayloadSchema.parse({
    institution: 'Viqarunnisa Noon School',
    currentClass: 'Class 9',
    guardianPhone: '01711223344',
  });

  assert.equal(partialPatch.institution, 'Viqarunnisa Noon School');
  assert.equal(partialPatch.currentClass, 'Class 9');
  assert.equal(partialPatch.guardianPhone, '01711223344');
  // Crucial: omitted keys must NOT be injected as empty defaults on PATCH
  assert.equal('fullName' in partialPatch, false);
  assert.equal('presentAddress' in partialPatch, false);
  assert.equal('guardianName' in partialPatch, false);
  assert.equal('status' in partialPatch, false);
  assert.equal('batchIds' in partialPatch, false);

  // Explicit clearing of monthlyFeeOverride via null still works
  const clearOverride = updateStudentPayloadSchema.parse({ monthlyFeeOverride: null });
  assert.equal(clearOverride.monthlyFeeOverride, null);
});
