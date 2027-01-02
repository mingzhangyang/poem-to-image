import { getBalance } from './accounts';
import { newId } from './ids';

export interface Order {
  id: string;
  user_id: string;
  stripe_session_id: string;
  stripe_payment_intent_id: string | null;
  package_id: string;
  amount_paid_cents: number;
  currency: string;
  credits_granted: number;
  status: 'pending' | 'completed' | 'needs_review' | 'refunded';
  fulfilled_at: string | null;
  fulfillment_attempted_at: string | null;
  fulfillment_token: string | null;
  failure_reason: string | null;
  payment_confirmed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PendingStripeOrderInput {
  userId: string;
  stripeSessionId: string;
  packageId: string;
  amountPaidCents: number;
  currency: string;
  creditsGranted: number;
}

export type StripeFulfillmentResult =
  | { status: 'completed' | 'already_completed'; order: Order; balance: number }
  | { status: 'needs_review'; order: Order; reason: string }
  | { status: 'missing_order'; order: null; reason: string };

const ORDER_COLUMNS = `
  id, user_id, stripe_session_id, stripe_payment_intent_id, package_id,
  amount_paid_cents, currency, credits_granted, status, fulfilled_at,
  fulfillment_attempted_at, fulfillment_token, failure_reason, payment_confirmed_at,
  created_at, updated_at
`;

export async function getStripeOrderBySessionId(
  db: D1Database,
  stripeSessionId: string,
): Promise<Order | null> {
  return db
    .prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE stripe_session_id = ?`)
    .bind(stripeSessionId)
    .first<Order>();
}

/**
 * Pending orders whose Checkout session may have been paid without this app
 * hearing about it. The first 15 minutes belong to the webhook and the return
 * page. Sessions expire 24 hours after creation, so three days leaves room for
 * an outage without rechecking abandoned checkouts forever. Least recently
 * checked first, so no order is starved by the limit.
 */
export async function listUnsettledStripeOrders(db: D1Database, limit: number): Promise<Order[]> {
  const result = await db
    .prepare(
      `SELECT ${ORDER_COLUMNS} FROM orders
       WHERE status = 'pending'
         AND created_at < datetime('now', '-15 minutes')
         AND created_at >= datetime('now', '-3 days')
       ORDER BY updated_at, id LIMIT ?`,
    )
    .bind(limit)
    .all<Order>();
  return result.results;
}

/** Moves a still-pending order to the back of the sweep queue. */
export async function markStripeOrderChecked(db: D1Database, orderId: string): Promise<void> {
  await db
    .prepare("UPDATE orders SET updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'")
    .bind(orderId)
    .run();
}

export async function createPendingStripeOrder(
  db: D1Database,
  input: PendingStripeOrderInput,
): Promise<Order> {
  const orderId = newId();
  await db
    .prepare(
      `INSERT OR IGNORE INTO orders (
        id, user_id, stripe_session_id, package_id, amount_paid_cents,
        currency, credits_granted, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
    )
    .bind(
      orderId,
      input.userId,
      input.stripeSessionId,
      input.packageId,
      input.amountPaidCents,
      input.currency.toLowerCase(),
      input.creditsGranted,
    )
    .run();

  const order = await getStripeOrderBySessionId(db, input.stripeSessionId);
  if (!order) throw new Error('Failed to persist pending Stripe order.');

  const matchesSnapshot = order.user_id === input.userId
    && order.package_id === input.packageId
    && order.amount_paid_cents === input.amountPaidCents
    && order.currency.toLowerCase() === input.currency.toLowerCase()
    && order.credits_granted === input.creditsGranted;

  if (!matchesSnapshot) {
    await markStripeOrderNeedsReview(db, order.id, 'Duplicate session has a conflicting order snapshot.');
    throw new Error('Stripe session conflicts with an existing order.');
  }

  return order;
}

interface OrderTopupRow {
  id: string;
  amount: number;
  status: string;
}

async function getOrderTopup(db: D1Database, orderId: string): Promise<OrderTopupRow | null> {
  return db
    .prepare(
      `SELECT id, amount, status FROM credit_transactions
       WHERE related_order_id = ? AND type = 'topup'`,
    )
    .bind(orderId)
    .first<OrderTopupRow>();
}

export async function markStripeOrderNeedsReview(
  db: D1Database,
  orderId: string,
  reason: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE orders
       SET status = 'needs_review', failure_reason = ?, fulfillment_token = NULL,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND status IN ('pending', 'completed')`,
    )
    .bind(reason.slice(0, 500), orderId)
    .run();
}

export async function markStripeOrderPaymentConfirmed(
  db: D1Database,
  orderId: string,
  stripePaymentIntentId: string | null,
): Promise<void> {
  await db
    .prepare(
      `UPDATE orders
       SET payment_confirmed_at = COALESCE(payment_confirmed_at, CURRENT_TIMESTAMP),
           stripe_payment_intent_id = COALESCE(?, stripe_payment_intent_id),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND status = 'pending'`,
    )
    .bind(stripePaymentIntentId, orderId)
    .run();
}

export async function recordBillingReview(
  db: D1Database,
  eventId: string,
  stripeSessionId: string | null,
  eventType: string,
  reason: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO billing_events (id, stripe_session_id, event_type, status, reason)
       VALUES (?, ?, ?, 'needs_review', ?)
       ON CONFLICT(id) DO UPDATE SET
         stripe_session_id = excluded.stripe_session_id,
         event_type = excluded.event_type,
         status = 'needs_review',
         reason = excluded.reason,
         updated_at = CURRENT_TIMESTAMP`,
    )
    .bind(eventId, stripeSessionId, eventType, reason.slice(0, 500))
    .run();
}

