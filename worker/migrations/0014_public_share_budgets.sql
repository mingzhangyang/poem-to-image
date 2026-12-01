-- R3-C3: constant-size admission accounting; no R2 migration.
ALTER TABLE shared_artwork_upload_attempts ADD COLUMN anonymous_upload INTEGER CHECK (anonymous_upload IN (0, 1));

CREATE TABLE IF NOT EXISTS share_budget_days (
  day TEXT PRIMARY KEY,
  upload_attempts INTEGER NOT NULL DEFAULT 0,
  anonymous_attempts INTEGER NOT NULL DEFAULT 0,
  upload_bytes INTEGER NOT NULL DEFAULT 0,
  anonymous_bytes INTEGER NOT NULL DEFAULT 0,
  unknown_uploads INTEGER NOT NULL DEFAULT 0,
  unknown_anonymous_uploads INTEGER NOT NULL DEFAULT 0,
  published_count INTEGER NOT NULL DEFAULT 0,
  measured_storage_snapshot INTEGER,
  snapshot_at TEXT,
  alert_sent_at TEXT,
  alert_lease_until TEXT,
  alert_lease_token TEXT
);
CREATE TABLE IF NOT EXISTS share_storage_budget (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  started_day TEXT NOT NULL,
  published_bytes INTEGER NOT NULL DEFAULT 0 CHECK (published_bytes >= 0),
  published_unknown INTEGER NOT NULL DEFAULT 0 CHECK (published_unknown >= 0),
  attempt_bytes INTEGER NOT NULL DEFAULT 0 CHECK (attempt_bytes >= 0),
  attempt_unknown INTEGER NOT NULL DEFAULT 0 CHECK (attempt_unknown >= 0),
  inventory_revision INTEGER NOT NULL DEFAULT 0,
  inventory_cursor TEXT,
  inventory_started_at TEXT,
  inventory_bytes INTEGER NOT NULL DEFAULT 0,
  inventory_objects INTEGER NOT NULL DEFAULT 0,
  inventory_completed_at TEXT,
  inventory_completed_bytes INTEGER,
  inventory_completed_objects INTEGER,
  inventory_previous_at TEXT,
  inventory_previous_bytes INTEGER
);

-- The initial scan is D1 metadata only, performed once by migration.
INSERT OR IGNORE INTO share_storage_budget
  (id, started_day, published_bytes, published_unknown, attempt_bytes, attempt_unknown)
SELECT 1, date('now'),
  (SELECT COALESCE(SUM(storage_bytes), 0) FROM shared_artworks WHERE published_at IS NOT NULL AND assets_deleted_at IS NULL),
  (SELECT COUNT(*) FROM shared_artworks WHERE published_at IS NOT NULL AND assets_deleted_at IS NULL AND storage_bytes IS NULL),
  (SELECT COALESCE(SUM(reserved_bytes), 0) FROM shared_artwork_upload_attempts),
  (SELECT COUNT(*) FROM shared_artwork_upload_attempts WHERE reserved_bytes IS NULL);

-- Track all admitted attempts, including failed writes and old workers after
-- migration. A missing anonymous marker is conservatively anonymous.
CREATE TRIGGER IF NOT EXISTS share_budget_daily_admit
AFTER INSERT ON shared_artwork_upload_attempts
BEGIN
  INSERT INTO share_budget_days(day, upload_attempts, anonymous_attempts, upload_bytes, anonymous_bytes, unknown_uploads, unknown_anonymous_uploads)
  VALUES (date('now'), 1, CASE WHEN NEW.anonymous_upload IS 0 THEN 0 ELSE 1 END,
    COALESCE(NEW.reserved_bytes, 0), CASE WHEN NEW.anonymous_upload IS 0 THEN 0 ELSE COALESCE(NEW.reserved_bytes, 0) END,
    NEW.reserved_bytes IS NULL, NEW.reserved_bytes IS NULL AND NEW.anonymous_upload IS NOT 0)
  ON CONFLICT(day) DO UPDATE SET
    upload_attempts = upload_attempts + excluded.upload_attempts,
    anonymous_attempts = anonymous_attempts + excluded.anonymous_attempts,
    upload_bytes = upload_bytes + excluded.upload_bytes,
    anonymous_bytes = anonymous_bytes + excluded.anonymous_bytes,
    unknown_uploads = unknown_uploads + excluded.unknown_uploads,
    unknown_anonymous_uploads = unknown_anonymous_uploads + excluded.unknown_anonymous_uploads;
