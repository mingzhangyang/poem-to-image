-- R3-E1-A: additive accounting; old writers must be quiesced before installation.
-- The initial D1 scan is not evidence of actual R2 occupancy.
CREATE TABLE IF NOT EXISTS private_storage_budget (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  started_day TEXT NOT NULL,
  tracked_bytes INTEGER NOT NULL DEFAULT 0 CHECK (tracked_bytes >= 0),
  uncertain_bytes INTEGER NOT NULL DEFAULT 0 CHECK (uncertain_bytes >= 0),
  baseline_verified_at TEXT,
  inventory_revision INTEGER NOT NULL DEFAULT 0,
  inventory_cursor TEXT,
  inventory_started_at TEXT,
  inventory_bytes INTEGER NOT NULL DEFAULT 0,
  inventory_objects INTEGER NOT NULL DEFAULT 0,
  inventory_unmatched INTEGER NOT NULL DEFAULT 0,
  inventory_completed_at TEXT,
  inventory_completed_bytes INTEGER,
  inventory_completed_objects INTEGER,
  inventory_completed_unmatched INTEGER,
  inventory_previous_bytes INTEGER
);
CREATE TABLE IF NOT EXISTS private_budget_days (
  day TEXT PRIMARY KEY,
  write_attempts INTEGER NOT NULL DEFAULT 0,
  write_bytes INTEGER NOT NULL DEFAULT 0
);
-- Ambiguous/expired pending puts can arrive after R2 deletion. Keep their
-- capacity separately even after the normal per-account garbage row is gone.
-- No owner, content or payment data is copied into this safety ledger.
CREATE TABLE IF NOT EXISTS private_storage_uncertain (
  id TEXT PRIMARY KEY,
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO private_storage_budget(id, started_day, tracked_bytes)
SELECT 1, date('now'), COALESCE(SUM(byte_size), 0) FROM private_project_objects;

CREATE TRIGGER IF NOT EXISTS private_budget_uncertain_insert
AFTER INSERT ON private_storage_uncertain
BEGIN
  UPDATE private_storage_budget SET uncertain_bytes = uncertain_bytes + NEW.byte_size WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS private_budget_uncertain_delete
AFTER DELETE ON private_storage_uncertain
BEGIN
  UPDATE private_storage_budget SET uncertain_bytes = uncertain_bytes - OLD.byte_size WHERE id = 1;
END;
-- Historical garbage may have originated from an ambiguous pending put.
INSERT OR IGNORE INTO private_storage_uncertain(id, byte_size)
SELECT id, byte_size FROM private_project_objects WHERE state = 'garbage';

CREATE TRIGGER IF NOT EXISTS private_budget_track_insert
AFTER INSERT ON private_project_objects
BEGIN
  UPDATE private_storage_budget SET tracked_bytes = tracked_bytes + NEW.byte_size WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS private_budget_admit
AFTER INSERT ON private_project_objects WHEN NEW.state = 'pending'
BEGIN
  INSERT INTO private_budget_days(day, write_attempts, write_bytes)
  VALUES (date('now'), 1, NEW.byte_size)
  ON CONFLICT(day) DO UPDATE SET
    write_attempts = write_attempts + 1, write_bytes = write_bytes + excluded.write_bytes;
END;
CREATE TRIGGER IF NOT EXISTS private_budget_track_size
AFTER UPDATE OF byte_size ON private_project_objects
BEGIN
  UPDATE private_storage_budget SET tracked_bytes = tracked_bytes + NEW.byte_size - OLD.byte_size WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS private_budget_uncertain_retirement
AFTER UPDATE OF state ON private_project_objects
WHEN OLD.state = 'pending' AND NEW.state = 'garbage'
BEGIN
  INSERT OR IGNORE INTO private_storage_uncertain(id, byte_size) VALUES (NEW.id, NEW.byte_size);
END;
CREATE TRIGGER IF NOT EXISTS private_budget_track_delete
AFTER DELETE ON private_project_objects
BEGIN
  INSERT OR IGNORE INTO private_storage_uncertain(id, byte_size)
  SELECT OLD.id, OLD.byte_size WHERE OLD.state = 'pending';
  UPDATE private_storage_budget SET tracked_bytes = tracked_bytes - OLD.byte_size WHERE id = 1;
END;
