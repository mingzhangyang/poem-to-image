import { expect, test } from '@playwright/test';
import { LANGUAGES } from '../../src/translations';
import { getPrivacyCopy } from '../../src/pages/privacyCopy';
import { getTermsCopy } from '../../src/pages/termsCopy';

test('public legal routes require no account or editor storage and switch all eight languages', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/**', route => { requests++; return route.fulfill({ status: 401, json: {} }); });
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.language', 'en');
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name, version) => {
      if (name === 'inkpoem-editor-drafts') document.documentElement.dataset.legalOpenedDraft = 'true';
      return open(name, version);
    };
  });
  await page.goto('/terms');
  for (const kind of ['terms', 'privacy'] as const) {
    for (const locale of LANGUAGES) {
      const copy = kind === 'privacy' ? getPrivacyCopy(locale) : getTermsCopy(locale);
      const main = page.getByRole('main');
      await main.getByTestId('legal-language').selectOption(locale);
      await expect(main).toHaveAttribute('lang', locale);
      await expect(main.getByRole('heading', { level: 1, name: copy.title, exact: true })).toBeVisible();
      await expect(page).toHaveTitle(copy.title + ' – InkPoem');
      await expect(main.getByTestId('legal-effective')).toContainText(copy.pending);
      await expect(main.getByTestId('legal-draft')).toBeVisible();
      await expect(main.getByRole('heading', { level: 2 })).toHaveCount(8);
      await expect(main.getByRole('link', { name: 'contact@inkpoem.com' })).toHaveAttribute('href', 'mailto:contact@inkpoem.com');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    }
    if (kind === 'terms') {
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
      await page.getByRole('main').locator('a[href="/privacy"]').click();
      await expect(page).toHaveURL(/\/privacy$/);
    }
  }
  await expect(page.locator('html')).not.toHaveAttribute('data-legal-opened-draft', 'true');
  expect(requests).toBe(0);
});

test('pricing, about and account expose legal links', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('poem-to-image.language', 'en'));
  for (const path of ['/pricing', '/about', '/account']) {
    await page.goto(path);
    await expect(page.getByRole('main').getByRole('link', { name: 'Terms of Service', exact: true })).toHaveAttribute('href', '/terms');
    await expect(page.getByRole('main').getByRole('link', { name: 'Privacy Policy', exact: true })).toHaveAttribute('href', '/privacy');
  }
});
