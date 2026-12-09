import { expect, test, type Locator, type Page } from '@playwright/test';
import { openPanel } from './helpers/sidebarNavigation';

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ page }) => {
  await page.route('**/api/billing/packages', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ packages: [] }) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
});

interface SavedPoemPosition {
  positionX: number;
  positionY: number;
  boxWidth?: number;
  boxHeight?: number;
  exportLeft?: number;
  exportTop?: number;
}

interface SavedDecorations {
  poemPosition: SavedPoemPosition;
  customTexts: Array<{ boxWidth?: number; boxHeight?: number }>;
}

// IndexedDB is the authoritative Phase 3 document store. The legacy
// localStorage mirror is best-effort and can lag behind the committed scene.
async function readSavedDecorations(page: Page): Promise<SavedDecorations | null> {
  return page.evaluate(() => new Promise<SavedDecorations | null>((resolve, reject) => {
    const open = indexedDB.open('inkpoem-editor-drafts', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction('documents', 'readonly');
      const read = transaction.objectStore('documents').get('current');
      read.onsuccess = () => resolve(read.result?.scene?.decorations ?? null);
      read.onerror = () => reject(read.error);
      transaction.onerror = () => reject(transaction.error);
      transaction.oncomplete = () => db.close();
    };
  }));
}

async function readSavedPoemPosition(page: Page): Promise<SavedPoemPosition | null> {
  return (await readSavedDecorations(page))?.poemPosition ?? null;
}

// A default horizontal poem occupies the full frame and is correctly clamped
// at x=50. Narrow it using the real keyboard resize path before movement tests.
async function narrowPoemBox(page: Page, handle: Locator): Promise<void> {
  await handle.focus();
  for (let index = 0; index < 12; index += 1) {
    await handle.press('Alt+ArrowLeft');
  }
  await expect.poll(async () => (await readSavedPoemPosition(page))?.boxWidth ?? 100).toBeLessThan(80);
}

for (const zoom of [70, 100, 200] as const) {
  test(`first Alt+Left width of poem and custom text is correct at ${zoom}% preview zoom`, async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const slider = page.getByRole('slider', { name: 'Preview Zoom' });
    if (zoom !== 100) {
      await slider.focus();
      await slider.press(zoom === 70 ? 'Home' : 'End');
    }
    await expect(slider).toHaveValue(String(zoom));

    const poem = page.locator('[aria-label="Body"][tabindex="0"]');
    await expect(poem).toBeVisible();
    const poemDimensions = await poem.evaluate((element) => {
      const box = element.parentElement as HTMLElement;
      const frame = box.parentElement as HTMLElement;
      return {
        box: box.getBoundingClientRect().width,
        frame: frame.clientWidth * (frame.getBoundingClientRect().width / frame.offsetWidth),
      };
    });
    const expectedPoemWidth = Math.max(5, Math.min(100,
      Math.max(5, Math.min(100, poemDimensions.box / poemDimensions.frame * 100)) - 2,
    ));
    await poem.focus();
    await poem.press('Alt+ArrowLeft');
    await expect.poll(async () => (await readSavedPoemPosition(page))?.boxWidth)
      .toBeCloseTo(expectedPoemWidth, 2);

    await openPanel(page, 'Decor');
    await page.getByRole('button', { name: 'Add Text Box' }).click();
    const customText = page.locator('[aria-label="Custom text element"][tabindex="0"]');
    await expect(customText).toBeVisible();
    const customDimensions = await customText.evaluate((element) => {
      const box = element.parentElement as HTMLElement;
      const frame = box.parentElement as HTMLElement;
      return {
        box: box.getBoundingClientRect().width,
        frame: frame.clientWidth * (frame.getBoundingClientRect().width / frame.offsetWidth),
      };
    });
    const expectedCustomWidth = Math.max(5, Math.min(100,
      Math.max(5, Math.min(100, customDimensions.box / customDimensions.frame * 100)) - 2,
    ));
    await customText.focus();
    await customText.press('Alt+ArrowLeft');
    await expect.poll(async () => (await readSavedDecorations(page))?.customTexts[0]?.boxWidth)
      .toBeCloseTo(expectedCustomWidth, 2);
  });
}

