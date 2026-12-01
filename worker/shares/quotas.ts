import { CREATOR_EXPIRY_SQL } from '../db/creatorEntitlements';
import type { WorkerEnv } from '../env';
import { jsonResponse, methodNotAllowed } from '../http';
import type { ShareExpiry } from './common';
import { budgetAdmission, type ShareBudgets } from './budgets';

export const FREE_SHARE_LIMIT = 10;
export const CREATOR_SHARE_LIMIT = 100;
export const FREE_SHARE_BYTES = 25_000_000;
export const CREATOR_SHARE_BYTES = 250_000_000;

export function quotasEnabled(env: WorkerEnv): boolean {
  return env.SHARE_QUOTAS_ENABLED === 'true';
}

// A live published snapshot consumes one slot. An unpublished share consumes
// a slot only while it has an active attempt. Released/expired/losing attempts
// remain durable cleanup debt, not logical account usage. All byte values come
// from server-observed upload buffers or R2 HEAD; unknown is fail-closed.
const LIVE = "revoked_at IS NULL AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)";
const ACTIVE = "released_at IS NULL AND created_at > datetime('now', '-60 minutes')";

// ?1 = verified account; ?2 = candidate to exclude from current usage. Both
// reserve and finalize/claim add the candidate back inside the same D1 write.
const CTES = `
WITH limits AS (
  SELECT CASE WHEN expires_at > CURRENT_TIMESTAMP THEN 'creator' ELSE 'free' END AS tier,
    CASE WHEN expires_at > CURRENT_TIMESTAMP THEN ${CREATOR_SHARE_LIMIT} ELSE ${FREE_SHARE_LIMIT} END AS countLimit,
    CASE WHEN expires_at > CURRENT_TIMESTAMP THEN ${CREATOR_SHARE_BYTES} ELSE ${FREE_SHARE_BYTES} END AS byteLimit
  FROM (${CREATOR_EXPIRY_SQL.replace('?', '?1')})
), live AS (
  SELECT * FROM shared_artworks WHERE owner_user_id = ?1 AND ${LIVE}
    AND (?2 IS NULL OR id <> ?2)
), pending AS (
  SELECT a.* FROM shared_artwork_upload_attempts a JOIN live s ON s.id = a.share_id
  WHERE s.published_at IS NULL AND a.${ACTIVE.replace('created_at', 'a.created_at')}
), usage AS (
  SELECT
    (SELECT COUNT(*) FROM live WHERE published_at IS NOT NULL) AS shareCount,
    (SELECT COALESCE(SUM(storage_bytes), 0) FROM live WHERE published_at IS NOT NULL) AS usedBytes,
    (SELECT COUNT(*) FROM live WHERE published_at IS NOT NULL AND storage_bytes IS NULL) AS unknownShareCount,
    (SELECT COUNT(DISTINCT share_id) FROM pending) AS reservedCount,
    (SELECT COALESCE(SUM(reserved_bytes), 0) FROM pending) AS reservedBytes,
    (SELECT COUNT(*) FROM pending WHERE reserved_bytes IS NULL) AS unknownAttemptCount
)`;

function fits(bytes: string): string {
  return `usage.unknownShareCount = 0 AND usage.unknownAttemptCount = 0
    AND usage.shareCount + usage.reservedCount < limits.countLimit
    AND usage.usedBytes + usage.reservedBytes + ${bytes} <= limits.byteLimit`;
}

interface AccountUsage {
  tier: 'free' | 'creator';
  countLimit: number; byteLimit: number;
  shareCount: number; usedBytes: number; unknownShareCount: number;
  reservedCount: number; reservedBytes: number; unknownAttemptCount: number;
}

async function usage(db: D1Database, userId: string, exclude: string | null = null): Promise<AccountUsage> {
  const row = await db.prepare(`${CTES} SELECT limits.*, usage.* FROM limits, usage`)
    .bind(userId, exclude).first<AccountUsage>();
  if (!row) throw new Error('Public share usage unavailable.');
  return row;
}

export async function defaultShareExpiry(db: D1Database, userId: string | null): Promise<ShareExpiry> {
  return userId === null ? '7d' : (await usage(db, userId)).tier === 'creator' ? 'never' : '30d';
}

