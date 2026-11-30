import { consumeRateLimit } from '../db';
import { bodyErrorResponse, jsonResponse, methodNotAllowed, readBoundedBytes } from '../http';
import type { WorkerEnv } from '../env';
import { logError } from '../observability';
import { validJpegDimensions } from '../jpeg';
import { available, hasAllowedOrigin, isShareId, tokenHash, artworkUrl, type ShareExpiry } from './common';
import { findShareById, type ExistingShare } from './records';
import { MAX_SHARE_REQUEST_BYTES, MAX_THUMBNAIL_BYTES, TITLE_LIMIT, AUTHOR_LIMIT, validExpiry, isPng, isJpeg, validImage } from './uploadValidation';
import { deleteShareObjects, thumbnailKey } from './cleanup';

async function publishLimit(request: Request, db: D1Database): Promise<Response | null> {
  // On Cloudflare, CF-Connecting-IP is set by the platform. Do not persist raw IPs.
  const address = request.headers.get('CF-Connecting-IP') || 'unknown';
  const hash = await tokenHash('inkpoem-share:' + address);
  for (const [key, max, period] of [
    ['publish:hour:' + hash, 5, 3600],
    ['publish:day:' + hash, 20, 86400],
  ] as const) {
    const result = await consumeRateLimit(db, key, max, period);
    if (!result.allowed) {
      const response = jsonResponse({ error: 'Too many published artworks. Please try later.', code: 'RATE_LIMITED' }, 429);
      response.headers.set('Retry-After', String(result.retryAfterSeconds));
      return response;
    }
  }
  return null;
}

function isIdempotentReplay(row: ExistingShare, hash: string, fingerprint: string, expiry: ShareExpiry): boolean {
  return !row.revoked_at && row.delete_token_hash === hash && row.content_fingerprint === fingerprint && row.expiry_policy === expiry;
}

function shareConflict(row: ExistingShare, hash: string): Response {
  // A lost response followed by a changed canvas must NOT be treated as an
  // invalid or unrelated ID: the original snapshot is still public and its
  // deletion key must remain in the browser.
  if (!row.revoked_at && row.delete_token_hash === hash) {
    return jsonResponse({ error: 'The existing publication has different content.', code: 'SHARE_CONTENT_MISMATCH' }, 409);
  }
  return jsonResponse({ error: 'The publication identifier is already used.', code: 'SHARE_ID_CONFLICT' }, 409);
}

function successfulPublication(request: Request, id: string, deleteToken: string, status: number): Response {
  return jsonResponse({ id, url: artworkUrl(request, id), deleteToken }, status);
}

/**
 * The browser generates a random share identifier and deletion key, then saves
 * them BEFORE upload. Repeated requests with the same credentials and content
 * get the original snapshot rather than publishing another one. The D1
 * reservation is created before R2 upload; DELETE can durably cancel it and
 * prevent any delayed or in-flight POST from publishing after cancellation.
 */
