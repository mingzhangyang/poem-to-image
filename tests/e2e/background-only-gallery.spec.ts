import { expect, test } from '@playwright/test';
import type { EditorDraftState } from '../../src/editorDraftStore';
import { openPanel } from './helpers/sidebarNavigation';
import { readDraft } from './helpers/readDraft';

const image = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGP0XhDPAANMDEgANwcAQWQBUlRTZ6oAAAAASUVORK5CYII=',
  'base64',
);

test('background-only selection preserves all other draft fields and uploaded assets', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'chromium-mobile', 'Full document regression uses desktop controls');
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.route('**/api/billing/packages', route => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ packages: [] }),
  }));
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    if (!localStorage.getItem('poem-to-image.language')) localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, 'Content');
  await page.getByRole('button', { name: 'Open Editor' }).click();
  const editor = page.getByRole('dialog', { name: 'Poem Editor' });
  await editor.getByPlaceholder('Title').fill('P2-A protected poem');
  await editor.getByPlaceholder('Enter your poem here...').fill('A quiet river\nAnd a distant moon');
  await editor.getByRole('button', { name: 'Done' }).click();
  await openPanel(page, 'Size');
  await page.getByRole('combobox', { name: 'Preset Sizes' }).selectOption('print-card');
  await openPanel(page, 'Typography');
  await page.getByRole('combobox', { name: 'Font Family' }).selectOption('"Ma Shan Zheng", cursive');
  await page.getByRole('button', { name: 'Vertical', exact: true }).click();
  await openPanel(page, 'Size');
  await page.getByRole('checkbox', { name: 'Show Border' }).check();
  await openPanel(page, 'Decor');
  await page.getByRole('button', { name: 'Signature', exact: true }).click();
  await page.getByPlaceholder('Signature Text').fill('My handwriting');
  await page.getByLabel('Upload Logo').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: image });
  await expect.poll(async () => (await readDraft(page))?.scene.decorations.logos[0]?.imageUrl).toMatch(/^draft-asset:/);

  // Create an actual user seal in a supported locale, then return to the
  // English controls. Language changes must preserve explicitly edited fields.
  await openPanel(page, 'Settings');
  await page.getByRole('button', { name: '简体中文', exact: true }).click();
  await openPanel(page, '装饰');
  await page.getByRole('checkbox', { name: '显示印章' }).check();
  await page.getByRole('textbox', { name: '印章文字' }).fill('山水清音');
  await openPanel(page, '设置');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await openPanel(page, 'Templates');

  const scene = async () => (await readDraft(page))?.scene as unknown as EditorDraftState | undefined;
  await expect.poll(async () => (await scene())?.decorations.stamp.text).toBe('山水清音');
  const before = (await scene())!;
  expect(before.poem.title).toBe('P2-A protected poem');
  expect(before.presetSize).toBe('print-card');
  expect(before.typography.writingMode).toBe('vertical-rl');
  expect(before.decorations.showBorder).toBe(true);
  expect(before.decorations.showStamp).toBe(true);
  expect(before.decorations.signatures?.[0]?.text).toBe('My handwriting');
  const withoutBackground = ({ background: _background, ...other }: EditorDraftState) => other;

  const selectBackground = async (name: RegExp) => {
    await page.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
    const gallery = page.getByRole('dialog', { name: 'Built-in backgrounds' });
    await gallery.getByRole('button', { name }).click();
    await expect(gallery).toBeHidden();
  };
  await selectBackground(/Autumn Moon over Xunyang/);
  await expect.poll(async () => (await scene())?.background.backgroundImage).toBe('/template-backgrounds/xunyang-autumn-moon.webp');
  expect(withoutBackground((await scene())!)).toEqual(withoutBackground(before));
  await selectBackground(/Bluebird Manuscript/);
  await expect.poll(async () => (await scene())?.background.backgroundImage).toBe('/template-backgrounds/bluebird-manuscript.webp');
  expect(withoutBackground((await scene())!)).toEqual(withoutBackground(before));

  const undo = page.getByRole('button', { name: 'Undo' });
  const redo = page.getByRole('button', { name: 'Redo' });
  await undo.click();
  await expect.poll(async () => (await scene())?.background.backgroundImage).toBe('/template-backgrounds/xunyang-autumn-moon.webp');
  expect(withoutBackground((await scene())!)).toEqual(withoutBackground(before));
  await redo.click();
  await expect.poll(async () => (await scene())?.background.backgroundImage).toBe('/template-backgrounds/bluebird-manuscript.webp');
  expect(withoutBackground((await scene())!)).toEqual(withoutBackground(before));

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByLabel('Logo element').getByRole('img', { name: 'Logo' })).toHaveAttribute('src', /^blob:/);
  await expect(page.getByLabel('Signature element')).toBeVisible();
  await openPanel(page, 'Templates');
  await expect(page.getByRole('region', { name: 'Built-in backgrounds' }).getByRole('button', { name: /Bluebird Manuscript/ })).toHaveAttribute('aria-pressed', 'true');
});
