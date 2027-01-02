import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  handleCreateCheckoutSession,
  handleGetCheckoutStatus,
  handleStripeWebhook,
} from '../../worker/billing';
import { ensureUser, getBalance, getCreatorEntitlements, getStripeOrderBySessionId } from '../../worker/db';
import type { WorkerEnv } from '../../worker/env';
import { runOperationalChecks } from '../../worker/maintenance';
import { sweepUnsettledOrders } from '../../worker/orderSweep';

const USER_ID = 'user_checkout_flow';
const API_KEY = 'sk_test_fixture_only';
const WEBHOOK_SECRET = 'whsec_fixture_only';
const ORIGIN = 'https://inkpoem.test';
const testEnv = { ...env, STRIPE_SECRET_KEY: API_KEY } as unknown as WorkerEnv;

interface FakeSession {
  id: string;
  amount_total: number;
  currency: string;
  payment_status: string;
  payment_intent: string | null;
  metadata: Record<string, string>;
  successUrl: string;
  cancelUrl: string;
}

/** Stripe's documented behavior: only the literal token is substituted. */
class FakeStripe {
  sessions = new Map<string, FakeSession>();
  reads: string[] = [];
  outage = false;

  handle = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    if (url.origin !== 'https://api.stripe.com') throw new Error('Unexpected request: ' + url.origin);
    if (init?.method === 'POST') {
      const form = new URLSearchParams(String(init.body));
      const id = 'cs_test_flow_' + (this.sessions.size + 1);
      this.sessions.set(id, {
        id,
        amount_total: Number(form.get('line_items[0][price_data][unit_amount]')),
        currency: form.get('line_items[0][price_data][currency]')!,
        payment_status: 'unpaid',
        payment_intent: null,
        metadata: { userId: form.get('metadata[userId]')!, packageId: form.get('metadata[packageId]')! },
        successUrl: form.get('success_url')!,
        cancelUrl: form.get('cancel_url')!,
      });
      return Response.json({ id, url: 'https://checkout.stripe.test/' + id });
    }
    const id = decodeURIComponent(url.pathname.split('/').pop()!);
    this.reads.push(id);
    if (this.outage) return Response.json({ error: { message: 'Stripe is down.' } }, { status: 500 });
    const session = this.sessions.get(id);
    return session
      ? Response.json(session)
      : Response.json({ error: { message: 'No such checkout.session: ' + id } }, { status: 404 });
  };

  pay(id: string): FakeSession {
    const session = this.sessions.get(id)!;
    session.payment_status = 'paid';
    session.payment_intent = 'pi_' + id;
    return session;
  }

  /** The URL the customer's browser lands on after paying. */
  redirect(id: string): URL {
    return new URL(this.sessions.get(id)!.successUrl.replace('{CHECKOUT_SESSION_ID}', id));
  }
}

let stripe: FakeStripe;

beforeEach(async () => {
  await env.DB.batch(['billing_events', 'credit_transactions', 'orders', 'credit_accounts', 'users']
    .map((table) => env.DB.prepare('DELETE FROM ' + table)));
  await ensureUser(env.DB, USER_ID, '');
  stripe = new FakeStripe();
  vi.spyOn(globalThis, 'fetch').mockImplementation(stripe.handle);
});

afterEach(() => { vi.restoreAllMocks(); });

async function startCheckout(packageId = 'starter_20', returnPath = '/account'): Promise<string> {
  const response = await handleCreateCheckoutSession(
    new Request(ORIGIN + '/api/billing/checkout-session', { method: 'POST', body: JSON.stringify({ packageId, returnPath }) }),
    env.DB, USER_ID, '', API_KEY, ORIGIN,
  );
  expect(response.status).toBe(200);
  return [...stripe.sessions.keys()].at(-1)!;
}

async function openReturnPage(landing: URL): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await handleGetCheckoutStatus(
    new Request(ORIGIN + '/api/billing/checkout-status?session_id='
      + encodeURIComponent(landing.searchParams.get('session_id') ?? '')),
    env.DB, USER_ID, '', API_KEY,
  );
  return { status: response.status, body: await response.json() };
}

async function deliverWebhook(session: FakeSession): Promise<Response> {
  const body = JSON.stringify({ id: 'evt_' + session.id, type: 'checkout.session.completed', data: { object: session } });
  const timestamp = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(timestamp + '.' + body));
  const signature = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return handleStripeWebhook(new Request(ORIGIN + '/api/billing/webhook/stripe', {
    method: 'POST', body, headers: { 'stripe-signature': 't=' + timestamp + ',v1=' + signature },
  }), env.DB, WEBHOOK_SECRET, API_KEY);
}

async function age(sessionId: string, created: string, updated = created): Promise<void> {
  await env.DB
    .prepare("UPDATE orders SET created_at = datetime('now', ?), updated_at = datetime('now', ?) WHERE stripe_session_id = ?")
    .bind(created, updated, sessionId).run();
}

