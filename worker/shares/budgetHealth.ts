import type { WorkerEnv } from '../env';
import { CREATOR_EXPIRY_SQL } from '../db/creatorEntitlements';
import { logError, logInfo } from '../observability';
import { readBudgetUsage, readShareBudgets, type ShareBudgets } from './budgets';
import { available } from './common';
import { sendWeeklyShareSummary, shouldRunDailyReport } from './weeklyReport';

export interface ShareHealth {
  anonymousLive: number; freeLive: number; creatorLive: number;
  temporaryLive: number; permanentLive: number;
  liveMeasuredBytes: number; liveUnknown: number;
  cleanupBytes: number; cleanupUnknown: number; cleanupCount: number;
  reservedBytes: number; reservedUnknown: number; reservedCount: number;
  staleCleanupCount: number; staleAttemptCount: number; canonicalAttemptCount: number;
  ledgerMismatch: number;
}

/** Only daily reporting scans the share tables, never admission. Compute
 * the independent ledger audit in one statement/snapshot to avoid races. */
export async function readShareHealth(db: D1Database, cleanupHours: number): Promise<ShareHealth> {
  const row = await db.prepare(`
    WITH live AS (
      SELECT * FROM shared_artworks WHERE published_at IS NOT NULL AND revoked_at IS NULL
        AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
    ), owners AS (
      SELECT DISTINCT owner_user_id FROM live WHERE owner_user_id IS NOT NULL
    ), tiers AS (
      SELECT x.owner_user_id, CASE WHEN (${CREATOR_EXPIRY_SQL.replace('?', 'x.owner_user_id')}) > CURRENT_TIMESTAMP
        THEN 1 ELSE 0 END AS creator FROM owners x
    ), physical AS (
      SELECT * FROM shared_artworks WHERE published_at IS NOT NULL AND assets_deleted_at IS NULL
    ), attempts AS (
      SELECT a.*,
        CASE WHEN s.image_key = a.image_key OR s.card_key = a.card_key THEN 1 ELSE 0 END AS canonical,
        CASE WHEN s.id IS NOT NULL AND s.revoked_at IS NULL AND s.published_at IS NULL
          AND (s.expires_at IS NULL OR s.expires_at > CURRENT_TIMESTAMP)
          AND a.released_at IS NULL AND a.created_at > datetime('now', '-60 minutes') THEN 1 ELSE 0 END AS active
      FROM shared_artwork_upload_attempts a LEFT JOIN shared_artworks s ON s.id = a.share_id
    ), cleanup AS (
      SELECT storage_bytes AS bytes, COALESCE(revoked_at, expires_at, created_at) AS since FROM physical
        WHERE revoked_at IS NOT NULL OR expires_at <= CURRENT_TIMESTAMP
      UNION ALL
      SELECT reserved_bytes, COALESCE(released_at, created_at) FROM attempts WHERE canonical = 0 AND active = 0
    )
    SELECT
      (SELECT COUNT(*) FROM live WHERE owner_user_id IS NULL) AS anonymousLive,
      (SELECT COUNT(*) FROM live s JOIN tiers t ON t.owner_user_id = s.owner_user_id WHERE t.creator = 0) AS freeLive,
      (SELECT COUNT(*) FROM live s JOIN tiers t ON t.owner_user_id = s.owner_user_id WHERE t.creator = 1) AS creatorLive,
      (SELECT COUNT(*) FROM live WHERE expires_at IS NOT NULL) AS temporaryLive,
      (SELECT COUNT(*) FROM live WHERE expires_at IS NULL) AS permanentLive,
      (SELECT COALESCE(SUM(storage_bytes), 0) FROM live) AS liveMeasuredBytes,
      (SELECT COUNT(*) FROM live WHERE storage_bytes IS NULL) AS liveUnknown,
      (SELECT COALESCE(SUM(bytes), 0) FROM cleanup) AS cleanupBytes,
      (SELECT COUNT(*) FROM cleanup WHERE bytes IS NULL) AS cleanupUnknown,
      (SELECT COUNT(*) FROM cleanup) AS cleanupCount,
      (SELECT COALESCE(SUM(reserved_bytes), 0) FROM attempts WHERE active = 1 AND canonical = 0) AS reservedBytes,
      (SELECT COUNT(*) FROM attempts WHERE active = 1 AND canonical = 0 AND reserved_bytes IS NULL) AS reservedUnknown,
      (SELECT COUNT(*) FROM attempts WHERE active = 1 AND canonical = 0) AS reservedCount,
      (SELECT COUNT(*) FROM cleanup WHERE since <= datetime('now', '-' || ?1 || ' hours')) AS staleCleanupCount,
      (SELECT COUNT(*) FROM attempts WHERE created_at <= datetime('now', '-' || ?1 || ' hours')) AS staleAttemptCount,
      (SELECT COUNT(*) FROM attempts WHERE canonical = 1) AS canonicalAttemptCount,
      CASE WHEN s.published_bytes <> (SELECT COALESCE(SUM(storage_bytes), 0) FROM physical)
        OR s.published_unknown <> (SELECT COUNT(*) FROM physical WHERE storage_bytes IS NULL)
        OR s.attempt_bytes <> (SELECT COALESCE(SUM(reserved_bytes), 0) FROM attempts)
        OR s.attempt_unknown <> (SELECT COUNT(*) FROM attempts WHERE reserved_bytes IS NULL)
        THEN 1 ELSE 0 END AS ledgerMismatch
    FROM share_storage_budget s WHERE s.id = 1
  `).bind(cleanupHours).first<ShareHealth>();
  if (!row) throw new Error('Share budget health unavailable');
  return row;
}

