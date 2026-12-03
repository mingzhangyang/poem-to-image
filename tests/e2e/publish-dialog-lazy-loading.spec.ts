import { expect, test } from '@playwright/test';

test.describe('first publish dialog import on mobile', () => {
  test.skip(({ isMobile }) => !isMobile, 'The mobile dock and drawer are the regression path');
  test.use({ viewport: { width: 412, height: 915 } });

  for (const entry of [
    { button: 'Publish shareable link', title: 'Publish this artwork' },
    { button: 'Manage published shares', title: 'Library' },
  ]) {
    test(`${entry.button}: pending import blocks the dock and hands off focus and scroll locking`, async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
        localStorage.setItem('poem-to-image.language', 'en');
      });

      // The Playwright web server runs Vite in dev mode. Match the module
      // pathname rather than its query string so HMR timestamps do not matter.
      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const isPublishChunk = (url: URL) => url.pathname === '/src/sharing/PublishDialog.tsx';
      await page.route(isPublishChunk, async (route) => {
        await gate;
        await route.continue();
      });

      try {
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        const exportButton = page.getByRole('button', { name: 'Works', exact: true });
        const drawer = page.locator('#mobile-controls-drawer');
        const styleButton = page.locator('#mobile-dock button').filter({ hasText: 'Style' });
        const loadingDialog = page.locator('[aria-labelledby="publish-dialog-loading-title"]');
        const loadingClose = loadingDialog.getByRole('button', { name: 'Close', exact: true });
        const overflow = () => page.evaluate(() => document.body.style.overflow);
        const openFromExport = async () => {
          await exportButton.click();
          await expect(drawer).toBeVisible();
          await drawer.getByRole('button', { name: entry.button, exact: true }).click();
          await expect(drawer).toBeHidden();
        };

        await expect(exportButton).toBeVisible();
        // Use a nonempty original value to catch stale overflow restoration.
        await page.evaluate(() => { document.body.style.overflow = 'auto'; });
        await openFromExport();
        await expect(loadingDialog).toBeVisible();
        await expect(loadingDialog).toHaveAccessibleName(entry.title);
        await expect(loadingDialog).toHaveAttribute('aria-modal', 'true');
        await expect(loadingDialog.getByRole('status')).toBeVisible();
        await expect(loadingClose).toBeFocused();
        await expect.poll(overflow).toBe('hidden');

        // A real tap on the underlying dock coordinates must be swallowed by
        // the modal layer, not open a second drawer (or cancel publication).
        const box = await styleButton.boundingBox();
        expect(box).not.toBeNull();
        await page.touchscreen.tap(box!.x + box!.width / 2, box!.y + box!.height / 2);
        await expect(styleButton).toHaveAttribute('aria-expanded', 'false');
        await expect(drawer).toBeHidden();
        await expect(loadingDialog).toBeVisible();
        await page.keyboard.press('Tab');
        await expect(loadingClose).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(loadingClose).toBeFocused();

        // Escape must be usable even though the chunk has not arrived.
        await page.keyboard.press('Escape');
        await expect(loadingDialog).toBeHidden();
        await expect.poll(overflow).toBe('auto');

        // Reopen while the same import is still pending, then let it finish.
        await openFromExport();
        await expect(loadingDialog).toBeVisible();
        await expect.poll(overflow).toBe('hidden');
        release();
        await expect(loadingDialog).toBeHidden();
        const dialog = page.getByRole('dialog', { name: entry.title, exact: true });
        await expect(dialog).toBeVisible();
        // Library also has a footer Close button; the header close receives initial focus.
        const close = dialog.getByLabel('Close', { exact: true });
        await expect(close).toBeFocused();
        await expect.poll(overflow).toBe('hidden');
        await page.keyboard.press('Tab');
        await expect.poll(() => dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
        await page.keyboard.press('Shift+Tab');
        await expect.poll(() => dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await expect.poll(overflow).toBe('auto');

        // Verify the normal drawer is still usable and restores the same value.
        await styleButton.click();
        await expect(drawer).toBeVisible();
        await expect.poll(overflow).toBe('hidden');
        await page.keyboard.press('Escape');
        await expect(drawer).toBeHidden();
        await expect.poll(overflow).toBe('auto');
      } finally {
        release();
      }
    });
  }
});