describe('checkout return URL', () => {
  it('gives Stripe the literal session token, never its percent-encoded form', async () => {
    const id = await startCheckout();
    expect(stripe.sessions.get(id)!.successUrl)
      .toBe(ORIGIN + '/account?billing=success&session_id={CHECKOUT_SESSION_ID}');
    expect(stripe.sessions.get(id)!.cancelUrl).toBe(ORIGIN + '/account?billing=cancel');
  });

  it('keeps other query parameters but not a session ID from an earlier purchase', async () => {
    const id = await startCheckout('starter_20', '/account?ref=a%26b&session_id=cs_old&billing=cancel');
    const landing = stripe.redirect(id);
    expect(landing.searchParams.getAll('session_id')).toEqual([id]);
    expect(landing.searchParams.getAll('billing')).toEqual(['success']);
    expect(landing.searchParams.get('ref')).toBe('a&b');
  });

  it('settles a paid order from the return page alone, and a late webhook adds nothing', async () => {
    const id = await startCheckout('pro_54');
    expect(await openReturnPage(stripe.redirect(id)))
      .toMatchObject({ status: 200, body: { fulfilled: false, status: 'pending', paymentStatus: 'unpaid' } });

    const session = stripe.pay(id);
    expect(await openReturnPage(stripe.redirect(id)))
      .toMatchObject({ status: 200, body: { fulfilled: true, status: 'completed', balance: 54 } });

    expect(await (await deliverWebhook(session)).json()).toMatchObject({ fulfilled: true, status: 'already_completed' });
    expect(await getBalance(env.DB, USER_ID)).toBe(54);
    expect(await getCreatorEntitlements(env.DB, USER_ID)).toMatchObject({ tier: 'creator' });
  });

  it('reports an amount mismatch for review instead of granting credits', async () => {
    const id = await startCheckout();
    stripe.pay(id).amount_total = 1;
    expect(await openReturnPage(stripe.redirect(id)))
      .toMatchObject({ status: 200, body: { fulfilled: false, status: 'needs_review', balance: 0 } });
    expect((await getStripeOrderBySessionId(env.DB, id))?.status).toBe('needs_review');
  });
});

describe('unsettled order sweep', () => {
  it('grants a paid order once when neither the webhook nor the return page ran', async () => {
    const id = await startCheckout();
    stripe.pay(id);
    await age(id, '-20 minutes');

    expect(await sweepUnsettledOrders(testEnv)).toEqual({ recovered: 1, failed: 0 });
    expect(await sweepUnsettledOrders(testEnv)).toEqual({ recovered: 0, failed: 0 });
    expect(await getBalance(env.DB, USER_ID)).toBe(20);
    expect(stripe.reads).toEqual([id]);
  });

  it('leaves recent, unpaid and expired checkouts alone without raising an alert', async () => {
    const [recent, unpaid, expired] = [await startCheckout(), await startCheckout(), await startCheckout()];
    stripe.pay(recent);
    await age(unpaid, '-1 day');
    await age(expired, '-4 days');

    expect(await sweepUnsettledOrders(testEnv)).toEqual({ recovered: 0, failed: 0 });
    expect(stripe.reads).toEqual([unpaid]);
    expect(await getBalance(env.DB, USER_ID)).toBe(0);
    for (const id of [recent, unpaid, expired]) {
      expect((await getStripeOrderBySessionId(env.DB, id))?.status).toBe('pending');
    }
  });

  it('reaches a paid order behind more abandoned checkouts than one run can check', async () => {
    for (let index = 0; index < 20; index += 1) await age(await startCheckout(), '-2 hours', '-90 minutes');
    const paid = await startCheckout();
    stripe.pay(paid);
    await age(paid, '-1 hour', '-1 hour');

    expect(await sweepUnsettledOrders(testEnv)).toEqual({ recovered: 0, failed: 0 });
    expect(stripe.reads).not.toContain(paid);
    expect(await sweepUnsettledOrders(testEnv)).toEqual({ recovered: 1, failed: 0 });
  });

  it('counts unreadable sessions as failures and retries them on the next run', async () => {
    const id = await startCheckout();
    stripe.pay(id);
    await age(id, '-20 minutes');

    stripe.outage = true;
    expect(await sweepUnsettledOrders(testEnv)).toEqual({ recovered: 0, failed: 1 });
    expect((await getStripeOrderBySessionId(env.DB, id))?.status).toBe('pending');

    stripe.outage = false;
    expect(await sweepUnsettledOrders(testEnv)).toEqual({ recovered: 1, failed: 0 });
  });

  it('does nothing where Stripe is not configured', async () => {
    await age(await startCheckout(), '-20 minutes');
    expect(await sweepUnsettledOrders({ ...testEnv, STRIPE_SECRET_KEY: undefined })).toEqual({ recovered: 0, failed: 0 });
    expect(stripe.reads).toEqual([]);
  });

  it('raises the reconciliation alert for a recovered order, an unreadable one and a mismatch', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const nextAlert = async () => {
      errors.mockClear();
      await runOperationalChecks(testEnv);
      const line = errors.mock.calls.map(([value]) => String(value)).find((value) => value.includes('ops.reconciliation_alert'));
      return line ? JSON.parse(line) as Record<string, unknown> : null;
    };

    const unpaid = await startCheckout();
    await age(unpaid, '-20 minutes');
    expect(await nextAlert()).toBeNull();

    stripe.outage = true;
    expect(await nextAlert()).toMatchObject({ failedOrderChecks: 1, recoveredPaidOrders: 0 });
    stripe.outage = false;

    stripe.pay(unpaid);
    expect(await nextAlert()).toMatchObject({ failedOrderChecks: 0, recoveredPaidOrders: 1 });
    expect(await nextAlert()).toBeNull();

    const mismatch = await startCheckout();
    stripe.pay(mismatch).currency = 'eur';
    await age(mismatch, '-20 minutes');
    expect(await nextAlert()).toMatchObject({ recoveredPaidOrders: 0, reviewItems: 2 });
  });
});
