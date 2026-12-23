import { expect, test } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';
import { seedGracefulDraft } from './helpers/templateDraftFixture';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/billing/packages', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ packages: [] }) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'zh-CN');
  });
});

test('motif mode preserves underlying text across selection, reload and returning to text', async ({ page }, info) => {
  test.skip(info.project.name === 'chromium-mobile', 'Desktop settings flow; drawing tests also run on mobile');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, '装饰');
  await page.getByRole('checkbox', { name: '显示印章' }).check();
  const sealText = page.getByRole('textbox', { name: '印章文字' });
  await sealText.fill('李明之印');
  await page.getByRole('button', { name: '精细调整' }).click();
  const textFont = page.getByRole('combobox', { name: '印章字体' });
  await textFont.selectOption('"Ma Shan Zheng", cursive');
  const originalFont = await textFont.inputValue();
  const motif = page.getByRole('button', { name: '山水', exact: true });
  await motif.click();
  await expect(motif).toHaveAttribute('aria-pressed', 'true');
  await expect(sealText).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: '印章模式' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: '印章样式' })).toBeVisible();
  await page.getByRole('combobox', { name: '印章模式' }).selectOption('baiwen');

  await expect.poll(async () => page.evaluate(() => {
    const stored = localStorage.getItem('inkpoem.editor-state.v1');
    const stamp = stored ? JSON.parse(stored)?.decorations?.stamp : null;
    return [stamp?.motifId, stamp?.text, stamp?.mode, stamp?.fontFamily];
  })).toEqual(['landscape', '李明之印', 'baiwen', originalFont]);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await openPanel(page, '装饰');
  await page.getByRole('button', { name: '精细调整' }).click();
  await expect(page.getByRole('button', { name: '山水', exact: true }))
    .toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '文字印', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '印章文字' })).toHaveValue('李明之印');
  await expect(page.getByRole('combobox', { name: '印章字体' })).toHaveValue(originalFont);
});

test('switching zh-CN to zh-TW does not replace a template stamp with a chosen motif', async ({ page }, info) => {
  test.skip(info.project.name === 'chromium-mobile', 'Desktop settings flow');
  await seedGracefulDraft(page, 'zh-CN');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, '装饰');
  await expect(page.getByRole('checkbox', { name: '显示印章' })).toBeChecked();
  await page.getByRole('button', { name: '精细调整' }).click();
  await page.getByRole('button', { name: '山水', exact: true }).click();
  await expect(page.getByRole('button', { name: '山水', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await openPanel(page, '设置');
  await page.getByRole('button', { name: '繁體中文', exact: true }).click();
  // Settings is a rail tab; leave it for the Decorations panel.
  await openPanel(page, '裝飾');
  await page.getByRole('button', { name: '細部調整' }).click();
  await expect(page.getByRole('button', { name: '山水', exact: true }))
    .toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => {
    const raw = localStorage.getItem('inkpoem.editor-state.v1');
    return raw ? JSON.parse(raw)?.decorations?.stamp?.motifId : null;
  })).toBe('landscape');
});

