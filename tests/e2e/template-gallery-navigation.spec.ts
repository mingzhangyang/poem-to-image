import { expect, test, type Page } from '@playwright/test';
import { editorTemplates } from '../../src/templates';
import { groupGalleryTemplates, uniqueBackgroundTemplates } from '../../src/templates/gallery';
import { openPanel } from './helpers/sidebarNavigation';

const backgrounds = uniqueBackgroundTemplates(editorTemplates);
const allCount = backgrounds.length;
const categoryCounts = new Map(groupGalleryTemplates(backgrounds).map((group) => [group.key, group.items.length]));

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
  });
});

test('compact recommendations include four featured templates and keep the selected template first', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.locator('#mobile-dock').getByRole('button', { name: 'Style', exact: true }).waitFor();
  }
  await openPanel(page, 'Templates');
  const panel = page.getByRole('region', { name: 'Built-in backgrounds', exact: true });
  const cards = panel.getByTestId('compact-template-grid').locator('button[aria-pressed]');
  await expect(cards).toHaveCount(4);
  await expect(cards.nth(0)).toContainText('Song Floral');
  await expect(cards.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(cards.nth(1)).toContainText('Graceful Whitespace');
  await expect(cards.nth(2)).toContainText('Modern Minimal');
  await expect(cards.nth(3)).toContainText('Illuminated Manuscript');

  await cards.nth(2).click();
  await expect(cards.nth(0)).toContainText('Modern Minimal');
  await expect(cards.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(cards.nth(1)).toContainText('Song Floral');
  await expect(cards.nth(2)).toContainText('Graceful Whitespace');
  await expect(cards.nth(3)).toContainText('Illuminated Manuscript');

  await panel.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
  await page.getByRole('dialog', { name: 'Built-in backgrounds' }).getByRole('button', { name: /Bluebird Manuscript/ }).click();
  await expect(cards.nth(0)).toContainText('Bluebird Manuscript');
  await expect(cards.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(cards.nth(1)).toContainText('Song Floral');
  await expect(cards.nth(2)).toContainText('Graceful Whitespace');
  await expect(cards.nth(3)).toContainText('Modern Minimal');
});

test('categories and search narrow the gallery and selecting a template still applies it', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  let library = await openLibrary(page);
  const filters = library.getByRole('group', { name: 'Background categories' });
  await expect(filters.getByRole('button', { name: `All ${allCount}` })).toHaveAttribute('aria-pressed', 'true');
  const categoryHeadings = library.locator('h3');
  await expect(categoryHeadings.first()).toHaveText('Chinese Landscapes');
  await expect(categoryHeadings.nth(1)).toHaveText('Flowers & Birds');
  await expect(categoryHeadings.last()).toHaveText('Minimal');

  const gracefulCard = library.getByRole('button', { name: /Graceful Whitespace/ });
  await expect(gracefulCard.getByTestId('template-gallery-label')).toHaveText('Graceful Whitespace');
  await expect(gracefulCard.getByTestId('graceful-gallery-artwork').locator('> div').first()).toHaveCSS('border-top-width', '1px');

  await expect(filters.getByRole('button', { name: /Premium Postcards/ })).toHaveCount(0);
  await filters.getByRole('button', { name: `Postcards ${categoryCounts.get('templateCategoryPostcards')}` }).click();
  await expect(library.getByRole('status')).toHaveText('Results: 7');
  await expect(library.getByRole('button', { name: /Poetry Postcard/ })).toHaveCount(1);
  await expect(library.getByRole('button', { name: /European Travel Postcard/ })).toHaveCount(1);
  await filters.getByRole('button', { name: `Chinese Landscapes ${categoryCounts.get('templateCategoryChineseScenes')}` }).click();
  await expect(library.getByRole('status')).toHaveText(`Results: ${categoryCounts.get('templateCategoryChineseScenes')}`);
  await expect(library.getByRole('button', { name: /Lone Fisherman/ })).toHaveCount(1);
  await expect(library.getByRole('button', { name: /Bluebird Manuscript/ })).toHaveCount(0);

  await filters.getByRole('button', { name: `Manuscripts & Art ${categoryCounts.get('templateCategoryManuscripts')}` }).click();
  const search = library.getByRole('searchbox', { name: 'Search backgrounds' });
  await search.fill('blue butterfly');
  await expect(library.getByRole('status')).toContainText('Results:');
  await expect(library.getByRole('button', { name: /Blue Butterfly Manuscript/ })).toHaveCount(1);
  await expect(library.getByRole('button', { name: /Bluebird Manuscript/ })).toHaveCount(0);
  await search.fill('not-a-real-template');
  await expect(library.getByText('No backgrounds found. Try another category or search.')).toBeVisible();
  await search.fill('bluebird');
  await library.getByRole('button', { name: /Bluebird Manuscript/ }).click();
  await expect(library).toBeHidden();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('poem-to-image.active-template'))).toBe(null);

  library = await openLibrary(page);
  await expect(library.getByRole('searchbox', { name: 'Search backgrounds' })).toHaveValue('');
  await expect(library.getByRole('group', { name: 'Background categories' }).getByRole('button', { name: `All ${allCount}` })).toHaveAttribute('aria-pressed', 'true');
  await expect(library.getByRole('button', { name: /Bluebird Manuscript/ })).toHaveAttribute('aria-pressed', 'true');
  const selectedArtwork = library.getByRole('button', { name: /Bluebird Manuscript/ }).getByTestId('template-gallery-artwork');
  await expect(selectedArtwork.locator('span')).toHaveCount(1);
  await expect(selectedArtwork.locator('span')).toHaveText('Selected');
});

test('template cards use multiple columns at mobile and desktop widths', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const library = await openLibrary(page);
  const first = library.getByRole('button', { name: /Blue-Green Mountains/ });
  const second = library.getByRole('button', { name: /Lone Fisherman/ });
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  // The library animates into place; retry until both cards have settled in a row.
  await expect.poll(async () => {
    const [firstBox, secondBox] = await Promise.all([first.boundingBox(), second.boundingBox()]);
    return !!firstBox && !!secondBox
      && Math.abs(firstBox.y - secondBox.y) < 2
      && secondBox.x > firstBox.x + firstBox.width - 2;
  }).toBe(true);
});
