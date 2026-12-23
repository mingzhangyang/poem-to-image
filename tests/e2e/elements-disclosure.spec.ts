import { expect, test, type Page } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';

async function openElements(page: Page, language: 'en' | 'zh-CN') {
  await page.addInitScript((language) => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', language);
  }, language);
  await page.route('**/api/billing/packages', route => route.fulfill({ json: { packages: [] } }));
  await page.goto('/');
  await openPanel(page, language === 'en' ? 'Decor' : '元素');
}

test('selecting and duplicating placed ornaments keeps the asset library collapsed', async ({ page }) => {
  await openElements(page, 'en');
  const library = page.getByRole('region', { name: 'Asset library' });
  const placed = page.getByRole('region', { name: 'Added elements' });
  const gallery = library.getByRole('button', { name: /^Ornaments/ });
  const picker = placed.getByRole('combobox', { name: 'Placed ornaments' });
  const rotation = placed.getByRole('slider', { name: 'Rotation', exact: true });
  const options = picker.locator('option');

  await gallery.click();
  const flower = library.getByRole('button', { name: 'Chrysanthemum', exact: true });
  await flower.click();
  await rotation.fill('15');
  await flower.click();
  await expect(options).toHaveCount(2);
  const firstId = await options.first().getAttribute('value');
  const secondId = await options.last().getAttribute('value');
  await expect(picker).toHaveValue(secondId!);
  await gallery.click();
  await expect(gallery).toHaveAttribute('aria-expanded', 'false');

  await picker.selectOption({ index: 0 });
  await expect(picker).toHaveValue(firstId!);
  await expect(gallery).toHaveAttribute('aria-expanded', 'false');
  await expect(rotation).toHaveValue('15');
  await rotation.fill('25');
  await placed.getByRole('button', { name: 'Duplicate', exact: true }).click();
  await expect(options).toHaveCount(3);
  await expect(picker).toHaveValue((await options.last().getAttribute('value'))!);
  await expect(gallery).toHaveAttribute('aria-expanded', 'false');
  await expect(rotation).toHaveValue('25');
  await rotation.fill('35');
  await expect(rotation).toHaveValue('35');
  await picker.selectOption({ index: 0 });
  await expect(rotation).toHaveValue('25');
  await expect(gallery).toHaveAttribute('aria-expanded', 'false');
});

test('seal visibility toggle retains collapsed fine-tuning and seal values', async ({ page }) => {
  // The seal editor is intentionally available only in CJK locales.
  await openElements(page, 'zh-CN');
  const actions = page.getByRole('group', { name: '添加元素' });
  const placed = page.getByRole('region', { name: '已添加元素' });
  const toggle = actions.getByRole('checkbox', { name: '显示印章' });
  const advanced = placed.getByRole('button', { name: '精细调整' });
  const size = placed.getByRole('slider', { name: '印章大小' });
  const rotation = placed.getByRole('slider', { name: '印章角度' });
  const opacity = placed.getByRole('slider', { name: '印章透明度' });

  await toggle.check();
  await expect(advanced).toHaveAttribute('aria-expanded', 'false');
  await expect(size).toBeVisible();
  await expect(rotation).toHaveCount(0);
  await expect(opacity).toHaveCount(0);
  await advanced.click();
  await expect(advanced).toHaveAttribute('aria-expanded', 'true');
  await size.fill('123');
  await rotation.fill('17');
  await opacity.fill('73');
  await advanced.click();
  await expect(advanced).toHaveAttribute('aria-expanded', 'false');
  await expect(rotation).toHaveCount(0);
  await toggle.uncheck();
  await expect(advanced).toHaveCount(0);
  await expect(placed.getByText('尚未添加元素')).toBeVisible();

  await toggle.check();
  await expect(advanced).toHaveAttribute('aria-expanded', 'false');
  await expect(size).toHaveValue('123');
  await expect(rotation).toHaveCount(0);
  await expect(opacity).toHaveCount(0);
  await advanced.click();
  await expect(rotation).toHaveValue('17');
  await expect(opacity).toHaveValue('73');
});
