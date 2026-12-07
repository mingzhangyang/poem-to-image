import { expect, test } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.route('**/api/billing/packages', route => route.fulfill({
    contentType: 'application/json', body: '{"packages":[]}',
  }));
});

test('touch devices get 16px text fields so Mobile Safari does not zoom on focus', async ({ page, isMobile }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, 'Size');
  const preset = page.getByRole('combobox', { name: 'Preset Sizes' });
  await preset.selectOption('custom');
  const width = page.getByRole('spinbutton', { name: 'Width (px)' });
  // Desktop keeps the compact 14px controls; coarse pointers get 16px.
  const expected = isMobile ? '16px' : '14px';
  await expect(preset).toHaveCSS('font-size', expected);
  await expect(width).toHaveCSS('font-size', expected);
  await expect(width).toHaveAttribute('inputmode', 'numeric');
});

test('canvas dimensions can be retyped without snapping to the minimum mid-entry', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, 'Size');
  await page.getByRole('combobox', { name: 'Preset Sizes' }).selectOption('custom');
  const width = page.getByRole('spinbutton', { name: 'Width (px)' });

  await width.fill('');
  await width.pressSequentially('1200');
  await expect(width).toHaveValue('1200');

  // Below the minimum is kept while typing and clamped on commit.
  await width.fill('12');
  await expect(width).toHaveValue('12');
  await width.press('Enter');
  await expect(width).toHaveValue('100');

  // An empty field restores the current size.
  await width.fill('');
  await width.blur();
  await expect(width).toHaveValue('100');
});

test('Escape restores the canvas size from before the edit, undoing live commits', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, 'Size');
  await page.getByRole('combobox', { name: 'Preset Sizes' }).selectOption('custom');
  const width = page.getByRole('spinbutton', { name: 'Width (px)' });
  const canvas = page.locator('[data-artwork-canvas]');
  const original = await width.inputValue();
  await expect(canvas).toHaveCSS('width', `${original}px`);

  // 120 and 1200 are in range, so both apply to the canvas while typing.
  await width.fill('');
  await width.pressSequentially('1200');
  await expect(canvas).toHaveCSS('width', '1200px');
  await width.press('Escape');
  await expect(width).toHaveValue(original);
  await expect(canvas).toHaveCSS('width', `${original}px`);

  // Leaving the field after cancelling does not re-apply the cancelled draft.
  await width.blur();
  await expect(width).toHaveValue(original);
  await expect(canvas).toHaveCSS('width', `${original}px`);
});
