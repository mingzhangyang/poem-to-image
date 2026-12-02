import type { WorkerEnv } from '../env';
import { logError, logInfo } from '../observability';
import type { ShareHealth } from './budgetHealth';
import type { BudgetUsage, ShareBudgets } from './budgets';
import { weeklyBusinessLines, weeklyPrivateBudgetLines } from './businessReport';
import { weeklyPaymentRiskLines } from './paymentRiskReport';

const DAY_MS = 86400_000;

/** A stable UTC schedule, independent of local time and DST. */
export function shouldRunDailyReport(day: string, snapshotAt: string | null, now = new Date()): boolean {
  return day === now.toISOString().slice(0, 10) && now.getUTCHours() >= 9 && snapshotAt === null;
}

/** The last completed Monday-Sunday UTC week; end is exclusive. */
export function completedWeek(day: string): { start: string; end: string } {
  const date = new Date(day + 'T00:00:00Z');
  const monday = date.getTime() - ((date.getUTCDay() + 6) % 7) * DAY_MS;
  return {
    start: new Date(monday - 7 * DAY_MS).toISOString().slice(0, 10),
    end: new Date(monday).toISOString().slice(0, 10),
  };
}

function weeklyEnabled(env: WorkerEnv): boolean {
  return env.SHARE_WEEKLY_SUMMARY_EMAIL !== 'false' && Boolean(env.GALLERY_REVIEW_EMAIL);
}

/**
 * Reuse the existing outcome event, with a uniform 10% sample for the email.
 * Avoid a full additional D1 write on every request, particularly during
 * abuse. Counts are sample observations, not complete traffic statistics.
 * No sample write may change a successful or failed publication response.
 */
export async function sampleShareOutcome(env: WorkerEnv, status: number, code?: string, random = Math.random()): Promise<void> {
  if (!weeklyEnabled(env) || !env.DB || random >= 0.1) return;
  const quota = code === 'SHARE_QUOTA_EXCEEDED' || code === 'SHARE_DAILY_BUDGET_EXCEEDED'
    || code === 'SHARE_STORAGE_BUDGET_EXCEEDED';
  try {
    await env.DB.prepare(`
      INSERT INTO share_budget_days(day, outcome_samples, outcome_server_errors, outcome_quota_rejections, outcome_rate_limits)
      VALUES (date('now'), 1, ?, ?, ?)
      ON CONFLICT(day) DO UPDATE SET outcome_samples = outcome_samples + 1,
        outcome_server_errors = outcome_server_errors + excluded.outcome_server_errors,
        outcome_quota_rejections = outcome_quota_rejections + excluded.outcome_quota_rejections,
        outcome_rate_limits = outcome_rate_limits + excluded.outcome_rate_limits
    `).bind(status >= 500 ? 1 : 0, quota ? 1 : 0, code === 'RATE_LIMITED' ? 1 : 0).run();
  } catch (error) {
    logError('share.outcome_sample_failed', error);
  }
}

interface WeeklyTotals {
  upload_attempts: number; anonymous_attempts: number; upload_bytes: number; anonymous_bytes: number;
  published_count: number; unknown_uploads: number; unknown_anonymous_uploads: number;
  peak_attempts: number; peak_bytes: number; peak_anonymous_attempts: number; peak_anonymous_bytes: number;
  outcome_samples: number; outcome_server_errors: number; outcome_quota_rejections: number; outcome_rate_limits: number;
}

const byteText = (bytes: number) => (bytes / 1_000_000).toFixed(3) + ' MB (' + bytes.toLocaleString('en-US') + ' bytes)';
const capText = (used: number, cap: number | null) => cap === null ? 'not configured'
  : cap === 0 ? 'paused (0 limit)' : (100 * used / cap).toFixed(1) + '%';
const sampleText = (count: number, total: number) => total < 20
  ? count + '/' + total + ' sampled (too few for a useful rate)'
  : (100 * count / total).toFixed(1) + '% (' + count + '/' + total + ' sampled)';

