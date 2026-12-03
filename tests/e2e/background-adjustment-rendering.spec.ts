import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';

const layer = (page: Page) => page.locator('[data-export-layer="background"]').first();
const adjustments = (page: Page) => page.getByTestId('background-adjustments').filter({ visible: true });
const tab = (page: Page, name: 'Built-in backgrounds' | 'Custom background') => page.getByRole('tab', { name, exact: true });

async function chooseBuiltIn(page: Page) {
  await page.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
  await page.getByRole('dialog', { name: 'Built-in backgrounds' }).getByRole('button', { name: /Bluebird Manuscript/ }).click();
  await expect(layer(page)).toHaveCSS('background-image', /bluebird-manuscript\.webp/);
}

async function fixture(page: Page, format: 'png' | 'webp') {
  return page.evaluate((mime) => {
    const canvas = document.createElement('canvas');
    canvas.width = 120;
    canvas.height = 40;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(0, 0, 60, 40);
    return canvas.toDataURL('image/' + mime);
  }, format);
}

async function imagePixels(page: Page, url: string, points: [number, number][]) {
  return page.evaluate(async ({ url, points }) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    return points.map(([x, y]) => Array.from(ctx.getImageData(
      Math.floor(x * canvas.width), Math.floor(y * canvas.height), 1, 1,
    ).data));
  }, { url, points });
}

async function expectRedImage(page: Page) {
  await expect(layer(page)).toHaveCSS('background-image', /blob:/);
  await expect(page.getByTestId('background-loading')).toHaveCount(0);
  const url = await layer(page).evaluate(el => getComputedStyle(el).backgroundImage.replace(/^url\("?|"?\)$/g, ''));
  const [red] = await imagePixels(page, url, [[0.25, 0.5]]);
  expect(red[0]).toBeGreaterThan(220);
  expect(red[1]).toBeLessThan(35);
  expect(red[2]).toBeLessThan(35);
  expect(red[3]).toBe(255);
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/billing/packages', route => route.fulfill({ json: { packages: [] } }));
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Reflect.deleteProperty(window, 'showSaveFilePicker');
  });
});

