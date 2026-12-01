import { expect, test } from '@playwright/test';

for (const signedIn of [false, true]) {
  test(`account contact remains available when ${signedIn ? 'signed in' : 'signed out'} and APIs fail`, async ({ page }) => {
    await page.addInitScript((account) => {
      localStorage.setItem('poem-to-image.language', 'zh-CN');
      if (account) {
        (window as Window & { __INKPOEM_DEV_TEST_ACCOUNT?: unknown }).__INKPOEM_DEV_TEST_ACCOUNT = {
          userId: 'user_feedback_test', token: 'feedback-test-token',
        };
      }
    }, signedIn);
    await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
    await page.goto('/account');
    const section = page.getByRole('region', { name: '帮助与反馈', exact: true });
    await expect(section).toBeVisible();
    await expect(section.getByText('通过邮件报告问题、提出功能建议或寻求帮助。')).toBeVisible();
    const email = section.getByRole('link', { name: 'contact@inkpoem.com', exact: true });
    await expect(email).toBeVisible();
    await expect(email).toHaveAttribute('href', 'mailto:contact@inkpoem.com');
  });
}

test('public contact links use the same address', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
  for (const path of ['/about', '/pricing', '/privacy']) {
    await page.goto(path);
    await expect(page.locator('a[href="mailto:contact@inkpoem.com"]')).toBeVisible();
  }
});
