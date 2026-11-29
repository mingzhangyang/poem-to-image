import { expect, test } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';

test('image adjustments are shared between Style tabs without changing the artwork', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.goto('/');
  await openPanel(page, 'Templates');
  await page.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
  await page.getByRole('dialog', { name: 'Built-in backgrounds' }).getByRole('button', { name: /Bluebird Manuscript/ }).click();
  const adjustments = page.getByTestId('background-adjustments').filter({ visible: true });
  await expect(adjustments).toHaveCount(1);
  await adjustments.getByRole('button', { name: 'Fit', exact: true }).click();
  await adjustments.getByLabel('Image position').selectOption('left top');
  const toggle = adjustments.getByRole('button', { name: /Brightness.*Blur/ });
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  await adjustments.getByRole('slider', { name: 'Brightness' }).fill('80');
  await adjustments.getByRole('slider', { name: 'Blur' }).fill('3');
  await page.getByRole('tab', { name: 'Custom background', exact: true }).click();
  await expect(adjustments).toHaveCount(1);
  await expect(adjustments.getByRole('button', { name: 'Fit', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(adjustments.getByLabel('Image position')).toHaveValue('left top');
  await expect(adjustments.getByRole('slider', { name: 'Brightness' })).toHaveValue('80');
  await expect(adjustments.getByRole('slider', { name: 'Blur' })).toHaveValue('3');
  await page.getByRole('tab', { name: 'Built-in backgrounds', exact: true }).click();
  await expect(page.getByRole('button', { name: /Bluebird Manuscript/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(adjustments.getByLabel('Image position')).toHaveValue('left top');
  await page.getByRole('tab', { name: 'Custom background', exact: true }).click();
  await page.getByRole('button', { name: 'Transparent', exact: true }).click();
  await expect(adjustments).toHaveCount(0);
});
