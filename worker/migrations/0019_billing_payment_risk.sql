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