export async function shareEntitlements(request: Request, env: WorkerEnv, userId: string | null): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed(['GET']);
  if (!env.DB || !env.ARTWORKS) return jsonResponse({ code: 'SHARE_STORAGE_UNAVAILABLE' }, 503);
  const enforced = quotasEnabled(env);
  if (userId === null) return jsonResponse({
    enforced, tier: 'anonymous', allowedExpiries: ['7d'], defaultExpiry: '7d',
    countLimit: null, byteLimit: null, galleryEligible: false,
  });
  const account = await usage(env.DB, userId);
  // Cleanup bytes are tracked upper bounds until physical deletion succeeds,
  // not included in logical capacity. Do not count a stale canonical attempt twice.
  const cleanup = await env.DB.prepare(`
    WITH debt AS (
      SELECT storage_bytes AS bytes FROM shared_artworks WHERE owner_user_id = ?1
        AND published_at IS NOT NULL AND assets_deleted_at IS NULL AND NOT (${LIVE})
      UNION ALL
      SELECT a.reserved_bytes FROM shared_artwork_upload_attempts a JOIN shared_artworks s ON s.id = a.share_id
        WHERE s.owner_user_id = ?1 AND (s.image_key IS NULL OR s.image_key <> a.image_key)
        AND (s.published_at IS NOT NULL OR s.revoked_at IS NOT NULL
          OR (s.expires_at IS NOT NULL AND s.expires_at <= CURRENT_TIMESTAMP)
          OR a.released_at IS NOT NULL OR a.created_at <= datetime('now', '-60 minutes'))
    )
    SELECT COALESCE(SUM(bytes), 0) AS cleanupBytes, COUNT(*) - COUNT(bytes) AS unknownCleanupCount FROM debt
  `).bind(userId).first<{ cleanupBytes: number; unknownCleanupCount: number }>();
  return jsonResponse({
    enforced, ...account, ...cleanup, allowedExpiries: ['7d', '30d', 'never'],
    defaultExpiry: account.tier === 'creator' ? 'never' : '30d', galleryEligible: true,
  });
}

export async function quotaFailure(db: D1Database, userId: string | null, id: string, bytes: number): Promise<Response | null> {
  if (userId === null) return null;
  const account = await usage(db, userId, id);
  if (account.unknownShareCount || account.unknownAttemptCount) {
    return jsonResponse({ code: 'SHARE_USAGE_PENDING', error: 'Existing share storage is being measured. Try again later.' }, 409);
  }
  if (account.shareCount + account.reservedCount >= account.countLimit
      || account.usedBytes + account.reservedBytes + bytes > account.byteLimit) {
    return jsonResponse({ code: 'SHARE_QUOTA_EXCEEDED', error: 'Public share quota exceeded.' }, 409);
  }
  return null;
}

interface Attempt {
  id: string; attempt: string; imageKey: string; cardKey: string; bytes: number; userId: string | null;
}

interface ShareIdentity {
  title: string; author: string; deleteHash: string; fingerprint: string; expiry: ShareExpiry;
}

