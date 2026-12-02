import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { openPanel, isDesktopLayout } from './helpers/sidebarNavigation';
import { readDraft } from './helpers/readDraft';

const poem = '空山新雨後，天氣晚來秋。\n明月松間照，清泉石上流。\n竹喧歸浣女，蓮動下漁舟。\n隨意春芳歇，王孫自可留。';

test('traditional calligraphy loads on demand, persists, and exports in both directions', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const requests: string[] = [];
  page.on('request', request => { if (request.url().includes('/fonts/traditional-calligraphy/')) requests.push(request.url()); });
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: undefined });
  });
  await page.route('**/api/billing/packages', route => route.fulfill({ contentType: 'application/json', body: '{"packages":[]}' }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => requests.length).toBe(0);
  if (!isDesktopLayout(page)) await openPanel(page, 'Content');
  await page.getByRole('button', { name: 'Open Editor' }).click();
  const editor = page.getByRole('dialog', { name: 'Poem Editor' });
  await editor.getByPlaceholder('Title').fill('山居秋暝');
  await editor.getByRole('textbox', { name: 'Author' }).fill('王維');
  await editor.getByPlaceholder('Enter your poem here...').fill(poem);
  await editor.getByRole('button', { name: 'Done' }).click();
  if (!isDesktopLayout(page)) await page.locator('#mobile-controls-drawer').getByRole('button', { name: 'Close controls', exact: true }).click();
  await openPanel(page, 'Typography');
  await page.getByLabel('Font Family', { exact: true }).selectOption('"InkPoem Masa", cursive');
  await expect.poll(() => requests.filter(url => url.includes('MasaFont')).length).toBe(1);
  await expect.poll(() => page.evaluate(() => [...document.fonts].some(f => f.family.replaceAll('"', '') === 'InkPoem Masa' && f.status === 'loaded'))).toBe(true);
  const scopes = page.getByRole('group', { name: 'Typography', exact: true });
  await scopes.getByRole('button', { name: 'Author', exact: true }).click();
  await page.getByLabel('Font Family · Author').selectOption('"InkPoem Bakudai", cursive');
  await expect.poll(() => requests.filter(url => url.includes('Bakudai')).length).toBe(1);
  await expect.poll(async () => ((await readDraft(page))?.scene.poemStyle as { authorFontFamily?: string } | undefined)?.authorFontFamily).toBe('"InkPoem Bakudai", cursive');
  await expect.poll(() => page.evaluate(() => [...document.fonts].some(f => f.family.replaceAll('"', '') === 'InkPoem Bakudai' && f.status === 'loaded'))).toBe(true);
  if (!isDesktopLayout(page)) await page.locator('#mobile-controls-drawer').getByRole('button', { name: 'Close controls', exact: true }).click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(async () => ((await readDraft(page))?.scene.poemStyle as { authorFontFamily?: string } | undefined)?.authorFontFamily).toBe('"InkPoem Bakudai", cursive');
  await expect.poll(() => page.evaluate(() => [...document.fonts].some(f => f.family.replaceAll('"', '') === 'InkPoem Bakudai' && f.status === 'loaded'))).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('horizontal-preview.png') });
  await openPanel(page, 'Typography');
  await scopes.getByRole('button', { name: 'Global', exact: true }).click();
  await page.getByRole('button', { name: 'Vertical', exact: true }).click();
  if (!isDesktopLayout(page)) await page.locator('#mobile-controls-drawer').getByRole('button', { name: 'Close controls', exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('vertical-preview.png') });
  await page.getByRole('button', { name: isDesktopLayout(page) ? 'Export & Share' : 'Works', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: isDesktopLayout(page) ? 'Export & Share' : 'Works' });
  const downloadEvent = page.waitForEvent('download', { timeout: 45_000 });
  await dialog.getByRole('button', { name: 'Copy image' }).click();
  const download = await downloadEvent;
  const path = await download.path();
  if (path) {
    expect((await readFile(path)).subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    await testInfo.attach('vertical-export.png', { path, contentType: 'image/png' });
  }
  expect(download.suggestedFilename()).toMatch(/\.png$/);
  for (const format of ['webp', 'jpg']) {
    if (isDesktopLayout(page)) await page.getByRole('button', { name: 'Export & Share', exact: true }).click();
    await dialog.getByLabel('Export Format').selectOption(format);
    const nextDownload = page.waitForEvent('download', { timeout: 45_000 });
    await dialog.getByRole('button', { name: 'Save Image' }).click();
    const file = await nextDownload;
    expect(file.suggestedFilename()).toMatch(new RegExp(`\\.${format}$`));
    const bytes = await readFile(await file.path());
    if (format === 'webp') {
      expect(bytes.subarray(0, 4).toString()).toBe('RIFF');
      expect(bytes.subarray(8, 12).toString()).toBe('WEBP');
    } else expect(bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');
  }
});