/**
 * Grants the immutable order snapshot exactly once. A per-attempt claim prevents
 * concurrent batches from touching the same pending order. D1 executes batch()
 * transactionally, so SQL errors roll every statement back and leave the order
 * retryable.
 */
export async function fulfillStripeOrder(
  db: D1Database,
  stripeSessionId: string,
  stripePaymentIntentId: string | null,
): Promise<StripeFulfillmentResult> {
  let order = await getStripeOrderBySessionId(db, stripeSessionId);
  if (!order) {
    return {
      status: 'missing_order',
      order: null,
      reason: 'No pending order exists for this Stripe session.',
    };
  }

  const existingTopup = await getOrderTopup(db, order.id);
  if (order.status === 'completed') {
    if (existingTopup?.status === 'succeeded' && existingTopup.amount === order.credits_granted) {
      return { status: 'already_completed', order, balance: await getBalance(db, order.user_id) };
    }

    const reason = 'Completed order is missing its matching succeeded top-up transaction.';
    await markStripeOrderNeedsReview(db, order.id, reason);
    order = (await getStripeOrderBySessionId(db, stripeSessionId)) ?? order;
    return { status: 'needs_review', order, reason };
  }

  if (order.status === 'needs_review' || order.status === 'refunded') {
    return {
      status: 'needs_review',
      order,
      reason: order.failure_reason ?? `Order cannot be fulfilled from ${order.status} state.`,
    };
  }

  if (existingTopup) {
    const reason = 'Pending order already has a top-up transaction.';
    await markStripeOrderNeedsReview(db, order.id, reason);
    order = (await getStripeOrderBySessionId(db, stripeSessionId)) ?? order;
    return { status: 'needs_review', order, reason };
  }

  // A visible token can only come from a previously committed batch whose
  // conditional writes did not run. Clear it before making a fresh claim.
  if (order.fulfillment_token) {
    await db
      .prepare(
        `UPDATE orders SET fulfillment_token = NULL, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND status = 'pending' AND fulfillment_token = ?`,
      )
      .bind(order.id, order.fulfillment_token)
      .run();
  }

  const claimToken = crypto.randomUUID();
  const transactionId = crypto.randomUUID();
  const results = await db.batch([
    db
      .prepare(
        `UPDATE orders
         SET fulfillment_token = ?, fulfillment_attempted_at = CURRENT_TIMESTAMP,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND status = 'pending' AND fulfillment_token IS NULL`,
      )
      .bind(claimToken, order.id),
    db
      .prepare(
        `UPDATE credit_accounts
         SET balance = balance + ?, updated_at = CURRENT_TIMESTAMP
         WHERE user_id = ? AND EXISTS (
           SELECT 1 FROM orders
           WHERE id = ? AND status = 'pending' AND fulfillment_token = ?
         )`,
      )
      .bind(order.credits_granted, order.user_id, order.id, claimToken),
    db
      .prepare(
        `INSERT INTO credit_transactions (
           id, user_id, type, amount, balance_after, related_order_id, status
         )
         SELECT ?, o.user_id, 'topup', o.credits_granted, a.balance, o.id, 'succeeded'
         FROM orders o
         JOIN credit_accounts a ON a.user_id = o.user_id
         WHERE o.id = ? AND o.status = 'pending' AND o.fulfillment_token = ?`,
      )
      .bind(transactionId, order.id, claimToken),
    db
      .prepare(
        `UPDATE orders
         SET status = 'completed', stripe_payment_intent_id = COALESCE(?, stripe_payment_intent_id),
             fulfilled_at = CURRENT_TIMESTAMP, failure_reason = NULL,
             fulfillment_token = NULL, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND status = 'pending' AND fulfillment_token = ?
           AND EXISTS (
             SELECT 1 FROM credit_transactions
             WHERE id = ? AND related_order_id = ? AND type = 'topup'
               AND status = 'succeeded'
           )`,
      )
      .bind(stripePaymentIntentId, order.id, claimToken, transactionId, order.id),
  ]);

  const changes = results.map((result) => result.meta.changes);
  if (changes.every((count) => count === 1)) {
    const completed = await getStripeOrderBySessionId(db, stripeSessionId);
    if (!completed || completed.status !== 'completed') {
      throw new Error('Stripe fulfillment committed without a completed order.');
    }
    return { status: 'completed', order: completed, balance: await getBalance(db, order.user_id) };
  }

  const current = await getStripeOrderBySessionId(db, stripeSessionId);
  const currentTopup = current ? await getOrderTopup(db, current.id) : null;
  if (
    current?.status === 'completed'
    && currentTopup?.status === 'succeeded'
    && currentTopup.amount === current.credits_granted
  ) {
    return { status: 'already_completed', order: current, balance: await getBalance(db, current.user_id) };
  }

  // A no-op batch is expected for a losing concurrent caller. If the order is
  // still pending, remove only this caller's claim so a later retry can resume.
  await db
    .prepare(
      `UPDATE orders SET fulfillment_token = NULL, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND status = 'pending' AND fulfillment_token = ?`,
    )
    .bind(order.id, claimToken)
    .run();

  throw new Error(`Stripe fulfillment did not commit all invariants (changes: ${changes.join(',')}).`);
}
