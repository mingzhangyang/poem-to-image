import { expect, test } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';

for (const viewport of [{ width: 1440, height: 960 }, { width: 390, height: 844 }]) {
  test(`scoped typography shares relative sizes with the poem editor at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await openPanel(page, 'Typography');
    const scopes = page.getByRole('group', { name: 'Typography', exact: true });
    await expect(scopes.getByRole('button', { name: 'Global', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const base = page.getByRole('slider', { name: 'Base Font Size' });
    const initial = await base.inputValue();
    await scopes.getByRole('button', { name: 'Body', exact: true }).click();
    const body = page.getByRole('slider', { name: 'Body: Relative Font Size' });
    await body.focus();
    await body.press('End');
    await expect(body).toHaveValue('160');
    await scopes.getByRole('button', { name: 'Title', exact: true }).click();
    await expect(page.getByRole('slider', { name: 'Title: Relative Font Size' })).toHaveValue('100');
    await scopes.getByRole('button', { name: 'Global', exact: true }).click();
    await expect(base).toHaveValue(initial);
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('inkpoem.editor-state.v1') || 'null')?.poemStyle?.bodyScale)).toBe(1.6);
  });
}
