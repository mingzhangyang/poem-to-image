import { consumeRateLimit } from '../db';
import { accountClosingResponse, isAccountClosingError } from '../accountClosure';
import { bodyErrorResponse, jsonResponse, methodNotAllowed, readBoundedBytes } from '../http';
import type { WorkerEnv } from '../env';
import { logError, logInfo } from '../observability';
import { sampleShareOutcome } from './weeklyReport';
import { reportSecret } from '../reportSecret';
import { publicationNetworkHash } from './network';
import { budgetRejection, budgetResponse, readBudgetUsage, readShareBudgets, type ShareBudgets } from './budgets';
import { validJpegDimensions } from '../jpeg';
import { available, hasAllowedOrigin, isShareId, tokenHash, artworkUrl, type ShareExpiry } from './common';
import { findShareById, type ExistingShare } from './records';
import { MAX_SHARE_REQUEST_BYTES, MAX_THUMBNAIL_BYTES, TITLE_LIMIT, AUTHOR_LIMIT, validExpiry, isPng, isJpeg, validImage } from './uploadValidation';
import { deleteShareObjects, thumbnailKey } from './cleanup';
import { defaultShareExpiry, finalizeShare, quotaFailure, quotasEnabled, reserveShareAttempt } from './quotas';

async function publishLimit(request: Request, env: WorkerEnv, budget: ShareBudgets): Promise<Response | null> {
  // On Cloudflare, CF-Connecting-IP is set by the platform. Do not persist raw IPs.
  const address = request.headers.get('CF-Connecting-IP') || 'unknown';
  const secret = reportSecret(env);
  if (!secret) return budgetResponse('SHARE_BUDGET_UNAVAILABLE');
  const hash = await publicationNetworkHash(secret, address, 'publish');
  for (const [key, max, period] of [
    ['publish:hour:' + hash, budget.networkHourly, 3600],
    ['publish:day:' + hash, budget.networkDaily, 86400],
  ] as const) {
    const result = await consumeRateLimit(env.DB, key, max, period);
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
// userId is supplied only by the authenticated router, never from form data.
export async function publishShare(request: Request, env: WorkerEnv, userId: string | null = null): Promise<Response> {
  // One privacy-safe outcome per POST, no raw address, token, artwork or account ID.
  try {
    const response = await publishShareInternal(request, env, userId);
    if (request.method === 'POST') {
      const body = !response.ok ? await response.clone().json().catch(() => null) as { code?: unknown } | null : null;
      const code = typeof body?.code === 'string' && /^[A-Z_]{1,64}$/.test(body.code) ? body.code : undefined;
      logInfo('share.publish_outcome', { status: response.status, code, anonymous: userId === null });
      await sampleShareOutcome(env, response.status, code);
    }
    return response;
  } catch (error) {
    logError('share.publish_outcome', error, { status: 500, anonymous: userId === null });
    if (request.method === 'POST') await sampleShareOutcome(env, 500);
    throw error;
  }
}

async function publishShareInternal(request: Request, env: WorkerEnv, userId: string | null): Promise<Response> {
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
  const requestedExpiry = form.get('expiry');
  const enforced = quotasEnabled(env);
  if (typeof id !== 'string' || !isShareId(id)
    || typeof deleteToken !== 'string' || !/^[a-f0-9]{64}$/.test(deleteToken)
    || (requestedExpiry !== null && !validExpiry(requestedExpiry))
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
  const expiry = requestedExpiry ?? existing?.expiry_policy ?? (enforced ? await defaultShareExpiry(env.DB, userId) : 'never');
  if (!validExpiry(expiry)) return jsonResponse({ code: 'INVALID_SHARE' }, 400);
  if (!existing) {
    if (enforced && userId === null && expiry !== '7d') {
      return jsonResponse({ error: 'Sign in for longer public shares.', code: 'SHARE_EXPIRY_NOT_ALLOWED' }, 403);
    }

  }

  const checkReservation = (row: ExistingShare): Response | null => {
    if (row.revoked_at) {
      return jsonResponse({ error: 'This publication was cancelled.', code: 'SHARE_CANCELLED' }, 409);
    }
    if (!isIdempotentReplay(row, deleteHash, fingerprint, expiry)) return shareConflict(row, deleteHash);
    if (row.expires_at && row.expires_at <= new Date().toISOString().replace('T', ' ').slice(0, 19)) return jsonResponse({ code: 'SHARE_EXPIRED' }, 410);
    // A published replay creates no storage and preserves legacy capabilities.
    if (row.published_at) return successfulPublication(request, id, deleteToken, 200);
    if (row.owner_user_id !== userId) return shareConflict(row, deleteHash);
    if (enforced && (row.share_policy_version !== 1 || (userId === null && expiry !== '7d'))) {
      return jsonResponse({ error: 'Cancel the old pending publication and start a new one.', code: 'SHARE_POLICY_CHANGED' }, 409);
    }
    return null;
  };
  const reservation = await findShareById(env.DB, id);
  if (reservation) {
    const response = checkReservation(reservation);
    if (response) return response;
  }
  // Published replays and existing revocations were handled above. The pause
  // never prevents a creator from recovering an already-published link.
  let budgets: ShareBudgets;
  try { budgets = readShareBudgets(env); } catch { return budgetResponse('SHARE_BUDGET_UNAVAILABLE'); }
  if (budgets.paused) return budgetResponse('SHARE_PUBLISH_PAUSED');
  const limited = await publishLimit(request, env, budgets);
  if (limited) return limited;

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
  const bytes = artworkBytes.byteLength + cardBytes.byteLength + (thumbnailBytes?.byteLength ?? 0);
  const candidate = { id, attempt, imageKey, cardKey, bytes, userId };
  if (!await reserveShareAttempt(env.DB, candidate, enforced, { title, author, deleteHash, fingerprint, expiry }, !reservation, budgets)) {
    const winner = await findShareById(env.DB, id);
    if (winner) {
      const response = checkReservation(winner);
      if (response) return response;
    }
    // Diagnostic only: the SQL admission already enforced both budgets.
    const rejection = budgetRejection(budgets, await readBudgetUsage(env.DB), userId === null, bytes);
    if (rejection) return budgetResponse(rejection);
    return (enforced ? await quotaFailure(env.DB, userId, id, bytes) : null)
      ?? jsonResponse({ code: 'PUBLISH_UNCERTAIN', error: 'Publication is already in progress. Retry later.' }, 409);
  }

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
    // No possible canonical commit remains at this point. Release logical
    // capacity independently of physical deletion, retaining cleanup debt.
    try {
      await env.DB.prepare('UPDATE shared_artwork_upload_attempts SET released_at = CURRENT_TIMESTAMP WHERE attempt_id = ?').bind(attempt).run();
    } catch (error) {
      logError('share.reservation_release_failed', error, { id, attempt });
    }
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

  // A failed or ambiguous finalization result is not proof that its R2
  // objects are unreferenced. Reconcile against the authoritative D1 keys
  // before deleting any attempt objects; canonical revocations use the
  // separate durable revocation cleanup path.
  const reconcileOwnUpload = async (winner: ExistingShare | null): Promise<void> => {
    if (winner?.image_key === imageKey || winner?.card_key === cardKey) {
      if (winner.published_at && winner.image_key === imageKey && winner.card_key === cardKey) {
        await forgetAttempt();
      }
      return;
    }
    await cleanOwnUpload();
  };

  try {
    await env.ARTWORKS.put(imageKey, artworkBytes, { httpMetadata: { contentType: artwork.type } });
    await env.ARTWORKS.put(cardKey, cardBytes, { httpMetadata: { contentType: 'image/jpeg' } });
    let thumbnailReady = 0;
    let actualBytes: number | null = artworkBytes.byteLength + cardBytes.byteLength;
    if (thumbnailBytes) {
      try {
        await env.ARTWORKS.put(thumbnailKey(cardKey), thumbnailBytes, { httpMetadata: { contentType: 'image/jpeg' } });
        thumbnailReady = 1;
        actualBytes += thumbnailBytes.byteLength;
      } catch (error) {
        // Optional derivative failure must not invalidate the required snapshot.
        // Even an ambiguous PUT retains its deterministic cleanup key.
        logError('share.thumbnail_upload_failed', error, { id, attempt });
        try {
          const object = await env.ARTWORKS.head(thumbnailKey(cardKey));
          actualBytes += object?.size ?? 0;
        } catch (measurementError) {
          // A failed optional PUT can still have written data. During the
          // transition preserve the old success semantics but mark size unknown.
          // Strict publications cannot finalize with unmeasured bytes.
          if (enforced || budgets.storageBytes !== null) throw measurementError;
          actualBytes = null;
        }
      }
    }
    finalizationAttempted = true;
    const finalized = await finalizeShare(env.DB, candidate, artwork.type, thumbnailReady, actualBytes, deleteHash, fingerprint, enforced);
    if (finalized) {
      await forgetAttempt();
      return successfulPublication(request, id, deleteToken, 201);
    }
    const winner = await findShareById(env.DB, id);
    await reconcileOwnUpload(winner);
    if (winner?.revoked_at) {
      return jsonResponse({ error: 'This publication was cancelled.', code: 'SHARE_CANCELLED' }, 409);
    }
    if (winner?.published_at && isIdempotentReplay(winner, deleteHash, fingerprint, expiry)) {
      return successfulPublication(request, id, deleteToken, 200);
    }
    return (enforced ? await quotaFailure(env.DB, userId, id, actualBytes ?? bytes) : null)
      ?? jsonResponse({ error: 'Could not finalize artwork.', code: 'PUBLISH_UNCERTAIN' }, 502);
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

    // If a D1 UPDATE may have committed but cannot be checked, do not delete
    // an image that might have become the canonical snapshot.
    if (!finalizationAttempted || didCheckDatabase) await reconcileOwnUpload(winner);
    if (isAccountClosingError(error)) return accountClosingResponse();
    if (winner?.revoked_at) {
      return jsonResponse({ error: 'This publication was cancelled.', code: 'SHARE_CANCELLED' }, 409);
    }
    if (winner?.published_at && isIdempotentReplay(winner, deleteHash, fingerprint, expiry)) {
      return successfulPublication(request, id, deleteToken, 200);
    }
    return jsonResponse({ error: 'Could not confirm artwork publication.', code: 'PUBLISH_UNCERTAIN' }, 502);
  }
}
