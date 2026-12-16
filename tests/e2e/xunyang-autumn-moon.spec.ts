import { expect, test } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';

test('Xunyang background preserves canvas size and independently edited vertical body pitch', async ({ page }) => {
  await page.route('**/api/billing/packages', route => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ packages: [] }),
  }));
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, 'Templates');
  await page.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
  const library = page.getByRole('dialog', { name: 'Built-in backgrounds' });
  await library.getByRole('searchbox').fill('月');
  const card = library.getByRole('button', { name: /Autumn Moon over Xunyang/ });
  await card.scrollIntoViewIfNeeded();
  const thumbnail = card.locator('img');
  await expect(thumbnail).toHaveAttribute('src', '/template-previews/xunyang-autumn-moon.d4108b80.webp');
  await expect(thumbnail).toHaveCSS('object-fit', 'contain');
  await expect.poll(() => thumbnail.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await card.click();
  await expect(library).toBeHidden();
  await expect(page.locator('[data-export-layer="background"]').first()).toHaveCSS('background-size', 'cover');
  await expect.poll(() => page.evaluate(() => {
    const draft = JSON.parse(localStorage.getItem('inkpoem.editor-state.v1') || 'null');
    return [draft?.background?.backgroundImage, draft?.canvasWidth, draft?.canvasHeight, draft?.decorations?.logos?.length];
  })).toEqual(['/template-backgrounds/xunyang-autumn-moon.webp', 1080, 1350, 0]);

  const isMobile = (page.viewportSize()?.width ?? 0) < 1024;
  if (isMobile) await page.locator('#mobile-controls-drawer').getByRole('button', { name: 'Close controls' }).click();
  await openPanel(page, 'Content');
  await page.getByRole('button', { name: 'Open Editor' }).click();
  const editor = page.getByRole('dialog', { name: 'Poem Editor' });
  await editor.getByPlaceholder('Enter your poem here...').fill('浔阳江头夜送客');
  await editor.getByRole('button', { name: 'Done' }).click();
  if (isMobile) await page.locator('#mobile-controls-drawer').getByRole('button', { name: 'Close controls' }).click();
  await openPanel(page, 'Typography');
  await page.getByRole('button', { name: 'Vertical', exact: true }).click();
  const pitch = page.getByRole('slider', { name: 'Character spacing (up/down)', exact: true });
  await expect(pitch).toHaveCount(0);
  await page.getByRole('group', { name: 'Typography', exact: true }).getByRole('button', { name: 'Body', exact: true }).click();
  await expect(pitch).toBeVisible();
  await pitch.fill('0');
  const glyph = page.locator('svg[data-vertical-text-layout="true"] text[data-original-char="阳"]');
  await expect(glyph).toHaveCount(1);
  const before = await glyph.getAttribute('transform');
  await pitch.fill('50');
  await expect(glyph).not.toHaveAttribute('transform', before!);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('inkpoem.editor-state.v1') || 'null')?.poemStyle?.bodyVerticalCharacterGap)).toBe(50);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-export-layer="background"]').first()).toHaveCSS('background-image', /xunyang-autumn-moon\.webp/);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('inkpoem.editor-state.v1') || 'null')?.poemStyle?.bodyVerticalCharacterGap)).toBe(50);
});
