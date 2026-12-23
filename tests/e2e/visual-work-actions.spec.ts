import { expect, test, type Page } from '@playwright/test';
import { parseProjectBundle } from '../../src/cloudProjectBundle';
import { openPanel, openWork } from './helpers/sidebarNavigation';
import { readDraft } from './helpers/readDraft';

const languages = ['en', 'zh-CN', 'zh-TW', 'de', 'fr', 'es', 'ja', 'ko'] as const;
test.setTimeout(60_000);

async function prepare(page: Page, language: string) {
  await page.addInitScript((locale) => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', locale);
  }, language);
  await page.route('**/api/billing/packages', route => route.fulfill({ json: { packages: [] } }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.work-action-save')).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('lang', language);
}

async function expectNoOverlap(page: Page) {
  const bounds = await page.locator('.preview-toolbar').evaluate((toolbar) => {
    const stage = toolbar.closest('.editor-stage')!.getBoundingClientRect();
    const [undo, work, zoom] = [
      toolbar.querySelector('.app-floating-surface')!,
      toolbar.querySelector('.work-actions')!,
      toolbar.querySelector('.preview-zoom')!,
    ].map(element => element.getBoundingClientRect());
    return { stage: { left: stage.left, right: stage.right },
      undo: { right: undo.right }, work: { left: work.left, right: work.right, top: work.top, width: work.width },
      zoom: { left: zoom.left, top: zoom.top }, center: (stage.left + stage.right) / 2 };
  });
  expect(bounds.work.left).toBeGreaterThanOrEqual(bounds.undo.right);
  expect(bounds.work.right).toBeLessThanOrEqual(bounds.zoom.left);
  expect(bounds.work.left + bounds.work.width / 2).toBeCloseTo(bounds.center, 0);
  expect(Math.abs(bounds.work.top - bounds.zoom.top)).toBeLessThan(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

for (const language of languages) {
  test(`work controls fit the stage and drawer in ${language}`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium-desktop', 'Viewport sizes are explicit');
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page, language);
    for (const width of [1440, 1280, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await expectNoOverlap(page);
      if (width === 1440 && (language === 'en' || language === 'zh-CN')) {
        await page.screenshot({ path: testInfo.outputPath(`visual-work-desktop-${language}.png`), animations: 'disabled' });
      }
    }
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(page.locator('.work-actions')).toBeHidden();
      const dock = page.locator('#mobile-dock');
      await expect(dock.getByRole('button')).toHaveCount(5);
      await dock.getByRole('button').nth(3).click();
      const drawer = page.locator('#mobile-controls-drawer');
      await expect(drawer.locator('#current-work-heading')).toBeVisible();
      await expect(drawer.locator('.work-mobile-save')).toBeVisible();
      await expect(drawer.locator('.work-mobile-new')).toBeVisible();
      await expect(drawer.locator('a[href="/library"]')).toBeVisible();
      await expect(drawer.getByRole('combobox')).toHaveCount(2);
      await expect(drawer.locator('button').filter({ has: page.locator('svg.lucide-copy') })).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (width === 390 && (language === 'en' || language === 'zh-CN')) {
        await page.screenshot({ path: testInfo.outputPath(`visual-work-mobile-${language}.png`), animations: 'disabled' });
      }
      await drawer.getByRole('button').first().click();
      await expect(drawer).toBeHidden();
    }
  });
}

for (const [width, height] of [[320, 568], [375, 667], [390, 844], [430, 932], [844, 390], [1024, 768], [1280, 800], [1440, 900], [1920, 1080]]) {
  test(`editor controls fit ${width}x${height}`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium-desktop', 'Viewport sizes are explicit');
    await page.setViewportSize({ width, height });
    await prepare(page, 'en');
    if (width >= 1024) await expectNoOverlap(page);
    else {
      await expect(page.locator('.work-actions')).toBeHidden();
      await expect(page.locator('#mobile-dock button')).toHaveCount(5);
      const controls = await page.locator('.preview-toolbar > .app-floating-surface, .preview-zoom').evaluateAll(elements => elements.map(element => {
        const box = element.getBoundingClientRect();
        return { left: box.left, right: box.right, top: box.top };
      }));
      expect(controls).toHaveLength(2);
      expect(controls[0].right).toBeLessThanOrEqual(controls[1].left);
      expect(Math.abs(controls[0].top - controls[1].top)).toBeLessThan(3);
      if (width > height) {
        await expect.poll(async () => {
          const artwork = await page.locator('[data-artwork-canvas]').boundingBox();
          const dock = await page.locator('#mobile-dock').boundingBox();
          return artwork && dock ? artwork.y + artwork.height <= dock.y : false;
        }).toBe(true);
      }
    }
  });
}

