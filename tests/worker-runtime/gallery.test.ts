import { SELF, env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runOperationalChecks } from '../../worker/maintenance';
import {
  GALLERY_REPORT_HIDE_THRESHOLD, REPORT_RETENTION_DAYS, reportShare, reporterHash, reporterNetwork,
} from '../../worker/gallery';
import { routeAccountShares } from '../../worker/accountShares';
import { drainGalleryNotifications, notifyGalleryPublication } from '../../worker/galleryNotifications';
import { getShareReadiness, tokenHash } from '../../worker/shares';
import { sql } from '../../scripts/gallery-review-sql.mjs';
import type { WorkerEnv } from '../../worker/env';

const ORIGIN = 'https://inkpoem.test';
const SECRET = (env as unknown as WorkerEnv).SHARE_REPORT_SECRET!;

function png() {
  const bytes = new Uint8Array(32);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  new DataView(bytes.buffer).setUint32(16, 1080);
  new DataView(bytes.buffer).setUint32(20, 1350);
  return bytes;
}

const JPEG_BASE64 = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD0eiiivOOo/9k=';
function jpeg() {
  return Uint8Array.from(atob(JPEG_BASE64), (char) => char.charCodeAt(0));
}

interface Share { id: string; deleteToken: string }

function credentials(): Share {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  const id = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_');
  const deleteToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, '0')).join('');
  return { id, deleteToken };
}

async function publish(title: string, expiry: '7d' | '30d' | 'never' = 'never', thumbnail = false): Promise<Share> {
  const share = credentials();
  const body = new FormData();
  body.append('id', share.id);
  body.append('deleteToken', share.deleteToken);
  body.append('artwork', new File([png()], 'artwork.png', { type: 'image/png' }));
  body.append('card', new File([jpeg()], 'card.jpg', { type: 'image/jpeg' }));
  if (thumbnail) body.append('thumbnail', new File([jpeg()], 'thumb.jpg', { type: 'image/jpeg' }));
  body.append('title', title);
  body.append('author', 'Poet');
  body.append('expiry', expiry);
  const response = await SELF.fetch(ORIGIN + '/api/shares', { method: 'POST', headers: { Origin: ORIGIN }, body });
  expect(response.status).toBe(201);
  return share;
}

const USER = 'user_gallery_owner';

