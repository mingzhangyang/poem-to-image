import type { WorkerEnv } from '../env';
import { jsonResponse } from '../http';

export interface ShareBudgets {
  paused: boolean;
  dailyCount: number | null;
  dailyBytes: number | null;
  anonymousCount: number | null;
  anonymousBytes: number | null;
  storageBytes: number | null;
  networkHourly: number;
  networkDaily: number;
  alertPercent: number;
  cleanupHours: number;
  alertEmail: boolean;
  inventory: boolean;
}

function integer(value: string | undefined, fallback: number | null, min = 0, max = Number.MAX_SAFE_INTEGER): number | null {
  if (value === undefined || value === '') return fallback;
  if (!/^\d+$/.test(value)) throw new Error('Invalid share budget configuration');
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) throw new Error('Invalid share budget configuration');
  return number;
}
function flag(value: string | undefined): boolean {
  if (value === undefined || value === '' || value === 'false') return false;
  if (value !== 'true') throw new Error('Invalid share budget flag');
  return true;
}

/** Unset caps are disabled during staged deployment; 0 explicitly denies
 * new admissions. Invalid config is never silently treated as unlimited. */
export function readShareBudgets(env: WorkerEnv): ShareBudgets {
  return {
    paused: flag(env.SHARE_PUBLISH_PAUSED),
    dailyCount: integer(env.SHARE_DAILY_SHARE_LIMIT, null),
    dailyBytes: integer(env.SHARE_DAILY_UPLOAD_BYTES, null),
    anonymousCount: integer(env.SHARE_ANONYMOUS_DAILY_LIMIT, null),
    anonymousBytes: integer(env.SHARE_ANONYMOUS_DAILY_BYTES, null),
    storageBytes: integer(env.SHARE_TOTAL_STORAGE_BYTES, null),
    networkHourly: integer(env.SHARE_NETWORK_HOURLY_LIMIT, 5, 1)!,
    networkDaily: integer(env.SHARE_NETWORK_DAILY_LIMIT, 20, 1)!,
    alertPercent: integer(env.SHARE_BUDGET_ALERT_PERCENT, 80, 1, 100)!,
    cleanupHours: integer(env.SHARE_CLEANUP_ALERT_HOURS, 24, 1, 8760)!,
    alertEmail: flag(env.SHARE_BUDGET_ALERT_EMAIL),
    inventory: flag(env.SHARE_INVENTORY_ENABLED),
  };
}

/** All SQL fragments are fixed expressions plus validated integer bindings.
 * The same statement that admits the upload checks these predicates. The
 * AFTER INSERT triggers charge the day and physical reservation atomically. */
export function budgetAdmission(b: ShareBudgets): { sql: string; bindings: number[] } {
  const bindings: number[] = [];
  const param = (value: number) => { bindings.push(value); return '?' + (11 + bindings.length); };
  const daily: string[] = [];
  if (b.dailyCount !== null) daily.push(`d.upload_attempts < ${param(b.dailyCount)}`);
  if (b.dailyBytes !== null) daily.push(`d.unknown_uploads = 0 AND ?6 <= ${param(b.dailyBytes)} - d.upload_bytes`);
  if (b.anonymousCount !== null) daily.push(`(?1 IS NOT NULL OR d.anonymous_attempts < ${param(b.anonymousCount)})`);
  if (b.anonymousBytes !== null) daily.push(`(?1 IS NOT NULL OR (d.unknown_anonymous_uploads = 0 AND ?6 <= ${param(b.anonymousBytes)} - d.anonymous_bytes))`);
  const hasAllDaily = b.dailyCount !== null || b.dailyBytes !== null;
  const hasAnonDaily = b.anonymousCount !== null || b.anonymousBytes !== null;
  const gates: string[] = [];
  if (b.paused) gates.push('0');
  if (daily.length) {
    const ready = hasAllDaily ? "s.started_day < date('now')" : hasAnonDaily ? "(?1 IS NOT NULL OR s.started_day < date('now'))" : '1';
    gates.push(`EXISTS (SELECT 1 FROM share_storage_budget s CROSS JOIN (
      SELECT COALESCE(upload_attempts, 0) AS upload_attempts, COALESCE(anonymous_attempts, 0) AS anonymous_attempts,
        COALESCE(upload_bytes, 0) AS upload_bytes, COALESCE(anonymous_bytes, 0) AS anonymous_bytes,
        COALESCE(unknown_uploads, 0) AS unknown_uploads, COALESCE(unknown_anonymous_uploads, 0) AS unknown_anonymous_uploads
      FROM (SELECT date('now') AS today) LEFT JOIN share_budget_days ON day = today
    ) d WHERE s.id = 1 AND ${ready} AND ${daily.join(' AND ')})`);
  }
  if (b.storageBytes !== null) gates.push(`EXISTS (SELECT 1 FROM share_storage_budget
    WHERE id = 1 AND published_unknown = 0 AND attempt_unknown = 0
      AND ?6 <= ${param(b.storageBytes)} - published_bytes - attempt_bytes)`);
  return { sql: gates.map(g => ' AND (' + g + ')').join(''), bindings };
}

