import { expect, test, type Page } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';
import { seedGracefulDraft } from './helpers/templateDraftFixture';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/billing/packages', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ packages: [] }) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    if (!localStorage.getItem('poem-to-image.language')) {
      localStorage.setItem('poem-to-image.language', 'en');
    }
  });
});

async function openTemplates(page: Page) {
  await openPanel(page, 'Templates');
}

async function applyGracefulWhitespace(page: Page) {
  await openTemplates(page);
  await page.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
  const library = page.getByRole('dialog', { name: 'Built-in backgrounds' });
  await expect(library).toBeVisible();
  const card = library.getByRole('button', { name: /Graceful Whitespace/ });
  await expect(card).toBeVisible();
  // Latin layouts use real paper, not a preview SVG with a Chinese seal.
  await expect(card.locator('img')).toHaveCount(0);
  await expect(card.getByTestId('template-preview-sample')).toHaveCount(0);
  await expect(card.getByTestId('template-preview-signature')).toHaveCount(0);
  await card.click();
  await expect(library).toBeHidden();
}

test('a saved Latin Graceful Whitespace draft retains a handwritten signature and survives background selection and reload', async ({ page }) => {
  await seedGracefulDraft(page, 'en');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await applyGracefulWhitespace(page);
  const signature = page.getByLabel('Signature element');
  await expect(page.getByLabel('Stamp element')).toHaveCount(0);
  await expect(signature).toBeVisible();
  await expect.poll(() => signature.locator('canvas').evaluate((element) => {
    if (!(element instanceof HTMLCanvasElement)) return false;
    const pixels = element.getContext('2d')?.getImageData(0, 0, element.width, element.height).data;
    return pixels?.some((channel, index) => index % 4 === 3 && channel > 0) ?? false;
  })).toBe(true);
  await expect.poll(() => page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('inkpoem.editor-state.v1') || 'null');
    return [
      saved?.background?.backgroundType,
      saved?.background?.paperId,
      saved?.decorations?.showStamp,
      saved?.decorations?.signatures?.[0]?.text,
      saved?.typography?.writingMode,
    ];
  })).toEqual(['paper', 'ivory', false, 'the poet', 'horizontal-tb']);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByLabel('Signature element')).toBeVisible();
  await expect(page.getByLabel('Stamp element')).toHaveCount(0);
  await openTemplates(page);
  await page.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
  const restored = page.getByRole('dialog', { name: 'Built-in backgrounds' })
    .getByRole('button', { name: /Graceful Whitespace/ });
  await expect(restored).toHaveAttribute('aria-pressed', 'true');
});

test('a personal template keeps its handwriting; changing background preserves it and applying the copy restores paper', async ({ page }) => {
  await seedGracefulDraft(page, 'en');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await applyGracefulWhitespace(page);
  const signature = page.getByLabel('Signature element');
  await expect(signature).toBeVisible();

  await page.getByRole('button', { name: 'Save as Template' }).click();
  // On mobile the hidden desktop panel shares the same save form.
  await page.getByPlaceholder('Template name...').filter({ visible: true }).fill('Graceful Copy');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => page.evaluate(() => {
    const copies = JSON.parse(localStorage.getItem('poem-to-image.custom-templates.v2.guest') || '[]');
    const saved = copies.find((copy: { name: string }) => copy.name === 'Graceful Copy');
    return [saved?.decorations?.showStamp, saved?.decorations?.signatures?.[0]?.text, saved?.decorations?.signatures?.[0]?.font];
  })).toEqual([false, 'the poet', 'Mr Dafoe']);
  await expect(page.getByTestId('custom-template-card').getByText('Graceful Copy', { exact: true })).toBeVisible();
  await expect(signature).toBeVisible();

  await page.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
  await page.getByRole('dialog', { name: 'Built-in backgrounds' })
    .getByRole('button', { name: /Modern Minimal/ }).click();
  await expect(signature).toBeVisible();

  const savedName = page.getByText('Graceful Copy', { exact: true }).and(page.locator(':visible'));
  await savedName.locator('xpath=../..').getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(signature).toBeVisible();
  await expect(page.getByLabel('Stamp element')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => {
    const bg = JSON.parse(localStorage.getItem('inkpoem.editor-state.v1') || 'null')?.background;
    return [bg?.backgroundType, bg?.paperId];
  })).toEqual(['paper', 'ivory']);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(signature).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const draft = JSON.parse(localStorage.getItem('inkpoem.editor-state.v1') || 'null');
    return [draft?.decorations?.showStamp, draft?.decorations?.signatures?.[0]?.text, draft?.decorations?.signatures?.[0]?.font];
  })).toEqual([false, 'the poet', 'Mr Dafoe']);
});

test('Chinese style navigation keeps the dock label and template tab at 320px', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'The dock is the mobile layout');
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addInitScript(() => localStorage.setItem('poem-to-image.language', 'zh-CN'));
  await page.goto('/', { waitUntil: 'domcontentloaded' });

  const dock = page.locator('#mobile-dock');
  const templates = dock.getByRole('button', { name: '风格', exact: true });
  await expect(templates).toBeVisible();
  await expect(dock.getByRole('button')).toHaveCount(5);
  await expect(dock.getByRole('button', { name: '模板主题', exact: true })).toHaveCount(0);
  const box = (await templates.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await templates.click();
  const drawer = page.getByRole('dialog', { name: '风格', exact: true });
  await expect(drawer).toBeVisible();
  await drawer.getByRole('tab', { name: '内置背景', exact: true }).click();
  await expect(drawer.getByRole('tab', { name: '内置背景', exact: true })).toHaveAttribute('aria-selected', 'true');
});

test('Chinese paper preview contains no poem, seal or handwriting and does not add them on selection', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.setItem('poem-to-image.language', 'zh-CN'));
  await page.reload({ waitUntil: 'domcontentloaded' });

  // First-visit Chinese showcase starts with a vermilion seal; starting a new blank
  // work removes it so we can verify Graceful Whitespace never re-adds one.
  await expect(page.getByLabel('印章元素')).toHaveCount(1);
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.locator('#mobile-work-trigger').click();
    await page.getByRole('button', { name: '新建', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#mobile-controls-drawer')).toBeHidden();
  } else {
    await page.getByRole('button', { name: '新建', exact: true }).click();
  }
  await expect(page.getByLabel('印章元素')).toHaveCount(0);

  await openPanel(page, '模版');
  await page.getByRole('button', { name: /^浏览全部背景 \(/ }).click();
  const library = page.getByRole('dialog', { name: '内置背景' });
  const card = library.getByRole('button', { name: /婉约留白/ });
  await expect(card).toBeVisible();
  // The expanded card uses only the actual paper configuration.
  await expect(card.locator('img')).toHaveCount(0);
  await expect(card.getByTestId('template-preview-sample')).toHaveCount(0);
  await expect(card.getByTestId('template-preview-stamp')).toHaveCount(0);
  await expect(card.getByTestId('template-preview-signature')).toHaveCount(0);

  await card.click();
  await expect(library).toBeHidden();
  await expect(page.getByLabel('印章元素')).toHaveCount(0);
  await expect(page.getByLabel('签名元素')).toHaveCount(0);
});
