import { SELF, env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { getShareImage, getShareReadiness, publishShare, pruneOrphanedShareAttempts, pruneRevokedShareAssets } from '../../worker/shares';
import { routeAccountShares } from '../../worker/accountShares';
import type { WorkerEnv } from '../../worker/env';
import { shareEntitlements } from '../../worker/shares/quotas';
import { measureLegacyShareBytes } from '../../worker/shares/measure';
import { readBudgetUsage, readShareBudgets } from '../../worker/shares/budgets';
import { readShareHealth, advanceShareInventory } from '../../worker/shares/budgetHealth';
import { publicationNetworkHash } from '../../worker/shares/network';
import { createPendingStripeOrder, ensureUser, fulfillStripeOrder } from '../../worker/db';

const ORIGIN = 'https://inkpoem.test';

function png() {
  const bytes = new Uint8Array(32);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  new DataView(bytes.buffer).setUint32(16, 1080);
  new DataView(bytes.buffer).setUint32(20, 1350);
  return bytes;
}

// A real baseline JPEG generated from a 16x16 image, rather than only a
// three-byte signature. Upload validation must find a valid SOF and SOS.
const JPEG_BASE64 = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD0eiiivOOo/9k=';
function jpeg(width = 16, height = 16) {
  const image = Uint8Array.from(atob(JPEG_BASE64), (char) => char.charCodeAt(0));
  const sof = image.findIndex((byte, i) => byte === 0xff && image[i + 1] === 0xc0);
  if (sof < 0) throw new Error('JPEG test fixture has no Start Of Frame');
  image[sof + 5] = height >> 8;
  image[sof + 6] = height & 0xff;
  image[sof + 7] = width >> 8;
  image[sof + 8] = width & 0xff;
  return image;
}

interface TestCredentials { id: string; deleteToken: string }

function makeCredentials(): TestCredentials {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  const id = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_');
  const deleteToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, '0')).join('');
  return { id, deleteToken };
}

function form(title = 'Moon & <Stars>', author = 'An author', creds = makeCredentials()) {
  const body = new FormData();
  body.append('id', creds.id);
  body.append('deleteToken', creds.deleteToken);
  body.append('artwork', new File([png()], 'artwork.png', { type: 'image/png' }));
  body.append('card', new File([jpeg()], 'card.jpg', { type: 'image/jpeg' }));
  body.append('title', title);
  body.append('author', author);
  return body;
}

async function publish(title?: string, author?: string, creds?: TestCredentials) {
  return SELF.fetch(ORIGIN + '/api/shares', {
    method: 'POST',
    headers: { Origin: ORIGIN },
    body: form(title, author, creds),
  });
}

describe('sharing production-readiness probe', () => {
  it('confirms both migrated D1 tables and R2 read access before announcing readiness', async () => {
    const response = await SELF.fetch(ORIGIN + '/api/health/sharing');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ready: true });
  });

  it('does not treat a bound D1 database with missing migration as healthy', async () => {
    const broken = {
      ...env,
      DB: { prepare: () => { throw new Error('no such table: shared_artworks'); } },
    } as unknown as WorkerEnv;
    const response = await getShareReadiness(new Request(ORIGIN + '/api/health/sharing'), broken);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ready: false, code: 'SHARE_SCHEMA_UNAVAILABLE' });
  });

  it('refuses readiness if a required revocation cleanup column is absent', async () => {
    // Simulate an otherwise reachable/migrated database whose shared_artworks
    // table lacks assets_deleted_at. The readiness projection must reference
    // this column or the test would incorrectly return ready: true.
    const incompleteDb = {
      prepare(query: string) {
        if (query.includes('assets_deleted_at')) {
          throw new Error('D1_ERROR: no such column: assets_deleted_at');
        }
        return env.DB.prepare(query);
      },
    } as unknown as D1Database;
    const response = await getShareReadiness(
      new Request(ORIGIN + '/api/health/sharing'),
      { ...env, DB: incompleteDb } as WorkerEnv,
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ready: false, code: 'SHARE_SCHEMA_UNAVAILABLE' });
  });

  it('refuses readiness if the upload attempt timestamp required by cleanup is absent', async () => {
    const incompleteDb = {
      prepare(query: string) {
        if (query.includes('created_at') && query.includes('FROM shared_artwork_upload_attempts')) {
          throw new Error('D1_ERROR: no such column: created_at');
        }
        return env.DB.prepare(query);
      },
    } as unknown as D1Database;
    const response = await getShareReadiness(
      new Request(ORIGIN + '/api/health/sharing'),
      { ...env, DB: incompleteDb } as WorkerEnv,
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ready: false, code: 'SHARE_SCHEMA_UNAVAILABLE' });
  });

  it('returns a safe diagnostic when R2 is not bound or cannot be read', async () => {
    const request = new Request(ORIGIN + '/api/health/sharing');
    const missing = await getShareReadiness(request, { ...env, ARTWORKS: undefined } as unknown as WorkerEnv);
    expect(missing.status).toBe(503);
    expect(await missing.json()).toEqual({ ready: false, code: 'SHARE_STORAGE_UNAVAILABLE' });
    const denied = await getShareReadiness(request, {
      ...env,
      ARTWORKS: { head: async () => { throw new Error('backend unavailable'); } },
    } as unknown as WorkerEnv);
    expect(denied.status).toBe(503);
    expect(await denied.json()).toEqual({ ready: false, code: 'SHARE_STORAGE_UNAVAILABLE' });
  });

  it('allows only read-only GET checks', async () => {
    const response = await SELF.fetch(ORIGIN + '/api/health/sharing', { method: 'POST' });
    expect(response.status).toBe(405);
  });
});