export type ShareBudgetCode = 'SHARE_PUBLISH_PAUSED' | 'SHARE_DAILY_BUDGET_EXCEEDED'
  | 'SHARE_STORAGE_BUDGET_EXCEEDED' | 'SHARE_BUDGET_UNAVAILABLE' | 'SHARE_BUDGET_WARMING_UP';

export interface BudgetUsage {
  day: string; started_day: string; snapshot_at: string | null;
  upload_attempts: number; anonymous_attempts: number; upload_bytes: number; anonymous_bytes: number;
  unknown_uploads: number; unknown_anonymous_uploads: number; published_count: number;
  published_bytes: number; published_unknown: number; attempt_bytes: number; attempt_unknown: number;
}

export async function readBudgetUsage(db: D1Database): Promise<BudgetUsage> {
  const row = await db.prepare(`
    SELECT date('now') AS day, s.started_day, d.snapshot_at, s.published_bytes, s.published_unknown, s.attempt_bytes, s.attempt_unknown,
      COALESCE(d.upload_attempts, 0) AS upload_attempts, COALESCE(d.anonymous_attempts, 0) AS anonymous_attempts,
      COALESCE(d.upload_bytes, 0) AS upload_bytes, COALESCE(d.anonymous_bytes, 0) AS anonymous_bytes,
      COALESCE(d.unknown_uploads, 0) AS unknown_uploads, COALESCE(d.unknown_anonymous_uploads, 0) AS unknown_anonymous_uploads,
      COALESCE(d.published_count, 0) AS published_count
    FROM share_storage_budget s LEFT JOIN share_budget_days d ON d.day = date('now') WHERE s.id = 1
  `).first<BudgetUsage>();
  if (!row) throw new Error('Share budget ledger unavailable');
  return row;
}

export function budgetRejection(b: ShareBudgets, u: BudgetUsage, anonymous: boolean, bytes: number): ShareBudgetCode | null {
  if (b.paused) return 'SHARE_PUBLISH_PAUSED';
  const daily = b.dailyCount !== null || b.dailyBytes !== null || (anonymous && (b.anonymousCount !== null || b.anonymousBytes !== null));
  if (daily && u.started_day >= u.day) return 'SHARE_BUDGET_WARMING_UP';
  if (b.dailyCount !== null && u.upload_attempts >= b.dailyCount
    || b.dailyBytes !== null && (u.unknown_uploads > 0 || bytes > b.dailyBytes - u.upload_bytes)
    || anonymous && (b.anonymousCount !== null && u.anonymous_attempts >= b.anonymousCount
      || b.anonymousBytes !== null && (u.unknown_anonymous_uploads > 0 || bytes > b.anonymousBytes - u.anonymous_bytes))) {
    return 'SHARE_DAILY_BUDGET_EXCEEDED';
  }
  if (b.storageBytes !== null && (u.published_unknown > 0 || u.attempt_unknown > 0
    || bytes > b.storageBytes - u.published_bytes - u.attempt_bytes)) return 'SHARE_STORAGE_BUDGET_EXCEEDED';
  return null;
}

export function budgetResponse(code: ShareBudgetCode): Response {
  const daily = code === 'SHARE_DAILY_BUDGET_EXCEEDED' || code === 'SHARE_BUDGET_WARMING_UP';
  const response = jsonResponse({ code, error: 'New public sharing is temporarily limited. Existing links and image exports are unaffected.' },
    daily ? 429 : 503);
  if (daily) response.headers.set('Retry-After', String(Math.max(1, 86400 - Math.floor(Date.now() / 1000) % 86400)));
  return response;
}
