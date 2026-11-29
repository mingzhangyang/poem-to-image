import { expect, test } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';

test('new borders use a bright default and keep chosen styles and colors after reload', async ({ page, isMobile }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.route('**/api/billing/packages', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ packages: [] }) });
  });
  await page.goto('/');
  if (isMobile) await page.locator('#mobile-dock').getByRole('button', { name: 'More', exact: true }).waitFor();
  await openPanel(page, 'Size');
  const panel = page.getByRole('region', { name: 'Canvas Size' });
  await panel.getByRole('checkbox', { name: 'Show Border' }).check();
  await expect(panel.getByRole('combobox', { name: 'Preset Sizes' })).toBeVisible();
  await expect(panel.getByLabel('Border Style').locator('option')).toHaveCount(16);
  await expect(panel.getByLabel('Border Style')).toHaveValue('double');
  await expect(panel.getByLabel('Border Color', { exact: true })).toHaveValue('#0d9488');
  await expect(panel.getByRole('button', { name: 'Border Color #0d9488' })).toHaveAttribute('aria-pressed', 'true');

  await panel.getByLabel('Border Style').selectOption('wave');
  await expect(panel.getByTestId('border-style-sample').locator('svg path').first()).toBeVisible();
  await panel.getByRole('button', { name: 'Border Color #d97706' }).click();
  await expect(panel.getByRole('button', { name: 'Border Color #d97706' })).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.getByLabel('Border Color', { exact: true })).toHaveValue('#d97706');

  await expect.poll(() => page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('inkpoem.editor-state.v1') || 'null');
    return [state?.decorations?.borderStyle, state?.decorations?.borderColor];
  })).toEqual(['wave', '#d97706']);
  const width = panel.getByRole('slider', { name: 'Border Width' });
  await width.fill('12');
  await expect(width).toHaveValue('12');
  if (isMobile) await page.locator('#mobile-controls-drawer').getByRole('button', { name: 'Close controls' }).click();
  await openPanel(page, 'Decor');
  await expect(page.getByRole('region', { name: 'Decorations & Elements' }).getByRole('checkbox', { name: 'Show Border' })).toHaveCount(0);
  await page.reload();
  await openPanel(page, 'Size');
  await expect(panel.getByLabel('Border Style')).toHaveValue('wave');
  await expect(panel.getByRole('slider', { name: 'Border Width' })).toHaveValue('12');
  await expect(panel.getByLabel('Border Color', { exact: true })).toHaveValue('#d97706');

  if (isMobile) await page.locator('#mobile-controls-drawer').getByRole('button', { name: 'Close controls' }).click();
  await openPanel(page, 'Templates');
  await page.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
  await page.getByRole('dialog', { name: 'Built-in backgrounds' }).getByRole('button', { name: /Autumn Moon over Xunyang/ }).click();
  await expect(page.locator('[data-export-layer="background"]').first()).toHaveCSS('background-image', /xunyang-autumn-moon\.webp/);
  if (isMobile) await page.locator('#mobile-controls-drawer').getByRole('button', { name: 'Close controls' }).click();
  await openPanel(page, 'Size');
  await expect(panel.getByRole('checkbox', { name: 'Show Border' })).toBeChecked();
  await expect(panel.getByLabel('Border Style')).toHaveValue('wave');
  await expect(panel.getByLabel('Border Color', { exact: true })).toHaveValue('#d97706');
});