test('one save survives closing the mobile drawer and reports its acknowledged state', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    (window as Window & { __INKPOEM_DEV_TEST_ACCOUNT?: unknown }).__INKPOEM_DEV_TEST_ACCOUNT = {
      userId: 'work-actions-test', token: 'private-test-token',
    };
  });
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let writes = 0;
  await page.route(/\/api\/me\/projects(?:\/|$)/, async route => {
    if (route.request().method() !== 'PUT') return route.fulfill({ status: 404 });
    writes++;
    await gate;
    const bytes = route.request().postDataBuffer()!;
    const { manifest } = parseProjectBundle(new Uint8Array(bytes));
    return route.fulfill({ json: { project: {
      id: new URL(route.request().url()).pathname.split('/').at(-1), title: manifest.title,
      revision: 1, byteSize: bytes.length, createdAt: '2026-12-01T12:00:00Z',
      updatedAt: '2026-12-01T12:00:00Z', hasThumbnail: false,
    }, replayed: false } });
  });
  await prepare(page, 'en');
  await openWork(page);
  await page.getByRole('button', { name: 'Save work', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saving…', exact: true })).toBeDisabled();
  await page.locator('#mobile-controls-drawer').getByRole('button', { name: 'Close controls' }).click();
  await expect(page.locator('#mobile-controls-drawer')).toBeHidden();
  await expect.poll(() => writes).toBe(1);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole('button', { name: 'Saving…', exact: true })).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await openWork(page);
  await expect(page.getByRole('button', { name: 'Saving…', exact: true })).toBeDisabled();
  release();
  const saved = page.getByRole('button', { name: 'Saved', exact: true });
  await expect(saved).toBeDisabled({ timeout: 25_000 });
  await expect(saved).toHaveCSS('background-color', 'rgb(255, 253, 248)');
  await expect(saved).toHaveCSS('opacity', '1');
  expect(writes).toBe(1);
});

test('desktop save, retry and saved states do not move neighboring actions', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    (window as Window & { __INKPOEM_DEV_TEST_ACCOUNT?: unknown }).__INKPOEM_DEV_TEST_ACCOUNT = {
      userId: 'work-state-test', token: 'private-test-token',
    };
  });
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let writes = 0;
  await page.route(/\/api\/me\/projects(?:\/|$)/, async route => {
    if (route.request().method() !== 'PUT') return route.fulfill({ status: 404 });
    writes++;
    if (writes === 1) {
      await gate;
      return route.fulfill({ status: 503, json: { code: 'PROJECT_STORAGE_UNAVAILABLE' } });
    }
    const bytes = route.request().postDataBuffer()!;
    const { manifest } = parseProjectBundle(new Uint8Array(bytes));
    return route.fulfill({ json: { project: {
      id: new URL(route.request().url()).pathname.split('/').at(-1), title: manifest.title,
      revision: 1, byteSize: bytes.length, createdAt: '2026-12-01T12:00:00Z',
      updatedAt: '2026-12-01T12:00:00Z', hasThumbnail: false,
    }, replayed: false } });
  });
  await prepare(page, 'en');
  const geometry = () => page.locator('.work-actions button').evaluateAll(buttons => buttons.map(button => {
    const box = button.getBoundingClientRect();
    return { x: box.x, width: box.width };
  }));
  const initial = await geometry();
  await page.getByRole('button', { name: 'Save work', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saving…', exact: true })).toBeDisabled();
  expect(await geometry()).toEqual(initial);
  release();
  await expect(page.getByRole('button', { name: 'Retry save', exact: true })).toBeEnabled({ timeout: 25_000 });
  expect(await geometry()).toEqual(initial);
  await page.getByRole('button', { name: 'Retry save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeDisabled({ timeout: 25_000 });
  expect(await geometry()).toEqual(initial);
  expect(writes).toBe(2);
});

test('mobile new-work confirmation keeps keyboard focus and returns to the drawer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepare(page, 'en');
  await page.locator('#mobile-dock').getByRole('button', { name: 'Content', exact: true }).click();
  await page.getByPlaceholder('Title').fill('Unsaved work');
  await page.getByRole('button', { name: 'Done' }).click();
  await openWork(page);
  const trigger = page.getByRole('button', { name: 'New', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Start a new work?' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Tab');
  await expect.poll(() => dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page.locator('#mobile-controls-drawer')).toBeVisible();
});

test('resizing an open desktop export dialog leaves the mobile drawer usable', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepare(page, 'en');
  await page.getByRole('button', { name: 'Export & Share', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Export & Share' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('dialog', { name: 'Export & Share' })).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
  await openWork(page);
  await expect(page.locator('#mobile-controls-drawer')).toBeVisible();
});

test('new-work confirmation restores focus after either responsive transition', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepare(page, 'en');
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Unsaved work');
  await page.getByRole('button', { name: 'New', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Start a new work?' });
  await expect(dialog).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('#mobile-work-trigger')).toBeFocused();

  await openWork(page);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(dialog).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('#mobile-controls-drawer')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'New', exact: true })).toBeFocused();
});

