// Production-only release entry point. No migration apply, schema changes,
// account provisioning, or automatic rollback. Dry-run CI remains independent.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMA_SERVICES, schemaProbes, schemaProbeMatches } from '../worker/schemaContract.ts';
import { checkRelease } from './release-check.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const CONFIG = 'wrangler.jsonc';
const DATABASE = 'poem-to-image';
const ORIGIN = 'https://inkpoem.com';
const MIGRATION_NAME = /^\d{4,}_[A-Za-z0-9_-]+\.sql$/;

export function migrationNames(entries) {
  const names = entries.filter(name => name.endsWith('.sql')).sort();
  if (!names.length || names.some(name => !MIGRATION_NAME.test(name))
    || new Set(names.map(name => name.split('_')[0])).size !== names.length) {
    throw new Error('Invalid or empty local migration directory.');
  }
  return names;
}

function resultRows(raw, expected) {
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw new Error('Invalid Wrangler JSON; migration/schema status unverified.'); }
  if (!Array.isArray(parsed) || parsed.length !== expected || parsed.some(row =>
    row?.success !== true || !Array.isArray(row.results))) {
    throw new Error('D1 did not confirm every read-only query.');
  }
  return parsed.map(row => row.results);
}

export function checkMigrationLedger(expected, raw) {
  const [rows] = resultRows(raw, 1);
  if (rows.some(row => typeof row?.name !== 'string' || !MIGRATION_NAME.test(row.name))
    || new Set(rows.map(row => row.name)).size !== rows.length) {
    throw new Error('Unexpected migration ledger; deployment blocked.');
  }
  const applied = new Set(rows.map(row => row.name));
  const missing = expected.filter(name => !applied.has(name));
  const unknown = [...applied].filter(name => !expected.includes(name));
  if (missing.length || unknown.length) {
    throw new Error('Migration mismatch. Pending: ' + (missing.join(', ') || 'none')
      + '; unknown/newer: ' + (unknown.join(', ') || 'none') + '. Review the runbook; no migration was applied.');
  }
  // Wrangler records names in application order. Refuse a divergent history.
  if (rows.some((row, i) => row.name !== expected[i])) throw new Error('Migration application order differs from checkout.');
}

const PROBES = SCHEMA_SERVICES.flatMap(schemaProbes);
export async function checkSchemaResult(raw) {
  const results = resultRows(raw, PROBES.length);
  for (const [i, rows] of results.entries()) {
    if (!await schemaProbeMatches(PROBES[i], rows)) throw new Error('Schema contract incomplete: ' + PROBES[i].service + '.');
  }
}

function queryArgs(command) {
  return ['d1', 'execute', DATABASE, '--remote', '--config', CONFIG, '--json', '--command', command];
}

export async function preflight({ migrations, runWrangler }) {
  const expected = migrationNames(migrations);
  const ledger = runWrangler(queryArgs('SELECT name FROM d1_migrations ORDER BY id'), true);
  if (ledger.status !== 0) throw new Error('Cannot read production migration ledger; deployment blocked.');
  checkMigrationLedger(expected, ledger.stdout);
  const schema = runWrangler(queryArgs(PROBES.map(probe => probe.sql).join(';\n')), true);
  if (schema.status !== 0) throw new Error('Production schema probe failed; deployment blocked.');
  await checkSchemaResult(schema.stdout);
  return expected.length;
}

export async function verifyProduction({ mode, token, tier, smoke = checkRelease, log = console.log }) {
  if (!['on', 'off'].includes(mode)) throw new Error('Invalid configured public quota policy.');
  if (token && !['free', 'creator'].includes(tier) || !token && tier) throw new Error('Supply a test-account token and matching free/creator tier together.');
  const results = await smoke({ origin: ORIGIN, expectedEnforced: mode === 'on', token, tier });
  for (const result of results) log(result.state.toUpperCase() + ' ' + result.label + ' ' + result.path + ' — ' + result.detail);
  if (!results.length || results.some(result => result.state === 'fail' || result.state === 'inconclusive')) return 1;
  if (!token || results.some(result => result.state !== 'pass')) {
    log('Release NOT verified: run npm run deploy:verify with a fresh disposable signed-in token and expected tier.');
    return 2;
  }
  return 0;
}

