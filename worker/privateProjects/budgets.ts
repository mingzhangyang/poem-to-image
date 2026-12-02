import { jsonResponse } from '../http';

export interface PrivateBudgetSettings {
  PRIVATE_PROJECT_WRITES_PAUSED?: string;
  PRIVATE_PROJECT_DAILY_WRITE_LIMIT?: string;
  PRIVATE_PROJECT_DAILY_WRITE_BYTES?: string;
  PRIVATE_PROJECT_TOTAL_STORAGE_BYTES?: string;
}

export interface PrivateBudgets {
  paused: boolean;
  dailyCount: number | null;
  dailyBytes: number | null;
  storageBytes: number | null;
}

function cap(value: string | undefined): number | null {
  if (value === undefined || value === '') return null;
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) throw new Error('Invalid private storage budget');
  return Number(value);
}

export function readPrivateBudgets(settings: PrivateBudgetSettings): PrivateBudgets {
  const pause = settings.PRIVATE_PROJECT_WRITES_PAUSED;
  if (pause !== undefined && pause !== '' && pause !== 'true' && pause !== 'false') throw new Error('Invalid private storage pause');
  return {
    paused: pause === 'true',
    dailyCount: cap(settings.PRIVATE_PROJECT_DAILY_WRITE_LIMIT),
    dailyBytes: cap(settings.PRIVATE_PROJECT_DAILY_WRITE_BYTES),
    storageBytes: cap(settings.PRIVATE_PROJECT_TOTAL_STORAGE_BYTES),
  };
}

export function hasPrivateBudget(b: PrivateBudgets): boolean {
  return b.paused || b.dailyCount !== null || b.dailyBytes !== null || b.storageBytes !== null;
}

// Inventory is an observed sweep, not a point-in-time snapshot. Initial
// readiness needs an operator-attested baseline under quiesced writes.
const PHYSICAL_READY = "baseline_verified_at IS NOT NULL AND inventory_completed_at >= datetime('now', '-14 days')"
  + ' AND inventory_completed_unmatched = 0 AND inventory_unmatched = 0';

/** The same INSERT that reserves account quota checks site capacity. Its
 * triggers charge actual admissions, so two owners cannot overspend a cap.
 * Parameters 1–9 belong to the existing private reservation statement. */
export function privateBudgetAdmission(b: PrivateBudgets): { sql: string; bindings: number[] } {
  const bindings: number[] = [];
  const param = (n: number) => { bindings.push(n); return '?' + (9 + bindings.length); };
  const gates: string[] = [];
  if (b.paused) gates.push('0');
  if (b.dailyCount !== null || b.dailyBytes !== null) {
    const daily = ["started_day < date('now')"];
    if (b.dailyCount !== null) daily.push("COALESCE((SELECT write_attempts FROM private_budget_days WHERE day = date('now')), 0) < " + param(b.dailyCount));
    if (b.dailyBytes !== null) daily.push("?4 <= " + param(b.dailyBytes) + " - COALESCE((SELECT write_bytes FROM private_budget_days WHERE day = date('now')), 0)");
    gates.push('EXISTS (SELECT 1 FROM private_storage_budget WHERE id = 1 AND ' + daily.join(' AND ') + ')');
  }
  if (b.storageBytes !== null) gates.push('EXISTS (SELECT 1 FROM private_storage_budget WHERE id = 1 AND '
    + PHYSICAL_READY + ' AND ?4 <= ' + param(b.storageBytes) + ' - tracked_bytes - uncertain_bytes)');
  return { sql: gates.map(g => ' AND (' + g + ')').join(''), bindings };
}

export interface PrivateBudgetUsage {
  day: string;
  started_day: string;
  tracked_bytes: number;
  uncertain_bytes: number;
  write_attempts: number;
  write_bytes: number;
  physical_ready: number | null;
  inventory_completed_at: string | null;
  inventory_completed_bytes: number | null;
  inventory_completed_unmatched: number | null;
  inventory_unmatched: number;
}

export async function readPrivateBudgetUsage(db: D1Database): Promise<PrivateBudgetUsage> {
  const row = await db.prepare(`
    SELECT date('now') AS day, s.started_day, s.tracked_bytes, s.uncertain_bytes,
      COALESCE(d.write_attempts, 0) AS write_attempts, COALESCE(d.write_bytes, 0) AS write_bytes,
      (${PHYSICAL_READY}) AS physical_ready, s.inventory_completed_at, s.inventory_completed_bytes,
      s.inventory_completed_unmatched, s.inventory_unmatched
    FROM private_storage_budget s LEFT JOIN private_budget_days d ON d.day = date('now')
    WHERE s.id = 1
  `).first<PrivateBudgetUsage>();
  if (!row) throw new Error('Private storage budget ledger unavailable');
  return row;
}

export type PrivateBudgetCode = 'PROJECT_SITE_WRITE_PAUSED' | 'PROJECT_SITE_DAILY_BUDGET'
  | 'PROJECT_SITE_STORAGE_BUDGET' | 'PROJECT_SITE_BUDGET_UNAVAILABLE';

export function privateBudgetRejection(b: PrivateBudgets, u: PrivateBudgetUsage, bytes: number): PrivateBudgetCode | null {
  if (b.paused) return 'PROJECT_SITE_WRITE_PAUSED';
  if ((b.dailyCount !== null || b.dailyBytes !== null) && u.started_day >= u.day
    || b.dailyCount !== null && u.write_attempts >= b.dailyCount
    || b.dailyBytes !== null && bytes > b.dailyBytes - u.write_bytes) return 'PROJECT_SITE_DAILY_BUDGET';
  if (b.storageBytes !== null) {
    if (u.physical_ready !== 1) return 'PROJECT_SITE_BUDGET_UNAVAILABLE';
    if (bytes > b.storageBytes - u.tracked_bytes - u.uncertain_bytes) return 'PROJECT_SITE_STORAGE_BUDGET';
  }
  return null;
}

export function privateBudgetResponse(code: PrivateBudgetCode): Response {
  const daily = code === 'PROJECT_SITE_DAILY_BUDGET';
  const response = jsonResponse({ code, error: 'New private cloud saves are temporarily limited. Existing projects and local drafts are unaffected.' }, daily ? 429 : 503);
  if (daily) response.headers.set('Retry-After', String(Math.max(1, 86400 - Math.floor(Date.now() / 1000) % 86400)));
  return response;
}
