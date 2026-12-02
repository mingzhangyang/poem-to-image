import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { handleStripeWebhook } from '../../worker/billing';
import { createPendingStripeOrder, ensureUser, fulfillStripeOrder, getBalance, getCreatorEntitlements, getStripeOrderBySessionId } from '../../worker/db';
import { drainPaymentRiskAlerts } from '../../worker/paymentRiskNotifications';
import { weeklyPaymentRiskLines } from '../../worker/shares/paymentRiskReport';
import type { WorkerEnv } from '../../worker/env';

const secret = 'whsec_fixture_only';
const apiKey = 'sk_test_fixture_only';
const id = (prefix: string) => prefix + crypto.randomUUID().replaceAll('-', '');
async function fixture() {
  const userId = id('user_'), sessionId = id('cs_test_'), intent = id('pi_');
  await ensureUser(env.DB, userId, 'secret@example.test');
  const order = await createPendingStripeOrder(env.DB, {
    userId, stripeSessionId: sessionId, packageId: 'starter_20', amountPaidCents: 199, currency: 'usd', creditsGranted: 20,
  });
  await fulfillStripeOrder(env.DB, sessionId, intent);
  return { userId, sessionId, intent, order };
}
function event(intent: string | null, type = 'refund.created', extras: Record<string, unknown> = {}) {
  return { id: id('evt_'), type, created: Math.floor(Date.now() / 1000), livemode: false,
    data: { object: { object: 'refund', id: id('re_'), payment_intent: intent, charge: id('ch_'),
      amount: 100, currency: 'usd', status: 'pending', metadata: { userId: 'untrusted' },
      receipt_number: 'private-receipt', ...extras } } };
}
async function signed(value: unknown, signingSecret = secret, age = 0, configuredKey = apiKey) {
  const body = JSON.stringify(value), t = Math.floor(Date.now() / 1000) - age;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(signingSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(t + '.' + body))),
    b => b.toString(16).padStart(2, '0')).join('');
  return handleStripeWebhook(new Request('https://inkpoem.test/api/billing/webhook/stripe', {
    method: 'POST', body, headers: { 'stripe-signature': 't=' + t + ',v1=' + signature },
  }), env.DB, secret, configuredKey);
}
const read = (eventId: string) => env.DB.prepare('SELECT * FROM billing_risk_events WHERE event_id = ?').bind(eventId).first();

