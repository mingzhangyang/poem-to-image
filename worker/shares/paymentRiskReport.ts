/** Aggregate application observations by receipt week, not Stripe financial
 * events or an account census. Separate refund objects from charge summaries
 * because one refund can emit both. Do not sum observed amounts. */
export async function weeklyPaymentRiskLines(db: D1Database, start: string, end: string): Promise<string[]> {
  const row = await db.prepare(`
    WITH week AS (SELECT kind, object_id, livemode, association FROM billing_risk_events
      WHERE received_at >= ?1 AND received_at < ?2)
    SELECT s.started_at,
      (SELECT COUNT(*) FROM week) AS events,
      (SELECT COUNT(*) FROM week WHERE livemode = 1) AS liveEvents,
      (SELECT COUNT(*) FROM (SELECT DISTINCT object_id, livemode FROM week WHERE kind = 'refund')) AS refunds,
      (SELECT COUNT(*) FROM (SELECT DISTINCT object_id, livemode FROM week WHERE kind = 'charge_refund')) AS chargeSummaries,
      (SELECT COUNT(*) FROM (SELECT DISTINCT object_id, livemode FROM week WHERE kind = 'dispute')) AS disputes,
      (SELECT COUNT(*) FROM week WHERE association <> 'matched') AS unlinked,
      (SELECT COUNT(*) FROM billing_risk_events e WHERE NOT EXISTS
        (SELECT 1 FROM billing_risk_reviews r WHERE r.event_id = e.event_id)) AS unreviewed,
      (SELECT COUNT(*) FROM billing_risk_notifications WHERE sent_at IS NULL) AS unsent
    FROM billing_risk_state s WHERE id = 1
  `).bind(start, end).first<{ started_at: string; events: number; liveEvents: number; refunds: number; chargeSummaries: number; disputes: number; unlinked: number; unreviewed: number; unsent: number }>();
  if (!row) throw new Error('Payment risk reporting unavailable');
  return [
    'PAYMENT RISK — signed Stripe observations',
    ...(row.started_at.slice(0, 10) >= end ? ['Completed-week observations: unavailable (local accounting began ' + row.started_at + ' UTC).']
      : [...(row.started_at >= start ? ['Partial week: local accounting began ' + row.started_at + ' UTC.'] : []),
        'Events received in completed week: ' + row.events + ' (live ' + row.liveEvents + ', test ' + (row.events - row.liveEvents) + ')',
        'Distinct observed refund objects: ' + row.refunds + '; refunded charge summaries: ' + row.chargeSummaries + '; dispute objects: ' + row.disputes,
        'Unlinked/mismatched events: ' + row.unlinked + '; refund and charge-summary counts overlap; do not add them.']),
    'Unreviewed event records now: ' + row.unreviewed + '; unsent risk notifications: ' + row.unsent,
    'Only events actually delivered to this Worker are counted; verify subscriptions, history and current status in Stripe. Not financial totals.',
  ];
}
