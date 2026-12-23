import { expect, test, type Locator } from '@playwright/test';
import { isDesktopLayout, openPanel, openPoemEditor, panelSummary } from './helpers/sidebarNavigation';

/**
 * The element's laid-out border-box height in CSS pixels. On mobile the
 * controls drawer is still sliding in (a fractional translateY) right after it
 * opens, and a bounding box measured through that transform can come back a
 * float rounding step short (43.9999 for a 44px button). The computed height
 * ignores ancestor transforms, so it checks the real tap-target size without
 * depending on animation timing.
 */
function layoutHeight(locator: Locator): Promise<number> {
  return locator.evaluate((element) => Number.parseFloat(getComputedStyle(element).height));
}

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
  await openPoemEditor(page);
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

test('typography writing modes, style panel, and AI panel stay clear and compact', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, 'Typography');
  await expect(panelSummary(page, 'Typography')).toContainText('Playfair Display');
  await expect(panelSummary(page, 'Typography')).not.toContainText('"');
  const horizontal = page.getByRole('button', { name: 'Horizontal', exact: true });
  const vertical = page.getByRole('button', { name: 'Vertical', exact: true });
  await expect(horizontal).toHaveText('Horizontal');
  await expect(vertical).toHaveText('Vertical');
  expect(await layoutHeight(horizontal)).toBeGreaterThanOrEqual(44);
  expect(await layoutHeight(vertical)).toBeGreaterThanOrEqual(44);

  if (isDesktopLayout(page)) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openPanel(page, 'Templates');
    const templatesRegion = page.getByRole('region', { name: 'Built-in backgrounds', exact: true });
    await expect(templatesRegion.getByText('Image BG')).toHaveCount(0);

    await openPanel(page, 'Background');
    await page.getByRole('button', { name: 'AI', exact: true }).click();
    const gemini = page.getByRole('button', { name: /^Gemini\b/ });
    const openai = page.getByRole('button', { name: /^OpenAI\b/ });
    const [geminiBox, openaiBox] = await Promise.all([gemini.boundingBox(), openai.boundingBox()]);
    expect(geminiBox && openaiBox).toBeTruthy();
    expect(Math.abs(geminiBox!.y - openaiBox!.y)).toBeLessThan(2);
    const generate = page.getByRole('button', { name: /Generate AI Background/ });
    const generateBox = await generate.boundingBox();
    expect(generateBox).not.toBeNull();
    expect(generateBox!.y + generateBox!.height).toBeLessThanOrEqual(900);
  }
});
