-- Private editable projects, independent of immutable public shares.
-- A project head is an owner-scoped CAS pointer. Deleted heads retain only
-- their identity/revision to prevent a delayed create retry resurrecting data.
CREATE TABLE IF NOT EXISTS private_projects (
  user_id TEXT NOT NULL REFERENCES users(id),
  id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  snapshot_id TEXT UNIQUE,
  title TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TEXT,
  PRIMARY KEY (user_id, id),
  CHECK ((deleted_at IS NULL AND snapshot_id IS NOT NULL AND byte_size > 0)
    OR (deleted_at IS NOT NULL AND snapshot_id IS NULL AND byte_size = 0 AND title = ''))
);
CREATE INDEX IF NOT EXISTS idx_private_projects_owner_live
  ON private_projects(user_id, updated_at DESC, id) WHERE deleted_at IS NULL;

-- Server-generated immutable object IDs. Pending rows reserve quota BEFORE
-- the R2 put; garbage rows retain physical cleanup debt until deletion succeeds.
CREATE TABLE IF NOT EXISTS private_project_objects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  project_id TEXT NOT NULL,
  base_revision INTEGER NOT NULL CHECK (base_revision >= 0),
  title TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  digest TEXT NOT NULL,
  asset_index TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending', 'current', 'garbage')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_private_project_pending_owner
  ON private_project_objects(user_id) WHERE state = 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS idx_private_project_current
  ON private_project_objects(user_id, project_id) WHERE state = 'current';
CREATE INDEX IF NOT EXISTS idx_private_project_objects_owner_state
  ON private_project_objects(user_id, state);
CREATE INDEX IF NOT EXISTS idx_private_project_objects_cleanup
  ON private_project_objects(state, created_at);

-- Bounded bucket-wide reconciliation continues across scheduled invocations.
CREATE TABLE IF NOT EXISTS private_project_gc_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_key TEXT NOT NULL
);
