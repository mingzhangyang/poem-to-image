import { expect, test, type Locator, type Page } from '@playwright/test';

const id = 'VISUALPAGE01';
const title = 'Quiet mountain study';
const creatorExpiry = '2027-11-27T10:00:00Z';
// Fixed, local fixture: no external font, network image or account required.
const artwork = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#f7f4ed"/><path d="M0 540L290 170L510 420L800 105L1200 530V630H0Z" fill="#688d83"/><circle cx="875" cy="125" r="45" fill="#b94336"/></svg>';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    const language = navigator.language;
    localStorage.setItem('poem-to-image.language', language === 'zh-CN' || language === 'zh-TW' ? language : 'en');
  });
  await page.route('**/api/billing/packages', route => route.fulfill({
    contentType: 'application/json', body: '{"packages":[]}',
  }));
  await page.route('**/api/gallery*', route => route.fulfill({
    json: {
      items: [{ id, title, author: 'InkPoem', listedAt: '2026-11-27 10:00:00',
        url: '/s/' + id, imageUrl: '/s/' + id + '/image.jpg',
        cardUrl: '/s/' + id + '/card.jpg', thumbnailUrl: '/s/' + id + '/thumb.jpg' }],
      nextCursor: null,
    },
  }));
  await page.route('**/api/shares/' + id, route => route.fulfill({
    json: { id, title, author: 'InkPoem', createdAt: '2026-11-27T10:00:00Z',
      url: '/s/' + id, imageUrl: '/s/' + id + '/image.jpg', cardUrl: '/s/' + id + '/card.jpg' },
  }));
  await page.route('**/s/' + id + '/*.jpg', route => route.fulfill({
    contentType: 'image/svg+xml', body: artwork,
  }));
});

// Use the layout viewport, not innerWidth alone (mobile overflow can expand it).
async function expectPageFits(page: Page, compact = false) {
  if (compact) {
    await expect.poll(() => page.evaluate(() => document.documentElement.clientWidth)).toBe(320);
  }
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await expect(page.getByRole('banner').getByRole('link', { name: 'InkPoem', exact: true })).toBeVisible();
}

// Check real cards/controls, not just the document: clipped or overflowing
// surfaces can otherwise pass a document-level scrollWidth assertion.
async function expectInsideMain(elements: Locator) {
  await expect.poll(() => elements.evaluateAll(nodes => nodes.length > 0 && nodes.every(node => {
    const main = node.closest('main');
    if (!main) return false;
    const rect = node.getBoundingClientRect();
    const bounds = main.getBoundingClientRect();
    return rect.width > 0 && rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
      && rect.left >= -1 && rect.right <= document.documentElement.clientWidth + 1;
  }))).toBe(true);
}