interface InventoryState {
  inventory_revision: number; inventory_cursor: string | null; inventory_started_at: string | null;
  inventory_bytes: number; inventory_objects: number; inventory_completed_at: string | null;
  inventory_completed_bytes: number | null; inventory_completed_objects: number | null;
  inventory_previous_at: string | null; inventory_previous_bytes: number | null;
}

/** Optional read-only R2 inventory: one bounded LIST page per cron, with a
 * revision CAS to prevent duplicate cron deliveries double-counting a page.
 * This is an observed sweep, not an atomic snapshot or provider billing data. */
export async function advanceShareInventory(env: WorkerEnv): Promise<void> {
  if (!available(env)) return;
  const state = await env.DB.prepare(`
    SELECT inventory_revision, inventory_cursor, inventory_started_at, inventory_bytes,
      inventory_objects, inventory_completed_at, inventory_completed_bytes, inventory_completed_objects,
      inventory_previous_at, inventory_previous_bytes FROM share_storage_budget WHERE id = 1
  `).first<InventoryState>();
  if (!state) throw new Error('Share inventory state unavailable');
  // Start at most one new sweep per seven days; keep making bounded progress
  // on an already-started sweep at the hourly maintenance cadence.
  const sevenDaysAgo = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10);
  if (!state.inventory_started_at && state.inventory_completed_at
    && state.inventory_completed_at.slice(0, 10) > sevenDaysAgo) return;
  const page = await env.ARTWORKS.list({ prefix: 'shares/', limit: 1000, cursor: state.inventory_cursor ?? undefined });
  const bytes = state.inventory_bytes + page.objects.reduce((sum, object) => sum + object.size, 0);
  const count = state.inventory_objects + page.objects.length;
  const start = state.inventory_started_at ?? new Date().toISOString();
  if (page.truncated) {
    if (!page.cursor || page.cursor === state.inventory_cursor) throw new Error('Invalid share inventory cursor');
    await env.DB.prepare(`
      UPDATE share_storage_budget SET inventory_revision = inventory_revision + 1,
        inventory_cursor = ?, inventory_started_at = ?, inventory_bytes = ?, inventory_objects = ?
      WHERE id = 1 AND inventory_revision = ?
    `).bind(page.cursor, start, bytes, count, state.inventory_revision).run();
  } else {
    const changed = await env.DB.prepare(`
      UPDATE share_storage_budget SET inventory_revision = inventory_revision + 1,
        inventory_cursor = NULL, inventory_started_at = NULL, inventory_bytes = 0, inventory_objects = 0,
        inventory_previous_at = inventory_completed_at, inventory_previous_bytes = inventory_completed_bytes,
        inventory_completed_at = CURRENT_TIMESTAMP, inventory_completed_bytes = ?, inventory_completed_objects = ?
      WHERE id = 1 AND inventory_revision = ?
    `).bind(bytes, count, state.inventory_revision).run();
    if (changed.meta.changes === 1) logInfo('share.inventory_completed', {
      bytes, objects: count, sweepStartedAt: start,
      previousBytes: state.inventory_completed_bytes, previousCompletedAt: state.inventory_completed_at,
      changeBytes: state.inventory_completed_bytes === null ? null : bytes - state.inventory_completed_bytes,
    });
  }
}

