import { expect, test } from '@playwright/test';

const cases = [
  { language: 'en', label: 'Layout', title: 'Typography', name: 'Layout (Typography)' },
  { language: 'de', label: 'Layout', title: 'Typografie', name: 'Layout (Typografie)' },
  { language: 'fr', label: 'Layout', title: 'Typographie', name: 'Layout (Typographie)' },
  { language: 'ja', label: '文字組み', title: 'タイポグラフィ', name: '文字組み (タイポグラフィ)' },
  { language: 'ko', label: '서식', title: '타이포그래피', name: '서식 (타이포그래피)' },
] as const;

for (const { language, label, title, name } of cases) {
  test(`typography navigation has its visible label and full title in ${language}`, async ({ page, isMobile }) => {
    await page.addInitScript((locale) => {
      localStorage.setItem('poem-to-image.language', locale);
      localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    }, language);
    await page.goto('/');

    const control = isMobile
      ? page.locator('#mobile-dock').getByRole('button', { name, exact: true })
      : page.getByRole('tab', { name, exact: true });
    await expect(control).toBeVisible();
    await expect(control).toHaveAccessibleName(name);
    await expect(control.getByText(label, { exact: true })).toBeVisible();
    await control.click();

    if (isMobile) {
      await expect(page.getByRole('dialog', { name: title, exact: true })).toBeVisible();
    } else {
      await expect(page.getByRole('tabpanel', { name, exact: true })).toBeVisible();
    }
  });
}
