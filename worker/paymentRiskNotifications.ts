import type { WorkerEnv } from './env';
import { logError, logInfo } from './observability';

const BATCH = 20;

/** One bounded aggregate mail attempt per UTC hour, shared across cron
 * deliveries. Durable unsent event notifications survive midnight, and
 * only provider acceptance with a message ID acknowledges the exact batch.
 * A crash after acceptance and before D1 acknowledgement may duplicate. */
export async function drainPaymentRiskAlerts(env: WorkerEnv): Promise<void> {
  const db = env.DB;
  if (env.BILLING_RISK_ALERT_EMAIL === 'false' || !env.GALLERY_REVIEW_EMAIL) return;
  const oldest = await db.prepare(`
    SELECT queued_at FROM billing_risk_notifications WHERE sent_at IS NULL
    ORDER BY queued_at, event_id LIMIT 1
  `).first<{ queued_at: string }>();
  if (!oldest) return;
  const queued = Date.parse(oldest.queued_at.replace(' ', 'T') + 'Z');
  if (Date.now() - queued >= 2 * 3600_000) logError('billing.risk_alert_backlog', new Error('Unsent risk alerts older than two hours'));
  const from = env.GALLERY_EMAIL_FROM?.trim(), to = env.GALLERY_EMAIL_TO?.trim();
  if (!from || !to) {
    logError('billing.risk_email_unconfigured', new Error('Missing email configuration'));
    return;
  }
  const token = crypto.randomUUID();
  const lease = await db.prepare(`
    UPDATE billing_risk_state SET dispatch_hour = strftime('%Y-%m-%dT%H', 'now'),
      lease_token = ?, lease_until = datetime('now', '+10 minutes')
    WHERE id = 1 AND (dispatch_hour IS NULL OR dispatch_hour < strftime('%Y-%m-%dT%H', 'now'))
      AND (lease_until IS NULL OR lease_until <= CURRENT_TIMESTAMP)
    RETURNING id
  `).bind(token).first();
  if (!lease) return;
  try {
    const { results } = await db.prepare(`
      SELECT n.event_id, e.kind, e.association, e.livemode FROM billing_risk_notifications n
      JOIN billing_risk_events e ON e.event_id = n.event_id WHERE n.sent_at IS NULL
      ORDER BY n.queued_at, n.event_id LIMIT ?
    `).bind(BATCH).all<{ event_id: string; kind: string; association: string; livemode: number }>();
    if (!results.length) return;
    const count = (kind: string) => results.filter(row => row.kind === kind).length;
    const result = await env.GALLERY_REVIEW_EMAIL.send({
      from, to, subject: '[InkPoem] Payment risk events require review',
      text: [
        'New signed Stripe event observations: ' + results.length,
        'Refund events: ' + count('refund') + '; charge refund summaries: ' + count('charge_refund') + '; dispute events: ' + count('dispute'),
        'Live / test observations: ' + results.filter(row => row.livemode === 1).length + ' / ' + results.filter(row => row.livemode === 0).length,
        'Unlinked or mismatched: ' + results.filter(row => row.association !== 'matched').length,
        'Review the restricted D1 payment risk queue and Stripe Dashboard using the operations runbook.',
        'Event counts are not unique refunds/disputes or financial totals. No automatic credits, entitlement or payment changes were made.',
      ].join('\n'),
    });
    if (!result?.messageId?.trim()) throw new Error('Missing email message ID');
    const acknowledged = await db.prepare(`
      UPDATE billing_risk_notifications SET sent_at = CURRENT_TIMESTAMP
      WHERE sent_at IS NULL AND event_id IN (SELECT value FROM json_each(?1))
        AND EXISTS (SELECT 1 FROM billing_risk_state WHERE id = 1 AND lease_token = ?2)
      RETURNING event_id
    `).bind(JSON.stringify(results.map(row => row.event_id)), token).all();
    if (acknowledged.results.length !== results.length) throw new Error('Payment risk alert lease lost');
    logInfo('billing.risk_email_sent', { count: results.length });
  } catch (error) {
    logError('billing.risk_email_failed', error);
  } finally {
    await db.prepare('UPDATE billing_risk_state SET lease_token = NULL, lease_until = NULL WHERE id = 1 AND lease_token = ?')
      .bind(token).run().catch(error => logError('billing.risk_lease_release_failed', error));
  }
}
