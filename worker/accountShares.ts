import { consumeRateLimit } from './db';
import { bodyErrorResponse, jsonResponse, methodNotAllowed, readJsonBody } from './http';
import type { WorkerEnv } from './env';
import { deleteRevokedShareAssets, hasAllowedOrigin, imagePath, isShareId, tokenHash } from './shares';
import { decodeCursor, encodeCursor, parseLimit } from './cursor';
import { GALLERY_REPORT_HIDE_THRESHOLD } from './gallery';
import { notifyGalleryPublication } from './galleryNotifications';
import { quotaClaimStatement, quotasEnabled } from './shares/quotas';

/**
 * Shares tied to a signed-in account (`/api/me/shares`).
 *
 * Authenticated publication binds ownership before upload. The original
 * private removal capability remains valid, and anonymous/legacy shares
 * can still be claimed with that key subject to the enabled quota rules.
 * Only account-owned shares can be submitted to the public gallery.
 *
 * Every handler here receives a `userId` the router has already verified.
 */

const MAX_CLAIMS_PER_REQUEST = 50;
const CLAIM_BODY_LIMIT = 16 * 1024;
export const ACCOUNT_PAGE_SIZE = 50;
const MAX_ACCOUNT_PAGE_SIZE = 100;
const MAX_OWNED_LOOKUP = 500;
/** D1 allows at most 100 bound parameters per statement. */
const LOOKUP_CHUNK = 90;

type GalleryState = 'pending' | 'listed' | 'rejected' | null;

interface AccountShareRow {
  id: string;
  title: string;
  author: string;
  image_type: string;
  thumbnail_ready: number;
  published_at: string;
  expiry_policy: string;
  expires_at: string | null;
  gallery_status: GalleryState;
}

interface OwnedRow {
  expiry_policy: string;
  expires_at: string | null;
  gallery_status: GalleryState;
}

function notFound(): Response {
  return jsonResponse({ error: 'Artwork not found.', code: 'NOT_FOUND' }, 404);
}

function isPermanent(row: Pick<OwnedRow, 'expiry_policy' | 'expires_at'>): boolean {
  return row.expiry_policy === 'never' && row.expires_at === null;
}

async function accountLimit(db: D1Database, userId: string): Promise<Response | null> {
  const result = await consumeRateLimit(db, 'share-account:' + userId, 30, 60);
  if (result.allowed) return null;
  const response = jsonResponse({ error: 'Too many requests.', code: 'RATE_LIMITED' }, 429);
  response.headers.set('Retry-After', String(result.retryAfterSeconds));
  return response;
}

const LIVE_OWNED = `owner_user_id = ? AND published_at IS NOT NULL AND revoked_at IS NULL
  AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)`;

const ACCOUNT_COLUMNS = 'id, title, author, image_type, thumbnail_ready, published_at, expiry_policy, expires_at, gallery_status';

function accountShare(row: AccountShareRow) {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    publishedAt: row.published_at,
    expiresAt: row.expires_at,
    permanent: isPermanent(row),
    galleryStatus: row.gallery_status ?? 'none',
    url: '/s/' + row.id,
    imageUrl: imagePath(row.id, row.image_type),
    cardUrl: '/s/' + row.id + '/card.jpg',
    thumbnailUrl: row.thumbnail_ready === 1 ? '/s/' + row.id + '/thumb.jpg' : null,
  };
}

/** Look up one live share without scanning the account's paginated list. */
async function getShare(env: WorkerEnv, userId: string, id: string): Promise<Response> {
  const row = await env.DB.prepare(
    `SELECT ${ACCOUNT_COLUMNS} FROM shared_artworks WHERE id = ? AND ${LIVE_OWNED}`,
  ).bind(id, userId).first<AccountShareRow>();
  return row ? jsonResponse({ share: accountShare(row) }) : notFound();
}

