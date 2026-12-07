import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureUser, createPendingStripeOrder, fulfillStripeOrder } from '../../worker/db';
import { DEFAULT_POEM_STYLE } from '../../src/poemStyle';
import type { EditorDraftState } from '../../src/editorDraft/format';
import { routePrivateProjects } from '../../worker/privateProjects/routes';
import { readPrivateBudgets, readPrivateBudgetUsage, type PrivateBudgetSettings } from '../../worker/privateProjects/budgets';
import { advancePrivateInventory } from '../../worker/privateProjects/budgetHealth';
import {
  abandonSnapshot, commitSnapshot, deleteProjectVersion, getProjectUsage, getReservationStatus, reserveSnapshot, snapshotKey,
  type ProjectCandidate,
} from '../../worker/privateProjects/store';
import { cleanupProjectGarbage, maintainPrivateProjects, sweepUntrackedProjectObjects } from '../../worker/privateProjects/cleanup';

const A = 'private-project-user-a';
const B = 'private-project-user-b';
const ROOT = 'https://inkpoem.test/api/me/projects';
const PROJECT = '00000000-0000-4000-8000-000000000001';
const ASSET = '00000000-0000-4000-8000-000000000002';
const ONE_PIXEL_PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf8sAAAAASUVORK5CYII='), c => c.charCodeAt(0));

function scene(): EditorDraftState {
  return {
    poem: { title: 'Ink', author: '', body: 'A poem', sourceNote: '' },
    poemStyle: { ...DEFAULT_POEM_STYLE },
    canvasWidth: 1080, canvasHeight: 1350, presetSize: 'custom',
    background: {
      backgroundType: 'image', backgroundColor: '#fff',
      gradientColor1: '#fff', gradientColor2: '#eee', gradientDirection: 'to bottom',
      bgBrightness: 100, bgBlur: 0, backgroundImage: 'draft-asset:' + ASSET,
    },
    typography: {
      fontFamily: 'serif', fontSize: 42, textColor: '#000', textAlign: 'center',
      writingMode: 'horizontal-tb', padding: 40, lineHeight: 1.5,
      letterSpacing: 0, columns: 1, columnGap: 0,
      textShadowEnabled: false, textShadowColor: '#000', textShadowBlur: 0,
      textShadowOffsetX: 0, textShadowOffsetY: 0,
    },
    decorations: {
      showBorder: false, borderStyle: 'solid', showStamp: true,
      stamp: { text: '印', style: 'brush', fontFamily: 'serif', positionX: 80, positionY: 80, size: 120, rotation: 0, opacity: 1 },
      poemPosition: { positionX: 50, positionY: 50 }, customTexts: [], logos: [], signatures: [],
    },
  };
}

function bundle(title = 'Ink', doc = scene(), raw = ONE_PIXEL_PNG) {
  const manifest = new TextEncoder().encode(JSON.stringify({
    schemaVersion: 1, title, document: doc,
    assets: [{ id: ASSET, mime: 'image/png', bytes: raw.byteLength }],
  }));
  const bytes = new Uint8Array(4 + manifest.length + raw.length);
  new DataView(bytes.buffer).setUint32(0, manifest.length);
  bytes.set(manifest, 4);
  bytes.set(raw, 4 + manifest.length);
  return bytes;
}

function req(path = '', method = 'GET', bytes?: Uint8Array<ArrayBuffer>, rev?: number, owner = A, bucket = env.PRIVATE_PROJECTS, db = env.DB, settings: PrivateBudgetSettings = {}) {
  const headers = new Headers();
  if (bytes) headers.set('content-type', 'application/octet-stream');
  if (rev !== undefined) headers.set('X-Project-Revision', String(rev));
  return routePrivateProjects(new Request(ROOT + path, { method, headers, body: bytes }), db, bucket, owner, settings);
}

async function reset() {
  const objects = await env.PRIVATE_PROJECTS.list({ prefix: 'snapshots/' });
  if (objects.objects.length) await env.PRIVATE_PROJECTS.delete(objects.objects.map(obj => obj.key));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM private_projects'),
    env.DB.prepare('DELETE FROM private_project_objects'),
    env.DB.prepare('DELETE FROM private_project_gc_state'),
    env.DB.prepare('DELETE FROM private_storage_uncertain'),
    env.DB.prepare('DELETE FROM private_budget_days'),
    env.DB.prepare(`UPDATE private_storage_budget SET started_day = date('now'), baseline_verified_at = NULL,
      inventory_revision = 0, inventory_cursor = NULL, inventory_started_at = NULL, inventory_bytes = 0,
      inventory_objects = 0, inventory_unmatched = 0, inventory_completed_at = NULL,
      inventory_completed_bytes = NULL, inventory_completed_objects = NULL, inventory_completed_unmatched = NULL,
      inventory_previous_bytes = NULL WHERE id = 1`),
    env.DB.prepare('DELETE FROM rate_limits WHERE key IN (?, ?)').bind('private-project:' + A, 'private-project:' + B),
    env.DB.prepare('DELETE FROM credit_transactions WHERE user_id IN (?, ?)').bind(A, B),
    env.DB.prepare('DELETE FROM orders WHERE user_id IN (?, ?)').bind(A, B),
    env.DB.prepare('DELETE FROM credit_accounts WHERE user_id IN (?, ?)').bind(A, B),
    env.DB.prepare('DELETE FROM users WHERE id IN (?, ?)').bind(A, B),
  ]);
}
beforeEach(async () => {
  await reset();
  await ensureUser(env.DB, A, 'a@example.test');
  await ensureUser(env.DB, B, 'b@example.test');
});
afterEach(reset);

