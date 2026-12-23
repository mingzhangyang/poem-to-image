import { expect, test } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';

test.beforeEach(async ({ page }, testInfo) => {
  await page.addInitScript((language) => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', language);
  }, testInfo.title.includes('印章') ? 'zh-CN' : 'en');
  await page.route('**/api/billing/packages', route => route.fulfill({ contentType: 'application/json', body: '{"packages":[]}' }));
});

test('canvas keyboard selection reveals the matching editor without stealing focus', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop reveals the panel immediately');
  await page.goto('/');
  await openPanel(page, 'Decor');
  const actions = page.getByRole('group', { name: 'Add elements' });
  await actions.getByRole('button', { name: 'Add Text Box' }).click();
  await actions.getByRole('button', { name: 'Add Text Box' }).click();
  await actions.getByRole('button', { name: 'Signature' }).click();
  await actions.getByLabel('Upload Logo').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aXkAAAAASUVORK5CYII=', 'base64') });
  const canvas = page.locator('[data-artwork-canvas]');
  const cases = [
    ['Custom text element', 'text'], ['Signature element', 'signature'],
    ['Logo element', 'logo'],
  ];
  for (const [label, kind] of cases) {
    await openPanel(page, 'Content');
    const element = canvas.locator(`[tabindex="0"][aria-label="${label}"]`).last();
    await element.focus();
    await expect(element).toBeFocused();
    await expect(page.getByRole('tab', { name: 'Elements', exact: true })).toHaveAttribute('aria-selected', 'true');
    const target = page.locator(`#desktop-controls-panel [data-element-kind="${kind}"]`).last();
    await expect(target).toBeInViewport();
    const scroller = target.locator('xpath=ancestor::*[contains(@class,"app-sidebar-scrollbar")][1]');
    await expect.poll(async () => target.evaluate((el, scroll) => {
      const rect = el.getBoundingClientRect(); const bounds = (scroll as HTMLElement).getBoundingClientRect();
      return rect.top >= bounds.top && rect.top < bounds.bottom;
    }, await scroller.elementHandle())).toBe(true);
  }
});

test('mobile selection leaves the drawer closed until editing is requested', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Mobile provides an explicit edit action');
  await page.goto('/');
  await openPanel(page, 'Decor');
  await page.getByRole('button', { name: 'Add Text Box' }).click();
  const drawer = page.locator('#mobile-controls-drawer');
  await drawer.getByRole('button', { name: 'Close controls' }).click();
  const text = page.locator('[data-artwork-canvas] [aria-label="Custom text element"]').last();
  await text.tap();
  await expect(drawer).toBeHidden();
  await page.getByRole('button', { name: 'Edit selected element' }).click();
  await expect(drawer).toBeVisible();
  await expect(drawer.locator('[data-element-kind="text"]').last()).toBeInViewport();
  await drawer.getByRole('button', { name: 'Close controls' }).click();
  await expect(drawer).toBeHidden();
});


