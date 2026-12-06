import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { WorkerEnv } from '../../worker/env';
import { ensureUser, createPendingStripeOrder, fulfillStripeOrder } from '../../worker/db';
import { capturePrivateDaily, maintainPrivateAlerts, PRIVATE_ALERT } from '../../worker/privateProjects/operations';
import { readWeeklyBusiness, weeklyBusinessLines } from '../../worker/shares/businessReport';
import { commitSnapshot, reserveSnapshot } from '../../worker/privateProjects/store';

// Worker-runtime tests share the test D1 database. Each independent alert
// scenario starts with an empty outbox and unused UTC-hour dispatch slot.
async function resetAlertFixture(): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM private_budget_alerts'),
    env.DB.prepare('DELETE FROM private_alert_dispatch'),
  ]);
}

describe('R3-E1-B aggregate reporting and guarded debt release', () => {
  it('uses fulfilled ledger, account and terminal generation records without leaking identifiers', async () => {
    const owner = 'ops-report-' + crypto.randomUUID();
    await ensureUser(env.DB, owner, 'sensitive@example.test');
    const order = await createPendingStripeOrder(env.DB, {
      userId: owner, stripeSessionId: 'cs_' + crypto.randomUUID(), packageId: 'starter_20',
      amountPaidCents: 199, currency: 'usd', creditsGranted: 20,
    });
    await fulfillStripeOrder(env.DB, order.stripe_session_id, 'pi_' + crypto.randomUUID());
    const request = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET created_at = '2026-11-30 12:00:00' WHERE id = ?").bind(owner),
      env.DB.prepare("UPDATE orders SET fulfilled_at = '2026-11-30 12:00:00' WHERE id = ?").bind(order.id),
      env.DB.prepare("INSERT INTO generation_requests(id,user_id,provider,prompt_length,cost_credits,status,completed_at) VALUES (?,?,'test',5,2,'succeeded','2026-11-30 12:00:00')").bind(request, owner),
      env.DB.prepare("INSERT INTO credit_transactions(id,user_id,type,amount,related_request_id,status) VALUES (?,?,'generate_debit',-2,?,'succeeded')").bind(crypto.randomUUID(), owner, request),
      env.DB.prepare("INSERT INTO generation_requests(id,user_id,provider,prompt_length,cost_credits,status,completed_at) VALUES (?,?,'test',5,2,'failed','2026-12-06 23:59:59')").bind(crypto.randomUUID(), owner),
      env.DB.prepare("INSERT INTO generation_requests(id,user_id,provider,prompt_length,cost_credits,status,completed_at) VALUES (?,?,'test',5,2,'failed','2026-12-07 00:00:00')").bind(crypto.randomUUID(), owner),
    ]);
    const t = await readWeeklyBusiness(env.DB, '2026-11-30', '2026-12-07');
    expect(t).toMatchObject({ newAccounts: 1, orders: 1, usdCents: 199, generationsSucceeded: 1, generationsFailed: 1, creditsConsumed: 2, unmatchedDebits: 0 });
    const text = (await weeklyBusinessLines(env.DB, '2026-11-30', '2026-12-07')).join('\n');
    expect(text).toContain('not net revenue/profit');
    expect(text).not.toContain(owner);
    expect(text).not.toContain('sensitive@example.test');
    expect(text).not.toContain(order.stripe_session_id);
  });

  it('counts accounts over their own package storage, not one Creator limit', async () => {
    const owner = 'ops-storage-' + crypto.randomUUID();
    await ensureUser(env.DB, owner, 'storage@example.test');
    const buy = async (packageId: string, amountPaidCents: number, creditsGranted: number) => {
      const order = await createPendingStripeOrder(env.DB, {
        userId: owner, stripeSessionId: 'cs_' + crypto.randomUUID(), packageId, amountPaidCents, currency: 'usd', creditsGranted,
      });
      await fulfillStripeOrder(env.DB, order.stripe_session_id, 'pi_' + crypto.randomUUID());
      return order;
    };
    const plus = await buy('plus_112', 999, 112);
    const project = { projectId: crypto.randomUUID(), baseRevision: 0, userId: owner, byteSize: 300_000_000,
      objectId: crypto.randomUUID(), title: 'Ink', digest: 'test-digest', assetIndex: {} };
    expect(await reserveSnapshot(env.DB, project)).toBe(true);
    expect(await commitSnapshot(env.DB, project)).toBe(true);
    const over = async () => (await readWeeklyBusiness(env.DB, '2026-11-30', '2026-12-07')).overPrivate;
    const before = await over();
    // 300 MB fits Plus (1 GB). With only a Starter purchase active (250 MB), it is over.
    await env.DB.prepare("UPDATE orders SET fulfilled_at = datetime('now', '-13 months') WHERE id = ?").bind(plus.id).run();
    await buy('starter_20', 199, 20);
    expect(await over()).toBe(before + 1);
  });

  it('captures one daily snapshot and invalidates the physical baseline on ledger drift', async () => {
    const { day } = (await env.DB.prepare("SELECT date('now') AS day").first<{ day: string }>())!;
    await env.DB.prepare('DELETE FROM private_ops_daily WHERE day = ?').bind(day).run();
    const before = (await env.DB.prepare('SELECT tracked_bytes, baseline_verified_at FROM private_storage_budget WHERE id = 1')
      .first<{ tracked_bytes: number; baseline_verified_at: string | null }>())!;
    try {
      await env.DB.prepare('UPDATE private_storage_budget SET tracked_bytes = tracked_bytes + 1, baseline_verified_at = CURRENT_TIMESTAMP WHERE id = 1').run();
      expect(await capturePrivateDaily(env.DB, day, new Date(day + 'T08:59:00Z'))).toBeNull();
      const captured = await capturePrivateDaily(env.DB, day, new Date(day + 'T09:00:00Z'));
      expect(captured).toMatchObject({ ledger_mismatch: 1, tracked_bytes: before.tracked_bytes + 1 });
      expect(await env.DB.prepare('SELECT baseline_verified_at FROM private_storage_budget WHERE id = 1').first()).toMatchObject({ baseline_verified_at: null });
      await env.DB.prepare('UPDATE private_storage_budget SET tracked_bytes = ? WHERE id = 1').bind(before.tracked_bytes).run();
      expect(await capturePrivateDaily(env.DB, day, new Date(day + 'T10:00:00Z'))).toEqual(captured);
    } finally {
      await env.DB.prepare('UPDATE private_storage_budget SET tracked_bytes = ?, baseline_verified_at = ? WHERE id = 1').bind(before.tracked_bytes, before.baseline_verified_at).run();
    }
  });

  it('retries a prior-day alert even if current reasons disappear, without duplicate accepted delivery', async () => {
    await resetAlertFixture();
    const day = '2000-01-01';
    const messages: string[] = [];
    const config = { ...env, PRIVATE_PROJECT_BUDGET_ALERT_EMAIL: 'true',
      GALLERY_EMAIL_FROM: 'gallery@inkpoem.com', GALLERY_EMAIL_TO: 'ops@example.test',
      GALLERY_REVIEW_EMAIL: { send: async (m: { text: string }) => {
        messages.push(m.text); return { messageId: messages.length === 1 ? '' : 'accepted' };
      } },
    } as unknown as WorkerEnv;
    await maintainPrivateAlerts(config, day, PRIVATE_ALERT.ledgerMismatch);
    await maintainPrivateAlerts(config, '2000-01-02', 0);
    expect(messages).toHaveLength(1);
    await env.DB.prepare("UPDATE private_budget_alerts SET lease_until = datetime('now', '-1 minute') WHERE day = ?").bind(day).run();
    await env.DB.prepare("UPDATE private_alert_dispatch SET utc_hour = strftime('%Y-%m-%dT%H', 'now', '-1 hour') WHERE id = 1").run();
    await Promise.all([maintainPrivateAlerts(config, '2000-01-02', 0), maintainPrivateAlerts(config, '2000-01-02', 0)]);
    expect(messages).toHaveLength(2);
    expect(messages[1]).toContain('ledgerMismatch');
    expect(await env.DB.prepare('SELECT sent_at FROM private_budget_alerts WHERE day = ?').bind(day).first()).toMatchObject({ sent_at: expect.any(String) });
    await maintainPrivateAlerts(config, '2000-01-02', 0);
    expect(messages).toHaveLength(2);
  });

  it('acknowledges an accepted alert even when a new reason arrives during delivery', async () => {
    await resetAlertFixture();
    const day = '2000-01-03';
    let start!: () => void;
    let finish!: () => void;
    const started = new Promise<void>(resolve => { start = resolve; });
    const hold = new Promise<void>(resolve => { finish = resolve; });
    const messages: string[] = [];
    const config = { ...env, PRIVATE_PROJECT_BUDGET_ALERT_EMAIL: 'true',
      GALLERY_EMAIL_FROM: 'gallery@inkpoem.com', GALLERY_EMAIL_TO: 'ops@example.test',
      GALLERY_REVIEW_EMAIL: { send: async (m: { text: string }) => {
        messages.push(m.text); if (messages.length === 1) { start(); await hold; } return { messageId: 'accepted' };
      } },
    } as unknown as WorkerEnv;
    const first = maintainPrivateAlerts(config, day, PRIVATE_ALERT.dailyCount);
    try {
      await Promise.race([started, first.then(() => { throw new Error('No dispatch'); })]);
      await maintainPrivateAlerts(config, day, PRIVATE_ALERT.ledgerMismatch);
      expect(messages).toHaveLength(1);
    } finally {
      finish();
      await first;
    }
    expect(await env.DB.prepare('SELECT reason_mask, sent_at FROM private_budget_alerts WHERE day = ?').bind(day).first())
      .toMatchObject({ reason_mask: PRIVATE_ALERT.dailyCount | PRIVATE_ALERT.ledgerMismatch, sent_at: expect.any(String) });
    await env.DB.prepare("UPDATE private_alert_dispatch SET utc_hour = strftime('%Y-%m-%dT%H', 'now', '-1 hour') WHERE id = 1").run();
    await maintainPrivateAlerts(config, day, 0);
    expect(messages).toHaveLength(1);
  });

  it('claims only the oldest backlog day once per UTC hour across overlapping and sequential calls', async () => {
    await resetAlertFixture();
    const oldest = '2000-02-01', next = '2000-02-02';
    await env.DB.batch([oldest, next].map(day => env.DB.prepare(
      'INSERT INTO private_budget_alerts(day, reason_mask) VALUES (?, ?)').bind(day, PRIVATE_ALERT.storage)));
    let start!: () => void;
    let finish!: () => void;
    const started = new Promise<void>(resolve => { start = resolve; });
    const hold = new Promise<void>(resolve => { finish = resolve; });
    const messages: string[] = [];
    const config = { ...env, PRIVATE_PROJECT_BUDGET_ALERT_EMAIL: 'true',
      GALLERY_EMAIL_FROM: 'gallery@inkpoem.com', GALLERY_EMAIL_TO: 'ops@example.test',
      GALLERY_REVIEW_EMAIL: { send: async (m: { text: string }) => {
        messages.push(m.text); if (messages.length === 1) { start(); await hold; } return { messageId: 'accepted' };
      } },
    } as unknown as WorkerEnv;
    const first = maintainPrivateAlerts(config, next, 0);
    try {
      await Promise.race([started, first.then(() => { throw new Error('No dispatch'); })]);
      await maintainPrivateAlerts(config, next, 0);
      expect(messages).toHaveLength(1);
      expect(messages[0]).toContain(oldest);
    } finally {
      finish();
      await first;
    }
    await maintainPrivateAlerts(config, next, 0);
    expect(messages).toHaveLength(1);
    // Pruning an old accepted day must not reset the current-hour gate.
    await env.DB.prepare('DELETE FROM private_budget_alerts WHERE day = ?').bind(oldest).run();
    await maintainPrivateAlerts(config, next, 0);
    expect(messages).toHaveLength(1);
    await env.DB.prepare("UPDATE private_alert_dispatch SET utc_hour = strftime('%Y-%m-%dT%H', 'now', '-1 hour') WHERE id = 1").run();
    await maintainPrivateAlerts(config, next, 0);
    expect(messages).toHaveLength(2);
    expect(messages[1]).toContain(next);
  });

  it('measures stale garbage from queue entry, including legacy writer transitions', async () => {
    const owner = 'cleanup-age-' + crypto.randomUUID();
    await ensureUser(env.DB, owner, 'cleanup@example.test');
    const fresh = crypto.randomUUID(), stale = crypto.randomUUID();
    for (const id of [fresh, stale]) {
      await env.DB.prepare(`INSERT INTO private_project_objects(id,user_id,project_id,base_revision,title,byte_size,digest,asset_index,state,created_at)
        VALUES (?,?,?,0,'',1,'','{}','history',datetime('now','-7 days'))`).bind(id, owner, crypto.randomUUID()).run();
      await env.DB.prepare("UPDATE private_project_objects SET state = 'garbage' WHERE id = ?").bind(id).run();
    }
    await env.DB.prepare("UPDATE private_project_objects SET garbage_since = datetime('now','-25 hours') WHERE id = ?").bind(stale).run();
    // Repeated retirement/metadata cleanup must not restart the clock.
    await env.DB.prepare("UPDATE private_project_objects SET state = 'garbage', title = '' WHERE id = ?").bind(stale).run();
    const { day } = (await env.DB.prepare("SELECT date('now') AS day").first<{ day: string }>())!;
    await env.DB.prepare('DELETE FROM private_ops_daily WHERE day = ?').bind(day).run();
    expect(await capturePrivateDaily(env.DB, day, new Date(day + 'T09:00:00Z')))
      .toMatchObject({ garbage_count: 2, stale_garbage: 1 });
  });

  it('requires exact debt, no references or pending writers, and records immutable release without refunding traffic', async () => {
    const id = crypto.randomUUID(), created = '2026-01-01 00:00:00';
    const insert = (size: number) => env.DB.prepare(`
      INSERT INTO private_storage_debt_releases(debt_id, byte_size, debt_created_at, evidence_ref)
      VALUES (?, ?, ?, 'staging-ticket-1')
    `).bind(id, size, created).run();
    const before = (await env.DB.prepare('SELECT uncertain_bytes FROM private_storage_budget WHERE id = 1').first<{ uncertain_bytes: number }>())!.uncertain_bytes;
    await env.DB.prepare('INSERT INTO private_storage_uncertain(id, byte_size, created_at) VALUES (?, 17, ?)').bind(id, created).run();
    await expect(insert(18)).rejects.toThrow();
    const owner = 'debt-test-' + crypto.randomUUID();
    await ensureUser(env.DB, owner, 'debt@example.test');
    const pendingId = crypto.randomUUID();
    await env.DB.prepare(`INSERT INTO private_project_objects(id,user_id,project_id,base_revision,title,byte_size,digest,asset_index,state)
      VALUES (?,?,?,0,'',1,'','{}','pending')`).bind(pendingId, owner, crypto.randomUUID()).run();
    await expect(insert(17)).rejects.toThrow();
    await env.DB.prepare("UPDATE private_project_objects SET state = 'garbage' WHERE id = ?").bind(pendingId).run();
    await env.DB.prepare('DELETE FROM private_project_objects WHERE id = ?').bind(pendingId).run();
    const dailyBefore = await env.DB.prepare("SELECT write_attempts, write_bytes FROM private_budget_days WHERE day = date('now')").first();
    // Test fixture attestation only: no R2 object or real provider request exists.
    await insert(17);
    expect(await env.DB.prepare('SELECT * FROM private_storage_uncertain WHERE id = ?').bind(id).first()).toBeNull();
    expect(await env.DB.prepare('SELECT uncertain_bytes, baseline_verified_at, inventory_completed_at FROM private_storage_budget WHERE id = 1').first())
      .toMatchObject({ uncertain_bytes: before + 1, baseline_verified_at: null, inventory_completed_at: null });
    expect(await env.DB.prepare("SELECT write_attempts, write_bytes FROM private_budget_days WHERE day = date('now')").first()).toEqual(dailyBefore);
    await expect(insert(17)).rejects.toThrow();
    await expect(env.DB.prepare('DELETE FROM private_storage_debt_releases WHERE debt_id = ?').bind(id).run()).rejects.toThrow();
  });
});
