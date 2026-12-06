import { devices, expect, test, type Page } from '@playwright/test';
import { resolveTemplateForLanguage } from '../../src/templates';

// 张岱《湖心亭看雪》, first paragraph: one long logical line.
const BODY = '崇祯五年十二月，余住西湖。大雪三日，湖中人鸟声俱绝。是日更定矣，余拏一小舟，拥毳衣炉火，独往湖心亭看雪。雾凇沆砀，天与云与山与水，上下一白。湖上影子，惟长堤一痕、湖心亭一点、与余舟一芥、舟中人两三粒而已。';

interface SavedPoemPosition {
  positionX: number;
  positionY: number;
  boxWidth?: number;
  boxHeight?: number;
}

/** A saved artwork from before boxHeight existed: vertical, width-limited. */
async function seedLegacyVerticalDraft(page: Page, boxWidth = 45) {
  const template = resolveTemplateForLanguage('lake-pavilion-snow', 'zh-CN');
  if (!template) throw new Error('Missing lake-pavilion-snow template');
  const scene = {
    poem: { title: '', author: '', body: BODY, sourceNote: '' },
    canvasWidth: 1920,
    canvasHeight: 1080,
    presetSize: 'custom',
    background: template.background,
    typography: template.typography,
    decorations: {
      ...template.decorations,
      showStamp: false,
      customTexts: [],
      logos: [],
      signatures: [],
      poemPosition: { positionX: 60, positionY: 50, boxWidth },
    },
    poemStyle: template.poemStyle,
  };
  await page.route('**/api/billing/packages', route => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ packages: [] }),
  }));
  await page.addInitScript((draft) => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
    if (sessionStorage.getItem('vertical-column-draft-seeded')) return;
    sessionStorage.setItem('vertical-column-draft-seeded', 'true');
    localStorage.setItem('inkpoem.editor-state.v1', JSON.stringify(draft));
  }, scene);
}

async function readSavedPoemPosition(page: Page): Promise<SavedPoemPosition | null> {
  return page.evaluate(() => new Promise<SavedPoemPosition | null>((resolve, reject) => {
    const open = indexedDB.open('inkpoem-editor-drafts', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction('documents', 'readonly');
      const read = transaction.objectStore('documents').get('current');
      read.onsuccess = () => resolve(read.result?.scene?.decorations?.poemPosition ?? null);
      read.onerror = () => reject(read.error);
      transaction.oncomplete = () => db.close();
    };
  }));
}

/** Preview body columns, right to left, as text. */
async function previewColumns(page: Page): Promise<string[]> {
  return page.locator('[data-poem-section="body"] svg[data-vertical-text-layout="true"] text[data-original-char]')
    .evaluateAll((nodes) => {
      // Group by the layout cell centre, translate(x y), not by ink: pause
      // marks sit in the upper right of their cell. DOM order is not
      // reading order, so sort each column by y.
      const columns = new Map<number, Array<{ y: number; text: string }>>();
      for (const node of nodes as SVGTextElement[]) {
        const match = node.getAttribute('transform')?.match(/translate\(([^ ]+) ([^)]+)\)/);
        if (!match) continue;
        const x = Number(match[1]);
        const y = Number(match[2]);
        columns.set(x, [...(columns.get(x) ?? []), { y, text: node.dataset.originalChar ?? '' }]);
      }
      return [...columns.entries()].sort((a, b) => b[0] - a[0])
        .map(([, glyphs]) => glyphs.sort((a, b) => a.y - b.y).map((glyph) => glyph.text).join(''));
    });
}

const longest = (columns: string[]) => Math.max(...columns.map((column) => Array.from(column).length));

async function selectPoem(page: Page) {
  const poem = page.locator('[aria-label="Body"][tabindex="0"]');
  await expect(poem).toBeVisible();
  await poem.focus();
  await expect(page.locator('[data-resize-handle="bottom"]')).toBeVisible();
  return poem;
}

/** The draft store saves asynchronously; wait until it holds a new height. */
async function savedHeightAfter(page: Page, previous: number | undefined) {
  await expect.poll(async () => (await readSavedPoemPosition(page))?.boxHeight, { timeout: 15_000 }).not.toBe(previous);
  return (await readSavedPoemPosition(page))!;
}

async function dragHandle(page: Page, side: 'top' | 'bottom', deltaY: number) {
  const handle = page.locator(`[data-resize-handle="${side}"]`);
  // Wait for the handle to settle (selection, zoom transition, edge insets).
  let box = await handle.boundingBox();
  await expect.poll(async () => {
    const next = await handle.boundingBox();
    const settled = Boolean(box && next && Math.abs(box.y - next.y) < 0.5 && Math.abs(box.x - next.x) < 0.5);
    box = next;
    return settled;
  }).toBe(true);
  if (!box) throw new Error('handle has no box');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + deltaY / 2, { steps: 4 });
  await page.mouse.move(x, y + deltaY, { steps: 4 });
  await page.mouse.up();
}