for (const supersede of [false, true]) {
  test(`delayed upload ${supersede ? 'respects a newer built-in choice' : 'survives a Style tab switch'}`, async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.toBlob;
      const state = { release: null as (() => void) | null, finished: false };
      Object.assign(window, { __uploadGate: state });
      HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
        if (type !== 'image/webp' || state.release) return original.call(this, callback, type, quality);
        state.release = () => original.call(this, blob => {
          callback(blob);
          state.finished = true;
        }, type, quality);
      };
    });
    await page.goto('/');
    await openPanel(page, 'Background');
    await page.getByRole('button', { name: 'Image', exact: true }).click();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><rect width="60" height="40" fill="red"/>'
      + ' '.repeat(1_600_000) + '</svg>';
    await page.getByLabel('Upload Image', { exact: true }).setInputFiles({ name: 'large.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
    await expect.poll(() => page.evaluate(() => Boolean((window as unknown as { __uploadGate: { release: unknown } }).__uploadGate.release))).toBe(true);
    await tab(page, 'Built-in backgrounds').click();
    if (supersede) await chooseBuiltIn(page);
    await page.evaluate(() => (window as unknown as { __uploadGate: { release: () => void } }).__uploadGate.release());
    await expect.poll(() => page.evaluate(() => (window as unknown as { __uploadGate: { finished: boolean } }).__uploadGate.finished)).toBe(true);
    if (supersede) {
      await expect(layer(page)).toHaveCSS('background-image', /bluebird-manuscript\.webp/);
    } else {
      await expectRedImage(page);
      await expect(adjustments(page)).toHaveCount(1);
      await tab(page, 'Custom background').click();
      await expectRedImage(page);
    }
  });

  test(`delayed AI ${supersede ? 'respects a newer built-in choice' : 'survives a Style tab switch'}`, async ({ page }) => {
    await page.addInitScript(() => {
      Object.assign(window, { __INKPOEM_DEV_TEST_ACCOUNT: { userId: 'user_e2e_background', token: 'e2e-token' } });
    });
    let balanceReads = 0;
    await page.route('**/api/billing/balance', route => {
      balanceReads += 1;
      return route.fulfill({ json: { balance: 100 } });
    });
    await page.route('**/api/billing/history', route => route.fulfill({ json: { items: [] } }));
    await page.route('**/api/templates', route => route.fulfill({ json: { templates: [] } }));
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let requested = false;
    let image = '';
    await page.route('**/api/ai-background', async route => {
      expect(route.request().headers().authorization).toBe('Bearer e2e-token');
      requested = true;
      await gate;
      await route.fulfill({ json: { imageDataUrl: image, balance: 99 } });
    });
    await page.goto('/');
    image = await fixture(page, 'png');
    await openPanel(page, 'Background');
    await page.getByRole('button', { name: 'AI', exact: true }).click();
    const provider = supersede ? 'Gemini' : 'OpenAI';
    await page.getByRole('button', { name: supersede ? /^Gemini\b/ : /^OpenAI\b/ }).click();
    const prompt = page.getByRole('textbox', { name: 'AI background prompt', exact: true });
    const disclosureText = `When generating, we send your prompt, up to 800 characters of poem content (which may include the title, author and source note), and text layout to ${provider}, a third-party AI service. This also applies to custom and preset prompts.`;
    const disclosure = page.getByText(disclosureText, { exact: true }).filter({ visible: true });
    await prompt.fill('red test artwork');
    await expect(disclosure).toBeVisible();
    if (supersede) {
      await page.getByRole('button', { name: /Prompt suggestions/ }).click();
      await page.getByRole('button', { name: 'misty ink wash', exact: true }).click();
      await expect(prompt).toHaveValue('misty ink wash');
      await expect(disclosure).toBeVisible();
    }
    const generate = page.getByRole('button', { name: /Generate AI Background/ });
    await expect(generate).toHaveAccessibleDescription(disclosureText);
    await generate.click();
    await expect.poll(() => requested).toBe(true);
    let before: number;
    try {
      await tab(page, 'Built-in backgrounds').click();
      if (supersede) await chooseBuiltIn(page);
    } finally {
      before = balanceReads;
      release();
    }
    // The hook refetches balance only after consuming the response JSON, even when stale.
    await expect.poll(() => balanceReads).toBeGreaterThan(before);
    if (supersede) {
      await expect(layer(page)).toHaveCSS('background-image', /bluebird-manuscript\.webp/);
    } else {
      await expectRedImage(page);
      await expect(adjustments(page)).toHaveCount(1);
      await tab(page, 'Custom background').click();
      await expect(page.getByRole('button', { name: 'AI', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expectRedImage(page);
    }
  });
}

for (const format of ['png', 'webp'] as const) {
  test(`${format} alpha and Fit anchors agree between preview and download`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'chromium-mobile', 'Desktop export dialog and unobscured preview pixels');
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto('/');
    await openPanel(page, 'Background');
    await page.getByRole('button', { name: 'Image', exact: true }).click();
    const data = await fixture(page, format);
    expect(data.startsWith('data:image/' + format + ';')).toBe(true);
    await page.getByLabel('Upload Image', { exact: true }).setInputFiles({
      name: 'alpha.' + format, mimeType: 'image/' + format, buffer: Buffer.from(data.split(',')[1], 'base64'),
    });
    await expectRedImage(page);
    await adjustments(page).getByRole('button', { name: 'Fit', exact: true }).click();
    await tab(page, 'Built-in backgrounds').click();
    for (const position of ['left top', 'right bottom']) {
      await adjustments(page).getByLabel('Image position').selectOption(position);
      await expect(layer(page)).toHaveCSS('background-repeat', 'no-repeat');
      const y = position === 'left top' ? 0.08 : 0.92;
      const points: [number, number][] = [[0.06, y], [0.94, y], [0.06, 1 - y]];
      // Isolate the actual background layers, keeping their CSS positioning and tint.
      const preview = await page.locator('[data-artwork-canvas]').screenshot({ style: '[data-artwork-canvas] { background: white !important; } [data-artwork-canvas] > :not([data-export-layer="background"]) { visibility: hidden !important; }' });
      const [red, transparent, unused] = await imagePixels(page, 'data:image/png;base64,' + preview.toString('base64'), points);
      expect(red[0]).toBeGreaterThan(210);
      expect(red[1]).toBeLessThan(40);
      expect(red[2]).toBeLessThan(40);
      for (const pixel of [transparent, unused]) expect(Math.min(...pixel.slice(0, 3))).toBeGreaterThan(210);
      await page.getByRole('button', { name: 'Export & Share', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Export & Share' });
      await dialog.getByLabel('Export Format').selectOption(format);
      await dialog.getByLabel('Export Quality').selectOption('1');
      const pending = page.waitForEvent('download');
      await dialog.getByRole('button', { name: 'Save Image', exact: true }).click();
      const download = await pending;
      expect(download.suggestedFilename()).toMatch(new RegExp('\\.' + format + '$'));
      const path = await download.path();
      expect(path).not.toBeNull();
      const bytes = await readFile(path!);
      const [paint, hole, gap] = await imagePixels(page, 'data:image/' + format + ';base64,' + bytes.toString('base64'), points);
      expect(paint[0]).toBeGreaterThan(210);
      expect(paint[1]).toBeLessThan(40);
      expect(paint[2]).toBeLessThan(40);
      expect(paint[3]).toBe(255);
      // Image backgrounds deliberately receive a 10% black tint, not opaque white.
      for (const pixel of [hole, gap]) {
        expect(pixel[3]).toBeGreaterThanOrEqual(20);
        expect(pixel[3]).toBeLessThanOrEqual(32);
      }
    }
    await tab(page, 'Custom background').click();
    await page.getByRole('button', { name: 'Paper', exact: true }).click();
    await expect(layer(page)).toHaveCSS('background-repeat', 'repeat');
  });
}
