import { jsonResponse, methodNotAllowed } from '../http';
import type { WorkerEnv } from '../env';
import { logError } from '../observability';
import { reportsConfigured } from '../reportSecret';
import { readBudgetUsage, readShareBudgets } from './budgets';
import { assertServiceSchema } from '../schemaContract';

/**
 * Read-only production sharing preflight. Avoid returning database exceptions,
 * bucket names, object keys or creator credentials to unauthenticated callers.
 * In particular, a configured D1 binding is not proof migration 0005 ran.
 */
export async function getShareReadiness(request: Request, env: WorkerEnv, includeAccountSchema = true): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed(['GET']);
  if (!env.DB) return jsonResponse({ ready: false, code: 'SHARE_DB_UNAVAILABLE' }, 503);
  if (!env.ARTWORKS) return jsonResponse({ ready: false, code: 'SHARE_STORAGE_UNAVAILABLE' }, 503);
  try {
    await assertServiceSchema(env.DB, 'sharing');
    // Logged-in sharing additionally depends on Creator entitlement and
    // account-closure schema, even if anonymous publishing works.
    if (includeAccountSchema) await assertServiceSchema(env.DB, 'account');
    await readBudgetUsage(env.DB);
  } catch (error) {
    logError('share.health_database_failed', error);
    return jsonResponse({ ready: false, code: 'SHARE_SCHEMA_UNAVAILABLE' }, 503);
  }
  try {
    // HEAD is read-only, and a missing object is a successful reachability test.
    await env.ARTWORKS.head('health/inkpoem-readiness-probe-nonexistent');
  } catch (error) {
    logError('share.health_storage_failed', error);
    return jsonResponse({ ready: false, code: 'SHARE_STORAGE_UNAVAILABLE' }, 503);
  }
  // Visitor reports need the HMAC secret; without it they fail with 503.
  if (!reportsConfigured(env)) return jsonResponse({ ready: false, code: 'SHARE_REPORTS_UNCONFIGURED' }, 503);
  try { readShareBudgets(env); } catch {
    return jsonResponse({ ready: false, code: 'SHARE_BUDGET_UNAVAILABLE' }, 503);
  }
  return jsonResponse({ ready: true });
}
