import type { WorkerEnv } from '../env';
import { logError, logInfo } from '../observability';

export interface PrivateDailySnapshot {
  day: string; snapshot_at: string;
  current_bytes: number; history_bytes: number; pending_bytes: number; garbage_bytes: number;
  tracked_bytes: number; uncertain_bytes: number;
  pending_count: number; garbage_count: number; uncertain_count: number;
  stale_pending: number; stale_garbage: number; stale_uncertain: number; ledger_mismatch: number;
}

export async function readPrivateDaily(db: D1Database, day: string): Promise<PrivateDailySnapshot | null> {
  return db.prepare('SELECT * FROM private_ops_daily WHERE day = ?').bind(day).first<PrivateDailySnapshot>();
}

/** One atomic read/insert snapshot after 09 UTC. The mismatch trigger also
 * invalidates the physical baseline; a successful later scan does not
 * automatically attest it. No full-table scan on ordinary hourly checks. */
export async function capturePrivateDaily(db: D1Database, day: string, now = new Date()): Promise<PrivateDailySnapshot | null> {
  const existing = await readPrivateDaily(db, day);
  if (existing || day !== now.toISOString().slice(0, 10) || now.getUTCHours() < 9) return existing;
  await db.prepare(`
    WITH objects AS (
      SELECT COALESCE(SUM(CASE WHEN state = 'current' THEN byte_size ELSE 0 END), 0) AS current_bytes,
        COALESCE(SUM(CASE WHEN state = 'history' THEN byte_size ELSE 0 END), 0) AS history_bytes,
        COALESCE(SUM(CASE WHEN state = 'pending' THEN byte_size ELSE 0 END), 0) AS pending_bytes,
        COALESCE(SUM(CASE WHEN state = 'garbage' THEN byte_size ELSE 0 END), 0) AS garbage_bytes,
        COALESCE(SUM(byte_size), 0) AS all_bytes,
        COUNT(CASE WHEN state = 'pending' THEN 1 END) AS pending_count,
        COUNT(CASE WHEN state = 'garbage' THEN 1 END) AS garbage_count,
        COUNT(CASE WHEN state = 'pending' AND created_at <= datetime('now', '-1 hour') THEN 1 END) AS stale_pending,
        COUNT(CASE WHEN state = 'garbage' AND garbage_since <= datetime('now', '-24 hours') THEN 1 END) AS stale_garbage
      FROM private_project_objects
    ), debt AS (
      SELECT COALESCE(SUM(byte_size), 0) AS bytes, COUNT(*) AS n,
        COUNT(CASE WHEN created_at <= datetime('now', '-24 hours') THEN 1 END) AS stale
      FROM private_storage_uncertain
    )
    INSERT OR IGNORE INTO private_ops_daily(day, current_bytes, history_bytes, pending_bytes, garbage_bytes,
      tracked_bytes, uncertain_bytes, pending_count, garbage_count, uncertain_count,
      stale_pending, stale_garbage, stale_uncertain, ledger_mismatch)
    SELECT ?1, o.current_bytes, o.history_bytes, o.pending_bytes, o.garbage_bytes,
      s.tracked_bytes, s.uncertain_bytes, o.pending_count, o.garbage_count, d.n,
      o.stale_pending, o.stale_garbage, d.stale,
      CASE WHEN s.tracked_bytes <> o.all_bytes OR s.uncertain_bytes <> d.bytes THEN 1 ELSE 0 END
    FROM private_storage_budget s CROSS JOIN objects o CROSS JOIN debt d
    WHERE s.id = 1 AND ?1 = date('now')
  `).bind(day).run();
  const row = await readPrivateDaily(db, day);
  if (!row) throw new Error('Private daily snapshot unavailable');
  logInfo('private.daily_audit', { ...row });
  // Aggregate-only retention. Unsent alerts and immutable debt releases are
  // never pruned by this task.
  await db.batch([
    db.prepare("DELETE FROM private_ops_daily WHERE day < date('now', '-90 days')"),
    db.prepare("DELETE FROM private_budget_days WHERE day < date('now', '-90 days')"),
    db.prepare("DELETE FROM private_budget_alerts WHERE day < date('now', '-90 days') AND sent_at IS NOT NULL"),
  ]).catch(error => logError('private.reporting_prune_failed', error));
  return row;
}

export const PRIVATE_ALERT = {
  dailyCount: 1, dailyBytes: 2, storage: 4, physicalNotReady: 8,
  unmatched: 16, uncertainDebt: 32, staleCleanup: 64, ledgerMismatch: 128,
  inventoryFailed: 256, configInvalid: 512, auditFailed: 1024,
} as const;

// The existing fixed recipient/binding only. One accepted message per UTC
// day; durable unsent days retry hourly, oldest first, one attempt per UTC hour.
export async function maintainPrivateAlerts(env: WorkerEnv, day: string, mask: number): Promise<void> {
  if (env.PRIVATE_PROJECT_BUDGET_ALERT_EMAIL === 'false' || !env.GALLERY_REVIEW_EMAIL) return;
  if (mask) await env.DB.prepare(`
    INSERT INTO private_budget_alerts(day, reason_mask) VALUES (?, ?)
    ON CONFLICT(day) DO UPDATE SET reason_mask = reason_mask | excluded.reason_mask
    WHERE sent_at IS NULL
  `).bind(day, mask).run();
  const from = env.GALLERY_EMAIL_FROM?.trim(), to = env.GALLERY_EMAIL_TO?.trim();
  if (!from || !to) {
    if (mask) logError('private.budget_email_unconfigured', new Error('Missing email configuration'));
    return;
  }
  const lease = crypto.randomUUID();
  const row = await env.DB.prepare(`
    UPDATE private_budget_alerts SET lease_token = ?, lease_until = datetime('now', '+10 minutes')
    WHERE day = (SELECT day FROM private_budget_alerts WHERE sent_at IS NULL ORDER BY day LIMIT 1)
      AND sent_at IS NULL AND (lease_until IS NULL OR lease_until <= CURRENT_TIMESTAMP)
      AND NOT EXISTS (SELECT 1 FROM private_alert_dispatch
        WHERE id = 1 AND utc_hour >= strftime('%Y-%m-%dT%H', 'now'))
    RETURNING day, reason_mask
  `).bind(lease).first<{ day: string; reason_mask: number }>();
  if (!row) return;
  try {
    const reasons = Object.entries(PRIVATE_ALERT).filter(([, bit]) => (row.reason_mask & bit) !== 0).map(([name]) => name);
    const result = await env.GALLERY_REVIEW_EMAIL.send({
      from, to, subject: '[InkPoem] Private storage budget alert',
      text: 'UTC day: ' + row.day + '\n' + reasons.join('\n')
        + '\nReview private.budget_health and private.daily_audit in Workers Logs. Aggregate application indicators, not provider bills.',
    });
    if (!result?.messageId?.trim()) throw new Error('Missing email message ID');
    // Later reasons remain in logs; acknowledge provider acceptance by lease ownership.
    const changed = await env.DB.prepare(`
      UPDATE private_budget_alerts SET sent_at = CURRENT_TIMESTAMP, lease_until = NULL, lease_token = NULL
      WHERE day = ? AND lease_token = ? AND sent_at IS NULL
      RETURNING day
    `).bind(row.day, lease).first();
    if (!changed) throw new Error('Private alert lease lost during delivery');
    logInfo('private.budget_email_sent', { day: row.day });
  } catch (error) {
    logError('private.budget_email_failed', error, { day: row.day });
  }
}
