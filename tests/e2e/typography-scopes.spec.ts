import { expect, test } from '@playwright/test';
import { openPanel, isDesktopLayout } from './helpers/sidebarNavigation';
import { readDraft } from './helpers/readDraft';

const layers = ['Body', 'Title', 'Author', 'Notes'] as const;

test.beforeEach(async ({ page }) => {
  await page.route('**/api/billing/packages', route => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ packages: [] }),
  }));
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
});

for (const viewport of [{ width: 1440, height: 960 }, { width: 390, height: 844 }]) {
  test(`section typography remains editable and resettable outside the poem editor at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const mobile = !isDesktopLayout(page);
    const drawer = page.locator('#mobile-controls-drawer');
    const closeDrawer = async () => {
      if (mobile) {
        await drawer.getByRole('button', { name: 'Close controls', exact: true }).click();
        await expect(drawer).toBeHidden();
      }
    };
    const scopes = page.getByRole('group', { name: 'Typography', exact: true });
    const selectScope = (name: string) => scopes.getByRole('button', { name, exact: true }).click();
    const size = (name: string) => page.getByRole('slider', { name: `${name}: Relative Font Size`, exact: true });
    await openPanel(page, 'Typography');
    const base = page.getByRole('slider', { name: 'Base Font Size', exact: true });
    await base.fill('40');
    for (const layer of layers) {
      await selectScope(layer);
      await size(layer).fill(layer === 'Body' ? '70' : '120');
    }
    await expect.poll(async () => (await readDraft(page))?.scene.poemStyle).toMatchObject({
      bodyScale: 0.7, titleScale: 1.2, authorScale: 1.2, sourceScale: 1.2,
    });
    await closeDrawer();
    await openPanel(page, 'Content');
    await page.getByRole('button', { name: /Open Editor/ }).click();
    const editor = page.getByRole('dialog', { name: 'Poem Editor', exact: true });
    await expect(editor.getByRole('textbox', { name: 'Body' })).toBeVisible();
    await expect(editor.getByRole('textbox', { name: 'Notes', exact: true })).toBeVisible();
    await expect(editor.getByRole('slider')).toHaveCount(0);
    await expect(editor.getByRole('tab')).toHaveCount(0);
    await editor.getByRole('button', { name: 'Done', exact: true }).click();
    await closeDrawer();
    await openPanel(page, 'Typography');
    await selectScope('Body');
    await expect(size('Body')).toHaveValue('70');
    await page.getByRole('button', { name: 'Reset all section styles', exact: true }).click();
    for (const layer of layers) {
      await selectScope(layer);
      await expect(size(layer)).toHaveValue('100');
    }
    await selectScope('Global');
    await expect(base).toHaveValue('40');
    await expect.poll(async () => (await readDraft(page))?.scene.poemStyle).toMatchObject({
      bodyScale: 1, titleScale: 1, authorScale: 1, sourceScale: 1,
    });
  });
}
