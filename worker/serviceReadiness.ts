import type { WorkerEnv } from './env';
import { jsonResponse, methodNotAllowed } from './http';
import { logError } from './observability';
import { assertServiceSchema } from './schemaContract';
import { getShareReadiness } from './shares/readiness';
import { readPrivateBudgetUsage, readPrivateBudgets } from './privateProjects/budgets';

export const isDatabaseSchemaError = (error: unknown): boolean => {
  // D1 can wrap the SQLite exception in Error.cause. Never expose its raw
  // message, SQL, bind values or stack to the client or application logs.
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current instanceof Error; depth++, current = current.cause) {
    if (/\b(?:no such (?:table|column)|has no column named)\b/i.test(current.message)) return true;
  }
  return false;
};

async function check(service: string, task: () => Promise<void>): Promise<boolean> {
  try {
    await task();
    return true;
  } catch (error) {
    logError('health.service_unavailable', error, { service });
    return false;
  }
}

/** Public, bounded, read-only readiness. No provider calls, account
 * provisioning, content reads, writes, or private diagnostic details.
 * Signed-in release checks are still required to prove actual JWT access. */
export async function getServiceReadiness(request: Request, env: WorkerEnv, authConfigured: boolean): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed(['GET']);
  if (!env.DB) return jsonResponse({ ready: false, code: 'CORE_SERVICES_UNAVAILABLE',
    services: { account: false, privateProjects: false, sharing: false, billing: false } }, 503);
  const [account, privateStorage, sharingStorage, billingStorage] = await Promise.all([
    check('account', async () => {
      if (!authConfigured) throw new Error('Account configuration unavailable.');
      await assertServiceSchema(env.DB, 'account');
    }),
    check('privateProjects', async () => {
      if (!env.PRIVATE_PROJECTS) throw new Error('Private storage unavailable.');
      await assertServiceSchema(env.DB, 'privateProjects');
      readPrivateBudgets(env);
      await readPrivateBudgetUsage(env.DB);
      await env.PRIVATE_PROJECTS.head('health/inkpoem-readiness-probe-nonexistent');
    }),
    check('sharing', async () => {
      const response = await getShareReadiness(request, env, false);
      if (!response.ok) throw new Error('Sharing readiness failed.');
    }),
    check('billing', async () => {
      if (!env.STRIPE_SECRET_KEY?.trim() || !env.STRIPE_WEBHOOK_SECRET?.trim()) throw new Error('Billing configuration unavailable.');
      await assertServiceSchema(env.DB, 'billing');
      const state = await env.DB.prepare('SELECT 1 AS present FROM billing_risk_state WHERE id = 1').first();
      if (!state) throw new Error('Payment risk state unavailable.');
    }),
  ]);
  const services = { account, privateProjects: account && privateStorage,
    sharing: account && sharingStorage, billing: account && billingStorage };
  const ready = Object.values(services).every(Boolean);
  return jsonResponse(ready ? { ready, services } : { ready, code: 'CORE_SERVICES_UNAVAILABLE', services }, ready ? 200 : 503);
}
