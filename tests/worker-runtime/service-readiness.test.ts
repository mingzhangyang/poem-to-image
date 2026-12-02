import { env } from 'cloudflare:workers';
import { describe, expect, it, vi } from 'vitest';
import worker from '../../worker/index';
import type { WorkerEnv } from '../../worker/env';
import { SCHEMA_SERVICES, assertServiceSchema } from '../../worker/schemaContract';

// Stub only the already verified identity, not the account state or routes.
// No live Clerk request; database and storage checks exercise the actual Worker.
vi.mock('../../worker/auth', () => ({
  getAuthenticatedUser: async (request: Request) => request.headers.get('Authorization') === 'Bearer verified-fixture'
    ? { userId: 'user_readiness_fixture', email: 'fixture@example.test' } : null,
}));

const origin = 'https://inkpoem.test';
const bindings = env as unknown as WorkerEnv;
const authed = (path: string) => new Request(origin + path, { headers: { Authorization: 'Bearer verified-fixture' } });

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
