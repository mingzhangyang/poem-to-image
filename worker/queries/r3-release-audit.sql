-- R3-D read-only aggregate audit, after migrations 0011-0019.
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

-- Private E1 ledger: both differences must be zero; NULL inventory is unknown.
SELECT tracked_bytes - (SELECT COALESCE(SUM(byte_size), 0) FROM private_project_objects) AS private_tracked_delta,
  uncertain_bytes - (SELECT COALESCE(SUM(byte_size), 0) FROM private_storage_uncertain) AS private_uncertain_delta,
  baseline_verified_at, inventory_completed_at, inventory_completed_unmatched
FROM private_storage_budget WHERE id = 1;
SELECT day, snapshot_at, stale_pending, stale_garbage, stale_uncertain, ledger_mismatch
FROM private_ops_daily ORDER BY day DESC LIMIT 7;
SELECT day, reason_mask, sent_at, lease_until FROM private_budget_alerts ORDER BY day DESC LIMIT 7;
SELECT COUNT(*) AS approved_debt_releases, COALESCE(SUM(byte_size), 0) AS released_debt_bytes FROM private_storage_debt_releases;

-- E1-C aggregate-only risk observation and alert evidence.
SELECT (SELECT COUNT(*) FROM billing_risk_events) AS risk_events,
  (SELECT COUNT(*) FROM billing_risk_events WHERE association <> 'matched') AS unlinked_events,
  (SELECT COUNT(*) FROM billing_risk_events e WHERE NOT EXISTS
    (SELECT 1 FROM billing_risk_reviews r WHERE r.event_id = e.event_id)) AS unreviewed_events,
  (SELECT COUNT(*) FROM billing_risk_notifications WHERE sent_at IS NULL) AS unsent_risk_alerts,
  (SELECT COUNT(*) FROM billing_risk_events e WHERE NOT EXISTS
    (SELECT 1 FROM billing_risk_notifications n WHERE n.event_id = e.event_id)) AS missing_risk_outbox,
  started_at, dispatch_hour FROM billing_risk_state WHERE id = 1;

-- B1 aggregate-only closure intake; no identifiers or deletion evidence.
SELECT (SELECT COUNT(*) FROM account_closure_requests) AS pending_closure_registrations,
  (SELECT COUNT(*) FROM clerk_identity_deleted_events) AS identity_deletion_observations,
  (SELECT COUNT(*) FROM account_closure_storage_refs) AS retained_storage_references;