/** `GET /api/me/shares?cursor=&limit=`: the account's live shares, newest first, every page reachable. */
async function listShares(request: Request, env: WorkerEnv, userId: string): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const limit = parseLimit(params.get('limit'), ACCOUNT_PAGE_SIZE, MAX_ACCOUNT_PAGE_SIZE);
  if (limit === null) return jsonResponse({ error: 'Invalid page size.', code: 'INVALID_LIMIT' }, 400);
  const rawCursor = params.get('cursor');
  const cursor = rawCursor ? decodeCursor(rawCursor) : null;
  if (rawCursor && !cursor) return jsonResponse({ error: 'Invalid cursor.', code: 'INVALID_CURSOR' }, 400);

  const statement = cursor
    ? env.DB.prepare(
      `SELECT ${ACCOUNT_COLUMNS} FROM shared_artworks
       WHERE ${LIVE_OWNED} AND (published_at < ? OR (published_at = ? AND id < ?))
       ORDER BY published_at DESC, id DESC LIMIT ?`,
    ).bind(userId, cursor[0], cursor[0], cursor[1], limit + 1)
    : env.DB.prepare(
      `SELECT ${ACCOUNT_COLUMNS} FROM shared_artworks WHERE ${LIVE_OWNED}
       ORDER BY published_at DESC, id DESC LIMIT ?`,
    ).bind(userId, limit + 1);
  const { results } = await statement.all<AccountShareRow>();
  const page = results.slice(0, limit);
  const last = page[page.length - 1];
  return jsonResponse({
    nextCursor: results.length > limit && last ? encodeCursor(last.published_at, last.id) : null,
    shares: page.map(accountShare),
  });
}

/**
 * `POST /api/me/shares/owned` with `{ "ids": [...] }`: which of these shares
 * belong to the account, whatever their state. The browser uses it to tell
 * its local shares apart without paging through the whole account.
 */
async function ownedShares(request: Request, env: WorkerEnv, userId: string): Promise<Response> {
  let body: unknown;
  try {
    body = await readJsonBody(request, CLAIM_BODY_LIMIT);
  } catch (error) {
    return bodyErrorResponse(error) ?? jsonResponse({ error: 'Request body must be valid JSON.' }, 400);
  }
  const ids = body && typeof body === 'object' ? (body as { ids?: unknown }).ids : undefined;
  if (!Array.isArray(ids) || ids.length > MAX_OWNED_LOOKUP
    || !ids.every((id): id is string => typeof id === 'string' && isShareId(id))) {
    return jsonResponse({ error: 'Invalid lookup.', code: 'INVALID_LOOKUP' }, 400);
  }
  const unique = [...new Set(ids)];
  const statements = [];
  for (let start = 0; start < unique.length; start += LOOKUP_CHUNK) {
    const chunk = unique.slice(start, start + LOOKUP_CHUNK);
    statements.push(env.DB.prepare(
      `SELECT id FROM shared_artworks WHERE owner_user_id = ? AND id IN (${chunk.map(() => '?').join(', ')})`,
    ).bind(userId, ...chunk));
  }
  const results = statements.length ? await env.DB.batch<{ id: string }>(statements) : [];
  return jsonResponse({ owned: results.flatMap((result) => result.results.map((row) => row.id)) });
}