function candidate(projectId: string, bytes: number, baseRevision = 0, userId = A): ProjectCandidate {
  return { projectId, baseRevision, userId, byteSize: bytes, objectId: crypto.randomUUID(), title: 'Ink', digest: 'test-digest', assetIndex: {} };
}

async function seed(c: ProjectCandidate) {
  expect(await reserveSnapshot(env.DB, c)).toBe(true);
  expect(await commitSnapshot(env.DB, c)).toBe(true);
}

const PURCHASES = {
  starter_20: { amountPaidCents: 199, creditsGranted: 20 },
  pro_54: { amountPaidCents: 499, creditsGranted: 54 },
  plus_112: { amountPaidCents: 999, creditsGranted: 112 },
} as const;

/** Pro by default: 500 MB, the storage these version tests were written for. */
async function upgrade(packageId: keyof typeof PURCHASES = 'pro_54') {
  const order = await createPendingStripeOrder(env.DB, {
    userId: A, stripeSessionId: 'cs_private_creator_' + crypto.randomUUID(), packageId,
    currency: 'usd', ...PURCHASES[packageId],
  });
  await fulfillStripeOrder(env.DB, order.stripe_session_id, 'pi_' + crypto.randomUUID());
  return order;
}

describe('private projects against D1 and R2', () => {
  it('writes a recoverable snapshot, replays identical saves, and keeps reads owner-only and uncached', async () => {
    const original = bundle();
    const created = await req('/' + PROJECT, 'PUT', original, 0);
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ project: { id: PROJECT, title: 'Ink', revision: 1, byteSize: original.length } });
    expect(await (await req('/' + PROJECT, 'PUT', original, 0)).json()).toMatchObject({ replayed: true });
    expect((await env.PRIVATE_PROJECTS.list()).objects).toHaveLength(1);
    expect(await (await req()).json()).toMatchObject({ projects: [{ id: PROJECT }] });
    expect(await (await req('', 'GET', undefined, undefined, B)).json()).toEqual({ projects: [] });
    expect((await req('/' + PROJECT, 'GET', undefined, undefined, B)).status).toBe(404);
    expect((await req('/' + PROJECT + '/snapshot?revision=1', 'GET', undefined, undefined, B)).status).toBe(404);
    expect((await req('/' + PROJECT + '/assets/' + ASSET + '?revision=1', 'GET', undefined, undefined, B)).status).toBe(404);
    expect((await req('/' + PROJECT, 'DELETE', undefined, 1, B)).status).toBe(404);
    const read = await req('/' + PROJECT + '/snapshot?revision=1');
    expect(read.headers.get('cache-control')).toBe('no-store');
    expect(new Uint8Array(await read.arrayBuffer())).toEqual(original);
    const asset = await req('/' + PROJECT + '/assets/' + ASSET + '?revision=1');
    expect(asset.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await asset.arrayBuffer())).toEqual(ONE_PIXEL_PNG);
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ projectCount: 1, usedBytes: original.length, reservedBytes: 0, cleanupBytes: 0, projectLimit: 5 });
    expect((await env.ARTWORKS.list({ prefix: 'snapshots/' })).objects).toHaveLength(0);
  });

  it('rejects stale overwrites, releases superseded bytes and prevents delayed resurrection after deletion', async () => {
    expect((await req('/' + PROJECT, 'PUT', bundle(), 0)).status).toBe(201);
    expect((await req('/' + PROJECT, 'PUT', bundle('Updated'), 1)).status).toBe(200);
    expect((await req('/' + PROJECT, 'PUT', bundle('Stale'), 1)).status).toBe(409);
    expect((await req('/' + PROJECT + '/snapshot?revision=1')).status).toBe(409);
    expect((await env.PRIVATE_PROJECTS.list()).objects).toHaveLength(1);
    expect((await req('/' + PROJECT, 'DELETE', undefined, 1)).status).toBe(409);
    expect((await req('/' + PROJECT, 'DELETE', undefined, 2)).status).toBe(200);
    expect((await req('/' + PROJECT, 'DELETE', undefined, 2)).status).toBe(200);
    expect((await req('/' + PROJECT, 'PUT', bundle(), 0)).status).toBe(409);
    expect((await req('/' + PROJECT)).status).toBe(404);
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ projectCount: 0, usedBytes: 0, cleanupBytes: 0 });
    expect((await env.PRIVATE_PROJECTS.list()).objects).toHaveLength(0);
  });

  it('validates references, image signatures and exact bundle framing before reserving', async () => {
    const doc = scene();
    doc.background.backgroundImage = 'https://example.test/private.png';
    expect((await req('/' + PROJECT, 'PUT', bundle('Bad', doc), 0)).status).toBe(400);
    expect((await req('/' + PROJECT, 'PUT', bundle('Bad', scene(), new Uint8Array(100)), 0)).status).toBe(400);
    expect((await req('/' + PROJECT, 'PUT', bundle().slice(0, -1), 0)).status).toBe(400);
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ projectCount: 0, reservedBytes: 0 });
    expect((await env.PRIVATE_PROJECTS.list()).objects).toHaveLength(0);
  });

  it('atomically reserves project count and bytes across concurrent saves and scopes usage per user', async () => {
    for (let i = 0; i < 4; i++) await seed(candidate(crypto.randomUUID(), 10_000_000));
    const attempts = Array.from({ length: 8 }, () => candidate(crypto.randomUUID(), 10_000_000));
    const results = await Promise.all(attempts.map(c => reserveSnapshot(env.DB, c)));
    expect(results.filter(Boolean)).toHaveLength(1);
    const winner = attempts[results.indexOf(true)];
    expect(await commitSnapshot(env.DB, winner)).toBe(true);
    expect(await reserveSnapshot(env.DB, candidate(crypto.randomUUID(), 1))).toBe(false);
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ projectCount: 5, usedBytes: 50_000_000, byteLimit: 50_000_000 });
    expect(await reserveSnapshot(env.DB, candidate(crypto.randomUUID(), 1, 0, B))).toBe(true);
  });

  it('reports a retryable conflict when a competing reservation finishes before failure diagnosis', async () => {
    const other = crypto.randomUUID();
    const previous = candidate(other, 100);
    await seed(previous);
    await env.PRIVATE_PROJECTS.put(snapshotKey(previous.objectId), new Uint8Array(100));
    const winner = candidate(other, 101, 1);
    expect(await reserveSnapshot(env.DB, winner)).toBe(true);
    await env.PRIVATE_PROJECTS.put(snapshotKey(winner.objectId), new Uint8Array(101));
    // Let the losing INSERT execute against real D1 while the winner is pending,
    // then finish the winner before returning the INSERT result to the route.
    const racingDb = {
      prepare(sql: string) {
        const statement = env.DB.prepare(sql);
        if (!sql.includes('INSERT INTO private_project_objects')) return statement;
        return { bind(...values: unknown[]) {
          const bound = statement.bind(...values);
          return { async first<T>() {
            const result = await bound.first<T>();
            expect(result).toBeNull();
            expect(await commitSnapshot(env.DB, winner)).toBe(true);
            expect(await cleanupProjectGarbage(env.DB, env.PRIVATE_PROJECTS, A)).toBe(1);
            return result;
          } };
        } };
      },
      batch: env.DB.batch.bind(env.DB),
    } as unknown as D1Database;
    const lost = await req('/' + PROJECT, 'PUT', bundle(), 0, A, env.PRIVATE_PROJECTS, racingDb);
    expect(lost.status).toBe(409);
    expect(await lost.json()).toMatchObject({ code: 'PROJECT_CONFLICT' });
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ projectCount: 1, reservedBytes: 0, cleanupBytes: 0 });
    expect((await req('/' + PROJECT, 'PUT', bundle(), 0)).status).toBe(201);
  });

  it('still reports real quota exhaustion when no reservation is pending', async () => {
    for (let i = 0; i < 5; i++) await seed(candidate(crypto.randomUUID(), 100));
    const response = await req('/' + PROJECT, 'PUT', bundle(), 0);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'PROJECT_QUOTA_EXCEEDED', usage: { projectCount: 5, reservedBytes: 0, cleanupBytes: 0 } });
  });

  it('grants private storage by package; the largest active purchase applies', async () => {
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ tier: 'free', byteLimit: 50_000_000 });
    const starter = await upgrade('starter_20');
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ tier: 'creator', projectLimit: 50, byteLimit: 250_000_000 });
    // 250 MB is enforced at admission.
    await seed(candidate(PROJECT, 250_000_000));
    expect(await reserveSnapshot(env.DB, candidate(crypto.randomUUID(), 1))).toBe(false);

    const plus = await upgrade('plus_112');
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ byteLimit: 1_000_000_000 });
    expect(await reserveSnapshot(env.DB, candidate(crypto.randomUUID(), 1))).toBe(true);
    // A later, smaller purchase does not lower the active Plus storage.
    await upgrade('pro_54');
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ byteLimit: 1_000_000_000 });

    // When Plus passes its 12 months, the still-active Pro purchase applies.
    await env.DB.prepare("UPDATE orders SET fulfilled_at = datetime('now', '-13 months') WHERE id IN (?, ?)")
      .bind(plus.id, starter.id).run();
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ tier: 'creator', byteLimit: 500_000_000 });
  });

  it('uses Creator limits at reserve and commit; expiry retains projects and only permits non-growth', async () => {
    const order = await upgrade();
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ tier: 'creator', projectLimit: 50, byteLimit: 500_000_000 });
    const existing = candidate(PROJECT, 15_000_000);
    await seed(existing);
    for (let i = 0; i < 4; i++) await seed(candidate(crypto.randomUUID(), 15_000_000));
    const pending = candidate(crypto.randomUUID(), 1_000);
    expect(await reserveSnapshot(env.DB, pending)).toBe(true);
    await env.DB.prepare("UPDATE orders SET fulfilled_at = datetime('now', '-2 years') WHERE id = ?").bind(order.id).run();
    expect(await commitSnapshot(env.DB, pending)).toBe(false);
    await abandonSnapshot(env.DB, pending.objectId);
    await cleanupProjectGarbage(env.DB, env.PRIVATE_PROJECTS, A);
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ tier: 'free', projectCount: 5, usedBytes: 75_000_000, projectLimit: 5 });
    const growing = candidate(PROJECT, 15_000_001, 1);
    expect(await reserveSnapshot(env.DB, growing)).toBe(false);
    expect(await getReservationStatus(env.DB, growing)).toMatchObject({ revisionMatches: true, saveAllowed: false });
    expect(await getReservationStatus(env.DB, candidate(PROJECT, 15_000_000, 1))).toMatchObject({ revisionMatches: true, saveAllowed: true });
    const smaller = candidate(PROJECT, 14_999_999, 1);
    expect(await getReservationStatus(env.DB, smaller)).toMatchObject({ revisionMatches: true, saveAllowed: true });
    expect(await reserveSnapshot(env.DB, smaller)).toBe(true);
    expect(await commitSnapshot(env.DB, smaller)).toBe(true);
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ usedBytes: 74_999_999, cleanupBytes: 15_000_000 });
  });

  it('retains durable debt on failed object cleanup and recovers expired reservations and late orphan writes', async () => {
    const c = candidate(PROJECT, 100);
    expect(await reserveSnapshot(env.DB, c)).toBe(true);
    await env.PRIVATE_PROJECTS.put(snapshotKey(c.objectId), new Uint8Array(100));
    await abandonSnapshot(env.DB, c.objectId);
    const failing = { delete: async () => { throw new Error('injected'); } } as unknown as R2Bucket;
    await expect(cleanupProjectGarbage(env.DB, failing, A)).rejects.toThrow('injected');
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ cleanupBytes: 100 });
    expect(await reserveSnapshot(env.DB, candidate(crypto.randomUUID(), 1))).toBe(false);
    expect(await cleanupProjectGarbage(env.DB, env.PRIVATE_PROJECTS, A)).toBe(1);
    const stalled = candidate(PROJECT, 100);
    expect(await reserveSnapshot(env.DB, stalled)).toBe(true);
    await env.DB.prepare("UPDATE private_project_objects SET created_at = datetime('now', '-2 hours') WHERE id = ?").bind(stalled.objectId).run();
    await maintainPrivateProjects(env.DB, env.PRIVATE_PROJECTS);
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ reservedBytes: 0, cleanupBytes: 0 });
    expect(await commitSnapshot(env.DB, stalled)).toBe(false);
    await env.PRIVATE_PROJECTS.put(snapshotKey(stalled.objectId), new Uint8Array(100));
    // A late put can exist physically after its reservation debt is gone.
    // The tracked quota admits a new save, not a hard physical bucket cap.
    const next = candidate(crypto.randomUUID(), 200);
    expect(await reserveSnapshot(env.DB, next)).toBe(true);
    await env.PRIVATE_PROJECTS.put(snapshotKey(next.objectId), new Uint8Array(200));
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ usedBytes: 0, reservedBytes: 200, cleanupBytes: 0 });
    expect((await env.PRIVATE_PROJECTS.list()).objects.reduce((sum, obj) => sum + obj.size, 0)).toBe(300);
    expect(await sweepUntrackedProjectObjects(env.DB, env.PRIVATE_PROJECTS, Date.now() + 3 * 60 * 60 * 1000)).toBe(1);
    expect(await env.PRIVATE_PROJECTS.get(snapshotKey(stalled.objectId))).toBeNull();
    expect(await env.PRIVATE_PROJECTS.get(snapshotKey(next.objectId))).not.toBeNull();
    expect(await commitSnapshot(env.DB, next)).toBe(true);
  });

  it('keeps five Creator versions including head, evicts oldest only, and counts complete bundles', async () => {
    await upgrade();
    const path = '/' + PROJECT;
    const versions = path + '/versions';
    const saved = Array.from({ length: 6 }, (_, i) => bundle('Version ' + (i + 1)));
    for (let i = 0; i < saved.length; i++) {
      expect((await req(path, 'PUT', saved[i], i)).status).toBe(i ? 200 : 201);
    }
    expect(await (await req(path, 'PUT', saved[5], 5)).json()).toMatchObject({ replayed: true });
    const listing = await (await req(versions)).json<{ versions: { revision: number; isCurrent: boolean }[] }>();
    expect(listing.versions.map(v => [v.revision, v.isCurrent])).toEqual([[6, true], [5, false], [4, false], [3, false], [2, false]]);
    expect((await req(versions + '/1/snapshot')).status).toBe(404);
    expect(new Uint8Array(await (await req(versions + '/2/snapshot')).arrayBuffer())).toEqual(saved[1]);
    expect(new Uint8Array(await (await req(versions + '/2/assets/' + ASSET)).arrayBuffer())).toEqual(ONE_PIXEL_PNG);
    expect((await req(versions, 'GET', undefined, undefined, B)).status).toBe(404);
    expect((await req(versions + '/2/snapshot', 'GET', undefined, undefined, B)).status).toBe(404);
    expect((await req(versions + '/2/assets/' + ASSET, 'GET', undefined, undefined, B)).status).toBe(404);
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ usedBytes: saved.slice(1).reduce((n, b) => n + b.length, 0), versionCount: 5, versionLimit: 5 });
    expect((await env.PRIVATE_PROJECTS.list()).objects).toHaveLength(5);
    // The restored source is the oldest and is evicted by the restore itself.
    expect((await req(versions + '/2/restore', 'POST', undefined, 6)).status).toBe(200);
    expect(await (await req(versions + '/2/restore', 'POST', undefined, 6)).json()).toMatchObject({ replayed: true, project: { revision: 7 } });
    expect(new Uint8Array(await (await req(path + '/snapshot?revision=7')).arrayBuffer())).toEqual(saved[1]);
    expect((await req(versions + '/3/restore', 'POST', undefined, 6)).status).toBe(409);
    expect((await req(versions + '/7', 'DELETE', undefined, 7)).status).toBe(409);
    expect((await req(path, 'DELETE', undefined, 7)).status).toBe(200);
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ usedBytes: 0, versionCount: 0, cleanupBytes: 0 });
    expect((await env.PRIVATE_PROJECTS.list()).objects).toHaveLength(0);
  });

  it.each([
    { stage: 'metadata', winningVersion: 2 },
    { stage: 'object', winningVersion: 2 },
    { stage: 'metadata', winningVersion: 3 },
    { stage: 'object', winningVersion: 3 },
  ])('rechecks restore after $stage eviction by restore of version $winningVersion', async ({ stage, winningVersion }) => {
    await upgrade();
    const path = '/' + PROJECT;
    const versions = path + '/versions';
    const saved = Array.from({ length: 6 }, (_, i) => bundle('Version ' + (i + 1)));
    for (let i = 0; i < saved.length; i++) {
      expect((await req(path, 'PUT', saved[i], i)).status).toBe(i ? 200 : 201);
    }
    let wins = 0;
    const win = async () => {
      expect(++wins).toBe(1);
      const winner = await req(versions + '/' + winningVersion + '/restore', 'POST', undefined, 6);
      expect(winner.status).toBe(200);
      expect(await winner.json()).toMatchObject({ replayed: false, project: { revision: 7 } });
      expect((await req(versions + '/2/snapshot')).status).toBe(404);
    };
    const racingDb = {
      prepare(sql: string) {
        const statement = env.DB.prepare(sql);
        if (stage !== 'metadata' || !sql.includes('AND o.base_revision = ? - 1')) return statement;
        return { bind(...values: unknown[]) {
          const bound = statement.bind(...values);
          return { async first<T>() {
            await win();
            return bound.first<T>();
          } };
        } };
      },
      batch: env.DB.batch.bind(env.DB),
    } as unknown as D1Database;
    const racingBucket = {
      async get(key: string) {
        await win();
        return env.PRIVATE_PROJECTS.get(key);
      },
    } as unknown as R2Bucket;
    const loser = await req(versions + '/2/restore', 'POST', undefined, 6, A,
      stage === 'object' ? racingBucket : env.PRIVATE_PROJECTS, racingDb);
    expect(wins).toBe(1);
    if (winningVersion === 2) {
      expect(loser.status).toBe(200);
      expect(await loser.json()).toMatchObject({ replayed: true, project: { revision: 7 } });
    } else {
      expect(loser.status).toBe(409);
      expect(await loser.json()).toMatchObject({ code: 'PROJECT_CONFLICT' });
    }
    expect(new Uint8Array(await (await req(path + '/snapshot?revision=7')).arrayBuffer())).toEqual(saved[winningVersion - 1]);
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ versionCount: 5, reservedBytes: 0, cleanupBytes: 0 });
    expect((await env.PRIVATE_PROJECTS.list()).objects).toHaveLength(5);
  });

  it('distinguishes missing history and missing storage while the head is unchanged', async () => {
    await upgrade();
    const path = '/' + PROJECT;
    const versions = path + '/versions';
    expect((await req(path, 'PUT', bundle(), 0)).status).toBe(201);
    expect((await req(path, 'PUT', bundle('Second'), 1)).status).toBe(200);
    const source = await env.DB.prepare("SELECT id FROM private_project_objects WHERE user_id = ? AND project_id = ? AND state = 'history'")
      .bind(A, PROJECT).first<{ id: string }>();
    expect(source).not.toBeNull();
    await env.PRIVATE_PROJECTS.delete(snapshotKey(source!.id));
    const missingObject = await req(versions + '/1/restore', 'POST', undefined, 2);
    expect(missingObject.status).toBe(503);
    expect(await missingObject.json()).toMatchObject({ code: 'PROJECT_STORAGE_UNAVAILABLE' });
    expect((await req(versions + '/1', 'DELETE', undefined, 2)).status).toBe(200);
    const missingVersion = await req(versions + '/1/restore', 'POST', undefined, 2);
    expect(missingVersion.status).toBe(404);
    expect(await missingVersion.json()).toMatchObject({ code: 'PROJECT_NOT_FOUND' });
  });

  it('retires history successfully with the 0018 garbage timestamp trigger', async () => {
    await upgrade();
    const path = '/' + PROJECT;
    const versions = path + '/versions';
    expect((await req(path, 'PUT', bundle(), 0)).status).toBe(201);
    expect((await req(path, 'PUT', bundle('Second'), 1)).status).toBe(200);
    const third = bundle('Third');
    expect((await req(path, 'PUT', third, 2)).status).toBe(200);
    const source = await env.DB.prepare("SELECT id FROM private_project_objects WHERE user_id = ? AND project_id = ? AND base_revision = 0 AND state = 'history'")
      .bind(A, PROJECT).first<{ id: string }>();
    expect(source).not.toBeNull();
    expect(await deleteProjectVersion(env.DB, B, PROJECT, 1, 3)).toBe(false);
    expect(await deleteProjectVersion(env.DB, A, PROJECT, 1, 2)).toBe(false);
    expect(await deleteProjectVersion(env.DB, A, PROJECT, 3, 3)).toBe(false);
    expect(await deleteProjectVersion(env.DB, A, PROJECT, 1, 3)).toBe(true);
    expect(await env.DB.prepare('SELECT state, garbage_since FROM private_project_objects WHERE id = ?')
      .bind(source!.id).first()).toMatchObject({ state: 'garbage', garbage_since: expect.any(String) });
    expect(await deleteProjectVersion(env.DB, A, PROJECT, 1, 3)).toBe(false);
    const deleted = await req(versions + '/2', 'DELETE', undefined, 3);
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toMatchObject({ deleted: true });
    expect((await req(versions + '/2', 'DELETE', undefined, 3)).status).toBe(404);
    expect(new Uint8Array(await (await req(path + '/snapshot?revision=3')).arrayBuffer())).toEqual(third);
  });

  it('preserves grandfathered history after expiry and permits owner-only deletion and non-growing restore', async () => {
    const order = await upgrade();
    const path = '/' + PROJECT;
    const versions = path + '/versions';
    const first = bundle('First');
    const second = bundle('Second longer');
    expect((await req(path, 'PUT', first, 0)).status).toBe(201);
    expect((await req(path, 'PUT', second, 1)).status).toBe(200);
    await env.DB.prepare("UPDATE orders SET fulfilled_at = datetime('now', '-2 years') WHERE id = ?").bind(order.id).run();
    expect((await req(path, 'PUT', bundle('Third'), 2)).status).toBe(200);
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ tier: 'free', versionLimit: 1, versionCount: 2, usedBytes: first.length + bundle('Third').length });
    expect((await req(versions + '/2/snapshot')).status).toBe(404);
    expect((await req(versions + '/1/restore', 'POST', undefined, 3, B)).status).toBe(404);
    expect((await req(versions + '/1', 'DELETE', undefined, 3, B)).status).toBe(404);
    expect((await req(versions + '/1/restore', 'POST', undefined, 3)).status).toBe(200);
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ versionCount: 2, usedBytes: 2 * first.length });
    expect((await req(versions + '/1', 'DELETE', undefined, 3)).status).toBe(409);
    expect((await req(versions + '/1', 'DELETE', undefined, 4)).status).toBe(200);
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ versionCount: 1, usedBytes: first.length, cleanupBytes: 0 });
  });

  it('reserves history bytes and does not evict history to admit an oversized save', async () => {
    await upgrade();
    const a = candidate(PROJECT, 100_000_000);
    await seed(a);
    for (let i = 1; i < 5; i++) await seed(candidate(PROJECT, 100_000_000, i));
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ usedBytes: 500_000_000, versionCount: 5 });
    expect(await reserveSnapshot(env.DB, candidate(PROJECT, 100_000_001, 5))).toBe(false);
    const next = candidate(PROJECT, 100_000_000, 5);
    expect(await reserveSnapshot(env.DB, next)).toBe(true);
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ reservedBytes: 100_000_000, usedBytes: 500_000_000 });
    expect(await commitSnapshot(env.DB, next)).toBe(true);
    expect(await getProjectUsage(env.DB, A)).toMatchObject({ usedBytes: 500_000_000, versionCount: 5, cleanupBytes: 100_000_000 });
  });

  it('blocks concurrent history deletion during restore reservation and preserves versions on failure', async () => {
    await upgrade();
    const path = '/' + PROJECT;
    const versions = path + '/versions';
    expect((await req(path, 'PUT', bundle(), 0)).status).toBe(201);
    expect((await req(path, 'PUT', bundle('Second'), 1)).status).toBe(200);
    const pending = { ...candidate(PROJECT, 100, 2), sourceRevision: 1 };
    expect(await reserveSnapshot(env.DB, pending)).toBe(true);
    expect((await req(versions + '/1', 'DELETE', undefined, 2)).status).toBe(409);
    expect((await req(path, 'DELETE', undefined, 2)).status).toBe(409);
    await abandonSnapshot(env.DB, pending.objectId);
    await cleanupProjectGarbage(env.DB, env.PRIVATE_PROJECTS, A);
    const failing = {
      get: (key: string) => env.PRIVATE_PROJECTS.get(key),
      put: async () => { throw new Error('injected'); },
      delete: (keys: string | string[]) => env.PRIVATE_PROJECTS.delete(keys),
    } as unknown as R2Bucket;
    expect((await req(versions + '/1/restore', 'POST', undefined, 2, A, failing)).status).toBe(503);
    expect(new Uint8Array(await (await req(versions + '/1/snapshot')).arrayBuffer())).toEqual(bundle());
    expect(new Uint8Array(await (await req(path + '/snapshot?revision=2')).arrayBuffer())).toEqual(bundle('Second'));
    expect(await sweepUntrackedProjectObjects(env.DB, env.PRIVATE_PROJECTS, Date.now() + 3 * 60 * 60 * 1000)).toBe(0);
  });

  it('does not lose a previous snapshot on R2 put failure or ambiguous abandon', async () => {
    expect((await req('/' + PROJECT, 'PUT', bundle(), 0)).status).toBe(201);
    const failing = {
      put: async () => { throw new Error('injected'); },
      delete: (keys: string | string[]) => env.PRIVATE_PROJECTS.delete(keys),
    } as unknown as R2Bucket;
    expect((await req('/' + PROJECT, 'PUT', bundle('Failed'), 1, A, failing)).status).toBe(503);
    const read = await req('/' + PROJECT + '/snapshot?revision=1');
    expect(new Uint8Array(await read.arrayBuffer())).toEqual(bundle());
    const current = await env.DB.prepare('SELECT snapshot_id FROM private_projects WHERE user_id = ? AND id = ?')
      .bind(A, PROJECT).first<{ snapshot_id: string }>();
    await abandonSnapshot(env.DB, current!.snapshot_id);
    expect(await cleanupProjectGarbage(env.DB, env.PRIVATE_PROJECTS, A)).toBe(0);
    expect(await env.PRIVATE_PROJECTS.get(snapshotKey(current!.snapshot_id))).not.toBeNull();
  });
});

