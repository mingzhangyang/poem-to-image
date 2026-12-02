import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { SCHEMA_CONTRACT, SCHEMA_SERVICES, schemaProbes } from '../worker/schemaContract.ts';
import { SCHEMA_DEFINITION_SHA256, schemaDefinitionFingerprint } from '../worker/schemaDefinitions.ts';
import { checkMigrationLedger, migrationNames, preflight, deployProduction, verifyProduction } from './production-deploy.mjs';

const migrations = ['0019_billing_payment_risk.sql', '0020_account_closure_admission.sql'];
const reply = rows => JSON.stringify(rows.map(results => ({ success: true, results })));
const ledger = names => reply([names.map(name => ({ name }))]);
const source = readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8');
const ddl = new Map([...source.matchAll(/^CREATE (?:TRIGGER IF NOT EXISTS (\w+)[\s\S]*?^END;|(?:UNIQUE )?INDEX IF NOT EXISTS (\w+)[\s\S]*?;)/gm)]
  .map(match => [match[1] || match[2], match[0]]));
const probes = SCHEMA_SERVICES.flatMap(schemaProbes);
const schema = () => reply(probes.map(p => p.definitions
  ? [...SCHEMA_CONTRACT[p.service].indexes, ...SCHEMA_CONTRACT[p.service].triggers].map(name => ({ name, sql: ddl.get(name) }))
  : Array.from({ length: p.expectedRows }, () => ({}))));
const pass = [{ state: 'pass', label: 'fixture', path: '/api/health/services', detail: 'pass' }];
const silent = () => {};

function runner(calls, names = migrations, schemaPayload = schema()) {
  return (args, capture) => {
    calls.push({ args, capture });
    if (args[0] === 'deploy') return { status: 0 };
    assert.equal(capture, true);
    assert.ok(args.includes('--remote') && args.includes('--json'));
    assert.equal(args[2], 'poem-to-image');
    assert.equal(args[args.indexOf('--config') + 1], 'wrangler.jsonc');
    const sql = args.at(-1);
    assert.ok(sql.startsWith('SELECT '));
    assert.ok(!/\b(?:INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)\s/i.test(sql));
    return { status: 0, stdout: sql.includes('FROM d1_migrations') ? ledger(names) : schemaPayload };
  };
}

test('schema contract explicitly covers every named table, column, index and trigger in schema.sql', () => {
  const tables = Object.assign({}, ...SCHEMA_SERVICES.map(group => SCHEMA_CONTRACT[group].tables));
  const expected = Object.fromEntries([...source.matchAll(/CREATE TABLE IF NOT EXISTS (\w+) \(\n([\s\S]*?)\n\);/g)]
    .map(match => [match[1], [...match[2].matchAll(/^ {2}(\w+)\s+(?:TEXT|INTEGER|REAL|BLOB|NUMERIC)\b/gm)].map(m => m[1]).join(', ')]));
  assert.deepEqual(tables, expected);
  for (const service of SCHEMA_SERVICES) {
    // D1 rejects large UNION ALL compound statements. Every table gets a
    // standalone bounded shape probe, including all its named columns.
    assert.deepEqual(schemaProbes(service).filter(probe => probe.expectedRows === 0).map(probe => probe.sql),
      Object.entries(SCHEMA_CONTRACT[service].tables).map(([table, columns]) =>
        'SELECT ' + columns + ' FROM ' + table + ' LIMIT 0'));
  }
  for (const [key, pattern] of [['indexes', /CREATE (?:UNIQUE )?INDEX IF NOT EXISTS (\w+)/g], ['triggers', /CREATE TRIGGER IF NOT EXISTS (\w+)/g]]) {
    assert.deepEqual(SCHEMA_SERVICES.flatMap(group => SCHEMA_CONTRACT[group][key]).sort(), [...source.matchAll(pattern)].map(m => m[1]).sort());
  }
});

test('fingerprints cover every trigger and explicit unique index in schema.sql', async () => {
  const names = [...ddl].filter(([, sql]) => /^CREATE (?:TRIGGER|UNIQUE INDEX) /.test(sql)).map(([name]) => name);
  assert.deepEqual(Object.keys(SCHEMA_DEFINITION_SHA256).sort(), names.sort());
  for (const name of names) assert.equal(await schemaDefinitionFingerprint(ddl.get(name)), SCHEMA_DEFINITION_SHA256[name], name);
  const guard = ddl.get('account_closure_guard_1');
  assert.equal(await schemaDefinitionFingerprint(guard.replace(' IF NOT EXISTS', '').trimEnd().slice(0, -1)),
    SCHEMA_DEFINITION_SHA256.account_closure_guard_1);
  assert.notEqual(await schemaDefinitionFingerprint(guard.replace("'ACCOUNT_CLOSING'", "'ACCOUNT CLOSING'")),
    SCHEMA_DEFINITION_SHA256.account_closure_guard_1);
  assert.equal(await schemaDefinitionFingerprint('SELECT 1; -- comment\nSELECT 2;'),
    await schemaDefinitionFingerprint('SELECT 1; SELECT 2;'));
  assert.notEqual(await schemaDefinitionFingerprint('SELECT 1; -- comment\nSELECT 2;'),
    await schemaDefinitionFingerprint('SELECT 1; -- comment SELECT 2;'));
  assert.notEqual(await schemaDefinitionFingerprint('SELECT 1; -- comment\nSELECT 2;'),
    await schemaDefinitionFingerprint('SELECT 1; -- comment\rSELECT 2;'));
});

