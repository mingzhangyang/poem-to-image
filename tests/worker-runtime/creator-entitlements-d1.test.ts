import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createPendingStripeOrder, createUserTemplate, deleteUserTemplate, ensureUser,
  fulfillStripeOrder, getCreatorEntitlements, listUserTemplates, renameUserTemplate,
} from '../../worker/db';

const A = 'user_creator_a';
const B = 'user_creator_b';

beforeEach(async () => {
  await ensureUser(env.DB, A, 'creator-a@example.test');
  await ensureUser(env.DB, B, 'creator-b@example.test');
});

afterEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM custom_templates WHERE user_id IN (?, ?)').bind(A, B),
    env.DB.prepare('DELETE FROM credit_transactions WHERE user_id IN (?, ?)').bind(A, B),
    env.DB.prepare('DELETE FROM orders WHERE user_id IN (?, ?)').bind(A, B),
    env.DB.prepare('DELETE FROM credit_accounts WHERE user_id IN (?, ?)').bind(A, B),
    env.DB.prepare('DELETE FROM users WHERE id IN (?, ?)').bind(A, B),
  ]);
});

async function pending(session: string, userId = A) {
  return createPendingStripeOrder(env.DB, {
    userId, stripeSessionId: session, packageId: 'starter_20',
    amountPaidCents: 199, currency: 'usd', creditsGranted: 20,
  });
}

async function purchase(session: string, userId = A) {
  const order = await pending(session, userId);
  const result = await fulfillStripeOrder(env.DB, session, 'pi_' + session);
  expect(result.status).toBe('completed');
  return order;
}

async function shiftCompletion(id: string, modifier: string) {
  await env.DB.prepare('UPDATE orders SET fulfilled_at = datetime(CURRENT_TIMESTAMP, ?) WHERE id = ?')
    .bind(modifier, id).run();
}

async function seedTemplates(userId: string, count: number) {
  await env.DB.prepare(`
    WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < ?)
    INSERT INTO custom_templates (id, user_id, name, data)
    SELECT ? || '-' || n, ?, 'Template ' || n, '{}' FROM seq
  `).bind(count, userId, userId).run();
}

