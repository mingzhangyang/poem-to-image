import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import type { WorkerEnv } from '../../worker/env';
import { readBudgetUsage, readShareBudgets } from '../../worker/shares/budgets';
import { maintainShareBudgets, readShareHealth } from '../../worker/shares/budgetHealth';
import { completedWeek, sampleShareOutcome, sendWeeklyShareSummary, shouldRunDailyReport } from '../../worker/shares/weeklyReport';

const weekStart = '2026-11-30';
const reportDay = '2026-12-07';

function mailEnv(send: (message: { to: string; from: string; subject: string; text: string }) => Promise<{ messageId: string }>, overrides: Partial<WorkerEnv> = {}) {
  return {
    ...env, GALLERY_REVIEW_EMAIL: { send },
    GALLERY_EMAIL_FROM: 'gallery@inkpoem.com', GALLERY_EMAIL_TO: 'ops@example.test',
    ...overrides,
  } as unknown as WorkerEnv;
}

async function reportContext(config: WorkerEnv) {
  return {
    config: readShareBudgets(config),
    u: { ...await readBudgetUsage(env.DB), day: reportDay, started_day: '2026-11-01' },
    health: await readShareHealth(env.DB, 24),
  };
}

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM share_weekly_reports'),
    env.DB.prepare('DELETE FROM share_budget_days'),
    env.DB.prepare(`INSERT INTO share_budget_days(day, upload_attempts, anonymous_attempts, upload_bytes,
      anonymous_bytes, published_count, measured_storage_snapshot, snapshot_at, outcome_samples, outcome_server_errors, outcome_quota_rejections)
      VALUES ('2026-11-30', 8, 3, 1000000, 200000, 6, 2000000, '2026-11-30 09:00:00', 20, 2, 1),
      ('2026-12-06', 4, 1, 500000, 100000, 4, 2500000, '2026-12-06 09:00:00', 5, 0, 0),
      ('2026-12-07', 99, 0, 999999, 0, 99, 9000000, '2026-12-07 09:00:00', 0, 0, 0)`),
  ]);
});

