import type { WorkerEnv } from '../env';
import { logError } from '../observability';
import { available } from './common';
import type { ShareRecord } from './records';

// Derived from the already durably tracked, unique card key. This keeps
// thumbnail uploads, orphan attempts and revocation in the same lifecycle.
// D1 tracks confirmed availability separately from the deterministic cleanup key.
export function thumbnailKey(cardKey: string): string {
  return cardKey + '.thumb.jpg';
}

export async function deleteShareObjects(bucket: R2Bucket, imageKey: string, cardKey: string): Promise<void> {
  await Promise.all([
    bucket.delete(imageKey), bucket.delete(cardKey), bucket.delete(thumbnailKey(cardKey)),
  ]);
}

/**
 * Delete the R2 objects of a share that is already revoked in D1. A failed
 * delete leaves `assets_deleted_at` NULL for the hourly maintenance retry.
 */
export async function deleteRevokedShareAssets(
  env: WorkerEnv,
  row: { id: string; image_key: string | null; card_key: string | null },
): Promise<void> {
  if (row.image_key && row.card_key) {
    try {
      await deleteShareObjects(env.ARTWORKS, row.image_key, row.card_key);
      await env.DB.prepare(
        'UPDATE shared_artworks SET assets_deleted_at = CURRENT_TIMESTAMP WHERE id = ?',
      ).bind(row.id).run();
    } catch (error) {
      logError('share.cleanup_failed', error, { id: row.id });
      // The scheduled maintenance task retries failed object deletion.
    }
  } else {
    await env.DB.prepare(
      'UPDATE shared_artworks SET assets_deleted_at = CURRENT_TIMESTAMP WHERE id = ?',
    ).bind(row.id).run();
  }
}

/** Retry failed R2 cleanup from earlier revocations in small bounded cron batches. */
export async function pruneRevokedShareAssets(env: WorkerEnv, maxBatch = 25): Promise<number> {
  if (!available(env)) return 0;
  const pending = await env.DB.prepare(
    `SELECT id, image_key, card_key FROM shared_artworks
     WHERE revoked_at IS NOT NULL AND assets_deleted_at IS NULL
     ORDER BY revoked_at LIMIT ?`,
  ).bind(maxBatch).all<Pick<ShareRecord, 'id' | 'image_key' | 'card_key'>>();
  let removed = 0;
  for (const row of pending.results) {
    try {
      await deleteShareObjects(env.ARTWORKS, row.image_key, row.card_key);
      await env.DB.prepare('UPDATE shared_artworks SET assets_deleted_at = CURRENT_TIMESTAMP WHERE id = ?')
        .bind(row.id).run();
      removed++;
    } catch (error) {
      logError('share.cleanup_retry_failed', error, { id: row.id });
    }
  }
  return removed;
}

interface UploadAttemptRecord {
  attempt_id: string;
  share_id: string;
  image_key: string;
  card_key: string;
}

/**
 * Reconcile R2 upload-attempt records that survived a failed cleanup or
 * interrupted request. One-hour grace period exceeds a normal Worker request
 * lifetime, so an active upload is never removed while finalizing.
 *
 * D1 remains authoritative: a record pointing to a canonical image is simply
 * discarded, while an unreferenced record's objects are deleted and the record
 * retained for retry if either R2 deletion fails.
 */
export async function pruneOrphanedShareAttempts(env: WorkerEnv, maxBatch = 25): Promise<number> {
  if (!available(env)) return 0;
  const pending = await env.DB.prepare(
    `SELECT attempt_id, share_id, image_key, card_key
     FROM shared_artwork_upload_attempts
     WHERE created_at < datetime('now', '-60 minutes')
     ORDER BY created_at LIMIT ?`,
  ).bind(maxBatch).all<UploadAttemptRecord>();
  let removed = 0;
  for (const attempt of pending.results) {
    try {
      const current = await env.DB.prepare(
        'SELECT image_key, card_key FROM shared_artworks WHERE id = ?',
      ).bind(attempt.share_id).first<{ image_key: string | null; card_key: string | null }>();
      if (current?.image_key !== attempt.image_key && current?.card_key !== attempt.card_key) {
        await deleteShareObjects(env.ARTWORKS, attempt.image_key, attempt.card_key);
      }
      await env.DB.prepare(
        'DELETE FROM shared_artwork_upload_attempts WHERE attempt_id = ?',
      ).bind(attempt.attempt_id).run();
      removed++;
    } catch (error) {
      logError('share.orphan_cleanup_retry_failed', error, {
        id: attempt.share_id, attempt: attempt.attempt_id,
      });
    }
  }
  return removed;
}
