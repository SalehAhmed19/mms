import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeMentoriumNfcPayload,
  evaluateZeroConflictScan,
  isValidNfcUid,
  normalizeNfcUid,
  parseAttendanceIdentifier,
} from '../src/lib/nfcHelpers';
import { authService } from '../server/services/authService';
import { mmsService } from '../server/services/mmsService';
import { mmsRepository } from '../server/repositories/mmsRepository';
import type { AttendanceSession, PublicUser } from '../src/types/mms';

test('normalizeNfcUid normalizes MIFARE Classic 1K hex formats and preserves USB decimal IDs', () => {
  assert.equal(normalizeNfcUid('04:a1:2b:3c'), '04:A1:2B:3C');
  assert.equal(normalizeNfcUid('04-a1-2b-3c'), '04:A1:2B:3C');
  assert.equal(normalizeNfcUid('04a12b3c'), '04:A1:2B:3C');
  assert.equal(normalizeNfcUid('04:a1:2b:3c:4d:5e:6f'), '04:A1:2B:3C:4D:5E:6F');
  assert.equal(normalizeNfcUid('0012345678'), '0012345678');
  assert.equal(isValidNfcUid('04:A1:2B:3C'), true);
  assert.equal(isValidNfcUid('ab'), false);
  assert.equal(isValidNfcUid('<script>alert(1)</script>'), false);
});

test('parseAttendanceIdentifier distinguishes MIE-NFC tokens, QR tokens, and hardware UIDs', () => {
  const payload = encodeMentoriumNfcPayload('MIE-QR-XYZ12345');
  assert.equal(payload, 'MIE-NFC:MIE-QR-XYZ12345');

  const fromNdef = parseAttendanceIdentifier(payload);
  assert.equal(fromNdef.kind, 'TOKEN');
  assert.equal(fromNdef.value, 'MIE-QR-XYZ12345');
  assert.equal(fromNdef.inferredMethod, 'NFC');

  const fromQr = parseAttendanceIdentifier('MIE-QR-XYZ12345');
  assert.equal(fromQr.kind, 'TOKEN');
  assert.equal(fromQr.value, 'MIE-QR-XYZ12345');
  assert.equal(fromQr.inferredMethod, 'QR');

  const fromUid = parseAttendanceIdentifier('04:a1:2b:3c');
  assert.equal(fromUid.kind, 'NFC_UID');
  assert.equal(fromUid.value, '04:A1:2B:3C');
  assert.equal(fromUid.inferredMethod, 'NFC');

  const fromUsbDecimal = parseAttendanceIdentifier('0012345678');
  assert.equal(fromUsbDecimal.kind, 'NFC_UID');
  assert.equal(fromUsbDecimal.value, '0012345678');
  assert.equal(fromUsbDecimal.inferredMethod, 'NFC');
});

test('evaluateZeroConflictScan prevents rapid double-taps and cleanly handles Smart Auto Entry -> Exit', () => {
  const baseMs = Date.parse('2026-12-04T04:00:00.000Z');

  // 1. Fresh student in AUTO mode -> ENTRY
  const d1 = evaluateZeroConflictScan({ requestedMode: 'AUTO', nowMs: baseMs });
  assert.equal(d1.outcome, 'RECORD_ENTRY');
  assert.equal(d1.resolvedEventType, 'ENTRY');

  const openSession: AttendanceSession = {
    attendanceId: 'ATT-20261204-MIE-S001',
    personId: 'MIE-S001',
    personName: 'Test Student',
    personType: 'STUDENT',
    date: '2026-12-04',
    entryTimestamp: new Date(baseMs).toISOString(),
    entryMethod: 'NFC',
    status: 'Incomplete Session',
    qrTokenId: 'QRT-1',
    createdAt: new Date(baseMs).toISOString(),
    updatedAt: new Date(baseMs).toISOString(),
  };

  // 2. Accidental double-tap 5 seconds later in AUTO mode -> safely ignored
  const d2 = evaluateZeroConflictScan({
    requestedMode: 'AUTO',
    existingSession: openSession,
    nowMs: baseMs + 5_000,
  });
  assert.equal(d2.outcome, 'DUPLICATE_IGNORED');
  assert.equal(d2.code, 'COOLDOWN_ACTIVE');

  // 3. Accidental double-tap 6 seconds later in explicit ENTRY mode -> safely ignored
  const d3 = evaluateZeroConflictScan({
    requestedMode: 'ENTRY',
    existingSession: openSession,
    nowMs: baseMs + 6_000,
  });
  assert.equal(d3.outcome, 'DUPLICATE_IGNORED');

  // 4. Tap 70 seconds later in AUTO mode -> cleanly transitions to EXIT
  const d4 = evaluateZeroConflictScan({
    requestedMode: 'AUTO',
    existingSession: openSession,
    nowMs: baseMs + 70_000,
  });
  assert.equal(d4.outcome, 'RECORD_EXIT');
  assert.equal(d4.resolvedEventType, 'EXIT');

  // 5. After EXIT, rapid tap 3 seconds later -> DUPLICATE_IGNORED; 30 seconds later -> ALREADY_COMPLETED
  const closedSession: AttendanceSession = {
    ...openSession,
    exitTimestamp: new Date(baseMs + 70_000).toISOString(),
    exitMethod: 'QR',
    status: 'Present',
  };
  const d5 = evaluateZeroConflictScan({
    requestedMode: 'EXIT',
    existingSession: closedSession,
    nowMs: baseMs + 73_000,
  });
  assert.equal(d5.outcome, 'DUPLICATE_IGNORED');

  const d6 = evaluateZeroConflictScan({
    requestedMode: 'AUTO',
    existingSession: closedSession,
    nowMs: baseMs + 100_000,
  });
  assert.equal(d6.outcome, 'CONFLICT');
  assert.equal(d6.code, 'ALREADY_COMPLETED');
});

