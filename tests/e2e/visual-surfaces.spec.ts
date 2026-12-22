import { expect, test } from '@playwright/test';
import { isDesktopLayout, openPanel } from './helpers/sidebarNavigation';
import { readDraft } from './helpers/readDraft';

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

  // Clicking the dimmed scrim outside the export dialog also closes it.
  await trigger.click();
  await expect(dialog).toBeVisible();
  await page.mouse.click(24, 24);
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('toast notifications render at the bottom with high-contrast brand styling and clear toolbars', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  if (isDesktopLayout(page)) {
    await page.locator('.work-action-save').click();
  } else {
    await page.locator('#mobile-work-trigger').click();
    await page.locator('.work-mobile-save').click();
  }
  const toast = page.getByRole('alert');
  await expect(toast).toBeVisible();
  await expect(toast).toHaveCSS('background-color', 'rgb(143, 40, 30)');
  await expect(toast).toHaveCSS('color', 'rgb(255, 253, 248)');
  const toastBox = await toast.boundingBox();
  expect(toastBox).not.toBeNull();
  if (isDesktopLayout(page)) {
    const workBox = await page.locator('.work-actions').boundingBox();
    expect(workBox).not.toBeNull();
    expect(toastBox!.y).toBeGreaterThan(workBox!.y + workBox!.height);
  } else {
    await page.locator('#mobile-controls-drawer').getByRole('button', { name: 'Close controls' }).click();
    const dockBox = await page.locator('#mobile-dock').boundingBox();
    expect(dockBox).not.toBeNull();
    expect(toastBox!.y + toastBox!.height).toBeLessThanOrEqual(dockBox!.y);
  }
  await toast.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(toast).toBeHidden();
});

test('signature input updates live and syncs on undo, and canvas overlays keep keyboard focus outlines', async ({ page }) => {
  test.skip(!isDesktopLayout(page), 'Uses desktop rail and keyboard undo');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const poemBox = page.locator('[data-artwork-canvas] [tabindex="0"]').first();
  await poemBox.focus();
  await page.keyboard.press('ArrowRight');
  await expect(poemBox).toHaveCSS('outline-style', 'solid');
  await expect(poemBox).toHaveCSS('outline-width', '2px');

  await openPanel(page, 'Elements');
  await page.getByRole('button', { name: 'Signature', exact: true }).click();
  const input = page.getByRole('textbox', { name: 'Signature Text' });
  await expect(input).toBeVisible();
  const readSignatureText = async () => {
    const draft = await readDraft(page);
    return (draft?.scene.decorations as { signatures?: Array<{ text: string }> } | undefined)?.signatures?.[0]?.text;
  };
  await input.fill('First Signature');
  await expect(input).toBeFocused();
  // Live controlled updates commit to the document without needing blur.
  await expect.poll(readSignatureText).toBe('First Signature');
  // Wait past the 800ms history-coalescing window so the next edit is a separate undo step.
  await page.waitForTimeout(900);
  await input.fill('Second Signature');
  await expect(input).toBeFocused();
  await expect.poll(readSignatureText).toBe('Second Signature');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(input).toHaveValue('First Signature');
});