describe('daily and weekly reporting cadence', () => {
  it('runs the full scan at or after 09 UTC only if the current day has no snapshot', () => {
    expect(shouldRunDailyReport(reportDay, null, new Date(reportDay + 'T08:59:59Z'))).toBe(false);
    expect(shouldRunDailyReport(reportDay, null, new Date(reportDay + 'T09:00:00Z'))).toBe(true);
    expect(shouldRunDailyReport(reportDay, reportDay + ' 09:00:00', new Date(reportDay + 'T21:00:00Z'))).toBe(false);
    expect(shouldRunDailyReport(reportDay, null, new Date('2026-12-08T09:00:00Z'))).toBe(false);
    expect(completedWeek(reportDay)).toEqual({ start: weekStart, end: reportDay });
    expect(completedWeek('2026-12-13')).toEqual({ start: weekStart, end: reportDay });
    expect(completedWeek('2027-01-04')).toEqual({ start: '2026-12-28', end: '2027-01-04' });
  });

  it('sends the last completed week to the fixed recipient once across concurrent and repeated runs', async () => {
    const messages: { to: string; subject: string; text: string }[] = [];
    const config = mailEnv(async message => { messages.push(message); return { messageId: 'accepted' }; },
      { SHARE_DAILY_SHARE_LIMIT: '20' });
    const { config: limits, u, health } = await reportContext(config);
    await Promise.all([sendWeeklyShareSummary(config, limits, u, health), sendWeeklyShareSummary(config, limits, u, health)]);
    await sendWeeklyShareSummary(config, limits, { ...u, day: '2026-12-08' }, health);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ to: 'ops@example.test', subject: '[InkPoem] Weekly operations summary · ' + weekStart });
    expect(messages[0].text).toContain('2026-11-30 to 2026-12-06');
    expect(messages[0].text).toContain('New published links: 10');
    expect(messages[0].text).toContain('Admitted upload attempts: 12 (anonymous: 4)');
    expect(messages[0].text).toContain('Peak daily count / current cap: 40.0%');
    expect(messages[0].text).toContain('Observed 5xx: 8.0% (2/25 sampled)');
    expect(messages[0].text).toContain('PRIVATE CREATION');
    expect(messages[0].text).toContain('New D1 application accounts during week:');
    expect(messages[0].text).toContain('not Clerk registrations or MRU');
    expect(messages[0].text).toContain('Gross fulfilled USD topups:');
    expect(messages[0].text).toContain('PAYMENT RISK — signed Stripe observations');
    expect(messages[0].text).toContain('PRIVATE STORAGE BUDGET — independent of public sharing');
    expect(messages[0].text).toContain('not provider bills');
    expect(await env.DB.prepare('SELECT sent_at FROM share_weekly_reports WHERE week_start = ?').bind(weekStart).first())
      .toMatchObject({ sent_at: expect.any(String) });
  });

  it('retries an unconfirmed email after its lease expires and skips absent or disabled reporting', async () => {
    let sends = 0;
    const config = mailEnv(async () => ({ messageId: ++sends === 1 ? '' : 'accepted' }));
    const { config: limits, u, health } = await reportContext(config);
    await sendWeeklyShareSummary({ ...config, SHARE_WEEKLY_SUMMARY_EMAIL: 'false' }, limits, u, health);
    await sendWeeklyShareSummary({ ...config, GALLERY_REVIEW_EMAIL: undefined }, limits, u, health);
    await sendWeeklyShareSummary(config, limits, { ...u, started_day: reportDay }, health);
    expect(sends).toBe(0);
    await sendWeeklyShareSummary(config, limits, u, health);
    await sendWeeklyShareSummary(config, limits, u, health);
    expect(sends).toBe(1);
    expect(await env.DB.prepare('SELECT sent_at FROM share_weekly_reports WHERE week_start = ?').bind(weekStart).first())
      .toMatchObject({ sent_at: null });
    await env.DB.prepare("UPDATE share_weekly_reports SET lease_until = datetime('now', '-1 minute')").run();
    await sendWeeklyShareSummary(config, limits, { ...u, day: '2026-12-08' }, health);
    expect(sends).toBe(2);
    await sendWeeklyShareSummary(config, limits, u, health);
    expect(sends).toBe(2);
  });

  it('records only sampled aggregate outcomes, with no identifiers or request payload', async () => {
    const config = mailEnv(async () => ({ messageId: 'accepted' }));
    const query = () => env.DB.prepare(`SELECT COALESCE(SUM(outcome_samples), 0) AS samples,
      COALESCE(SUM(outcome_server_errors), 0) AS errors, COALESCE(SUM(outcome_quota_rejections), 0) AS quota,
      COALESCE(SUM(outcome_rate_limits), 0) AS rate FROM share_budget_days`).first<{ samples: number; errors: number; quota: number; rate: number }>();
    const before = (await query())!;
    await sampleShareOutcome(config, 201, undefined, 0.01);
    await sampleShareOutcome(config, 503, 'SHARE_STORAGE_BUDGET_EXCEEDED', 0.01);
    await sampleShareOutcome(config, 429, 'RATE_LIMITED', 0.01);
    await sampleShareOutcome(config, 500, undefined, 0.99);
    await sampleShareOutcome({ ...config, SHARE_WEEKLY_SUMMARY_EMAIL: 'false' }, 500, undefined, 0.01);
    expect(await query()).toEqual({ samples: before.samples + 3, errors: before.errors + 1, quota: before.quota + 1, rate: before.rate + 1 });
  });
});

