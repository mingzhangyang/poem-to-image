import { expect, test } from '@playwright/test';
import { openPanel, isDesktopLayout } from './helpers/sidebarNavigation';
import { readDraft } from './helpers/readDraft';

const otherLayers = ['Title', 'Author', 'Source / Notes'] as const;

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
  test(`scoped typography shares relative sizes with the poem editor at ${viewport.width}px`, async ({ page }) => {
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
    const sidebarSize = (name: string) => page.getByRole('slider', { name: `${name}: Relative Font Size`, exact: true });
    const editor = page.getByRole('dialog', { name: 'Poem Editor', exact: true });
    const editorSize = (name: string) => editor.getByRole('slider', { name: `${name}: Relative Font Size`, exact: true });
    const openEditorStyles = async () => {
      await closeDrawer();
      await openPanel(page, 'Content');
      await page.getByRole('button', { name: /Open Editor/ }).click();
      await expect(editor).toBeVisible();
      if (mobile) await editor.getByRole('tab', { name: 'Layer Styles', exact: true }).click();
    };
    const returnToTypography = async () => {
      await editor.getByRole('button', { name: 'Done', exact: true }).click();
      await expect(editor).toBeHidden();
      await closeDrawer();
      await openPanel(page, 'Typography');
    };

    await openPanel(page, 'Typography');
    await expect(scopes.getByRole('button', { name: 'Global', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const base = page.getByRole('slider', { name: 'Base Font Size', exact: true });
    // Use a non-default base to catch accidental global resets as well.
    await base.fill('40');
    await expect(base).toHaveValue('40');
    await selectScope('Body');
    await sidebarSize('Body').fill('160');
    await expect(sidebarSize('Body')).toHaveValue('160');
    await expect(page.getByRole('button', { name: 'Reset Layer Styles', exact: true })).toHaveCount(0);

    // Typography -> full editor: both entry points must read the live layer state.
    await openEditorStyles();
    await expect(editorSize('Body')).toHaveValue('160');
    for (const layer of otherLayers) await expect(editorSize(layer)).toHaveValue('100');
    await editorSize('Body').fill('70');
    await expect(editorSize('Body')).toHaveValue('70');
    for (const layer of otherLayers) await expect(editorSize(layer)).toHaveValue('100');

    // Full editor -> Typography: callbacks must update the same parent state.
    await returnToTypography();
    await selectScope('Body');
    await expect(sidebarSize('Body')).toHaveValue('70');
    for (const layer of otherLayers) {
      await selectScope(layer);
      await expect(sidebarSize(layer)).toHaveValue('100');
    }
    await selectScope('Global');
    await expect(base).toHaveValue('40');
    await expect.poll(async () => (await readDraft(page))?.scene.poemStyle).toMatchObject({
      bodyScale: 0.7, titleScale: 1, authorScale: 1, sourceScale: 1,
    });

    // Make every layer non-default before exercising the editor's all-layer reset.
    await openEditorStyles();
    await expect(editorSize('Body')).toHaveValue('70');
    for (const layer of otherLayers) {
      await editorSize(layer).fill('120');
      await expect(editorSize(layer)).toHaveValue('120');
    }
    await editor.getByRole('button', { name: 'Reset Layer Styles', exact: true }).click();
    for (const layer of ['Body', ...otherLayers]) await expect(editorSize(layer)).toHaveValue('100');
    await returnToTypography();
    for (const layer of ['Body', ...otherLayers]) {
      await selectScope(layer);
      await expect(sidebarSize(layer)).toHaveValue('100');
    }
    await selectScope('Global');
    await expect(base).toHaveValue('40');
    await expect.poll(async () => (await readDraft(page))?.scene.poemStyle).toMatchObject({
      bodyScale: 1, titleScale: 1, authorScale: 1, sourceScale: 1,
    });
  });
}