function account(path: string, method: string, body?: unknown, userId = USER) {
  const request = new Request(ORIGIN + path, {
    method,
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return routeAccountShares(request, env as unknown as WorkerEnv, userId, path);
}

async function claimResult(shares: Share[], userId = USER): Promise<{ claimed: string[]; ownedElsewhere: string[] }> {
  const response = await account('/api/me/shares/claim', 'POST', { shares }, userId);
  expect(response.status).toBe(200);
  return response.json();
}

async function claim(shares: Share[], userId = USER): Promise<string[]> {
  return (await claimResult(shares, userId)).claimed;
}

function gallery(share: Share, method: 'PUT' | 'DELETE', userId = USER) {
  return account('/api/me/shares/' + share.id + '/gallery', method, undefined, userId);
}

interface AccountShare { id: string; title: string; permanent: boolean; galleryStatus: string; imageUrl: string }

async function accountShares(userId = USER): Promise<AccountShare[]> {
  const response = await account('/api/me/shares', 'GET', undefined, userId);
  expect(response.status).toBe(200);
  return (await response.json() as { shares: AccountShare[] }).shares;
}

/** Publish, claim for USER and submit to the gallery. */
async function submitted(title: string): Promise<Share> {
  const share = await publish(title);
  expect(await claim([share])).toEqual([share.id]);
  expect((await gallery(share, 'PUT')).status).toBe(200);
  return share;
}

async function openReports(): Promise<{ id: string; report_count: number }[]> {
  return (await env.DB.prepare(sql.reports()).all<{ id: string; report_count: number }>()).results;
}

async function review(statements: string[]) {
  for (const statement of statements) await env.DB.prepare(statement).all();
}

async function listedIds(query = ''): Promise<{ ids: string[]; nextCursor: string | null }> {
  const response = await SELF.fetch(ORIGIN + '/api/gallery' + query);
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  const body = await response.json() as { items: { id: string }[]; nextCursor: string | null };
  return { ids: body.items.map((item) => item.id), nextCursor: body.nextCursor };
}

function report(id: string, reason: string, ip: string) {
  return SELF.fetch(ORIGIN + '/api/shares/' + id + '/report', {
    method: 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
    body: JSON.stringify({ reason }),
  });
}

describe('public gallery', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM rate_limits'),
      env.DB.prepare('DELETE FROM share_reports'),
      env.DB.prepare('DELETE FROM gallery_notifications'),
      env.DB.prepare('DELETE FROM shared_artworks'),
    ]);
  });

  it('advertises only confirmed gallery thumbnails and preserves legacy cards', async () => {
    const legacy = await submitted('Legacy thumbnail');
    const modern = await publish('Modern thumbnail', 'never', true);
    expect(await claim([modern])).toEqual([modern.id]);
    expect((await gallery(modern, 'PUT')).status).toBe(200);
    const response = await SELF.fetch(ORIGIN + '/api/gallery');
    const { items } = await response.json() as { items: { id: string; thumbnailUrl: string | null; cardUrl: string }[] };
    expect(items.find(item => item.id === legacy.id)).toMatchObject({ thumbnailUrl: null, cardUrl: '/s/' + legacy.id + '/card.jpg' });
    expect(items.find(item => item.id === modern.id)).toMatchObject({ thumbnailUrl: '/s/' + modern.id + '/thumb.jpg' });
  });

  it('lists a permanent share immediately after its account owner opts in', async () => {
    const share = await publish('Quiet night');
    // An anonymous share cannot be submitted: it has no account yet.
    expect((await gallery(share, 'PUT')).status).toBe(404);

    expect(await claim([share])).toEqual([share.id]);
    expect(await accountShares()).toEqual([expect.objectContaining({ id: share.id, permanent: true, galleryStatus: 'none' })]);

    const requested = await gallery(share, 'PUT');
    expect(await requested.json()).toEqual({ status: 'listed', eligible: true });
    expect((await listedIds()).ids).toEqual([share.id]);
    expect((await accountShares())[0]).toMatchObject({ galleryStatus: 'listed' });
    const response = await SELF.fetch(ORIGIN + '/api/gallery');
    expect(await response.json()).toEqual({
      items: [expect.objectContaining({
        id: share.id, title: 'Quiet night', author: 'Poet',
        url: '/s/' + share.id, imageUrl: '/s/' + share.id + '/image.png', cardUrl: '/s/' + share.id + '/card.jpg', thumbnailUrl: null,
      })],
      nextCursor: null,
    });

    // Asking again keeps the listing rather than resetting it to pending.
    expect(await (await gallery(share, 'PUT')).json()).toEqual({ status: 'listed', eligible: true });
    // Another account cannot change it.
    expect((await gallery(share, 'DELETE', 'user_someone_else')).status).toBe(404);
  });

  it('queues one email per artwork, retries failures and never blocks listing', async () => {
    const share = await submitted('Email alert');
    const count = async () => (await env.DB.prepare('SELECT COUNT(*) AS n FROM gallery_notifications').first<{ n: number }>())?.n;
    expect(await count()).toBe(1);
    await gallery(share, 'PUT');
    await gallery(share, 'DELETE');
    await gallery(share, 'PUT');
    expect(await count()).toBe(1);
    const messages: EmailMessageBuilder[] = [];
    let fails = true;
    const mailEnv = {
      ...env,
      GALLERY_EMAIL_FROM: 'sender@example.com',
      GALLERY_EMAIL_TO: 'reviewer@example.com',
      GALLERY_REVIEW_EMAIL: { send: async (message: EmailMessageBuilder) => {
        messages.push(message);
        if (fails) throw new Error('mail unavailable');
        return { messageId: 'test-message' };
      } },
    } as unknown as WorkerEnv;
    await notifyGalleryPublication(mailEnv, share.id);
    expect((await listedIds()).ids).toEqual([share.id]);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      from: 'sender@example.com', to: 'reviewer@example.com',
      text: expect.stringContaining('https://inkpoem.com/s/' + share.id),
    });
    expect(JSON.stringify(messages[0])).not.toContain(share.deleteToken);
    await notifyGalleryPublication(mailEnv, share.id);
    expect(messages).toHaveLength(1);
    await env.DB.prepare("UPDATE gallery_notifications SET lease_until = datetime('now', '-1 minute')").run();
    fails = false;
    await Promise.all([drainGalleryNotifications(mailEnv), notifyGalleryPublication(mailEnv, share.id)]);
    expect(messages).toHaveLength(2);
    await drainGalleryNotifications(mailEnv);
    expect(messages).toHaveLength(2);
    expect((await env.DB.prepare('SELECT sent_at FROM gallery_notifications WHERE share_id = ?')
      .bind(share.id).first<{ sent_at: string }>())?.sent_at).toBeTruthy();

    // The emailed reject command must work even if the creator withdraws first.
    expect(await (await gallery(share, 'DELETE')).json()).toEqual({ status: 'none', eligible: true });
    const unlisted = await publish('Never opted in');
    await claim([unlisted]);
    const rejected = await env.DB.prepare(sql.reject([share.id, unlisted.id])[0]!).all<{ id: string }>();
    expect(rejected.results.map((row) => row.id)).toEqual([share.id]);
    expect(await (await gallery(share, 'PUT')).json()).toEqual({ status: 'rejected', eligible: true });
    expect(await (await gallery(share, 'DELETE')).json()).toEqual({ status: 'rejected', eligible: true });
    expect((await listedIds()).ids).toEqual([]);
    expect((await SELF.fetch(ORIGIN + '/api/shares/' + share.id)).status).toBe(200);
    expect((await accountShares()).find((row) => row.id === unlisted.id)?.galleryStatus).toBe('none');
    await drainGalleryNotifications(mailEnv);
    expect(messages).toHaveLength(2);
    expect(await count()).toBe(1);
  });

  it.each(['GALLERY_EMAIL_FROM', 'GALLERY_EMAIL_TO'] as const)('keeps notification pending without %s', async (key) => {
    const share = await submitted('Missing address');
    const send = vi.fn(async () => ({ messageId: 'accepted' }));
    const mailEnv = { ...env, GALLERY_REVIEW_EMAIL: { send }, [key]: ' ' } as unknown as WorkerEnv;
    await notifyGalleryPublication(mailEnv, share.id);
    expect(send).not.toHaveBeenCalled();
    const row = await env.DB.prepare('SELECT sent_at, lease_until FROM gallery_notifications WHERE share_id = ?')
      .bind(share.id).first<{ sent_at: string | null; lease_until: string | null }>();
    expect(row).toMatchObject({ sent_at: null, lease_until: null });
    expect((await listedIds()).ids).toEqual([share.id]);
  });

  it.each([undefined, {}, { messageId: '' }, { messageId: '   ' }])(
    'keeps notification pending when provider acceptance is missing (%j)',
    async (response) => {
      const share = await submitted('Missing acceptance');
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
      const send = vi.fn(async (_message: EmailMessageBuilder): Promise<unknown> => response);
      const mailEnv = { ...env, GALLERY_REVIEW_EMAIL: { send } } as unknown as WorkerEnv;
      const sentAt = async () => (await env.DB.prepare(
        'SELECT sent_at FROM gallery_notifications WHERE share_id = ?',
      ).bind(share.id).first<{ sent_at: string | null }>())?.sent_at;
      await notifyGalleryPublication(mailEnv, share.id);
      expect(await sentAt()).toBeNull();
      expect(errors.mock.calls.some(([line]) => String(line).includes('missing_message_id'))).toBe(true);
      expect((await listedIds()).ids).toEqual([share.id]);
      await notifyGalleryPublication(mailEnv, share.id);
      expect(send).toHaveBeenCalledTimes(1);
      await env.DB.prepare("UPDATE gallery_notifications SET lease_until = datetime('now', '-1 minute')").run();
      send.mockResolvedValue({ messageId: 'accepted-message' });
      await drainGalleryNotifications(mailEnv);
      expect(await sentAt()).toBeTruthy();
      await drainGalleryNotifications(mailEnv);
      expect(send).toHaveBeenCalledTimes(2);
    },
  );

  it.each([
    { queryPrefix: 'DELETE FROM rate_limits WHERE expires_at', event: 'ops.rate_limit_prune_failed', field: 'prunedRateLimits' },
    { queryPrefix: 'SELECT id, image_key, card_key FROM shared_artworks', event: 'ops.share_asset_prune_failed', field: 'cleanedShareAssets' },
    { queryPrefix: 'SELECT attempt_id, share_id, image_key, card_key', event: 'ops.orphaned_attempt_prune_failed', field: 'cleanedOrphanedAttempts' },
  ])('alerts on stuck review emails despite maintenance failures ($event)', async ({ queryPrefix, event, field }) => {
    const share = await submitted('Stuck alert');
    await env.DB.prepare("UPDATE gallery_notifications SET created_at = datetime('now', '-3 hours')").run();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const events = () => errors.mock.calls.map(([line]) => String(line));
    const sent: EmailMessageBuilder[] = [];
    let fails = true;
    const mail = { send: async (message: EmailMessageBuilder) => {
      if (fails) throw new Error('destination not verified');
      sent.push(message);
      return { messageId: 'test-message' };
    } };
    // Fail both share expiry and one later cleanup; the drain and health report still run.
    const failStatement = () => Promise.reject(new Error('d1 unavailable'));
    const db = new Proxy(env.DB, {
      get(target, key) {
        if (key !== 'prepare') return Reflect.get(target, key, target);
        return (query: string) => {
          if (query.startsWith('UPDATE shared_artworks SET revoked_at')) return { run: failStatement };
          if (query.startsWith(queryPrefix)) return { bind: () => ({ run: failStatement, all: failStatement }) };
          return target.prepare(query);
        };
      },
    });
    const opsEnv = { ...env, DB: db, GALLERY_REVIEW_EMAIL: mail } as unknown as WorkerEnv;

    await runOperationalChecks(opsEnv);
    expect(events().some((line) => line.includes('ops.share_expiry_failed'))).toBe(true);
    expect(events().some((line) => line.includes('gallery.notification_failed'))).toBe(true);
    expect(events().some((line) => line.includes(event))).toBe(true);
    const alert = events().find((line) => line.includes('ops.reconciliation_alert'));
    expect(alert).toContain('"staleGalleryNotifications":1');
    expect(alert).toContain(`"${field}":null`);

    errors.mockClear();
    fails = false;
    await env.DB.prepare("UPDATE gallery_notifications SET lease_until = datetime('now', '-1 minute')").run();
    await runOperationalChecks(opsEnv);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain(share.id);
    expect(events().some((line) => line.includes('ops.reconciliation_alert'))).toBe(false);

    // Without the binding (e.g. staging), unsent mail is expected, not an alert.
    await env.DB.prepare('UPDATE gallery_notifications SET sent_at = NULL, lease_until = NULL').run();
    errors.mockClear();
    await runOperationalChecks({ ...env, GALLERY_REVIEW_EMAIL: undefined } as unknown as WorkerEnv);
    expect(events().some((line) => line.includes('ops.reconciliation_alert'))).toBe(false);
  });

  it('reconciles old Worker writes after migration without bypassing moderation', async () => {
    // This is the legacy PUT statement running against the migrated schema.
    const legacyPut = (share: Share) => env.DB.prepare(`UPDATE shared_artworks
      SET gallery_status = 'pending', gallery_requested_at = CURRENT_TIMESTAMP
      WHERE id = ? AND owner_user_id = ? AND published_at IS NOT NULL AND revoked_at IS NULL
        AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
        AND expiry_policy = 'never' AND expires_at IS NULL AND gallery_status IS NULL`)
      .bind(share.id, USER).run();
    const legacy = await publish('Legacy opt-in');
    const reported = await publish('Legacy reported opt-in');
    await claim([legacy, reported]);
    expect((await report(reported.id, 'privacy', '203.0.113.10')).status).toBe(202);
    await legacyPut(legacy);
    await legacyPut(reported);
    expect((await listedIds()).ids).toEqual([legacy.id]);
    expect(await (await gallery(legacy, 'PUT')).json()).toEqual({ status: 'listed', eligible: true });
    expect(await (await gallery(reported, 'PUT')).json()).toEqual({ status: 'pending', eligible: true });
    const queued = await env.DB.prepare('SELECT share_id FROM gallery_notifications').all<{ share_id: string }>();
    expect(queued.results.map((row) => row.share_id)).toEqual([legacy.id]);

    // An old Worker may also hide a listed work without setting the new hold.
    await env.DB.prepare("UPDATE shared_artworks SET gallery_status = 'pending' WHERE id = ? AND gallery_status = 'listed'")
      .bind(legacy.id).run();
    // Even after withdrawal and report retention, neither may be auto-listed.
    for (const share of [legacy, reported]) {
      expect(await (await gallery(share, 'DELETE')).json()).toEqual({ status: 'none', eligible: true });
    }
    await env.DB.prepare('DELETE FROM share_reports').run();
    for (const share of [legacy, reported]) {
      expect(await (await gallery(share, 'PUT')).json()).toEqual({ status: 'pending', eligible: true });
    }
    expect((await listedIds()).ids).toEqual([]);
    const remaining = await env.DB.prepare('SELECT share_id FROM gallery_notifications').all<{ share_id: string }>();
    expect(remaining.results.map((row) => row.share_id)).toEqual([legacy.id]);
  });

  it('holds an unlisted share with enough open reports and queues no mail', async () => {
    const share = await publish('Reported before listing');
    await claim([share]);
    for (let i = 1; i <= GALLERY_REPORT_HIDE_THRESHOLD; i++) {
      expect((await report(share.id, 'privacy', '203.0.113.' + i)).status).toBe(202);
    }
    expect(await (await gallery(share, 'PUT')).json()).toEqual({ status: 'pending', eligible: true });
    expect((await listedIds()).ids).toEqual([]);
    expect(await env.DB.prepare('SELECT share_id FROM gallery_notifications WHERE share_id = ?').bind(share.id).first()).toBeNull();
    await gallery(share, 'DELETE');
    await env.DB.prepare('DELETE FROM share_reports').run();
    expect(await (await gallery(share, 'PUT')).json()).toEqual({ status: 'pending', eligible: true });
  });

  it('refuses expiring shares, and the review script refuses shares without an owner', async () => {
    const expiring = await publish('One week', '7d');
    await claim([expiring]);
    const refused = await gallery(expiring, 'PUT');
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ code: 'SHARE_NOT_PERMANENT' });
    expect((await accountShares())[0]).toMatchObject({ permanent: false, galleryStatus: 'none' });
    await env.DB.prepare("UPDATE shared_artworks SET gallery_status = 'pending' WHERE id = ?").bind(expiring.id).run();
    await review(sql.approve([expiring.id]));
    expect((await listedIds()).ids).toEqual([]);

    const anonymous = await publish('Anonymous');
    await env.DB.prepare("UPDATE shared_artworks SET gallery_status = 'pending' WHERE id = ?").bind(anonymous.id).run();
    await review(sql.approve([anonymous.id]));
    expect((await listedIds()).ids).toEqual([]);
  });

  it('lets the owner withdraw, but a rejected share cannot be resubmitted', async () => {
    const share = await submitted('Withdrawn');
    await review(sql.approve([share.id]));
    expect(await (await gallery(share, 'DELETE')).json()).toEqual({ status: 'none', eligible: true });
    expect((await listedIds()).ids).toEqual([]);

    await gallery(share, 'PUT');
    await review(sql.reject([share.id]));
    expect(await (await gallery(share, 'PUT')).json()).toEqual({ status: 'rejected', eligible: true });
    expect(await (await gallery(share, 'DELETE')).json()).toEqual({ status: 'rejected', eligible: true });
    expect((await listedIds()).ids).toEqual([]);
  });

  it('drops a listed share from the gallery as soon as it is revoked', async () => {
    const share = await submitted('Revoked');
    await review(sql.approve([share.id]));
    expect((await listedIds()).ids).toEqual([share.id]);

    const revoked = await SELF.fetch(ORIGIN + '/api/shares/' + share.id, {
      method: 'DELETE', headers: { Origin: ORIGIN, 'X-Share-Delete-Token': share.deleteToken },
    });
    expect(revoked.status).toBe(200);
    expect((await listedIds()).ids).toEqual([]);
    expect(await accountShares()).toEqual([]);
  });

  it('takes a share down entirely with the review script', async () => {
    const share = await submitted('Taken down');
    await review(sql.approve([share.id]));
    await review(sql.remove([share.id]));
    expect((await listedIds()).ids).toEqual([]);
    expect((await SELF.fetch(ORIGIN + '/api/shares/' + share.id)).status).toBe(404);
    expect((await SELF.fetch(ORIGIN + '/s/' + share.id + '/card.jpg')).status).toBe(404);
    const row = await env.DB.prepare('SELECT title, author, revoked_at FROM shared_artworks WHERE id = ?')
      .bind(share.id).first<{ title: string; author: string; revoked_at: string | null }>();
    expect(row).toMatchObject({ title: '', author: '' });
    expect(row?.revoked_at).not.toBeNull();

    // The creator's own revoke still succeeds afterwards.
    const creatorRevoke = await SELF.fetch(ORIGIN + '/api/shares/' + share.id, {
      method: 'DELETE', headers: { Origin: ORIGIN, 'X-Share-Delete-Token': share.deleteToken },
    });
    expect(creatorRevoke.status).toBe(200);
  });

  it('pages newest first with a stable cursor', async () => {
    const shares: Share[] = [];
    for (let i = 0; i < 5; i++) {
      await env.DB.prepare('DELETE FROM rate_limits').run();
      shares.push(await submitted('Poem ' + i));
    }
    await review(sql.approve(shares.map((share) => share.id)));
    // Same-second approvals tie on listed_at and fall back to ID order.
    const expected = (await env.DB.prepare(
      "SELECT id FROM shared_artworks WHERE gallery_status = 'listed' ORDER BY gallery_listed_at DESC, id DESC",
    ).all<{ id: string }>()).results.map((row) => row.id);

    const first = await listedIds('?limit=2');
    expect(first.ids).toEqual(expected.slice(0, 2));
    const second = await listedIds('?limit=2&cursor=' + first.nextCursor);
    expect(second.ids).toEqual(expected.slice(2, 4));
    const third = await listedIds('?limit=2&cursor=' + second.nextCursor);
    expect(third).toEqual({ ids: expected.slice(4), nextCursor: null });

    expect((await SELF.fetch(ORIGIN + '/api/gallery?limit=0')).status).toBe(400);
    expect((await SELF.fetch(ORIGIN + '/api/gallery?limit=49')).status).toBe(400);
    expect((await SELF.fetch(ORIGIN + '/api/gallery?cursor=bogus')).status).toBe(400);
    expect((await SELF.fetch(ORIGIN + '/api/gallery', { method: 'POST' })).status).toBe(405);
  });

  it('returns a listed share to review once enough distinct visitors report it', async () => {
    const share = await submitted('Reported');
    await review(sql.approve([share.id]));

    for (let i = 1; i < GALLERY_REPORT_HIDE_THRESHOLD; i++) {
      expect((await report(share.id, 'copyright', '203.0.113.' + i)).status).toBe(202);
      // A repeated report from the same visitor does not count twice.
      expect((await report(share.id, 'other', '203.0.113.' + i)).status).toBe(202);
    }
    expect((await listedIds()).ids).toEqual([share.id]);

    expect((await report(share.id, 'privacy', '198.51.100.7')).status).toBe(202);
    expect((await listedIds()).ids).toEqual([]);
    // The link stays up while the maintainer reviews it.
    expect((await SELF.fetch(ORIGIN + '/api/shares/' + share.id)).status).toBe(200);

    const pending = (await env.DB.prepare(sql.pending()).all<{
      id: string; report_count: number; gallery_listed_at: string | null; owner_user_id: string;
    }>()).results;
    expect(pending).toEqual([expect.objectContaining({
      id: share.id, report_count: GALLERY_REPORT_HIDE_THRESHOLD, owner_user_id: USER,
    })]);
    expect(pending[0]!.gallery_listed_at).not.toBeNull();
    expect(await (await gallery(share, 'PUT')).json()).toEqual({ status: 'pending', eligible: true });
    // Withdrawal must respect the creator's choice without bypassing the hold.
    expect(await (await gallery(share, 'DELETE')).json()).toEqual({ status: 'none', eligible: true });
    expect(await (await gallery(share, 'PUT')).json()).toEqual({ status: 'pending', eligible: true });
    expect((await listedIds()).ids).toEqual([]);

    // Approving again resolves the reports and restores the original position.
    await review(sql.approve([share.id]));
    expect((await listedIds()).ids).toEqual([share.id]);
    expect(await openReports()).toEqual([]);

    // A visitor whose report was resolved can report again, and it counts.
    expect((await report(share.id, 'privacy', '198.51.100.7')).status).toBe(202);
    expect(await openReports()).toEqual([expect.objectContaining({ id: share.id, report_count: 1 })]);
  });

  it('approve leaves an already-listed share and its new reports alone, also in a mixed batch', async () => {
    const listed = await submitted('Already listed');
    await review(sql.approve([listed.id]));
    const pending = await submitted('Waiting');
    await env.DB.prepare("UPDATE shared_artworks SET gallery_status = 'pending', gallery_moderation_hold = 1 WHERE id = ?").bind(pending.id).run();
    expect((await report(listed.id, 'copyright', '203.0.113.50')).status).toBe(202);

    const approved = await env.DB.prepare(sql.approve([listed.id, pending.id])[0]!).all<{ id: string }>();
    expect(approved.results.map((row) => row.id)).toEqual([pending.id]);
    expect(await openReports()).toEqual([expect.objectContaining({ id: listed.id, report_count: 1 })]);

    // Re-running approve on the listed share alone changes nothing either.
    const again = await env.DB.prepare(sql.approve([listed.id])[0]!).all<{ id: string }>();
    expect(again.results).toEqual([]);
    expect(await openReports()).toEqual([expect.objectContaining({ id: listed.id, report_count: 1 })]);
  });

  it('dismiss resolves reports without changing the listing, and maintenance prunes them', async () => {
    const share = await submitted('Dismissed');
    await review(sql.approve([share.id]));
    await report(share.id, 'other', '203.0.113.60');
    const dismissed = await env.DB.prepare(sql.dismissReports([share.id])[0]!).all<{ id: string }>();
    expect(dismissed.results.map((row) => row.id)).toEqual([share.id]);
    expect(await openReports()).toEqual([]);
    expect((await listedIds()).ids).toEqual([share.id]);

    await runOperationalChecks(env as unknown as WorkerEnv);
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM share_reports').first<{ n: number }>();
    expect(count?.n).toBe(0);
  });

  it('orders reports and reviews by write order, even within the same second', async () => {
    const share = await submitted('Same second');
    await review(sql.approve([share.id]));
    // Report, review and report again with no delay: D1 timestamps cannot
    // tell these apart, the review generation can.
    await report(share.id, 'copyright', '203.0.113.70');
    await report(share.id, 'privacy', '203.0.113.71');
    await review(sql.dismissReports([share.id]));
    expect(await openReports()).toEqual([]);

    await report(share.id, 'other', '203.0.113.72');
    // A visitor whose report was just resolved can report again at once.
    await report(share.id, 'other', '203.0.113.70');
    expect(await openReports()).toEqual([expect.objectContaining({ id: share.id, report_count: 2 })]);
    // The resolved report from .71 does not count towards hiding the share.
    expect((await listedIds()).ids).toEqual([share.id]);

    // A newly approved share is not pulled back by reports resolved by that approval.
    await report(share.id, 'other', '203.0.113.73');
    expect((await listedIds()).ids).toEqual([]);
    await review(sql.approve([share.id]));
    expect((await listedIds()).ids).toEqual([share.id]);
    await report(share.id, 'other', '203.0.113.70');
    expect((await listedIds()).ids).toEqual([share.id]);
    expect(await openReports()).toEqual([expect.objectContaining({ id: share.id, report_count: 1 })]);

    // Maintenance prunes exactly the resolved reports.
    await runOperationalChecks(env as unknown as WorkerEnv);
    const remaining = await env.DB.prepare('SELECT COUNT(*) AS n FROM share_reports').first<{ n: number }>();
    expect(remaining?.n).toBe(1);
  });

  it('a repeated report repairs a threshold transition that did not complete', async () => {
    const share = await submitted('Interrupted');
    await review(sql.approve([share.id]));
    // Simulate an earlier request that stored the third report but stopped
    // before hiding the share.
    const generation = (await env.DB.prepare('SELECT gallery_review_generation AS g FROM shared_artworks WHERE id = ?')
      .bind(share.id).first<{ g: number }>())!.g;
    const visitors = Array.from({ length: GALLERY_REPORT_HIDE_THRESHOLD }, (_, i) => '192.0.2.' + (200 + i));
    for (const ip of visitors) {
      await env.DB.prepare(
        "INSERT INTO share_reports (share_id, reporter_hash, reason, review_generation) VALUES (?, ?, 'other', ?)",
      ).bind(share.id, await reporterHash(SECRET, share.id, ip), generation).run();
    }
    expect((await listedIds()).ids).toEqual([share.id]);

    // The last visitor retries: no new row, but the threshold is re-evaluated.
    expect((await report(share.id, 'other', visitors.at(-1)!)).status).toBe(202);
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM share_reports').first<{ n: number }>();
    expect(count?.n).toBe(GALLERY_REPORT_HIDE_THRESHOLD);
    expect((await listedIds()).ids).toEqual([]);
  });

  it('validates reports and rate-limits each visitor', async () => {
    const share = await publish('Validated');
    expect((await report(share.id, 'spam', '192.0.2.1')).status).toBe(400);
    expect((await report('AAAAAAAAAAAA', 'other', '192.0.2.1')).status).toBe(404);
    const crossOrigin = await SELF.fetch(ORIGIN + '/api/shares/' + share.id + '/report', {
      method: 'POST', headers: { Origin: 'https://evil.test', 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'other' }),
    });
    expect(crossOrigin.status).toBe(403);

    for (let i = 0; i < 10; i++) expect((await report(share.id, 'other', '192.0.2.9')).status).toBe(202);
    expect((await report(share.id, 'other', '192.0.2.9')).status).toBe(429);
  });

  it('counts an IPv6 /64 as one visitor, for both the threshold and the rate limit', async () => {
    expect(reporterNetwork('2001:db8:abcd:12::1')).toBe('2001:db8:abcd:12::/64');
    expect(reporterNetwork('2001:0DB8:ABCD:0012:ffff:1:2:3')).toBe('2001:db8:abcd:12::/64');
    expect(reporterNetwork('2001:db8::')).toBe('2001:db8:0:0::/64');
    expect(reporterNetwork('::ffff:192.0.2.1')).toBe('192.0.2.1');
    expect(reporterNetwork('192.0.2.1')).toBe('192.0.2.1');
    expect(reporterNetwork('not:an:address::x')).toBe('not:an:address::x');

    const share = await submitted('IPv6');
    await review(sql.approve([share.id]));
    for (let i = 1; i <= GALLERY_REPORT_HIDE_THRESHOLD; i++) {
      expect((await report(share.id, 'other', '2001:db8:abcd:12::' + i.toString(16))).status).toBe(202);
    }
    expect(await openReports()).toEqual([expect.objectContaining({ id: share.id, report_count: 1 })]);
    expect((await listedIds()).ids).toEqual([share.id]);

    for (let i = GALLERY_REPORT_HIDE_THRESHOLD; i < 10; i++) {
      expect((await report(share.id, 'other', '2001:db8:abcd:12::' + (100 + i).toString(16))).status).toBe(202);
    }
    expect((await report(share.id, 'other', '2001:db8:abcd:12:9::9')).status).toBe(429);
    // A different /64 is a different visitor.
    expect((await report(share.id, 'other', '2001:db8:abcd:13::1')).status).toBe(202);
  });

  it('stores only a keyed reporter hash and refuses reports without the secret', async () => {
    const share = await publish('Keyed');
    expect((await report(share.id, 'other', '192.0.2.77')).status).toBe(202);
    const stored = await env.DB.prepare('SELECT reporter_hash AS h FROM share_reports').first<{ h: string }>();
    expect(stored?.h).toBe(await reporterHash(SECRET, share.id, '192.0.2.77'));
    expect(stored?.h).not.toBe(await tokenHash('inkpoem-report:' + share.id + ':192.0.2.77'));
    expect(stored?.h).not.toBe(await reporterHash('another_secret_0123456789abcdef0123', share.id, '192.0.2.77'));

    for (const secret of [undefined, 'too-short']) {
      const unconfigured = { ...env, SHARE_REPORT_SECRET: secret } as unknown as WorkerEnv;
      const response = await reportShare(new Request(ORIGIN + '/api/shares/' + share.id + '/report', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.78' },
        body: JSON.stringify({ reason: 'other' }),
      }), unconfigured, share.id);
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ code: 'REPORTS_NOT_CONFIGURED' });
      const readiness = await getShareReadiness(new Request(ORIGIN + '/api/health/sharing'), unconfigured);
      expect(readiness.status).toBe(503);
      expect(await readiness.json()).toEqual({ ready: false, code: 'SHARE_REPORTS_UNCONFIGURED' });
    }
  });

  it('deletes open reports after the retention period', async () => {
    const share = await publish('Old reports');
    await report(share.id, 'other', '192.0.2.80');
    await report(share.id, 'other', '192.0.2.81');
    await env.DB.prepare(
      "UPDATE share_reports SET created_at = datetime('now', ?) WHERE reporter_hash = ?",
    ).bind('-' + (REPORT_RETENTION_DAYS + 1) + ' days', await reporterHash(SECRET, share.id, '192.0.2.80')).run();
    await runOperationalChecks(env as unknown as WorkerEnv);
    const remaining = await env.DB.prepare('SELECT reporter_hash AS h FROM share_reports').all<{ h: string }>();
    expect(remaining.results.map((row) => row.h))
      .toEqual([await reporterHash(SECRET, share.id, '192.0.2.81')]);
  });

  it('drops reports of revoked shares during maintenance', async () => {
    const share = await publish('Cleaned');
    await report(share.id, 'other', '192.0.2.50');
    await review(sql.remove([share.id]));
    await runOperationalChecks(env as unknown as WorkerEnv);
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM share_reports').first<{ n: number }>();
    expect(count?.n).toBe(0);
  });
});