for (const entry of [
  { name: 'about', path: '/about', heading: 'InkPoem', maxWidth: 672 },
  { name: 'pricing', path: '/pricing', heading: 'Pricing', maxWidth: 672 },
  { name: 'privacy', path: '/privacy', heading: 'Privacy Policy', maxWidth: 672 },
  { name: 'terms', path: '/terms', heading: 'Terms of Service', maxWidth: 672 },
  { name: 'account', path: '/account', heading: 'Account', maxWidth: 672 },
  { name: 'gallery', path: '/gallery', heading: 'Public gallery', maxWidth: 1152 },
  { name: 'library', path: '/library', heading: 'My artworks', maxWidth: 1152 },
  { name: 'share', path: '/s/' + id, heading: title, maxWidth: 1024 },
]) {
  test(`shared page chrome: ${entry.name}`, async ({ page }, testInfo) => {
    if (entry.name === 'pricing') {
      await page.route('**/api/billing/packages', route => route.fulfill({
        json: { packages: [
          { id: 'starter', name: 'Starter', credits: 20, priceCents: 199, currency: 'usd' },
          { id: 'pro', name: 'Pro', credits: 54, priceCents: 499, currency: 'usd' },
          { id: 'plus', name: 'Plus', credits: 112, priceCents: 999, currency: 'usd' },
        ] },
      }));
    }
    await page.goto(entry.path, { waitUntil: 'domcontentloaded' });
    const heading = page.getByRole('heading', { name: entry.heading, level: 1, exact: true });
    await expect(heading).toBeVisible();
    const header = page.getByRole('banner');
    const main = page.getByRole('main');
    const brand = header.getByRole('link', { name: 'InkPoem', exact: true });
    await expect(header).toHaveCSS('background-color', 'rgb(255, 253, 248)');
    await expect(header).toHaveCSS('backdrop-filter', 'none');
    await expect(header).toHaveCSS('border-bottom-width', '1px');
    await expect(brand).toHaveAttribute('href', '/');
    await expect(brand.locator('svg')).toHaveCount(1);
    await expect(brand).toHaveCSS('min-height', '44px');
    await expect(main).toHaveCSS('max-width', entry.maxWidth + 'px');
    await expect(page.locator('.app-page')).toHaveCSS('background-color', 'rgb(247, 244, 237)');
    await expect(heading).toHaveCSS('color', 'rgb(36, 53, 50)');
    await expect(heading).toHaveCSS('font-family', /Cormorant Garamond/);
    if (entry.name === 'gallery' || entry.name === 'share') {
      const image = main.getByRole('img', { name: title, exact: true });
      await expect(image).toBeVisible();
      await expect(image).toHaveCSS('object-fit', 'contain');
      await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      if (entry.name === 'gallery') {
        await expect(main.locator('.app-gallery-card')).toHaveCSS('border-top-left-radius', '12px');
        await expect(main.locator('.app-gallery-card')).toHaveAttribute('href', '/s/' + id);
      }
    }
    if (entry.name === 'library') {
      await expect(main.getByText('No saved shares yet.', { exact: true })).toBeVisible();
      await expect(main.getByText('Loaded 0 artworks', { exact: true })).toHaveCount(0);
    }
    if (entry.name === 'pricing') {
      await expect(main.getByText('$1.99', { exact: true })).toBeVisible();
      await expect(main.getByText('$4.99', { exact: true })).toBeVisible();
      await expect(main.getByText('$9.99', { exact: true })).toBeVisible();
      await expectInsideMain(main.locator('article'));
    }
    // Capture comparable review images at the configured project viewport.
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: testInfo.outputPath('visual-' + entry.name + '.png'), animations: 'disabled' });
    // Check the compact width without changing the screenshot baseline viewport.
    if (testInfo.project.name === 'chromium-mobile') {
      await page.setViewportSize({ width: 320, height: 700 });
    }
    await expectPageFits(page, testInfo.project.name === 'chromium-mobile');
  });
}