async function weeklyBody(env: WorkerEnv, config: ShareBudgets, u: BudgetUsage, health: ShareHealth,
    start: string, end: string): Promise<string> {
  const totals = await env.DB.prepare(`
    SELECT COALESCE(SUM(upload_attempts), 0) AS upload_attempts,
      COALESCE(SUM(anonymous_attempts), 0) AS anonymous_attempts,
      COALESCE(SUM(upload_bytes), 0) AS upload_bytes,
      COALESCE(SUM(anonymous_bytes), 0) AS anonymous_bytes,
      COALESCE(SUM(published_count), 0) AS published_count,
      COALESCE(SUM(unknown_uploads), 0) AS unknown_uploads,
      COALESCE(SUM(unknown_anonymous_uploads), 0) AS unknown_anonymous_uploads,
      COALESCE(MAX(upload_attempts), 0) AS peak_attempts,
      COALESCE(MAX(upload_bytes), 0) AS peak_bytes,
      COALESCE(MAX(anonymous_attempts), 0) AS peak_anonymous_attempts,
      COALESCE(MAX(anonymous_bytes), 0) AS peak_anonymous_bytes,
      COALESCE(SUM(outcome_samples), 0) AS outcome_samples,
      COALESCE(SUM(outcome_server_errors), 0) AS outcome_server_errors,
      COALESCE(SUM(outcome_quota_rejections), 0) AS outcome_quota_rejections,
      COALESCE(SUM(outcome_rate_limits), 0) AS outcome_rate_limits
    FROM share_budget_days WHERE day >= ? AND day < ?
  `).bind(start, end).first<WeeklyTotals>();
  if (!totals) throw new Error('Weekly aggregate unavailable');
  const { results: snapshots } = await env.DB.prepare(`
    SELECT day, snapshot_at, measured_storage_snapshot FROM share_budget_days
    WHERE day >= ? AND day < ? AND measured_storage_snapshot IS NOT NULL ORDER BY day
  `).bind(start, end).all<{ day: string; snapshot_at: string; measured_storage_snapshot: number }>();
  const first = snapshots[0], last = snapshots[snapshots.length - 1];
  const privateUsage = await env.DB.prepare(`
    SELECT
      (SELECT COUNT(*) FROM private_projects WHERE deleted_at IS NULL) AS active,
      (SELECT COUNT(*) FROM private_projects WHERE created_at >= ?1 AND created_at < ?2) AS created,
      COALESCE(SUM(CASE WHEN state IN ('current', 'history') THEN byte_size ELSE 0 END), 0) AS used,
      COALESCE(SUM(CASE WHEN state = 'pending' THEN byte_size ELSE 0 END), 0) AS pending,
      COALESCE(SUM(CASE WHEN state = 'garbage' THEN byte_size ELSE 0 END), 0) AS garbage
    FROM private_project_objects
  `).bind(start, end).first<{ active: number; created: number; used: number; pending: number; garbage: number }>();
  if (!privateUsage) throw new Error('Private storage aggregate unavailable');
  const inventory = await env.DB.prepare(`
    SELECT inventory_completed_at, inventory_completed_bytes, inventory_completed_objects
    FROM share_storage_budget WHERE id = 1
  `).first<{ inventory_completed_at: string | null; inventory_completed_bytes: number | null; inventory_completed_objects: number | null }>();
  // An unavailable new section must not suppress the existing operations email.
  // Do not present a failed aggregate as zero, or log raw database errors.
  const business = await weeklyBusinessLines(env.DB, start, end).catch(error => {
    logError('ops.weekly_business_failed', error);
    return ['ACCOUNTS, CREATOR, BILLING AND AI — aggregate unavailable'];
  });
  const risk = await weeklyPaymentRiskLines(env.DB, start, end).catch(error => {
    logError('ops.weekly_payment_risk_failed', error);
    return ['PAYMENT RISK — aggregate unavailable'];
  });
  const privateBudget = await weeklyPrivateBudgetLines(env, start, end).catch(error => {
    logError('ops.weekly_private_budget_failed', error);
    return ['PRIVATE STORAGE BUDGET — aggregate unavailable'];
  });
  const knownPhysical = u.published_bytes + u.attempt_bytes;
  const anonymous = health.anonymousLive, free = health.freeLive, creator = health.creatorLive;
  const total = anonymous + free + creator;
  const mix = (count: number) => count + (total ? ' (' + (100 * count / total).toFixed(1) + '%)' : '');
  return [
    'InkPoem weekly operations summary',
    'Completed week (UTC): ' + start + ' to ' + new Date(Date.parse(end + 'T00:00:00Z') - DAY_MS).toISOString().slice(0, 10),
    'Current storage/health snapshot: ' + u.day + ' UTC (not a week-end snapshot)',
    ...(u.started_day >= start ? ['Partial coverage: public budget accounting began ' + u.started_day + ' UTC; migration day may be incomplete.'] : []),
    '',
    'PUBLIC SHARING — completed week',
    'New published links: ' + totals.published_count,
    'Admitted upload attempts: ' + totals.upload_attempts + ' (anonymous: ' + totals.anonymous_attempts + ')',
    'Reserved upload bytes: ' + byteText(totals.upload_bytes) + ' (anonymous: ' + byteText(totals.anonymous_bytes) + ')',
    'Unknown upload sizes: ' + totals.unknown_uploads + ' (anonymous: ' + totals.unknown_anonymous_uploads + ')',
    'Peak daily count / current cap: ' + capText(totals.peak_attempts, config.dailyCount),
    'Peak daily bytes / current cap: ' + capText(totals.peak_bytes, config.dailyBytes),
    'Peak anonymous count / current cap: ' + capText(totals.peak_anonymous_attempts, config.anonymousCount),
    'Peak anonymous bytes / current cap: ' + capText(totals.peak_anonymous_bytes, config.anonymousBytes),
    'Peak percentages compare historical usage with current limits; not historical limit utilization.',
    '',
    'CURRENT PUBLIC STORAGE',
    'Active links: ' + total + '; anonymous ' + mix(anonymous) + '; free ' + mix(free) + '; Creator ' + mix(creator),
    'Temporary: ' + health.temporaryLive + '; permanent: ' + health.permanentLive,
    'Known live bytes: ' + byteText(health.liveMeasuredBytes) + '; unknown live sizes: ' + health.liveUnknown,
    'Tracked physical reservation (known portion, may double-count canonical attempts): ' + byteText(knownPhysical),
    'Unknown physical entries: ' + (u.published_unknown + u.attempt_unknown) + '; current cap usage (known portion): ' + capText(knownPhysical, config.storageBytes),
    'Daily measured canonical storage trend: ' + (first && last && snapshots.length >= 2
      ? byteText(last.measured_storage_snapshot - first.measured_storage_snapshot) + ' (' + first.day + ' to ' + last.day + ', ' + snapshots.length + ' snapshots; unknown bytes excluded)'
      : 'insufficient snapshots'),
    'Latest completed R2 inventory: ' + (inventory?.inventory_completed_at && inventory.inventory_completed_bytes !== null
      ? byteText(inventory.inventory_completed_bytes) + ', ' + inventory.inventory_completed_objects + ' objects at ' + inventory.inventory_completed_at + ' UTC (non-atomic sweep)'
      : 'not available'),
    '',
    'PRIVATE CREATION — separate storage',
    'Projects created during week (including later deletions): ' + privateUsage.created,
    'Active private projects now: ' + privateUsage.active,
    'Current and history bytes: ' + byteText(privateUsage.used),
    'Pending / cleanup: ' + byteText(privateUsage.pending) + ' / ' + byteText(privateUsage.garbage),
    '',
    ...business,
    '',
    ...risk,
    '',
    ...privateBudget,
    '',
    'PUBLICATION OUTCOME SAMPLE — completed week',
    'Uniform 10% best-effort sample of POSTs reaching the publish handler; not a full request census. Auth/edge rejections are outside this sample.',
    'Observed 5xx: ' + sampleText(totals.outcome_server_errors, totals.outcome_samples),
    'Observed account/site quota rejections: ' + sampleText(totals.outcome_quota_rejections, totals.outcome_samples),
    'Observed network rate-limit rejections: ' + sampleText(totals.outcome_rate_limits, totals.outcome_samples),
    '5xx and quota categories can overlap. Exact upload/publish counters above are independent of this sample.',
    '',
    'HEALTH AND RISKS',
    'Active reservations: ' + health.reservedCount + ', known bytes ' + byteText(health.reservedBytes) + ', unknown ' + health.reservedUnknown,
    'Pending cleanup: ' + health.cleanupCount + ', known bytes ' + byteText(health.cleanupBytes) + ', unknown ' + health.cleanupUnknown,
    'Stale cleanup / attempts: ' + health.staleCleanupCount + ' / ' + health.staleAttemptCount,
    'Ledger audit mismatch: ' + (health.ledgerMismatch ? 'YES' : 'no') + '; new publication paused: ' + (config.paused ? 'YES' : 'no'),
    'These are internal application usage metrics, not provider bills. Check Cloudflare R2/Workers/D1/log metrics and Clerk MRU separately.',
    'Details: Workers Logs (share.budget_health, share.budget_alert, share.publish_outcome).',
  ].join('\n');
}

