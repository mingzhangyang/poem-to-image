import { CREATOR_EXPIRY_SQL, CREATOR_PRIVATE_BYTES_SQL, CREATOR_TEMPLATE_LIMIT, FREE_TEMPLATE_LIMIT } from '../db/creatorEntitlements';
import { CREATOR_PROJECT_LIMIT, FREE_PROJECT_BYTES, FREE_PROJECT_LIMIT } from '../privateProjects/store';
import { CREATOR_SHARE_BYTES, CREATOR_SHARE_LIMIT, FREE_SHARE_BYTES, FREE_SHARE_LIMIT } from './quotas';
import { readPrivateBudgets, readPrivateBudgetUsage, type PrivateBudgets } from '../privateProjects/budgets';
import type { PrivateDailySnapshot } from '../privateProjects/operations';
import type { WorkerEnv } from '../env';
import { logError } from '../observability';

interface BusinessTotals {
  newAccounts: number; activeCreators: number; expiredCreators: number;
  overAccounts: number; overPrivate: number; overShare: number; overTemplates: number; unknownShareAccounts: number;
  orders: number; usdCents: number; nonUsdOrders: number;
  generationsSucceeded: number; generationsFailed: number; creditsConsumed: number; unmatchedDebits: number;
  paidPending: number; reviewOrders: number; reviewEvents: number; refundedOrders: number; billingMismatch: number;
  staleGenerations: number;
}

/** Current account snapshots and completed-week cohorts. Use exactly the
 * entitlement predicate used by admission. No provider-account census and
 * no raw IDs, content, error strings, payments or currency identifiers escape. */
