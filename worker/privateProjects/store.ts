import { CREATOR_EXPIRY_SQL } from '../db/creatorEntitlements';
import type { ProjectAssetRange } from '../../src/cloudProjectBundle';

export const FREE_PROJECT_LIMIT = 5;
export const CREATOR_PROJECT_LIMIT = 50;
export const FREE_PROJECT_BYTES = 50_000_000;
export const CREATOR_PROJECT_BYTES = 500_000_000;
export const SNAPSHOT_PREFIX = 'snapshots/';
export const snapshotKey = (id: string) => SNAPSHOT_PREFIX + id;

export interface ProjectRow {
  id: string;
  revision: number;
  title: string;
  byte_size: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  snapshot_id: string | null;
  digest: string | null;
  asset_index: string | null;
}

export interface ProjectCandidate {
  userId: string;
  projectId: string;
  baseRevision: number;
  byteSize: number;
  objectId: string;
  title: string;
  digest: string;
  assetIndex: Record<string, ProjectAssetRange>;
}

const PROJECT_COLUMNS = 'p.*, o.digest, o.asset_index';
const HEAD_JOIN = 'FROM private_projects p LEFT JOIN private_project_objects o ON o.id = p.snapshot_id AND o.user_id = p.user_id AND o.project_id = p.id AND o.state = \'current\'';

export function projectMetadata(row: ProjectRow) {
  return {
    id: row.id, title: row.title, revision: row.revision, byteSize: row.byte_size,
    createdAt: row.created_at.replace(' ', 'T') + 'Z',
    updatedAt: row.updated_at.replace(' ', 'T') + 'Z',
    hasThumbnail: row.asset_index !== null && Object.hasOwn(JSON.parse(row.asset_index) as object, 'thumbnail'),
  };
}

export async function getProject(db: D1Database, userId: string, projectId: string) {
  return db.prepare('SELECT ' + PROJECT_COLUMNS + ' ' + HEAD_JOIN + ' WHERE p.user_id = ? AND p.id = ?')
    .bind(userId, projectId).first<ProjectRow>();
}

export async function listProjects(db: D1Database, userId: string) {
  const result = await db.prepare('SELECT ' + PROJECT_COLUMNS + ' ' + HEAD_JOIN
    + ' WHERE p.user_id = ? AND p.deleted_at IS NULL ORDER BY p.updated_at DESC, p.id DESC')
    .bind(userId).all<ProjectRow>();
  return result.results.map(projectMetadata);
}

// ?1 is the verified owner throughout. Reuse the R1 entitlement calculation
// inside the write itself, not a potentially stale application-side tier.
const LIMITS = String.raw`
  SELECT CASE WHEN expires_at > CURRENT_TIMESTAMP THEN 'creator' ELSE 'free' END AS tier,
    CASE WHEN expires_at > CURRENT_TIMESTAMP THEN ${CREATOR_PROJECT_LIMIT} ELSE ${FREE_PROJECT_LIMIT} END AS project_limit,
    CASE WHEN expires_at > CURRENT_TIMESTAMP THEN ${CREATOR_PROJECT_BYTES} ELSE ${FREE_PROJECT_BYTES} END AS byte_limit
  FROM (${CREATOR_EXPIRY_SQL.replace('?', '?1')})
`;
const USAGE = "SELECT COUNT(*) AS n, COALESCE(SUM(byte_size), 0) AS used FROM private_projects WHERE user_id = ?1 AND deleted_at IS NULL";
const SAVE_CTES = String.raw`
  WITH limits AS (${LIMITS}), usage AS (${USAGE}),
    target AS (SELECT revision, byte_size, deleted_at FROM private_projects WHERE user_id = ?1 AND id = ?2)
`;
// A downgrade cannot add a new project or expand storage. Equal/smaller
// replacements remain allowed even if existing usage is above the free cap.
const SAVE_ALLOWED = String.raw`
  ((?3 = 0 AND NOT EXISTS (SELECT 1 FROM target) AND usage.n < limits.project_limit
      AND usage.used + ?4 <= limits.byte_limit)
    OR (?3 > 0 AND EXISTS (SELECT 1 FROM target WHERE revision = ?3 AND deleted_at IS NULL
      AND (?4 <= byte_size OR (usage.n <= limits.project_limit AND usage.used - byte_size + ?4 <= limits.byte_limit)))))
`;

const USAGE_FIELDS = String.raw`
    limits.tier, limits.project_limit AS projectLimit, limits.byte_limit AS byteLimit,
    usage.n AS projectCount, usage.used AS usedBytes,
    (SELECT COALESCE(SUM(byte_size), 0) FROM private_project_objects WHERE user_id = ?1 AND state = 'pending') AS reservedBytes,
    (SELECT COALESCE(SUM(byte_size), 0) FROM private_project_objects WHERE user_id = ?1 AND state = 'garbage') AS cleanupBytes
`;

interface ProjectUsage {
  tier: 'free' | 'creator'; projectLimit: number; byteLimit: number; projectCount: number;
  usedBytes: number; reservedBytes: number; cleanupBytes: number;
}

export async function getProjectUsage(db: D1Database, userId: string) {
  const row = await db.prepare(String.raw`
    WITH limits AS (${LIMITS}), usage AS (${USAGE})
    SELECT ${USAGE_FIELDS} FROM limits, usage
  `).bind(userId).first<ProjectUsage>();
  if (!row) throw new Error('Private project usage unavailable.');
  return row;
}

/** Diagnose a rejected reservation using one fresh D1 read. The same quota
 * predicate governs reserve and commit, including non-growing replacements.
 * This observation is not a reservation; a later retry still needs the CAS.
 */