describe('signed Stripe refund and dispute observations', () => {
  it('verifies signatures and expiry, persists concurrent replay once, and never changes a fulfilled order or Creator', async () => {
    const x = await fixture(), e = event(x.intent);
    const before = await getCreatorEntitlements(env.DB, x.userId);
    expect((await signed(e, 'wrong_secret')).status).toBe(400);
    expect((await signed(e, secret, 600)).status).toBe(400);
    expect(await read(e.id)).toBeNull();
    const results = await Promise.all(Array.from({ length: 5 }, () => signed(e)));
    expect(results.every(res => res.status === 202)).toBe(true);
    expect(await read(e.id)).toMatchObject({ association: 'matched', order_id: x.order.id, amount_minor: 100, kind: 'refund' });
    expect(JSON.stringify(await read(e.id))).not.toContain('private-receipt');
    expect(JSON.stringify(await read(e.id))).not.toContain('untrusted');
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM billing_risk_notifications WHERE event_id = ?').bind(e.id).first()).toMatchObject({ n: 1 });
    expect((await signed({ ...e, data: { object: { ...e.data.object, amount: 101 } } })).status).toBe(409);
    expect(await getBalance(env.DB, x.userId)).toBe(20);
    expect(await getCreatorEntitlements(env.DB, x.userId)).toEqual(before);
    expect((await getStripeOrderBySessionId(env.DB, x.sessionId))?.status).toBe('completed');
  });

  it('records distinct out-of-order refund updates, aggregate charge refunds and disputes without reversal', async () => {
    const x = await fixture(), e = event(x.intent);
    const changed = { ...e, id: id('evt_'), type: 'refund.failed', created: e.created + 1,
      data: { object: { ...e.data.object, status: 'failed' } } };
    const charge = event(x.intent, 'charge.refunded', { object: 'charge', id: id('ch_'), amount: 199, amount_refunded: 100, refunded: false });
    const dispute = event(x.intent, 'charge.dispute.created', { object: 'dispute', id: id('du_'), amount: 199, status: 'needs_response',
      evidence: { customer_email_address: 'secret@example.test' } });
    for (const observation of [changed, e, charge, dispute]) expect((await signed(observation)).status).toBe(202);
    expect(await read(changed.id)).toMatchObject({ observed_status: 'failed', association: 'matched' });
    expect(await read(charge.id)).toMatchObject({ kind: 'charge_refund', amount_minor: 100, observed_status: 'partial' });
    expect(await read(dispute.id)).toMatchObject({ kind: 'dispute', association: 'matched' });
    expect(JSON.stringify(await read(dispute.id))).not.toContain('secret@example.test');
    expect(await getBalance(env.DB, x.userId)).toBe(20);
  });

  it('fails association closed for missing, conflicting, wrong-mode or ambiguous order snapshots', async () => {
    const x = await fixture();
    const missing = event(null), other = event(id('pi_')), wrong = event(x.intent, 'refund.created', { currency: 'eur' });
    const wrongMode = { ...event(x.intent), livemode: true };
    const unconfigured = event(x.intent);
    for (const e of [missing, other, wrong, wrongMode]) expect((await signed(e)).status).toBe(202);
    expect((await signed(unconfigured, secret, 0, 'unrecognized-key')).status).toBe(202);
    for (const [e, association] of [[missing, 'missing_intent'], [other, 'missing_order'], [wrong, 'snapshot_mismatch'], [wrongMode, 'mode_mismatch'], [unconfigured, 'mode_unverified']] as const) {
      expect(await read(e.id)).toMatchObject({ association, order_id: null });
    }
    const second = await fixture();
    await env.DB.prepare('UPDATE orders SET stripe_payment_intent_id = ? WHERE id = ?').bind(x.intent, second.order.id).run();
    const ambiguous = event(x.intent);
    expect((await signed(ambiguous)).status).toBe(202);
    expect(await read(ambiguous.id)).toMatchObject({ association: 'ambiguous_order', order_id: null });
  });

  it('retries persistence failures rather than acknowledging a lost event or outbox', async () => {
    const x = await fixture(), e = event(x.intent);
    await env.DB.prepare("CREATE TRIGGER fail_risk_outbox BEFORE INSERT ON billing_risk_notifications BEGIN SELECT RAISE(ABORT, 'fixture failure'); END").run();
    try {
      expect((await signed(e)).status).toBe(503);
      expect(await read(e.id)).toBeNull();
    } finally {
      await env.DB.prepare('DROP TRIGGER fail_risk_outbox').run();
    }
    expect((await signed(e)).status).toBe(202);
    expect(await read(e.id)).not.toBeNull();
  });

  it('audits one manual review per event, does not reopen on replay, and preserves the order', async () => {
    const x = await fixture(), e = event(x.intent);
    await signed(e);
    const insert = () => env.DB.prepare("INSERT INTO billing_risk_reviews(event_id,outcome,reviewer_ref,evidence_ref) VALUES (?,'verified_no_action','ops-1','ticket-1')").bind(e.id).run();
    await insert();
    await expect(insert()).rejects.toThrow();
    await expect(env.DB.prepare("UPDATE billing_risk_reviews SET outcome = 'unrelated' WHERE event_id = ?").bind(e.id).run()).rejects.toThrow();
    expect((await signed(e)).status).toBe(202);
    expect(await env.DB.prepare('SELECT outcome FROM billing_risk_reviews WHERE event_id = ?').bind(e.id).first()).toMatchObject({ outcome: 'verified_no_action' });
    expect(await getBalance(env.DB, x.userId)).toBe(20);
    expect((await getStripeOrderBySessionId(env.DB, x.sessionId))?.status).toBe('completed');
  });

  it('bounds alerts, retains failures for retry and reports only aggregates', async () => {
    const x = await fixture(), e = event(x.intent);
    await signed(e);
    // Test storage is isolated per test. Reset only the simulated hour slot.
    const releaseHour = () => env.DB.prepare("UPDATE billing_risk_state SET dispatch_hour = '2000-01-01T00', lease_token = NULL, lease_until = NULL WHERE id = 1").run();
    await releaseHour();
    const messages: string[] = [];
    const mailEnv = { ...env, BILLING_RISK_ALERT_EMAIL: 'true', GALLERY_EMAIL_FROM: 'gallery@example.test', GALLERY_EMAIL_TO: 'ops@example.test',
      GALLERY_REVIEW_EMAIL: { send: async (message: { text: string }) => {
        messages.push(message.text); return { messageId: messages.length === 1 ? '' : 'accepted' };
      } } } as unknown as WorkerEnv;
    await drainPaymentRiskAlerts({ ...mailEnv, BILLING_RISK_ALERT_EMAIL: 'false' });
    expect(messages).toHaveLength(0);
    await Promise.all([drainPaymentRiskAlerts(mailEnv), drainPaymentRiskAlerts(mailEnv)]);
    expect(messages).toHaveLength(1);
    expect(await env.DB.prepare('SELECT sent_at FROM billing_risk_notifications WHERE event_id = ?').bind(e.id).first()).toMatchObject({ sent_at: null });
    await drainPaymentRiskAlerts(mailEnv);
    expect(messages).toHaveLength(1);
    await releaseHour();
    await drainPaymentRiskAlerts(mailEnv);
    expect(messages).toHaveLength(2);
    expect(await env.DB.prepare('SELECT sent_at FROM billing_risk_notifications WHERE event_id = ?').bind(e.id).first()).toMatchObject({ sent_at: expect.any(String) });
    expect(messages.join('\n')).not.toContain(x.intent);
    expect(messages.join('\n')).not.toContain(e.id);
    expect(messages.join('\n')).not.toContain(x.userId);
    const report = (await weeklyPaymentRiskLines(env.DB, '2000-01-01', '2100-01-01')).join('\n');
    expect(report).toContain('Distinct observed refund objects:');
    expect(report).not.toContain(e.id);
  });
});
