import { CREATOR_EXPIRY_SQL, CREATOR_PRIVATE_BYTES_SQL } from '../db/creatorEntitlements';
import { FREE_PRIVATE_STORAGE_BYTES } from '../../src/creatorStorage';
import type { ProjectAssetRange } from '../../src/cloudProjectBundle';
import { privateBudgetAdmission, readPrivateBudgets, type PrivateBudgets } from './budgets';

export const FREE_PROJECT_LIMIT = 5;
export const CREATOR_PROJECT_LIMIT = 50;
export const FREE_PROJECT_BYTES = FREE_PRIVATE_STORAGE_BYTES;
// Creator storage depends on the purchased package: see src/creatorStorage.ts.
export const FREE_VERSION_LIMIT = 1;
export const CREATOR_VERSION_LIMIT = 5;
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
  restored_from_revision: number | null;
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
  sourceRevision?: number;
}

const PROJECT_COLUMNS = 'p.*, o.digest, o.asset_index, o.restored_from_revision';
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

interface VersionRow extends ProjectRow {
  is_current: number;
}

const VERSION_SELECT = "SELECT p.id, o.base_revision + 1 AS revision, o.title, o.byte_size, "
  + "p.created_at, o.created_at AS updated_at, p.deleted_at, o.id AS snapshot_id, o.digest, o.asset_index, o.restored_from_revision, "
  + "(o.state = 'current') AS is_current FROM private_projects p JOIN private_project_objects o "
  + "ON o.user_id = p.user_id AND o.project_id = p.id "
  + "WHERE p.user_id = ? AND p.id = ? AND p.deleted_at IS NULL AND o.state IN ('current', 'history')";

export async function getProjectVersion(db: D1Database, userId: string, projectId: string, revision: number) {
  return db.prepare(VERSION_SELECT + ' AND o.base_revision = ? - 1')
    .bind(userId, projectId, revision).first<VersionRow>();
}

export async function listProjectVersions(db: D1Database, userId: string, projectId: string) {
  const rows = await db.prepare(VERSION_SELECT + ' ORDER BY o.base_revision DESC')
    .bind(userId, projectId).all<VersionRow>();
  return rows.results.map(row => ({
    ...projectMetadata(row), isCurrent: row.is_current === 1,
  }));
}

// ?1 is the verified owner throughout. Reuse the R1 entitlement calculation
// inside the write itself, not a potentially stale application-side tier.
const LIMITS = String.raw`
  SELECT CASE WHEN expires_at > CURRENT_TIMESTAMP THEN 'creator' ELSE 'free' END AS tier,
    CASE WHEN expires_at > CURRENT_TIMESTAMP THEN ${CREATOR_PROJECT_LIMIT} ELSE ${FREE_PROJECT_LIMIT} END AS project_limit,
    CASE WHEN expires_at > CURRENT_TIMESTAMP THEN COALESCE(private_bytes, ${FREE_PROJECT_BYTES}) ELSE ${FREE_PROJECT_BYTES} END AS byte_limit
  FROM (${CREATOR_EXPIRY_SQL.replace('?', '?1')}), (${CREATOR_PRIVATE_BYTES_SQL.replace('?', '?1')})
`;
const USAGE = "SELECT (SELECT COUNT(*) FROM private_projects WHERE user_id = ?1 AND deleted_at IS NULL) AS n,"
  + " COALESCE(SUM(byte_size), 0) AS used, COUNT(*) AS versions FROM private_project_objects"
  + " WHERE user_id = ?1 AND state IN ('current', 'history')";
const SAVE_CTES = String.raw`
  WITH limits AS (${LIMITS}), usage AS (${USAGE}),
    target AS (SELECT revision, byte_size, deleted_at FROM private_projects WHERE user_id = ?1 AND id = ?2),
    reclaim AS (
      SELECT CASE WHEN limits.tier = 'free' THEN COALESCE((SELECT byte_size FROM target), 0)
        ELSE (SELECT COALESCE(SUM(byte_size), 0) FROM (
          SELECT byte_size FROM private_project_objects WHERE user_id = ?1 AND project_id = ?2 AND state = 'history'
          ORDER BY base_revision DESC LIMIT -1 OFFSET ${CREATOR_VERSION_LIMIT - 2}
        )) END AS bytes FROM limits
    )
`;
// Only bytes retired by this save's normal policy may offset its cost.
// Expiry never prunes existing history; free saves replace just the head.
const SAVE_ALLOWED = String.raw`
  ((?3 = 0 AND NOT EXISTS (SELECT 1 FROM target) AND usage.n < limits.project_limit
      AND usage.used + ?4 <= limits.byte_limit)
    OR (?3 > 0 AND EXISTS (SELECT 1 FROM target WHERE revision = ?3 AND deleted_at IS NULL)
      AND (?4 <= reclaim.bytes OR (usage.n <= limits.project_limit
        AND usage.used - reclaim.bytes + ?4 <= limits.byte_limit))))
`;
const sourceAllowed = (parameter: string) => String.raw`
  (${parameter} IS NULL OR EXISTS (SELECT 1 FROM private_project_objects
    WHERE user_id = ?1 AND project_id = ?2 AND state = 'history' AND base_revision = ${parameter} - 1))
`;