// The same dev-only account and share contract power both signed-in routes.
async function mockSignedInAccount(page: Page) {
  const record = {
    id, title, author: 'InkPoem', publishedAt: '2026-11-27 10:00:00',
    expiresAt: null, permanent: true, galleryStatus: 'listed',
    url: '/s/' + id, imageUrl: '/s/' + id + '/image.jpg',
    cardUrl: '/s/' + id + '/card.jpg', thumbnailUrl: '/s/' + id + '/thumb.jpg',
  };
  await page.addInitScript(() => {
    (window as Window & { __INKPOEM_DEV_TEST_ACCOUNT?: unknown }).__INKPOEM_DEV_TEST_ACCOUNT = {
      userId: 'visual-fixture', token: 'visual-fixture-token',
    };
    localStorage.setItem('poem-to-image.library-view', 'grid');
  });
  await page.route('**/api/me/shares**', route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({
      json: path.endsWith('/owned') ? { owned: [] }
        : path === '/api/me/shares/' + id ? { share: record }
          : { shares: [record], nextCursor: null },
    });
  });
  await page.route('**/api/me/entitlements', route => {
    expect(route.request().headers().authorization).toBe('Bearer visual-fixture-token');
    return route.fulfill({ json: {
      userId: 'visual-fixture', entitlements: {
        tier: 'creator', expiresAt: creatorExpiry, templateCount: 127, templateLimit: 200,
      },
    } });
  });
  await page.route('**/api/shares/entitlements', route => {
    expect(route.request().headers().authorization).toBe('Bearer visual-fixture-token');
    return route.fulfill({ json: {
      enforced: true, tier: 'creator', countLimit: 100, byteLimit: 250_000_000, shareCount: 1,
      usedBytes: 12_500_000, reservedCount: 0, reservedBytes: 0, unknownShareCount: 0, unknownAttemptCount: 0,
      cleanupBytes: 0, unknownCleanupCount: 0, allowedExpiries: ['7d', '30d', 'never'], defaultExpiry: 'never', galleryEligible: true,
    } });
  });
  await page.route('**/api/me/projects/usage', route => {
    expect(route.request().headers().authorization).toBe('Bearer visual-fixture-token');
    return route.fulfill({ json: { usage: { tier: 'creator', projectCount: 12, projectLimit: 50,
      usedBytes: 128_500_000, byteLimit: 500_000_000, reservedBytes: 0, cleanupBytes: 0 } } });
  });
  await page.route('**/api/billing/balance', route => route.fulfill({ json: { balance: 47 } }));
  await page.route('**/api/billing/history', route => route.fulfill({
    json: { items: [
      { id: 'usage', type: 'generate_debit', amount: -3, status: 'completed', provider: 'gemini', created_at: '2026-11-27T12:00:00Z' },
      { id: 'purchase', type: 'topup', amount: 100, status: 'completed', provider: null, created_at: '2026-11-27T10:00:00Z' },
    ] },
  }));
  // The signed-out route keeps the empty packages mock; this later route
  // overrides it only within the signed-in test context.
  await page.route('**/api/billing/packages', route => route.fulfill({
    json: { packages: [
      { id: 'starter', name: 'Starter pack', credits: 20, priceCents: 299, currency: 'usd' },
      { id: 'studio', name: 'Studio pack', credits: 100, priceCents: 999, currency: 'usd' },
      { id: 'collector', name: 'Collector pack', credits: 300, priceCents: 2499, currency: 'usd' },
    ] },
  }));
}

test('mixed-plan renewal explains storage fallback while Creator stays active', async ({ page }) => {
  await mockSignedInAccount(page);
  // Simulate authoritative usage before and after Plus expires while a later
  // Starter purchase keeps Creator active. Existing saved bytes do not change.
  let byteLimit = 1_000_000_000;
  await page.route('**/api/me/projects/usage', route => route.fulfill({ json: {
    usage: { tier: 'creator', projectCount: 12, projectLimit: 50,
      usedBytes: 300_000_000, byteLimit, reservedBytes: 0, cleanupBytes: 0 },
  } }));
  await page.route('**/api/billing/packages', route => route.fulfill({ json: { packages: [
    { id: 'starter_20', name: 'Starter', credits: 20, priceCents: 199, currency: 'usd' },
    { id: 'pro_54', name: 'Pro', credits: 54, priceCents: 499, currency: 'usd' },
    { id: 'plus_112', name: 'Plus', credits: 112, priceCents: 999, currency: 'usd' },
  ] } }));
  await page.goto('/account', { waitUntil: 'domcontentloaded' });
  const creator = page.getByRole('region', { name: 'Creator benefits', exact: true });
  const rule = creator.getByTestId('storage-renewal-rule');
  const storage = page.getByRole('region', { name: 'Private cloud storage', exact: true });
  await expect(rule).toBeVisible();
  await expect(rule).toContainText('Each purchase grants private cloud storage for its own 12 months.');
  await expect(rule).toContainText('Of the unexpired grants, the largest applies (or the free limit if none remain).');
  await expect(rule).toContainText('Your quota can drop while Creator is still active; existing works are kept.');
  await expect(creator.locator('time')).toHaveAttribute('datetime', creatorExpiry);
  await expect(creator.getByText('250 MB private cloud storage', { exact: true })).toBeVisible();
  await expect(creator.getByText('1 GB private cloud storage', { exact: true })).toBeVisible();
  await expect(storage.getByText('300 MB / 1,000 MB', { exact: true })).toBeVisible();
  await expect(storage.getByRole('status')).toHaveCount(0);

  byteLimit = 250_000_000;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(creator.getByText('InkPoem Creator', { exact: true })).toBeVisible();
  await expect(creator.locator('time')).toHaveAttribute('datetime', creatorExpiry);
  await expect(rule).toBeVisible();
  await expect(storage.getByText('300 MB / 250 MB', { exact: true })).toBeVisible();
  await expect(storage.getByRole('status')).toContainText('Existing projects remain available.');
});

