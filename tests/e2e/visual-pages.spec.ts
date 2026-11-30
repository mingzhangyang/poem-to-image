import { expect, test } from '@playwright/test';

const id = 'VISUALPAGE01';
const title = 'Quiet mountain study';
// Fixed, local fixture: no external font, network image or account required.
const artwork = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#f7f4ed"/><path d="M0 540L290 170L510 420L800 105L1200 530V630H0Z" fill="#688d83"/><circle cx="875" cy="125" r="45" fill="#b94336"/></svg>';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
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

for (const entry of [
  { name: 'about', path: '/about', heading: 'InkPoem', maxWidth: 672 },
  { name: 'privacy', path: '/privacy', heading: 'Privacy Policy', maxWidth: 672 },
  { name: 'account', path: '/account', heading: 'Account', maxWidth: 672 },
  { name: 'gallery', path: '/gallery', heading: 'Public gallery', maxWidth: 1152 },
  { name: 'library', path: '/library', heading: 'My artworks', maxWidth: 1152 },
  { name: 'share', path: '/s/' + id, heading: title, maxWidth: 1024 },
]) {
  test(`shared page chrome: ${entry.name}`, async ({ page }, testInfo) => {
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
    }
    // Capture comparable review images at the configured project viewport.
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: testInfo.outputPath('visual-' + entry.name + '.png'), animations: 'disabled' });
    // Check the compact width without changing the screenshot baseline viewport.
    if (testInfo.project.name === 'chromium-mobile') {
      await page.setViewportSize({ width: 320, height: 700 });
    }
    await expect.poll(() => page.evaluate(() =>
      document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(brand).toBeVisible();
  });
}

// The signed-in fixture exercises actual collection cards and the detail
// route in addition to the signed-out empty-state screenshot above.
test('populated library shares the card material and detail layout', async ({ page }, testInfo) => {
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
  await page.goto('/library', { waitUntil: 'domcontentloaded' });
  const main = page.getByRole('main');
  const item = main.locator('[data-library-artwork="' + id + '"]');
  await expect(item).toBeVisible();
  await expect(item).toHaveCSS('border-top-left-radius', '12px');
  await expect(item).toHaveCSS('background-color', 'rgb(255, 253, 248)');
  const thumb = item.locator('img');
  await expect(thumb).toHaveCSS('object-fit', 'contain');
  await expect.poll(() => thumb.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(main.getByRole('status')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: testInfo.outputPath('visual-library-grid.png'), animations: 'disabled' });

  await item.click();
  const detail = main.getByRole('article');
  const heading = detail.getByRole('heading', { name: title, exact: true });
  await expect(heading).toBeVisible();
  await expect(heading).toHaveCSS('font-family', /Cormorant Garamond/);
  const image = detail.getByRole('img', { name: title, exact: true });
  await expect(image).toBeVisible();
  await expect(image).toHaveCSS('object-fit', 'contain');
  await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(detail.locator('.library-preview-stage')).toHaveCSS('border-top-left-radius', '12px');
  await page.screenshot({ path: testInfo.outputPath('visual-library-detail.png'), animations: 'disabled' });
  await main.getByRole('link', { name: 'All artworks', exact: true }).click();
  await expect(item).toBeFocused();
});