function percentage(used: number, max: number | null): number | null {
  return max === null ? null : max === 0 ? 100 : Math.round(100 * (used / max));
}

/** Fixed existing email binding, one accepted message per UTC day. A short
 * lease permits retry after failure; a provider-success/D1-failure race may
 * duplicate mail. Neither message nor logs contain any user identifiers. */
async function sendShareBudgetAlert(env: WorkerEnv, budget: ShareBudgets, day: string, reasons: string[]): Promise<void> {
  if (!budget.alertEmail || !env.GALLERY_REVIEW_EMAIL) return;
  const from = env.GALLERY_EMAIL_FROM?.trim(), to = env.GALLERY_EMAIL_TO?.trim();
  if (!from || !to) { logError('share.budget_email_unconfigured', new Error('Missing email configuration')); return; }
  const lease = crypto.randomUUID();
  await env.DB.prepare('INSERT OR IGNORE INTO share_budget_days(day) VALUES (?)').bind(day).run();
  const row = await env.DB.prepare(`
    UPDATE share_budget_days SET alert_lease_token = ?, alert_lease_until = datetime('now', '+10 minutes')
    WHERE day = ? AND alert_sent_at IS NULL AND (alert_lease_until IS NULL OR alert_lease_until <= CURRENT_TIMESTAMP)
    RETURNING day
  `).bind(lease, day).first();
  if (!row) return;
  try {
    const result = await env.GALLERY_REVIEW_EMAIL.send({
      from, to, subject: '[InkPoem] Public sharing budget alert',
      text: 'UTC day: ' + day + '\n' + reasons.join('\n') + '\nReview share.budget_health in Workers Logs and the operations runbook. These are internal usage indicators, not provider invoices.',
    });
    if (!result?.messageId?.trim()) throw new Error('Missing email message ID');
    await env.DB.prepare(`
      UPDATE share_budget_days SET alert_sent_at = CURRENT_TIMESTAMP, alert_lease_until = NULL, alert_lease_token = NULL
      WHERE day = ? AND alert_lease_token = ?
    `).bind(day, lease).run();
  } catch (error) {
    logError('share.budget_email_failed', error);
  }
}

