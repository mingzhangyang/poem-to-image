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
