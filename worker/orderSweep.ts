import { fetchCheckoutSession, settlePaidSession } from './billing';
import { listUnsettledStripeOrders, markStripeOrderChecked, type Order } from './db';
import type { WorkerEnv } from './env';
import { logError } from './observability';

const SWEEP_LIMIT = 20;
const SWEEP_CONCURRENCY = 5;

export interface OrderSweepResult {
  /** Paid orders granted here because neither webhook nor return page did. */
  recovered: number;
  /** Orders whose payment state could not be determined or settled. */
  failed: number;
}

type CheckOutcome = 'recovered' | 'failed' | 'unchanged';

async function checkOrder(db: D1Database, order: Order, stripeSecretKey: string): Promise<CheckOutcome> {
  const stripeSessionId = order.stripe_session_id;
  try {
    const fetched = await fetchCheckoutSession(stripeSessionId, stripeSecretKey);
    if (!fetched.ok) throw new Error(fetched.error);

    if (fetched.session.payment_status === 'paid') {
      const result = await settlePaidSession(db, order, fetched.session, {
        eventId: `sweep:${stripeSessionId}`,
        eventType: 'checkout.sweep',
      });
      if (result.status !== 'completed') return 'unchanged';
      logError('billing.paid_order_recovered', new Error('Paid order was not settled by its webhook.'), {
        stripeSessionId,
      });
      return 'recovered';
    }

    await markStripeOrderChecked(db, order.id);
    return 'unchanged';
  } catch (error) {
    logError('billing.order_check_failed', error, { stripeSessionId });
    await markStripeOrderChecked(db, order.id)
      .catch((markError) => logError('billing.order_check_mark_failed', markError, { stripeSessionId }));
    return 'failed';
  }
}

/**
 * Asks Stripe about pending orders instead of waiting to be told. Without this,
 * a customer whose webhook was lost and who closed the return page would have
 * paid for nothing, and no reconciliation count would show it.
 */
export async function sweepUnsettledOrders(env: WorkerEnv): Promise<OrderSweepResult> {
  const result: OrderSweepResult = { recovered: 0, failed: 0 };
  const stripeSecretKey = env.STRIPE_SECRET_KEY;
  // Without Stripe no checkout can have been created in this environment.
  if (!stripeSecretKey) return result;

  const orders = await listUnsettledStripeOrders(env.DB, SWEEP_LIMIT);
  for (let start = 0; start < orders.length; start += SWEEP_CONCURRENCY) {
    const batch = orders.slice(start, start + SWEEP_CONCURRENCY);
    const outcomes = await Promise.all(batch.map((order) => checkOrder(env.DB, order, stripeSecretKey)));
    for (const outcome of outcomes) {
      if (outcome !== 'unchanged') result[outcome] += 1;
    }
  }
  return result;
}
