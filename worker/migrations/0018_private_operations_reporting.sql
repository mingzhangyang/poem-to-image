-- R3-E1-B: daily audit, durable aggregate alerts, operator debt release.
-- Additive only; no trigger changes to the existing 0017 reservation writer.
ALTER TABLE private_project_objects ADD COLUMN garbage_since TEXT;
-- Historical retirement times are unknown: allow one cleanup grace period.
UPDATE private_project_objects SET garbage_since = CURRENT_TIMESTAMP WHERE state = 'garbage';
-- Record entry into the cleanup queue without changing snapshot creation time.
CREATE TRIGGER IF NOT EXISTS private_ops_garbage_insert
AFTER INSERT ON private_project_objects WHEN NEW.state = 'garbage'
BEGIN
  UPDATE private_project_objects SET garbage_since = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS private_ops_garbage_retire
AFTER UPDATE OF state ON private_project_objects
WHEN OLD.state <> 'garbage' AND NEW.state = 'garbage'
BEGIN
  UPDATE private_project_objects SET garbage_since = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;
CREATE TABLE IF NOT EXISTS private_ops_daily (
  day TEXT PRIMARY KEY,
  snapshot_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  current_bytes INTEGER NOT NULL,
  history_bytes INTEGER NOT NULL,
  pending_bytes INTEGER NOT NULL,
  garbage_bytes INTEGER NOT NULL,
  tracked_bytes INTEGER NOT NULL,
  uncertain_bytes INTEGER NOT NULL,
  pending_count INTEGER NOT NULL,
  garbage_count INTEGER NOT NULL,
  uncertain_count INTEGER NOT NULL,
  stale_pending INTEGER NOT NULL,
  stale_garbage INTEGER NOT NULL,
  stale_uncertain INTEGER NOT NULL,
  ledger_mismatch INTEGER NOT NULL CHECK (ledger_mismatch IN (0, 1))
);
CREATE TABLE IF NOT EXISTS private_budget_alerts (
  day TEXT PRIMARY KEY,
  reason_mask INTEGER NOT NULL CHECK (reason_mask > 0),
  sent_at TEXT,
  lease_until TEXT,
  lease_token TEXT
);
CREATE INDEX IF NOT EXISTS idx_private_budget_alerts_unsent
  ON private_budget_alerts(day) WHERE sent_at IS NULL;
-- The singleton slot survives alert pruning and is consumed by the same
-- atomic statement that claims a day. Failed attempts retry in a later hour.
CREATE TABLE IF NOT EXISTS private_alert_dispatch (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  utc_hour TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS private_alert_dispatch_claim
AFTER UPDATE OF lease_token ON private_budget_alerts
WHEN NEW.lease_token IS NOT NULL AND NEW.lease_token IS NOT OLD.lease_token
BEGIN
  INSERT OR REPLACE INTO private_alert_dispatch(id, utc_hour)
  VALUES (1, strftime('%Y-%m-%dT%H', 'now'));
END;

-- Audit evidence references an operator-owned restricted record, never an
-- email address, object content, or raw provider response. The debt key is
-- internal only. The application does not insert into this table.
CREATE TABLE IF NOT EXISTS private_storage_debt_releases (
  debt_id TEXT PRIMARY KEY,
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  debt_created_at TEXT NOT NULL,
  evidence_ref TEXT NOT NULL CHECK (length(evidence_ref) BETWEEN 1 AND 100
    AND evidence_ref NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  released_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER IF NOT EXISTS private_ops_invalidate_bad_ledger
AFTER INSERT ON private_ops_daily WHEN NEW.ledger_mismatch = 1
BEGIN
  UPDATE private_storage_budget SET baseline_verified_at = NULL WHERE id = 1;
END;

-- Requires external ingress quiescence/drained writers and confirmed R2
-- deletion; SQL alone cannot prove either. The guard fails atomically
-- if metadata changed, any pending writer remains, or a key is referenced.
CREATE TRIGGER IF NOT EXISTS private_debt_release_guard
BEFORE INSERT ON private_storage_debt_releases
BEGIN
  SELECT RAISE(ABORT, 'Private debt release precondition failed')
  WHERE NOT EXISTS (SELECT 1 FROM private_storage_uncertain
    WHERE id = NEW.debt_id AND byte_size = NEW.byte_size AND created_at = NEW.debt_created_at)
    OR EXISTS (SELECT 1 FROM private_project_objects WHERE id = NEW.debt_id OR state = 'pending')
    OR EXISTS (SELECT 1 FROM private_projects WHERE snapshot_id = NEW.debt_id)
    OR NOT EXISTS (SELECT 1 FROM private_storage_budget WHERE id = 1 AND uncertain_bytes >= NEW.byte_size);
END;
CREATE TRIGGER IF NOT EXISTS private_debt_release_apply
AFTER INSERT ON private_storage_debt_releases
BEGIN
  DELETE FROM private_storage_uncertain WHERE id = NEW.debt_id
    AND byte_size = NEW.byte_size AND created_at = NEW.debt_created_at;
  -- Force a new clean inventory and operator baseline attestation. Invalidate
  -- any inventory page in flight using the existing revision CAS.
  UPDATE private_storage_budget SET baseline_verified_at = NULL,
    inventory_revision = inventory_revision + 1, inventory_cursor = NULL,
    inventory_started_at = NULL, inventory_bytes = 0, inventory_objects = 0,
    inventory_unmatched = 0, inventory_completed_at = NULL
  WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS private_debt_release_no_update
BEFORE UPDATE ON private_storage_debt_releases
BEGIN
  SELECT RAISE(ABORT, 'Private debt release audit is immutable');
END;
CREATE TRIGGER IF NOT EXISTS private_debt_release_no_delete
BEFORE DELETE ON private_storage_debt_releases
BEGIN
  SELECT RAISE(ABORT, 'Private debt release audit is immutable');
END;