test('cold-restored motif does not fetch the hidden seal-script font', async ({ page, browser }, info) => {
  test.skip(info.project.name === 'chromium-mobile', 'Desktop controls; network checked with isolated cache');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, '装饰');
  await page.getByRole('checkbox', { name: '显示印章' }).check();
  await page.getByRole('button', { name: /^中国印章样式库/ }).click();
  await page.getByRole('button', { name: '传统朱文姓名印' }).click();
  // The preset defaults to verified CNS Seal. Explicitly choose the Jinwen
  // face to exercise cold restoration of a hidden, on-demand font.
  await page.getByRole('button', { name: '精细调整' }).click();
  const originalFont = '"InkPoem Chine-Culture Jinwen", "Noto Serif SC", serif';
  await page.getByRole('combobox', { name: '印章字体' }).selectOption(originalFont);
  await expect(page.getByRole('combobox', { name: '印章字体' })).toHaveValue(originalFont);
  await page.getByRole('button', { name: '山水', exact: true }).click();
  // The Modern transition must not overwrite the text font while it is hidden.
  await page.getByRole('combobox', { name: '印章模式' }).selectOption('modern');
  await expect.poll(() => page.evaluate(() => {
    const raw = localStorage.getItem('inkpoem.editor-state.v1');
    const stamp = raw ? JSON.parse(raw)?.decorations?.stamp : null;
    return [stamp?.motifId, stamp?.fontFamily, stamp?.mode];
  })).toEqual(['landscape', originalFont, 'modern']);

  // The authoritative draft is in IndexedDB, not the localStorage mirror.
  await expect.poll(() => page.evaluate(async () => new Promise<string | null>((resolve, reject) => {
    const open = indexedDB.open('inkpoem-editor-drafts', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('documents', 'readonly');
      const read = tx.objectStore('documents').get('current');
      read.onsuccess = () => resolve(read.result?.scene?.decorations?.stamp?.motifId ?? null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => reject(tx.error);
    };
  }))).toBe('landscape');

  const savedState = await page.context().storageState({ indexedDB: true });
  const freshContext = await browser.newContext({ storageState: savedState, serviceWorkers: 'block' });
  const requests: string[] = [];
  await freshContext.route('**/Chine-Culture-Jinwen.otf', async (route) => {
    requests.push(route.request().url());
    await route.abort();
  });
  await freshContext.route('**/api/billing/packages', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ packages: [] }) });
  });
  try {
    const freshPage = await freshContext.newPage();
    await freshPage.goto(new URL('/', page.url()).toString(), { waitUntil: 'domcontentloaded' });
    await openPanel(freshPage, '装饰');
    await freshPage.getByRole('button', { name: '精细调整' }).click();
    await expect(freshPage.getByRole('button', { name: '山水', exact: true }))
      .toHaveAttribute('aria-pressed', 'true');
    // The isolated context has an empty font cache, so attempted fetches hit the route.
    await freshPage.waitForTimeout(350);
    expect(requests).toEqual([]);
  } finally {
    await freshContext.close();
  }
});

test('original vector motif stamps render stable Zhu/Bai images at 1x/2x/3x', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const comparisons = await page.evaluate(async () => {
    const stampDrawModuleUrl = '/src/export/stampDraw.ts';
    const { drawStampImpression } =
      await import(/* @vite-ignore */ stampDrawModuleUrl) as typeof import('../../src/export/stampDraw');
    const render = (mode: 'zhuwen' | 'baiwen', ratio: number) => {
      const c = document.createElement('canvas');
      c.width = 190 * ratio;
      c.height = 190 * ratio;
      const ctx = c.getContext('2d')!;
      ctx.scale(ratio, ratio);
      ctx.translate(95, 95);
      drawStampImpression(ctx, {
        text: '不会显示', motifId: 'landscape', style: 'square', mode,
        colorScheme: mode === 'baiwen' ? 'filled' : 'outline',
        inkColor: '#c82829', weathering: 35, textureStyle: 'natural',
        textureSeed: 45352, positionX: 50, positionY: 50,
        size: 120, rotation: 0, opacity: 1, fontFamily: 'invalid-font',
      }, { pixelScale: ratio });
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let solid = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] >= 160) solid++;
      return { url: c.toDataURL(), solid };
    };
    return [1, 2, 3].map((ratio) => {
      const a = render('zhuwen', ratio);
      const b = render('baiwen', ratio);
      const repeat = render('zhuwen', ratio);
      return { ratio, zhuwen: a.solid, baiwen: b.solid, stable: a.url === repeat.url };
    });
  });
  for (const { ratio, zhuwen, baiwen, stable } of comparisons) {
    expect(stable, 'motif image should be deterministic at ' + ratio + 'x').toBe(true);
    expect(zhuwen).toBeGreaterThan(0);
    expect(baiwen).toBeGreaterThan(zhuwen);
  }
});
