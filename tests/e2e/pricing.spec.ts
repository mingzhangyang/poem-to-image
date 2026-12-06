import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.language', 'en');
  });
});

const packages = [{ id: 'live', name: 'Live package', credits: 23, priceCents: 249, currency: 'usd' }];

test('public pricing uses the live package API, without account or checkout access', async ({ page }) => {
  let protectedRequests = 0;
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/billing/packages') return route.fulfill({ json: { packages } });
    if (path === '/api/shares/entitlements') {
      expect(route.request().headers().authorization).toBeUndefined();
      return route.fulfill({ json: { tier: 'anonymous', enforced: true } });
    }
    protectedRequests++;
    return route.fulfill({ status: 401, json: {} });
  });
  await page.goto('/pricing');
  await expect(page.getByRole('heading', { level: 1, name: 'Pricing' })).toBeVisible();
  await expect(page.getByTestId('creator-comparison')).toBeVisible();
  await expect(page.getByRole('row', { name: /Private cloud storage/ })).toContainText('250 MB – 1 GB');
  await expect(page.getByRole('row', { name: /Public share storage/ })).toContainText('250 MB');
  await expect(page.getByRole('row', { name: /Active public share links/ })).toContainText('100');
  await expect(page.getByText('Live package', { exact: true })).toBeVisible();
  await expect(page.getByText('$2.49', { exact: true })).toBeVisible();
  await expect(page.getByTestId('package-ai-credits')).toHaveText('Includes 23 AI background credits');
  await expect(page.getByText('23 images', { exact: true })).toBeVisible();
  await expect(page.getByText('11 images', { exact: true })).toBeVisible();
  await expect(page.getByText(/No subscription or automatic renewal/).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to account to get Creator' })).toHaveAttribute('href', '/account');
  expect(protectedRequests).toBe(0);
  await expect(page).toHaveTitle('Pricing – InkPoem');
});

test('each package shows its own private cloud storage', async ({ page }) => {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/billing/packages') {
      return route.fulfill({ json: { packages: [
        { id: 'starter_20', name: 'Starter', credits: 20, priceCents: 199, currency: 'usd' },
        { id: 'pro_54', name: 'Pro', credits: 54, priceCents: 499, currency: 'usd' },
        { id: 'plus_112', name: 'Plus', credits: 112, priceCents: 999, currency: 'usd' },
      ] } });
    }
    if (path === '/api/shares/entitlements') return route.fulfill({ json: { tier: 'anonymous', enforced: true } });
    return route.fulfill({ status: 401, json: {} });
  });
  await page.goto('/pricing');
  await expect(page.getByTestId('package-storage')).toHaveText([
    '250 MB private cloud storage', '500 MB private cloud storage', '1 GB private cloud storage',
  ]);
  await expect(page.getByText(/the largest applies/)).toBeVisible();
  // Creator leads each plan; AI credits are listed after it.
  await expect(page.getByRole('heading', { level: 2, name: 'Choose a Creator plan (USD)' })).toBeVisible();
  const first = page.locator('#credit-packages article').first();
  const creatorBox = await first.getByText('12 months of InkPoem Creator').boundingBox();
  const creditsBox = await first.getByTestId('package-ai-credits').boundingBox();
  expect(creatorBox!.y).toBeLessThan(creditsBox!.y);
});

test('unavailable prices are explicit and recover on retry', async ({ page }) => {
  let available = false;
  await page.route('**/api/billing/packages', route => available
    ? route.fulfill({ json: { packages } })
    : route.fulfill({ status: 503, json: { error: 'Unavailable' } }));
  await page.goto('/pricing');
  await expect(page.getByRole('status')).toContainText('Prices are temporarily unavailable');
  await expect(page.getByText('$2.49', { exact: true })).toHaveCount(0);
  available = true;
  await page.getByRole('button', { name: 'Retry loading prices' }).click();
  await expect(page.getByText('$2.49', { exact: true })).toBeVisible();
});

test('signed-out account and about page link to public pricing', async ({ page }) => {
  await page.route('**/api/billing/packages', route => route.fulfill({ json: { packages } }));
  for (const path of ['/about', '/account']) {
    await page.goto(path);
    await expect(page.getByRole('link', { name: 'Pricing', exact: true })).toHaveAttribute('href', '/pricing');
  }
});

test('onboarding pricing link is public and preserves normal editor navigation', async ({ page }) => {
  await page.route('**/api/billing/packages', route => route.fulfill({ json: { packages } }));
  await page.goto('/');
  const dialog = page.locator('dialog[aria-labelledby="onboarding-modal-title"]');
  await expect(dialog).toBeVisible();
  const pricing = dialog.locator('a[href="/pricing"]');
  await expect(pricing).toBeVisible();
  await pricing.click();
  await expect(page).toHaveURL(/\/pricing$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Pricing' })).toBeVisible();
});

test('simplified Chinese pricing is localized without changing USD checkout prices', async ({ page }) => {
  await page.route('**/api/billing/packages', route => route.fulfill({ json: { packages } }));
  await page.goto('/pricing');
  await expect(page.getByRole('heading', { level: 1, name: 'Pricing' })).toBeVisible();
  await page.evaluate(() => {
    localStorage.setItem('poem-to-image.language', 'zh-CN');
    window.dispatchEvent(new StorageEvent('storage', { key: 'poem-to-image.language', newValue: 'zh-CN' }));
  });
  await expect(page.getByRole('heading', { level: 1, name: '定价' })).toBeVisible();
  await expect(page.getByText('$2.49', { exact: true })).toBeVisible();
  await expect(page.getByText('23 张', { exact: true })).toBeVisible();
  await expect(page.getByTestId('creator-comparison')).toContainText('公开分享存储');
  await expect(page.getByText(/不自动续费/).first()).toBeVisible();
  await expect(page).toHaveTitle('定价 – InkPoem');
});
