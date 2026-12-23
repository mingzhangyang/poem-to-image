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

test('traditional seals use different ink-mass rules and render deterministically in real Canvas', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const coverage = await page.evaluate(async () => {
    const modulePath = '/src/export/stampDraw.ts';
    const { drawStampImpression } = await import(/* @vite-ignore */ modulePath);
    const makeImage = (mode: 'zhuwen' | 'baiwen', ratio: number) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 180 * ratio;
      const ctx = canvas.getContext('2d')!;
      ctx.scale(ratio, ratio);
      ctx.translate(90, 90);
      drawStampImpression(ctx, {
        text: '山水', style: 'square', mode, colorScheme: mode === 'zhuwen' ? 'filled' : 'outline',
        inkColor: '#c82829', weathering: 0, size: 100, rotation: 0,
        opacity: 1, positionX: 50, positionY: 50, fontFamily: 'serif',
      }, { pixelScale: ratio });
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const result: Array<{ ratio: number; redPixels: number; whitePixels: number; stable: boolean }> = [];
    for (const ratio of [1, 2, 3]) {
      const vermilion = makeImage('zhuwen', ratio);
      const white = makeImage('baiwen', ratio);
      const repeat = makeImage('baiwen', ratio);
      const solidPixels = (data: Uint8ClampedArray) => {
        let count = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 160) count++;
        return count;
      };
      result.push({
        ratio, redPixels: solidPixels(vermilion), whitePixels: solidPixels(white),
        stable: white.every((value, index) => value === repeat[index]),
      });
    }
    return result;
  });
  expect(coverage).toHaveLength(3);
  for (const entry of coverage) {
    expect(entry.stable).toBe(true);
    expect(entry.redPixels).toBeGreaterThan(0);
    expect(entry.whitePixels).toBeGreaterThan(entry.redPixels);
  }
});

test('presets update selected seal modes and preserve text/position through undo, redo and reload', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'chromium-mobile', 'Desktop control flow; Canvas test also runs on mobile');
  await page.clock.install();
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, '装饰');
  await page.getByRole('checkbox', { name: '显示印章' }).check();
  const input = page.getByRole('textbox', { name: '印章文字' });
  await input.fill('山水天地');
  const mode = page.getByRole('combobox', { name: '印章模式' });
  // New stamps now default to traditional zhuwen. Explicitly establish the
  // modern baseline so Undo must restore a genuinely distinct user choice.
  await mode.selectOption('modern');
  await expect(mode).toHaveValue('modern');
  // Commit the prepared stamp as a distinct history entry before applying
  // the preset; otherwise Undo may coalesce it with the setup edits (800ms).
  await page.clock.runFor(850);

  await page.getByRole('button', { name: /^中国印章样式库/ }).click();
  await page.getByRole('button', { name: '传统朱文姓名印' }).click();
  await expect(mode).toHaveValue('zhuwen');
  await page.getByRole('button', { name: '精细调整' }).click();
  await expect(page.getByRole('combobox', { name: '印章字体' })).toHaveValue(
    '"InkPoem CNS Seal", "Noto Serif SC", serif',
  );
  await expect(input).toHaveValue('山水天地');

  await page.getByRole('button', { name: '撤销' }).click();
  await expect(mode).toHaveValue('modern');
  await page.getByRole('button', { name: '重做' }).click();
  await expect(mode).toHaveValue('zhuwen');

  await expect.poll(async () => page.evaluate(() => {
    const json = localStorage.getItem('inkpoem.editor-state.v1');
    const scene = json ? JSON.parse(json) : null;
    return [scene?.decorations?.stamp?.mode, scene?.decorations?.stamp?.text];
  })).toEqual(['zhuwen', '山水天地']);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await openPanel(page, '装饰');
  await expect(page.getByRole('combobox', { name: '印章模式' })).toHaveValue('zhuwen');
  await expect(page.getByRole('textbox', { name: '印章文字' })).toHaveValue('山水天地');
});

for (const edit of ['mode', 'font'] as const) {
  test(`saved template draft keeps user-edited seal ${edit} across a language switch`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'chromium-mobile', 'Desktop settings flow');
    // Restore a saved scene with a seal; locale changes must preserve edits.
    await seedGracefulDraft(page, 'zh-CN');
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await openPanel(page, '装饰');
    await expect(page.getByRole('checkbox', { name: '显示印章' })).toBeChecked();
    const mode = page.getByRole('combobox', { name: '印章模式' });
    await page.getByRole('button', { name: '精细调整' }).click();
    const font = page.getByRole('combobox', { name: '印章字体' });
    if (edit === 'mode') {
      await mode.selectOption('baiwen');
    } else {
      await font.selectOption('"InkPoem MOE Li", "Noto Serif SC", serif');
    }
    const expectedMode = await mode.inputValue();
    const expectedFont = await font.inputValue();
    await openPanel(page, '设置');
    // English deliberately hides seals; switch to a supported CJK language.
    await page.getByRole('button', { name: '繁體中文', exact: true }).click();
    // Settings is a rail tab; leave it for the Decorations panel.
    await openPanel(page, '裝飾');
    await expect(page.getByRole('combobox', { name: '印章模式' })).toHaveValue(expectedMode);
    await page.getByRole('button', { name: '細部調整' }).click();
    await expect(page.getByRole('combobox', { name: '印章字體' })).toHaveValue(expectedFont);
  });
}