// Exercise both configured viewports and a real 320 CSS-pixel viewport in
// each project. Keep the signed-out/empty route coverage above unchanged.
for (const compact of [false, true]) {
  const suffix = compact ? '-320' : '';
  const viewportName = compact ? ' (320px)' : '';

  test('populated signed-in account uses shared surfaces' + viewportName, async ({ page }, testInfo) => {
    await mockSignedInAccount(page);
    if (compact) await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/account', { waitUntil: 'domcontentloaded' });
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { name: 'Account', level: 1, exact: true })).toBeVisible();
    await expect(main).toHaveCSS('max-width', '672px');
    const panels = main.locator('section.app-panel-surface');
    await expect(panels).toHaveCount(9);
    // Assert all nine populated surfaces, including closure and feedback.
    for (const panel of await panels.all()) {
      await expect(panel).toBeVisible();
      await expect(panel).toHaveCSS('border-top-left-radius', '12px');
      await expect(panel).toHaveCSS('background-color', 'rgb(255, 253, 248)');
    }
    const closure = main.getByRole('region', { name: 'Account closure and data deletion', exact: true });
    await expect(closure).toBeVisible();
    await expect(closure).toContainText('export the current and any historical versions you want to keep');
    await expect(closure).toContainText('Identity deletion alone does not delete cloud data.');
    await expect(closure.getByRole('link', { name: 'contact@inkpoem.com', exact: true })).toHaveAttribute('href', 'mailto:contact@inkpoem.com');
    const feedback = main.getByRole('region', { name: 'Help & feedback', exact: true });
    await expect(feedback).toBeVisible();
    const email = feedback.getByRole('link', { name: 'contact@inkpoem.com', exact: true });
    await expect(email).toBeVisible();
    await expect(email).toHaveAttribute('href', 'mailto:contact@inkpoem.com');
    const profile = panels.filter({ has: page.getByRole('heading', { name: 'Profile', level: 2, exact: true }) });
    await expect(profile).toBeVisible();
    const creator = main.getByRole('region', { name: 'Creator benefits', exact: true });
    await expect(creator).toHaveAttribute('aria-busy', 'false');
    await expect(creator.getByText('InkPoem Creator', { exact: true })).toBeVisible();
    await expect(creator.getByText('127 / 200', { exact: true })).toBeVisible();
    const expiry = creator.locator('time');
    await expect(expiry).toHaveAttribute('datetime', creatorExpiry);
    await expect(expiry).toHaveText(await page.evaluate(value =>
      new Date(value).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' }), creatorExpiry));
    const storage = main.getByRole('region', { name: 'Private cloud storage', exact: true });
    await expect(storage).toHaveAttribute('aria-busy', 'false');
    await expect(storage.getByText('12 / 50', { exact: true })).toBeVisible();
    await expect(storage.getByText('128.5 MB / 500 MB', { exact: true })).toBeVisible();
    await expect(storage.getByRole('progressbar', { name: 'Private storage used' })).toBeVisible();
    await expect(storage.getByText(/Editable works, including their images and retained versions/)).toBeVisible();
    await expect(storage.getByText(/Delete a private work or an old version to free quota/)).toBeVisible();
    await expect(storage.getByRole('link', { name: 'Manage private projects' })).toHaveAttribute('href', '/library?tab=private');
    const publicStorage = main.getByRole('region', { name: 'Public sharing space', exact: true });
    await expect(publicStorage).toHaveAttribute('aria-busy', 'false');
    await expect(publicStorage.getByTestId('public-share-usage')).toContainText('1 / 100');
    await expect(publicStorage.getByTestId('public-share-usage')).toContainText('12.5 MB / 250 MB');
    await expect(publicStorage.getByRole('progressbar', { name: 'Share storage used' })).toBeVisible();
    await expect(publicStorage.getByText(/Active links store rendered artwork images, social previews and any thumbnails/)).toBeVisible();
    await expect(publicStorage.getByText(/Revoking a link or letting it expire frees its quota/)).toBeVisible();
    await expect(publicStorage.getByRole('link', { name: 'Manage shares' })).toHaveAttribute('href', '/library');
    const credits = panels.filter({ has: page.getByRole('heading', { name: 'Credits', level: 2, exact: true }) });
    await expect(credits.getByText(/^47\b/)).toBeVisible();
    // Plans are bought from the Creator panel; Credits shows only the balance.
    await expect(credits.locator('.app-soft-surface')).toHaveCount(0);
    await expect(creator.getByRole('heading', { name: 'Get or renew Creator (USD)', level: 3 })).toBeVisible();
    const packages = creator.locator('.app-soft-surface');
    await expect(packages).toHaveCount(3);
    await expect(packages.first()).toContainText('12 months of InkPoem Creator');
    for (const [name, price] of [['Starter pack', '$2.99'], ['Studio pack', '$9.99'], ['Collector pack', '$24.99']]) {
      const card = packages.filter({ hasText: name });
      await expect(card.getByText(name, { exact: true })).toBeVisible();
      await expect(card).toHaveCSS('border-top-left-radius', '12px');
      await expect(card).toHaveCSS('background-color', 'rgb(246, 245, 239)');
      await expect(card.getByRole('button', { name: price, exact: true })).toBeEnabled();
    }
    const shares = panels.filter({ has: page.getByRole('heading', { name: 'My artworks', level: 3, exact: true }) });
    const share = shares.getByRole('listitem').filter({ hasText: title });
    await expect(share.getByText(title, { exact: true })).toBeVisible();
    await expect(share).toHaveCSS('border-top-left-radius', '12px');
    const preview = share.locator('img');
    // Account thumbnails are lazy and may be below the fold at 320px.
    await preview.scrollIntoViewIfNeeded();
    await expect.poll(() => preview.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(preview).toHaveCSS('object-fit', 'cover');
    const history = panels.filter({ has: page.getByRole('heading', { name: 'Transaction History', level: 2, exact: true }) });
    await expect(history.getByText('+100', { exact: true })).toHaveClass(/app-status-positive/);
    await expect(history.getByText('-3', { exact: true })).toHaveClass(/app-status-warning/);
    await expect(main.getByRole('status')).toHaveCount(0);
    await expect(main.getByRole('alert')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    await expectPageFits(page, compact);
    await expectInsideMain(panels);
    await expectInsideMain(packages);
    await expectInsideMain(share);
    await expectInsideMain(main.locator('button, a, .app-status-positive, .app-status-warning'));
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: testInfo.outputPath('visual-account-signed-in' + suffix + '.png'), animations: 'disabled', fullPage: true });
  });

  test('populated library shares the card material and detail layout' + viewportName, async ({ page }, testInfo) => {
    await mockSignedInAccount(page);
    if (compact) await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/library', { waitUntil: 'domcontentloaded' });
    const main = page.getByRole('main');
    const libraryHeading = main.getByRole('heading', { name: 'My artworks', level: 1, exact: true });
    await expect(libraryHeading).toBeVisible();
    await expect(libraryHeading).toHaveCSS('outline-style', 'none');
    const item = main.locator('[data-library-artwork="' + id + '"]');
    await expect(item).toBeVisible();
    await expect(main.getByText('Loaded 1 artworks', { exact: true })).toBeVisible();
    await expect(item).toHaveCSS('border-top-left-radius', '12px');
    await expect(item).toHaveCSS('background-color', 'rgb(255, 253, 248)');
    const thumb = item.locator('img');
    await expect(thumb).toHaveCSS('object-fit', 'contain');
    await expect.poll(() => thumb.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    const publicStorage = main.getByTestId('public-share-usage');
    await expect(publicStorage).toContainText('1 / 100');
    await expect(publicStorage).toContainText('12.5 MB / 250 MB');
    await expect(main.getByRole('status')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    await expectPageFits(page, compact);
    await expectInsideMain(item);
    await expectInsideMain(thumb);
    await page.screenshot({ path: testInfo.outputPath('visual-library-grid' + suffix + '.png'), animations: 'disabled', fullPage: true });

    await item.click();
    const detail = main.getByRole('article');
    const heading = detail.getByRole('heading', { name: title, exact: true });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveCSS('outline-style', 'none');
    await expect(heading).toHaveCSS('font-family', /Cormorant Garamond/);
    const image = detail.getByRole('img', { name: title, exact: true });
    await expect(image).toBeVisible();
    await expect(image).toHaveCSS('object-fit', 'contain');
    await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(detail.locator('.library-preview-stage')).toHaveCSS('border-top-left-radius', '12px');
    await page.evaluate(() => document.fonts.ready);
    await expectPageFits(page, compact);
    await expectInsideMain(detail);
    await expectInsideMain(image);
    await expectInsideMain(detail.locator('.library-detail-panel, .library-preview-stage, button, a, input'));
    await page.screenshot({ path: testInfo.outputPath('visual-library-detail' + suffix + '.png'), animations: 'disabled', fullPage: true });
    await main.getByRole('link', { name: 'All artworks', exact: true }).click();
    await expect(item).toBeFocused();
  });
}

test.describe('Simplified Chinese standalone page acceptance', () => {
  test.use({ locale: 'zh-CN' });

  test('policy and browser metadata follow the interface language', async ({ page }, testInfo) => {
    await page.goto('/privacy', { waitUntil: 'domcontentloaded' });
    const main = page.getByRole('main');
    await expect(main).toHaveAttribute('lang', 'zh-CN');
    await expect(page).toHaveTitle('隐私政策 – InkPoem');
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', '隐私政策 – InkPoem');
    await expect(page.getByRole('banner').getByRole('link', { name: '返回编辑器' })).toBeVisible();
    await expect(main.getByRole('heading', { name: '隐私政策', level: 1 })).toBeVisible();
    await expect(main.getByTestId('legal-update')).toContainText('2026-12-02');
    await expect(main.getByTestId('legal-effective')).toContainText('待所有者审核确认');
    await expect(main.getByTestId('legal-draft')).toBeVisible();
    await expect(main.getByRole('heading', { level: 2 })).toHaveCount(8);
    for (const name of ['概述', '我们收集的信息', '我们如何使用你的信息', '第三方服务', '数据保留', 'Cookie 与本地存储', '你的权利', '联系我们']) {
      await expect(main.getByRole('heading', { name, exact: true })).toBeVisible();
    }
    await expect(main.getByText(/Clerk 提供用户标识/)).toBeVisible();
    await expect(main.getByText(/防止发布滥用的临时计数器/)).toBeVisible();
    await expect(main.getByRole('link', { name: 'contact@inkpoem.com' })).toHaveAttribute('href', 'mailto:contact@inkpoem.com');
    await expect(page.getByRole('contentinfo')).toContainText('版权所有。');
    await expect(main).not.toContainText('Information We Collect');
    await expectPageFits(page);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: testInfo.outputPath('visual-privacy-zh-CN.png'), animations: 'disabled', fullPage: true });

    await page.goto('/about', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveTitle('关于 – InkPoem');
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', '关于 – InkPoem');
    await expect(page.getByRole('banner').getByRole('link', { name: '返回编辑器' })).toBeVisible();
    await page.goto('/account', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveTitle('账户 – InkPoem');
    await expect(page.getByRole('heading', { name: '账户', level: 1 })).toBeVisible();
  });

  test('empty library uses an empty-state message rather than a loaded count', async ({ page }, testInfo) => {
    await page.goto('/library', { waitUntil: 'domcontentloaded' });
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { name: '我的作品', level: 1 })).toBeVisible();
    await expect(main.getByText('还没有保存的分享记录。', { exact: true })).toBeVisible();
    await expect(main.getByText('已加载 0 件作品', { exact: true })).toHaveCount(0);
    const create = main.getByRole('link', { name: '创作我的作品' });
    await expect(create).toHaveCSS('min-height', '44px');
    await expect(create).toHaveCSS('font-size', '14px');
    await expectPageFits(page);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: testInfo.outputPath('visual-library-zh-CN.png'), animations: 'disabled', fullPage: true });
    await page.setViewportSize({ width: 320, height: 700 });
    await expectPageFits(page, true);
    await expectInsideMain(create);
  });
});
