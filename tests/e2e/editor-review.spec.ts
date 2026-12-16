import { expect, test } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.route('**/api/billing/packages', route => route.fulfill({ json: { packages: [] } }));
});

test('a two-line match preserves all four lines and credits', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Inline fields are desktop only');
  await page.goto('/');
  const fields = page.locator('[data-content-inline-fields]');
  const body = fields.locator('textarea').first();
  const original = await body.inputValue();
  expect(original.split('\n')).toHaveLength(4);
  await fields.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(body).toHaveValue(original);
  await expect(fields.getByRole('textbox', { name: 'Author', exact: true })).toHaveValue('William Shakespeare');
  await expect(fields.getByRole('button', { name: 'Apply', exact: true })).toHaveCount(0);
});

test('long Chinese lines wrap and keep the entire vertical poem in frame', async ({ page, isMobile }) => {
  await page.goto('/');
  await openPanel(page, 'Content');
  await page.getByRole('button', { name: 'Open Editor' }).click();
  const editor = page.getByRole('dialog', { name: 'Poem Editor' });
  await editor.getByPlaceholder('Enter your poem here...').fill('床前明月光'.repeat(60));
  await editor.getByRole('button', { name: 'Done' }).click();
  if (isMobile) await page.locator('#mobile-controls-drawer').getByRole('button', { name: 'Close controls' }).click();
  await openPanel(page, 'Typography');
  await page.getByRole('button', { name: 'Vertical', exact: true }).click();
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('inkpoem.editor-state.v1') || 'null')?.typography?.fontFamily,
  )).toContain('LXGW WenKai');
  const body = page.locator('[data-poem-section="body"] svg text');
  await expect(body).toHaveCount(300);
  expect(await body.evaluateAll(nodes => new Set(nodes.map(n => n.getBoundingClientRect().x)).size)).toBeGreaterThan(1);
  const canvas = (await page.locator('[data-artwork-canvas]').boundingBox())!;
  for (const key of ['title', 'author', 'body']) {
    const box = (await page.locator(`[data-poem-section="${key}"]`).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(canvas.x - 1);
    expect(box.y).toBeGreaterThanOrEqual(canvas.y - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(canvas.x + canvas.width + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(canvas.y + canvas.height + 1);
  }
});

test('unknown routes offer a path back to the editor', async ({ page }) => {
  await page.goto('/unknown/path');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await expect(page.locator('main a')).toHaveAttribute('href', '/');
});

test('mobile toolbar saves a PNG directly and announces success', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Mobile shortcut');
  await page.addInitScript(() => { Reflect.deleteProperty(window, 'showSaveFilePicker'); });
  await page.goto('/');
  const save = page.locator('.preview-toolbar').getByRole('button', { name: 'Save Image' });
  const download = page.waitForEvent('download');
  await save.click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
  await expect(page.getByRole('status').filter({ hasText: 'Exported successfully!' })).toBeVisible();
});
