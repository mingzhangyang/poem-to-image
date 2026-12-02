import { env } from 'cloudflare:workers';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../../worker/index';
import type { WorkerEnv } from '../../worker/env';
import { SCHEMA_SERVICES, assertServiceSchema } from '../../worker/schemaContract';

const origin = 'https://inkpoem.test';
const bindings = env as unknown as WorkerEnv;

// Exercise the real JWT verifier (as in account-closure-races.test.ts).
// Only the external Clerk JWKS response is stubbed; claims and signatures
// are verified by the Worker itself.
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const encode = (value: unknown) => base64url(new TextEncoder().encode(JSON.stringify(value)));
let fixtureToken = '';
let fixtureJwks: unknown;

beforeAll(async () => {
  const keys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const kid = crypto.randomUUID();
  const jwk = { ...await crypto.subtle.exportKey('jwk', keys.publicKey), kid };
  fixtureJwks = { keys: [jwk] };
  const body = encode({ kid, alg: 'RS256' }) + '.' + encode({
    sub: 'user_readiness_fixture', sid: 'sess_fixture', email: 'fixture@example.test',
    iss: 'https://clerk.test', azp: origin, exp: Math.floor(Date.now() / 1000) + 600,
  });
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(body));
  fixtureToken = body + '.' + base64url(new Uint8Array(signature));
});
beforeEach(() => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    if (String(input) !== 'https://api.clerk.com/v1/jwks') throw new Error('Unexpected external request');
    return Response.json(fixtureJwks);
  });
});
afterEach(() => { vi.restoreAllMocks(); });

const authed = (path: string) => new Request(origin + path, { headers: { Authorization: 'Bearer ' + fixtureToken } });

function withoutClosureSchema(): WorkerEnv {
  // A database at 0019 has no account_closure_requests table. Delegate all
  // unrelated operations to the migrated test D1; fail exactly at prepare.
  const broken = {
    prepare(sql: string) {
      if (sql.includes('account_closure_requests')) throw new Error('D1_ERROR: no such table: account_closure_requests');
      return env.DB.prepare(sql);
    },
    batch: env.DB.batch.bind(env.DB),
  } as unknown as D1Database;
  return { ...bindings, DB: broken };
}

describe('R3-E3-A migration and core readiness', () => {
  it('validates schema contract against all real D1 migrations and probes every service', async () => {
    for (const service of SCHEMA_SERVICES) await expect(assertServiceSchema(env.DB, service)).resolves.toBeUndefined();
    const response = await worker.fetch(new Request(origin + '/api/health/services'), bindings);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-request-id')).toBeTruthy();
    await expect(response.json()).resolves.toEqual({ ready: true,
      services: { account: true, privateProjects: true, sharing: true, billing: true } });
  });

  it('detects a missing 0020 even when anonymous requests remain healthy; signed-in routes fail closed with 503', async () => {
    const lagging = withoutClosureSchema();
    for (const path of ['/api/me/projects', '/api/me/projects/usage', '/api/me/shares',
      '/api/me/entitlements', '/api/templates', '/api/billing/balance', '/api/shares/entitlements']) {
      const response = await worker.fetch(authed(path), lagging);
      expect(response.status, path).toBe(503);
      expect(response.headers.get('x-request-id')).toBeTruthy();
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.json()).toEqual({ error: 'Service temporarily unavailable.', code: 'DATABASE_SCHEMA_UNAVAILABLE' });
    }
    const anonymous = await worker.fetch(new Request(origin + '/api/shares/entitlements'), lagging);
    expect(anonymous.status).toBe(200);
    expect((await worker.fetch(new Request(origin + '/api/health/sharing'), lagging)).status).toBe(503);
    const readiness = await worker.fetch(new Request(origin + '/api/health/services'), lagging);
    expect(readiness.status).toBe(503);
    expect(await readiness.json()).toMatchObject({ ready: false, services: { account: false, privateProjects: false, sharing: false, billing: false } });
  });

  it('blocks readiness when a transactional guard is missing even if its table exists', async () => {
    const sql = 'SELECT sql FROM sqlite_master WHERE type = ? AND name = ?';
    const saved = await env.DB.prepare(sql).bind('trigger', 'account_closure_guard_8').first<{ sql: string }>();
    expect(saved?.sql).toBeTruthy();
    await env.DB.prepare('DROP TRIGGER account_closure_guard_8').run();
    try {
      await expect(assertServiceSchema(env.DB, 'account')).rejects.toThrow('Required schema objects unavailable');
      const response = await worker.fetch(new Request(origin + '/api/health/services'), bindings);
      expect(response.status).toBe(503);
    } finally {
      await env.DB.prepare(saved!.sql).run();
    }
  });

  it('rejects same-name no-op closure guards and non-unique credit indexes', async () => {
    for (const [type, name, replacement] of [
      ['trigger', 'account_closure_guard_1', 'CREATE TRIGGER account_closure_guard_1 BEFORE INSERT ON users BEGIN SELECT 1; END'],
      ['index', 'idx_credit_transactions_one_topup_per_order',
        "CREATE INDEX idx_credit_transactions_one_topup_per_order ON credit_transactions(related_order_id) WHERE related_order_id IS NOT NULL AND type = 'topup'"],
    ] as const) {
      const saved = await env.DB.prepare('SELECT sql FROM sqlite_master WHERE type = ? AND name = ?')
        .bind(type, name).first<{ sql: string }>();
      expect(saved?.sql).toBeTruthy();
      await env.DB.prepare('DROP ' + type + ' ' + name).run();
      try {
        await env.DB.prepare(replacement).run();
        await expect(assertServiceSchema(env.DB, 'account')).rejects.toThrow('Required schema objects unavailable');
        const response = await worker.fetch(new Request(origin + '/api/health/services'), bindings);
        expect(response.status).toBe(503);
      } finally {
        await env.DB.prepare('DROP ' + type + ' IF EXISTS ' + name).run();
        await env.DB.prepare(saved!.sql).run();
      }
    }
  });

  it('distinguishes missing private R2 and billing config without exposing secrets or accepting writes', async () => {
    const response = await worker.fetch(new Request(origin + '/api/health/services'), {
      ...bindings, PRIVATE_PROJECTS: undefined, STRIPE_WEBHOOK_SECRET: undefined,
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ ready: false, services: { account: true, privateProjects: false, sharing: true, billing: false } });
    expect((await worker.fetch(new Request(origin + '/api/health/services', { method: 'POST' }), bindings)).status).toBe(405);
  });

  it('preserves 423 for an actual frozen account, without converting it to an outage', async () => {
    await env.DB.prepare("INSERT INTO account_closure_requests(user_id,source,operator_ref,evidence_ref) VALUES (?,'operator','fixture','ticket')")
      .bind('user_readiness_fixture').run();
    const response = await worker.fetch(authed('/api/me/projects'), bindings);
    expect(response.status).toBe(423);
    expect(await response.json()).toMatchObject({ code: 'ACCOUNT_CLOSING' });
  });
});
