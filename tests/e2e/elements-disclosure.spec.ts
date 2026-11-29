import { expect, test } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.route('**/api/billing/packages', route => route.fulfill({ json: { packages: [] } }));
  await page.goto('/');
  await openPanel(page, 'Decor');
});

test('selecting and duplicating placed ornaments keeps the asset library collapsed', async ({ page }) => {
  const library = page.getByRole('region', { name: 'Asset library' });
  const placed = page.getByRole('region', { name: 'Added elements' });
  const gallery = library.getByRole('button', { name: /^Ornaments/ });
  const picker = placed.getByRole('combobox', { name: 'Placed ornaments' });
  const rotation = placed.getByRole('slider', { name: 'Rotation', exact: true });
  const options = picker.locator('option');

  await gallery.click();
  const flower = library.getByRole('button', { name: 'Chrysanthemum', exact: true });
  await flower.click();
  await rotation.fill('15');
  await flower.click();
  await expect(options).toHaveCount(2);
  const firstId = await options.first().getAttribute('value');
  const secondId = await options.last().getAttribute('value');
  await expect(picker).toHaveValue(secondId!);
  await gallery.click();
  await expect(gallery).toHaveAttribute('aria-expanded', 'false');

  await picker.selectOption({ index: 0 });
  await expect(picker).toHaveValue(firstId!);
  await expect(gallery).toHaveAttribute('aria-expanded', 'false');
  await expect(rotation).toHaveValue('15');
  await rotation.fill('25');
  await placed.getByRole('button', { name: 'Duplicate', exact: true }).click();
  await expect(options).toHaveCount(3);
  await expect(picker).toHaveValue((await options.last().getAttribute('value'))!);
  await expect(gallery).toHaveAttribute('aria-expanded', 'false');
  await expect(rotation).toHaveValue('25');
  await rotation.fill('35');
  await expect(rotation).toHaveValue('35');
  await picker.selectOption({ index: 0 });
  await expect(rotation).toHaveValue('25');
  await expect(gallery).toHaveAttribute('aria-expanded', 'false');
});

test('seal visibility toggle retains collapsed fine-tuning and seal values', async ({ page }) => {
  const actions = page.getByRole('group', { name: 'Add elements' });
  const placed = page.getByRole('region', { name: 'Added elements' });
  const toggle = actions.getByRole('checkbox', { name: 'Show Stamp' });
  const advanced = placed.getByRole('button', { name: 'Fine-tune seal settings' });
  const size = placed.getByRole('slider', { name: 'Stamp Size' });
  const rotation = placed.getByRole('slider', { name: 'Stamp Rotation' });
  const opacity = placed.getByRole('slider', { name: 'Stamp Opacity' });

  await toggle.check();
  await expect(advanced).toHaveAttribute('aria-expanded', 'true');
  await size.fill('123');
  await rotation.fill('17');
  await opacity.fill('73');
  await advanced.click();
  await expect(advanced).toHaveAttribute('aria-expanded', 'false');
  await expect(rotation).toHaveCount(0);
  await toggle.uncheck();
  await expect(advanced).toHaveCount(0);
  await expect(placed.getByText('No elements yet')).toBeVisible();

  await toggle.check();
  await expect(advanced).toHaveAttribute('aria-expanded', 'false');
  await expect(size).toHaveValue('123');
  await expect(rotation).toHaveCount(0);
  await expect(opacity).toHaveCount(0);
  await advanced.click();
  await expect(rotation).toHaveValue('17');
  await expect(opacity).toHaveValue('73');
});