async function claimShares(request: Request, env: WorkerEnv, userId: string): Promise<Response> {
  let body: unknown;
  try {
    body = await readJsonBody(request, CLAIM_BODY_LIMIT);
  } catch (error) {
    return bodyErrorResponse(error) ?? jsonResponse({ error: 'Request body must be valid JSON.' }, 400);
  }
  const shares = body && typeof body === 'object' ? (body as { shares?: unknown }).shares : undefined;
  if (!Array.isArray(shares) || shares.length === 0 || shares.length > MAX_CLAIMS_PER_REQUEST) {
    return jsonResponse({ error: 'Invalid claim.', code: 'INVALID_CLAIM' }, 400);
  }
  const claims: { id: string; deleteToken: string }[] = [];
  for (const share of shares) {
    const { id, deleteToken } = (share ?? {}) as { id?: unknown; deleteToken?: unknown };
    if (typeof id !== 'string' || !isShareId(id)
      || typeof deleteToken !== 'string' || !/^[a-f0-9]{64}$/.test(deleteToken)) {
      return jsonResponse({ error: 'Invalid claim.', code: 'INVALID_CLAIM' }, 400);
    }
    claims.push({ id, deleteToken });
  }

  // The removal key proves ownership. A share already claimed by another
  // account is left alone; re-claiming one's own share is a no-op success.
  const hashes = await Promise.all(claims.map(({ deleteToken }) => tokenHash(deleteToken)));
  const enforced = quotasEnabled(env);
  const statements = claims.map(({ id }, index) => enforced
    ? quotaClaimStatement(env.DB, userId, id, hashes[index]!) : env.DB.prepare(
    `UPDATE shared_artworks SET owner_user_id = ?
     WHERE id = ? AND delete_token_hash = ? AND published_at IS NOT NULL AND revoked_at IS NULL
       AND (owner_user_id IS NULL OR owner_user_id = ?)
     RETURNING id`,
  ).bind(userId, id, hashes[index], userId));
  const results = await env.DB.batch<{ id: string }>(statements);
  const claimed = results.flatMap((result) => result.results.map((row) => row.id));

  // Tell the creator which keys belong to shares another account holds, so
  // the browser stops offering them. Only a matching key reveals this.
  const claimedIds = new Set(claimed);
  const rest = claims.map((claim, index) => ({ ...claim, hash: hashes[index]! }))
    .filter(({ id }) => !claimedIds.has(id));
  let ownedElsewhere: string[] = [];
  if (rest.length) {
    const { results: owners } = await env.DB.prepare(
      `SELECT id, delete_token_hash FROM shared_artworks
       WHERE id IN (${rest.map(() => '?').join(', ')}) AND owner_user_id IS NOT NULL AND owner_user_id != ?
         AND published_at IS NOT NULL AND revoked_at IS NULL`,
    ).bind(...rest.map(({ id }) => id), userId).all<{ id: string; delete_token_hash: string }>();
    const matching = new Map(rest.map(({ id, hash }) => [id, hash]));
    ownedElsewhere = owners.filter((row) => matching.get(row.id) === row.delete_token_hash).map((row) => row.id);
  }
  if (!enforced) return jsonResponse({ claimed, ownedElsewhere });
  // Report only blocked candidates whose original removal capability matches.
  // This is diagnostic, not a grant; any retry runs the atomic claim again.
  let quotaRejected: string[] = [];
  if (rest.length) {
    const { results } = await env.DB.prepare(
      `SELECT id, delete_token_hash FROM shared_artworks
       WHERE id IN (${rest.map(() => '?').join(', ')}) AND owner_user_id IS NULL
         AND published_at IS NOT NULL AND revoked_at IS NULL
         AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)`,
    ).bind(...rest.map(({ id }) => id)).all<{ id: string; delete_token_hash: string }>();
    const matching = new Map(rest.map(({ id, hash }) => [id, hash]));
    quotaRejected = results.filter(row => matching.get(row.id) === row.delete_token_hash).map(row => row.id);
  }
  return jsonResponse({ claimed, ownedElsewhere, quotaRejected });
}

async function revokeShare(env: WorkerEnv, userId: string, id: string): Promise<Response> {
  const row = await env.DB.prepare(
    `UPDATE shared_artworks
     SET revoked_at = CURRENT_TIMESTAMP, title = '', author = '', gallery_status = NULL, gallery_listed_at = NULL
     WHERE id = ? AND owner_user_id = ? AND revoked_at IS NULL
     RETURNING id, image_key, card_key`,
  ).bind(id, userId).first<{ id: string; image_key: string | null; card_key: string | null }>();
  if (row) {
    await deleteRevokedShareAssets(env, row);
  } else {
    // A previous request may have committed before its response was lost.
    // Only the same verified owner can acknowledge an existing revocation.
    // Asset cleanup from the first request is retried by maintenance if needed.
    const revoked = await env.DB.prepare(
      'SELECT id FROM shared_artworks WHERE id = ? AND owner_user_id = ? AND revoked_at IS NOT NULL',
    ).bind(id, userId).first<{ id: string }>();
    if (!revoked) return notFound();
  }
  return jsonResponse({ revoked: true });
}

