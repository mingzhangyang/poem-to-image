import { expect, test } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.route('**/api/billing/packages', route => route.fulfill({
    contentType: 'application/json', body: '{"packages":[]}',
  }));
});

test('poem editor fields and primary action share shape and visible keyboard focus', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, 'Content');
  await page.getByRole('button', { name: 'Open Editor' }).click();
  const dialog = page.getByRole('dialog', { name: 'Poem Editor' });
  const field = dialog.getByRole('textbox', { name: 'Title', exact: true });
  const done = dialog.getByRole('button', { name: 'Done', exact: true });
  await expect(field).toHaveCSS('border-top-left-radius', '10px');
  await expect(done).toHaveCSS('border-top-left-radius', '10px');
  await page.mouse.move(0, 0);
  await expect(done).toHaveCSS('background-color', 'rgb(12, 114, 107)');
  await field.fill('A unified ink');
  // Focus the text input; keyboard input and accessible names remain native.
  await field.focus();
  await page.keyboard.press('End');
  await expect(field).toHaveCSS('outline-style', 'solid');
  await expect(field).toHaveCSS('outline-width', '2px');
  await done.click();
  await expect(dialog).toBeHidden();
});

test('native typography range remains keyboard-operable and scopes share selection styles', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, 'Typography');
  const scopes = page.getByRole('group', { name: 'Typography', exact: true });
  const title = scopes.getByRole('button', { name: 'Title', exact: true });
  await title.click();
  await expect(title).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(0, 0);
  await expect(title).toHaveCSS('background-color', 'rgb(12, 114, 107)');
  await expect(title).toHaveCSS('border-top-left-radius', '8px');
  await scopes.locator('button').first().click();
  const size = page.getByRole('slider', { name: 'Base Font Size', exact: true });
  await expect(size).toHaveCSS('accent-color', 'rgb(12, 114, 107)');
  await size.focus();
  await size.press('Home');
  await expect(size).toHaveValue('12');
  await size.press('ArrowRight');
  await expect(size).toHaveValue('13');
  await expect(size).toHaveCSS('outline-width', '2px');
  await page.emulateMedia({ forcedColors: 'active' });
  await title.click();
  await expect(title).toHaveAttribute('aria-pressed', 'true');
  await expect(title).toHaveCSS('forced-color-adjust', 'none');
});

test('background type choices preserve pressed semantics and shared selected color', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, 'Background');
  const solid = page.getByRole('button', { name: 'Solid', exact: true });
  const gradient = page.getByRole('button', { name: 'Gradient', exact: true });
  await solid.click();
  await expect(solid).toHaveAttribute('aria-pressed', 'true');
  await expect(solid).toHaveCSS('border-top-left-radius', '10px');
  // Desktop hover intentionally darkens the active control; move away first.
  await page.mouse.move(0, 0);
  await expect(solid).toHaveCSS('background-color', 'rgb(12, 114, 107)');
  await gradient.click();
  await expect(solid).toHaveAttribute('aria-pressed', 'false');
  await expect(gradient).toHaveAttribute('aria-pressed', 'true');
});