export async function maintainShareBudgets(env: WorkerEnv, now = new Date()): Promise<void> {
  const config = readShareBudgets(env);
  // Hourly: only two indexed ledger rows; no scan of individual artworks,
  // Creator orders or attempt history. Admission itself remains real-time.
  const u = await readBudgetUsage(env.DB);
  const physicalKnownUpper = u.published_bytes + u.attempt_bytes;
  const usagePercent = {
    dailyCountPercent: percentage(u.upload_attempts, config.dailyCount),
    dailyBytesPercent: percentage(u.upload_bytes, config.dailyBytes),
    anonymousCountPercent: percentage(u.anonymous_attempts, config.anonymousCount),
    anonymousBytesPercent: percentage(u.anonymous_bytes, config.anonymousBytes),
    storagePercent: percentage(physicalKnownUpper, config.storageBytes),
  };
  const reasons = Object.entries(usagePercent).filter(([, value]) => value !== null && value >= config.alertPercent).map(([name]) => name);
  if (config.storageBytes !== null && (u.published_unknown || u.attempt_unknown)) reasons.push('unknownPhysicalBytes');
  if (u.unknown_uploads && config.dailyBytes !== null || u.unknown_anonymous_uploads && config.anonymousBytes !== null) reasons.push('unknownDailyBytes');

  // The daily scan and snapshot write are independent of the cheap hourly
  // threshold check. Store the audit reasons atomically with the snapshot;
  // retries after a failed delivery do not need to scan the share tables.
  if (shouldRunDailyReport(u.day, u.snapshot_at, now)) {
    try {
      const health = await readShareHealth(env.DB, config.cleanupHours);
      const staleCleanup = health.staleCleanupCount > 0 || health.staleAttemptCount > 0;
      const ledgerMismatch = health.ledgerMismatch > 0;
      if (staleCleanup) reasons.push('staleCleanup');
      if (ledgerMismatch) reasons.push('ledgerMismatch');
      const previous = await env.DB.prepare(`
        SELECT measured_storage_snapshot FROM share_budget_days
        WHERE day < ? AND measured_storage_snapshot IS NOT NULL ORDER BY day DESC LIMIT 1
      `).bind(u.day).first<{ measured_storage_snapshot: number }>();
      const fields = {
        ...u, ...health, ...usagePercent, physicalKnownUpper, paused: config.paused,
        measuredPublishedChangeBytes: previous ? u.published_bytes - previous.measured_storage_snapshot : null,
        alert: reasons.length > 0,
      };
      logInfo('share.budget_health', fields);
      await env.DB.prepare(`
        INSERT INTO share_budget_days(day, measured_storage_snapshot, snapshot_at, audit_stale_cleanup, audit_ledger_mismatch)
        VALUES (?, ?, CURRENT_TIMESTAMP, ?, ?)
        ON CONFLICT(day) DO UPDATE SET measured_storage_snapshot = excluded.measured_storage_snapshot,
          snapshot_at = excluded.snapshot_at,
          audit_stale_cleanup = MAX(share_budget_days.audit_stale_cleanup, excluded.audit_stale_cleanup),
          audit_ledger_mismatch = MAX(share_budget_days.audit_ledger_mismatch, excluded.audit_ledger_mismatch)
      `).bind(u.day, u.published_bytes, Number(staleCleanup), Number(ledgerMismatch)).run();
      // Weekly delivery uses the existing daily health scan, not an additional
      // hourly scan. Failed delivery is retried on the next daily report.
      await sendWeeklyShareSummary(env, config, u, health).catch(error => logError('share.weekly_summary_failed', error));
      // Aggregate rows only; existing IDs and tombstones are never pruned here.
      await env.DB.batch([
        env.DB.prepare("DELETE FROM share_budget_days WHERE day < date('now', '-90 days')"),
        env.DB.prepare("DELETE FROM share_weekly_reports WHERE week_start < date('now', '-90 days')"),
      ]).catch(error => logError('share.reporting_prune_failed', error));
    } catch (error) {
      logError('share.budget_health_failed', error);
    }
  } else if (u.snapshot_at !== null && config.alertEmail && env.GALLERY_REVIEW_EMAIL) {
    // A single indexed lookup, only for a completed daily audit with email
    // enabled. Retain pending reasons until a message is accepted that day.
    try {
      const pending = await env.DB.prepare(`
        SELECT audit_stale_cleanup, audit_ledger_mismatch FROM share_budget_days
        WHERE day = ? AND alert_sent_at IS NULL
      `).bind(u.day).first<{ audit_stale_cleanup: number; audit_ledger_mismatch: number }>();
      if (pending?.audit_stale_cleanup) reasons.push('staleCleanup');
      if (pending?.audit_ledger_mismatch) reasons.push('ledgerMismatch');
    } catch (error) {
      logError('share.budget_health_failed', error);
    }
  }
  if (reasons.length) {
    logError('share.budget_alert', new Error('Public sharing budget requires attention'), { reasons: reasons.join(',') });
    await sendShareBudgetAlert(env, config, u.day, reasons).catch(error => logError('share.budget_email_failed', error));
  }
  if (config.inventory) await advanceShareInventory(env);
}