test('poem arrow-key positioning is zoom-independent and restores across reload', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const poemHandle = page.locator('[aria-label="Body"][tabindex="0"]');
  await expect(poemHandle).toBeVisible();
  await narrowPoemBox(page, poemHandle);

  const getPercentPosition = () => poemHandle.evaluate((element) => ({
    x: Number.parseFloat((element.parentElement as HTMLElement).style.left),
    y: Number.parseFloat((element.parentElement as HTMLElement).style.top),
  }));
  const original = await getPercentPosition();
  await poemHandle.focus();
  await poemHandle.press('ArrowRight');
  await poemHandle.press('Shift+ArrowDown');
  const moved = await getPercentPosition();
  expect(moved.x - original.x).toBeCloseTo(1, 5);
  expect(moved.y - original.y).toBeCloseTo(3, 5);

  await page.getByRole('button', { name: /Zoom in/i }).click();
  await poemHandle.focus();
  await poemHandle.press('ArrowLeft');
  const zoomed = await getPercentPosition();
  expect(zoomed.x).toBeCloseTo(original.x, 5);
  expect(zoomed.y).toBeCloseTo(moved.y, 5);

  await expect.poll(async () => {
    const position = await readSavedPoemPosition(page);
    return position ? [position.positionX, position.positionY] : null;
  }).toEqual([zoomed.x, zoomed.y]);

  await page.reload({ waitUntil: 'domcontentloaded' });
  const reloaded = page.locator('[aria-label="Body"][tabindex="0"]');
  await expect(reloaded).toBeVisible();
  const restored = await reloaded.evaluate((element) => ({
    x: Number.parseFloat((element.parentElement as HTMLElement).style.left),
    y: Number.parseFloat((element.parentElement as HTMLElement).style.top),
  }));
  expect(restored.x).toBeCloseTo(zoomed.x, 5);
  expect(restored.y).toBeCloseTo(zoomed.y, 5);
});

test('dragging poem position at enlarged zoom preserves normalized coordinates', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const poem = page.locator('[aria-label="Body"][tabindex="0"]');
  await expect(poem).toBeVisible();
  await narrowPoemBox(page, poem);
  await page.getByRole('button', { name: /Zoom in/i }).click();
  const holder = poem.locator('..');

  const before = await holder.evaluate((el) => ({
    x: Number.parseFloat((el as HTMLElement).style.left),
    y: Number.parseFloat((el as HTMLElement).style.top),
  }));
  const inner = await poem.boundingBox();
  const frame = await page.locator('div[aria-label="Body"]').evaluate((el) => {
    const parent = el.closest('.absolute.z-10.pointer-events-none')?.parentElement as HTMLElement | null;
    const rect = parent?.getBoundingClientRect();
    return rect ? { width: rect.width, height: rect.height } : null;
  });
  expect(inner).not.toBeNull();
  expect(frame).not.toBeNull();
  const startX = inner!.x + inner!.width / 2;
  const startY = inner!.y + inner!.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 20, startY + 10, { steps: 4 });
  await page.mouse.up();

  const after = await holder.evaluate((el) => ({
    x: Number.parseFloat((el as HTMLElement).style.left),
    y: Number.parseFloat((el as HTMLElement).style.top),
  }));
  expect(after.x).toBeGreaterThan(before.x);
  expect(after.y).toBeGreaterThan(before.y);
  expect(after.x - before.x).toBeCloseTo(20 / frame!.width * 100, 0);
  expect(after.y - before.y).toBeCloseTo(10 / frame!.height * 100, 0);

  await expect.poll(async () => {
    const position = await readSavedPoemPosition(page);
    return position !== null && position.exportLeft !== undefined && position.exportTop !== undefined;
  }).toBe(true);

  // Drag commit measures the rendered DOM box and persists that center, which
  // can differ slightly from the transient CSS percentage read above. Use the
  // committed center as the baseline for the exact keyboard nudge.
  const dragged = (await readSavedPoemPosition(page))!;
  expect(dragged.positionX).toBeGreaterThan(before.x);
  expect(dragged.positionY).toBeGreaterThan(before.y);
  expect(dragged.positionX - before.x).toBeCloseTo(20 / frame!.width * 100, 0);
  expect(dragged.positionY - before.y).toBeCloseTo(10 / frame!.height * 100, 0);
  // Wait for the preview to reflect the committed center before moving again.
  await expect(async () => {
    const position = await holder.evaluate((el) => ({
      x: Number.parseFloat((el as HTMLElement).style.left),
      y: Number.parseFloat((el as HTMLElement).style.top),
    }));
    expect(position.x).toBeCloseTo(dragged.positionX, 3);
    expect(position.y).toBeCloseTo(dragged.positionY, 3);
  }).toPass({ timeout: 5000 });

  // Dragging records an explicit preview top-left for Canvas export. A later
  // keyboard move must clear this old anchor or export ignores the new center.
  await poem.focus();
  await poem.press('ArrowRight');
  await expect(async () => {
    const position = await readSavedPoemPosition(page);
    expect(position).not.toBeNull();
    expect(position!.exportLeft).toBeUndefined();
    expect(position!.exportTop).toBeUndefined();
    expect(position!.positionX).toBeCloseTo(dragged.positionX + 1, 3);
    expect(position!.positionY).toBeCloseTo(dragged.positionY, 3);
    expect(position!.boxWidth).toBe(dragged.boxWidth);
  }).toPass({ timeout: 5000 });
});