describe('hourly budget alert resilience', () => {
  async function currentDay() {
    const row = await env.DB.prepare("SELECT date('now') AS day").first<{ day: string }>();
    const day = row!.day;
    await env.DB.prepare('DELETE FROM share_budget_days WHERE day = ?').bind(day).run();
    return { day, at: (hour: string) => new Date(day + 'T' + hour + ':00:00Z') };
  }

  it('still alerts and advances inventory when the daily snapshot write fails, then retries the scan', async () => {
    const { day, at } = await currentDay();
    const messages: string[] = [];
    const config = mailEnv(async message => { messages.push(message.text); return { messageId: 'accepted' }; }, {
      SHARE_DAILY_SHARE_LIMIT: '10', SHARE_BUDGET_ALERT_EMAIL: 'true',
      SHARE_WEEKLY_SUMMARY_EMAIL: 'false', SHARE_INVENTORY_ENABLED: 'true',
    });
    await env.DB.prepare('INSERT INTO share_budget_days(day, upload_attempts) VALUES (?, 10)').bind(day).run();
    await env.DB.prepare('UPDATE share_storage_budget SET inventory_completed_at = NULL WHERE id = 1').run();
    const inventory = () => env.DB.prepare('SELECT inventory_revision FROM share_storage_budget WHERE id = 1')
      .first<{ inventory_revision: number }>();
    const before = (await inventory())!.inventory_revision;
    await env.DB.prepare(`CREATE TRIGGER test_fail_daily_snapshot BEFORE INSERT ON share_budget_days
      WHEN NEW.snapshot_at IS NOT NULL BEGIN SELECT RAISE(ABORT, 'test snapshot failure'); END`).run();
    try {
      await maintainShareBudgets(config, at('09'));
      expect(messages).toHaveLength(1);
      expect(messages[0]).toContain('dailyCountPercent');
      expect(await env.DB.prepare('SELECT snapshot_at, alert_sent_at FROM share_budget_days WHERE day = ?').bind(day).first())
        .toMatchObject({ snapshot_at: null, alert_sent_at: expect.any(String) });
      expect((await inventory())!.inventory_revision).toBe(before + 1);
    } finally {
      await env.DB.prepare('DROP TRIGGER test_fail_daily_snapshot').run();
    }
    await maintainShareBudgets(config, at('10'));
    expect(await env.DB.prepare('SELECT snapshot_at FROM share_budget_days WHERE day = ?').bind(day).first())
      .toMatchObject({ snapshot_at: expect.any(String) });
    expect(messages).toHaveLength(1);
  });

  it('retries a daily-only ledger audit alert after lease expiry without another full scan', async () => {
    const { day, at } = await currentDay();
    const messages: string[] = [];
    const config = mailEnv(async message => {
      messages.push(message.text);
      return { messageId: messages.length === 1 ? '' : 'accepted' };
    }, {
      SHARE_BUDGET_ALERT_EMAIL: 'true', SHARE_WEEKLY_SUMMARY_EMAIL: 'false',
      SHARE_DAILY_SHARE_LIMIT: '', SHARE_DAILY_UPLOAD_BYTES: '', SHARE_ANONYMOUS_DAILY_LIMIT: '',
      SHARE_ANONYMOUS_DAILY_BYTES: '', SHARE_TOTAL_STORAGE_BYTES: '', SHARE_INVENTORY_ENABLED: 'false',
    });
    const report = () => env.DB.prepare(`SELECT snapshot_at, audit_ledger_mismatch, alert_sent_at
      FROM share_budget_days WHERE day = ?`).bind(day).first();
    await env.DB.prepare('UPDATE share_storage_budget SET published_bytes = published_bytes + 1 WHERE id = 1').run();
    try {
      await maintainShareBudgets(config, at('09'));
      expect(messages).toHaveLength(1);
      expect(messages[0]).toContain('ledgerMismatch');
      expect(await report()).toMatchObject({ snapshot_at: expect.any(String), audit_ledger_mismatch: 1, alert_sent_at: null });
    } finally {
      await env.DB.prepare('UPDATE share_storage_budget SET published_bytes = published_bytes - 1 WHERE id = 1').run();
    }
    expect((await readShareHealth(env.DB, 24)).ledgerMismatch).toBe(0);
    await maintainShareBudgets(config, at('10'));
    expect(messages).toHaveLength(1); // live lease prevents duplicate delivery
    const snapshot = day + ' 09:00:00';
    await env.DB.prepare("UPDATE share_budget_days SET snapshot_at = ?, alert_lease_until = datetime('now', '-1 minute') WHERE day = ?")
      .bind(snapshot, day).run();
    await maintainShareBudgets(config, at('11'));
    expect(messages).toHaveLength(2);
    expect(messages[1]).toContain('ledgerMismatch');
    expect(await report()).toMatchObject({ snapshot_at: snapshot, audit_ledger_mismatch: 1, alert_sent_at: expect.any(String) });
    await maintainShareBudgets(config, at('12'));
    expect(messages).toHaveLength(2);
  });
});
