import { readDraft } from './helpers/readDraft';
import sharp from 'sharp';
import { test, expect, type Page } from '@playwright/test';
import { isDesktopLayout, openPanel } from './helpers/sidebarNavigation';

/** Opens the ornament gallery inside the Decorations panel (a drawer on mobile). */
async function openOrnaments(page: Page, labels: { decorations: string; ornaments: string }) {
  await openPanel(page, labels.decorations);
  await page.getByRole('button', { name: new RegExp(`^${labels.ornaments}`) }).click();
  return !isDesktopLayout(page);
}

test('filters, places, restores and exports an ornament', async ({ page }) => {
  await page.route('**/api/billing/packages', route => route.fulfill({ json: { packages: [] } }));
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'showSaveFilePicker');
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  const originals: string[] = [];
  page.on('request', request => {
    if (/\/ornaments\/[^/]+\.(png|webp)$/.test(request.url())) originals.push(request.url());
  });
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const isMobile = await openOrnaments(page, { decorations: 'Decor', ornaments: 'Ornaments' });
  await button('Autumn').click();
  await expect(button('Chrysanthemum')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Birds' })).toHaveCount(0);
  expect(originals).toEqual([]);
  await button('Chrysanthemum').click();
  await page.getByRole('slider', { name: 'Rotation', exact: true }).fill('15');
  await page.getByRole('slider', { name: 'Opacity', exact: true }).fill('0.72');
  await button('Move above text').click();
  await button('Bottom right').click();
  const images = page.locator('img[alt="Chrysanthemum"]');
  await expect(images).toHaveCount(1);
  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    const layer = images.first().locator('..');
    await layer.hover();
    const grip = layer.getByRole('button', { name: 'Size' }).last();
    const initialWidth = await layer.evaluate(el => el.clientWidth);
    const box = (await grip.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 6, y + 6, { steps: 4 });
    await page.mouse.up();
    await expect.poll(() => layer.evaluate(el => el.clientWidth)).toBeGreaterThan(initialWidth);
    const center = (await layer.boundingBox())!;
    await page.mouse.move(center.x + center.width / 2, center.y + center.height / 2);
    await page.mouse.down();
    await page.mouse.move(center.x, center.y, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => (await layer.boundingBox())!.x).toBeLessThan(center.x - 2);
    await button('Bottom right').click();
  }
  await button('Flip horizontally').click();
  await button('Duplicate').click();
  await button('Duplicate').click();
  const reminder = page.getByText('A little goes a long way. Let the poem lead.').filter({ visible: true });
  await expect(reminder).toBeVisible();
  await button('Duplicate').click();
  await button('Duplicate').click();
  await expect(page.getByText('Several ornaments may draw attention away from the poem.').filter({ visible: true })).toBeVisible();
  await button('Delete').click();
  await button('Delete').click();
  await button('Delete').click();
  await expect(reminder).toHaveCount(0);
  // The mobile controls drawer is modal; close it to reach the toolbar.
  if (isMobile) await page.keyboard.press('Escape');
  await button('Undo').click();
  await expect(images).toHaveCount(3);
  await button('Redo').click();
  await expect(images).toHaveCount(2);
  await page.reload();
  await expect(images).toHaveCount(2);
  await expect(images.first()).toHaveCSS('transform', 'matrix(-1, 0, 0, 1, 0, 0)');
  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    await openPanel(page, 'Typography');
    await page.getByRole('combobox', { name: 'Font Family' }).selectOption('"Ma Shan Zheng", cursive');
    const artwork = page.locator('[data-artwork-canvas]');
    const canvasBox = (await artwork.boundingBox())!;
    const flowerBox = (await images.first().boundingBox())!;
    const preview = await images.first().screenshot();
    await button('Export & Share').click();
    const downloading = page.waitForEvent('download');
    await page.getByRole('dialog').getByRole('button', {name: 'Save Image', exact: true}).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(/\.png$/);
    const exported = sharp((await download.path())!);
    const { width, height } = await exported.metadata();
    expect([width, height]).toEqual([2160, 2700]);
    const scale = width / canvasBox.width;
    const exportedRegion = exported.extract({
      left: Math.round((flowerBox.x - canvasBox.x) * scale),
      top: Math.round((flowerBox.y - canvasBox.y) * scale),
      width: Math.round(flowerBox.width * scale),
      height: Math.round(flowerBox.height * scale),
    });
    const samples = await Promise.all([sharp(preview), exportedRegion].map(image =>
      image.resize(32, 32).removeAlpha().raw().toBuffer()));
    const deviation = samples[0].reduce((sum, value, i) => sum + Math.abs(value - samples[1][i]), 0);
    expect(deviation / samples[0].length).toBeLessThan(5);

    await openPanel(page, 'Templates');
    await page.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
    await page.getByRole('dialog', { name: 'Built-in backgrounds' }).getByRole('button', { name: /Song Floral/ }).click();
    await expect(images).toHaveCount(2);
    await openPanel(page, 'Background');
    await button('Solid').click();
    await expect(images).toHaveCount(2);
    await button('Image').click();
    const paper = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#eee7d4' } }).png().toBuffer();
    await page.getByLabel('Upload Image').setInputFiles({
      name: 'paper.png', mimeType: 'image/png', buffer: paper,
    });
    const background = page.locator('[data-export-layer="background"]').first();
    await expect(background).toHaveCSS('background-image', /blob:/);
    await expect.poll(async () => (await readDraft(page))?.scene.background.backgroundImage).toMatch(/^draft-asset:/);
    await page.reload();
    await expect(background).toHaveCSS('background-image', /blob:/);
    await expect(images).toHaveCount(2);
  }
});

