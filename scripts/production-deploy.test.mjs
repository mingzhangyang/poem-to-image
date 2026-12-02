import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { SCHEMA_CONTRACT, SCHEMA_SERVICES, schemaProbes } from '../worker/schemaContract.ts';
import { checkMigrationLedger, migrationNames, preflight, deployProduction, verifyProduction } from './production-deploy.mjs';

const migrations = ['0019_billing_payment_risk.sql', '0020_account_closure_admission.sql'];
const reply = rows => JSON.stringify(rows.map(results => ({ success: true, results })));
const ledger = names => reply([names.map(name => ({ name }))]);
const schema = () => reply(SCHEMA_SERVICES.flatMap(schemaProbes).map(p => Array.from({ length: p.expectedRows }, () => ({}))));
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
  const source = readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8');
  const tables = Object.assign({}, ...SCHEMA_SERVICES.map(group => SCHEMA_CONTRACT[group].tables));
  const expected = Object.fromEntries([...source.matchAll(/CREATE TABLE IF NOT EXISTS (\w+) \(\n([\s\S]*?)\n\);/g)]
    .map(match => [match[1], [...match[2].matchAll(/^  (\w+)\s+(?:TEXT|INTEGER|REAL|BLOB|NUMERIC)\b/gm)].map(m => m[1]).join(', ')]));
  assert.deepEqual(tables, expected);
  for (const [key, pattern] of [['indexes', /CREATE (?:UNIQUE )?INDEX IF NOT EXISTS (\w+)/g], ['triggers', /CREATE TRIGGER IF NOT EXISTS (\w+)/g]]) {
    assert.deepEqual(SCHEMA_SERVICES.flatMap(group => SCHEMA_CONTRACT[group][key]).sort(), [...source.matchAll(pattern)].map(m => m[1]).sort());
  }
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
  assert.throws(() => preflight({ migrations, runWrangler: () => ({ status: null }) }), /Cannot read/);
  const missingObjects = JSON.parse(schema());
  missingObjects[1].results.pop();
  assert.throws(() => preflight({ migrations, runWrangler: runner([], migrations, JSON.stringify(missingObjects)) }), /Schema contract incomplete: account/);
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
