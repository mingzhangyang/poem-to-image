-- R3-D read-only aggregate audit, after migrations 0011-0016.
-- No user IDs, titles, object keys, payment details, credentials or writes.
-- Run only against the explicitly selected D1 environment.
SELECT
  (SELECT COUNT(*) FROM shared_artworks WHERE published_at IS NOT NULL AND assets_deleted_at IS NULL AND storage_bytes IS NULL) AS unknown_published_sizes,
  (SELECT COUNT(*) FROM shared_artwork_upload_attempts WHERE reserved_bytes IS NULL) AS unknown_attempt_sizes,
  (SELECT COUNT(*) FROM shared_artwork_upload_attempts WHERE created_at <= datetime('now', '-24 hours')) AS stale_attempts,
  (SELECT COUNT(*) FROM private_project_objects WHERE state = 'pending') AS private_pending_objects,
  (SELECT COUNT(*) FROM private_project_objects WHERE state = 'garbage') AS private_cleanup_objects,
  (SELECT COUNT(*) FROM share_storage_budget WHERE id = 1) AS ledger_rows;

-- All four differences must equal zero; this single statement uses one D1 snapshot.
SELECT
  published_bytes - (SELECT COALESCE(SUM(storage_bytes), 0) FROM shared_artworks WHERE published_at IS NOT NULL AND assets_deleted_at IS NULL) AS published_bytes_delta,
  published_unknown - (SELECT COUNT(*) FROM shared_artworks WHERE published_at IS NOT NULL AND assets_deleted_at IS NULL AND storage_bytes IS NULL) AS published_unknown_delta,
  attempt_bytes - (SELECT COALESCE(SUM(reserved_bytes), 0) FROM shared_artwork_upload_attempts) AS attempt_bytes_delta,
  attempt_unknown - (SELECT COUNT(*) FROM shared_artwork_upload_attempts WHERE reserved_bytes IS NULL) AS attempt_unknown_delta,
  started_day, inventory_completed_at
FROM share_storage_budget WHERE id = 1;

-- Provider acceptance is not final delivery. No row is expected before the first eligible week.
SELECT week_start, sent_at, lease_until FROM share_weekly_reports ORDER BY week_start DESC LIMIT 2;
SELECT day, snapshot_at, audit_stale_cleanup, audit_ledger_mismatch
FROM share_budget_days WHERE snapshot_at IS NOT NULL ORDER BY day DESC LIMIT 7;
