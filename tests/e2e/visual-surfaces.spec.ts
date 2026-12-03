import { expect, test } from '@playwright/test';
import { isDesktopLayout, openPanel } from './helpers/sidebarNavigation';

const paper = 'rgb(255, 253, 248)';
const brand = 'rgb(12, 114, 107)';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.route('**/api/billing/packages', route => route.fulfill({
    contentType: 'application/json', body: '{"packages":[]}',
  }));
});

test('editor chrome uses quiet opaque surfaces without changing navigation', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const stage = page.locator('.app-stage');
  await expect(stage).toHaveCSS('background-color', 'rgb(239, 238, 233)');
  await expect(stage).toHaveCSS('background-image', 'none');
  const toolbar = page.locator('.app-floating-surface').first();
  await expect(toolbar).toHaveCSS('background-color', paper);
  await expect(toolbar).toHaveCSS('backdrop-filter', 'none');
  if (isDesktopLayout(page)) {
    await openPanel(page, 'Content');
    const selected = page.getByRole('tab', { name: 'Content', exact: true });
    await expect(selected).toHaveAttribute('aria-selected', 'true');
    await expect(selected).toHaveCSS('background-color', brand);
    await expect(selected).toHaveCSS('box-shadow', 'none');
    await expect(page.locator('.app-control-section:visible').first()).toHaveCSS('border-top-width', '0px');
  } else {
    const dock = page.locator('#mobile-dock');
    await expect(dock).toHaveCSS('border-top-left-radius', '16px');
    await expect(dock).toHaveCSS('background-color', paper);
    await expect(dock).toHaveCSS('backdrop-filter', 'none');
    await openPanel(page, 'Content');
    const drawer = page.locator('#mobile-controls-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveCSS('border-top-left-radius', '20px');
    await expect(page.locator('.app-control-section:visible').first()).toHaveCSS('border-top-left-radius', '12px');
  }
  await page.getByRole('button', { name: 'Open Editor' }).click();
  const editor = page.getByRole('dialog', { name: 'Poem Editor' });
  await expect(editor).toBeVisible();
  await expect(editor).toHaveCSS('background-color', paper);
  await expect(editor).toHaveCSS('background-image', 'none');
  await expect(editor).toHaveCSS('box-shadow', 'none');
  await expect(editor.getByRole('textbox', { name: 'Body' })).toBeEditable();
  await editor.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(editor).toBeHidden();
});

test('desktop export dialog shares the floating surface and restores focus', async ({ page }) => {
  test.skip(!isDesktopLayout(page), 'Desktop export dialog; mobile uses the drawer');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const trigger = page.getByRole('button', { name: 'Export & Share', exact: true });
  await trigger.focus();
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Export & Share' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveCSS('border-top-left-radius', '20px');
  await expect(dialog).toHaveCSS('background-color', paper);
  await expect(dialog).toHaveCSS('background-image', 'none');
  await expect(dialog).toHaveCSS('backdrop-filter', 'none');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});
