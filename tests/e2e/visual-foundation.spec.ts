import { expect, test, type Locator } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';

const thinThumb = /^rgb\(104, 141, 131\) rgba\(0, 0, 0, 0\)$/;

async function expectScrollbar(element: Locator, custom: boolean) {
  await expect(element).toHaveCSS('scrollbar-width', custom ? 'thin' : 'auto');
  if (custom) {
    await expect(element).toHaveCSS('scrollbar-color', thinThumb);
  } else {
    await expect(element).toHaveCSS('scrollbar-color', 'auto');
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.route('**/api/billing/packages', route => route.fulfill({
    contentType: 'application/json', body: '{"packages":[]}',
  }));
});

test('shared scrollbar palette covers the page and background library without blocking scrolling', async ({ page }, testInfo) => {
  const custom = testInfo.project.name === 'chromium-desktop';
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expectScrollbar(page.locator('html'), custom);
  if (custom) {
    await expect(page.getByRole('button', { name: 'Export & Share', exact: true }))
      .toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await openPanel(page, 'Templates');
    await expectScrollbar(page.locator('aside .app-sidebar-scrollbar:visible').first(), true);
  } else {
    await openPanel(page, 'Templates');
  }
  await page.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Built-in backgrounds' });
  await expect(dialog).toBeVisible();
  const results = dialog.locator('.overflow-y-auto').first();
  await expectScrollbar(results, custom);
  await expectScrollbar(dialog.getByRole('group', { name: 'Background categories' }), custom);
  await expect.poll(() => results.evaluate(element => element.scrollHeight - element.clientHeight))
    .toBeGreaterThan(0);
  await expect.poll(() => results.evaluate(element => {
    element.scrollTop = 120;
    return element.scrollTop;
  })).toBeGreaterThan(0);
});

test('poem editor keeps native touch and forced-colors scrolling', async ({ page }, testInfo) => {
  const custom = testInfo.project.name === 'chromium-desktop';
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  if (!custom) await page.getByRole('button', { name: 'Content', exact: true }).click();
  await page.getByRole('button', { name: 'Open Editor' }).click();
  const dialog = page.getByRole('dialog', { name: 'Poem Editor' });
  await expect(dialog).toBeVisible();
  const scroller = dialog.locator('.overflow-y-auto').first();
  await expectScrollbar(scroller, custom);
  await expectScrollbar(dialog.getByRole('textbox', { name: 'Body' }), custom);
  await page.emulateMedia({ forcedColors: 'active' });
  await expectScrollbar(page.locator('html'), false);
  await expectScrollbar(scroller, false);
  await expect(dialog.getByRole('textbox', { name: 'Body' })).toBeEditable();
});