async function withIsolatedTestAdmin<T>(fn: (actor: PublicUser) => Promise<T> | T): Promise<T> {
  const prevTesting = mmsRepository.isTestingMode();
  if (!prevTesting) {
    await mmsRepository.setTestingMode(true, 'NFC Test Runner');
  }
  try {
    let admin = mmsRepository
      .load()
      .users.find((u) => u.role === 'SUPER_ADMIN' && u.status === 'Active');
    if (!admin) {
      await mmsRepository.withWriteLock((draft) => {
        const nowIso = new Date().toISOString();
        draft.users.unshift({
          userId: 'USR-TEST-SUPER',
          email: 'nfc-test-admin@mentorium.local',
          fullName: 'NFC Test Super Admin',
          role: 'SUPER_ADMIN',
          status: 'Active',
          passwordHash: 'test-hash',
          passwordSalt: 'test-salt',
          preferredLanguage: 'en',
          createdAt: nowIso,
        });
      });
      admin = mmsRepository
        .load()
        .users.find((u) => u.role === 'SUPER_ADMIN' && u.status === 'Active')!;
    }

    const actor: PublicUser = {
      userId: admin.userId,
      email: admin.email,
      fullName: admin.fullName,
      role: admin.role,
      status: admin.status,
      preferredLanguage: admin.preferredLanguage,
      createdAt: admin.createdAt,
      permissions: ['attendance.scan', 'attendance.read', 'students.write', 'finance.write', 'settings.manage'],
    };

    return await fn(actor);
  } finally {
    if (!prevTesting) {
      await mmsRepository.setTestingMode(false, 'NFC Test Runner');
    }
  }
}

test('Scoped NFC Companion Bridge token is least-privilege and strictly rejected on general sessions', async () => {
  await withIsolatedTestAdmin((actor) => {
    const issued = authService.issueNfcCompanionBridgeToken(actor);
    assert.ok(issued.bridgeToken.includes('.'));

    // General session verifier MUST reject companion bridge tokens!
    assert.equal(authService.verifySession(issued.bridgeToken), null);

    // Dedicated companion verifier succeeds with strictly narrowed permissions
    const verified = authService.verifyNfcCompanionBridgeToken(issued.bridgeToken);
    assert.ok(verified);
    assert.deepEqual(verified.permissions, ['attendance.scan', 'attendance.read']);
    assert.equal(verified.permissions.includes('finance.write'), false);

    // Revocation takes effect immediately
    authService.revokeBridgeToken(issued.bridgeToken);
    assert.equal(authService.verifyNfcCompanionBridgeToken(issued.bridgeToken), null);
  });
});

