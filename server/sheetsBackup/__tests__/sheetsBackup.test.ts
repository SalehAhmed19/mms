/**
 * Local simulation tests for the Sheets backup module.
 * No network: Apps Script is mocked. Fixture = import/fixture-state.json
 * (path relative to the migration folder; override with
 * MMS_FIXTURE_STATE=/abs/path when running inside the final repo).
 *
 * Run (final-repo layout, from repo root):
 *   bun test server/sheetsBackup/__tests__/sheetsBackup.test.ts
 * or with tsx: npx tsx --test server/sheetsBackup/__tests__/sheetsBackup.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  createAppsScriptBackupClient,
  sheetsBackupConfigFromEnv,
  type FetchLike,
} from '../appsScriptBackupClient';
import { buildBackupPayload } from '../buildBackupPayload';
import { reassembleChunks } from '../googleSheetsSyncAdapter';
import { createManualSheetsSyncHandler } from '../manualSyncHandler';
import { runSheetsBackup } from '../runSheetsBackup';
import type {
  SheetsBackupConfig,
  SheetsBackupState,
} from '../types';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixturePath =
  process.env.MMS_FIXTURE_STATE ||
  path.resolve(here, '../../../../import/fixture-state.json');
const fixture = JSON.parse(
  fs.readFileSync(fixturePath, 'utf8'),
) as SheetsBackupState;

const GENERATED_AT = '2026-12-12T17:30:00.000Z';
const silentLogger = { info: () => {}, warn: () => {}, error: () => {} };

const enabledConfig: SheetsBackupConfig = {
  enabled: true,
  appsScriptUrl:
    'https://script.google.com/macros/s/AKfycFixtureDeploymentId123456/exec',
  syncSecret: 'fixture-secret',
  actorName: 'MMS Supabase Backup (nightly)',
};

function fixtureWithNicknames(): SheetsBackupState {
  const state = structuredClone(fixture) as SheetsBackupState;
  const students = state.students as unknown as Record<string, unknown>[];
  students[0].nickname = 'One';
  students[0].nicknameEn = 'One';
  return state;
}

describe('buildBackupPayload from fixture state', () => {
  const built = buildBackupPayload(fixtureWithNicknames(), {
    trigger: 'nightly',
    generatedAt: GENERATED_AT,
  });

  it('builds workbook tabs incl. GoogleSyncLogs + IDCounters', () => {
    const names = Object.keys(built.snapshot.sheets);
    for (const expected of [
      'Users', 'Students', 'Teachers', 'Payments', 'FeeObligations',
      'AttendanceSessions', 'SystemSettings', 'GoogleSyncLogs', 'IDCounters',
    ]) {
      assert.ok(names.includes(expected), `missing sheet ${expected}`);
    }
    assert.equal(built.snapshot.backup.source, 'supabase');
    assert.equal(built.snapshot.backup.trigger, 'nightly');
    assert.ok(built.snapshot.totalRows > 0);
  });

  it('Students columns: guardianPhone index 6, nickname/nicknameEn last', () => {
    const students = built.snapshot.sheets.Students;
    assert.equal(students.headers[6], 'guardianPhone');
    assert.equal(students.headers[students.headers.length - 2], 'nickname');
    assert.equal(students.headers[students.headers.length - 1], 'nicknameEn');
    const row = students.rows[0];
    assert.equal(row.length, students.headers.length);
    assert.equal(row[6], fixture.students[0].guardianPhone);
    assert.equal(row[row.length - 2], 'One');
    assert.equal(row[row.length - 1], 'One');
  });

  it('every sheet row matches its header length', () => {
    for (const [name, sheet] of Object.entries(built.snapshot.sheets)) {
      for (const row of sheet.rows) {
        assert.equal(row.length, sheet.headers.length, `${name} ragged row`);
      }
    }
  });

  it('chunk reassembly round-trips to the full state + marker', () => {
    const small = buildBackupPayload(fixtureWithNicknames(), {
      trigger: 'manual',
      generatedAt: GENERATED_AT,
      chunkSize: 500, // force many chunks
    });
    assert.ok(small.chunkCount > 5);
    for (const chunk of small.stateChunks.chunks) {
      assert.ok(chunk.length <= 500);
    }
    const parsed = JSON.parse(reassembleChunks(small.stateChunks.chunks));
    assert.equal(parsed.students.length, fixture.students.length);
    assert.equal(parsed.stateVersion, fixture.stateVersion);
    assert.equal(parsed._sheetsBackup.source, 'supabase');
    assert.equal(parsed._sheetsBackup.trigger, 'manual');
    // Collections with no tab still travel in the chunks (restorable).
    assert.ok(Array.isArray(parsed.nfcCards));
    assert.ok(Array.isArray(parsed.studentAccounts));
  });

  it('default chunks respect the 40,000-char cell limit', () => {
    for (const chunk of built.stateChunks.chunks) {
      assert.ok(chunk.length <= 40000);
    }
    assert.equal(built.chunkCount, built.stateChunks.chunks.length);
  });

  it('is idempotent: same state + generatedAt -> same payload', () => {
    const again = buildBackupPayload(fixtureWithNicknames(), {
      trigger: 'nightly',
      generatedAt: GENERATED_AT,
    });
    // SystemSettings rows embed wall-clock timestamps in the existing
    // builder; exclude that one sheet's timestamp column from compare.
    const strip = (b: typeof built) => {
      const copy = structuredClone(b);
      copy.snapshot.sheets.SystemSettings.rows =
        copy.snapshot.sheets.SystemSettings.rows.map((r) => [r[0], r[1]]);
      return copy;
    };
    assert.deepEqual(strip(again), strip(built));
  });
});

describe('appsScriptBackupClient', () => {
  it('POSTs with syncSecret + backup marker, follows Google redirect', async () => {
    const calls: { url: string; init: Record<string, unknown> }[] = [];
    const fetchImpl: FetchLike = async (url, init) => {
      calls.push({ url, init });
      if (calls.length === 1) {
        return {
          status: 302,
          ok: false,
          headers: {
            get: (n) =>
              n === 'location'
                ? 'https://script.googleusercontent.com/macros/echo?user_content_key=fixture'
                : null,
          },
          text: async () => '',
        };
      }
      return {
        status: 200,
        ok: true,
        headers: { get: () => null },
        text: async () =>
          JSON.stringify({
            success: true,
            message: 'ok',
            data: { savedAt: GENERATED_AT, chunkCount: 3 },
          }),
      };
    };
    const client = createAppsScriptBackupClient(enabledConfig, fetchImpl);
    const res = await client.invoke('state.save', {
      chunks: ['a'],
      backup: { source: 'supabase' },
    });
    assert.equal(res.success, true);
    const sent = JSON.parse(String(calls[0].init.body));
    assert.equal(sent.action, 'state.save');
    assert.equal(sent.syncSecret, 'fixture-secret');
    assert.equal(sent.payload.backup.source, 'supabase');
    assert.equal(calls[1].init.method, 'GET');
  });

  it('blocks redirects outside Google Apps Script domains', async () => {
    const fetchImpl: FetchLike = async () => ({
      status: 302,
      ok: false,
      headers: { get: () => 'https://evil.example.com/steal' },
      text: async () => '',
    });
    const client = createAppsScriptBackupClient(enabledConfig, fetchImpl);
    await assert.rejects(
      () => client.invoke('sync.snapshot', {}),
      /Blocked unexpected redirect/,
    );
  });

  it('refuses to send without a secret (fail closed)', async () => {
    const client = createAppsScriptBackupClient(
      { ...enabledConfig, syncSecret: '' },
      async () => {
        throw new Error('fetch must not be called');
      },
    );
    await assert.rejects(
      () => client.invoke('state.save', {}),
      /SYNC_SECRET is not configured/,
    );
  });
});

describe('sheetsBackupConfigFromEnv', () => {
  it('defaults disabled, prefers APPS_SCRIPT_URL/SYNC_SECRET', () => {
    const cfg = sheetsBackupConfigFromEnv({
      APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AAAAAAAAAAAAAAA/exec',
      MMS_APPS_SCRIPT_URL: 'https://script.google.com/macros/s/BBBBBBBBBBBBBBB/exec',
      SYNC_SECRET: 'new',
      MMS_APPS_SCRIPT_SECRET: 'old',
    });
    assert.equal(cfg.enabled, false);
    assert.match(cfg.appsScriptUrl, /AAAAAAAAAAAAAAA/);
    assert.equal(cfg.syncSecret, 'new');
  });

  it('falls back to existing MMS_* env names', () => {
    const cfg = sheetsBackupConfigFromEnv({
      SHEETS_BACKUP_ENABLED: 'true',
      MMS_APPS_SCRIPT_URL: 'https://script.google.com/macros/s/BBBBBBBBBBBBBBB/exec',
      MMS_APPS_SCRIPT_SECRET: 'old',
    });
    assert.equal(cfg.enabled, true);
    assert.match(cfg.appsScriptUrl, /BBBBBBBBBBBBBBB/);
    assert.equal(cfg.syncSecret, 'old');
  });
});

function mockClient(
  behaviour: (action: string, call: number) => unknown,
) {
  const actions: string[] = [];
  return {
    actions,
    client: {
      invoke: async (action: string) => {
        actions.push(action);
        const data = behaviour(action, actions.length);
        return { success: true, message: 'ok', data };
      },
    } as never,
  };
}

describe('runSheetsBackup', () => {
  it('saves state before snapshot, returns ok + log row', async () => {
    const { actions, client } = mockClient((action) =>
      action === 'state.save'
        ? { savedAt: GENERATED_AT, chunkCount: 2, spreadsheetName: 'MMS' }
        : {
            spreadsheetName: 'MMS',
            ownerEmail: 'owner@example.com',
            syncedSheets: 31,
            totalRows: 123,
            syncedAt: GENERATED_AT,
          },
    );
    const recorded: unknown[] = [];
    const result = await runSheetsBackup('nightly', {
      getState: () => fixtureWithNicknames(),
      config: enabledConfig,
      client,
      logger: silentLogger,
      recordLog: (row) => {
        recorded.push(row);
      },
    });
    assert.equal(result.ok, true);
    assert.deepEqual(actions, ['state.save', 'sync.snapshot']);
    assert.equal(result.syncedSheets, 31);
    assert.equal(result.logRow.log.status, 'Synced');
    assert.equal(result.logRow.dbRow.destination, 'FullWorkbook');
    assert.equal(result.logRow.dbRow.operation_type, 'UPDATE');
    assert.equal(recorded.length, 1);
  });

  it('retries once after a failure, then succeeds', async () => {
    let calls = 0;
    const { client } = mockClient((action) => {
      calls += 1;
      if (calls === 1) throw new Error('Apps Script HTTP 500');
      return action === 'state.save'
        ? { savedAt: GENERATED_AT, chunkCount: 2, spreadsheetName: 'MMS' }
        : {
            spreadsheetName: 'MMS',
            ownerEmail: 'owner@example.com',
            syncedSheets: 31,
            totalRows: 123,
            syncedAt: GENERATED_AT,
          };
    });
    const result = await runSheetsBackup('manual', {
      getState: () => fixtureWithNicknames(),
      config: enabledConfig,
      client,
      logger: silentLogger,
      sleep: async () => {},
    });
    assert.equal(result.ok, true);
    assert.equal(result.attempts, 2);
  });

  it('never throws: double failure returns ok:false + Failed log row', async () => {
    const { client } = mockClient(() => {
      throw new Error('network down');
    });
    const result = await runSheetsBackup('nightly', {
      getState: () => fixtureWithNicknames(),
      config: enabledConfig,
      client,
      logger: silentLogger,
      sleep: async () => {},
    });
    assert.equal(result.ok, false);
    assert.equal(result.attempts, 2);
    assert.equal(result.stage, 'state.save');
    assert.equal(result.logRow.log.status, 'Failed');
    assert.equal(result.logRow.dbRow.error_code, 'SYNC_PUSH_FAILED');
  });

  it('disabled config makes no network call', async () => {
    const { actions, client } = mockClient(() => ({}));
    const result = await runSheetsBackup('nightly', {
      getState: () => fixtureWithNicknames(),
      config: { ...enabledConfig, enabled: false },
      client,
      logger: silentLogger,
    });
    assert.equal(result.ok, false);
    assert.equal(result.skipped, true);
    assert.equal(result.errorCode, 'BACKUP_DISABLED');
    assert.deepEqual(actions, []);
  });

  it('refuses demo/testing-mode state', async () => {
    const state = fixtureWithNicknames();
    (state.systemSettings as unknown as Record<string, unknown>).demoMode = true;
    const { actions, client } = mockClient(() => ({}));
    const result = await runSheetsBackup('manual', {
      getState: () => state,
      config: enabledConfig,
      client,
      logger: silentLogger,
    });
    assert.equal(result.errorCode, 'BACKUP_DEMO_MODE');
    assert.deepEqual(actions, []);
  });
});

describe('manual sync handler (POST /integrations/google/push shape)', () => {
  const okClient = () =>
    mockClient((action) =>
      action === 'state.save'
        ? { savedAt: GENERATED_AT, chunkCount: 2, spreadsheetName: 'MMS' }
        : {
            spreadsheetName: 'MMS',
            ownerEmail: 'owner@example.com',
            syncedSheets: 31,
            totalRows: 123,
            syncedAt: GENERATED_AT,
          },
    ).client;

  it('401 when authorize returns null', async () => {
    const handler = createManualSheetsSyncHandler({
      authorize: () => null,
      getState: () => fixtureWithNicknames(),
      config: enabledConfig,
      client: okClient(),
      logger: silentLogger,
    });
    const out = await handler({});
    assert.equal(out.statusCode, 401);
    assert.equal(out.body.error?.code, 'AUTH_REQUIRED');
  });

  it('403 without sheets.manage permission', async () => {
    const handler = createManualSheetsSyncHandler({
      authorize: () => ({
        userId: 'USR-1',
        fullName: 'Operator',
        permissions: ['attendance.scan'],
      }),
      getState: () => fixtureWithNicknames(),
      config: enabledConfig,
      client: okClient(),
      logger: silentLogger,
    });
    const out = await handler({});
    assert.equal(out.statusCode, 403);
  });

  it('200 with today\'s message + {sync,status} data shape', async () => {
    const handler = createManualSheetsSyncHandler({
      authorize: ({ actor }) => actor ?? null,
      getState: () => fixtureWithNicknames(),
      config: enabledConfig,
      client: okClient(),
      logger: silentLogger,
    });
    const out = await handler({
      actor: {
        userId: 'USR-1',
        fullName: 'Admin',
        permissions: ['sheets.manage'],
      },
      requestId: 'req-test',
    });
    assert.equal(out.statusCode, 200);
    assert.equal(
      out.body.message,
      'Synced 31 sheets (123 rows) to Google Sheets',
    );
    const data = out.body.data as {
      sync: { syncedSheets: number };
      status: { lastGoogleSyncAt: string };
    };
    assert.equal(data.sync.syncedSheets, 31);
    assert.equal(data.status.lastGoogleSyncAt, GENERATED_AT);
    assert.equal(out.body.meta.requestId, 'req-test');
  });

  it('502 EXTERNAL_SERVICE_ERROR when Apps Script keeps failing', async () => {
    const handler = createManualSheetsSyncHandler({
      authorize: () => ({
        userId: 'USR-1',
        fullName: 'Admin',
        permissions: ['sheets.manage'],
      }),
      getState: () => fixtureWithNicknames(),
      config: enabledConfig,
      client: mockClient(() => {
        throw new Error('network down');
      }).client,
      logger: silentLogger,
      sleep: async () => {},
    });
    const out = await handler({});
    assert.equal(out.statusCode, 502);
    assert.equal(out.body.error?.code, 'EXTERNAL_SERVICE_ERROR');
  });
});

describe('netlify scheduled function', () => {
  it('cron is 17:30 UTC = 23:30 Asia/Dhaka', async () => {
    const mod = await import(
      '../../../netlify/functions/sheets-backup'
    );
    assert.equal(mod.config.schedule, '30 17 * * *');
  });
});
