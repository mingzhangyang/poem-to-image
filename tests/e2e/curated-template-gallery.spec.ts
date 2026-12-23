import { expect, test } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/billing/packages', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ packages: [] }) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
});

test('featured background gallery shows no sample poetry or fonts and excludes legacy entries', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  // Opening the material gallery must not request fonts used by old template samples.
  const sampleFontStylesheet = page.locator('link[data-editor-font="Cormorant Garamond"]');
  await expect(sampleFontStylesheet).toHaveCount(0);
  await openPanel(page, 'Templates');
  await page.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
  const library = page.getByRole('dialog', { name: 'Built-in backgrounds' });
  await expect(sampleFontStylesheet).toHaveCount(0);
  await expect(library).toBeVisible();
  await expect(library.getByRole('button', { name: /Bamboo Scroll/ })).toHaveCount(0);
  await expect(library.getByRole('button', { name: /Cyan Magenta Blocks/ })).toHaveCount(0);
  await expect(library.getByRole('button', { name: /Ink Pine Mist/ })).toHaveCount(0);
  await expect(library.getByRole('button', { name: /Parchment Scroll/ })).toHaveCount(0);
  await expect(library.getByRole('button', { name: /Mountain Mist Photo/ })).toHaveCount(0);
  const song = library.getByRole('button', { name: /Song Floral/ });
  await expect(song).toBeVisible();
  await expect(song).toHaveAttribute('title', 'Song Floral');
  await expect(song).toHaveAttribute('aria-pressed', 'true');
  await expect(song.getByTestId('template-gallery-label')).toHaveText('Song Floral');
  await expect(song.getByTestId('template-gallery-artwork').locator('span')).toHaveText('Selected');
  const mountains = library.getByRole('button', { name: /Blue-Green Mountains/ });
  await expect(mountains).toBeVisible();
  await expect(mountains.getByTestId('template-gallery-label')).toHaveText('Blue-Green Mountains');
  await expect(mountains.getByTestId('template-gallery-artwork').locator('span')).toHaveCount(0);
  const sample = song.getByTestId('template-preview-sample');
  await expect(sample).toHaveCount(0);
  await expect(library.getByTestId('template-preview-signature')).toHaveCount(0);
  await expect(library.getByTestId('template-preview-stamp')).toHaveCount(0);
});

test('a removed legacy selection marker does not promote an unfeatured background', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.active-template', 'bamboo-scroll');
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, 'Templates');
  const legacy = page.getByRole('button', { name: /^Bamboo Scroll/ });
  await expect(legacy).toHaveCount(0);

  await page.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
  const library = page.getByRole('dialog', { name: 'Built-in backgrounds' });
  await expect(library.getByRole('button', { name: /Bamboo Scroll/ })).toHaveCount(0);
});
