import { env } from 'cloudflare:workers';
import { describe, expect, it, vi } from 'vitest';
import { ensureUser, createPendingStripeOrder, fulfillStripeOrder } from '../../worker/db';
import { FREE_PROJECT_BYTES, reserveSnapshot, commitSnapshot, snapshotKey, type ProjectCandidate } from '../../worker/privateProjects/store';
import { readWeeklyBusiness } from '../../worker/shares/businessReport';
import worker from '../../worker/index';
import type { WorkerEnv } from '../../worker/env';

const db = env.DB;
const uid = () => 'user_' + crypto.randomUUID();
const uuid = () => crypto.randomUUID();

async function freeze(userId: string) {
  await db.prepare("INSERT INTO account_closure_requests(user_id,source,operator_ref,evidence_ref) VALUES (?,'operator','fixture-operator','fixture-ticket')")
    .bind(userId).run();
}

async function creator(userId: string) {
  await ensureUser(db, userId, 'fixture@example.test');
  const order = await createPendingStripeOrder(db, { userId, stripeSessionId: 'cs_test_' + uuid(),
    packageId: 'starter_20', amountPaidCents: 199, currency: 'usd', creditsGranted: 20 });
  await fulfillStripeOrder(db, order.stripe_session_id, 'pi_' + uuid());
  return order;
}

async function seed(c: ProjectCandidate, physical = false) {
  expect(await reserveSnapshot(db, c)).toBe(true);
  if (physical) await env.PRIVATE_PROJECTS.put(snapshotKey(c.objectId), 'x'.repeat(c.byteSize));
  expect(await commitSnapshot(db, c)).toBe(true);
}

function candidate(userId: string, byteSize = 64): ProjectCandidate {
  return { userId, projectId: uuid(), baseRevision: 0, objectId: uuid(), byteSize,
    title: 'retained', digest: 'fixture-digest', assetIndex: {} };
}

// A deterministic interleaving: auth (including the account-open SELECT)
// has succeeded, then closure is registered during the mutation rate limit.
// All admission and mutation statements still execute against real D1.
function freezeAtRateLimit(userId: string): D1Database {
  return {
    prepare(sql: string) {
      const statement = db.prepare(sql);
      if (!sql.includes('INSERT INTO rate_limits')) return statement;
      return {
        bind(...args: unknown[]) {
          const bound = statement.bind(...args);
          return {
            async first() {
              const result = await bound.first();
              await freeze(userId);
              return result;
            },
          } as unknown as D1PreparedStatement;
        },
      } as unknown as D1PreparedStatement;
    },
    batch: db.batch.bind(db),
  } as unknown as D1Database;
}

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const encode = (value: unknown) => base64url(new TextEncoder().encode(JSON.stringify(value)));

async function token(userId: string, key: CryptoKey, kid: string) {
  const body = encode({ kid, alg: 'RS256' }) + '.' + encode({ sub: userId, sid: 'sess_fixture',
    iss: 'https://clerk.test', azp: 'https://inkpoem.test', exp: Math.floor(Date.now() / 1000) + 600 });
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(body));
  return body + '.' + base64url(new Uint8Array(signature));
}

describe('account closure races at Worker HTTP and weekly reporting boundaries', () => {
  it('returns 423 for both in-flight DELETEs and preserves head, history, and their R2 objects', async () => {
    const keys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
    const kid = uuid();
    const jwk = { ...await crypto.subtle.exportKey('jwk', keys.publicKey), kid };
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ keys: [jwk] }));
    try {
      for (const suffix of ['', '/versions/1']) {
        const user = uid();
        await creator(user);
        const old = candidate(user);
        const head = { ...old, objectId: uuid(), baseRevision: 1 };
        await seed(old, true);
        await seed(head, true);
        const bindings = { ...env, DB: freezeAtRateLimit(user) } as WorkerEnv;
        const response = await worker.fetch(new Request('https://inkpoem.test/api/me/projects/' + old.projectId + suffix, {
          method: 'DELETE', headers: { Authorization: 'Bearer ' + await token(user, keys.privateKey, kid), 'X-Project-Revision': '2' },
        }), bindings);
        expect(response.status).toBe(423);
        expect(await response.json()).toMatchObject({ code: 'ACCOUNT_CLOSING' });
        expect(await db.prepare('SELECT snapshot_id, revision, deleted_at FROM private_projects WHERE user_id = ? AND id = ?')
          .bind(user, old.projectId).first()).toMatchObject({ snapshot_id: head.objectId, revision: 2, deleted_at: null });
        for (const [object, state] of [[old, 'history'], [head, 'current']] as const) {
          expect(await db.prepare('SELECT state, title, digest FROM private_project_objects WHERE id = ?').bind(object.objectId).first())
            .toMatchObject({ state, title: 'retained', digest: 'fixture-digest' });
          expect(await env.PRIVATE_PROJECTS.head(snapshotKey(object.objectId))).not.toBeNull();
        }
      }
      const user = uid();
      await ensureUser(db, user, 'fixture@example.test');
      const response = await worker.fetch(new Request('https://inkpoem.test/api/templates', {
        method: 'POST', headers: { Authorization: 'Bearer ' + await token(user, keys.privateKey, kid), 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'blocked template' }),
      }), { ...env, DB: freezeAtRateLimit(user) } as WorkerEnv);
      expect(response.status).toBe(423);
      expect(await response.json()).toMatchObject({ code: 'ACCOUNT_CLOSING' });
      expect(await db.prepare('SELECT COUNT(*) AS n FROM custom_templates WHERE user_id = ?').bind(user).first()).toMatchObject({ n: 0 });
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('excludes frozen active Creators without losing retained overage, unknown share sizes or historical expiries', async () => {
    const expired = uid(), active = uid();
    const paid = await creator(expired);
    await creator(active);
    // Metadata-only fixture: admitted while Creator, over the Free byte quota after expiry.
    await seed(candidate(expired, FREE_PROJECT_BYTES + 1));
    await db.prepare("UPDATE orders SET fulfilled_at = datetime('now', '-12 months', '-2 days') WHERE id = ?").bind(paid.id).run();
    await db.prepare("INSERT INTO shared_artworks(id,title,author,delete_token_hash,published_at,owner_user_id) VALUES (?,'retained','','fixture',CURRENT_TIMESTAMP,?)")
      .bind(uuid(), expired).run();
    const window = await db.prepare("SELECT date('now','-7 days') AS start, date('now') AS end").first<{ start: string; end: string }>();
    if (!window) throw new Error('Missing reporting window');
    const before = await readWeeklyBusiness(db, window.start, window.end);
    expect(before.activeCreators).toBeGreaterThan(0);
    expect(before.expiredCreators).toBeGreaterThan(0);
    expect(before.overPrivate).toBeGreaterThan(0);
    expect(before.unknownShareAccounts).toBeGreaterThan(0);
    await freeze(expired);
    await freeze(active);
    const after = await readWeeklyBusiness(db, window.start, window.end);
    expect(after).toMatchObject({ activeCreators: before.activeCreators - 1, expiredCreators: before.expiredCreators,
      overAccounts: before.overAccounts, overPrivate: before.overPrivate, overShare: before.overShare,
      overTemplates: before.overTemplates, unknownShareAccounts: before.unknownShareAccounts });
  });
});