export async function reserveShareAttempt(db: D1Database, a: Attempt, enforced: boolean,
    identity: ShareIdentity, createNew: boolean, budgets: ShareBudgets): Promise<boolean> {
  // Both rollout paths share the same atomic site gate. Only strict account
  // policy excludes concurrent attempts for an existing matching ID.
  const gate = budgetAdmission(budgets);
  const admission = db.prepare(`
    ${CTES}
    INSERT INTO shared_artwork_upload_attempts (attempt_id, share_id, image_key, card_key, reserved_bytes, anonymous_upload)
    SELECT ?3, ?2, ?4, ?5, ?6, CASE WHEN ?1 IS NULL THEN 1 ELSE 0 END
    WHERE (
      EXISTS (SELECT 1 FROM shared_artworks s WHERE s.id = ?2 AND s.owner_user_id IS ?1
        AND (?11 = 0 OR s.share_policy_version = 1) AND s.delete_token_hash = ?7 AND s.content_fingerprint = ?8
        AND s.expiry_policy = ?9 AND s.published_at IS NULL AND s.revoked_at IS NULL
        AND (s.expires_at IS NULL OR s.expires_at > CURRENT_TIMESTAMP))
      OR (?10 = 1 AND NOT EXISTS (SELECT 1 FROM shared_artworks WHERE id = ?2))
    )
      AND (?11 = 0 OR (?1 IS NOT NULL OR ?9 = '7d'))
      AND (?11 = 0 OR NOT EXISTS (SELECT 1 FROM shared_artwork_upload_attempts WHERE share_id = ?2 AND ${ACTIVE}))
      AND (?11 = 0 OR ?1 IS NULL OR EXISTS (SELECT 1 FROM limits, usage WHERE ${fits('?6')}))
      ${gate.sql}
    RETURNING attempt_id
  `).bind(a.userId, a.id, a.attempt, a.imageKey, a.cardKey, a.bytes,
    identity.deleteHash, identity.fingerprint, identity.expiry, createNew ? 1 : 0, enforced ? 1 : 0, ...gate.bindings);
  // D1 meta.changes can include trigger writes to both budget ledgers.
  // Only the row returned by the guarded INSERT proves admission.
  if (!createNew) return (await admission.first<{ attempt_id: string }>())?.attempt_id === a.attempt;

  // D1 batch is one transaction: admit the attempt first, then create the ID
  // only for that admitted attempt. The attempts table has no share foreign
  // key. Do not re-evaluate quota in the second statement (the tier could
  // expire between statements). Existing IDs, including DELETE tombstones,
  // are never overwritten; the first statement checks the full identity.
  const create = db.prepare(`
    INSERT INTO shared_artworks
      (id, title, author, delete_token_hash, content_fingerprint, expiry_policy, expires_at, owner_user_id, share_policy_version)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6,
      CASE ?6 WHEN '7d' THEN datetime('now', '+7 days') WHEN '30d' THEN datetime('now', '+30 days') ELSE NULL END,
      ?7, ?9
    WHERE EXISTS (SELECT 1 FROM shared_artwork_upload_attempts WHERE attempt_id = ?8 AND share_id = ?1)
    ON CONFLICT(id) DO NOTHING
  `).bind(a.id, identity.title, identity.author, identity.deleteHash, identity.fingerprint,
    identity.expiry, a.userId, a.attempt, enforced ? 1 : 0);
  const [result] = await db.batch<{ attempt_id: string }>([admission, create]);
  return result.results[0]?.attempt_id === a.attempt;
}

export async function finalizeShare(db: D1Database, a: Attempt, imageType: string, thumbnailReady: number,
    actualBytes: number | null, deleteHash: string, fingerprint: string, enforced: boolean): Promise<boolean> {
  // Recheck tier at commit, including expiry between reservation and R2 PUT.
  // The same single-row update selects the canonical immutable snapshot.
  const result = await db.prepare(`
    ${CTES}
    UPDATE shared_artworks
    SET image_key = ?4, image_type = ?7, card_key = ?5, thumbnail_ready = ?8,
        storage_bytes = ?6, published_at = CURRENT_TIMESTAMP
    WHERE id = ?2 AND published_at IS NULL AND revoked_at IS NULL
      AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
      AND owner_user_id IS ?1 AND delete_token_hash = ?9 AND content_fingerprint = ?10
      AND EXISTS (SELECT 1 FROM shared_artwork_upload_attempts WHERE attempt_id = ?3 AND share_id = ?2
        AND ${ACTIVE} AND (?11 = 0 OR (reserved_bytes IS NOT NULL AND ?6 <= reserved_bytes)))
      AND (?11 = 0 OR (share_policy_version = 1 AND ?6 IS NOT NULL
        AND (?1 IS NULL OR EXISTS (SELECT 1 FROM limits, usage WHERE ${fits('?6')}))))
    RETURNING id
  `).bind(a.userId, a.id, a.attempt, a.imageKey, a.cardKey, actualBytes, imageType, thumbnailReady,
    deleteHash, fingerprint, enforced ? 1 : 0).first<{ id: string }>();
  // Trigger writes are accounting side effects, not additional canonical rows.
  return result?.id === a.id;
}

export function quotaClaimStatement(db: D1Database, userId: string, id: string, hash: string): D1PreparedStatement {
  // Existing ownership stays idempotent even over quota. New claims must have
  // measured bytes and fit the same atomic limit as new publication.
  return db.prepare(`
    ${CTES}
    UPDATE shared_artworks SET owner_user_id = ?1
    WHERE id = ?2 AND delete_token_hash = ?3 AND published_at IS NOT NULL AND revoked_at IS NULL
      AND (owner_user_id = ?1 OR (owner_user_id IS NULL
        AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
        AND storage_bytes IS NOT NULL
        AND EXISTS (SELECT 1 FROM limits, usage WHERE ${fits('shared_artworks.storage_bytes')})))
    RETURNING id
  `).bind(userId, id, hash);
}
