-- RESTRICTED operator output (not public release evidence or email).
-- Read-only, bounded review queue. Run against explicitly selected D1.
SELECT e.event_id, e.event_type, e.kind, e.object_id, e.payment_intent_id, e.charge_id,
       e.amount_minor, e.currency, e.observed_status, e.livemode, e.event_created,
       e.association, e.order_id, e.received_at, n.sent_at
FROM billing_risk_events e
LEFT JOIN billing_risk_notifications n ON n.event_id = e.event_id
WHERE NOT EXISTS (SELECT 1 FROM billing_risk_reviews r WHERE r.event_id = e.event_id)
ORDER BY e.received_at, e.event_id LIMIT 50;
