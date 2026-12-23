import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';

const names = [
  'Song Floral', 'Blue-Green Mountains', 'Art Nouveau Irises', 'Midnight Star Chart',
  'Botanical Specimen', 'Indigo Washi', 'Lone Fisherman', 'Milky Way',
  'Tower Among the Stars', 'Chrysanthemums and Mountains', 'The Great River',
  'Willow Breeze', 'Grassland Breeze', 'Pine in Snow', 'Sunset Afterglow', 'Moonlit Mountains',
  'Golden Daffodils', 'The Forking Path', 'Dover Beach', 'Tudor Rose Manuscript',
  'A Feather of Hope', 'The Tyger at Night', 'Beyond the Western Pass',
  'Gothic Rose Window', 'Greek Columns and Laurel', 'The Old Library',
  'Olive Branches', 'Lavender Sprigs', 'Ivy Vines', 'Oak Leaves and Acorns',
  'Scottish Moor', 'Coastal Lighthouse', 'Fields of Provence', 'New England Autumn',
  'Cross at Dawn', 'The Good Shepherd', 'Dove and Olive Branch', 'Star of Bethlehem',
  'The Vine and Branches', 'Resurrection Morning',
  'Auspicious Clouds',
  'Pastoral Homestead', 'Peach Blossoms', 'Plum in Winter', 'Orchid in Ink', 'Bamboo in Ink', 'Chrysanthemum Study',
];

async function openLibrary(page: Page) {
  await openPanel(page, 'Templates');
  await page.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
  return page.getByRole('dialog', { name: 'Built-in backgrounds' });
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/billing/packages', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ packages: [] }) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
  });
});

test('the gallery frames each artwork with a fine border and concise single-line title', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const library = await openLibrary(page);
  for (const name of names) {
    const card = library.getByRole('button', { name: new RegExp(name) });
    await expect(card).toHaveCount(1);
    await card.scrollIntoViewIfNeeded();
    const artwork = card.getByTestId('template-gallery-artwork');
    const label = card.getByTestId('template-gallery-label');
    await expect(label).toBeVisible();
    await expect(label).toHaveText(name);
    await expect(artwork.locator('> div').first()).toHaveCSS('border-top-width', '1px');
    const art = await artwork.boundingBox();
    const cardBox = await card.boundingBox();
    expect(art && cardBox).toBeTruthy();
    expect(art!.height).toBeGreaterThan(150);
    expect(cardBox!.height).toBeGreaterThan(art!.height);
    expect(cardBox!.height - art!.height).toBeLessThan(40);
    await expect(card.getByTestId('template-gallery-caption')).toHaveCount(0);
  }
});

test('the grassland background survives reload and exports as a PNG', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const library = await openLibrary(page);
  await library.getByRole('button', { name: /Grassland Breeze/ }).click();
  await expect(library).toBeHidden();
  await expect.poll(() => page.evaluate(() => {
    const draft = JSON.parse(localStorage.getItem('inkpoem.editor-state.v1') || 'null');
    return [draft?.background?.backgroundImage, draft?.background?.backgroundPosition];
  })).toEqual(['/template-backgrounds/grassland-breeze.webp', 'center bottom']);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const layer = page.locator('[data-export-layer="background"]').first();
  await expect(layer).toHaveCSS('background-position', '50% 100%');
  const mobile = (page.viewportSize()?.width ?? 0) < 1024;
  await page.getByRole('button', { name: mobile ? 'Works' : 'Export & Share', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: mobile ? 'Works' : 'Export & Share' });
  const download = page.waitForEvent('download', { timeout: 30_000 });
  await dialog.getByRole('button', { name: 'Copy image' }).click();
  const file = await download;
  const data = await readFile(await file.path());
  expect(data.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(data.length).toBeGreaterThan(100_000);
});

test('the dark English poetry background does not replace default typography', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const library = await openLibrary(page);
  await library.getByRole('button', { name: /The Tyger at Night/ }).click();
  await expect(library).toBeHidden();
  await expect.poll(() => page.evaluate(() => {
    const draft = JSON.parse(localStorage.getItem('inkpoem.editor-state.v1') || 'null');
    return [draft?.background?.backgroundImage, draft?.typography?.textColor, draft?.typography?.writingMode];
  })).toEqual(['/template-backgrounds/midnight-tyger.webp', '#1e293b', 'horizontal-tb']);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-export-layer="background"]').first()).toHaveCSS('background-position', '50% 100%');
});

test('the Gothic window artwork loads and remains anchored after reload', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const library = await openLibrary(page);
  const card = library.getByRole('button', { name: /Gothic Rose Window/ });
  await card.scrollIntoViewIfNeeded();
  const image = card.locator('img');
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
  await card.click();
  await expect(library).toBeHidden();
  await expect.poll(() => page.evaluate(() => {
    const draft = JSON.parse(localStorage.getItem('inkpoem.editor-state.v1') || 'null');
    return [draft?.background?.backgroundImage, draft?.background?.backgroundPosition];
  })).toEqual(['/template-backgrounds/gothic-rose-window.webp', 'center top']);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-export-layer="background"]').first()).toHaveCSS('background-position', '50% 0%');
});

test('the Bethlehem artwork preserves existing typography and survives reload', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const library = await openLibrary(page);
  const card = library.getByRole('button', { name: /Star of Bethlehem/ });
  await card.scrollIntoViewIfNeeded();
  const image = card.locator('img');
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
  await card.click();
  await expect(library).toBeHidden();
  await expect.poll(() => page.evaluate(() => {
    const draft = JSON.parse(localStorage.getItem('inkpoem.editor-state.v1') || 'null');
    return [draft?.background?.backgroundImage, draft?.typography?.textColor, draft?.typography?.writingMode];
  })).toEqual(['/template-backgrounds/bethlehem-star.webp', '#1e293b', 'horizontal-tb']);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-export-layer="background"]').first()).toHaveCSS('background-position', '50% 50%');
});

test('a thumbnail that fails to load falls back to the template background', async ({ page }) => {
  // After a deploy, a missing hashed file is answered with index.html.
  await page.route('**/template-previews/song-floral.*.webp', async (route) => {
    await route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>InkPoem</title>' });
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const library = await openLibrary(page);
  const card = library.getByRole('button', { name: /Song Floral/ });
  await card.scrollIntoViewIfNeeded();
  const artwork = card.getByTestId('template-gallery-artwork');
  await expect(artwork.locator('img[src*="/template-previews/song-floral."]')).toHaveCount(0);
  await expect(artwork.locator('[style*="/template-backgrounds/song-floral.webp"]')).toHaveCount(1);
});
