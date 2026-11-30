import { expect, test } from '@playwright/test';
import { openPanel, isDesktopLayout } from './helpers/sidebarNavigation';
import { readDraft } from './helpers/readDraft';
import { CNS_SEAL_FONT_STACK } from '../../src/sealTypography';

// An sfnt directory with a format-12 cmap. Only the advisory coverage fetch
// consumes this fixture; it intentionally is not a renderable font.
function coverageFixture() {
  const bytes = Buffer.alloc(72);
  bytes.writeUInt16BE(1, 4);
  bytes.write('cmap', 12);
  bytes.writeUInt32BE(28, 20);
  bytes.writeUInt32BE(40, 24);
  bytes.writeUInt16BE(1, 30);
  bytes.writeUInt16BE(0, 32);
  bytes.writeUInt16BE(4, 34);
  bytes.writeUInt32BE(12, 36);
  bytes.writeUInt16BE(12, 40);
  bytes.writeUInt32BE(28, 44);
  bytes.writeUInt32BE(1, 52);
  bytes.writeUInt32BE(0x8a69, 56); // 詩, not 诗
  bytes.writeUInt32BE(0x8a69, 60);
  bytes.writeUInt32BE(1, 64);
  return bytes;
}

test('traditional suggestions follow effective layer font and do not rewrite the poem', async ({ page }) => {
  await page.route('**/api/billing/packages', route => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ packages: [] }),
  }));
  await page.route('**/fonts/CNS-Seal.ttf', route => route.fulfill({
    contentType: 'font/ttf', body: coverageFixture(),
  }));
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const closeDrawer = async () => {
    if (!isDesktopLayout(page)) {
      const drawer = page.locator('#mobile-controls-drawer');
      await drawer.getByRole('button', { name: 'Close controls', exact: true }).click();
      await expect(drawer).toBeHidden();
    }
  };
  await openPanel(page, 'Content');
  await page.getByRole('button', { name: /Open Editor/ }).click();
  const editor = page.getByRole('dialog', { name: 'Poem Editor', exact: true });
  await editor.getByRole('textbox', { name: 'Body', exact: true }).fill('一二三四五六七八九十诗诗');
  await editor.getByRole('button', { name: 'Done', exact: true }).click();
  await closeDrawer();
  await openPanel(page, 'Typography');

  const globalFont = page.getByRole('combobox', { name: 'Font Family', exact: true });
  await globalFont.selectOption(CNS_SEAL_FONT_STACK);
  const hint = page.getByTestId('traditional-font-hint');
  await expect(hint).toContainText('诗 → 詩');
  await expect.poll(async () => (await readDraft(page))?.scene.poem.body).toBe('一二三四五六七八九十诗诗');

  const scopes = page.getByRole('group', { name: 'Typography', exact: true });
  await scopes.getByRole('button', { name: 'Body', exact: true }).click();
  await expect(hint).toContainText('诗 → 詩');
  await page.getByRole('combobox', { name: 'Font Family · Body', exact: true }).selectOption('system-ui, sans-serif');
  await expect(hint).toHaveCount(0);
  await scopes.getByRole('button', { name: 'Global', exact: true }).click();
  await expect(hint).toHaveCount(0);
  await scopes.getByRole('button', { name: 'Body', exact: true }).click();
  await page.getByRole('combobox', { name: 'Font Family · Body', exact: true }).selectOption('');
  await expect(hint).toContainText('诗 → 詩');
  await expect.poll(async () => (await readDraft(page))?.scene.poem.body).toBe('一二三四五六七八九十诗诗');
});
