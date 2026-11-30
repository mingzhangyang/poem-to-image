export interface OperationalHealth {
  paidPendingOrders: number;
  reviewItems: number;
  billingInvariantFailures: number;
  staleGenerationReservations: number;
  /** Unsent gallery review emails older than two hourly retry runs. */
  staleGalleryNotifications: number;
}

async function countQuery(db: D1Database, sql: string): Promise<number> {
  const row = await db.prepare(sql).first<{ count: number }>();
  return row?.count ?? 0;
}

export async function getOperationalHealth(db: D1Database): Promise<OperationalHealth> {
  const [
    paidPendingOrders, reviewOrders, reviewEvents, billingInvariantFailures, staleGenerationReservations,
    staleGalleryNotifications,
  ] = await Promise.all([
    countQuery(
      db,
      `SELECT COUNT(*) AS count FROM orders
       WHERE status = 'pending' AND payment_confirmed_at IS NOT NULL
         AND payment_confirmed_at < datetime('now', '-15 minutes')`,
    ),
    countQuery(db, "SELECT COUNT(*) AS count FROM orders WHERE status = 'needs_review'"),
    countQuery(db, "SELECT COUNT(*) AS count FROM billing_events WHERE status = 'needs_review'"),
    countQuery(
      db,
      `SELECT COUNT(*) AS count
       FROM orders o
       LEFT JOIN credit_transactions t
         ON t.related_order_id = o.id AND t.type = 'topup'
       WHERE (o.status = 'completed' AND (
         t.id IS NULL OR t.status != 'succeeded' OR t.amount != o.credits_granted
       )) OR (o.status = 'pending' AND t.id IS NOT NULL)`,
    ),
    countQuery(
      db,
      `SELECT COUNT(*) AS count FROM generation_requests
       WHERE status = 'pending' AND reserved_at IS NOT NULL
         AND reserved_at < datetime('now', '-30 minutes')`,
    ),
    countQuery(
      db,
      `SELECT COUNT(*) AS count FROM gallery_notifications
       WHERE sent_at IS NULL AND created_at < datetime('now', '-2 hours')`,
    ),
  ]);

  return {
    paidPendingOrders,
    reviewItems: reviewOrders + reviewEvents,
    billingInvariantFailures,
    staleGenerationReservations,
    staleGalleryNotifications,
  };
}