describe('private site budgets', () => {
  it('reports admission from the inserted row despite ledger trigger writes', async () => {
    const admitted = candidate(crypto.randomUUID(), 60);
    expect(await reserveSnapshot(env.DB, admitted)).toBe(true);
    const pending = await env.DB.prepare('SELECT state FROM private_project_objects WHERE id = ?')
      .bind(admitted.objectId).first<{ state: string }>();
    expect(pending).toMatchObject({ state: 'pending' });
    expect(await readPrivateBudgetUsage(env.DB)).toMatchObject({
      tracked_bytes: 60, write_attempts: 1, write_bytes: 60,
    });

    const blocked = candidate(crypto.randomUUID(), 40);
    expect(await reserveSnapshot(env.DB, blocked)).toBe(false);
    expect(await env.DB.prepare('SELECT id FROM private_project_objects WHERE id = ?')
      .bind(blocked.objectId).first()).toBeNull();
    expect(await readPrivateBudgetUsage(env.DB)).toMatchObject({
      tracked_bytes: 60, write_attempts: 1, write_bytes: 60,
    });
    expect(await commitSnapshot(env.DB, admitted)).toBe(true);
  });
  it('charges only admitted attempts atomically across owners, including failed uploads', async () => {
    const budget = readPrivateBudgets({ PRIVATE_PROJECT_DAILY_WRITE_LIMIT: '1', PRIVATE_PROJECT_DAILY_WRITE_BYTES: '100' });
    const a = candidate(crypto.randomUUID(), 60);
    const b = candidate(crypto.randomUUID(), 60, 0, B);
    // Migration day cannot reconstruct earlier traffic.
    expect(await reserveSnapshot(env.DB, a, budget)).toBe(false);
    await env.DB.prepare("UPDATE private_storage_budget SET started_day = date('now', '-1 day') WHERE id = 1").run();
    const admitted = await Promise.all([reserveSnapshot(env.DB, a, budget), reserveSnapshot(env.DB, b, budget)]);
    expect(admitted.filter(Boolean)).toHaveLength(1);
    const winner = admitted[0] ? a : b;
    await abandonSnapshot(env.DB, winner.objectId);
    await cleanupProjectGarbage(env.DB, env.PRIVATE_PROJECTS);
    const usage = await readPrivateBudgetUsage(env.DB);
    expect(usage).toMatchObject({ write_attempts: 1, write_bytes: 60, tracked_bytes: 0, uncertain_bytes: 60 });
    expect(await reserveSnapshot(env.DB, candidate(crypto.randomUUID(), 1), budget)).toBe(false);
  });

  it('fails a configured physical cap closed before baseline and reserves across accounts', async () => {
    const budget = readPrivateBudgets({ PRIVATE_PROJECT_TOTAL_STORAGE_BYTES: '100' });
    const a = candidate(crypto.randomUUID(), 60);
    const b = candidate(crypto.randomUUID(), 60, 0, B);
    expect(await reserveSnapshot(env.DB, a, budget)).toBe(false);
    await advancePrivateInventory(env.DB, env.PRIVATE_PROJECTS);
    // Simulated authorized attestation after a clean, quiesced staging sweep.
    await env.DB.prepare('UPDATE private_storage_budget SET baseline_verified_at = CURRENT_TIMESTAMP WHERE id = 1').run();
    const admitted = await Promise.all([reserveSnapshot(env.DB, a, budget), reserveSnapshot(env.DB, b, budget)]);
    expect(admitted.filter(Boolean)).toHaveLength(1);
    expect(await readPrivateBudgetUsage(env.DB)).toMatchObject({ tracked_bytes: 60, physical_ready: 1 });
    const winner = admitted[0] ? a : b;
    await commitSnapshot(env.DB, winner);
    expect(await readPrivateBudgetUsage(env.DB)).toMatchObject({ tracked_bytes: 60 });
    expect(await reserveSnapshot(env.DB, candidate(crypto.randomUUID(), 41, 0, admitted[0] ? B : A), budget)).toBe(false);
  });

  it('keeps exact replays, reads and deletion available during a site pause', async () => {
    const data = bundle();
    const paused = { PRIVATE_PROJECT_WRITES_PAUSED: 'true' };
    const configured = (path: string, method: string, bytes?: Uint8Array<ArrayBuffer>, rev?: number) =>
      req(path, method, bytes, rev, A, env.PRIVATE_PROJECTS, env.DB, paused);
    expect((await req('/' + PROJECT, 'PUT', data, 0)).status).toBe(201);
    expect(await (await configured('/' + PROJECT, 'PUT', data, 0)).json()).toMatchObject({ replayed: true });
    const blocked = await configured('/' + PROJECT, 'PUT', bundle('Blocked'), 1);
    expect(blocked.status).toBe(503);
    expect(await blocked.json()).toMatchObject({ code: 'PROJECT_SITE_WRITE_PAUSED' });
    expect((await configured('/' + PROJECT + '/snapshot?revision=1', 'GET')).status).toBe(200);
    expect((await configured('/' + PROJECT, 'DELETE', undefined, 1)).status).toBe(200);
    expect(await readPrivateBudgetUsage(env.DB)).toMatchObject({ tracked_bytes: 0, write_attempts: 1 });
  });

  it('blocks restore with daily budget and keeps the prior versions readable', async () => {
    await upgrade();
    expect((await req('/' + PROJECT, 'PUT', bundle(), 0)).status).toBe(201);
    expect((await req('/' + PROJECT, 'PUT', bundle('second'), 1)).status).toBe(200);
    await env.DB.prepare("UPDATE private_storage_budget SET started_day = date('now', '-1 day') WHERE id = 1").run();
    const response = await req('/' + PROJECT + '/versions/1/restore', 'POST', undefined, 2, A, env.PRIVATE_PROJECTS, env.DB, { PRIVATE_PROJECT_DAILY_WRITE_LIMIT: '2' });
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).not.toBeNull();
    expect(await response.json()).toMatchObject({ code: 'PROJECT_SITE_DAILY_BUDGET' });
    expect((await req('/' + PROJECT + '/versions/1/snapshot')).status).toBe(200);
    expect(await readPrivateBudgetUsage(env.DB)).toMatchObject({ write_attempts: 2 });
  });

  it('observes unexpected R2 bytes without deleting objects or claiming readiness', async () => {
    const key = 'snapshots/' + crypto.randomUUID();
    await env.PRIVATE_PROJECTS.put(key, new Uint8Array(17));
    await advancePrivateInventory(env.DB, env.PRIVATE_PROJECTS);
    await env.DB.prepare('UPDATE private_storage_budget SET baseline_verified_at = CURRENT_TIMESTAMP WHERE id = 1').run();
    expect(await readPrivateBudgetUsage(env.DB)).toMatchObject({
      inventory_completed_bytes: 17, inventory_completed_unmatched: 1, physical_ready: 0,
    });
    expect(await env.PRIVATE_PROJECTS.head(key)).not.toBeNull();
    expect(await reserveSnapshot(env.DB, candidate(crypto.randomUUID(), 1), readPrivateBudgets({ PRIVATE_PROJECT_TOTAL_STORAGE_BYTES: '100' }))).toBe(false);
  });

  it('retries dirty inventory after six hours and restores physical admission only after a clean sweep', async () => {
    const budget = readPrivateBudgets({ PRIVATE_PROJECT_TOTAL_STORAGE_BYTES: '100' });
    await advancePrivateInventory(env.DB, env.PRIVATE_PROJECTS);
    // Simulate the authorized baseline attestation after a clean sweep.
    await env.DB.prepare('UPDATE private_storage_budget SET baseline_verified_at = CURRENT_TIMESTAMP WHERE id = 1').run();
    const clean = await readPrivateBudgetUsage(env.DB);
    expect(clean).toMatchObject({ inventory_completed_unmatched: 0, physical_ready: 1 });
    const completedTime = (at: string | null) => Date.parse(at!.replace(' ', 'T') + 'Z');
    const cleanAt = completedTime(clean.inventory_completed_at);
    const key = snapshotKey(crypto.randomUUID());
    await env.PRIVATE_PROJECTS.put(key, new Uint8Array(17));

    // Clean sweeps keep their weekly cadence.
    await advancePrivateInventory(env.DB, env.PRIVATE_PROJECTS, new Date(cleanAt + 6 * 3600_000));
    expect(await readPrivateBudgetUsage(env.DB)).toMatchObject({ inventory_completed_unmatched: 0, inventory_completed_bytes: 0 });
    await advancePrivateInventory(env.DB, env.PRIVATE_PROJECTS, new Date(cleanAt + 7 * 86400_000));
    const dirty = await readPrivateBudgetUsage(env.DB);
    expect(dirty).toMatchObject({ inventory_completed_unmatched: 1, inventory_completed_bytes: 17, physical_ready: 0 });
    expect(await reserveSnapshot(env.DB, candidate(crypto.randomUUID(), 1), budget)).toBe(false);

    // Remediate the object, not the inventory counters. The cap stays
    // closed during backoff, and the next eligible sweep clears the gate.
    await env.PRIVATE_PROJECTS.delete(key);
    const dirtyAt = completedTime(dirty.inventory_completed_at);
    await advancePrivateInventory(env.DB, env.PRIVATE_PROJECTS, new Date(dirtyAt + 6 * 3600_000 - 1));
    expect(await readPrivateBudgetUsage(env.DB)).toMatchObject({ inventory_completed_unmatched: 1, physical_ready: 0 });
    expect(await reserveSnapshot(env.DB, candidate(crypto.randomUUID(), 1), budget)).toBe(false);

    await advancePrivateInventory(env.DB, env.PRIVATE_PROJECTS, new Date(dirtyAt + 6 * 3600_000));
    expect(await readPrivateBudgetUsage(env.DB)).toMatchObject({
      inventory_completed_bytes: 0, inventory_completed_unmatched: 0, physical_ready: 1,
    });
    expect(await reserveSnapshot(env.DB, candidate(crypto.randomUUID(), 1), budget)).toBe(true);
  });

  it('rejects malformed caps before any R2 write and leaves existing local/remote content alone', async () => {
    const response = await req('/' + PROJECT, 'PUT', bundle(), 0, A, env.PRIVATE_PROJECTS, env.DB, { PRIVATE_PROJECT_DAILY_WRITE_BYTES: '-1' });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'PROJECT_SITE_BUDGET_UNAVAILABLE' });
    expect((await env.PRIVATE_PROJECTS.list()).objects).toHaveLength(0);
    expect(await readPrivateBudgetUsage(env.DB)).toMatchObject({ write_attempts: 0, tracked_bytes: 0 });
  });
});