export async function getReservationStatus(db: D1Database, c: ProjectCandidate) {
  const row = await db.prepare(String.raw`
    ${SAVE_CTES}
    SELECT ${USAGE_FIELDS},
      ((?3 = 0 AND NOT EXISTS (SELECT 1 FROM target)) OR
        (?3 > 0 AND EXISTS (SELECT 1 FROM target WHERE revision = ?3 AND deleted_at IS NULL))) AS revisionMatches,
      ${SAVE_ALLOWED} AS saveAllowed
    FROM limits, usage
  `).bind(c.userId, c.projectId, c.baseRevision, c.byteSize)
    .first<ProjectUsage & { revisionMatches: number; saveAllowed: number }>();
  if (!row) throw new Error('Private project reservation status unavailable.');
  const { revisionMatches, saveAllowed, ...usage } = row;
  return { revisionMatches: revisionMatches === 1, saveAllowed: saveAllowed === 1, usage };
}

export async function reserveSnapshot(db: D1Database, c: ProjectCandidate): Promise<boolean> {
  // Admit one pending upload per account only when tracked garbage is clear.
  // This limits tracked copy-on-write overhead, not physical R2 bytes from
  // late writes after their debt rows were removed (see reconciliation).
  const result = await db.prepare(String.raw`
    ${SAVE_CTES}
    INSERT INTO private_project_objects (id, user_id, project_id, base_revision, byte_size, title, digest, asset_index, state)
    SELECT ?5, ?1, ?2, ?3, ?4, ?6, ?7, ?8, 'pending' FROM limits, usage
    WHERE ${SAVE_ALLOWED}
      AND NOT EXISTS (SELECT 1 FROM private_project_objects WHERE user_id = ?1 AND state IN ('pending', 'garbage'))
  `).bind(c.userId, c.projectId, c.baseRevision, c.byteSize, c.objectId, c.title, c.digest, JSON.stringify(c.assetIndex)).run();
  return result.meta.changes === 1;
}

export async function commitSnapshot(db: D1Database, c: ProjectCandidate): Promise<boolean> {
  // D1 batch is atomic: the old pointer remains readable until the new R2
  // object has been confirmed. Re-evaluate the tier and CAS at commit time.
  const results = await db.batch([
    db.prepare(String.raw`
      ${SAVE_CTES}
      INSERT INTO private_projects (user_id, id, revision, snapshot_id, title, byte_size)
      SELECT ?1, ?2, ?3 + 1, o.id, o.title, o.byte_size
      FROM limits, usage, private_project_objects o
      WHERE ${SAVE_ALLOWED} AND o.id = ?5 AND o.user_id = ?1 AND o.project_id = ?2
        AND o.base_revision = ?3 AND o.byte_size = ?4 AND o.state = 'pending'
        AND o.created_at > datetime('now', '-1 hour')
      ON CONFLICT(user_id, id) DO UPDATE SET
        revision = excluded.revision, snapshot_id = excluded.snapshot_id,
        title = excluded.title, byte_size = excluded.byte_size, updated_at = CURRENT_TIMESTAMP
      WHERE private_projects.deleted_at IS NULL AND private_projects.revision = excluded.revision - 1
    `).bind(c.userId, c.projectId, c.baseRevision, c.byteSize, c.objectId),
    db.prepare(String.raw`
      UPDATE private_project_objects SET state = 'garbage', title = '', asset_index = '{}', digest = ''
      WHERE user_id = ? AND project_id = ? AND state = 'current' AND id <> ?
        AND EXISTS (SELECT 1 FROM private_projects WHERE user_id = ? AND id = ? AND snapshot_id = ? AND deleted_at IS NULL)
    `).bind(c.userId, c.projectId, c.objectId, c.userId, c.projectId, c.objectId),
    db.prepare(String.raw`
      UPDATE private_project_objects SET state = 'current'
      WHERE id = ? AND user_id = ? AND project_id = ? AND state = 'pending'
        AND EXISTS (SELECT 1 FROM private_projects WHERE user_id = ? AND id = ? AND snapshot_id = ? AND deleted_at IS NULL)
    `).bind(c.objectId, c.userId, c.projectId, c.userId, c.projectId, c.objectId),
  ]);
  return results[0].meta.changes === 1 && results[2].meta.changes === 1;
}

export async function abandonSnapshot(db: D1Database, objectId: string): Promise<void> {
  // An ambiguous successful D1 commit must not cause the canonical object
  // to be deleted. Never retire a current or referenced snapshot.
  await db.prepare(String.raw`
    UPDATE private_project_objects SET state = 'garbage', title = '', asset_index = '{}', digest = ''
    WHERE id = ? AND state = 'pending'
      AND NOT EXISTS (SELECT 1 FROM private_projects WHERE snapshot_id = ?)
  `).bind(objectId, objectId).run();
}

export async function deleteProject(db: D1Database, userId: string, projectId: string, revision: number): Promise<boolean> {
  const results = await db.batch([
    db.prepare(String.raw`
      UPDATE private_projects SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP,
        snapshot_id = NULL, title = '', byte_size = 0
      WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM private_project_objects WHERE user_id = ? AND project_id = ? AND state = 'pending')
    `).bind(userId, projectId, revision, userId, projectId),
    db.prepare(String.raw`
      UPDATE private_project_objects SET state = 'garbage', title = '', asset_index = '{}', digest = ''
      WHERE user_id = ? AND project_id = ? AND state = 'current'
        AND EXISTS (SELECT 1 FROM private_projects WHERE user_id = ? AND id = ? AND deleted_at IS NOT NULL)
    `).bind(userId, projectId, userId, projectId),
  ]);
  return results[0].meta.changes === 1;
}
