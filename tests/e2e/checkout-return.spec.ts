import { expect, test, type Page } from '@playwright/test';

const SESSION = 'cs_test_a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0u1V2w3X4y5Z6a7B8c9';
const RETURN_URL = '/account?billing=success&session_id=' + SESSION;
type Status = { status?: number; json: Record<string, unknown> };

async function openAccount(page: Page, url: string, statuses: Status[], language = 'en') {
  const state = { checks: [] as string[], balance: 0 };
  await page.addInitScript((lang) => {
    (window as Window & { __INKPOEM_DEV_TEST_ACCOUNT?: unknown }).__INKPOEM_DEV_TEST_ACCOUNT = {
      userId: 'checkout-owner', token: 'checkout-token',
    };
    localStorage.setItem('poem-to-image.language', lang);
  }, language);
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: { error: 'not mocked' } }));
  await page.route('**/api/billing/packages', route => route.fulfill({ json: { packages: [
    { id: 'starter_20', name: 'Starter', credits: 20, priceCents: 199, currency: 'usd' },
  ] } }));
  await page.route('**/api/billing/balance', route => route.fulfill({ json: { balance: state.balance } }));
  await page.route('**/api/billing/history', route => route.fulfill({ json: { items: [] } }));
  await page.route('**/api/me/shares**', route => route.fulfill({ json: { shares: [], owned: [], nextCursor: null } }));
  await page.route('**/api/me/entitlements', route => route.fulfill({ json: { userId: 'checkout-owner', entitlements: {
    tier: state.balance ? 'creator' : 'free', expiresAt: state.balance ? '2028-01-01T00:00:00Z' : null,
    templateCount: 0, templateLimit: state.balance ? 200 : 50,
  } } }));
  await page.route('**/api/billing/checkout-status**', route => {
    expect(route.request().headers().authorization).toBe('Bearer checkout-token');
    state.checks.push(new URL(route.request().url()).searchParams.get('session_id') ?? '');
    const reply = statuses[Math.min(state.checks.length, statuses.length) - 1];
    if (reply.json.fulfilled) state.balance = 20;
    return route.fulfill({ status: reply.status ?? 200, json: reply.json });
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  return state;
}

const notice = (page: Page) => page.getByTestId('checkout-notice');
const UNPAID: Status = { json: { fulfilled: false, status: 'pending', paymentStatus: 'unpaid' } };

test('confirms the payment, refreshes the account and survives a reload', async ({ page }) => {
  const state = await openAccount(page, RETURN_URL, [UNPAID, { json: { fulfilled: true, status: 'completed' } }]);
  await expect(notice(page)).toContainText('Confirming your payment');
  // The result region exists, empty, before the result it announces.
  await expect(notice(page).getByRole('status')).toBeEmpty();
  await expect(notice(page).getByRole('status')).toContainText('Payment received');
  await expect(page.getByText(/^20\b/).first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Creator benefits', exact: true }).getByText('InkPoem Creator', { exact: true })).toBeVisible();
  await expect(page).toHaveURL('/account');
  expect(state.checks).toEqual([SESSION, SESSION]);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Account', level: 1 })).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  expect(state.checks).toHaveLength(2);
});

test('an unconfirmed payment says so and gives the support reference', async ({ page }, testInfo) => {
  await page.clock.install();
  await page.setViewportSize({ width: 320, height: 700 });
  const state = await openAccount(page, RETURN_URL, [{ status: 502, json: { error: 'unavailable' } }, UNPAID]);
  for (let check = 1; check < 5; check += 1) {
    await expect.poll(() => state.checks.length).toBe(check);
    await expect(notice(page)).toHaveAttribute('data-outcome', 'confirming');
    // The retry timer starts once the reply is handled, so keep advancing.
    await expect.poll(async () => { await page.clock.runFor(500); return state.checks.length; }).toBe(check + 1);
  }
  await expect(notice(page).getByRole('status')).toContainText('Your payment is not confirmed yet');
  await expect(notice(page)).toContainText('Please do not pay again.');
  await expect(notice(page).getByText(SESSION, { exact: true })).toBeVisible();
  await expect(notice(page).getByRole('link', { name: 'contact@inkpoem.com' })).toHaveAttribute('href', 'mailto:contact@inkpoem.com');
  expect(state.checks).toHaveLength(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: testInfo.outputPath('visual-checkout-pending-320.png'), animations: 'disabled' });
});

test('a payment held for review stops polling and is localized', async ({ page }, testInfo) => {
  const state = await openAccount(page, RETURN_URL, [{ json: { fulfilled: false, status: 'needs_review', reason: 'internal detail' } }], 'zh-CN');
  await expect(notice(page).getByRole('status')).toContainText('这笔付款需要人工核对');
  await expect(notice(page)).toContainText('结账引用');
  await expect(notice(page)).not.toContainText('internal detail');
  expect(state.checks).toHaveLength(1);
  await page.screenshot({ path: testInfo.outputPath('visual-checkout-review.png'), animations: 'disabled' });
});

test('a canceled checkout says nothing was charged and keeps plans available', async ({ page }) => {
  const state = await openAccount(page, '/account?billing=cancel', [UNPAID]);
  await expect(notice(page)).toContainText('You have not been charged.');
  await expect(notice(page).getByRole('link')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '$1.99', exact: true })).toBeEnabled();
  await expect(page).toHaveURL('/account');
  expect(state.checks).toHaveLength(0);
});

test('a signed-out return keeps its parameters until the account is known', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
  await page.goto(RETURN_URL, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  await expect(page).toHaveURL(RETURN_URL);
});