test('印章 selection reveals its professional controls', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop reveals the panel immediately');
  await page.goto('/');
  await openPanel(page, '装饰');
  await page.getByRole('checkbox', { name: '显示印章' }).check();
  await openPanel(page, '内容');
  const stamp = page.locator('[data-artwork-canvas] [aria-label="印章元素"]');
  await stamp.focus();
  await expect(stamp).toBeFocused();
  await expect(page.getByRole('tab', { name: '元素', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#desktop-controls-panel [data-element-kind="stamp"]')).toBeInViewport();
  await expect(page.getByRole('button', { name: /^中国印章样式库/ })).toBeAttached();
});

test('cross-type selection, ornament resize and blank canvas stay in sync', async ({ page, isMobile }) => {
  await page.goto('/');
  await openPanel(page, 'Decor');
  await page.getByRole('button', { name: 'Add Text Box' }).click();
  const drawer = page.locator('#mobile-controls-drawer');
  if (isMobile) await drawer.getByRole('button', { name: 'Close controls' }).click();
  const canvas = page.locator('[data-artwork-canvas]');
  const text = canvas.locator('[aria-label="Custom text element"]').last();
  await text.focus();
  await expect(text.locator('[style*="ew-resize"]')).toHaveCount(2);

  await openPanel(page, 'Decor');
  const library = page.getByRole('region', { name: 'Asset library' });
  await library.getByRole('button', { name: /^Ornaments/ }).click();
  await library.getByRole('button', { name: 'Chrysanthemum', exact: true }).click();
  await expect(text.locator('[style*="ew-resize"]')).toHaveCount(0);
  if (isMobile) await drawer.getByRole('button', { name: 'Close controls' }).click();
  const ornament = canvas.locator('[aria-label="Chrysanthemum"][tabindex="0"]');
  const handle = ornament.getByRole('button', { name: 'Size' });
  await expect(handle).toHaveClass(/opacity-100/);
  if (isMobile) await handle.tap();
  else {
    const box = await handle.boundingBox();
    if (!box) throw new Error('Resize handle is not visible');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 10, box.y + box.height / 2 + 10);
    await page.mouse.up();
  }
  if (isMobile) {
    await expect(drawer).toBeHidden();
    await page.getByRole('button', { name: 'Edit selected element' }).click();
    await expect(drawer.getByRole('combobox', { name: 'Placed ornaments' })).toBeVisible();
    await drawer.getByRole('button', { name: 'Close controls' }).click();
  }
  const findBlank = () => canvas.evaluate(element => {
    const rect = element.getBoundingClientRect();
    for (let y = Math.max(rect.top + 12, 90); y < Math.min(rect.bottom - 12, innerHeight - 120); y += 12) {
      for (let x = Math.max(rect.left + 12, 12); x < Math.min(rect.right - 12, innerWidth - 12); x += 12) {
        const target = document.elementFromPoint(x, y);
        if (target && element.contains(target) && !target.closest('[tabindex], button, input')) return { x, y };
      }
    }
    return null;
  });
  await expect.poll(findBlank).not.toBeNull();
  const blank = await findBlank();
  if (!blank) throw new Error('No exposed blank area on the canvas');
  await page.mouse.click(blank.x, blank.y);
  await expect(handle).toHaveClass(/pointer-events-none opacity-0/);
  if (isMobile) await expect(page.getByRole('button', { name: 'Edit selected element' })).toHaveCount(0);
  await text.focus();
  const textHandles = text.locator('[style*="ew-resize"]');
  await expect(textHandles).toHaveCount(2);
  if (isMobile) {
    await textHandles.first().tap();
    await page.getByRole('button', { name: 'Edit selected element' }).click();
    await expect(drawer.locator('[data-element-kind="text"]').last()).toBeVisible();
    await drawer.getByRole('button', { name: 'Close controls' }).click();
  } else {
    await textHandles.first().dblclick();
    await expect(textHandles).toHaveCount(2);
  }
  await canvas.locator('[aria-label="Body"][tabindex="0"]').focus();
  await expect(text.locator('[style*="ew-resize"]')).toHaveCount(0);
  if (isMobile) await expect(page.getByRole('button', { name: 'Edit selected element' })).toHaveCount(0);
});

test('deleting a selected ornament clears the mobile edit action through undo', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'The explicit edit action is mobile only');
  await page.goto('/');
  await openPanel(page, 'Decor');
  const library = page.getByRole('region', { name: 'Asset library' });
  await library.getByRole('button', { name: /^Ornaments/ }).click();
  await library.getByRole('button', { name: 'Chrysanthemum', exact: true }).click();
  const drawer = page.locator('#mobile-controls-drawer');
  await drawer.locator('[data-element-kind="ornament"]').getByRole('button', { name: 'Delete', exact: true }).click();
  await drawer.getByRole('button', { name: 'Close controls' }).click();
  await expect(page.getByRole('button', { name: 'Edit selected element' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('[data-artwork-canvas] [aria-label="Chrysanthemum"][tabindex="0"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit selected element' })).toHaveCount(0);
});