export async function publishShare(request: Request, env: WorkerEnv): Promise<Response> {
  if (!available(env)) return jsonResponse({ error: 'Sharing is not configured.' }, 503);
  if (request.method !== 'POST') return methodNotAllowed(['POST']);
  if (!hasAllowedOrigin(request)) return jsonResponse({ error: 'Invalid origin.' }, 403);
  const contentType = request.headers.get('content-type') || '';
  if (!/^multipart\/form-data\s*;/i.test(contentType)) {
    return jsonResponse({ error: 'Expected multipart form upload.' }, 415);
  }

  let form: FormData;
  try {
    const bytes = await readBoundedBytes(request, MAX_SHARE_REQUEST_BYTES);
    const body = new Uint8Array(bytes.byteLength);
    body.set(bytes);
    form = await new Response(body.buffer, { headers: { 'Content-Type': contentType } }).formData();
  } catch (error) {
    return bodyErrorResponse(error) ?? jsonResponse({ error: 'Invalid form upload.' }, 400);
  }

  const id = form.get('id');
  const deleteToken = form.get('deleteToken');
  const artwork = form.get('artwork');
  const card = form.get('card');
  const thumbnail = form.get('thumbnail');
  const rawTitle = form.get('title');
  const rawAuthor = form.get('author');
  const expiry = form.get('expiry') ?? 'never';
  if (typeof id !== 'string' || !isShareId(id)
    || typeof deleteToken !== 'string' || !/^[a-f0-9]{64}$/.test(deleteToken)
    || !validExpiry(expiry)
    || !(artwork instanceof File) || !(card instanceof File)
    || typeof rawTitle !== 'string' || typeof rawAuthor !== 'string'
    || rawTitle.trim().length > TITLE_LIMIT || rawAuthor.trim().length > AUTHOR_LIMIT
    || !(await validImage(artwork, 'artwork')) || !(await validImage(card, 'card'))) {
    return jsonResponse({ error: 'Invalid artwork, identifier or social preview.', code: 'INVALID_SHARE' }, 400);
  }

  if (thumbnail !== null && (!(thumbnail instanceof File) || !isJpeg(thumbnail)
    || thumbnail.size > MAX_THUMBNAIL_BYTES
    || !validJpegDimensions(new Uint8Array(await thumbnail.arrayBuffer()), 640))) {
    return jsonResponse({ error: 'Invalid artwork thumbnail.', code: 'INVALID_SHARE' }, 400);
  }
  const thumbnailBytes = thumbnail instanceof File ? await thumbnail.arrayBuffer() : null;

  const title = rawTitle.trim() || 'Untitled poem';
  const author = rawAuthor.trim();
  const artworkBytes = await artwork.arrayBuffer();
  const cardBytes = await card.arrayBuffer();
  const deleteHash = await tokenHash(deleteToken);
  const imageDigest = await crypto.subtle.digest('SHA-256', artworkBytes);
  const cardDigest = await crypto.subtle.digest('SHA-256', cardBytes);
  const toHex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
  const fingerprint = await tokenHash(JSON.stringify([
    title, author, artwork.type, toHex(imageDigest), toHex(cardDigest),
  ]));

  const existing = await findShareById(env.DB, id);
  if (!existing) {
    const limited = await publishLimit(request, env.DB);
    if (limited) return limited;
    // Reserve the ID in D1 BEFORE uploading to R2. A DELETE can now atomically
    // cancel this reservation, preventing any in-flight upload from publishing.
    await env.DB.prepare(
      `INSERT OR IGNORE INTO shared_artworks (id, title, author, delete_token_hash, content_fingerprint, expiry_policy, expires_at) VALUES (?, ?, ?, ?, ?, ?, CASE ? WHEN '7d' THEN datetime('now', '+7 days') WHEN '30d' THEN datetime('now', '+30 days') ELSE NULL END)`,
    ).bind(id, title, author, deleteHash, fingerprint, expiry, expiry).run();
  }

  const reservation = await findShareById(env.DB, id);
  if (!reservation) return jsonResponse({ error: 'Reservation unavailable.', code: 'PUBLISH_UNCERTAIN' }, 503);
  if (reservation.revoked_at) {
    return jsonResponse({ error: 'This publication was cancelled.', code: 'SHARE_CANCELLED' }, 409);
  }
  if (!isIdempotentReplay(reservation, deleteHash, fingerprint, expiry)) {
    return shareConflict(reservation, deleteHash);
  }
  if (reservation.expires_at && reservation.expires_at <= new Date().toISOString().replace('T', ' ').slice(0, 19)) return jsonResponse({ code: 'SHARE_EXPIRED' }, 410);
  if (reservation.published_at) return successfulPublication(request, id, deleteToken, 200);

  // Two concurrent requests may share a reservation but must never write to
  // the same R2 key. Finalization is a conditional, single-row D1 UPDATE.
  const attempt = crypto.randomUUID();
  const prefix = 'shares/' + id + '/' + attempt + '/';
  const imageKey = prefix + 'artwork.' + (isPng(artwork) ? 'png' : 'jpg');
  const cardKey = prefix + 'card.jpg';
  let finalizationAttempted = false;

  // Persist attempt keys before the first R2 write so a failed DELETE, a
  // failed/ambiguous PUT or a crashed Worker cannot strand invisible objects
  // with no durable cleanup record.
  await env.DB.prepare(
    'INSERT INTO shared_artwork_upload_attempts (attempt_id, share_id, image_key, card_key) VALUES (?, ?, ?, ?)',
  ).bind(attempt, id, imageKey, cardKey).run();

  const forgetAttempt = async (): Promise<void> => {
    try {
      await env.DB.prepare('DELETE FROM shared_artwork_upload_attempts WHERE attempt_id = ?')
        .bind(attempt).run();
    } catch (error) {
      // A stale canonical record is safe: maintenance checks the current D1
      // image keys before attempting any R2 deletion.
      logError('share.attempt_record_cleanup_failed', error, { id, attempt });
    }
  };

  const cleanOwnUpload = async (): Promise<void> => {
    try {
      // A PUT that returned an error may nevertheless have written the object.
      // Delete all deterministic attempt keys, regardless of which PUT
      // completed. A failed delete leaves the durable attempt record intact.
      await deleteShareObjects(env.ARTWORKS, imageKey, cardKey);
      await forgetAttempt();
    } catch (error) {
      logError('share.orphan_cleanup_failed', error, { id, attempt });
    }
  };

  try {
    await env.ARTWORKS.put(imageKey, artworkBytes, { httpMetadata: { contentType: artwork.type } });
    await env.ARTWORKS.put(cardKey, cardBytes, { httpMetadata: { contentType: 'image/jpeg' } });
    let thumbnailReady = 0;
    if (thumbnailBytes) {
      try {
        await env.ARTWORKS.put(thumbnailKey(cardKey), thumbnailBytes, { httpMetadata: { contentType: 'image/jpeg' } });
        thumbnailReady = 1;
      } catch (error) {
        // Optional derivative failure must not invalidate the required snapshot.
        // Even an ambiguous PUT retains its deterministic cleanup key.
        logError('share.thumbnail_upload_failed', error, { id, attempt });
      }
    }
    finalizationAttempted = true;
    const finalized = await env.DB.prepare(
      `UPDATE shared_artworks
       SET image_key = ?, image_type = ?, card_key = ?, thumbnail_ready = ?, published_at = CURRENT_TIMESTAMP
       WHERE id = ? AND published_at IS NULL AND revoked_at IS NULL
         AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
         AND delete_token_hash = ? AND content_fingerprint = ?`,
    ).bind(imageKey, artwork.type, cardKey, thumbnailReady, id, deleteHash, fingerprint).run();
    if (finalized.meta.changes === 1) {
      await forgetAttempt();
      return successfulPublication(request, id, deleteToken, 201);
    }
    const winner = await findShareById(env.DB, id);
    await cleanOwnUpload();
    if (winner?.revoked_at) {
      return jsonResponse({ error: 'This publication was cancelled.', code: 'SHARE_CANCELLED' }, 409);
    }
    if (winner?.published_at && isIdempotentReplay(winner, deleteHash, fingerprint, expiry)) {
      return successfulPublication(request, id, deleteToken, 200);
    }
    return jsonResponse({ error: 'Could not finalize artwork.', code: 'PUBLISH_UNCERTAIN' }, 502);
  } catch (error) {
    logError('share.publish_failed', error, { id, attempt });
    let winner: ExistingShare | null = null;
    let didCheckDatabase = false;
    try {
      winner = await findShareById(env.DB, id);
      didCheckDatabase = true;
    } catch (lookupError) {
      logError('share.publish_reconciliation_failed', lookupError, { id });
    }

    if (winner?.image_key === imageKey && winner.published_at
      && isIdempotentReplay(winner, deleteHash, fingerprint, expiry)) {
      await forgetAttempt();
      return successfulPublication(request, id, deleteToken, 200);
    }
    // If a D1 UPDATE may have committed but cannot be checked, do not delete
    // an image that might have become the canonical snapshot.
    if (!finalizationAttempted || didCheckDatabase) await cleanOwnUpload();
    if (winner?.revoked_at) {
      return jsonResponse({ error: 'This publication was cancelled.', code: 'SHARE_CANCELLED' }, 409);
    }
    if (winner?.published_at && isIdempotentReplay(winner, deleteHash, fingerprint, expiry)) {
      return successfulPublication(request, id, deleteToken, 200);
    }
    return jsonResponse({ error: 'Could not confirm artwork publication.', code: 'PUBLISH_UNCERTAIN' }, 502);
  }
}
