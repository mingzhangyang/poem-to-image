import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as db from '../../worker/db';
import { getBalance } from '../../worker/db/accounts';
import { fulfillStripeOrder } from '../../worker/db/stripeOrders';
import { DuplicateGenerationRequestError, InsufficientCreditsError, reserveGeneration } from '../../worker/db/generation';

const USER_A = 'user_db_domains_a';
const USER_B = 'user_db_domains_b';
const RATE_KEY = 'db_domains_rate_limit';

beforeEach(async () => {
  await db.ensureUser(env.DB, USER_A, 'domain-a@example.test');
  await db.ensureUser(env.DB, USER_B, 'domain-b@example.test');
});

afterEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM custom_templates WHERE user_id IN (?, ?)').bind(USER_A, USER_B),
    env.DB.prepare('DELETE FROM credit_transactions WHERE user_id IN (?, ?)').bind(USER_A, USER_B),
    env.DB.prepare('DELETE FROM credit_accounts WHERE user_id IN (?, ?)').bind(USER_A, USER_B),
    env.DB.prepare('DELETE FROM users WHERE id IN (?, ?)').bind(USER_A, USER_B),
    env.DB.prepare('DELETE FROM rate_limits WHERE key = ?').bind(RATE_KEY),
  ]);
});

describe('database domain boundaries against D1', () => {
  it('re-exports the same operation and error identities from the database entry point', () => {
    expect(db.getBalance).toBe(getBalance);
    expect(db.fulfillStripeOrder).toBe(fulfillStripeOrder);
    expect(db.reserveGeneration).toBe(reserveGeneration);
    expect(db.DuplicateGenerationRequestError).toBe(DuplicateGenerationRequestError);
    expect(db.InsufficientCreditsError).toBe(InsufficientCreditsError);
  });

  it('ensures user/account rows idempotently without resetting existing credits', async () => {
    expect(await db.getBalance(env.DB, USER_A)).toBe(0);
    await env.DB.prepare('UPDATE credit_accounts SET balance = ? WHERE user_id = ?').bind(12, USER_A).run();
    await db.ensureUser(env.DB, USER_A, 'domain-a@example.test');
    await db.ensureUser(env.DB, USER_A, 'domain-a@example.test');
    expect(await getBalance(env.DB, USER_A)).toBe(12);
    expect(await db.getBalance(env.DB, USER_B)).toBe(0);
    const rows = await env.DB.prepare('SELECT COUNT(*) AS n FROM credit_accounts WHERE user_id = ?')
      .bind(USER_A).first<{ n: number }>();
    expect(rows?.n).toBe(1);
  });

  it('keeps transaction history scoped, succeeded-only and newest-first', async () => {
    const rows = [
      ['db-domain-old', USER_A, 'succeeded', '2026-11-26 10:00:00'],
      ['db-domain-new', USER_A, 'succeeded', '2026-11-26 11:00:00'],
      ['db-domain-pending', USER_A, 'pending', '2026-11-26 12:00:00'],
      ['db-domain-failed', USER_A, 'failed', '2026-11-26 13:00:00'],
      ['db-domain-other', USER_B, 'succeeded', '2026-11-26 14:00:00'],
    ];
    await env.DB.batch(rows.map(([id, userId, status, createdAt]) =>
      env.DB.prepare(
        "INSERT INTO credit_transactions (id, user_id, type, amount, status, created_at) VALUES (?, ?, 'topup', 1, ?, ?)",
      ).bind(id, userId, status, createdAt),
    ));
    expect((await db.getTransactionHistory(env.DB, USER_A)).map((row) => row.id))
      .toEqual(['db-domain-new', 'db-domain-old']);
    expect((await db.getTransactionHistory(env.DB, USER_A, 1)).map((row) => row.id))
      .toEqual(['db-domain-new']);
    expect((await db.getTransactionHistory(env.DB, USER_B)).map((row) => row.id))
      .toEqual(['db-domain-other']);
  });

  it('keeps custom template reads and mutations isolated by owner', async () => {
    const template = await db.createUserTemplate(env.DB, USER_A, 'First', '{"test":true}');
    expect(template.user_id).toBe(USER_A);
    expect(await db.listUserTemplates(env.DB, USER_B)).toEqual([]);
    expect(await db.renameUserTemplate(env.DB, USER_B, template.id, 'Unauthorized')).toBe(false);
    expect(await db.deleteUserTemplate(env.DB, USER_B, template.id)).toBe(false);
    expect(await db.renameUserTemplate(env.DB, USER_A, template.id, 'Renamed')).toBe(true);
    expect(await db.listUserTemplates(env.DB, USER_A)).toEqual([
      expect.objectContaining({ id: template.id, name: 'Renamed', data: '{"test":true}' }),
    ]);
    expect(await db.deleteUserTemplate(env.DB, USER_A, template.id)).toBe(true);
    expect(await db.listUserTemplates(env.DB, USER_A)).toEqual([]);
  });

  it('stores template data verbatim, including the vertical poem box height', async () => {
    const data = JSON.stringify({ decorations: { poemPosition: { positionX: 50, positionY: 50, boxHeight: 70 } } });
    const template = await db.createUserTemplate(env.DB, USER_A, 'Tall columns', data);
    const [listed] = await db.listUserTemplates(env.DB, USER_A);
    expect(listed).toMatchObject({ id: template.id, data });
    expect(JSON.parse(listed.data).decorations.poemPosition.boxHeight).toBe(70);
  });

  it('retains the 50-template creation limit', async () => {
    await env.DB.batch(Array.from({ length: 50 }, (_, index) =>
      env.DB.prepare('INSERT INTO custom_templates (id, user_id, name, data) VALUES (?, ?, ?, ?)')
        .bind('db-domain-template-' + index, USER_A, 'Template ' + index, '{}'),
    ));
    await expect(db.createUserTemplate(env.DB, USER_A, 'Over limit', '{}'))
      .rejects.toThrow('Template limit reached.');
    expect(await db.listUserTemplates(env.DB, USER_A)).toHaveLength(50);
    expect(await db.createUserTemplate(env.DB, USER_B, 'Independent limit', '{}'))
      .toMatchObject({ user_id: USER_B });
  });

  it('retains rate-limit counts and resets at the next bucket boundary', async () => {
    const limit = 2;
    const window = 60;
    const now = 120_000;
    expect(await db.consumeRateLimit(env.DB, RATE_KEY, limit, window, now))
      .toEqual({ allowed: true, remaining: 1, retryAfterSeconds: 60 });
    expect(await db.consumeRateLimit(env.DB, RATE_KEY, limit, window, now + 1_000))
      .toEqual({ allowed: true, remaining: 0, retryAfterSeconds: 59 });
    expect(await db.consumeRateLimit(env.DB, RATE_KEY, limit, window, now + 59_000))
      .toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 1 });
    expect(await db.consumeRateLimit(env.DB, RATE_KEY, limit, window, now + 60_000))
      .toEqual({ allowed: true, remaining: 1, retryAfterSeconds: 60 });
  });
});
