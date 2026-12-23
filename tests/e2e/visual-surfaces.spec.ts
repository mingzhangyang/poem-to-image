import { expect, test } from '@playwright/test';
import { isDesktopLayout, openPanel, openPoemEditor } from './helpers/sidebarNavigation';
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
    await openPanel(page, 'Style');
    const drawer = page.locator('#mobile-controls-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveCSS('border-top-left-radius', '20px');
    await expect(page.locator('.app-control-section:visible').first()).toHaveCSS('border-top-left-radius', '12px');
  }
  await openPoemEditor(page);
  const editor = page.getByRole('dialog', { name: 'Poem Editor' });
  await expect(editor).toBeVisible();
  await expect(editor).toHaveCSS('background-color', paper);
  await expect(editor).toHaveCSS('background-image', 'none');
  await expect(editor).toHaveCSS('box-shadow', 'none');
  await expect(editor.getByRole('textbox', { name: 'Body' })).toBeEditable();
  const doneButton = editor.getByRole('button', { name: 'Done', exact: true });
  if (!isDesktopLayout(page)) {
    const notesBox = await editor.getByRole('textbox', { name: 'Notes' }).boundingBox();
    const footerBox = await doneButton.locator('xpath=..').boundingBox();
    expect(notesBox && footerBox).toBeTruthy();
    // On mobile phones, the Notes field should remain fully above the Done footer bar without scrolling.
    expect(notesBox!.y + notesBox!.height).toBeLessThanOrEqual(footerBox!.y);
  }
  await doneButton.click();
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
    // Measure once the toast's entry animation has settled.
    await expect.poll(async () => {
      const [toastNow, dockBox] = await Promise.all([toast.boundingBox(), page.locator('#mobile-dock').boundingBox()]);
      return toastNow && dockBox ? toastNow.y + toastNow.height - dockBox.y : Number.POSITIVE_INFINITY;
    }).toBeLessThanOrEqual(0);
  }
  await toast.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(toast).toBeHidden();
});

test('toast fallback live region stays mounted and announces visible text when ariaNotify is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Document.prototype, 'ariaNotify', {
      value: undefined,
      configurable: true,
      writable: true,
    });
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });

  const liveRoot = page.locator('[data-toast-live-region]');
  const assertive = liveRoot.locator('[aria-live="assertive"]');
  const polite = liveRoot.locator('[aria-live="polite"]');
  // Both live containers must exist in the rendered DOM before any toast fires (never display:none).
  await expect(liveRoot).toHaveCount(1);
  await expect(assertive).toHaveCSS('display', 'block');
  await expect(polite).toHaveCSS('display', 'block');
  await expect(assertive).toHaveText('');

  if (isDesktopLayout(page)) {
    await page.locator('.work-action-save').click();
  } else {
    await page.locator('#mobile-work-trigger').click();
    await page.locator('.work-mobile-save').click();
  }

  const toast = page.getByRole('alert');
  await expect(toast).toBeVisible();
  await expect(toast).toHaveAttribute('aria-live', 'off');
  const expectedMessage = (await toast.locator('span').first().textContent())?.trim() ?? '';
  expect(expectedMessage.length).toBeGreaterThan(0);
  // Only the toast's message text should be announced, not the Dismiss button label.
  await expect(assertive).toHaveText(expectedMessage);
  await expect(liveRoot).toContainText('Notifications');

  await toast.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(toast).toBeHidden();
  await expect(assertive).toHaveText('');
  await expect(liveRoot).not.toContainText('Notifications');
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

test('text box resize handles stay touch-sized across canvas scales and mobile Works prioritizes image export', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const poemBox = page.locator('[data-artwork-canvas] [aria-label="Body"][tabindex="0"]').first();
  await poemBox.focus();
  const leftHandle = page.getByTestId('poem-resize-left');
  const rightHandle = page.getByTestId('poem-resize-right');
  const topHandle = page.getByTestId('poem-resize-top');
  const bottomHandle = page.getByTestId('poem-resize-bottom');
  await expect(leftHandle).toBeVisible();
  await expect(rightHandle).toBeVisible();
  await expect(topHandle).toBeVisible();
  await expect(bottomHandle).toBeVisible();
  const [leftBox, rightBox, topBox, bottomBox] = await Promise.all([
    leftHandle.boundingBox(),
    rightHandle.boundingBox(),
    topHandle.boundingBox(),
    bottomHandle.boundingBox(),
  ]);
  expect(leftBox && rightBox && topBox && bottomBox).toBeTruthy();
  const minShortAxis = isDesktopLayout(page) ? 30 : 40;
  expect(leftBox!.width).toBeGreaterThanOrEqual(minShortAxis);
  expect(leftBox!.height).toBeGreaterThanOrEqual(42);
  expect(rightBox!.width).toBeGreaterThanOrEqual(minShortAxis);
  expect(rightBox!.height).toBeGreaterThanOrEqual(42);
  expect(topBox!.width).toBeGreaterThanOrEqual(42);
  expect(topBox!.height).toBeGreaterThanOrEqual(minShortAxis);
  expect(bottomBox!.width).toBeGreaterThanOrEqual(42);
  expect(bottomBox!.height).toBeGreaterThanOrEqual(minShortAxis);

  if (!isDesktopLayout(page)) {
    await page.locator('#mobile-work-trigger').click();
    const drawer = page.locator('#mobile-controls-drawer');
    const saveImage = drawer.getByRole('button', { name: 'Save Image', exact: true });
    const cloudHeading = drawer.locator('#current-work-heading');
    const cloudSave = drawer.locator('.work-mobile-save');
    await expect(saveImage).toHaveCSS('background-color', brand);
    await expect(cloudHeading).toContainText('Cloud work');
    await expect(cloudSave).toHaveCSS('background-color', paper);
    const saveImageBox = await saveImage.boundingBox();
    const cloudHeadingBox = await cloudHeading.boundingBox();
    expect(saveImageBox && cloudHeadingBox).toBeTruthy();
    expect(saveImageBox!.y).toBeLessThan(cloudHeadingBox!.y);
  }
});