export async function readWeeklyBusiness(db: D1Database, start: string, end: string): Promise<BusinessTotals> {
  const row = await db.prepare(`
    WITH tiers AS (
      SELECT u.id, (${CREATOR_EXPIRY_SQL.replace('?', 'u.id')}) AS expires_at,
        (${CREATOR_PRIVATE_BYTES_SQL.replace('?', 'u.id')}) AS private_bytes,
        EXISTS (SELECT 1 FROM account_closure_requests c WHERE c.user_id = u.id) AS frozen
      FROM users u
    ), projects AS (
      SELECT user_id, COUNT(*) AS n FROM private_projects WHERE deleted_at IS NULL GROUP BY user_id
    ), assets AS (
      SELECT user_id, SUM(byte_size) AS bytes FROM private_project_objects WHERE state IN ('current', 'history') GROUP BY user_id
    ), shares AS (
      SELECT owner_user_id, COUNT(*) AS n, COALESCE(SUM(storage_bytes), 0) AS bytes,
        COUNT(*) - COUNT(storage_bytes) AS unknown
      FROM shared_artworks WHERE owner_user_id IS NOT NULL AND published_at IS NOT NULL AND revoked_at IS NULL
        AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP) GROUP BY owner_user_id
    ), templates AS (
      SELECT user_id, COUNT(*) AS n FROM custom_templates GROUP BY user_id
    ), flags AS (
      SELECT t.expires_at, t.frozen,
        COALESCE(p.n, 0) > CASE WHEN t.expires_at > CURRENT_TIMESTAMP THEN ${CREATOR_PROJECT_LIMIT} ELSE ${FREE_PROJECT_LIMIT} END
          OR COALESCE(a.bytes, 0) > CASE WHEN t.expires_at > CURRENT_TIMESTAMP THEN COALESCE(t.private_bytes, ${FREE_PROJECT_BYTES}) ELSE ${FREE_PROJECT_BYTES} END AS overPrivate,
        COALESCE(s.n, 0) > CASE WHEN t.expires_at > CURRENT_TIMESTAMP THEN ${CREATOR_SHARE_LIMIT} ELSE ${FREE_SHARE_LIMIT} END
          OR COALESCE(s.bytes, 0) > CASE WHEN t.expires_at > CURRENT_TIMESTAMP THEN ${CREATOR_SHARE_BYTES} ELSE ${FREE_SHARE_BYTES} END AS overShare,
        COALESCE(c.n, 0) > CASE WHEN t.expires_at > CURRENT_TIMESTAMP THEN ${CREATOR_TEMPLATE_LIMIT} ELSE ${FREE_TEMPLATE_LIMIT} END AS overTemplates,
        COALESCE(s.unknown, 0) > 0 AS unknownShare
      FROM tiers t LEFT JOIN projects p ON p.user_id = t.id LEFT JOIN assets a ON a.user_id = t.id
      LEFT JOIN shares s ON s.owner_user_id = t.id LEFT JOIN templates c ON c.user_id = t.id
    ), fulfilled AS (
      SELECT o.amount_paid_cents, lower(o.currency) AS currency FROM orders o
      JOIN credit_transactions t ON t.related_order_id = o.id AND t.type = 'topup'
        AND t.user_id = o.user_id AND t.status = 'succeeded' AND t.amount = o.credits_granted
      WHERE o.status = 'completed' AND o.amount_paid_cents > 0 AND o.credits_granted > 0
        AND datetime(COALESCE(o.fulfilled_at, t.created_at)) >= ?1 AND datetime(COALESCE(o.fulfilled_at, t.created_at)) < ?2
    ), gen AS (
      SELECT r.status, CASE WHEN t.id IS NOT NULL AND t.amount = -r.cost_credits THEN -t.amount END AS debit
      FROM generation_requests r LEFT JOIN credit_transactions t
        ON t.related_request_id = r.id AND t.user_id = r.user_id AND t.type = 'generate_debit' AND t.status = 'succeeded'
      WHERE r.completed_at >= ?1 AND r.completed_at < ?2 AND r.status IN ('succeeded', 'failed')
    )
    SELECT
      (SELECT COUNT(*) FROM users WHERE created_at >= ?1 AND created_at < ?2) AS newAccounts,
      (SELECT COUNT(*) FROM flags WHERE expires_at > CURRENT_TIMESTAMP AND frozen = 0) AS activeCreators,
      (SELECT COUNT(*) FROM flags WHERE expires_at >= ?1 AND expires_at < ?2 AND expires_at <= CURRENT_TIMESTAMP) AS expiredCreators,
      (SELECT COUNT(*) FROM flags WHERE overPrivate OR overShare OR overTemplates) AS overAccounts,
      (SELECT COUNT(*) FROM flags WHERE overPrivate) AS overPrivate,
      (SELECT COUNT(*) FROM flags WHERE overShare) AS overShare,
      (SELECT COUNT(*) FROM flags WHERE overTemplates) AS overTemplates,
      (SELECT COUNT(*) FROM flags WHERE unknownShare) AS unknownShareAccounts,
      (SELECT COUNT(*) FROM fulfilled) AS orders,
      (SELECT COALESCE(SUM(amount_paid_cents), 0) FROM fulfilled WHERE currency = 'usd') AS usdCents,
      (SELECT COUNT(*) FROM fulfilled WHERE currency <> 'usd') AS nonUsdOrders,
      (SELECT COUNT(*) FROM gen WHERE status = 'succeeded') AS generationsSucceeded,
      (SELECT COUNT(*) FROM gen WHERE status = 'failed') AS generationsFailed,
      (SELECT COALESCE(SUM(debit), 0) FROM gen WHERE status = 'succeeded') AS creditsConsumed,
      (SELECT COUNT(*) FROM gen WHERE status = 'succeeded' AND debit IS NULL) AS unmatchedDebits,
      (SELECT COUNT(*) FROM orders WHERE status = 'pending' AND payment_confirmed_at IS NOT NULL) AS paidPending,
      (SELECT COUNT(*) FROM orders WHERE status = 'needs_review') AS reviewOrders,
      (SELECT COUNT(*) FROM billing_events WHERE status = 'needs_review') AS reviewEvents,
      (SELECT COUNT(*) FROM orders WHERE status = 'refunded') AS refundedOrders,
      (SELECT COUNT(*) FROM orders o LEFT JOIN credit_transactions t ON t.related_order_id = o.id AND t.type = 'topup'
        WHERE (o.status = 'completed' AND (t.id IS NULL OR t.user_id <> o.user_id OR t.status <> 'succeeded' OR t.amount <> o.credits_granted))
          OR (o.status = 'pending' AND t.id IS NOT NULL)) AS billingMismatch,
      (SELECT COUNT(*) FROM generation_requests WHERE status = 'pending' AND reserved_at IS NOT NULL
        AND reserved_at < datetime('now', '-30 minutes')) AS staleGenerations
  `).bind(start, end).first<BusinessTotals>();
  if (!row) throw new Error('Weekly business aggregate unavailable');
  return row;
}

export async function weeklyBusinessLines(db: D1Database, start: string, end: string): Promise<string[]> {
  const t = await readWeeklyBusiness(db, start, end);
  return [
    'ACCOUNTS, CREATOR, BILLING AND AI',
    'New D1 application accounts during week: ' + t.newAccounts + ' (not Clerk registrations or MRU)',
    'Currently active Creator accounts (excluding frozen closure accounts): ' + t.activeCreators,
    'Latest eligible Creator expiry in completed week, not subsequently renewed: ' + t.expiredCreators,
    'Accounts over known retained-content quotas now (distinct): ' + t.overAccounts
      + ' (private ' + t.overPrivate + ', public sharing ' + t.overShare + ', templates ' + t.overTemplates + '; domains may overlap)',
    'Accounts with unknown live public sizes: ' + t.unknownShareAccounts + ' (additional byte overage cannot be determined)',
    'Quota counts exclude temporary reservations and grandfathered version-count overage; retained history bytes count.',
    'Successfully fulfilled orders during week, still completed with matching topup: ' + t.orders,
    'Gross fulfilled USD topups: $' + (t.usdCents / 100).toFixed(2) + ' (not net revenue/profit; non-USD orders excluded from amount: ' + t.nonUsdOrders + ')',
    'Completed AI request records during week: ' + t.generationsSucceeded + ' succeeded, ' + t.generationsFailed + ' failed',
    'Successful matched AI debit credits: ' + t.creditsConsumed + '; succeeded requests without matching debit: ' + t.unmatchedDebits,
    'AI counts cover stored terminal requests, not every provider call or validation rejection.',
    'Payment-confirmed pending orders now: ' + t.paidPending + '; review orders: ' + t.reviewOrders + '; review events: ' + t.reviewEvents,
    'Refunded order records now: ' + t.refundedOrders + '; billing ledger mismatches: ' + t.billingMismatch,
    'Stale AI reservations now: ' + t.staleGenerations,
    'Order statuses above are application ledger states, not Stripe refund/dispute totals. See signed event observations below.',
  ];
}

