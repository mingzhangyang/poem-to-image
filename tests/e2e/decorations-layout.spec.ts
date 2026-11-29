import { expect, test } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.route('**/api/billing/packages', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ packages: [] }) });
  });
});

test('desktop rail centers the controls and keeps its end items reachable at short heights', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The rail is the desktop layout');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  const rail = page.getByRole('tablist', { name: 'Control panels' });
  const first = (await rail.getByRole('tab', { name: 'Content', exact: true }).boundingBox())!;
  const last = (await rail.getByRole('tab', { name: 'Elements', exact: true }).boundingBox())!;
  const settings = (await page.getByRole('button', { name: 'Settings', exact: true }).boundingBox())!;
  const bounds = (await rail.boundingBox())!;
  expect(first.y).toBeGreaterThanOrEqual(bounds.y);
  expect(last.y + last.height).toBeLessThanOrEqual(settings.y);

  await page.setViewportSize({ width: 1280, height: 360 });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.locator('#desktop-controls-panel').getByText('Language', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Public gallery', exact: true }).first().scrollIntoViewIfNeeded();
  await expect(page.getByRole('link', { name: 'Public gallery', exact: true }).first()).toBeInViewport();
});

test('elements separate adding, library and existing object properties', async ({ page }) => {
  await page.goto('/');
  await openPanel(page, 'Decor');
  const panel = page.getByRole('region', { name: 'Decorations & Elements' });
  const ornaments = panel.getByRole('button', { name: /^Ornaments/ });
  const actions = panel.getByRole('group', { name: 'Add elements' });
  await expect(ornaments).toBeVisible();
  const library = panel.getByRole('region', { name: 'Asset library' });
  const placed = panel.getByRole('region', { name: 'Added elements' });
  await expect(library.getByRole('button', { name: /^Ornaments/ })).toBeVisible();
  await expect(placed.getByText('No elements yet')).toBeVisible();
  expect(await actions.evaluate(node => node.nextElementSibling?.getAttribute('aria-label'))).toBe('Asset library');
  for (const label of ['Add Text Box', 'Signature', 'Upload Logo']) {
    await expect(actions.getByText(label, { exact: true })).toBeVisible();
  }

  await actions.getByRole('button', { name: 'Add Text Box' }).click();
  await expect(placed.getByPlaceholder('Text content')).toBeVisible();
  await expect(placed.getByText('No elements yet')).toHaveCount(0);
  await actions.getByRole('button', { name: 'Signature' }).click();
  await expect(placed.getByPlaceholder('Signature Text')).toBeVisible();
  const upload = actions.getByLabel('Upload Logo');
  await upload.focus();
  await expect(upload).toBeFocused();
  await upload.setInputFiles({
    name: 'logo.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aXkAAAAASUVORK5CYII=', 'base64'),
  });
  await expect(placed.locator('img[alt="Logo"]')).toBeVisible();
});