test('poem and custom text have four resize edges and independent persisted sizes', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const poem = page.locator('[aria-label="Body"][tabindex="0"]');
  await expect(poem).toBeVisible();
  await poem.focus();
  await expect(poem.locator('[data-textbox-resize-side]')).toHaveCount(4);
  await poem.press('Alt+ArrowDown');
  await expect.poll(async () => (await readSavedPoemPosition(page))?.boxHeight ?? 0).toBeGreaterThan(0);
  const poemHeight = (await readSavedPoemPosition(page))?.boxHeight;
  await poem.press('Alt+ArrowLeft');
  await expect.poll(async () => (await readSavedPoemPosition(page))?.boxWidth ?? 100).toBeLessThan(100);
  expect((await readSavedPoemPosition(page))?.boxHeight).toBe(poemHeight);

  await openPanel(page, 'Decor');
  await page.getByRole('button', { name: 'Add Text Box' }).click();
  const custom = page.locator('[aria-label="Custom text element"][tabindex="0"]');
  await expect(custom).toBeVisible();
  await custom.focus();
  await expect(custom.locator('[data-textbox-resize-side]')).toHaveCount(4);
  await custom.press('Alt+ArrowRight');
  await expect.poll(async () => (await readSavedDecorations(page))?.customTexts[0]?.boxWidth ?? 0).toBeGreaterThan(0);
  const width = (await readSavedDecorations(page))?.customTexts[0]?.boxWidth;
  const bottom = custom.locator('[data-textbox-resize-side="bottom"]');
  const rect = await bottom.boundingBox();
  expect(rect).not.toBeNull();
  await page.mouse.move(rect!.x + rect!.width / 2, rect!.y + rect!.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect!.x + rect!.width / 2, rect!.y + rect!.height / 2 + 30, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await readSavedDecorations(page))?.customTexts[0]?.boxHeight ?? 0).toBeGreaterThan(0);
  expect((await readSavedDecorations(page))?.customTexts[0]?.boxWidth).toBe(width);
  await custom.locator('[data-textbox-resize-side="top"]').dblclick();
  await expect.poll(async () => (await readSavedDecorations(page))?.customTexts[0]?.boxHeight).toBeUndefined();
  expect((await readSavedDecorations(page))?.customTexts[0]?.boxWidth).toBe(width);
});