test('Bakudai renders the classical prose vertically on gold-flecked paper', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'chromium-mobile', 'Desktop visual acceptance');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.route('**/api/billing/packages', route => route.fulfill({ contentType: 'application/json', body: '{"packages":[]}' }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, 'Templates');
  await page.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
  await page.getByRole('dialog', { name: 'Built-in backgrounds' }).getByRole('button', { name: /Gold-flecked Paper/ }).click();
  await openPanel(page, 'Content');
  await page.getByRole('button', { name: 'Open Editor' }).click();
  const editor = page.getByRole('dialog', { name: 'Poem Editor' });
  await editor.getByPlaceholder('Title').fill('捕蛇者說');
  await editor.getByRole('textbox', { name: 'Author' }).fill('柳宗元');
  await editor.getByPlaceholder('Enter your poem here...').fill('永州之野產異蛇，\n黑質而白章，觸草木盡死；\n以齧人，無禦之者。\n然得而腊之以為餌，\n可以已大風、攣踠、瘻、癘，\n去死肌，殺三蟲。');
  await editor.getByRole('button', { name: 'Done' }).click();
  await openPanel(page, 'Typography');
  await page.getByLabel('Font Family', { exact: true }).selectOption('"InkPoem Bakudai", cursive');
  await page.getByRole('slider', { name: 'Base Font Size', exact: true }).fill('20');
  await page.getByRole('button', { name: 'Vertical', exact: true }).click();
  await expect.poll(() => page.evaluate(() => [...document.fonts].some(f => f.family.replaceAll('"', '') === 'InkPoem Bakudai' && f.status === 'loaded'))).toBe(true);
  await expect(page.locator('[data-poem-section="body"]')).toContainText('攣');
  await page.screenshot({ path: testInfo.outputPath('prose-gold-paper.png') });
});

test('preview remeasures an overridden family after its selected weight loads', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
    const originalLoad = document.fonts.load.bind(document.fonts);
    const originalMeasure = CanvasRenderingContext2D.prototype.measureText;
    const released = new Set<number>();
    const pending = new Map<number, Array<() => void>>();
    document.fonts.load = (descriptor, text) => {
      const match = /^(500|700) 20px "Noto Serif TC"$/.exec(descriptor);
      if (!match || text !== 'WeightProbe') return originalLoad(descriptor, text);
      const weight = Number(match[1]);
      document.documentElement.dataset.requestedTestWeight = String(weight);
      if (released.has(weight)) return Promise.resolve([]);
      return new Promise<FontFace[]>(resolve => {
        const callbacks = pending.get(weight) ?? [];
        callbacks.push(() => resolve([]));
        pending.set(weight, callbacks);
      });
    };
    window.addEventListener('inkpoem:release-test-font', event => {
      const weight = (event as CustomEvent<number>).detail;
      released.add(weight);
      pending.get(weight)?.forEach(resolve => resolve());
      pending.delete(weight);
    });
    CanvasRenderingContext2D.prototype.measureText = function (this: CanvasRenderingContext2D, text: string) {
      const match = /\b(500|700|bold)\b/.exec(this.font);
      if (match && this.font.includes('Noto Serif TC')) {
        const weight = match[1] === 'bold' ? 700 : Number(match[1]);
        if (released.has(weight)) document.documentElement.dataset.measuredTestWeight = String(weight);
      }
      return originalMeasure.call(this, text);
    };
  });
  // Isolate readiness from the external font CDN; the gate above controls
  // precisely when the selected weight's glyph request completes.
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }));
  await page.route('**/api/billing/packages', route => route.fulfill({ contentType: 'application/json', body: '{"packages":[]}' }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  if (!isDesktopLayout(page)) await openPanel(page, 'Content');
  await page.getByRole('button', { name: 'Open Editor' }).click();
  const editor = page.getByRole('dialog', { name: 'Poem Editor' });
  await editor.getByPlaceholder('Title').fill('WeightProbe');
  await editor.getByPlaceholder('Enter your poem here...').fill('Body');
  await editor.getByRole('button', { name: 'Done' }).click();
  if (!isDesktopLayout(page)) await page.locator('#mobile-controls-drawer').getByRole('button', { name: 'Close controls', exact: true }).click();
  await openPanel(page, 'Typography');
  await page.getByRole('group', { name: 'Typography', exact: true }).getByRole('button', { name: 'Title', exact: true }).click();
  const weightControl = page.getByLabel('Title: Font Weight', { exact: true });
  await weightControl.selectOption('500');
  await page.getByLabel('Font Family · Title').selectOption('"Noto Serif TC", serif');
  const root = page.locator('html');
  for (const weight of [500, 700]) {
    if (weight === 700) await weightControl.selectOption('700');
    await expect(root).toHaveAttribute('data-requested-test-weight', String(weight));
    await expect(root).not.toHaveAttribute('data-measured-test-weight', String(weight));
    await page.evaluate(value => window.dispatchEvent(new CustomEvent('inkpoem:release-test-font', { detail: value })), weight);
    await expect(root).toHaveAttribute('data-measured-test-weight', String(weight));
  }
});