test('exports a Chinese autumn chrysanthemum card within 30 seconds', async ({ page, isMobile }) => {
  test.setTimeout(30_000);
  await page.route('**/api/billing/packages', route => route.fulfill({ json: { packages: [] } }));
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'showSaveFilePicker');
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'zh-CN');
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  await openOrnaments(page, { decorations: '装饰', ornaments: '装饰图案' });
  // A Chinese first visit shows the CNS seal stamp, whose licensed font is only
  // synced at build time and is absent from the e2e dev server. This test times
  // ornament export, so hide the stamp rather than depend on that font.
  await page.getByRole('checkbox', { name: '显示印章' }).first().uncheck();
  await button('秋意').click();
  await button(/菊/).click();
  await button('右下').click();
  if (isMobile) await page.keyboard.press('Escape');
  await button(isMobile ? '作品' : '导出与分享').click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('dialog').getByRole('button', { name: '保存图片' }).click();
  expect((await downloading).suggestedFilename()).toMatch(/\.png$/);
});

test('drags a banded ornament through the canvas padding until its visible ink touches the canvas edge', async ({ page }) => {
  await page.route('**/api/billing/packages', route => route.fulfill({ json: { packages: [] } }));
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.goto('/');
  const isMobile = await openOrnaments(page, { decorations: 'Decor', ornaments: 'Ornaments' });
  await page.getByRole('button', { name: 'Greek Key Border', exact: true }).click();
  await page.getByRole('button', { name: 'Move above text', exact: true }).click();
  if (isMobile) {
    await page.keyboard.press('Escape');
    await expect(page.locator('#mobile-controls-drawer')).toBeHidden();
  }

  const image = page.locator('img[alt="Greek Key Border"]');
  const layer = image.locator('..');
  const imageBox = (await image.boundingBox())!;
  const layerBox = (await layer.boundingBox())!;
  // The box that is selected and dragged is the band, not the image's transparent square.
  expect(layerBox.height).toBeLessThan(imageBox.height * 0.25);

  // Even above the text, the transparent square neither catches pointers nor drags the band.
  const blank = { x: layerBox.x + layerBox.width / 2, y: imageBox.y + imageBox.height * 0.15 };
  expect(blank.y).toBeLessThan(layerBox.y - 4);
  expect(await layer.evaluate((element, point) => element.contains(document.elementFromPoint(point.x, point.y)), blank)).toBe(false);
  await page.mouse.move(blank.x, blank.y);
  await page.mouse.down();
  await page.mouse.move(blank.x + 40, blank.y + 40, { steps: 4 });
  await page.mouse.up();
  expect(await layer.boundingBox()).toEqual(layerBox);

  // Canvas padding keeps text off the paper edge; ornaments may use it.
  const canvas = (await page.locator('[data-artwork-canvas]').boundingBox())!;
  const padding = await page.locator('[data-artwork-canvas]').evaluate(el => parseFloat(getComputedStyle(el).paddingTop));
  expect(padding).toBeGreaterThan(0);
  const dragTo = async (dx: number, dy: number) => {
    const box = (await layer.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
    await page.mouse.up();
    return (await layer.boundingBox())!;
  };
  const top = await dragTo(0, -canvas.height);
  expect(Math.abs(top.y - canvas.y)).toBeLessThan(2);
  const bottom = await dragTo(0, canvas.height * 2);
  expect(Math.abs(bottom.y + bottom.height - (canvas.y + canvas.height))).toBeLessThan(2);
  const left = await dragTo(-canvas.width, 0);
  expect(Math.abs(left.x - canvas.x)).toBeLessThan(2);

  // Corner placement also measures from the canvas edge, not the padding.
  if (isMobile) {
    await openPanel(page, 'Decor');
    const gallery = page.getByRole('button', { name: /^Ornaments/ });
    if (await gallery.getAttribute('aria-expanded') !== 'true') await gallery.click();
  }
  await page.getByRole('button', { name: 'Top left', exact: true }).click();
  if (isMobile) {
    await page.keyboard.press('Escape');
    await expect(page.locator('#mobile-controls-drawer')).toBeHidden();
  }
  const corner = (await layer.boundingBox())!;
  expect(corner.x - canvas.x).toBeCloseTo(canvas.width * 0.03, 0);
  expect(corner.y - canvas.y).toBeCloseTo(canvas.height * 0.03, 0);
});

test('drags a wide uploaded logo to the canvas edge by its image and exports it unstretched', async ({ page }) => {
  await page.route('**/api/billing/packages', route => route.fulfill({ json: { packages: [] } }));
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'showSaveFilePicker');
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.goto('/');
  await openPanel(page, 'Decor');
  // An opaque 4:1 logo: red left half, blue right half.
  const half = (red: number, blue: number) => sharp({ create: { width: 200, height: 100, channels: 3, background: { r: red, g: 0, b: blue } } }).png().toBuffer();
  const logoPng = await sharp({ create: { width: 400, height: 100, channels: 3, background: '#000' } })
    .composite([{ input: await half(220, 0), left: 0, top: 0 }, { input: await half(0, 220), left: 200, top: 0 }])
    .png().toBuffer();
  await page.getByLabel('Upload Logo').setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: logoPng });
  if (!isDesktopLayout(page)) {
    await page.keyboard.press('Escape');
    await expect(page.locator('#mobile-controls-drawer')).toBeHidden();
  }

  const layer = page.locator('[data-artwork-canvas] [aria-label="Logo element"]');
  // The box fits the image, with no blank bands above and below it.
  await expect.poll(async () => {
    const box = (await layer.boundingBox())!;
    return Math.round(box.width / box.height * 10) / 10;
  }).toBe(4);

  const canvas = (await page.locator('[data-artwork-canvas]').boundingBox())!;
  const box = (await layer.boundingBox())!;
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y - canvas.height, { steps: 6 });
  await page.mouse.up();
  const atTop = (await layer.boundingBox())!;
  expect(Math.abs(atTop.y - canvas.y)).toBeLessThan(2);

  if (!isDesktopLayout(page)) return;
  await page.getByRole('button', { name: 'Export & Share', exact: true }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('dialog').getByRole('button', { name: 'Save Image', exact: true }).click();
  const exported = sharp((await (await downloading).path())!);
  const { width } = await exported.metadata();
  const scale = width! / canvas.width;
  // Sample the middle of each half of the logo where the preview shows it.
  const sample = async (fractionX: number) => {
    const pixel = await exported.clone().extract({
      left: Math.round((atTop.x - canvas.x + atTop.width * fractionX) * scale),
      top: Math.round((atTop.y - canvas.y + atTop.height / 2) * scale),
      width: 1, height: 1,
    }).removeAlpha().raw().toBuffer();
    return [...pixel];
  };
  const [left, right] = await Promise.all([sample(0.25), sample(0.75)]);
  expect(left[0]).toBeGreaterThan(180);
  expect(left[2]).toBeLessThan(40);
  expect(right[2]).toBeGreaterThan(180);
  expect(right[0]).toBeLessThan(40);
  // Just below the logo in the preview, the export shows paper, not a stretched logo.
  const below = await exported.clone().extract({
    left: Math.round((atTop.x - canvas.x + atTop.width / 4) * scale),
    top: Math.round((atTop.y - canvas.y + atTop.height + 4) * scale),
    width: 1, height: 1,
  }).removeAlpha().raw().toBuffer();
  expect(below[0] > 180 && below[2] < 40).toBe(false);
});
