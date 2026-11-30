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
  await expect(page.getByRole('group', { name: '中国印章样式库' })).toBeAttached();
});
