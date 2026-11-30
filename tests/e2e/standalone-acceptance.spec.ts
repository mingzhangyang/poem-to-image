import { expect, test, type Locator, type Page } from '@playwright/test';

async function setInterfaceLanguage(page: Page, language: string) {
  await page.addInitScript(value => {
    localStorage.setItem('poem-to-image.language', value);
  }, language);
}

async function expectPolicyLanguage(page: Page, uiLanguage: string, policyLanguage: string) {
  await expect(page.locator('html')).toHaveAttribute('lang', uiLanguage);
  await expect(page.getByRole('main')).toHaveAttribute('lang', policyLanguage);
  const back = page.getByRole('banner').locator('.app-page-back-link');
  const footer = page.getByRole('contentinfo');
  for (const chrome of [back, footer]) {
    await expect(chrome).toBeVisible();
    await expect.poll(() => chrome.evaluate(node => node.closest('[lang]')?.getAttribute('lang'))).toBe(uiLanguage);
  }
  await expect(back).not.toHaveText('Back to Editor');
  await expect(footer).not.toContainText('All rights reserved.');
}

test('saved Chinese language applies to the policy chrome, body, About and Account', async ({ page }) => {
  await setInterfaceLanguage(page, 'zh-CN');
  await page.goto('/privacy');
  await expectPolicyLanguage(page, 'zh-CN', 'zh-CN');
  await expect(page.getByRole('heading', { name: '隐私政策', exact: true })).toBeVisible();
  await expect(page.getByRole('banner').getByRole('link', { name: '返回编辑器' })).toBeVisible();
  await page.goto('/about');
  await expect(page).toHaveTitle('关于 – InkPoem');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await page.goto('/account');
  await expect(page).toHaveTitle('账户 – InkPoem');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
});

test('English policy fallback keeps the saved Spanish language on page chrome', async ({ page }) => {
  await setInterfaceLanguage(page, 'es');
  await page.goto('/privacy');
  await expectPolicyLanguage(page, 'es', 'en');
  await expect(page.getByRole('heading', { name: 'Privacy Policy', exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveCount(8);
});

async function expectSignInGeometry(page: Page, button: Locator, compact: boolean) {
  await expect(button).toBeVisible();
  await expect(button).toHaveCSS('min-height', '44px');
  await expect(button).toHaveCSS('font-size', '14px');
  if (compact) {
    await expect.poll(() => page.evaluate(() => document.documentElement.clientWidth)).toBe(320);
  }
  await expect.poll(() => button.evaluate(node => {
    const rect = node.getBoundingClientRect();
    const parent = node.parentElement?.getBoundingClientRect();
    const main = node.closest('main')?.getBoundingClientRect();
    if (!parent || !main) return false;
    return rect.height >= 44 && rect.width > 0
      && rect.left >= parent.left - 1 && rect.right <= parent.right + 1
      && rect.top >= parent.top - 1 && rect.bottom <= parent.bottom + 1
      && rect.left >= main.left - 1 && rect.right <= main.right + 1
      && rect.left >= -1 && rect.right <= document.documentElement.clientWidth + 1;
  })).toBe(true);
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}

for (const route of ['account', 'library']) {
  test('signed-out ' + route + ' renders the actual sign-in control at both widths', async ({ page }, testInfo) => {
    await setInterfaceLanguage(page, 'zh-CN');
    await page.addInitScript(() => {
      (window as Window & { __INKPOEM_DEV_TEST_SIGNED_OUT?: boolean }).__INKPOEM_DEV_TEST_SIGNED_OUT = true;
    });
    await page.route('**/api/billing/packages', request => request.fulfill({ json: { packages: [] } }));
    await page.goto('/' + route);
    const main = page.getByRole('main');
    const button = main.getByRole('button', { name: '登录', exact: true });
    await expect(button).toHaveClass(/app-button-primary/);
    await page.evaluate(() => document.fonts.ready);
    await expectSignInGeometry(page, button, false);
    await page.screenshot({ path: testInfo.outputPath('visual-' + route + '-signed-out-zh-CN.png'), animations: 'disabled', fullPage: true });
    await page.setViewportSize({ width: 320, height: 700 });
    await expectSignInGeometry(page, button, true);
    await page.screenshot({ path: testInfo.outputPath('visual-' + route + '-signed-out-zh-CN-320.png'), animations: 'disabled', fullPage: true });
  });
}