test.describe('vertical column length', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    // Device emulation is set per test; one project is enough.
    test.skip(testInfo.project.name !== 'chromium-desktop' || browserName !== 'chromium');
  });

  test.describe('desktop', () => {
    test.use({ viewport: { width: 1440, height: 1000 } });

    test('top and bottom handles set characters per column, from a legacy width box without a jump', async ({ page }) => {
      await seedLegacyVerticalDraft(page);
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
      await selectPoem(page);

      // Direction-dependent handles: vertical shows top/bottom only.
      await expect(page.locator('[data-resize-handle]')).toHaveCount(2);
      await expect(page.locator('[data-resize-handle="left"]')).toHaveCount(0);

      const legacy = await previewColumns(page);
      expect(legacy.join('')).toBe(BODY);
      expect(legacy.length).toBeGreaterThan(1);
      // This legacy box fits the canvas, so its edges are where the handles start.
      const inside = await page.locator('[aria-label="Body"][tabindex="0"]').evaluate((element) => {
        const box = element.parentElement!.getBoundingClientRect();
        const canvas = element.closest('[data-artwork-canvas]')!.getBoundingClientRect();
        return box.top >= canvas.top && box.bottom <= canvas.bottom;
      });
      expect(inside).toBe(true);

      // Pressing and barely moving converts the legacy column length to a
      // height limit. The column length is kept; filling columns to that
      // length (rather than splitting evenly) may need one column fewer, and
      // a hanging mark may add one character to a column.
      const bottom = page.locator('[data-resize-handle="bottom"]');
      const start = (await bottom.boundingBox())!;
      await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
      await page.mouse.down();
      await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2 + 1);
      const converting = await previewColumns(page);
      expect(Math.abs(converting.length - legacy.length)).toBeLessThanOrEqual(1);
      expect(longest(converting)).toBeGreaterThanOrEqual(longest(legacy));
      expect(longest(converting)).toBeLessThanOrEqual(longest(legacy) + 1);
      await page.mouse.up();
      const converted = await savedHeightAfter(page, undefined);
      expect(converted.boxWidth).toBeUndefined();

      // Shorter box: more, shorter columns.
      const poemBox = await page.locator('[aria-label="Body"][tabindex="0"]').boundingBox();
      await dragHandle(page, 'bottom', -poemBox!.height * 0.4);
      await expect.poll(async () => longest(await previewColumns(page))).toBeLessThan(longest(legacy));
      const short = await previewColumns(page);
      const shortSaved = await savedHeightAfter(page, converted.boxHeight);
      expect(shortSaved.boxHeight).toBeLessThan(converted.boxHeight!);
      expect(short.length).toBeGreaterThan(legacy.length);
      expect(short.join('')).toBe(BODY);
      for (const column of short) {
        expect('，。、；：！？」』）'.includes(Array.from(column)[0]), column).toBe(false);
      }

      // Taller from the top edge: fewer, longer columns.
      await dragHandle(page, 'top', -poemBox!.height * 0.5);
      await expect.poll(async () => longest(await previewColumns(page))).toBeGreaterThan(longest(short));
      expect((await previewColumns(page)).length).toBeLessThan(short.length);
      const tall = await savedHeightAfter(page, shortSaved.boxHeight);
      expect(tall.boxHeight).toBeGreaterThan(shortSaved.boxHeight!);

      // Keyboard: Alt+Down adds 2% height, Alt+Up removes it.
      const poem = await selectPoem(page);
      await poem.press('Alt+ArrowDown');
      await expect.poll(async () => (await readSavedPoemPosition(page))?.boxHeight).toBeCloseTo(tall.boxHeight! + 2, 5);
      await poem.press('Alt+ArrowUp');
      await expect.poll(async () => (await readSavedPoemPosition(page))?.boxHeight).toBeCloseTo(tall.boxHeight!, 5);

      // Double-click returns to automatic layout.
      await page.locator('[data-resize-handle="top"]').dblclick();
      await expect.poll(async () => (await readSavedPoemPosition(page))?.boxHeight).toBeUndefined();
      expect((await readSavedPoemPosition(page))?.boxWidth).toBeUndefined();
      await expect.poll(async () => (await previewColumns(page)).length).toBe(1);
    });

    test('handles keep their screen size at every preview zoom', async ({ page }) => {
      await seedLegacyVerticalDraft(page);
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      const slider = page.getByRole('slider', { name: 'Preview Zoom' });
      for (const key of ['Home', 'End'] as const) {
        await slider.focus();
        await slider.press(key);
        await selectPoem(page);
        const handle = page.locator('[data-resize-handle="bottom"]');
        await expect.poll(async () => Math.round((await handle.boundingBox())!.width)).toBe(32);
        const bar = await handle.locator('div').boundingBox();
        expect(Math.round(bar!.width)).toBe(24);
        expect(Math.round(bar!.height)).toBe(6);
      }
    });

    test('export folds the same columns as the preview', async ({ page }, testInfo) => {
      test.setTimeout(90_000);
      await seedLegacyVerticalDraft(page);
      await page.addInitScript((body) => {
        Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
        const glyphs = new Set(Array.from(body));
        const painted: Array<{ text: string; x: number; y: number }> = [];
        (window as typeof window & { __bodyPaint?: typeof painted }).__bodyPaint = painted;
        const original = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (text: string, x: number, y: number, maxWidth?: number) {
          if (this.canvas.width >= 1920 && glyphs.has(text)) {
            // The translation is the layout cell centre, as in the preview SVG.
            const matrix = this.getTransform();
            painted.push({ text, x: matrix.e, y: matrix.f });
          }
          return maxWidth === undefined ? original.call(this, text, x, y) : original.call(this, text, x, y, maxWidth);
        };
      }, BODY);
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
      await selectPoem(page);
      const poemBox = await page.locator('[aria-label="Body"][tabindex="0"]').boundingBox();
      await dragHandle(page, 'bottom', -poemBox!.height * 0.3);
      await savedHeightAfter(page, undefined);
      const preview = await previewColumns(page);

      await page.getByRole('button', { name: 'Export & Share' }).click();
      const dialog = page.getByRole('dialog', { name: 'Export & Share' });
      const downloadEvent = page.waitForEvent('download', { timeout: 45_000 });
      await dialog.getByRole('button', { name: 'Copy image' }).click();
      const download = await downloadEvent;
      const exportPath = await download.path();
      if (exportPath) await testInfo.attach('vertical-column-length-export.png', { path: exportPath, contentType: 'image/png' });

      const painted = await page.evaluate(() => (window as typeof window & { __bodyPaint?: Array<{ text: string; x: number; y: number }> }).__bodyPaint ?? []);
      const exported = new Map<number, Array<{ text: string; y: number }>>();
      for (const glyph of painted) {
        const key = [...exported.keys()].find((candidate) => Math.abs(candidate - glyph.x) <= 0.5) ?? glyph.x;
        exported.set(key, [...(exported.get(key) ?? []), glyph]);
      }
      const exportedColumns = [...exported.entries()].sort((a, b) => b[0] - a[0])
        .map(([, glyphs]) => glyphs.sort((a, b) => a.y - b.y).map((glyph) => glyph.text).join(''));
      expect(exportedColumns).toEqual(preview);
    });
  });

  test.describe('iPhone', () => {
    // Chromium with the iPhone viewport, touch and mobile flags.
    const { defaultBrowserType: _ignored, ...iPhone } = devices['iPhone 13'];
    test.use(iPhone);

    test('bottom handle can be touched and dragged on a phone', async ({ page }) => {
      await seedLegacyVerticalDraft(page);
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
      const poem = page.locator('[aria-label="Body"][tabindex="0"]');
      await expect(poem).toBeVisible();
      const poemBox = (await poem.boundingBox())!;
      await page.touchscreen.tap(poemBox.x + poemBox.width / 2, poemBox.y + poemBox.height / 2);
      const handle = page.locator('[data-resize-handle="bottom"]');
      await expect(handle).toBeVisible();

      // The touch area stays about 32×32 screen px even on a scaled-down canvas.
      const box = (await handle.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(30);
      expect(box.height).toBeGreaterThanOrEqual(30);
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const hit = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest('[data-resize-handle]')?.getAttribute('data-resize-handle') ?? null, [x, y]);
      expect(hit).toBe('bottom');

      const before = await previewColumns(page);
      const client = await page.context().newCDPSession(page);
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', py: number) => client.send('Input.dispatchTouchEvent', {
        type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: py }],
      });
      await touch('touchStart', y);
      const deltaY = -poemBox.height * 0.4;
      for (let step = 1; step <= 6; step += 1) await touch('touchMove', y + (deltaY * step) / 6);
      await touch('touchEnd', y + deltaY);

      await expect.poll(async () => (await readSavedPoemPosition(page))?.boxHeight).toBeGreaterThan(0);
      await expect.poll(async () => (await previewColumns(page)).length).toBeGreaterThan(before.length);
    });
  });
});
