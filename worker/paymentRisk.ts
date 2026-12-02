// This module is deliberately independent of the order fulfillment state
// machine. A signed observation is evidence for review, never a reversal.
type Kind = 'refund' | 'charge_refund' | 'dispute';

export function paymentRiskKind(type: string): Kind | null {
  switch (type) {
    case 'refund.created':
    case 'refund.updated':
    case 'refund.failed':
    case 'charge.refund.updated': return 'refund';
    case 'charge.refunded': return 'charge_refund';
    case 'charge.dispute.created':
    case 'charge.dispute.updated':
    case 'charge.dispute.closed':
    case 'charge.dispute.funds_withdrawn':
    case 'charge.dispute.funds_reinstated': return 'dispute';
    default: return null;
  }
}

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function stripeId(v: unknown, prefix: string): string | null {
  const id = record(v) ? v.id : v;
  return typeof id === 'string' && id.startsWith(prefix) && /^[A-Za-z0-9_]{4,200}$/.test(id) && id.length > prefix.length ? id : null;
}
function minor(v: unknown): number | null {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null;
}

export interface PaymentRiskObservation {
  eventId: string; eventType: string; kind: Kind; objectId: string;
  paymentIntentId: string | null; chargeId: string | null; amountMinor: number;
  originalChargeAmount: number | null; currency: string; observedStatus: string | null;
  live: number; connected: boolean; eventCreated: number;
}

/** Parse only minimal documented fields, after HMAC verification. Stripe
 * expandable IDs can be strings or objects; never retain embedded evidence,
 * metadata, addresses, payment details, full events or raw error text. */
export function parsePaymentRisk(value: unknown): PaymentRiskObservation | null {
  if (!record(value) || typeof value.type !== 'string' || !record(value.data) || !record(value.data.object)) return null;
  const kind = paymentRiskKind(value.type);
  const eventId = stripeId(value.id, 'evt_');
  if (!kind || !eventId || typeof value.livemode !== 'boolean'
    || typeof value.created !== 'number' || !Number.isSafeInteger(value.created) || value.created <= 0) return null;
  const o = value.data.object;
  const expected = kind === 'charge_refund' ? 'charge' : kind;
  const prefix = kind === 'charge_refund' ? 'ch_' : kind === 'refund' ? 're_' : 'du_';
  const objectId = stripeId(o.id, prefix);
  const amount = minor(kind === 'charge_refund' ? o.amount_refunded : o.amount);
  const originalChargeAmount = kind === 'charge_refund' ? minor(o.amount) : null;
  if (o.object !== expected || !objectId || amount === null || (kind === 'charge_refund' && originalChargeAmount === null)
    || typeof o.currency !== 'string' || !/^[a-z]{3}$/.test(o.currency)) return null;
  const statuses = kind === 'refund'
    ? ['pending', 'requires_action', 'succeeded', 'failed', 'canceled']
    : ['warning_needs_response', 'warning_under_review', 'warning_closed', 'needs_response', 'under_review', 'won', 'lost', 'prevented'];
  const observedStatus = kind === 'charge_refund'
    ? (o.refunded === true ? 'full' : o.refunded === false ? 'partial' : null)
    : typeof o.status === 'string' && statuses.includes(o.status) ? o.status : null;
  return {
    eventId, eventType: value.type, kind, objectId,
    paymentIntentId: stripeId(o.payment_intent, 'pi_'),
    chargeId: kind === 'charge_refund' ? objectId : stripeId(o.charge, 'ch_'),
    amountMinor: amount, originalChargeAmount, currency: o.currency, observedStatus,
    live: Number(value.livemode), connected: value.account != null || value.context != null, eventCreated: value.created,
  };
}

function configuredMode(key: string | undefined): number | null {
  if (/^(sk|rk)_live_/.test(key ?? '')) return 1;
  if (/^(sk|rk)_test_/.test(key ?? '')) return 0;
  return null;
}

async function fingerprint(o: PaymentRiskObservation): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(o)));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

/** Immutable event ID dedup plus an atomic, conservative ownership check.
 * The Stripe payment intent must map to exactly one persisted order, with
 * matching deployment/session mode, currency and amount bounds. Missing
 * metadata, legacy orders, early or mismatched events remain unlinked for
 * operator review; no untrusted customer or user metadata is used. */
export async function recordPaymentRisk(db: D1Database, o: PaymentRiskObservation, stripeSecretKey?: string): Promise<'recorded' | 'replay' | 'conflict'> {
  const hash = await fingerprint(o);
  const result = await db.prepare(`
    WITH matching AS (
      SELECT id, stripe_session_id, amount_paid_cents, lower(currency) AS currency
      FROM orders WHERE stripe_payment_intent_id = ?5 LIMIT 2
    ), candidate AS (
      SELECT COUNT(*) AS n, MAX(id) AS candidate_id, MAX(stripe_session_id) AS session_id,
        MAX(amount_paid_cents) AS amount, MAX(currency) AS order_currency FROM matching
    ), assessed AS (
      SELECT candidate_id, CASE
        WHEN ?13 IS NULL THEN 'mode_unverified'
        WHEN ?10 <> ?13 THEN 'mode_mismatch'
        WHEN ?14 = 1 THEN 'connected_account'
        WHEN ?5 IS NULL THEN 'missing_intent'
        WHEN n = 0 THEN 'missing_order'
        WHEN n <> 1 THEN 'ambiguous_order'
        WHEN substr(session_id, 1, 8) <> CASE WHEN ?10 = 1 THEN 'cs_live_' ELSE 'cs_test_' END THEN 'mode_mismatch'
        WHEN amount <= 0 OR ?7 <= 0 OR ?7 > amount OR order_currency <> ?8
          OR (?3 = 'charge_refund' AND (?15 IS NULL OR ?15 <> amount)) THEN 'snapshot_mismatch'
        ELSE 'matched' END AS association FROM candidate
    )
    INSERT INTO billing_risk_events(event_id, event_type, kind, object_id, payment_intent_id,
      charge_id, amount_minor, currency, observed_status, livemode, event_created, fingerprint, order_id, association)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12,
      CASE WHEN association = 'matched' THEN candidate_id ELSE NULL END, association
    FROM assessed WHERE 1
    ON CONFLICT(event_id) DO NOTHING RETURNING event_id
  `).bind(o.eventId, o.eventType, o.kind, o.objectId, o.paymentIntentId, o.chargeId,
    o.amountMinor, o.currency, o.observedStatus, o.live, o.eventCreated, hash,
    configuredMode(stripeSecretKey), Number(o.connected), o.originalChargeAmount).first();
  if (result) return 'recorded';
  const prior = await db.prepare('SELECT fingerprint FROM billing_risk_events WHERE event_id = ?').bind(o.eventId).first<{ fingerprint: string }>();
  if (!prior) throw new Error('Payment risk persistence not confirmed');
  return prior.fingerprint === hash ? 'replay' : 'conflict';
}