const USAGE_FIELDS = String.raw`
    limits.tier, limits.project_limit AS projectLimit, limits.byte_limit AS byteLimit,
    usage.n AS projectCount, usage.used AS usedBytes, usage.versions AS versionCount,
    CASE WHEN limits.tier = 'creator' THEN ${CREATOR_VERSION_LIMIT} ELSE ${FREE_VERSION_LIMIT} END AS versionLimit,
    (SELECT COALESCE(SUM(byte_size), 0) FROM private_project_objects WHERE user_id = ?1 AND state = 'pending') AS reservedBytes,
    (SELECT COALESCE(SUM(byte_size), 0) FROM private_project_objects WHERE user_id = ?1 AND state = 'garbage') AS cleanupBytes
`;

interface ProjectUsage {
  tier: 'free' | 'creator'; projectLimit: number; byteLimit: number; projectCount: number;
  usedBytes: number; reservedBytes: number; cleanupBytes: number;
  versionCount: number; versionLimit: number;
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
        (?3 > 0 AND EXISTS (SELECT 1 FROM target WHERE revision = ?3 AND deleted_at IS NULL)))
        AND ${sourceAllowed('?5')} AS revisionMatches,
      ${SAVE_ALLOWED} AS saveAllowed
    FROM limits, usage, reclaim
  `).bind(c.userId, c.projectId, c.baseRevision, c.byteSize, c.sourceRevision ?? null)
    .first<ProjectUsage & { revisionMatches: number; saveAllowed: number }>();
  if (!row) throw new Error('Private project reservation status unavailable.');
  const { revisionMatches, saveAllowed, ...usage } = row;
  return { revisionMatches: revisionMatches === 1, saveAllowed: saveAllowed === 1, usage };
}

export async function reserveSnapshot(db: D1Database, c: ProjectCandidate, budget: PrivateBudgets = readPrivateBudgets({})): Promise<boolean> {
  const admission = privateBudgetAdmission(budget);
  // Admit one pending upload per account only when tracked garbage is clear.
  // This limits tracked copy-on-write overhead, not physical R2 bytes from
  // late writes after their debt rows were removed (see reconciliation).
  const result = await db.prepare(String.raw`
    ${SAVE_CTES}
    INSERT INTO private_project_objects (id, user_id, project_id, base_revision, byte_size, title, digest, asset_index, state, restored_from_revision)
    SELECT ?5, ?1, ?2, ?3, ?4, ?6, ?7, ?8, 'pending', ?9 FROM limits, usage, reclaim
    WHERE ${SAVE_ALLOWED} AND ${sourceAllowed('?9')}
      AND NOT EXISTS (SELECT 1 FROM private_project_objects WHERE user_id = ?1 AND state IN ('pending', 'garbage'))
      ${admission.sql}
    RETURNING id
  `).bind(c.userId, c.projectId, c.baseRevision, c.byteSize, c.objectId, c.title, c.digest, JSON.stringify(c.assetIndex), c.sourceRevision ?? null, ...admission.bindings).first<{ id: string }>();
  // D1 meta.changes includes ledger trigger writes. Only the row returned
  // by the atomic reservation proves this specific snapshot was admitted.
  return result?.id === c.objectId;
}

export async function commitSnapshot(db: D1Database, c: ProjectCandidate): Promise<boolean> {
  // Freeze the entitlement/retention decision in the same statement that
  // rechecks the quota. The batch may cross the precise expiry second.
  // No pending plan is visible outside this atomic batch.
  const results = await db.batch([
    db.prepare(String.raw`
      ${SAVE_CTES}
      UPDATE private_project_objects SET retain_history = (SELECT tier = 'creator' FROM limits)
      WHERE id = ?5 AND user_id = ?1 AND project_id = ?2 AND base_revision = ?3
        AND byte_size = ?4 AND state = 'pending' AND created_at > datetime('now', '-1 hour')
        AND restored_from_revision IS ?6 AND ${sourceAllowed('?6')}
        AND EXISTS (SELECT 1 FROM limits, usage, reclaim WHERE ${SAVE_ALLOWED})
    `).bind(c.userId, c.projectId, c.baseRevision, c.byteSize, c.objectId, c.sourceRevision ?? null),
    db.prepare(String.raw`
      INSERT INTO private_projects (user_id, id, revision, snapshot_id, title, byte_size)
      SELECT ?1, ?2, ?3 + 1, o.id, o.title, o.byte_size FROM private_project_objects o
      WHERE o.id = ?5 AND o.user_id = ?1 AND o.project_id = ?2 AND o.base_revision = ?3
        AND o.byte_size = ?4 AND o.state = 'pending' AND o.retain_history IS NOT NULL
      ON CONFLICT(user_id, id) DO UPDATE SET
        revision = excluded.revision, snapshot_id = excluded.snapshot_id,
        title = excluded.title, byte_size = excluded.byte_size, updated_at = CURRENT_TIMESTAMP
      WHERE private_projects.deleted_at IS NULL AND private_projects.revision = excluded.revision - 1
    `).bind(c.userId, c.projectId, c.baseRevision, c.byteSize, c.objectId),
    db.prepare(String.raw`
      UPDATE private_project_objects SET state = 'history'
      WHERE user_id = ?1 AND project_id = ?2 AND state = 'current' AND id <> ?3
        AND EXISTS (SELECT 1 FROM private_projects WHERE user_id = ?1 AND id = ?2 AND snapshot_id = ?3 AND deleted_at IS NULL)
    `).bind(c.userId, c.projectId, c.objectId),
    db.prepare(String.raw`
      UPDATE private_project_objects SET state = 'garbage', title = '', asset_index = '{}', digest = '', restored_from_revision = NULL
      WHERE user_id = ?1 AND project_id = ?2 AND state = 'history'
        AND EXISTS (SELECT 1 FROM private_projects WHERE user_id = ?1 AND id = ?2 AND snapshot_id = ?3 AND deleted_at IS NULL)
        AND EXISTS (SELECT 1 FROM private_project_objects pending WHERE pending.id = ?3 AND pending.state = 'pending'
          AND ((pending.retain_history = 0 AND private_project_objects.base_revision = ?4 - 1)
            OR (pending.retain_history = 1 AND private_project_objects.id IN (
              SELECT id FROM private_project_objects WHERE user_id = ?1 AND project_id = ?2 AND state = 'history'
              ORDER BY base_revision DESC LIMIT -1 OFFSET ${CREATOR_VERSION_LIMIT - 1}
            ))))
    `).bind(c.userId, c.projectId, c.objectId, c.baseRevision),
    db.prepare(String.raw`
      UPDATE private_project_objects SET state = 'current', retain_history = NULL,
        created_at = (SELECT updated_at FROM private_projects WHERE user_id = ?2 AND id = ?3)
      WHERE id = ?1 AND user_id = ?2 AND project_id = ?3 AND state = 'pending' AND retain_history IS NOT NULL
        AND EXISTS (SELECT 1 FROM private_projects WHERE user_id = ?2 AND id = ?3 AND snapshot_id = ?1 AND deleted_at IS NULL)
    `).bind(c.objectId, c.userId, c.projectId),
  ]);
  return results[0].meta.changes === 1 && results[1].meta.changes === 1 && results[4].meta.changes === 1;
}

export async function abandonSnapshot(db: D1Database, objectId: string): Promise<void> {
  // An ambiguous successful D1 commit must not cause the canonical object
  // to be deleted. Never retire a current or referenced snapshot.
  await db.prepare(String.raw`
    UPDATE private_project_objects SET state = 'garbage', title = '', asset_index = '{}', digest = '', restored_from_revision = NULL, retain_history = NULL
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
      UPDATE private_project_objects SET state = 'garbage', title = '', asset_index = '{}', digest = '', restored_from_revision = NULL, retain_history = NULL
      WHERE user_id = ? AND project_id = ? AND state IN ('current', 'history')
        AND EXISTS (SELECT 1 FROM private_projects WHERE user_id = ? AND id = ? AND deleted_at IS NOT NULL)
    `).bind(userId, projectId, userId, projectId),
  ]);
  return results[0].meta.changes === 1;
}

/** Historical deletion cannot race a restore reservation or retire a head. */
export async function deleteProjectVersion(db: D1Database, userId: string, projectId: string, version: number, expected: number): Promise<boolean> {
  const result = await db.prepare(String.raw`
    UPDATE private_project_objects SET state = 'garbage', title = '', asset_index = '{}', digest = '', restored_from_revision = NULL
    WHERE user_id = ?1 AND project_id = ?2 AND base_revision = ?3 - 1 AND state = 'history'
      AND EXISTS (SELECT 1 FROM private_projects WHERE user_id = ?1 AND id = ?2 AND revision = ?4 AND deleted_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM private_project_objects WHERE user_id = ?1 AND project_id = ?2 AND state = 'pending')
    RETURNING id
  `).bind(userId, projectId, version, expected).first<{ id: string }>();
  // D1 meta.changes includes the 0018 garbage retirement trigger's write.
  return result !== null;
}
