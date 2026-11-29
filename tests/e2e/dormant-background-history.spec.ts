import { expect, test, type Page } from '@playwright/test';
import type { EditorDraftState } from '../../src/editorDraftStore';
import { openPanel } from './helpers/sidebarNavigation';
import { readDraft } from './helpers/readDraft';

const image = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGP0XhDPAANMDEgANwcAQWQBUlRTZ6oAAAAASUVORK5CYII=',
  'base64',
);

async function readBackground(page: Page) {
  return (await readDraft(page))?.scene.background as EditorDraftState['background'] | undefined;
}

async function expectUploadedImage(page: Page) {
  const layer = page.locator('[data-export-layer="background"]').first();
  await expect(layer).toHaveCSS('background-image', /blob:/);
  // A CSS reference alone does not prove that history retained the asset lease.
  await expect.poll(() => layer.evaluate(async (element) => {
    const value = getComputedStyle(element).backgroundImage;
    const url = /^url\("?(blob:[^")]+)"?\)$/.exec(value)?.[1];
    if (!url) return null;
    const response = await fetch(url);
    if (!response.ok) return null;
    return Array.from(new Uint8Array(await response.arrayBuffer()));
  })).toEqual(Array.from(image));
}

for (const mode of ['Solid', 'Paper'] as const) {
  test(`undo restores the uploaded image hidden by ${mode}`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'chromium-mobile', 'Uses desktop history controls');
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.route('**/api/billing/packages', route => route.fulfill({
      contentType: 'application/json', body: JSON.stringify({ packages: [] }),
    }));
    await page.addInitScript(() => {
      localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
      localStorage.setItem('poem-to-image.language', 'en');
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await openPanel(page, 'Background');
    const imageButton = page.getByRole('button', { name: 'Image', exact: true });
    await imageButton.click();
    await page.getByLabel('Upload Image', { exact: true }).setInputFiles({
      name: 'background.png', mimeType: 'image/png', buffer: image,
    });
    await expect.poll(async () => (await readBackground(page))?.backgroundImage).toMatch(/^draft-asset:/);
    await expectUploadedImage(page);
    const original = (await readBackground(page))!;
    expect(original.backgroundImageSource).toBe('upload');

    await page.getByRole('button', { name: mode, exact: true }).click();
    await expect.poll(async () => (await readBackground(page))?.backgroundType).toBe(mode.toLowerCase());
    const dormant = (await readBackground(page))!;
    expect(dormant.backgroundImage).toBe(original.backgroundImage);
    expect(dormant.backgroundImageSource).toBe('upload');

    await openPanel(page, 'Templates');
    await page.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
    const gallery = page.getByRole('dialog', { name: 'Built-in backgrounds' });
    await gallery.getByRole('button', { name: /Bluebird Manuscript/ }).click();
    await expect(gallery).toBeHidden();
    await expect.poll(async () => (await readBackground(page))?.backgroundImage).toBe('/template-backgrounds/bluebird-manuscript.webp');
    const preset = (await readBackground(page))!;
    const undo = page.getByRole('button', { name: 'Undo' });
    const redo = page.getByRole('button', { name: 'Redo' });

    await undo.click();
    await expect.poll(() => readBackground(page)).toEqual(dormant);
    await redo.click();
    await expect.poll(() => readBackground(page)).toEqual(preset);
    await undo.click();
    await expect.poll(() => readBackground(page)).toEqual(dormant);

    await openPanel(page, 'Background');
    await imageButton.click();
    await expectUploadedImage(page);
    await expect.poll(() => readBackground(page)).toEqual(original);

    // Reload while the original asset is dormant again; hydration must retain it.
    await page.getByRole('button', { name: mode, exact: true }).click();
    await expect.poll(() => readBackground(page)).toEqual(dormant);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await openPanel(page, 'Background');
    await expect(page.getByRole('button', { name: mode, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await imageButton.click();
    await expectUploadedImage(page);
    await expect.poll(async () => (await readBackground(page))?.backgroundImageSource).toBe('upload');
    await expect.poll(async () => (await readBackground(page))?.backgroundImage).toBe(original.backgroundImage);
  });
}
