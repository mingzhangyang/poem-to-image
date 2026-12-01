import { consumeRateLimit } from '../db';
import { jsonResponse, methodNotAllowed } from '../http';
import type { WorkerEnv } from '../env';
import { available, isShareId, hasAllowedOrigin, tokenHash, notFound } from './common';
import { findShareById } from './records';
import { deleteRevokedShareAssets } from './cleanup';
import { reportSecret } from '../reportSecret';
import { publicationNetworkHash } from './network';

async function limitUnknownCancellation(request: Request, env: WorkerEnv): Promise<Response | null> {
  // Cancellation must support an ID whose POST never reached the Worker.
  // Bound creation of unauthenticated tombstones to avoid unbounded D1 growth.
  const address = request.headers.get('CF-Connecting-IP') || 'unknown';
  const secret = reportSecret(env);
  if (!secret) return jsonResponse({ code: 'SHARE_BUDGET_UNAVAILABLE' }, 503);
  const hash = await publicationNetworkHash(secret, address, 'cancel');
  for (const [key, max, period] of [
    ['cancel:hour:' + hash, 30, 3600],
    ['cancel:day:' + hash, 100, 86400],
  ] as const) {
    const result = await consumeRateLimit(env.DB, key, max, period);
    if (!result.allowed) {
      const response = jsonResponse({ error: 'Too many cancellation attempts.', code: 'RATE_LIMITED' }, 429);
      response.headers.set('Retry-After', String(result.retryAfterSeconds));
      return response;
    }
  }
  return null;
}

export async function deleteShare(request: Request, env: WorkerEnv, id: string): Promise<Response> {
  if (request.method !== 'DELETE') return methodNotAllowed(['DELETE']);
  if (!available(env)) return jsonResponse({ error: 'Sharing is not configured.' }, 503);
  if (!isShareId(id)) return notFound();
  if (!hasAllowedOrigin(request)) return jsonResponse({ error: 'Invalid origin.' }, 403);
  const token = request.headers.get('X-Share-Delete-Token') ?? '';
  if (!/^[a-f0-9]{64}$/.test(token)) return notFound();
  const hash = await tokenHash(token);
  if (!await findShareById(env.DB, id)) {
    const limited = await limitUnknownCancellation(request, env);
    if (limited) return limited;
  }

  // A cancellation must be durable even if the POST has not reached D1 yet.
  // First-writer-wins on the random ID: DELETE inserts a revocation tombstone
  // that blocks any delayed POST from creating a reservation and publishing.
  await env.DB.prepare(
    `INSERT OR IGNORE INTO shared_artworks
     (id, title, author, delete_token_hash, revoked_at, assets_deleted_at)
     VALUES (?, '', '', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
  ).bind(id, hash).run();

  let row = await findShareById(env.DB, id);
  if (!row || row.delete_token_hash !== hash) return notFound();
  if (!row.revoked_at) {
    const result = await env.DB.prepare(
      `UPDATE shared_artworks
       SET revoked_at = CURRENT_TIMESTAMP, title = '', author = '', gallery_status = NULL, gallery_listed_at = NULL
       WHERE id = ? AND delete_token_hash = ? AND revoked_at IS NULL`,
    ).bind(id, hash).run();
    if (result.meta.changes !== 1) {
      row = await findShareById(env.DB, id);
      if (!row || row.delete_token_hash !== hash || !row.revoked_at) return notFound();
    }
  }

  // Re-read after the atomic revoke: publishing may have finalized between
  // our initial SELECT and UPDATE. Only the post-revocation row tells us which
  // R2 keys must be deleted.
  row = await findShareById(env.DB, id);
  if (!row || row.delete_token_hash !== hash || !row.revoked_at) return notFound();
  await deleteRevokedShareAssets(env, row);
  return jsonResponse({ revoked: true });
}
