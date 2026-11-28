import { expect, test } from '@playwright/test';

const languages = [
  ['en', 'Every word, exactly right.'],
  ['zh-CN', '每一个字，都准确呈现。'],
  ['zh-TW', '每一個字，都準確呈現。'],
  ['ja', '一字一句を、思いどおりに。'],
  ['ko', '모든 글자를 정확하게.'],
  ['es', 'Cada palabra, exactamente como debe ser.'],
  ['fr', 'Chaque mot, exactement à sa place.'],
  ['de', 'Jedes Wort, genau richtig.'],
] as const;

for (const [language, title] of languages) {
  test(`onboarding fits without scrolling in ${language}`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium-desktop', 'The test sets its own viewports');
    await page.addInitScript((locale) => localStorage.setItem('poem-to-image.language', locale), language);
    await page.route('**/api/billing/packages', async (route) => {
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ packages: [] }) });
    });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    const dialog = page.getByRole('dialog', { name: title });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('ol li')).toHaveCount(3);
    await expect(dialog.locator('button').last()).toBeFocused();

    for (const viewport of [{ width: 320, height: 568 }, { width: 568, height: 320 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await expect.poll(() => dialog.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
      const bounds = (await dialog.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.y).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);
    }

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('poem-to-image.onboarding-dismissed'))).toBe('true');
  });
}

test('onboarding closes when the backdrop is clicked', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'One backdrop check is sufficient');
  await page.goto('/');
  const dialog = page.locator('dialog[aria-labelledby="onboarding-modal-title"]');
  await expect(dialog).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(dialog).toBeHidden();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('poem-to-image.onboarding-dismissed'))).toBe('true');
});