test('migration ledger must exactly match ordered checkout, including 0020; no guessing from CLI text', () => {
  assert.deepEqual(migrationNames([...migrations].reverse()), migrations);
  assert.doesNotThrow(() => checkMigrationLedger(migrations, ledger(migrations)));
  assert.throws(() => checkMigrationLedger(migrations, ledger(migrations.slice(0, 1))), /Pending: 0020/);
  assert.throws(() => checkMigrationLedger(migrations, ledger([...migrations, '0021_future.sql'])), /unknown\/newer: 0021/);
  assert.throws(() => checkMigrationLedger(migrations, ledger([...migrations].reverse())), /order/);
  assert.throws(() => checkMigrationLedger(migrations, ledger([migrations[0], migrations[0]])), /ledger/);
  assert.throws(() => checkMigrationLedger(migrations, 'not JSON'), /Invalid Wrangler JSON/);
  assert.throws(() => checkMigrationLedger(migrations, JSON.stringify([{ success: false, results: [] }])), /did not confirm/);
  assert.throws(() => migrationNames([]));
});

test('missing migration, invalid schema or failed remote query blocks any deploy', async () => {
  for (const [names, shape] of [[migrations.slice(0, 1), schema()], [migrations, reply([])]]) {
    const calls = [];
    await assert.rejects(() => deployProduction({ migrations, mode: 'on', runWrangler: runner(calls, names, shape), log: silent }));
    assert.ok(calls.every(c => c.args[0] === 'd1'));
  }
  await assert.rejects(() => preflight({ migrations, runWrangler: () => ({ status: null }) }), /Cannot read/);
  const missingObjects = JSON.parse(schema());
  const accountObjects = probes.findIndex(probe => probe.service === 'account' && probe.definitions);
  assert.ok(accountObjects >= 0);
  missingObjects[accountObjects].results.pop();
  await assert.rejects(() => preflight({ migrations, runWrangler: runner([], migrations, JSON.stringify(missingObjects)) }), /Schema contract incomplete: account/);
});

test('missing singleton or same-name wrong definition blocks upload', async () => {
  for (const table of ['private_storage_budget', 'share_storage_budget', 'billing_risk_state']) {
    const payload = JSON.parse(schema());
    const i = probes.findIndex(p => p.sql === 'SELECT 1 AS present FROM ' + table + ' WHERE id = 1');
    assert.ok(i >= 0, table);
    payload[i].results = [];
    const calls = [];
    await assert.rejects(() => deployProduction({ migrations, mode: 'on', runWrangler: runner(calls, migrations, JSON.stringify(payload)), log: silent }), /Schema contract incomplete/);
    assert.deepEqual(calls.map(c => c.args[0]), ['d1', 'd1']);
  }
  for (const [name, replacement] of [
    ['account_closure_guard_1', 'CREATE TRIGGER account_closure_guard_1 BEFORE INSERT ON users BEGIN SELECT 1; END'],
    ['idx_credit_transactions_one_topup_per_order', ddl.get('idx_credit_transactions_one_topup_per_order').replace('UNIQUE ', '')],
  ]) {
    const payload = JSON.parse(schema());
    const row = payload.flatMap(p => p.results).find(row => row.name === name);
    assert.ok(row, name);
    row.sql = replacement;
    const calls = [];
    await assert.rejects(() => deployProduction({ migrations, mode: 'on', runWrangler: runner(calls, migrations, JSON.stringify(payload)), log: silent }), /Schema contract incomplete: account/);
    assert.deepEqual(calls.map(c => c.args[0]), ['d1', 'd1']);
  }
});

test('deployment runs only after remote preflight; signed-in verification cannot be skipped as success', async () => {
  const calls = [];
  const options = { migrations, mode: 'on', runWrangler: runner(calls), smoke: async ({ token }) => token ? pass :
    [...pass, { state: 'skip', label: 'signed in', path: '', detail: 'not checked' }], log: silent };
  assert.equal(await deployProduction(options), 2);
  assert.deepEqual(calls.map(c => c.args[0]), ['d1', 'd1', 'deploy']);
  assert.equal(await deployProduction({ ...options, token: 'fixture', tier: 'free' }), 0);
  assert.equal(await deployProduction({ ...options, token: 'fixture', tier: 'free', smoke: async () =>
    [{ state: 'fail', label: 'fixture', path: '/api/me/projects', detail: 'HTTP 503' }] }), 1);
  assert.equal(await verifyProduction({ mode: 'on', token: 'fixture', tier: 'free', smoke: async () => [], log: silent }), 1);
  const failedCalls = [];
  assert.equal(await deployProduction({ ...options, runWrangler: (args, capture) => {
    if (args[0] === 'deploy') return { status: 1 };
    return runner(failedCalls)(args, capture);
  }, smoke: async () => { throw new Error('must not run after failed deploy'); } }), 1);
});