describe('anonymous artwork sharing', () => {
  // Rate limits are IP-scoped in production. Unit cases represent independent
  // visitors and must not exhaust a single anonymous test IP across cases.
  beforeEach(async () => {
    await env.DB.prepare("DELETE FROM rate_limits WHERE key LIKE 'publish:%'").run();
  });

  it('only confirms ambiguous publications for the original capability and exact content fingerprint', async () => {
    const creds = makeCredentials();
    const response = await publish('Owner proof', 'InkPoem', creds);
    expect(response.status).toBe(201);
    const row = await env.DB.prepare(
      'SELECT content_fingerprint FROM shared_artworks WHERE id = ?',
    ).bind(creds.id).first<{ content_fingerprint: string }>();
    expect(row?.content_fingerprint).toMatch(/^[a-f0-9]{64}$/);

    const url = ORIGIN + '/api/shares/' + creds.id + '/verify';
    const headers = {
      Origin: ORIGIN,
      'X-Share-Delete-Token': creds.deleteToken,
      'X-Share-Fingerprint': row!.content_fingerprint,
    };
    const verified = await SELF.fetch(url, { method: 'POST', headers });
    expect(verified.status).toBe(200);
    expect(await verified.json()).toEqual({
      status: 'published',
      imageUrl: '/s/' + creds.id + '/image.png',
      cardUrl: '/s/' + creds.id + '/card.jpg',
    });

    // A public, already-existing ID is not proof that a different creator
    // owns the snapshot. A wrong key OR different canvas must not settle it.
    const wrongOwner = await SELF.fetch(url, { method: 'POST',
      headers: { ...headers, 'X-Share-Delete-Token': 'f'.repeat(64) } });
    expect(wrongOwner.status).toBe(404);
    const wrongContent = await SELF.fetch(url, { method: 'POST',
      headers: { ...headers, 'X-Share-Fingerprint': 'f'.repeat(64) } });
    expect(wrongContent.status).toBe(404);
    expect((await SELF.fetch(url)).status).toBe(405);
  });

  it('publishes a public snapshot, renders crawler metadata and revokes with its token', async () => {
    const response = await publish('Moon & <Stars>', 'Poet "A"');
    expect(response.status).toBe(201);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const { id, url, deleteToken } = await response.json() as { id: string; url: string; deleteToken: string };
    expect(id).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(url).toBe(ORIGIN + '/s/' + id);
    expect(deleteToken).toMatch(/^[a-f0-9]{64}$/);
    // The deletion credential originates on the client, not in the Worker.
    const rowOwner = await env.DB.prepare('SELECT delete_token_hash, content_fingerprint FROM shared_artworks WHERE id = ?')
      .bind(id).first<{ delete_token_hash: string; content_fingerprint: string }>();
    expect(rowOwner?.delete_token_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(rowOwner?.content_fingerprint).toMatch(/^[a-f0-9]{64}$/);

    const publicResponse = await SELF.fetch(ORIGIN + '/api/shares/' + id);
    expect(publicResponse.status).toBe(200);
    const publicJson = await publicResponse.json() as Record<string, string>;
    expect(publicJson.title).toBe('Moon & <Stars>');
    expect(publicJson).not.toHaveProperty('deleteToken');
    expect(publicJson).not.toHaveProperty('delete_token_hash');
    expect(publicJson.imageUrl).toBe('/s/' + id + '/image.png');

    const page = await SELF.fetch(url);
    expect(page.status).toBe(200);
    expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(page.headers.get('cache-control')).toBe('no-store');
    const html = await page.text();
    expect(html).toContain('Moon &amp; &lt;Stars&gt;');
    expect(html).toContain('Poet &quot;A&quot;');
    expect(html).toContain('property="og:image"');
    expect(html).toContain(ORIGIN + '/s/' + id + '/card.jpg');
    expect(html).toContain('rel="canonical" href="' + url + '"');

    const image = await SELF.fetch(ORIGIN + publicJson.imageUrl);
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toBe('image/png');
    expect(image.headers.get('cache-control')).toBe('no-store');
    expect(new Uint8Array(await image.arrayBuffer()).slice(0, 4)).toEqual(png().slice(0, 4));
    const imageHead = await SELF.fetch(ORIGIN + publicJson.imageUrl, { method: 'HEAD' });
    expect(imageHead.status).toBe(200);
    expect(await imageHead.text()).toBe('');

    const card = await SELF.fetch(ORIGIN + publicJson.cardUrl);
    expect(card.status).toBe(200);
    expect(card.headers.get('content-type')).toBe('image/jpeg');

    const denied = await SELF.fetch(ORIGIN + '/api/shares/' + id, {
      method: 'DELETE', headers: { 'X-Share-Delete-Token': 'f'.repeat(64), Origin: ORIGIN },
    });
    expect(denied.status).toBe(404);
    expect((await SELF.fetch(url)).status).toBe(200);

    const revoked = await SELF.fetch(ORIGIN + '/api/shares/' + id, {
      method: 'DELETE', headers: { 'X-Share-Delete-Token': deleteToken, Origin: ORIGIN },
    });
    expect(revoked.status).toBe(200);
    expect((await SELF.fetch(ORIGIN + '/api/shares/' + id)).status).toBe(404);
    expect((await SELF.fetch(ORIGIN + publicJson.imageUrl)).status).toBe(404);
    const missingPage = await SELF.fetch(url);
    expect(missingPage.status).toBe(404);
    const unavailable = await missingPage.text();
    expect(unavailable).toContain('noindex');
    expect(unavailable).toContain('<div id="root">');
    expect(unavailable).toContain('Artwork unavailable');
    const head = await SELF.fetch(url, { method: 'HEAD' });
    expect(head.status).toBe(404);
    expect(await head.text()).toBe('');
    expect((await SELF.fetch(url)).headers.get('cache-control')).toBe('no-store');

    const row = await env.DB.prepare('SELECT revoked_at, title, author, delete_token_hash FROM shared_artworks WHERE id = ?')
      .bind(id).first<{ revoked_at: string | null; title: string; author: string; delete_token_hash: string }>();
    expect(row?.revoked_at).toBeTruthy();
    expect(row?.title).toBe('');
    expect(row?.author).toBe('');
    // Tombstones retain only the hashed capability for idempotent DELETE and
    // to block delayed POST requests that still hold the original credentials.
    expect(row?.delete_token_hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('serves bounded thumbnails, falls back for older shares and removes derivatives on revoke', async () => {
    const creds = makeCredentials();
    const body = form('Thumbnail', 'Poet', creds);
    const bytes = jpeg(320, 640);
    body.append('thumbnail', new File([bytes], 'thumb.jpg', { type: 'image/jpeg' }));
    expect((await SELF.fetch(ORIGIN + '/api/shares', { method: 'POST', body })).status).toBe(201);
    const url = ORIGIN + '/s/' + creds.id + '/thumb.jpg';
    const response = await SELF.fetch(url);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/jpeg');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
    const head = await SELF.fetch(url, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
    const row = await env.DB.prepare('SELECT card_key FROM shared_artworks WHERE id = ?')
      .bind(creds.id).first<{ card_key: string }>();
    const key = row!.card_key + '.thumb.jpg';
    expect(await env.ARTWORKS.head(key)).not.toBeNull();
    await SELF.fetch(ORIGIN + '/api/shares/' + creds.id, {
      method: 'DELETE', headers: { 'X-Share-Delete-Token': creds.deleteToken, Origin: ORIGIN },
    });
    expect((await SELF.fetch(url)).status).toBe(404);
    expect(await env.ARTWORKS.head(key)).toBeNull();

    const legacy = await publish('Legacy', 'Poet');
    expect(legacy.status).toBe(201);
    const { id } = await legacy.json() as { id: string };
    const fallback = await SELF.fetch(ORIGIN + '/s/' + id + '/thumb.jpg');
    expect(fallback.status).toBe(200);
    expect(fallback.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await fallback.arrayBuffer())).toEqual(png());
    await env.DB.prepare("UPDATE shared_artworks SET expires_at = datetime('now', '-1 day') WHERE id = ?").bind(id).run();
    expect((await SELF.fetch(ORIGIN + '/s/' + id + '/thumb.jpg')).status).toBe(404);
  });

  it.each([false, true])('publishes despite an optional thumbnail PUT error (committed before error: %s)', async (committed) => {
    const creds = makeCredentials();
    const body = form('Optional thumbnail', 'Poet', creds);
    body.append('thumbnail', new File([jpeg()], 'thumb.jpg', { type: 'image/jpeg' }));
    const faulty = {
      ...env,
      ARTWORKS: {
        async put(key: string, value: ArrayBuffer, options?: R2PutOptions) {
          if (key.endsWith('.thumb.jpg')) {
            if (committed) await env.ARTWORKS.put(key, value, options);
            throw new Error('Simulated thumbnail-only R2 failure');
          }
          return env.ARTWORKS.put(key, value, options);
        },
      },
    } as unknown as WorkerEnv;
    const published = await publishShare(new Request(ORIGIN + '/api/shares', { method: 'POST', body }), faulty);
    expect(published.status).toBe(201);
    const row = await env.DB.prepare('SELECT image_key, card_key, thumbnail_ready, published_at FROM shared_artworks WHERE id = ?')
      .bind(creds.id).first<{ image_key: string; card_key: string; thumbnail_ready: number; published_at: string }>();
    expect(row?.published_at).toBeTruthy();
    expect(row?.thumbnail_ready).toBe(0);
    expect(await env.ARTWORKS.head(row!.image_key)).not.toBeNull();
    expect(await env.ARTWORKS.head(row!.card_key)).not.toBeNull();
    const url = ORIGIN + '/s/' + creds.id + '/thumb.jpg';
    const fallback = await SELF.fetch(url);
    expect(fallback.status).toBe(200);
    expect(fallback.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await fallback.arrayBuffer())).toEqual(png());
    expect(await env.ARTWORKS.head(row!.card_key + '.thumb.jpg') !== null).toBe(committed);
    await SELF.fetch(ORIGIN + '/api/shares/' + creds.id, {
      method: 'DELETE', headers: { 'X-Share-Delete-Token': creds.deleteToken, Origin: ORIGIN },
    });
    expect(await env.ARTWORKS.head(row!.card_key + '.thumb.jpg')).toBeNull();
  });

  it('selects the correct collection URL and performs one R2 read for known legacy and new shares', async () => {
    const legacy = makeCredentials();
    const modern = makeCredentials();
    expect((await publish('Legacy', 'Poet', legacy)).status).toBe(201);
    const body = form('Modern', 'Poet', modern);
    body.append('thumbnail', new File([jpeg()], 'thumb.jpg', { type: 'image/jpeg' }));
    expect((await SELF.fetch(ORIGIN + '/api/shares', { method: 'POST', body })).status).toBe(201);
    const userId = 'thumbnail-path-' + modern.id;
    await env.DB.prepare('UPDATE shared_artworks SET owner_user_id = ? WHERE id IN (?, ?)').bind(userId, legacy.id, modern.id).run();
    const list = await routeAccountShares(new Request(ORIGIN + '/api/me/shares'), env as unknown as WorkerEnv, userId, '/api/me/shares');
    expect(list.status).toBe(200);
    const { shares } = await list.json() as { shares: { id: string; imageUrl: string; thumbnailUrl: string | null }[] };
    expect(shares.find((share) => share.id === legacy.id)).toMatchObject({ imageUrl: '/s/' + legacy.id + '/image.png', thumbnailUrl: null });
    expect(shares.find((share) => share.id === modern.id)?.thumbnailUrl).toBe('/s/' + modern.id + '/thumb.jpg');
    const reads: string[] = [];
    const counting = {
      ...env,
      ARTWORKS: {
        get(key: string) { reads.push(key); return env.ARTWORKS.get(key); },
        head(key: string) { reads.push(key); return env.ARTWORKS.head(key); },
      },
    } as unknown as WorkerEnv;
    for (const [id, suffix, type] of [[legacy.id, '/artwork.png', 'image/png'], [modern.id, '/card.jpg.thumb.jpg', 'image/jpeg']]) {
      for (const method of ['GET', 'HEAD']) {
        reads.length = 0;
        const response = await getShareImage(new Request(ORIGIN + '/s/' + id + '/thumb.jpg', { method }), counting, id, 'thumb');
        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toBe(type);
        await response.arrayBuffer();
        expect(reads).toHaveLength(1);
        expect(reads[0]).toContain('/' + id + '/');
        expect(reads[0].endsWith(suffix)).toBe(true);
      }
    }
  });

  it('rejects invalid or oversized thumbnail dimensions before reserving the share', async () => {
    const creds = makeCredentials();
    const body = form('Invalid thumbnail', 'Poet', creds);
    body.append('thumbnail', new File([jpeg(641, 16)], 'thumb.jpg', { type: 'image/jpeg' }));
    expect((await SELF.fetch(ORIGIN + '/api/shares', { method: 'POST', body })).status).toBe(400);
    expect(await env.DB.prepare('SELECT id FROM shared_artworks WHERE id = ?').bind(creds.id).first()).toBeNull();
  });

  it('safely recovers a lost publication response using the same client credentials', async () => {
    const credentials = makeCredentials();
    const first = await publish('Response was dropped', 'Poet', credentials);
    expect(first.status).toBe(201);
    // Simulate a lost response: never read its body before retrying.
    const second = await publish('Response was dropped', 'Poet', credentials);
    expect(second.status).toBe(200);
    const result = await second.json() as TestCredentials & { url: string };
    expect(result.id).toBe(credentials.id);
    expect(result.deleteToken).toBe(credentials.deleteToken);
    const rows = await env.DB.prepare('SELECT id FROM shared_artworks WHERE id = ?')
      .bind(credentials.id).all();
    expect(rows.results).toHaveLength(1);
    expect((await SELF.fetch(result.url)).status).toBe(200);
  });

  it('rejects mismatched publication content/credentials instead of overwriting snapshots', async () => {
    const credentials = makeCredentials();
    expect((await publish('Original', 'Poet', credentials)).status).toBe(201);
    const otherBody = await publish('Changed', 'Poet', credentials);
    expect(otherBody.status).toBe(409);
    expect(await otherBody.json()).toMatchObject({ code: 'SHARE_CONTENT_MISMATCH' });
    const otherToken = await publish('Original', 'Poet', { id: credentials.id, deleteToken: makeCredentials().deleteToken });
    expect(otherToken.status).toBe(409);
    const publicMetadata = await SELF.fetch(ORIGIN + '/api/shares/' + credentials.id);
    expect(await publicMetadata.json()).toMatchObject({ title: 'Original' });
  });

  it('concurrent replays preserve the first immutable image without an orphaned public record', async () => {
    const credentials = makeCredentials();
    const [a, b] = await Promise.all([
      publish('Concurrent', 'Poet', credentials),
      publish('Concurrent', 'Poet', credentials),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    const rows = await env.DB.prepare('SELECT id, image_key FROM shared_artworks WHERE id = ?')
      .bind(credentials.id).all<{ id: string; image_key: string }>();
    expect(rows.results).toHaveLength(1);
    expect(await env.ARTWORKS.head(rows.results[0].image_key)).not.toBeNull();
  });

  it('allows cancellation before publication reaches the Worker and blocks delayed uploads', async () => {
    const credentials = makeCredentials();
    const cancellation = await SELF.fetch(ORIGIN + '/api/shares/' + credentials.id, {
      method: 'DELETE', headers: { Origin: ORIGIN, 'X-Share-Delete-Token': credentials.deleteToken },
    });
    expect(cancellation.status).toBe(200);
    expect(await cancellation.json()).toMatchObject({ revoked: true });
    const delayed = await publish('Would have been public', 'Poet', credentials);
    expect(delayed.status).toBe(409);
    expect(await delayed.json()).toMatchObject({ code: 'SHARE_CANCELLED' });
    expect((await SELF.fetch(ORIGIN + '/api/shares/' + credentials.id)).status).toBe(404);
    const tombstone = await env.DB.prepare('SELECT revoked_at, published_at, image_key FROM shared_artworks WHERE id = ?')
      .bind(credentials.id).first<{ revoked_at: string | null; published_at: string | null; image_key: string | null }>();
    expect(tombstone?.revoked_at).toBeTruthy();
    expect(tombstone?.published_at).toBeNull();
    expect(tombstone?.image_key).toBeNull();
    const repeated = await SELF.fetch(ORIGIN + '/api/shares/' + credentials.id, {
      method: 'DELETE', headers: { Origin: ORIGIN, 'X-Share-Delete-Token': credentials.deleteToken },
    });
    expect(repeated.status).toBe(200);
  });

  it('can revoke an incomplete server reservation and prevents any later finalization', async () => {
    const credentials = makeCredentials();
    const subtle = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(credentials.deleteToken));
    const tokenHash = Array.from(new Uint8Array(subtle), (byte) => byte.toString(16).padStart(2, '0')).join('');
    await env.DB.prepare(
      "INSERT INTO shared_artworks (id, title, author, delete_token_hash, content_fingerprint) VALUES (?, 'Awaiting', 'Poet', ?, ?)",
    ).bind(credentials.id, tokenHash, 'b'.repeat(64)).run();
    const cancelled = await SELF.fetch(ORIGIN + '/api/shares/' + credentials.id, {
      method: 'DELETE', headers: { Origin: ORIGIN, 'X-Share-Delete-Token': credentials.deleteToken },
    });
    expect(cancelled.status).toBe(200);
    const delayed = await publish('Awaiting', 'Poet', credentials);
    expect(delayed.status).toBe(409);
    expect(await delayed.json()).toMatchObject({ code: 'SHARE_CANCELLED' });
  });

  it('refuses an already revoked publication identifier on retry', async () => {
    const credentials = makeCredentials();
    expect((await publish('To be revoked', 'Poet', credentials)).status).toBe(201);
    const deleted = await SELF.fetch(ORIGIN + '/api/shares/' + credentials.id, {
      method: 'DELETE', headers: { Origin: ORIGIN, 'X-Share-Delete-Token': credentials.deleteToken },
    });
    expect(deleted.status).toBe(200);
    expect((await publish('To be revoked', 'Poet', credentials)).status).toBe(409);
    expect((await SELF.fetch(ORIGIN + '/api/shares/' + credentials.id)).status).toBe(404);
  });

  it('preserves JSON-LD with dollar replacement markers and HTML metacharacters', async () => {
    // Dollar sequences must survive string replacement as literal JSON content.
    const title = "Cost $$, suffix $', whole $&";
    const author = 'Poet $& <script>alert(1)</script>';
    const published = await publish(title, author);
    expect(published.status).toBe(201);
    const { url } = await published.json() as { url: string };
    const page = await SELF.fetch(url);
    expect(page.status).toBe(200);
    const html = await page.text();
    const data = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map((match) => JSON.parse(match[1]) as Record<string, string>)
      .find((item) => item['@type'] === 'VisualArtwork');
    expect(data).toBeDefined();
    expect(data?.name).toBe(title);
    expect(data?.creator).toBe(author);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('Cost $$');
  });

  it('rejects oversized or malformed JPEG frames for both artwork and social cards', async () => {
    for (const [name, payload] of [
      ['width over 4096', jpeg(4097, 16)],
      ['height over 4096', jpeg(16, 4097)],
      ['missing SOF', (() => {
        const image = jpeg();
        const sof = image.findIndex((byte, i) => byte === 0xff && image[i + 1] === 0xc0);
        image[sof + 1] = 0xe1;
        return image;
      })()],
      ['truncated header', jpeg().slice(0, 120)],
    ] as const) {
      const artwork = form(name);
      artwork.set('artwork', new File([payload], 'artwork.jpg', { type: 'image/jpeg' }));
      const rejectedArtwork = await SELF.fetch(ORIGIN + '/api/shares', { method: 'POST', body: artwork });
      expect(rejectedArtwork.status, name + ' artwork').toBe(400);

      const preview = form(name);
      preview.set('card', new File([payload], 'card.jpg', { type: 'image/jpeg' }));
      const rejectedCard = await SELF.fetch(ORIGIN + '/api/shares', { method: 'POST', body: preview });
      expect(rejectedCard.status, name + ' card').toBe(400);
    }

    const allowed = form('JPEG under limit');
    allowed.set('artwork', new File([jpeg(4096, 16)], 'artwork.jpg', { type: 'image/jpeg' }));
    expect((await SELF.fetch(ORIGIN + '/api/shares', { method: 'POST', body: allowed })).status).toBe(201);
  });

  it('durably retries orphan-attempt cleanup after R2 deletion fails', async () => {
    const id = 'OrphanRetry1';
    const attemptId = crypto.randomUUID();
    const imageKey = 'shares/' + id + '/' + attemptId + '/artwork.png';
    const cardKey = 'shares/' + id + '/' + attemptId + '/card.jpg';
    await env.ARTWORKS.put(imageKey, png());
    await env.ARTWORKS.put(cardKey, jpeg());
    await env.ARTWORKS.put(cardKey + '.thumb.jpg', jpeg());
    await env.DB.prepare(
      "INSERT INTO shared_artwork_upload_attempts (attempt_id, share_id, image_key, card_key, created_at) VALUES (?, ?, ?, ?, datetime('now', '-2 hours'))",
    ).bind(attemptId, id, imageKey, cardKey).run();

    const failedEnv = {
      DB: env.DB,
      ARTWORKS: { delete: async () => { throw new Error('Simulated R2 outage'); } },
    } as unknown as WorkerEnv;
    expect(await pruneOrphanedShareAttempts(failedEnv)).toBe(0);
    const stillPending = await env.DB.prepare(
      'SELECT attempt_id FROM shared_artwork_upload_attempts WHERE attempt_id = ?',
    ).bind(attemptId).first();
    expect(stillPending).not.toBeNull();

    expect(await pruneOrphanedShareAttempts(env)).toBeGreaterThanOrEqual(1);
    expect(await env.ARTWORKS.head(imageKey)).toBeNull();
    expect(await env.ARTWORKS.head(cardKey)).toBeNull();
    expect(await env.ARTWORKS.head(cardKey + '.thumb.jpg')).toBeNull();
    expect(await env.DB.prepare(
      'SELECT attempt_id FROM shared_artwork_upload_attempts WHERE attempt_id = ?',
    ).bind(attemptId).first()).toBeNull();
  });

  it('does not delete canonical artwork while clearing a stale attempt record', async () => {
    const created = await publish('Canonical protected', 'Poet');
    expect(created.status).toBe(201);
    const { id } = await created.json() as { id: string };
    const row = await env.DB.prepare(
      'SELECT image_key, card_key FROM shared_artworks WHERE id = ?',
    ).bind(id).first<{ image_key: string; card_key: string }>();
    expect(row).not.toBeNull();
    const attemptId = crypto.randomUUID();
    await env.DB.prepare(
      "INSERT INTO shared_artwork_upload_attempts (attempt_id, share_id, image_key, card_key, created_at) VALUES (?, ?, ?, ?, datetime('now', '-2 hours'))",
    ).bind(attemptId, id, row!.image_key, row!.card_key).run();
    expect(await pruneOrphanedShareAttempts(env)).toBeGreaterThanOrEqual(1);
    expect(await env.ARTWORKS.head(row!.image_key)).not.toBeNull();
    expect(await env.ARTWORKS.head(row!.card_key)).not.toBeNull();
  });

  it('rejects malformed images and cross-origin submissions', async () => {
    const wrong = form('Invalid');
    wrong.set('artwork', new File(['not an image'], 'bad.png', { type: 'image/png' }));
    const invalid = await SELF.fetch(ORIGIN + '/api/shares', { method: 'POST', body: wrong });
    expect(invalid.status).toBe(400);

    const hostile = await SELF.fetch(ORIGIN + '/api/shares', {
      method: 'POST', headers: { Origin: 'https://evil.test' }, body: form(),
    });
    expect(hostile.status).toBe(403);
    const malformedOrigin = await SELF.fetch(ORIGIN + '/api/shares', {
      method: 'POST', headers: { Origin: 'not an origin' }, body: form(),
    });
    expect(malformedOrigin.status).toBe(403);
  });

  it('serves share HTML from the root app shell (not a redirected index.html)', async () => {
    const response = await publish('Live document', 'Author');
    const { url } = await response.json() as { url: string };
    const page = await SELF.fetch(url);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('<div id="root"></div>');
  });

  it('uses the browser-facing loopback origin for development links', async () => {
    const response = await SELF.fetch('http://127.0.0.1:8787/api/shares', {
      method: 'POST',
      headers: { Origin: 'http://127.0.0.1:3000' },
      body: form(),
    });
    expect(response.status).toBe(201);
    const data = await response.json() as { id: string; url: string };
    expect(data.url).toBe('http://127.0.0.1:3000/s/' + data.id);
    const metadata = await SELF.fetch('http://127.0.0.1:8787/api/shares/' + data.id);
    expect(metadata.status).toBe(200);
  });

  it('indexes pending cleanup rows without scanning the entire artwork table', async () => {
    const index = await env.DB.prepare(
      "SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'idx_shared_artworks_cleanup_pending'",
    ).first<{ sql: string }>();
    expect(index?.sql).toContain('assets_deleted_at IS NULL');
  });

  it('returns 404 for malformed share IDs and never falls back to the editor', async () => {
    const response = await SELF.fetch(ORIGIN + '/s/invalid');
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('noindex');
    expect((await SELF.fetch(ORIGIN + '/api/shares/invalid')).status).toBe(404);
  });

  it('retries R2 object cleanup of previously revoked records without exposing them', async () => {
    const id = 'CleanupTest1';
    const imageKey = 'shares/' + id + '/artwork.png';
    const cardKey = 'shares/' + id + '/card.jpg';
    await env.ARTWORKS.put(imageKey, png(), { httpMetadata: { contentType: 'image/png' } });
    await env.ARTWORKS.put(cardKey, jpeg(), { httpMetadata: { contentType: 'image/jpeg' } });
    await env.ARTWORKS.put(cardKey + '.thumb.jpg', jpeg());
    await env.DB.prepare(
      `INSERT INTO shared_artworks
       (id, title, author, image_key, image_type, card_key, delete_token_hash, content_fingerprint, revoked_at)
       VALUES (?, '', '', ?, 'image/png', ?, '', '', CURRENT_TIMESTAMP)`,
    ).bind(id, imageKey, cardKey).run();

    expect((await SELF.fetch(ORIGIN + '/s/' + id)).status).toBe(404);
    expect(await pruneRevokedShareAssets(env)).toBeGreaterThanOrEqual(1);
    expect(await env.ARTWORKS.get(imageKey)).toBeNull();
    expect(await env.ARTWORKS.get(cardKey)).toBeNull();
    expect(await env.ARTWORKS.get(cardKey + '.thumb.jpg')).toBeNull();
    const row = await env.DB.prepare('SELECT assets_deleted_at FROM shared_artworks WHERE id = ?')
      .bind(id).first<{ assets_deleted_at: string | null }>();
    expect(row?.assets_deleted_at).toBeTruthy();
  });

  it('accepts an empty title and produces an immutable, separately addressable artwork', async () => {
    const response = await publish('', '');
    expect(response.status).toBe(201);
    const { id } = await response.json() as { id: string };
    const result = await SELF.fetch(ORIGIN + '/api/shares/' + id);
    expect(await result.json()).toMatchObject({ title: 'Untitled poem', author: '' });
  });
});


describe('R3-C1 public share quotas (enabled)', () => {
  const strict = () => ({ ...env, SHARE_QUOTAS_ENABLED: 'true' } as WorkerEnv);
  const user = () => 'share-quota-' + crypto.randomUUID();
  const request = (creds: TestCredentials, expiry?: string, thumbnail = false) => {
    const body = form('Quota test', 'Poet', creds);
    if (expiry) body.set('expiry', expiry);
    if (thumbnail) body.set('thumbnail', new File([jpeg()], 'thumb.jpg', { type: 'image/jpeg' }));
    return new Request(ORIGIN + '/api/shares', { method: 'POST', body });
  };
  const publishStrict = (creds: TestCredentials, owner: string | null, expiry?: string, thumbnail = false) =>
    publishShare(request(creds, expiry, thumbnail), strict(), owner);
  const readUsage = async (owner: string | null) =>
    (await shareEntitlements(new Request(ORIGIN + '/api/shares/entitlements'), strict(), owner)).json();
  async function seed(owner: string, count: number, bytes: number | null) {
    for (let i = 0; i < count; i++) {
      const { id, deleteToken } = makeCredentials();
      await env.DB.prepare(`INSERT INTO shared_artworks
        (id, title, author, delete_token_hash, published_at, owner_user_id, storage_bytes)
        VALUES (?, 'Legacy', '', ?, CURRENT_TIMESTAMP, ?, ?)`).bind(id, deleteToken, owner, bytes).run();
    }
  }

  beforeEach(async () => {
    await env.DB.prepare("DELETE FROM rate_limits WHERE key LIKE 'publish:%'").run();
  });

  // Retain the compatibility release's extra-trigger regressions on the
  // migrated schema as well; the real budget triggers remain active.
  it.each([true, false])('publishes, retries and measures with trigger writes (quotas=%s)', async (enforced) => {
    const config = { ...env, SHARE_QUOTAS_ENABLED: enforced ? 'true' : 'false' } as WorkerEnv;
    const owner = user(), fresh = makeCredentials(), retry = makeCredentials();
    await env.DB.batch([
      env.DB.prepare('CREATE TABLE test_share_write_probe (id INTEGER PRIMARY KEY, attempts INTEGER NOT NULL DEFAULT 0, updates INTEGER NOT NULL DEFAULT 0)'),
      env.DB.prepare('INSERT INTO test_share_write_probe(id) VALUES (1)'),
      env.DB.prepare(`CREATE TRIGGER test_share_attempt_write AFTER INSERT ON shared_artwork_upload_attempts
        BEGIN UPDATE test_share_write_probe SET attempts = attempts + 1 WHERE id = 1; END`),
      env.DB.prepare(`CREATE TRIGGER test_share_canonical_write AFTER UPDATE OF published_at, storage_bytes ON shared_artworks
        BEGIN UPDATE test_share_write_probe SET updates = updates + 1 WHERE id = 1; END`),
    ]);
    try {
      const publish = (creds: TestCredentials, worker = config) => publishShare(request(creds, '7d', true), worker, owner);
      expect((await publish(fresh)).status).toBe(201);
      expect((await publish(fresh)).status).toBe(200);
      const failing = { ...config, ARTWORKS: {
        put: async () => { throw new Error('test R2 failure'); },
        delete: (key: string) => env.ARTWORKS.delete(key),
      } } as unknown as WorkerEnv;
      expect((await publish(retry, failing)).status).toBe(502);
      expect((await publish(retry)).status).toBe(201);
      const bytes = png().byteLength + jpeg().byteLength * 2;
      for (const creds of [fresh, retry]) {
        const row = await env.DB.prepare('SELECT image_key, card_key, storage_bytes FROM shared_artworks WHERE id = ? AND published_at IS NOT NULL')
          .bind(creds.id).first<{ image_key: string; card_key: string; storage_bytes: number }>();
        expect(row?.storage_bytes).toBe(bytes);
        expect(await env.ARTWORKS.head(row!.image_key)).not.toBeNull();
        expect(await env.ARTWORKS.head(row!.card_key)).not.toBeNull();
        expect(await env.ARTWORKS.head(row!.card_key + '.thumb.jpg')).not.toBeNull();
        expect(await env.DB.prepare('SELECT attempt_id FROM shared_artwork_upload_attempts WHERE share_id = ?')
          .bind(creds.id).first()).toBeNull();
      }
      expect(await env.DB.prepare('SELECT attempts, updates FROM test_share_write_probe WHERE id = 1').first())
        .toMatchObject({ attempts: 3, updates: 2 });
      await env.DB.prepare('UPDATE shared_artworks SET storage_bytes = NULL WHERE id = ?').bind(fresh.id).run();
      expect(await measureLegacyShareBytes(config, 100)).toBeGreaterThanOrEqual(1);
      expect(await env.DB.prepare('SELECT storage_bytes FROM shared_artworks WHERE id = ?').bind(fresh.id).first())
        .toMatchObject({ storage_bytes: bytes });
      expect((await SELF.fetch(ORIGIN + '/api/shares/' + fresh.id, {
        method: 'DELETE', headers: { 'X-Share-Delete-Token': fresh.deleteToken },
      })).status).toBe(200);
      expect((await SELF.fetch(ORIGIN + '/api/shares/' + fresh.id)).status).toBe(404);
    } finally {
      await env.DB.batch([
        env.DB.prepare('DROP TRIGGER IF EXISTS test_share_attempt_write'),
        env.DB.prepare('DROP TRIGGER IF EXISTS test_share_canonical_write'),
        env.DB.prepare('DROP TABLE IF EXISTS test_share_write_probe'),
      ]);
    }
  });

  it.each(['empty', 'throw'])('preserves canonical R2 objects when a committed finalization returns %s', async (outcome) => {
    const creds = makeCredentials(), owner = user();
    let injected = false;
    const db = {
      batch: env.DB.batch.bind(env.DB),
      prepare(query: string) {
        const statement = env.DB.prepare(query);
        if (!query.includes('SET image_key = ?4, image_type = ?7')) return statement;
        return {
          bind(...args: unknown[]) {
            const bound = statement.bind(...args);
            return {
              async first() {
                const committed = await bound.first<{ id: string }>();
                expect(committed?.id).toBe(creds.id);
                injected = true;
                if (outcome === 'throw') throw new Error('test lost finalization response');
                return null;
              },
            };
          },
        };
      },
    } as unknown as D1Database;
    const config = { ...strict(), DB: db } as WorkerEnv;
    expect((await publishShare(request(creds, '7d', true), config, owner)).status).toBe(200);
    expect(injected).toBe(true);
    const row = await env.DB.prepare('SELECT image_key, card_key FROM shared_artworks WHERE id = ? AND published_at IS NOT NULL')
      .bind(creds.id).first<{ image_key: string; card_key: string }>();
    expect(row).not.toBeNull();
    expect(await env.ARTWORKS.head(row!.image_key)).not.toBeNull();
    expect(await env.ARTWORKS.head(row!.card_key)).not.toBeNull();
    expect(await env.ARTWORKS.head(row!.card_key + '.thumb.jpg')).not.toBeNull();
    expect(await env.DB.prepare('SELECT attempt_id FROM shared_artwork_upload_attempts WHERE share_id = ?')
      .bind(creds.id).first()).toBeNull();
    expect((await publishStrict(creds, owner, '7d', true)).status).toBe(200);
    expect((await SELF.fetch(ORIGIN + '/api/shares/' + creds.id)).status).toBe(200);
  });

  it('rejects long anonymous publications, defaults to seven days and rejects invalid credentials at the router', async () => {
    expect(await readUsage(null)).toMatchObject({ tier: 'anonymous', allowedExpiries: ['7d'], defaultExpiry: '7d', enforced: true });
    const denied = makeCredentials();
    expect((await publishStrict(denied, null, 'never')).status).toBe(403);
    expect(await env.DB.prepare('SELECT id FROM shared_artworks WHERE id = ?').bind(denied.id).first()).toBeNull();
    const creds = makeCredentials();
    expect((await publishStrict(creds, null)).status).toBe(201);
    expect(await env.DB.prepare('SELECT expiry_policy, owner_user_id, share_policy_version FROM shared_artworks WHERE id = ?')
      .bind(creds.id).first()).toMatchObject({ expiry_policy: '7d', owner_user_id: null, share_policy_version: 1 });
    const body = form();
    const invalid = await SELF.fetch(ORIGIN + '/api/shares', { method: 'POST', body, headers: { Authorization: 'Bearer invalid' } });
    expect(invalid.status).toBe(401);
    expect((await SELF.fetch(ORIGIN + '/api/shares/entitlements', { headers: { Authorization: 'Bearer invalid' } })).status).toBe(401);
  });

  it('binds owner at creation, defaults to thirty days and accounts for all three objects without double charging a replay', async () => {
    const owner = user(), creds = makeCredentials();
    expect((await publishStrict(creds, owner, undefined, true)).status).toBe(201);
    expect((await publishStrict(creds, owner, undefined, true)).status).toBe(200);
    const bytes = png().byteLength + jpeg().byteLength * 2;
    expect(await env.DB.prepare('SELECT owner_user_id, expiry_policy, storage_bytes FROM shared_artworks WHERE id = ?')
      .bind(creds.id).first()).toMatchObject({ owner_user_id: owner, expiry_policy: '30d', storage_bytes: bytes });
    expect(await readUsage(owner)).toMatchObject({ tier: 'free', countLimit: 10, byteLimit: 25_000_000,
      shareCount: 1, usedBytes: bytes, reservedCount: 0, reservedBytes: 0 });
    expect(await readUsage(user())).toMatchObject({ shareCount: 0, usedBytes: 0 });
  });

  it('admits at most one of two concurrent new publications at the final free slot', async () => {
    const owner = user();
    await seed(owner, 9, 100);
    const first = makeCredentials(), second = makeCredentials();
    const [a, b] = await Promise.all([publishStrict(first, owner, '7d'), publishStrict(second, owner, 'never')]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const rejected = a.status === 409 ? a : b;
    const rejectedId = a.status === 409 ? first.id : second.id;
    expect(await rejected.json()).toMatchObject({ code: 'SHARE_QUOTA_EXCEEDED' });
    expect(await env.DB.prepare('SELECT id FROM shared_artworks WHERE id = ?').bind(rejectedId).first()).toBeNull();
    expect(await env.DB.prepare('SELECT attempt_id FROM shared_artwork_upload_attempts WHERE share_id = ?').bind(rejectedId).first()).toBeNull();
    expect(await readUsage(owner)).toMatchObject({ shareCount: 10, reservedCount: 0 });
  });

  it('does not reserve fresh permanent IDs on quota denial, allows retry and respects cancellation', async () => {
    const owner = user();
    await seed(owner, 10, 100);
    const denied = [makeCredentials(), makeCredentials(), makeCredentials()];
    for (const creds of denied) {
      const response = await publishStrict(creds, owner, 'never');
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: 'SHARE_QUOTA_EXCEEDED' });
      expect(await env.DB.prepare('SELECT id FROM shared_artworks WHERE id = ?').bind(creds.id).first()).toBeNull();
      expect(await env.DB.prepare('SELECT attempt_id FROM shared_artwork_upload_attempts WHERE share_id = ?').bind(creds.id).first()).toBeNull();
    }
    expect(await env.DB.prepare('SELECT COUNT(*) AS count FROM shared_artworks WHERE owner_user_id = ?').bind(owner).first())
      .toMatchObject({ count: 10 });

    const cancelled = denied[1];
    expect((await SELF.fetch(ORIGIN + '/api/shares/' + cancelled.id, {
      method: 'DELETE', headers: { 'X-Share-Delete-Token': cancelled.deleteToken },
    })).status).toBe(200);
    await env.DB.prepare(`UPDATE shared_artworks SET revoked_at = CURRENT_TIMESTAMP
      WHERE id = (SELECT id FROM shared_artworks WHERE owner_user_id = ? LIMIT 1)`).bind(owner).run();

    expect((await publishStrict(denied[0], owner, 'never')).status).toBe(201);
    expect((await publishStrict(denied[0], owner, 'never')).status).toBe(200);
    const replay = await publishStrict(cancelled, owner, 'never');
    expect(replay.status).toBe(409);
    expect(await replay.json()).toMatchObject({ code: 'SHARE_CANCELLED' });
    expect(await env.DB.prepare('SELECT revoked_at FROM shared_artworks WHERE id = ?').bind(cancelled.id).first())
      .toMatchObject({ revoked_at: expect.any(String) });
    expect(await readUsage(owner)).toMatchObject({ shareCount: 10, reservedCount: 0 });
  });

  it('checks actual bytes before R2 writes and unknown legacy bytes fail closed', async () => {
    const owner = user();
    await seed(owner, 1, 24_999_999);
    let puts = 0;
    const blocked = { ...strict(), ARTWORKS: { put: async () => { puts++; throw new Error('must not write'); } } } as unknown as WorkerEnv;
    expect(await (await publishShare(request(makeCredentials(), 'never'), blocked, owner)).json())
      .toMatchObject({ code: 'SHARE_QUOTA_EXCEEDED' });
    expect(puts).toBe(0);
    const unknown = user();
    await seed(unknown, 1, null);
    expect(await (await publishStrict(makeCredentials(), unknown, '7d')).json()).toMatchObject({ code: 'SHARE_USAGE_PENDING' });
    expect(await readUsage(unknown)).toMatchObject({ shareCount: 1, unknownShareCount: 1 });
  });

  it('preserves an old permanent share, measures HEAD including an unconfirmed thumbnail and denies over-quota claims', async () => {
    const creds = makeCredentials();
    const old = await publishShare(request(creds, 'never', true), env as WorkerEnv);
    expect(old.status).toBe(201);
    await env.DB.prepare('UPDATE shared_artworks SET storage_bytes = NULL, thumbnail_ready = 0 WHERE id = ?').bind(creds.id).run();
    expect((await SELF.fetch(ORIGIN + '/s/' + creds.id)).status).toBe(200);
    expect(await measureLegacyShareBytes(strict(), 100)).toBeGreaterThanOrEqual(1);
    expect(await env.DB.prepare('SELECT storage_bytes, share_policy_version FROM shared_artworks WHERE id = ?').bind(creds.id).first())
      .toMatchObject({ storage_bytes: png().byteLength + jpeg().byteLength * 2, share_policy_version: 0 });
    const owner = user();
    await seed(owner, 10, 100);
    const claim = () => new Request(ORIGIN + '/api/me/shares/claim', { method: 'POST', body: JSON.stringify({ shares: [creds] }) });
    expect(await (await routeAccountShares(claim(), strict(), owner, '/api/me/shares/claim')).json())
      .toMatchObject({ claimed: [], quotaRejected: [creds.id] });
    const other = user();
    expect(await (await routeAccountShares(claim(), strict(), other, '/api/me/shares/claim')).json())
      .toMatchObject({ claimed: [creds.id] });
    expect(await (await routeAccountShares(claim(), strict(), owner, '/api/me/shares/claim')).json())
      .toMatchObject({ claimed: [], ownedElsewhere: [creds.id] });
  });

  it('releases logical capacity on expiry, revocation and failed upload without deleting existing links', async () => {
    const owner = user(), creds = makeCredentials();
    expect((await publishStrict(creds, owner, '7d')).status).toBe(201);
    await env.DB.prepare("UPDATE shared_artworks SET expires_at = datetime('now', '-1 day') WHERE id = ?").bind(creds.id).run();
    expect(await readUsage(owner)).toMatchObject({ shareCount: 0, usedBytes: 0, cleanupBytes: png().byteLength + jpeg().byteLength });
    const bad = { ...strict(), ARTWORKS: {
      put: async () => { throw new Error('R2 PUT failed'); },
      delete: async () => { throw new Error('R2 DELETE failed'); },
    } } as unknown as WorkerEnv;
    expect((await publishShare(request(makeCredentials(), 'never'), bad, owner)).status).toBe(502);
    expect(await readUsage(owner)).toMatchObject({ shareCount: 0, reservedCount: 0 });
    const next = makeCredentials();
    expect((await publishStrict(next, owner, 'never')).status).toBe(201);
    expect((await SELF.fetch(ORIGIN + '/api/shares/' + next.id, {
      method: 'DELETE', headers: { 'X-Share-Delete-Token': next.deleteToken },
    })).status).toBe(200);
    expect(await readUsage(owner)).toMatchObject({ shareCount: 0, usedBytes: 0 });
  });

  it('rechecks Creator expiry during upload, preserving existing grandfathered shares', async () => {
    const owner = user(), session = 'cs_' + crypto.randomUUID();
    await ensureUser(env.DB, owner, owner + '@example.test');
    const order = await createPendingStripeOrder(env.DB, { userId: owner, stripeSessionId: session,
      packageId: 'starter_20', amountPaidCents: 199, currency: 'usd', creditsGranted: 20 });
    expect((await fulfillStripeOrder(env.DB, session, 'pi_' + session)).status).toBe('completed');
    expect(await readUsage(owner)).toMatchObject({ tier: 'creator', countLimit: 100, byteLimit: 250_000_000, defaultExpiry: 'never' });
    await seed(owner, 10, 100);
    const creds = makeCredentials();
    const downgraded = { ...strict(), ARTWORKS: {
      async put(key: string, value: ArrayBuffer, options?: R2PutOptions) {
        const object = await env.ARTWORKS.put(key, value, options);
        await env.DB.prepare("UPDATE orders SET fulfilled_at = datetime('now', '-13 months') WHERE id = ?").bind(order.id).run();
        return object;
      },
      delete: (key: string) => env.ARTWORKS.delete(key),
    } } as unknown as WorkerEnv;
    expect(await (await publishShare(request(creds, 'never'), downgraded, owner)).json()).toMatchObject({ code: 'SHARE_QUOTA_EXCEEDED' });
    expect(await readUsage(owner)).toMatchObject({ tier: 'free', shareCount: 10, reservedCount: 0, usedBytes: 1000 });
    expect(await env.DB.prepare('SELECT published_at FROM shared_artworks WHERE id = ?').bind(creds.id).first())
      .toMatchObject({ published_at: null });
  });
});


describe('R3-C3 site-wide public share governance', () => {
  const size = png().byteLength + jpeg().byteLength;
  const configured = (overrides: Partial<WorkerEnv> = {}) => ({
    ...env, SHARE_QUOTAS_ENABLED: 'true', SHARE_NETWORK_HOURLY_LIMIT: '100', SHARE_NETWORK_DAILY_LIMIT: '100',
    ...overrides,
  }) as WorkerEnv;
  const request = (creds: TestCredentials, address = '2001:db8:aa:bb::1') => {
    const body = form('Budget test', 'Poet', creds);
    body.set('expiry', '7d');
    return new Request(ORIGIN + '/api/shares', { method: 'POST', headers: { 'CF-Connecting-IP': address }, body });
  };
  const create = (config: WorkerEnv, creds = makeCredentials(), owner: string | null = null, address?: string) =>
    publishShare(request(creds, address), config, owner);
  beforeEach(async () => {
    // The Worker test runtime can retain storage across cases. Site-wide
    // budgets must not inherit legacy/unknown bytes or R2 objects seeded by
    // earlier tests. Delete test fixtures through the real ledger triggers.
    for (;;) {
      const { objects } = await env.ARTWORKS.list({ prefix: 'shares/', limit: 1000 });
      if (!objects.length) break;
      await env.ARTWORKS.delete(objects.map(object => object.key));
    }
    await env.DB.batch([
      env.DB.prepare('DELETE FROM share_reports'),
      env.DB.prepare('DELETE FROM gallery_notifications'),
      env.DB.prepare('DELETE FROM shared_artwork_upload_attempts'),
      env.DB.prepare('DELETE FROM shared_artworks'),
      // Enforce caps from the first complete UTC day after migration.
      env.DB.prepare("UPDATE share_storage_budget SET started_day = date('now', '-1 day') WHERE id = 1"),
      env.DB.prepare("DELETE FROM share_budget_days"),
      env.DB.prepare("DELETE FROM rate_limits WHERE key LIKE 'publish:%'"),
    ]);
    expect(await readBudgetUsage(env.DB)).toMatchObject({
      published_bytes: 0, published_unknown: 0, attempt_bytes: 0, attempt_unknown: 0,
    });
  });

  it('admits at most one concurrent upload across accounts at the final daily slot', async () => {
    const config = configured({ SHARE_DAILY_SHARE_LIMIT: '1' });
    const a = makeCredentials(), b = makeCredentials();
    const results = await Promise.all([create(config, a, 'budget-a'), create(config, b, 'budget-b')]);
    expect(results.map(response => response.status).sort()).toEqual([201, 429]);
    const denied = results.find(response => response.status === 429)!;
    expect(await denied.json()).toMatchObject({ code: 'SHARE_DAILY_BUDGET_EXCEEDED' });
    expect(Number(denied.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(await readBudgetUsage(env.DB)).toMatchObject({ upload_attempts: 1, upload_bytes: size, published_count: 1, anonymous_attempts: 0 });
    const rejected = results[0].status === 429 ? a : b;
    expect(await env.DB.prepare('SELECT id FROM shared_artworks WHERE id = ?').bind(rejected.id).first()).toBeNull();
    const winner = results[0].status === 201 ? a : b;
    const owner = results[0].status === 201 ? 'budget-a' : 'budget-b';
    // Successful trigger-backed admission/finalization must not leak attempts.
    expect(await env.DB.prepare('SELECT attempt_id FROM shared_artwork_upload_attempts WHERE share_id IN (?, ?)')
      .bind(a.id, b.id).first()).toBeNull();
    expect(await readBudgetUsage(env.DB)).toMatchObject({ published_bytes: size, attempt_bytes: 0 });
    expect((await create(config, winner, owner)).status).toBe(200);
    expect(await readBudgetUsage(env.DB)).toMatchObject({ upload_attempts: 1, upload_bytes: size });
  });

  it('enforces anonymous byte/count budgets even during account-quota rollout', async () => {
    const config = configured({ SHARE_QUOTAS_ENABLED: 'false', SHARE_ANONYMOUS_DAILY_LIMIT: '1',
      SHARE_ANONYMOUS_DAILY_BYTES: String(size), SHARE_DAILY_UPLOAD_BYTES: String(size * 2) });
    expect((await create(config)).status).toBe(201);
    const rejected = makeCredentials();
    expect(await (await create(config, rejected)).json()).toMatchObject({ code: 'SHARE_DAILY_BUDGET_EXCEEDED' });
    expect(await env.DB.prepare('SELECT id FROM shared_artworks WHERE id = ?').bind(rejected.id).first()).toBeNull();
    expect((await create(config, makeCredentials(), 'registered')).status).toBe(201);
    expect(await (await create(config, makeCredentials(), 'registered')).json()).toMatchObject({ code: 'SHARE_DAILY_BUDGET_EXCEEDED' });
    expect(await readBudgetUsage(env.DB)).toMatchObject({ upload_attempts: 2, anonymous_attempts: 1, anonymous_bytes: size, upload_bytes: size * 2 });
  });

  it('atomically limits concurrent physical storage reservations and releases only after deletion', async () => {
    const baseline = await readBudgetUsage(env.DB);
    expect(baseline.published_unknown + baseline.attempt_unknown).toBe(0);
    const config = configured({ SHARE_TOTAL_STORAGE_BYTES: String(baseline.published_bytes + baseline.attempt_bytes + size) });
    const a = makeCredentials(), b = makeCredentials();
    const results = await Promise.all([create(config, a), create(config, b)]);
    expect(results.map(response => response.status).sort()).toEqual([201, 503]);
    expect(await results.find(response => response.status === 503)!.json()).toMatchObject({ code: 'SHARE_STORAGE_BUDGET_EXCEEDED' });
    const winner = results[0].status === 201 ? a : b;
    const after = await readBudgetUsage(env.DB);
    expect(after.published_bytes - baseline.published_bytes).toBe(size);
    expect(after.attempt_bytes).toBe(baseline.attempt_bytes);
    // Logical revocation is immediate; failed physical deletion is still debt.
    await env.DB.prepare("UPDATE shared_artworks SET revoked_at = CURRENT_TIMESTAMP WHERE id = ?").bind(winner.id).run();
    expect(await (await create(config)).json()).toMatchObject({ code: 'SHARE_STORAGE_BUDGET_EXCEEDED' });
    expect(await readShareHealth(env.DB, 24)).toMatchObject({ cleanupBytes: size, ledgerMismatch: 0 });
    expect(await pruneRevokedShareAssets(config)).toBeGreaterThanOrEqual(1);
    expect((await readBudgetUsage(env.DB)).published_bytes).toBe(baseline.published_bytes);
    expect((await create(config)).status).toBe(201);
    expect(await readShareHealth(env.DB, 24)).toMatchObject({ ledgerMismatch: 0 });
  });

  it('charges failed uploads against daily limits and retains orphan reservations until successful cleanup', async () => {
    const baseline = await readBudgetUsage(env.DB);
    const creds = makeCredentials();
    const config = configured({ SHARE_TOTAL_STORAGE_BYTES: String(baseline.published_bytes + baseline.attempt_bytes + size),
      SHARE_DAILY_UPLOAD_BYTES: String(size * 2) });
    const failing = { ...config, ARTWORKS: {
      async put(key: string, bytes: ArrayBuffer) {
        await env.ARTWORKS.put(key, bytes);
        throw new Error('Ambiguous PUT failure');
      },
      delete: async () => { throw new Error('R2 cleanup outage'); },
    } } as unknown as WorkerEnv;
    expect((await create(failing, creds)).status).toBe(502);
    const failed = await readBudgetUsage(env.DB);
    expect(failed.attempt_bytes - baseline.attempt_bytes).toBe(size);
    expect(failed.upload_bytes).toBe(size);
    expect(await (await create(config)).json()).toMatchObject({ code: 'SHARE_STORAGE_BUDGET_EXCEEDED' });
    await env.DB.prepare("UPDATE shared_artwork_upload_attempts SET created_at = datetime('now', '-2 hours') WHERE share_id = ?").bind(creds.id).run();
    expect(await pruneOrphanedShareAttempts(config)).toBeGreaterThanOrEqual(1);
    expect((await readBudgetUsage(env.DB)).attempt_bytes).toBe(baseline.attempt_bytes);
    expect((await create(config, creds)).status).toBe(201);
    expect(await env.DB.prepare('SELECT attempt_id FROM shared_artwork_upload_attempts WHERE share_id = ?')
      .bind(creds.id).first()).toBeNull();
    expect((await readBudgetUsage(env.DB)).upload_bytes).toBe(size * 2);
    expect(await (await create(config)).json()).toMatchObject({ code: 'SHARE_DAILY_BUDGET_EXCEEDED' });
  });

  it('preserves existing reads, replay and deletion while publication is paused', async () => {
    const creds = makeCredentials();
    expect((await create(configured(), creds)).status).toBe(201);
    const paused = configured({ SHARE_PUBLISH_PAUSED: 'true' });
    expect((await create(paused, creds)).status).toBe(200);
    const denied = makeCredentials();
    expect(await (await create(paused, denied)).json()).toMatchObject({ code: 'SHARE_PUBLISH_PAUSED' });
    expect(await env.DB.prepare('SELECT id FROM shared_artworks WHERE id = ?').bind(denied.id).first()).toBeNull();
    expect((await SELF.fetch(ORIGIN + '/s/' + creds.id)).status).toBe(200);
    expect((await SELF.fetch(ORIGIN + '/api/shares/' + creds.id, {
      method: 'DELETE', headers: { 'X-Share-Delete-Token': creds.deleteToken },
    })).status).toBe(200);
    expect((await SELF.fetch(ORIGIN + '/s/' + creds.id)).status).toBe(404);
  });

  it('fails closed on unknown physical bytes, incomplete UTC day and malformed config', async () => {
    const creds = makeCredentials();
    expect((await create(configured(), creds)).status).toBe(201);
    await env.DB.prepare('UPDATE shared_artworks SET storage_bytes = NULL WHERE id = ?').bind(creds.id).run();
    const cap = configured({ SHARE_TOTAL_STORAGE_BYTES: '999999999' });
    expect(await (await create(cap)).json()).toMatchObject({ code: 'SHARE_STORAGE_BUDGET_EXCEEDED' });
    expect(await measureLegacyShareBytes(cap, 100)).toBeGreaterThanOrEqual(1);
    expect((await create(cap)).status).toBe(201);
    await env.DB.prepare("UPDATE share_storage_budget SET started_day = date('now') WHERE id = 1").run();
    expect(await (await create(configured({ SHARE_DAILY_SHARE_LIMIT: '100' }))).json()).toMatchObject({ code: 'SHARE_BUDGET_WARMING_UP' });
    expect(await (await create(configured({ SHARE_DAILY_SHARE_LIMIT: '1e6' }))).json()).toMatchObject({ code: 'SHARE_BUDGET_UNAVAILABLE' });
    expect(() => readShareBudgets(configured({ SHARE_PUBLISH_PAUSED: 'yes' }))).toThrow();
  });

  it('groups IPv6 /64 addresses for every real upload and stores only keyed identifiers', async () => {
    const config = configured({ SHARE_NETWORK_HOURLY_LIMIT: '1' });
    const secret = config.SHARE_REPORT_SECRET!;
    expect(await publicationNetworkHash(secret, '2001:db8:aa:bb::1', 'publish'))
      .toBe(await publicationNetworkHash(secret, '2001:0DB8:00AA:00BB::99', 'publish'));
    expect(await publicationNetworkHash(secret, '2001:db8:aa:bb::1', 'publish'))
      .not.toBe(await publicationNetworkHash(secret, '2001:db8:aa:bb::1', 'cancel'));
    const creds = makeCredentials();
    expect((await create(config, creds, null, '2001:db8:aa:bb::1')).status).toBe(201);
    expect((await create(config, creds, null, '2001:db8:aa:bb::99')).status).toBe(200);
    expect((await create(config, makeCredentials(), null, '2001:db8:aa:bb::99')).status).toBe(429);
    expect((await create(config, makeCredentials(), null, '2001:db8:aa:bc::1')).status).toBe(201);
    const keys = await env.DB.prepare("SELECT key FROM rate_limits WHERE key LIKE 'publish:%'").all<{ key: string }>();
    expect(keys.results.every(row => /^publish:(hour|day):[a-f0-9]{64}$/.test(row.key))).toBe(true);
  });

  it('inventory counts actual objects without rewriting or deleting them', async () => {
    const creds = makeCredentials();
    expect((await create(configured(), creds)).status).toBe(201);
    await env.DB.prepare('UPDATE share_storage_budget SET inventory_completed_at = NULL WHERE id = 1').run();
    await advanceShareInventory(configured());
    const inventory = await env.DB.prepare('SELECT inventory_completed_bytes, inventory_completed_objects FROM share_storage_budget WHERE id = 1')
      .first<{ inventory_completed_bytes: number; inventory_completed_objects: number }>();
    expect(inventory?.inventory_completed_bytes).toBeGreaterThanOrEqual(size);
    expect(inventory?.inventory_completed_objects).toBeGreaterThanOrEqual(2);
    expect((await SELF.fetch(ORIGIN + '/s/' + creds.id)).status).toBe(200);
    expect(await readShareHealth(env.DB, 24)).toMatchObject({ ledgerMismatch: 0 });
  });
});
