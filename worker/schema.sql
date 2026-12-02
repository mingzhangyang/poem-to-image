CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS credit_accounts (
  user_id TEXT PRIMARY KEY,
  balance INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  stripe_session_id TEXT NOT NULL UNIQUE,
  stripe_payment_intent_id TEXT,
  package_id TEXT NOT NULL,
  amount_paid_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'usd',
  credits_granted INTEGER NOT NULL,
  status TEXT NOT NULL,
  fulfilled_at TEXT,
  fulfillment_attempted_at TEXT,
  fulfillment_token TEXT,
  failure_reason TEXT,
  payment_confirmed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS credit_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  amount INTEGER NOT NULL,
  balance_after INTEGER,
  related_order_id TEXT,
  related_request_id TEXT,
  provider TEXT,
  status TEXT NOT NULL,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS generation_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  prompt_length INTEGER NOT NULL,
  cost_credits INTEGER NOT NULL,
  status TEXT NOT NULL,
  error_message TEXT,
  reservation_token TEXT,
  reserved_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS custom_templates (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS billing_events (
  id TEXT PRIMARY KEY,
  stripe_session_id TEXT,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS shared_artworks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  image_key TEXT UNIQUE,
  image_type TEXT,
  card_key TEXT UNIQUE,
  delete_token_hash TEXT NOT NULL,
  content_fingerprint TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_at TEXT,
  revoked_at TEXT,
  assets_deleted_at TEXT,
  expiry_policy TEXT NOT NULL DEFAULT 'never' CHECK (expiry_policy IN ('7d', '30d', 'never')),
  expires_at TEXT,
  gallery_status TEXT CHECK (gallery_status IN ('pending', 'listed', 'rejected')),
  gallery_requested_at TEXT,
  gallery_listed_at TEXT,
  gallery_reviewed_at TEXT,
  owner_user_id TEXT,
  gallery_review_generation INTEGER NOT NULL DEFAULT 0,
  gallery_moderation_hold INTEGER NOT NULL DEFAULT 0 CHECK (gallery_moderation_hold IN (0, 1)),
  thumbnail_ready INTEGER NOT NULL DEFAULT 0 CHECK (thumbnail_ready IN (0, 1)),
  storage_bytes INTEGER CHECK (storage_bytes IS NULL OR storage_bytes > 0),
  share_policy_version INTEGER NOT NULL DEFAULT 0 CHECK (share_policy_version IN (0, 1)),
  byte_checked_at TEXT
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT NOT NULL,
  bucket_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (key, bucket_start)
);

CREATE INDEX IF NOT EXISTS idx_credit_transactions_user_id ON credit_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_generation_requests_user_id ON generation_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_generation_requests_reconciliation ON generation_requests(status, created_at);
CREATE INDEX IF NOT EXISTS idx_custom_templates_user_id ON custom_templates(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_credit_transactions_one_topup_per_order
  ON credit_transactions(related_order_id)
  WHERE related_order_id IS NOT NULL AND type = 'topup';
CREATE UNIQUE INDEX IF NOT EXISTS idx_credit_transactions_one_debit_per_request
  ON credit_transactions(related_request_id)
  WHERE related_request_id IS NOT NULL AND type = 'generate_debit';
CREATE INDEX IF NOT EXISTS idx_orders_reconciliation ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_paid_pending ON orders(status, payment_confirmed_at);
CREATE INDEX IF NOT EXISTS idx_billing_events_reconciliation ON billing_events(status, created_at);
CREATE INDEX IF NOT EXISTS idx_rate_limits_expires_at ON rate_limits(expires_at);

-- Each R2 upload attempt is durable until it becomes canonical or its
-- unreferenced objects are successfully deleted. Failed deletes are retried.
CREATE TABLE IF NOT EXISTS shared_artwork_upload_attempts (
  attempt_id TEXT PRIMARY KEY,
  share_id TEXT NOT NULL,
  image_key TEXT NOT NULL UNIQUE,
  card_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reserved_bytes INTEGER CHECK (reserved_bytes IS NULL OR reserved_bytes > 0),
  released_at TEXT,
  anonymous_upload INTEGER CHECK (anonymous_upload IN (0, 1))
);
CREATE INDEX IF NOT EXISTS idx_shared_artwork_attempts_created
  ON shared_artwork_upload_attempts(created_at);
CREATE INDEX IF NOT EXISTS idx_shared_artwork_attempts_share ON shared_artwork_upload_attempts(share_id);
CREATE INDEX IF NOT EXISTS idx_shared_artworks_unknown_bytes ON shared_artworks(byte_checked_at, id)
  WHERE storage_bytes IS NULL AND published_at IS NOT NULL AND revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_shared_artworks_created ON shared_artworks(created_at);
CREATE INDEX IF NOT EXISTS idx_shared_artworks_cleanup_pending ON shared_artworks(revoked_at)
  WHERE revoked_at IS NOT NULL AND assets_deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_shared_artworks_expiration ON shared_artworks(expires_at)
  WHERE expires_at IS NOT NULL AND revoked_at IS NULL;

-- Public gallery listing and visitor reports (migration 0007).
CREATE INDEX IF NOT EXISTS idx_shared_artworks_gallery_listed
  ON shared_artworks(gallery_listed_at, id)
  WHERE gallery_status = 'listed';
CREATE INDEX IF NOT EXISTS idx_shared_artworks_gallery_pending
  ON shared_artworks(gallery_requested_at)
  WHERE gallery_status = 'pending';

CREATE TABLE IF NOT EXISTS share_reports (
  share_id TEXT NOT NULL,
  reporter_hash TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('copyright', 'privacy', 'inappropriate', 'other')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  review_generation INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (share_id, reporter_hash)
);

-- Account ownership of shares (migration 0008).
CREATE INDEX IF NOT EXISTS idx_shared_artworks_owner
  ON shared_artworks(owner_user_id, published_at)
  WHERE owner_user_id IS NOT NULL;

-- Post-publication notification outbox (migration 0009).
CREATE TABLE IF NOT EXISTS gallery_notifications (
  share_id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT,
  lease_until TEXT,
  lease_token TEXT
);
CREATE INDEX IF NOT EXISTS idx_gallery_notifications_unsent
  ON gallery_notifications(created_at, share_id) WHERE sent_at IS NULL;

-- Compatibility for an old Worker still serving requests after migration 0009.
-- New Worker moderation writes explicitly set hold = 1 and skip this trigger.
-- A legacy opt-in may be released only if it is live, owned and unreported;
-- a legacy hide (listed -> pending) must instead persist a moderation hold.
CREATE TRIGGER IF NOT EXISTS gallery_legacy_pending
AFTER UPDATE OF gallery_status ON shared_artworks
WHEN NEW.gallery_status = 'pending' AND OLD.gallery_status IS NOT 'pending'
  AND NEW.gallery_moderation_hold = 0
BEGIN
  UPDATE shared_artworks SET gallery_moderation_hold = 1
  WHERE id = NEW.id AND (
    OLD.gallery_status IS NOT NULL OR NEW.gallery_listed_at IS NOT NULL
    OR NEW.gallery_requested_at IS NULL OR NEW.owner_user_id IS NULL
    OR NEW.published_at IS NULL OR NEW.revoked_at IS NOT NULL
    OR NEW.expiry_policy IS NOT 'never' OR NEW.expires_at IS NOT NULL
    OR EXISTS (SELECT 1 FROM share_reports r WHERE r.share_id = NEW.id
      AND r.review_generation = NEW.gallery_review_generation)
  );
  INSERT OR IGNORE INTO gallery_notifications (share_id)
    SELECT id FROM shared_artworks WHERE id = NEW.id AND gallery_moderation_hold = 0;
  UPDATE shared_artworks SET gallery_status = 'listed', gallery_listed_at = CURRENT_TIMESTAMP
    WHERE id = NEW.id AND gallery_moderation_hold = 0;
END;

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
  state TEXT NOT NULL CHECK (state IN ('pending', 'current', 'history', 'garbage')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  retain_history INTEGER CHECK (retain_history IN (0, 1)),
  restored_from_revision INTEGER CHECK (restored_from_revision > 0),
  garbage_since TEXT
);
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
-- Bounded bucket-wide reconciliation continues across scheduled invocations.
CREATE TABLE IF NOT EXISTS private_project_gc_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_key TEXT NOT NULL
);

-- R3-C3 public upload budgets and physical-storage accounting.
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
  alert_lease_token TEXT,
  outcome_samples INTEGER NOT NULL DEFAULT 0,
  outcome_server_errors INTEGER NOT NULL DEFAULT 0,
  outcome_quota_rejections INTEGER NOT NULL DEFAULT 0,
  outcome_rate_limits INTEGER NOT NULL DEFAULT 0,
  audit_stale_cleanup INTEGER NOT NULL DEFAULT 0 CHECK (audit_stale_cleanup IN (0, 1)),
  audit_ledger_mismatch INTEGER NOT NULL DEFAULT 0 CHECK (audit_ledger_mismatch IN (0, 1))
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

-- R3-C3 aggregate weekly report delivery lease.
CREATE TABLE IF NOT EXISTS share_weekly_reports (
  week_start TEXT PRIMARY KEY,
  sent_at TEXT,
  lease_until TEXT,
  lease_token TEXT
);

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

-- R3-E1-B: daily audit, durable aggregate alerts, operator debt release.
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
-- Additive only; no trigger changes to the existing 0017 reservation writer.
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

-- R3-E1-C: signed refund/dispute observations, independent of fulfillment.
-- No changes to order/credit/entitlement write triggers or status.
CREATE INDEX IF NOT EXISTS idx_orders_payment_intent
  ON orders(stripe_payment_intent_id) WHERE stripe_payment_intent_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS billing_risk_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('refund', 'charge_refund', 'dispute')),
  object_id TEXT NOT NULL,
  payment_intent_id TEXT,
  charge_id TEXT,
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL,
  observed_status TEXT,
  livemode INTEGER NOT NULL CHECK (livemode IN (0, 1)),
  event_created INTEGER NOT NULL CHECK (event_created > 0),
  fingerprint TEXT NOT NULL,
  order_id TEXT,
  association TEXT NOT NULL CHECK (association IN ('matched', 'mode_unverified', 'mode_mismatch',
    'connected_account', 'missing_intent', 'missing_order', 'ambiguous_order', 'snapshot_mismatch')),
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((association = 'matched' AND order_id IS NOT NULL) OR (association <> 'matched' AND order_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_billing_risk_received ON billing_risk_events(received_at, event_id);
CREATE TABLE IF NOT EXISTS billing_risk_notifications (
  event_id TEXT PRIMARY KEY REFERENCES billing_risk_events(event_id),
  queued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_billing_risk_notifications_unsent
  ON billing_risk_notifications(queued_at, event_id) WHERE sent_at IS NULL;
CREATE TABLE IF NOT EXISTS billing_risk_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  dispatch_hour TEXT,
  lease_token TEXT,
  lease_until TEXT
);
INSERT OR IGNORE INTO billing_risk_state(id) VALUES (1);

-- The only operator action here is a documented review disposition.
-- Financial and entitlement changes require a separate approved policy.
CREATE TABLE IF NOT EXISTS billing_risk_reviews (
  event_id TEXT PRIMARY KEY REFERENCES billing_risk_events(event_id),
  outcome TEXT NOT NULL CHECK (outcome IN ('verified_no_action', 'unrelated', 'duplicate_notice')),
  reviewer_ref TEXT NOT NULL CHECK (length(reviewer_ref) BETWEEN 1 AND 100
    AND reviewer_ref NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  evidence_ref TEXT NOT NULL CHECK (length(evidence_ref) BETWEEN 1 AND 100
    AND evidence_ref NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  reviewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER IF NOT EXISTS billing_risk_queue
AFTER INSERT ON billing_risk_events
BEGIN
  INSERT INTO billing_risk_notifications(event_id) VALUES (NEW.event_id);
END;
CREATE TRIGGER IF NOT EXISTS billing_risk_events_no_update
BEFORE UPDATE ON billing_risk_events
BEGIN
  SELECT RAISE(ABORT, 'Payment risk observations are immutable');
END;
CREATE TRIGGER IF NOT EXISTS billing_risk_events_no_delete
BEFORE DELETE ON billing_risk_events
BEGIN
  SELECT RAISE(ABORT, 'Payment risk observations are immutable');
END;
CREATE TRIGGER IF NOT EXISTS billing_risk_review_exists
BEFORE INSERT ON billing_risk_reviews
WHEN NOT EXISTS (SELECT 1 FROM billing_risk_events WHERE event_id = NEW.event_id)
  OR EXISTS (SELECT 1 FROM billing_risk_reviews WHERE event_id = NEW.event_id)
BEGIN
  SELECT RAISE(ABORT, 'Unknown or already reviewed risk event');
END;
CREATE TRIGGER IF NOT EXISTS billing_risk_reviews_no_update
BEFORE UPDATE ON billing_risk_reviews
BEGIN
  SELECT RAISE(ABORT, 'Payment risk reviews are immutable');
END;
CREATE TRIGGER IF NOT EXISTS billing_risk_reviews_no_delete
BEFORE DELETE ON billing_risk_reviews
BEGIN
  SELECT RAISE(ABORT, 'Payment risk reviews are immutable');
END;

-- R3-E2-B1: durable account freeze, signed identity deletion observations.
-- No destructive processing, changes to existing billing/credit state, or
-- new trigger side effects on active accounts. No FK to users: a share owner
-- need not have provisioned an application account.
CREATE TABLE IF NOT EXISTS account_closure_requests (
  user_id TEXT PRIMARY KEY CHECK (length(user_id) BETWEEN 6 AND 128
    AND substr(user_id, 1, 5) = 'user_' AND user_id NOT GLOB '*[^A-Za-z0-9_-]*'),
  source TEXT NOT NULL CHECK (source IN ('operator', 'clerk_deleted')),
  operator_ref TEXT CHECK (operator_ref IS NULL OR (length(operator_ref) BETWEEN 1 AND 100 AND operator_ref NOT GLOB '*[^A-Za-z0-9_.:-]*')),
  evidence_ref TEXT CHECK (evidence_ref IS NULL OR (length(evidence_ref) BETWEEN 1 AND 100 AND evidence_ref NOT GLOB '*[^A-Za-z0-9_.:-]*')),
  requested_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((source = 'operator' AND operator_ref IS NOT NULL AND evidence_ref IS NOT NULL)
    OR (source = 'clerk_deleted' AND operator_ref IS NULL AND evidence_ref IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_account_closure_requested ON account_closure_requests(requested_at, user_id);

CREATE TABLE IF NOT EXISTS clerk_identity_deleted_events (
  event_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL CHECK (length(user_id) BETWEEN 6 AND 128
    AND substr(user_id, 1, 5) = 'user_' AND user_id NOT GLOB '*[^A-Za-z0-9_-]*'),
  instance_id TEXT NOT NULL,
  event_timestamp INTEGER NOT NULL CHECK (event_timestamp > 0),
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_clerk_deleted_user ON clerk_identity_deleted_events(user_id);
CREATE TRIGGER IF NOT EXISTS account_closure_from_clerk
AFTER INSERT ON clerk_identity_deleted_events
BEGIN
  INSERT INTO account_closure_requests(user_id, source) VALUES (NEW.user_id, 'clerk_deleted')
    ON CONFLICT(user_id) DO NOTHING;
END;
CREATE TRIGGER IF NOT EXISTS account_closure_request_no_update
BEFORE UPDATE ON account_closure_requests
BEGIN
  SELECT RAISE(ABORT, 'Account closure requests are immutable');
END;
CREATE TRIGGER IF NOT EXISTS account_closure_request_no_delete
BEFORE DELETE ON account_closure_requests
BEGIN
  SELECT RAISE(ABORT, 'Account closure requests are immutable');
END;
CREATE TRIGGER IF NOT EXISTS clerk_deleted_event_no_update
BEFORE UPDATE ON clerk_identity_deleted_events
BEGIN
  SELECT RAISE(ABORT, 'Clerk deletion events are immutable');
END;
CREATE TRIGGER IF NOT EXISTS clerk_deleted_event_no_delete
BEFORE DELETE ON clerk_identity_deleted_events
BEGIN
  SELECT RAISE(ABORT, 'Clerk deletion events are immutable');
END;

-- BEFORE guards have no extra writes/changes() side effects for active
-- accounts. Each check runs inside the same transaction as admission.
-- Do not guard topups, existing order updates or generation finalization:
-- already admitted financial obligations must reconcile even after freeze.
CREATE TRIGGER IF NOT EXISTS account_closure_guard_1
BEFORE INSERT ON users
WHEN EXISTS (SELECT 1 FROM account_closure_requests WHERE user_id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_CLOSING');
END;

CREATE TRIGGER IF NOT EXISTS account_closure_guard_2
BEFORE INSERT ON credit_accounts
WHEN EXISTS (SELECT 1 FROM account_closure_requests WHERE user_id = NEW.user_id)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_CLOSING');
END;

CREATE TRIGGER IF NOT EXISTS account_closure_guard_3
BEFORE INSERT ON custom_templates
WHEN EXISTS (SELECT 1 FROM account_closure_requests WHERE user_id = NEW.user_id)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_CLOSING');
END;

CREATE TRIGGER IF NOT EXISTS account_closure_guard_4
BEFORE UPDATE ON custom_templates
WHEN EXISTS (SELECT 1 FROM account_closure_requests WHERE user_id = NEW.user_id)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_CLOSING');
END;

CREATE TRIGGER IF NOT EXISTS account_closure_guard_5
BEFORE INSERT ON orders
WHEN EXISTS (SELECT 1 FROM account_closure_requests WHERE user_id = NEW.user_id)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_CLOSING');
END;

CREATE TRIGGER IF NOT EXISTS account_closure_guard_6
BEFORE INSERT ON generation_requests
WHEN EXISTS (SELECT 1 FROM account_closure_requests WHERE user_id = NEW.user_id)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_CLOSING');
END;

CREATE TRIGGER IF NOT EXISTS account_closure_guard_7
BEFORE INSERT ON credit_transactions
WHEN NEW.type = 'generate_debit' AND EXISTS (SELECT 1 FROM account_closure_requests WHERE user_id = NEW.user_id)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_CLOSING');
END;

CREATE TRIGGER IF NOT EXISTS account_closure_guard_8
BEFORE INSERT ON private_project_objects
WHEN EXISTS (SELECT 1 FROM account_closure_requests WHERE user_id = NEW.user_id)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_CLOSING');
END;

-- Retained versions cannot be retired by an in-flight user DELETE after freeze.
-- Pending -> garbage and already-garbage cleanup remain available.
CREATE TRIGGER IF NOT EXISTS account_closure_guard_9
BEFORE UPDATE OF state ON private_project_objects
WHEN ((OLD.state = 'pending' AND NEW.state IN ('current', 'history'))
  OR (OLD.state IN ('current', 'history') AND NEW.state = 'garbage'))
  AND EXISTS (SELECT 1 FROM account_closure_requests WHERE user_id = NEW.user_id)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_CLOSING');
END;

CREATE TRIGGER IF NOT EXISTS account_closure_guard_10
BEFORE INSERT ON private_projects
WHEN NEW.deleted_at IS NULL AND EXISTS (SELECT 1 FROM account_closure_requests WHERE user_id = NEW.user_id)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_CLOSING');
END;

CREATE TRIGGER IF NOT EXISTS account_closure_guard_11
BEFORE UPDATE OF snapshot_id, revision, deleted_at ON private_projects
WHEN ((NEW.deleted_at IS NULL AND (NEW.snapshot_id IS NOT OLD.snapshot_id OR NEW.revision <> OLD.revision))
  OR (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL))
  AND EXISTS (SELECT 1 FROM account_closure_requests WHERE user_id = NEW.user_id)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_CLOSING');
END;

CREATE TRIGGER IF NOT EXISTS account_closure_guard_12
BEFORE INSERT ON shared_artworks
WHEN NEW.owner_user_id IS NOT NULL AND EXISTS (SELECT 1 FROM account_closure_requests WHERE user_id = NEW.owner_user_id)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_CLOSING');
END;

CREATE TRIGGER IF NOT EXISTS account_closure_guard_13
BEFORE UPDATE OF owner_user_id, published_at, gallery_status, gallery_requested_at ON shared_artworks
WHEN NEW.owner_user_id IS NOT NULL AND (
    NEW.owner_user_id IS NOT OLD.owner_user_id
    OR (OLD.published_at IS NULL AND NEW.published_at IS NOT NULL)
    OR (NEW.gallery_status = 'listed' AND OLD.gallery_status IS NOT 'listed')
    OR (NEW.gallery_status = 'pending' AND OLD.gallery_status IS NULL)
    OR (NEW.gallery_requested_at IS NOT NULL AND NEW.gallery_requested_at IS NOT OLD.gallery_requested_at)
  ) AND EXISTS (SELECT 1 FROM account_closure_requests WHERE user_id = NEW.owner_user_id)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_CLOSING');
END;

CREATE TRIGGER IF NOT EXISTS account_closure_guard_14
BEFORE INSERT ON gallery_notifications
WHEN EXISTS (SELECT 1 FROM account_closure_requests WHERE user_id = (SELECT owner_user_id FROM shared_artworks WHERE id = NEW.share_id))
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_CLOSING');
END;

-- Existing share reservations are admitted before a new R2 attempt.
-- A first-ever reservation inserts the parent share in the same D1 batch;
-- its parent INSERT guard rolls the entire attempt (including budgets) back.
CREATE TRIGGER IF NOT EXISTS account_closure_guard_share_attempt
BEFORE INSERT ON shared_artwork_upload_attempts
WHEN EXISTS (SELECT 1 FROM shared_artworks s JOIN account_closure_requests c
  ON c.user_id = s.owner_user_id WHERE s.id = NEW.share_id)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_CLOSING');
END;

-- Ordinary maintenance can remove an attempt or garbage row while a
-- closure is pending. Retain its exact ownership evidence for the later
-- authorized deletion verifier, including possible late PUTs. No R2 access
-- or capacity release is performed by these triggers.
CREATE TABLE IF NOT EXISTS account_closure_storage_refs (
  domain TEXT NOT NULL CHECK (domain IN ('private_snapshot', 'public_attempt')),
  object_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES account_closure_requests(user_id),
  parent_id TEXT NOT NULL,
  image_key TEXT,
  card_key TEXT,
  captured_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (domain, object_id),
  CHECK ((domain = 'private_snapshot' AND image_key IS NULL AND card_key IS NULL)
    OR (domain = 'public_attempt' AND image_key IS NOT NULL AND card_key IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_account_closure_storage_owner ON account_closure_storage_refs(user_id, domain);
CREATE TRIGGER IF NOT EXISTS account_closure_capture_private
BEFORE DELETE ON private_project_objects
WHEN EXISTS (SELECT 1 FROM account_closure_requests WHERE user_id = OLD.user_id)
BEGIN
  INSERT INTO account_closure_storage_refs(domain, object_id, user_id, parent_id)
  VALUES ('private_snapshot', OLD.id, OLD.user_id, OLD.project_id)
    ON CONFLICT(domain, object_id) DO NOTHING;
END;
CREATE TRIGGER IF NOT EXISTS account_closure_capture_public_attempt
BEFORE DELETE ON shared_artwork_upload_attempts
BEGIN
  INSERT INTO account_closure_storage_refs(domain, object_id, user_id, parent_id, image_key, card_key)
  SELECT 'public_attempt', OLD.attempt_id, s.owner_user_id, s.id, OLD.image_key, OLD.card_key
  FROM shared_artworks s JOIN account_closure_requests c ON c.user_id = s.owner_user_id
  WHERE s.id = OLD.share_id
  ON CONFLICT(domain, object_id) DO NOTHING;
END;