test('pre-upgrade built-in draft retains its seal and legacy stroke when language changes', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'chromium-mobile', 'Desktop language settings flow');
  await seedGracefulDraft(page, 'zh-CN');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByLabel('印章元素')).toBeVisible();

  // First persist a real built-in document, then mimic a pre-upgrade saved
  // draft whose optional seal stroke field did not exist.
  await expect.poll(() => page.evaluate(async () => new Promise<number | null>((resolve, reject) => {
    const open = indexedDB.open('inkpoem-editor-drafts', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('documents', 'readonly');
      const request = tx.objectStore('documents').get('current');
      request.onsuccess = () => resolve(request.result?.scene?.decorations?.stamp?.textStrokeWidthPct ?? null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => reject(tx.error);
    };
  }))).toBe(2);

  await page.evaluate(async () => {
    const mirror = localStorage.getItem('inkpoem.editor-state.v1');
    if (mirror) {
      const scene = JSON.parse(mirror);
      delete scene.decorations.stamp.textStrokeWidthPct;
      localStorage.setItem('inkpoem.editor-state.v1', JSON.stringify(scene));
    }
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('inkpoem-editor-drafts', 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('documents', 'readwrite');
        const store = tx.objectStore('documents');
        const read = store.get('current');
        read.onsuccess = () => {
          const saved = read.result;
          delete saved.scene.decorations.stamp.textStrokeWidthPct;
          store.put(saved, 'current');
        };
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
    });
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => {
    const scene = JSON.parse(localStorage.getItem('inkpoem.editor-state.v1') || 'null');
    return [scene?.decorations?.stamp?.text, scene?.decorations?.stamp?.textStrokeWidthPct ?? null];
  })).toEqual(['清韵', null]);

  await openPanel(page, '设置');
  await page.getByRole('button', { name: '繁體中文', exact: true }).click();
  // Settings is a rail tab; leave it for the Decorations panel.
  await openPanel(page, '裝飾');
  await expect.poll(() => page.evaluate(() => {
    const scene = JSON.parse(localStorage.getItem('inkpoem.editor-state.v1') || 'null');
    return [scene?.decorations?.stamp?.text, scene?.decorations?.stamp?.textStrokeWidthPct ?? null];
  })).toEqual(['清韵', null]);
});

test('glyph size and stroke sliders persist through editor reload', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'chromium-mobile', 'Desktop settings flow');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, '装饰');
  await page.getByRole('checkbox', { name: '显示印章' }).check();
  await expect(page.getByRole('textbox', { name: '印章文字' })).toHaveValue('印');
  await page.getByRole('button', { name: '精细调整' }).click();
  const textSize = page.getByRole('slider', { name: '印文字号' });
  const stroke = page.getByRole('slider', { name: '印文笔画粗细' });
  await expect(textSize).toHaveValue('100');
  await expect(stroke).toHaveValue('2');
  await textSize.focus();
  await textSize.press('End');
  await stroke.focus();
  await stroke.press('End');
  await expect(textSize).toHaveValue('110');
  await expect(stroke).toHaveValue('4');
  await expect.poll(async () => page.evaluate(() => {
    const json = localStorage.getItem('inkpoem.editor-state.v1');
    const scene = json ? JSON.parse(json) : null;
    return [scene?.decorations?.stamp?.textScale, scene?.decorations?.stamp?.textStrokeWidthPct];
  })).toEqual([1.1, 4]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await openPanel(page, '装饰');
  await page.getByRole('button', { name: '精细调整' }).click();
  await expect(page.getByRole('slider', { name: '印文字号' })).toHaveValue('110');
  await expect(page.getByRole('slider', { name: '印文笔画粗细' })).toHaveValue('4');
});

test('Phase 4A: a new elongated seal retains eight glyphs and ratio after reload', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'chromium-mobile', 'UI controls checked on desktop; drawing core is shared');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, '装饰');
  await page.getByRole('checkbox', { name: '显示印章' }).check();
  const stampText = page.getByRole('textbox', { name: '印章文字' });
  await stampText.fill('春夏秋冬山水天地');
  await expect(stampText).toHaveValue('春夏秋冬山水天地');

  const shape = page.getByRole('combobox', { name: '印章样式' });
  await shape.selectOption('rect-vertical');
  await expect(shape).toHaveValue('rect-vertical');
  const ratio = page.getByRole('slider', { name: '短边 / 长边比例' });
  // An untouched, unpersisted elongated stamp must start at a valid 68% step.
  await expect(ratio).toHaveAttribute('min', '45');
  await expect(ratio).toHaveAttribute('max', '90');
  await expect(ratio).toHaveAttribute('step', '1');
  await expect(ratio).toHaveValue('68');
  await expect(ratio).toHaveAttribute('aria-valuetext', '68%');
  await ratio.focus();
  await ratio.press('ArrowRight');
  await expect(ratio).toHaveValue('69');
  await ratio.press('ArrowLeft');
  await expect(ratio).toHaveValue('68');

  // Range inputs are keyboard-operated in Playwright; fill() is not supported.
  await ratio.press('Home'); // 45%
  for (let step = 0; step < 15; step++) await ratio.press('ArrowRight'); // 60%
  await expect(ratio).toHaveValue('60');
  await shape.selectOption('oval');
  await expect(shape).toHaveValue('oval');
  await expect(ratio).toHaveValue('60');

  await expect.poll(async () => page.evaluate(() => {
    const stored = localStorage.getItem('inkpoem.editor-state.v1');
    const stamp = stored ? JSON.parse(stored)?.decorations?.stamp : null;
    return [stamp?.text, stamp?.style, stamp?.shapeRatio];
  })).toEqual(['春夏秋冬山水天地', 'oval', 0.6]);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await openPanel(page, '装饰');
  await expect(page.getByRole('textbox', { name: '印章文字' })).toHaveValue('春夏秋冬山水天地');
  await expect(page.getByRole('combobox', { name: '印章样式' })).toHaveValue('oval');
  await expect(page.getByRole('slider', { name: '短边 / 长边比例' })).toHaveValue('60');
});