describe('shares owned by an account', () => {
  beforeEach(async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM rate_limits'),
      env.DB.prepare('DELETE FROM shared_artworks'),
    ]);
  });

  it('requires a signed-in user', async () => {
    expect((await SELF.fetch(ORIGIN + '/api/me/shares')).status).toBe(401);
    expect((await SELF.fetch(ORIGIN + '/api/me/shares/AAAAAAAAAAAA')).status).toBe(401);
    const claimAttempt = await SELF.fetch(ORIGIN + '/api/me/shares/claim', {
      method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, body: '{"shares":[]}',
    });
    expect(claimAttempt.status).toBe(401);
  });

  it('claims shares only with their removal key and only once', async () => {
    const first = await publish('First');
    const second = await publish('Second');
    expect(await claim([{ id: first.id, deleteToken: 'f'.repeat(64) }])).toEqual([]);
    expect(await claim([first, second])).toEqual([first.id, second.id]);
    // Claiming again is harmless; another account cannot take them over.
    expect(await claim([first])).toEqual([first.id]);
    expect(await claimResult([first], 'user_someone_else')).toEqual({ claimed: [], ownedElsewhere: [first.id] });
    // Without the matching key, nothing is revealed about the owner.
    expect(await claimResult([{ id: first.id, deleteToken: 'e'.repeat(64) }], 'user_someone_else'))
      .toEqual({ claimed: [], ownedElsewhere: [] });
    expect(await accountShares('user_someone_else')).toEqual([]);
    expect((await accountShares()).map((share) => share.id).sort()).toEqual([first.id, second.id].sort());

    expect((await account('/api/me/shares/claim', 'POST', { shares: [] })).status).toBe(400);
    expect((await account('/api/me/shares/claim', 'POST', { shares: [{ id: 'bad', deleteToken: first.deleteToken }] })).status).toBe(400);
    const tooMany = Array.from({ length: 51 }, () => first);
    expect((await account('/api/me/shares/claim', 'POST', { shares: tooMany })).status).toBe(400);
  });

  it('lets the owner revoke a share from any device without its removal key', async () => {
    const share = await publish('Mine');
    await claim([share]);
    expect((await account('/api/me/shares/' + share.id, 'DELETE', undefined, 'user_someone_else')).status).toBe(404);

    // Discard the first response, as if the client timed out after the commit.
    await account('/api/me/shares/' + share.id, 'DELETE');
    expect(await accountShares()).toEqual([]);
    expect((await SELF.fetch(ORIGIN + '/api/shares/' + share.id)).status).toBe(404);
    const readRevocation = () => env.DB.prepare('SELECT title, revoked_at, assets_deleted_at FROM shared_artworks WHERE id = ?')
      .bind(share.id).first<{ title: string; revoked_at: string | null; assets_deleted_at: string | null }>();
    const row = await readRevocation();
    expect(row?.title).toBe('');
    expect(row?.revoked_at).not.toBeNull();
    expect(row?.assets_deleted_at).not.toBeNull();
    expect(await claim([share])).toEqual([]);
    // The same owner can safely retry and retire their browser's removal key.
    const retry = await account('/api/me/shares/' + share.id, 'DELETE');
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual({ revoked: true });
    expect(await readRevocation()).toEqual(row);
    expect((await account('/api/me/shares/' + share.id, 'DELETE', undefined, 'user_someone_else')).status).toBe(404);
    expect((await account('/api/me/shares/MISSINGSHARE', 'DELETE')).status).toBe(404);
  });

  it('pages through more than 200 shares and classifies ownership independently of the page', async () => {
    // Insert directly: publishing 205 shares through the API would hit the
    // per-IP publish limit. Pairs share a second to exercise the ID tie-break.
    const ids = Array.from({ length: 205 }, (_, i) => 'own' + String(i).padStart(9, '0'));
    const statements = ids.map((id, i) => env.DB.prepare(
      `INSERT INTO shared_artworks (id, title, author, image_key, image_type, card_key, delete_token_hash,
         published_at, owner_user_id)
       VALUES (?, ?, '', ?, 'image/png', ?, 'hash', datetime('2026-01-01', '+' || ? || ' seconds'), ?)`,
    ).bind(id, 'Poem ' + i, 'img/' + id, 'card/' + id, Math.floor(i / 2), USER));
    await env.DB.batch(statements);
    await env.DB.prepare(
      `INSERT INTO shared_artworks (id, title, author, delete_token_hash, published_at, owner_user_id)
       VALUES ('otherUser001', 'Not mine', '', 'hash', CURRENT_TIMESTAMP, 'user_someone_else')`,
    ).run();

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const path: string = '/api/me/shares?limit=100' + (cursor ? '&cursor=' + cursor : '');
      const response = await routeAccountShares(new Request(ORIGIN + path), env as unknown as WorkerEnv, USER, '/api/me/shares');
      expect(response.status).toBe(200);
      const body = await response.json() as { shares: { id: string }[]; nextCursor: string | null };
      seen.push(...body.shares.map((share) => share.id));
      cursor = body.nextCursor;
      pages++;
    } while (cursor && pages < 10);
    expect(pages).toBe(3);
    expect(seen).toHaveLength(205);
    expect(new Set(seen)).toEqual(new Set(ids));
    // Newest first: the last two inserted share a second, higher ID first.
    expect(seen.slice(0, 2)).toEqual(['own000000204', 'own000000203'].sort().reverse());
    expect(seen.at(-1)).toBe('own000000000');

    // The oldest share can be fetched directly, using exactly the list's
    // public metadata fields, with no removal credential or owner identifier.
    const path = '/api/me/shares/' + ids[0];
    const detail = await account(path, 'GET');
    expect(detail.status).toBe(200);
    expect(detail.headers.get('Cache-Control')).toBe('no-store');
    expect(await detail.json()).toEqual({ share: {
      id: ids[0], title: 'Poem 0', author: '', publishedAt: '2026-01-01 00:00:00',
      expiresAt: null, permanent: true, galleryStatus: 'none',
      url: '/s/' + ids[0], imageUrl: '/s/' + ids[0] + '/image.png',
      cardUrl: '/s/' + ids[0] + '/card.jpg', thumbnailUrl: null,
    } });
    expect((await account(path, 'GET', undefined, 'user_someone_else')).status).toBe(404);
    expect((await account('/api/me/shares/otherUser001', 'GET')).status).toBe(404);
    expect((await account('/api/me/shares/AAAAAAAAAAAA', 'GET')).status).toBe(404);
    expect((await account('/api/me/shares/bad', 'GET')).status).toBe(404);

    // The oldest share, far past the first page, is still recognised as owned.
    const lookup = await account('/api/me/shares/owned', 'POST', { ids: [...ids, 'otherUser001', 'AAAAAAAAAAAA'] });
    const owned = (await lookup.json() as { owned: string[] }).owned;
    expect(new Set(owned)).toEqual(new Set(ids));

    const tooMany = Array.from({ length: 501 }, () => ids[0]);
    expect((await account('/api/me/shares/owned', 'POST', { ids: tooMany })).status).toBe(400);
    expect((await account('/api/me/shares/owned', 'POST', { ids: ['bad'] })).status).toBe(400);
    expect((await routeAccountShares(new Request(ORIGIN + '/api/me/shares?cursor=bogus'),
      env as unknown as WorkerEnv, USER, '/api/me/shares')).status).toBe(400);
    expect((await routeAccountShares(new Request(ORIGIN + '/api/me/shares?limit=101'),
      env as unknown as WorkerEnv, USER, '/api/me/shares')).status).toBe(400);
  });

  it('does not return expired, revoked or unpublished account artwork', async () => {
    const shares = [await publish('Expired', '7d'), await publish('Revoked'), await publish('Unpublished')];
    await claim(shares);
    await env.DB.batch([
      env.DB.prepare("UPDATE shared_artworks SET expires_at = '2000-01-01 00:00:00' WHERE id = ?").bind(shares[0]!.id),
      env.DB.prepare('UPDATE shared_artworks SET revoked_at = CURRENT_TIMESTAMP WHERE id = ?').bind(shares[1]!.id),
      env.DB.prepare('UPDATE shared_artworks SET published_at = NULL WHERE id = ?').bind(shares[2]!.id),
    ]);
    for (const share of shares) {
      expect((await account('/api/me/shares/' + share.id, 'GET')).status).toBe(404);
    }
  });

  it('rejects cross-origin mutations and unknown routes', async () => {
    const share = await publish('Origin');
    await claim([share]);
    const path = '/api/me/shares/' + share.id;
    const crossOrigin = await routeAccountShares(new Request(ORIGIN + path, {
      method: 'DELETE', headers: { Origin: 'https://evil.test' },
    }), env as unknown as WorkerEnv, USER, path);
    expect(crossOrigin.status).toBe(403);
    expect((await account('/api/me/shares', 'POST')).status).toBe(405);
    expect((await account('/api/me/shares/' + share.id + '/gallery', 'GET')).status).toBe(405);
    expect((await account('/api/me/shares/nope/extra', 'GET')).status).toBe(404);
  });
});