END;

CREATE TRIGGER IF NOT EXISTS share_budget_daily_publish
AFTER UPDATE OF published_at ON shared_artworks
WHEN OLD.published_at IS NULL AND NEW.published_at IS NOT NULL
BEGIN
  INSERT INTO share_budget_days(day, published_count) VALUES (date('now'), 1)
  ON CONFLICT(day) DO UPDATE SET published_count = published_count + 1;
END;

CREATE TRIGGER IF NOT EXISTS share_budget_published_insert
AFTER INSERT ON shared_artworks
BEGIN
  UPDATE share_storage_budget SET
    published_bytes = published_bytes + (CASE WHEN NEW.published_at IS NOT NULL AND NEW.assets_deleted_at IS NULL THEN COALESCE(NEW.storage_bytes, 0) ELSE 0 END),
    published_unknown = published_unknown + (CASE WHEN NEW.published_at IS NOT NULL AND NEW.assets_deleted_at IS NULL AND NEW.storage_bytes IS NULL THEN 1 ELSE 0 END)
  WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS share_budget_published_update
AFTER UPDATE OF published_at, assets_deleted_at, storage_bytes ON shared_artworks
BEGIN
  UPDATE share_storage_budget SET
    published_bytes = published_bytes + ((CASE WHEN NEW.published_at IS NOT NULL AND NEW.assets_deleted_at IS NULL THEN COALESCE(NEW.storage_bytes, 0) ELSE 0 END) - (CASE WHEN OLD.published_at IS NOT NULL AND OLD.assets_deleted_at IS NULL THEN COALESCE(OLD.storage_bytes, 0) ELSE 0 END)),
    published_unknown = published_unknown + ((CASE WHEN NEW.published_at IS NOT NULL AND NEW.assets_deleted_at IS NULL AND NEW.storage_bytes IS NULL THEN 1 ELSE 0 END) - (CASE WHEN OLD.published_at IS NOT NULL AND OLD.assets_deleted_at IS NULL AND OLD.storage_bytes IS NULL THEN 1 ELSE 0 END))
  WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS share_budget_published_delete
AFTER DELETE ON shared_artworks
BEGIN
  UPDATE share_storage_budget SET
    published_bytes = published_bytes + (-(CASE WHEN OLD.published_at IS NOT NULL AND OLD.assets_deleted_at IS NULL THEN COALESCE(OLD.storage_bytes, 0) ELSE 0 END)),
    published_unknown = published_unknown + (-(CASE WHEN OLD.published_at IS NOT NULL AND OLD.assets_deleted_at IS NULL AND OLD.storage_bytes IS NULL THEN 1 ELSE 0 END))
  WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS share_budget_attempt_insert
AFTER INSERT ON shared_artwork_upload_attempts
BEGIN
  UPDATE share_storage_budget SET
    attempt_bytes = attempt_bytes + (COALESCE(NEW.reserved_bytes, 0)),
    attempt_unknown = attempt_unknown + ((NEW.reserved_bytes IS NULL))
  WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS share_budget_attempt_update
AFTER UPDATE OF reserved_bytes ON shared_artwork_upload_attempts
BEGIN
  UPDATE share_storage_budget SET
    attempt_bytes = attempt_bytes + ((COALESCE(NEW.reserved_bytes, 0)) - (COALESCE(OLD.reserved_bytes, 0))),
    attempt_unknown = attempt_unknown + (((NEW.reserved_bytes IS NULL)) - ((OLD.reserved_bytes IS NULL)))
  WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS share_budget_attempt_delete
AFTER DELETE ON shared_artwork_upload_attempts
BEGIN
  UPDATE share_storage_budget SET
    attempt_bytes = attempt_bytes + (-(COALESCE(OLD.reserved_bytes, 0))),
    attempt_unknown = attempt_unknown + (-((OLD.reserved_bytes IS NULL)))
  WHERE id = 1;
END;