const bytes = (n: number) => n.toLocaleString('en-US') + ' bytes';
const cap = (n: number, limit: number | null) => limit === null ? 'not configured'
  : limit === 0 ? '0 limit (new writes blocked)' : (100 * n / limit).toFixed(1) + '%';
export async function weeklyPrivateBudgetLines(env: WorkerEnv, start: string, end: string): Promise<string[]> {
  const u = await readPrivateBudgetUsage(env.DB);
  let b: PrivateBudgets | null = null;
  try { b = readPrivateBudgets(env); } catch (error) { logError('private.budget_config_invalid', error); }
  const traffic = await env.DB.prepare(`
    SELECT COALESCE(SUM(write_attempts), 0) AS attempts, COALESCE(SUM(write_bytes), 0) AS bytes,
      COALESCE(MAX(write_attempts), 0) AS peakCount, COALESCE(MAX(write_bytes), 0) AS peakBytes
    FROM private_budget_days WHERE day >= ? AND day < ?
  `).bind(start, end).first<{ attempts: number; bytes: number; peakCount: number; peakBytes: number }>();
  const { results: snapshots } = await env.DB.prepare(`
    SELECT * FROM private_ops_daily WHERE day >= ? AND day < ? ORDER BY day
  `).bind(start, end).all<PrivateDailySnapshot>();
  const latest = await env.DB.prepare('SELECT * FROM private_ops_daily ORDER BY day DESC LIMIT 1').first<PrivateDailySnapshot>();
  const first = snapshots[0], last = snapshots.at(-1);
  if (!traffic) throw new Error('Private traffic aggregate unavailable');
  return [
    'PRIVATE STORAGE BUDGET — independent of public sharing',
    ...(u.started_day >= end ? ['Completed-week traffic: unavailable (accounting began ' + u.started_day + ' UTC).']
      : [...(u.started_day >= start ? ['Partial traffic coverage: accounting began ' + u.started_day + ' UTC; migration day may be incomplete.'] : []),
        'Admitted private writes: ' + traffic.attempts + '; reserved write traffic: ' + bytes(traffic.bytes) + ' (including failed writes)',
        'Peak daily count / current cap: ' + (b ? cap(traffic.peakCount, b.dailyCount) : 'invalid configuration'),
        'Peak daily bytes / current cap: ' + (b ? cap(traffic.peakBytes, b.dailyBytes) : 'invalid configuration')]),
    'Tracked physical reservations now: ' + bytes(u.tracked_bytes) + '; additional uncertain debt: ' + bytes(u.uncertain_bytes),
    'Current physical cap usage: ' + (!b ? 'invalid configuration' : b.storageBytes === null ? 'not configured'
      : u.physical_ready !== 1 ? 'unknown / baseline or inventory not ready' : cap(u.tracked_bytes + u.uncertain_bytes, b.storageBytes)),
    'Current private write pause: ' + (b ? (b.paused ? 'YES' : 'no') : 'invalid configuration'),
    'Current UTC day count / cap: ' + (b ? cap(u.write_attempts, b.dailyCount) : 'invalid configuration')
      + '; bytes / cap: ' + (b ? cap(u.write_bytes, b.dailyBytes) : 'invalid configuration'),
    'Retained current + history bytes change during completed week: ' + (first && last && snapshots.length >= 2
      ? bytes(last.current_bytes + last.history_bytes - first.current_bytes - first.history_bytes)
        + ' (' + first.day + ' to ' + last.day + ', ' + snapshots.length + ' daily snapshots)' : 'insufficient snapshots'),
    'Latest completed private R2 inventory: ' + (u.inventory_completed_at && u.inventory_completed_bytes !== null
      ? bytes(u.inventory_completed_bytes) + ' at ' + u.inventory_completed_at + ' UTC; unmatched ' + u.inventory_completed_unmatched + ' (non-atomic sweep)'
      : 'unavailable'),
    ...(latest ? [
      'Private cleanup and ledger audit at ' + latest.snapshot_at + ' UTC (daily snapshot):',
      'Pending / garbage / uncertain objects: ' + latest.pending_count + ' / ' + latest.garbage_count + ' / ' + latest.uncertain_count,
      'Stale pending (>1h) / garbage / uncertain (>24h): ' + latest.stale_pending + ' / ' + latest.stale_garbage + ' / ' + latest.stale_uncertain,
      'Private ledger mismatch: ' + (latest.ledger_mismatch ? 'YES' : 'no'),
    ] : ['Private daily cleanup/ledger audit: unavailable']),
    'Physical reservations may double-count uncertain objects; inventory is not a provider bill.',
  ];
}
