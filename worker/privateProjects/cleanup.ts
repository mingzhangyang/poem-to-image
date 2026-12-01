import { PROJECT_ID } from '../../src/cloudProjectBundle';
import { SNAPSHOT_PREFIX, snapshotKey } from './store';
import { logError, logInfo } from '../observability';

const CLEANUP_BATCH = 20;
const SCAN_BATCH = 50;

export async function cleanupProjectGarbage(db: D1Database, bucket: R2Bucket, userId?: string): Promise<number> {
  const query = "SELECT id FROM private_project_objects o WHERE state = 'garbage'"
    + " AND NOT EXISTS (SELECT 1 FROM private_projects p WHERE p.snapshot_id = o.id)"
    + (userId === undefined ? '' : ' AND user_id = ?') + ' ORDER BY created_at, id LIMIT ?';
  const rows = await db.prepare(query).bind(...(userId === undefined ? [CLEANUP_BATCH] : [userId, CLEANUP_BATCH])).all<{ id: string }>();
  if (!rows.results.length) return 0;
  // Garbage is terminal; these unique keys are never reused. Delete R2 first.
  // A failed/ambiguous R2 delete keeps its D1 debt row for a safe retry.
  // A timed-out put can still arrive after successful deletion and row removal;
  // that orphan is outside tracked quota until the bucket sweep reclaims it.
  await bucket.delete(rows.results.map(row => snapshotKey(row.id)));
  await db.batch(rows.results.map(row => db.prepare(
    "DELETE FROM private_project_objects WHERE id = ? AND state = 'garbage' AND NOT EXISTS (SELECT 1 FROM private_projects WHERE snapshot_id = ?)",
  ).bind(row.id, row.id)));
  return rows.results.length;
}

/** Reclaim late/untracked uploads even after a reservation timed out and its
 * garbage row was removed. Only old, server-shaped keys not referenced by
 * either table may be removed; a new reservation always precedes its put.
 */
export async function sweepUntrackedProjectObjects(db: D1Database, bucket: R2Bucket, now = Date.now()): Promise<number> {
  const cursor = await db.prepare('SELECT last_key FROM private_project_gc_state WHERE id = 1').first<{ last_key: string }>();
  const page = await bucket.list({ prefix: SNAPSHOT_PREFIX, startAfter: cursor?.last_key || undefined, limit: SCAN_BATCH });
  const old = page.objects.filter(obj => obj.uploaded.getTime() <= now - 2 * 60 * 60 * 1000
    && PROJECT_ID.test(obj.key.slice(SNAPSHOT_PREFIX.length)));
  let removed = 0;
  if (old.length) {
    const ids = old.map(obj => obj.key.slice(SNAPSHOT_PREFIX.length));
    const params = ids.map(() => '?').join(',');
    const tracked = await db.prepare('SELECT id FROM private_project_objects WHERE id IN (' + params + ')'
      + ' UNION SELECT snapshot_id AS id FROM private_projects WHERE snapshot_id IN (' + params + ')')
      .bind(...ids, ...ids).all<{ id: string }>();
    const known = new Set(tracked.results.map(row => row.id));
    const orphans = old.filter(obj => !known.has(obj.key.slice(SNAPSHOT_PREFIX.length)));
    if (orphans.length) {
      await bucket.delete(orphans.map(obj => obj.key));
      removed = orphans.length;
      // Aggregate only: do not log keys or user data.
      logInfo('ops.private_project_orphans_reclaimed', {
        count: removed, bytes: orphans.reduce((sum, obj) => sum + obj.size, 0),
      });
    }
  }
  const last = page.truncated ? page.objects.at(-1)?.key ?? '' : '';
  await db.prepare('INSERT INTO private_project_gc_state (id, last_key) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET last_key = excluded.last_key')
    .bind(last).run();
  return removed;
}

export async function maintainPrivateProjects(db: D1Database, bucket: R2Bucket): Promise<number> {
  await db.prepare("UPDATE private_project_objects SET state = 'garbage', title = '', asset_index = '{}', digest = ''"
    + " WHERE state = 'pending' AND created_at <= datetime('now', '-1 hour')"
    + ' AND NOT EXISTS (SELECT 1 FROM private_projects WHERE snapshot_id = private_project_objects.id)').run();
  // A failed garbage delete must not prevent the orphan scan or other domains.
  let count = 0;
  try {
    count = await cleanupProjectGarbage(db, bucket);
  } catch (error) {
    logError('ops.private_project_garbage_failed', error);
  }
  return count + await sweepUntrackedProjectObjects(db, bucket);
}