test('a dialog above the mobile drawer retains keyboard control', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepare(page, 'en');
  await openWork(page);
  await page.evaluate(() => {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'External sign-in');
    dialog.innerHTML = '<button>First</button><button>Second</button>';
    document.querySelector('body')!.appendChild(dialog);
    dialog.showModal();
  });
  const external = page.getByRole('dialog', { name: 'External sign-in' });
  const drawer = page.locator('#mobile-controls-drawer');
  const first = external.getByRole('button', { name: 'First' });
  const second = external.getByRole('button', { name: 'Second' });
  const expectOutsideModal = async () => {
    await expect.poll(() => external.evaluate(element => element.contains(document.activeElement))).toBe(false);
  };
  await expect(first).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(second).toBeFocused();
  // Chromium can put focus on BODY/browser chrome at a modal boundary.
  await page.keyboard.press('Tab');
  await expectOutsideModal();
  await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  // Reverse traversal may wrap directly or briefly leave the document.
  if (!(await external.evaluate(element => element.contains(document.activeElement)))) {
    await page.keyboard.press('Shift+Tab');
  }
  await expect(second).toBeFocused();
  await page.keyboard.press('Tab');
  await expectOutsideModal();
  await page.keyboard.press('Escape');
  await expect(external).toBeHidden();
  await expect(drawer).toBeVisible();
  // The drawer regains keyboard control once the native modal is closed.
  await drawer.getByRole('button', { name: 'Close controls' }).focus();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
});

test('first-visit language switch from Latin to CJK keeps the showcase pristine', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'Uses desktop work actions');
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepare(page, 'en');
  await openPanel(page, 'Settings');
  await page.getByRole('button', { name: '简体中文', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect.poll(async () => ((await readDraft(page))?.scene.decorations as { showStamp?: boolean } | undefined)?.showStamp).toBe(true);

  // Starting a new work immediately after switching languages on an untouched showcase
  // must clear directly without prompting about unsaved changes.
  await page.getByRole('button', { name: '新建', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '开始新作品？' })).toHaveCount(0);
  await openPanel(page, '内容');
  await expect(page.getByRole('textbox', { name: '标题', exact: true })).toHaveValue('');
  await expect(page.getByRole('textbox', { name: '正文', exact: true })).toHaveValue('');
});

test('first-visit language switch from CJK to Latin keeps the showcase pristine', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'Uses desktop work actions');
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepare(page, 'zh-CN');
  await openPanel(page, '设置');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect.poll(async () => ((await readDraft(page))?.scene.decorations as { showStamp?: boolean } | undefined)?.showStamp).toBe(false);

  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Start a new work?' })).toHaveCount(0);
  await openPanel(page, 'Content');
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('');
  await expect(page.getByRole('textbox', { name: 'Body', exact: true })).toHaveValue('');
});