export async function deployProduction({ migrations, runWrangler, mode, token, tier, smoke, log = console.log }) {
  if (!['on', 'off'].includes(mode) || (token && !['free', 'creator'].includes(tier)) || (!token && tier)) {
    throw new Error('Invalid release configuration; deployment blocked.');
  }
  const count = await preflight({ migrations, runWrangler });
  log('Production preflight passed: ' + count + ' migrations and required schema objects.');
  const deployed = runWrangler(['deploy', '--config', CONFIG], false);
  if (deployed.status !== 0) {
    log('Wrangler deployment did not confirm success. Inspect deployment status; do not retry or roll back blindly.');
    return 1;
  }
  log('Worker deployed. Running read-only release verification; deployment is not equivalent to acceptance.');
  try {
    return await verifyProduction({ mode, token, tier, smoke, log });
  } catch {
    log('Worker deployed, but post-deploy verification did not complete. Run npm run deploy:verify with a fresh token.');
    return 1;
  }
}

function productionConfig() {
  // The committed production config is strict JSON (a subset of JSONC).
  // Unexpected layout or a custom migration pattern requires an explicit
  // reviewed update, not a fallback to a different database.
  const config = JSON.parse(readFileSync(join(ROOT, CONFIG), 'utf8'));
  const db = config.d1_databases?.find(binding => binding.binding === 'DB');
  if (config.name !== DATABASE || db?.database_name !== DATABASE
    || db?.migrations_dir !== 'worker/migrations' || db?.migrations_pattern
    || (db?.migrations_table ?? 'd1_migrations') !== 'd1_migrations'
    || !['true', 'false'].includes(config.vars?.SHARE_QUOTAS_ENABLED)) {
    throw new Error('Unexpected production configuration; review before deployment.');
  }
  return config.vars.SHARE_QUOTAS_ENABLED === 'true' ? 'on' : 'off';
}

export async function main(args = process.argv.slice(2), env = process.env) {
  if (args.length > 1 || (args.length && !['--check-only', '--verify-only'].includes(args[0]))) {
    console.error('Use npm run deploy, npm run deploy:check, or npm run deploy:verify. No production config overrides.');
    return 2;
  }
  try {
    const mode = productionConfig();
    const token = env.INKPOEM_RELEASE_TEST_TOKEN || undefined;
    const tier = env.INKPOEM_RELEASE_TEST_TIER || undefined;
    if (args[0] === '--verify-only') return await verifyProduction({ mode, token, tier });
    const childEnv = { ...env };
    delete childEnv.INKPOEM_RELEASE_TEST_TOKEN;
    delete childEnv.INKPOEM_RELEASE_TEST_TIER;
    delete childEnv.CLOUDFLARE_ENV;
    const runWrangler = (command, capture) => spawnSync(process.execPath, [
      join(ROOT, 'node_modules/wrangler/bin/wrangler.js'), ...command,
    ], { cwd: ROOT, env: childEnv, encoding: 'utf8', timeout: capture ? 60_000 : 300_000,
      maxBuffer: 2 * 1024 * 1024, stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit' });
    const migrations = readdirSync(join(ROOT, 'worker/migrations'), { withFileTypes: true })
      .filter(entry => entry.isFile()).map(entry => entry.name);
    if (args[0] === '--check-only') {
      const count = await preflight({ migrations, runWrangler });
      console.log('Production preflight passed: ' + count + ' migrations; no changes made.');
      return 0;
    }
    return await deployProduction({ migrations, runWrangler, mode, token, tier });
  } catch (error) {
    // Only locally constructed, safe diagnostics are printed. In particular,
    // never echo Wrangler JSON/stderr or errors from HTTP responses.
    console.error(error instanceof Error && /^(?:Migration mismatch\.|Migration application|Invalid or empty|Invalid Wrangler|D1 did not|Unexpected migration|Schema contract|Cannot read production|Production schema|Unexpected production|Invalid release|Invalid configured|Supply a test-account)/.test(error.message)
      ? error.message : 'Production release command failed; inspect configuration and deployment state.');
    return 1;
  }
}
