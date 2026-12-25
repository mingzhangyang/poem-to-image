import { expect, test, type Page } from '@playwright/test';
import { openPanel, openPoemEditor } from './helpers/sidebarNavigation';
import { readDraft } from './helpers/readDraft';

const POEM = '床前明月光，\n疑是地上霜。\n举头望明月，\n低头思故乡。';

const bodyCanvas = (page: Page) => page.locator('[data-poem-section="body"] canvas[data-handwriting-layout]');
const bodySize = (page: Page) => bodyCanvas(page).evaluate((node) => [node.style.width, node.style.height].join());
/** A sum over the canvas, enough to tell one drawing from another. */
const drawing = (page: Page) => bodyCanvas(page).evaluate((node: HTMLCanvasElement) => {
  const { data } = node.getContext('2d')!.getImageData(0, 0, node.width, node.height);
  let sum = node.width * 31 + node.height;
  for (let i = 3; i < data.length; i += 4) sum = (sum * 33 + data[i]) % 2147483647;
  return sum;
});
const openBody = (page: Page) => page.getByRole('group', { name: 'Typography', exact: true })
  .getByRole('button', { name: 'Body', exact: true }).click();
async function writePoem(page: Page, text: string) {
  await openPoemEditor(page);
  const editor = page.getByRole('dialog', { name: 'Poem Editor' });
  await editor.getByPlaceholder('Enter your poem here...').fill(text);
  await editor.getByRole('button', { name: 'Done' }).click();
}

async function openEditor(page: Page) {
  await page.route('**/api/billing/packages', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ packages: [] }),
  }));
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await writePoem(page, POEM);
}

test('章法 is offered for vertical handwriting, sets its own spacing and survives a reload', async ({ page }) => {
  await openEditor(page);
  const compose = page.getByRole('checkbox', { name: 'Compose as calligraphy' });
  await openPanel(page, 'Typography');
  await page.getByRole('button', { name: 'Vertical', exact: true }).click();
  await expect(compose).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Font Family' }).selectOption({ label: 'Brush handwriting · Graceful (after Wang Xizhi and Zhao Mengfu)' });
  await expect(compose).not.toBeChecked();
  await expect(bodyCanvas(page)).toBeVisible();
  const evenSize = await bodySize(page);

  await compose.check();
  await expect.poll(() => bodySize(page)).not.toBe(evenSize);
  await expect(bodyCanvas(page)).toHaveAttribute('aria-label', POEM.replaceAll('\n', ''));
  await openBody(page);
  await expect(page.getByText('Calligraphy composition sets the spacing.')).toBeVisible();
  await expect(page.getByRole('slider', { name: /Character spacing|Line spacing/ })).toHaveCount(0);
  await expect.poll(async () => (await readDraft(page))?.scene.poemStyle).toMatchObject({ bodyCalligraphyLayout: true });

  // Opening the draft again shows the same writing and does not touch the saved document.
  const saved = await readDraft(page);
  const before = await drawing(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => drawing(page)).toBe(before);
  await page.waitForTimeout(1500);
  expect((await readDraft(page))?.scene).toEqual(saved?.scene);

  // Other text keeps the even layout and says why; Chinese text is composed again.
  await writePoem(page, '写 A 字');
  await openPanel(page, 'Typography');
  await expect(page.getByText('The body contains text other than Chinese characters')).toBeVisible();
  await expect(bodyCanvas(page)).toHaveAttribute('aria-label', /A/);
  await writePoem(page, POEM);
  await expect.poll(() => drawing(page)).toBe(before);

  await openPanel(page, 'Typography');
  await compose.uncheck();
  await expect.poll(() => bodySize(page)).toBe(evenSize);
  await openBody(page);
  await expect(page.getByRole('slider', { name: /Character spacing|Line spacing/ })).toHaveCount(2);
});

test('书风 can be chosen for the card and for one part, and survives a reload', async ({ page }) => {
  await openEditor(page);
  await openPanel(page, 'Typography');
  const card = page.getByRole('combobox', { name: 'Font Family', exact: true });
  await expect(card.locator('optgroup[label="Handwriting"] option')).toHaveCount(8);
  await card.selectOption({ label: 'Brush handwriting · Graceful (after Wang Xizhi and Zhao Mengfu)' });
  await expect(bodyCanvas(page)).toBeVisible();
  await page.waitForTimeout(500);
  const graceful = await drawing(page);

  await card.selectOption({ label: 'Brush handwriting · Robust (after Yan Zhenqing)' });
  await expect.poll(() => drawing(page)).not.toBe(graceful);
  await page.waitForTimeout(500);
  const robust = await drawing(page);

  // The body may differ from the rest of the card.
  await openBody(page);
  const body = page.getByRole('combobox', { name: 'Font Family · Body' });
  await body.selectOption({ label: 'Brush handwriting · Slender (after Slender Gold)' });
  await expect(page.getByText('Slender strokes are very thin')).toBeVisible();
  await expect.poll(() => drawing(page)).not.toBe(robust);
  await page.waitForTimeout(500);
  const slender = await drawing(page);
  await expect.poll(async () => (await readDraft(page))?.scene.poemStyle?.bodyFontFamily).toContain('shoujin');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => drawing(page)).toBe(slender);
  await openPanel(page, 'Typography');
  await expect(card.locator('option:checked')).toHaveText('Brush handwriting · Robust (after Yan Zhenqing)');
  await openBody(page);
  await body.selectOption('');
  await expect.poll(() => drawing(page)).toBe(robust);
});