describe('Creator entitlements and cloud-template quotas against D1', () => {
  it('requires an eligible completed paid order and never grants another user access', async () => {
    const order = await pending('cs_creator_eligibility');
    expect(await getCreatorEntitlements(env.DB, A)).toEqual({
      tier: 'free', expiresAt: null, templateCount: 0, templateLimit: 50,
    });
    await fulfillStripeOrder(env.DB, order.stripe_session_id, 'pi_eligible');
    expect(await getCreatorEntitlements(env.DB, A)).toMatchObject({ tier: 'creator', templateLimit: 200 });
    expect(await getCreatorEntitlements(env.DB, B)).toMatchObject({ tier: 'free', templateLimit: 50 });
    // A completed flag alone, or a mismatched ledger owner, cannot qualify.
    await env.DB.prepare('UPDATE credit_transactions SET user_id = ? WHERE related_order_id = ?').bind(B, order.id).run();
    expect(await getCreatorEntitlements(env.DB, A)).toMatchObject({ tier: 'free', expiresAt: null });
    expect(await getCreatorEntitlements(env.DB, B)).toMatchObject({ tier: 'free', expiresAt: null });
  });

  it('renews from fulfillment time, not replay time; older orders cannot shorten or extend it', async () => {
    const first = await purchase('cs_creator_first');
    await shiftCompletion(first.id, '-6 months');
    const initial = await getCreatorEntitlements(env.DB, A);
    expect(initial.tier).toBe('creator');
    const expected = await env.DB.prepare("SELECT strftime('%Y-%m-%dT%H:%M:%SZ', datetime(fulfilled_at, '+12 months')) AS expiry FROM orders WHERE id = ?")
      .bind(first.id).first<{ expiry: string }>();
    expect(initial.expiresAt).toBe(expected?.expiry);
    await fulfillStripeOrder(env.DB, first.stripe_session_id, 'pi_retry');
    expect(await getCreatorEntitlements(env.DB, A)).toEqual(initial);

    const renewed = await purchase('cs_creator_renew');
    const second = await getCreatorEntitlements(env.DB, A);
    expect(Date.parse(second.expiresAt!)).toBeGreaterThan(Date.parse(initial.expiresAt!));
    await fulfillStripeOrder(env.DB, first.stripe_session_id, 'pi_delayed');
    expect(await getCreatorEntitlements(env.DB, A)).toEqual(second);
    await env.DB.prepare("UPDATE orders SET status = 'refunded' WHERE id = ?").bind(renewed.id).run();
    expect(await getCreatorEntitlements(env.DB, A)).toEqual(initial);
  });

  it('includes verified legacy orders and ignores review-needed, zero-value, and failed top-ups', async () => {
    const legacy = await purchase('cs_creator_legacy');
    await env.DB.prepare('UPDATE orders SET fulfilled_at = NULL WHERE id = ?').bind(legacy.id).run();
    expect(await getCreatorEntitlements(env.DB, A)).toMatchObject({ tier: 'creator' });
    await env.DB.prepare("UPDATE orders SET status = 'needs_review' WHERE id = ?").bind(legacy.id).run();
    expect(await getCreatorEntitlements(env.DB, A)).toMatchObject({ tier: 'free', expiresAt: null });
    await env.DB.prepare("UPDATE orders SET status = 'completed', amount_paid_cents = 0 WHERE id = ?").bind(legacy.id).run();
    expect(await getCreatorEntitlements(env.DB, A)).toMatchObject({ tier: 'free', expiresAt: null });
    await env.DB.batch([
      env.DB.prepare('UPDATE orders SET amount_paid_cents = 199 WHERE id = ?').bind(legacy.id),
      env.DB.prepare("UPDATE credit_transactions SET status = 'failed' WHERE related_order_id = ?").bind(legacy.id),
    ]);
    expect(await getCreatorEntitlements(env.DB, A)).toMatchObject({ tier: 'free', expiresAt: null });
  });

  it('keeps Creator after credits are spent and returns free at expiry without losing any templates', async () => {
    const order = await purchase('cs_creator_expiry');
    await env.DB.prepare('UPDATE credit_accounts SET balance = 0 WHERE user_id = ?').bind(A).run();
    expect(await getCreatorEntitlements(env.DB, A)).toMatchObject({ tier: 'creator' });
    await seedTemplates(A, 200);
    await shiftCompletion(order.id, '-2 years');
    expect(await getCreatorEntitlements(env.DB, A)).toMatchObject({ tier: 'free', templateCount: 200, templateLimit: 50 });
    expect((await getCreatorEntitlements(env.DB, A)).expiresAt).not.toBeNull();
    expect(await listUserTemplates(env.DB, A)).toHaveLength(200);
    expect(await listUserTemplates(env.DB, B)).toEqual([]);
    await expect(createUserTemplate(env.DB, A, 'No more', '{}')).rejects.toThrow('Template limit reached.');
    expect(await renameUserTemplate(env.DB, A, A + '-200', 'Still editable')).toBe(true);
    expect(await deleteUserTemplate(env.DB, A, A + '-200')).toBe(true);
    expect(await listUserTemplates(env.DB, A)).toHaveLength(199);
    await purchase('cs_creator_reactivated');
    expect(await createUserTemplate(env.DB, A, 'Renewed', '{}')).toMatchObject({ user_id: A });
    expect(await listUserTemplates(env.DB, A)).toHaveLength(200);
  });

  it('enforces 50 and 200 under concurrent creation, independently per user', async () => {
    await purchase('cs_creator_concurrent', A);
    await seedTemplates(A, 199);
    await seedTemplates(B, 49);
    for (const [user, limit] of [[A, 200], [B, 50]] as const) {
      const results = await Promise.allSettled(Array.from({ length: 10 }, (_, index) =>
        createUserTemplate(env.DB, user, 'Racing ' + index, '{}')));
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      for (const result of results) {
        if (result.status === 'rejected') expect(result.reason).toMatchObject({ message: 'Template limit reached.' });
      }
      expect(await listUserTemplates(env.DB, user)).toHaveLength(limit);
      expect(await getCreatorEntitlements(env.DB, user)).toMatchObject({ templateCount: limit, templateLimit: limit });
    }
  });
});