async function updateGallery(request: Request, env: WorkerEnv, userId: string, id: string, ctx?: ExecutionContext): Promise<Response> {
  if (request.method === 'PUT') {
    // Only the verified owner of a permanent live share can opt in.
    // A moderation hold survives withdrawal; rejected shares stay rejected.
    const eligible = `id = ? AND ${LIVE_OWNED}
      AND expiry_policy = 'never' AND expires_at IS NULL AND gallery_status IS NULL`;
    const safe = `gallery_moderation_hold = 0 AND
      (SELECT COUNT(*) FROM share_reports r WHERE r.share_id = shared_artworks.id
        AND r.review_generation = shared_artworks.gallery_review_generation) < ?`;
    // D1 batch is atomic; duplicate PUTs/re-listings don't enqueue duplicate mail.
    await env.DB.batch([
      env.DB.prepare(`INSERT OR IGNORE INTO gallery_notifications (share_id)
        SELECT id FROM shared_artworks WHERE ${eligible} AND ${safe}`)
        .bind(id, userId, GALLERY_REPORT_HIDE_THRESHOLD),
      env.DB.prepare(`UPDATE shared_artworks SET gallery_status = 'listed',
        gallery_requested_at = CURRENT_TIMESTAMP, gallery_listed_at = CURRENT_TIMESTAMP
        WHERE ${eligible} AND ${safe}`)
        .bind(id, userId, GALLERY_REPORT_HIDE_THRESHOLD),
      env.DB.prepare(`UPDATE shared_artworks SET gallery_status = 'pending',
        gallery_requested_at = CURRENT_TIMESTAMP, gallery_moderation_hold = 1
        WHERE ${eligible}`).bind(id, userId),
    ]);
  } else {
    await env.DB.prepare(
      `UPDATE shared_artworks
       SET gallery_status = NULL, gallery_requested_at = NULL, gallery_listed_at = NULL
       WHERE id = ? AND ${LIVE_OWNED} AND gallery_status IN ('pending', 'listed')`,
    ).bind(id, userId).run();
  }
  const row = await env.DB.prepare(
    `SELECT expiry_policy, expires_at, gallery_status FROM shared_artworks WHERE id = ? AND ${LIVE_OWNED}`,
  ).bind(id, userId).first<OwnedRow>();
  if (!row) return notFound();
  if (request.method === 'PUT' && !isPermanent(row)) {
    return jsonResponse({
      error: 'Only permanent shares can be submitted to the gallery.',
      code: 'SHARE_NOT_PERMANENT',
    }, 409);
  }
  if (request.method === 'PUT' && row.gallery_status === 'listed' && ctx) {
    ctx.waitUntil(notifyGalleryPublication(env, id));
  }
  return jsonResponse({ status: row.gallery_status ?? 'none', eligible: isPermanent(row) });
}

/**
 * Routes `/api/me/shares`, `/api/me/shares/owned`, `/api/me/shares/claim`, `/api/me/shares/:id` and
 * `/api/me/shares/:id/gallery` for an authenticated user.
 */
export async function routeAccountShares(
  request: Request,
  env: WorkerEnv,
  userId: string,
  pathname: string,
  ctx?: ExecutionContext,
): Promise<Response> {
  if (!env.DB || !env.ARTWORKS) return jsonResponse({ error: 'Sharing is not configured.' }, 503);
  if (request.method !== 'GET' && !hasAllowedOrigin(request)) {
    return jsonResponse({ error: 'Invalid origin.' }, 403);
  }

  if (pathname === '/api/me/shares') {
    if (request.method !== 'GET') return methodNotAllowed(['GET']);
    return listShares(request, env, userId);
  }
  if (pathname === '/api/me/shares/owned') {
    if (request.method !== 'POST') return methodNotAllowed(['POST']);
    return ownedShares(request, env, userId);
  }
  if (pathname === '/api/me/shares/claim') {
    if (request.method !== 'POST') return methodNotAllowed(['POST']);
    return (await accountLimit(env.DB, userId)) ?? claimShares(request, env, userId);
  }
  const gallery = /^\/api\/me\/shares\/([A-Za-z0-9_-]+)\/gallery$/.exec(pathname);
  if (gallery) {
    if (request.method !== 'PUT' && request.method !== 'DELETE') return methodNotAllowed(['PUT', 'DELETE']);
    if (!isShareId(gallery[1]!)) return notFound();
    return (await accountLimit(env.DB, userId)) ?? updateGallery(request, env, userId, gallery[1]!, ctx);
  }
  const share = /^\/api\/me\/shares\/([A-Za-z0-9_-]+)$/.exec(pathname);
  if (share) {
    if (request.method !== 'GET' && request.method !== 'DELETE') return methodNotAllowed(['GET', 'DELETE']);
    if (!isShareId(share[1]!)) return notFound();
    return request.method === 'GET' ? getShare(env, userId, share[1]!) : revokeShare(env, userId, share[1]!);
  }
  return jsonResponse({ error: 'API route not found.', code: 'NOT_FOUND' }, 404);
}