test('End-to-end PC pairing + MIFARE 1K registration + zero-conflict QR/NFC mixed Entry & Exit', async () => {
  await withIsolatedTestAdmin(async (actor) => {
    const db = mmsRepository.load();
    const activeStudents = db.students.filter((s) => s.status === 'Active');
    assert.ok(activeStudents.length >= 2, 'Need at least 2 active students');

    const studentA = activeStudents[0];
    const studentB = activeStudents[1];

    // Clear today's sessions for studentA & studentB in test store
    await mmsRepository.withWriteLock((draft) => {
      draft.attendanceSessions = draft.attendanceSessions.filter(
        (s) => s.personId !== studentA.studentId && s.personId !== studentB.studentId
      );
      draft.attendanceEvents = draft.attendanceEvents.filter(
        (e) => e.personId !== studentA.studentId && e.personId !== studentB.studentId
      );
      draft.nfcCards = [];
      draft.nfcPairingRequests = [];
    });

    // 1. PC initiates NFC pairing for studentA
    const { pairing } = await mmsService.createNfcPairingRequest(
      actor,
      { personId: studentA.studentId, personType: 'STUDENT' },
      'req-nfc-1'
    );
    assert.equal(pairing.status, 'WAITING');

    // 2. Samsung S24 Companion polls pending requests and receives studentA
    const pending = mmsService.getPendingNfcPairingRequests();
    assert.equal(pending.activeRequest?.pairingId, pairing.pairingId);

    // 3. Samsung S24 taps MIFARE Classic 1K card (UID 04:aa:bb:cc) & completes pairing
    const completed = await mmsService.completeNfcPairingRequest(
      actor,
      pairing.pairingId,
      { cardUid: '04:aa:bb:cc', writeVerified: true, cardType: 'MIFARE_CLASSIC_1K' },
      'req-nfc-2'
    );
    assert.equal(completed.pairing.status, 'COMPLETED');
    assert.equal(completed.nfcCard?.cardUid, '04:AA:BB:CC');

    // 4. Attempting to link same UID to studentB without forceReassign throws 409 conflict
    await assert.rejects(
      () =>
        mmsService.linkNfcCard(
          actor,
          { personId: studentB.studentId, personType: 'STUDENT', cardUid: '04aabbcc' },
          'req-nfc-3'
        ),
      /already linked/i
    );

    // 5. Link a distinct card to studentB
    const linkedB = await mmsService.linkNfcCard(
      actor,
      { personId: studentB.studentId, personType: 'STUDENT', cardUid: '04:11:22:33', writeVerified: true },
      'req-nfc-4'
    );
    assert.equal(linkedB.nfcCard.cardUid, '04:11:22:33');

    // 6. ZERO-CONFLICT TEST A: studentA enters via QR Token, exits via NFC Card UID!
    const qrA = mmsRepository.load().qrTokens.find((q) => q.personId === studentA.studentId && q.status === 'Active')!;
    const entryA = await mmsService.scanQrAttendance(
      actor,
      { tokenValue: qrA.tokenValue, eventType: 'ENTRY', scanMethod: 'QR', deviceReference: 'PC Webcam' },
      'req-scan-1'
    );
    assert.equal(entryA.duplicateIgnored, false);
    assert.equal(entryA.session.status, 'Incomplete Session');
    assert.equal(entryA.session.entryMethod, 'QR');

    const exitA = await mmsService.scanQrAttendance(
      actor,
      { cardUid: '04:AA:BB:CC', eventType: 'EXIT', scanMethod: 'NFC', deviceReference: 'Samsung S24 Web NFC' },
      'req-scan-2'
    );
    assert.equal(exitA.duplicateIgnored, false);
    assert.equal(exitA.session.attendanceId, entryA.session.attendanceId);
    assert.equal(exitA.session.status, 'Present');
    assert.equal(exitA.session.entryMethod, 'QR');
    assert.equal(exitA.session.exitMethod, 'NFC');

    // Verify strictly ONE attendance session exists for studentA today
    const sessionsA = mmsRepository
      .load()
      .attendanceSessions.filter((s) => s.personId === studentA.studentId && s.date === entryA.session.date);
    assert.equal(sessionsA.length, 1);

    // 7. ZERO-CONFLICT TEST B: studentB enters via NFC NDEF payload, double-taps immediately -> safely ignored, exits via QR!
    const entryB = await mmsService.scanQrAttendance(
      actor,
      {
        tokenValue: encodeMentoriumNfcPayload(linkedB.qrToken.tokenValue),
        cardUid: '04:11:22:33',
        eventType: 'AUTO',
        scanMethod: 'NFC',
        deviceReference: 'Samsung S24 Web NFC',
      },
      'req-scan-3'
    );
    assert.equal(entryB.resolvedEventType, 'ENTRY');
    assert.equal(entryB.session.entryMethod, 'NFC');

    const rapidDoubleTapB = await mmsService.scanQrAttendance(
      actor,
      {
        cardUid: '04:11:22:33',
        eventType: 'AUTO',
        scanMethod: 'NFC',
        deviceReference: 'Samsung S24 Web NFC',
      },
      'req-scan-4'
    );
    assert.equal(rapidDoubleTapB.duplicateIgnored, true);
    assert.equal(rapidDoubleTapB.session.status, 'Incomplete Session');

    const exitB = await mmsService.scanQrAttendance(
      actor,
      {
        tokenValue: linkedB.qrToken.tokenValue,
        eventType: 'EXIT',
        scanMethod: 'QR',
        deviceReference: 'Phone QR Camera',
      },
      'req-scan-5'
    );
    assert.equal(exitB.session.attendanceId, entryB.session.attendanceId);
    assert.equal(exitB.session.status, 'Present');
    assert.equal(exitB.session.entryMethod, 'NFC');
    assert.equal(exitB.session.exitMethod, 'QR');
  });
});