/** Run after the daily health scan; latest completed week only. A failed
 * send is retried on the next daily scan. Lease avoids duplicate sends on
 * overlapping cron runs; provider-acceptance / D1-failure can still duplicate.
 */
export async function sendWeeklyShareSummary(env: WorkerEnv, config: ShareBudgets, u: BudgetUsage, health: ShareHealth): Promise<void> {
  if (!weeklyEnabled(env)) return;
  const from = env.GALLERY_EMAIL_FROM?.trim(), to = env.GALLERY_EMAIL_TO?.trim();
  if (!from || !to) { logError('share.weekly_summary_unconfigured', new Error('Missing email configuration')); return; }
  const { start, end } = completedWeek(u.day);
  if (u.started_day >= end) return;
  const lease = crypto.randomUUID();
  const row = await env.DB.prepare(`
    INSERT INTO share_weekly_reports(week_start, lease_token, lease_until)
    VALUES (?, ?, datetime('now', '+15 minutes'))
    ON CONFLICT(week_start) DO UPDATE SET lease_token = excluded.lease_token, lease_until = excluded.lease_until
    WHERE sent_at IS NULL AND (lease_until IS NULL OR lease_until <= CURRENT_TIMESTAMP)
    RETURNING week_start
  `).bind(start, lease).first<{ week_start: string }>();
  if (!row) return;
  try {
    const text = await weeklyBody(env, config, u, health, start, end);
    const result = await env.GALLERY_REVIEW_EMAIL!.send({
      from, to, subject: '[InkPoem] Weekly operations summary · ' + start, text,
    });
    if (!result?.messageId?.trim()) throw new Error('Missing email message ID');
    const updated = await env.DB.prepare(`
      UPDATE share_weekly_reports SET sent_at = CURRENT_TIMESTAMP, lease_until = NULL, lease_token = NULL
      WHERE week_start = ? AND lease_token = ?
    `).bind(start, lease).run();
    if (updated.meta.changes !== 1) throw new Error('Weekly delivery lease lost');
    logInfo('share.weekly_summary_sent', { weekStart: start });
  } catch (error) {
    logError('share.weekly_summary_failed', error, { weekStart: start });
  }
}
