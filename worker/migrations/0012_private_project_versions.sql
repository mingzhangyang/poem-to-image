-- Preserve existing R2 pointers, pending reservations and cleanup debt.
-- Widen the state constraint; D1 migrations run this table rebuild atomically.
ALTER TABLE private_project_objects RENAME TO private_project_objects_r2;
CREATE TABLE IF NOT EXISTS private_project_objects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  project_id TEXT NOT NULL,
  base_revision INTEGER NOT NULL CHECK (base_revision >= 0),
  title TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  digest TEXT NOT NULL,
  asset_index TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending', 'current', 'history', 'garbage')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  retain_history INTEGER CHECK (retain_history IN (0, 1)),
  restored_from_revision INTEGER CHECK (restored_from_revision > 0)
);

INSERT INTO private_project_objects (id, user_id, project_id, base_revision, title, byte_size, digest, asset_index, state, created_at)
SELECT o.id, o.user_id, o.project_id, o.base_revision, o.title, o.byte_size, o.digest, o.asset_index, o.state,
  CASE WHEN o.state = 'current' THEN COALESCE(
    (SELECT p.updated_at FROM private_projects p WHERE p.user_id = o.user_id AND p.id = o.project_id AND p.snapshot_id = o.id),
    o.created_at) ELSE o.created_at END
FROM private_project_objects_r2 o;
DROP TABLE private_project_objects_r2;
CREATE UNIQUE INDEX IF NOT EXISTS idx_private_project_pending_owner
  ON private_project_objects(user_id) WHERE state = 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS idx_private_project_current
  ON private_project_objects(user_id, project_id) WHERE state = 'current';
CREATE INDEX IF NOT EXISTS idx_private_project_objects_owner_state
  ON private_project_objects(user_id, state);
CREATE INDEX IF NOT EXISTS idx_private_project_objects_cleanup
  ON private_project_objects(state, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_private_project_saved_revision
  ON private_project_objects(user_id, project_id, base_revision) WHERE state IN ('current', 'history');
