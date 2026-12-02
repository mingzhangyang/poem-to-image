import { expect, test, type Page } from '@playwright/test';
import { readDraft } from './helpers/readDraft';
import { openPanel } from './helpers/sidebarNavigation';

const image = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGP0XhDPAANMDEgANwcAQWQBUlRTZ6oAAAAASUVORK5CYII=',
  'base64',
);

test.beforeEach(async ({ context }) => {
  await context.route('**/api/billing/packages', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ packages: [] }),
  }));
  await context.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
});

// Keep the write pending until navigation has finished, regardless of debounce
// timing. Other IndexedDB databases continue to use the real implementation.
async function holdDraftWrites(page: Page) {
  await page.evaluate(() => {
    const open = indexedDB.open.bind(indexedDB);
    Object.defineProperty(indexedDB, 'open', {
      configurable: true,
      value: (name: string, version?: number) => {
        if (name !== 'inkpoem-editor-drafts') return open(name, version);
        const request: { error: Error; onerror?: () => void } = {
          error: new Error('Deferred draft write failed'),
        };
        window.addEventListener('fail-held-draft-write', () => request.onerror?.(), { once: true });
        document.documentElement.dataset.heldDraftWrite = 'true';
        return request;
      },
    });
  });
}

async function failHeldDraftWrite(page: Page) {
  await expect(page.locator('html')).toHaveAttribute('data-held-draft-write', 'true');
  await page.evaluate(() => {
    delete document.documentElement.dataset.heldDraftWrite;
    window.dispatchEvent(new Event('fail-held-draft-write'));
  });
}

test.describe('detached editor reload protection', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('failed binary draft warns on actual tab close from My Works', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await openPanel(page, 'Content');
    await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Committed baseline');
    await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe('Committed baseline');
    await holdDraftWrites(page);
    await openPanel(page, 'Background');
    await page.getByRole('button', { name: 'Image', exact: true }).click();
    await page.getByLabel('Upload Image').setInputFiles({ name: 'unsaved.png', mimeType: 'image/png', buffer: image });
    await expect(page.locator('[data-export-layer="background"]').first()).toHaveAttribute('style', /blob:/);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.getByRole('link', { name: 'My Works', exact: true }).click();
    await expect(page).toHaveURL(/\/library$/);
    await failHeldDraftWrite(page);

    const pendingDialog = page.waitForEvent('dialog', { timeout: 5000 });
    await page.close({ runBeforeUnload: true });
    const dialog = await pendingDialog;
    const type = dialog.type();
    await dialog.dismiss();
    expect(type).toBe('beforeunload');
    expect(page.isClosed()).toBe(false);

    await page.goBack();
    await failHeldDraftWrite(page);
    await expect(page.getByRole('alert')).toContainText('latest changes have not been saved');
    await expect(page.locator('[data-export-layer="background"]').first()).toHaveAttribute('style', /blob:/);
    await page.evaluate(() => Reflect.deleteProperty(indexedDB, 'open'));
    await page.getByRole('button', { name: 'Retry saving' }).click();
    await expect.poll(async () => (await readDraft(page))?.scene.background.backgroundImage).toMatch(/^draft-asset:/);
  });

  test('a successfully saved detached draft does not warn on reload', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await openPanel(page, 'Content');
    await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Saved on departure');
    await page.getByRole('link', { name: 'My Works', exact: true }).click();
    await expect(page).toHaveURL(/\/library$/);
    await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe('Saved on departure');
    const dialogs: string[] = [];
    page.on('dialog', async (dialog) => { dialogs.push(dialog.type()); await dialog.accept(); });
    await page.reload({ waitUntil: 'domcontentloaded' });
    expect(dialogs).toEqual([]);
  });
});

test.describe('mobile save error navigation', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  for (const [label, route, failBeforeMore] of [
    ['My Works', '/library', true], ['Public gallery', '/gallery', false],
    ['Privacy Policy', '/privacy', true], ['Terms of Service', '/terms', false],
  ] as const) {
    test(label + ' is tappable when a save error appears ' + (failBeforeMore ? 'before' : 'during') + ' More', async ({ page }) => {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await openPanel(page, 'Decor');
      await holdDraftWrites(page);
      await page.getByLabel('Upload Logo').setInputFiles({ name: 'unsaved-logo.png', mimeType: 'image/png', buffer: image });
      const drawer = page.locator('#mobile-controls-drawer');
      if (failBeforeMore) {
        await failHeldDraftWrite(page);
        await expect(drawer.getByRole('alert')).toContainText('latest changes have not been saved');
      }
      await drawer.getByRole('button', { name: 'Close controls' }).tap();
      await expect(drawer).toBeHidden();
      if (failBeforeMore) await expect(page.getByRole('alert')).toBeVisible();
      await page.locator('#mobile-dock').getByRole('button', { name: 'More', exact: true }).tap();
      const menu = page.getByRole('dialog', { name: 'More', exact: true });
      if (!failBeforeMore) await failHeldDraftWrite(page);
      await expect(menu.getByRole('alert')).toContainText('latest changes have not been saved');
      await menu.getByRole('button', { name: 'Retry saving' }).tap({ trial: true });
      const link = menu.getByRole('link', { name: label, exact: true });
      let message = '';
      page.once('dialog', async (dialog) => { message = dialog.message(); await dialog.dismiss(); });
      await link.tap();
      expect(message).toContain('Leave the editor anyway?');
      await expect(page).toHaveURL(/\/$/);
      await expect(menu).toBeVisible();
      page.once('dialog', (dialog) => dialog.accept());
      await link.tap();
      await expect(page).toHaveURL(new RegExp(route + '$'));
    });
  }
});
