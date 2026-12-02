import { PROJECT_ID } from '../../src/cloudProjectBundle';
import type { WorkerEnv } from '../env';
import { logError, logInfo } from '../observability';
import { SNAPSHOT_PREFIX } from './store';
import { readPrivateBudgets, readPrivateBudgetUsage } from './budgets';

interface InventoryState {
  inventory_revision: number;
  inventory_cursor: string | null;
  inventory_started_at: string | null;
  inventory_bytes: number;
  inventory_objects: number;
  inventory_unmatched: number;
  inventory_completed_at: string | null;
  inventory_completed_bytes: number | null;
  inventory_completed_unmatched: number | null;
}

// Read the entire dedicated bucket, including unexpected prefixes. The
// revision CAS prevents duplicate cron deliveries from counting a page twice.
// A sweep never removes or modifies an R2 object or clears uncertain debt.
export async function advancePrivateInventory(db: D1Database, bucket: R2Bucket, now = new Date()): Promise<void> {
  const state = await db.prepare('SELECT inventory_revision, inventory_cursor, inventory_started_at, inventory_bytes, inventory_objects, inventory_unmatched, inventory_completed_at, inventory_completed_bytes, inventory_completed_unmatched FROM private_storage_budget WHERE id = 1')
    .first<InventoryState>();
  if (!state) throw new Error('Private inventory state unavailable');
  if (!state.inventory_started_at && state.inventory_completed_at) {
    if (state.inventory_completed_unmatched === 0) {
      if (state.inventory_completed_at.slice(0, 10) > new Date(now.getTime() - 7 * 86400_000).toISOString().slice(0, 10)) return;
    } else {
      // D1 CURRENT_TIMESTAMP is UTC. Back off dirty sweeps for six hours,
      // but do not leave admission blocked for the ordinary weekly interval.
      const completedAt = Date.parse(state.inventory_completed_at.replace(' ', 'T') + 'Z');
      if (now.getTime() - completedAt < 6 * 3600_000) return;
    }
  }
  const page = await bucket.list({ limit: 1000, cursor: state.inventory_cursor ?? undefined });
  const ids = page.objects.filter(o => o.key.startsWith(SNAPSHOT_PREFIX) && PROJECT_ID.test(o.key.slice(SNAPSHOT_PREFIX.length)))
    .map(o => o.key.slice(SNAPSHOT_PREFIX.length));
  // JSON array binds avoid exceeding D1's bound-parameter limit on a page.
  const known = await db.prepare(`
    SELECT id, byte_size FROM private_project_objects WHERE id IN (SELECT value FROM json_each(?1))
    UNION ALL
    SELECT id, byte_size FROM private_storage_uncertain WHERE id IN (SELECT value FROM json_each(?1))
  `).bind(JSON.stringify(ids)).all<{ id: string; byte_size: number }>();
  const sizes = new Map<string, number>();
  for (const row of known.results) sizes.set(row.id, Math.max(sizes.get(row.id) ?? 0, row.byte_size));
  const unmatched = state.inventory_unmatched + page.objects.filter(o =>
    !o.key.startsWith(SNAPSHOT_PREFIX) || sizes.get(o.key.slice(SNAPSHOT_PREFIX.length)) !== o.size).length;
  const bytes = state.inventory_bytes + page.objects.reduce((sum, o) => sum + o.size, 0);
  const count = state.inventory_objects + page.objects.length;
  const start = state.inventory_started_at ?? now.toISOString();
  if (page.truncated) {
    if (!page.cursor || page.cursor === state.inventory_cursor) throw new Error('Invalid private inventory cursor');
    await db.prepare(`
      UPDATE private_storage_budget SET inventory_revision = inventory_revision + 1,
        inventory_cursor = ?, inventory_started_at = ?, inventory_bytes = ?, inventory_objects = ?, inventory_unmatched = ?
      WHERE id = 1 AND inventory_revision = ?
    `).bind(page.cursor, start, bytes, count, unmatched, state.inventory_revision).run();
  } else {
    const result = await db.prepare(`
      UPDATE private_storage_budget SET inventory_revision = inventory_revision + 1,
        inventory_cursor = NULL, inventory_started_at = NULL, inventory_bytes = 0, inventory_objects = 0, inventory_unmatched = 0,
        inventory_previous_bytes = inventory_completed_bytes, inventory_completed_at = CURRENT_TIMESTAMP,
        inventory_completed_bytes = ?, inventory_completed_objects = ?, inventory_completed_unmatched = ?
      WHERE id = 1 AND inventory_revision = ?
    `).bind(bytes, count, unmatched, state.inventory_revision).run();
    if (result.meta.changes === 1) logInfo('private.inventory_completed', {
      bytes, objects: count, unmatched, sweepStartedAt: start, previousBytes: state.inventory_completed_bytes,
    });
  }
}

// Hourly indexed singleton/day read and at most one bounded inventory page.
// Full reconciliation and email aggregation belong to the next R3-E1 slice.
export async function maintainPrivateBudget(env: WorkerEnv): Promise<void> {
  if (!env.PRIVATE_PROJECTS) return;
  await advancePrivateInventory(env.DB, env.PRIVATE_PROJECTS)
    .catch(error => logError('private.inventory_failed', error));
  const budget = readPrivateBudgets(env);
  const usage = await readPrivateBudgetUsage(env.DB);
  const percent = (used: number, limit: number | null) => limit === null ? null : limit === 0 ? 100 : Math.round(100 * used / limit);
  const fields = {
    day: usage.day, trackedBytes: usage.tracked_bytes, uncertainBytes: usage.uncertain_bytes,
    admittedWrites: usage.write_attempts, admittedBytes: usage.write_bytes,
    dailyCountPercent: percent(usage.write_attempts, budget.dailyCount),
    dailyBytesPercent: percent(usage.write_bytes, budget.dailyBytes),
    storagePercent: usage.physical_ready === 1 ? percent(usage.tracked_bytes + usage.uncertain_bytes, budget.storageBytes) : null,
    physicalReady: usage.physical_ready === 1, inventoryBytes: usage.inventory_completed_bytes,
    inventoryAt: usage.inventory_completed_at, unmatched: usage.inventory_completed_unmatched,
    inProgressUnmatched: usage.inventory_unmatched, paused: budget.paused,
  };
  logInfo('private.budget_health', fields);
  if ([fields.dailyCountPercent, fields.dailyBytesPercent, fields.storagePercent].some(n => n !== null && n >= 80)
    || (budget.storageBytes !== null && !fields.physicalReady)
    || (fields.unmatched !== null && fields.unmatched > 0) || fields.inProgressUnmatched > 0 || usage.uncertain_bytes > 0) {
    logError('private.budget_alert', new Error('Private storage requires attention'), fields);
  }
}
