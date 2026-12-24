import { devices, expect, test, type Page } from '@playwright/test';

// Chromium with an iPhone user agent and a stubbed share sheet. This checks
// which path a save takes; the sheet itself needs a real iPhone.
const { userAgent, viewport, hasTouch, isMobile } = devices['iPhone 15'];
test.use({ userAgent, viewport, hasTouch, isMobile });

const shareId = 'ABCDEF123456';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

type Behavior = 'allow' | 'strict' | 'cancel' | 'deny';
interface SharedFile { name: string; type: string; signature: number[] }
type ShareWindow = Window & { __shared: SharedFile[]; __shareCalls: number };

/** `strict` only opens the sheet within the tap's own task, like a browser
 * whose tap has expired by the time the image is ready. */
async function stubShareSheet(page: Page, behavior: Behavior) {
  await page.addInitScript((mode) => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
    const state = window as unknown as ShareWindow;
    state.__shared = [];
    state.__shareCalls = 0;
    let inTap = false;
    window.addEventListener('click', () => { inTap = true; setTimeout(() => { inTap = false; }, 0); }, true);
    Object.defineProperty(navigator, 'canShare', {
      configurable: true, value: ({ files }: ShareData) => !!files?.length,
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async ({ files }: ShareData) => {
        state.__shareCalls++;
        if (mode === 'cancel') throw new DOMException('Dismissed', 'AbortError');
        if (mode === 'deny' || (mode === 'strict' && !inTap)) throw new DOMException('No tap', 'NotAllowedError');
        for (const file of files ?? []) {
          const signature = [...new Uint8Array(await file.slice(0, 4).arrayBuffer())];
          state.__shared.push({ name: file.name, type: file.type, signature });
        }
      },
    });
  }, behavior);
  await page.route('**/api/billing/packages', (route) => route.fulfill({
    contentType: 'application/json', body: '{"packages":[]}',
  }));
}

const shared = (page: Page) => page.evaluate(() => (window as unknown as ShareWindow).__shared);
const shareCalls = (page: Page) => page.evaluate(() => (window as unknown as ShareWindow).__shareCalls);

function recordDownloads(page: Page): string[] {
  const names: string[] = [];
  page.on('download', (download) => names.push(download.suggestedFilename()));
  return names;
}

async function openEditorSave(page: Page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Works', exact: true }).click();
  const save = page.getByRole('dialog', { name: /Export|Works/ }).getByRole('button', { name: 'Save Image' });
  await expect(save).toBeVisible();
  return save;
}

async function openSharedArtwork(page: Page) {
  await page.route('**/api/shares/' + shareId, (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({
      id: shareId, title: 'Night Rain', author: 'Poet', createdAt: '2026-10-28T18:00:00Z',
      url: '/s/' + shareId, imageUrl: '/s/' + shareId + '/image.png', cardUrl: '/s/' + shareId + '/card.jpg',
    }),
  }));
  await page.route('**/s/' + shareId + '/image.png', (route) => route.fulfill({ contentType: 'image/png', body: png }));
  await page.goto('/s/' + shareId, { waitUntil: 'domcontentloaded' });
  const save = page.getByRole('link', { name: 'Download image' });
  await expect(save).toBeVisible();
  return save;
}

test('the editor hands iPhone the image through the share sheet', async ({ page }) => {
  test.setTimeout(90_000);
  await stubShareSheet(page, 'allow');
  const downloads = recordDownloads(page);
  const save = await openEditorSave(page);
  await save.click();
  await expect.poll(async () => (await shared(page)).length, { timeout: 45_000 }).toBe(1);
  const [file] = await shared(page);
  expect(file.name).toMatch(/\.png$/);
  expect(file.type).toBe('image/png');
  expect(file.signature).toEqual([0x89, 0x50, 0x4e, 0x47]);
  await expect(page.getByText('Exported successfully!')).toBeVisible();
  expect(downloads).toEqual([]);
});

test('an image that outlasts the tap is saved by a second tap', async ({ page }) => {
  test.setTimeout(90_000);
  await stubShareSheet(page, 'strict');
  const downloads = recordDownloads(page);
  const save = await openEditorSave(page);
  await save.click();
  await expect(page.getByText('The image is ready. Tap Save Image again.')).toBeVisible({ timeout: 45_000 });
  expect(await shared(page)).toEqual([]);
  await save.click();
  await expect.poll(async () => (await shared(page)).length).toBe(1);
  expect(await shareCalls(page)).toBe(2);
  expect(downloads).toEqual([]);
});

test('dismissing the share sheet does not download a file', async ({ page }) => {
  test.setTimeout(90_000);
  await stubShareSheet(page, 'cancel');
  const downloads = recordDownloads(page);
  const save = await openEditorSave(page);
  await save.click();
  await expect.poll(() => shareCalls(page), { timeout: 45_000 }).toBe(1);
  await expect(save).toBeEnabled();
  await expect(page.getByText('Exported successfully!')).toHaveCount(0);
  expect(downloads).toEqual([]);
});

test('a browser that always refuses the share sheet still downloads', async ({ page }) => {
  test.setTimeout(90_000);
  await stubShareSheet(page, 'deny');
  const save = await openEditorSave(page);
  await save.click();
  await expect(page.getByText('The image is ready. Tap Save Image again.')).toBeVisible({ timeout: 45_000 });
  const download = page.waitForEvent('download');
  await save.click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
});

test('the mobile toolbar shares the image and asks for a second tap when needed', async ({ page }) => {
  test.setTimeout(90_000);
  await stubShareSheet(page, 'strict');
  const downloads = recordDownloads(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const toolbar = page.locator('.preview-toolbar');
  const share = toolbar.getByRole('button', { name: 'Share Image' });
  await expect(toolbar.getByRole('button', { name: 'Save Image' })).toHaveCount(0);
  // It must not look selected next to undo and redo.
  await expect(share).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await share.click();
  await expect(page.getByText('The image is ready. Tap Share again.')).toBeVisible({ timeout: 45_000 });
  await share.click();
  await expect.poll(async () => (await shared(page)).length).toBe(1);
  expect((await shared(page))[0].signature).toEqual([0x89, 0x50, 0x4e, 0x47]);
  expect(downloads).toEqual([]);
});

test('sharing downloads the image when the share sheet stays refused', async ({ page }) => {
  test.setTimeout(90_000);
  await stubShareSheet(page, 'deny');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const share = page.locator('.preview-toolbar').getByRole('button', { name: 'Share Image' });
  await share.click();
  await expect(page.getByText('The image is ready. Tap Share again.')).toBeVisible({ timeout: 45_000 });
  const download = page.waitForEvent('download');
  await share.click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
});

test('a shared artwork page saves through the share sheet', async ({ page }) => {
  await stubShareSheet(page, 'allow');
  const downloads = recordDownloads(page);
  const save = await openSharedArtwork(page);
  await save.click();
  await expect.poll(() => shared(page)).toEqual([
    { name: 'Night Rain.png', type: 'image/png', signature: [0x89, 0x50, 0x4e, 0x47] },
  ]);
  expect(downloads).toEqual([]);
});

test('a shared artwork that loads slowly is saved by a second tap', async ({ page }) => {
  await stubShareSheet(page, 'strict');
  const downloads = recordDownloads(page);
  const save = await openSharedArtwork(page);
  await save.click();
  await expect(page.getByText('The image is ready. Tap Download image again.')).toBeVisible();
  await save.click();
  await expect.poll(async () => (await shared(page)).length).toBe(1);
  expect(downloads).toEqual([]);
});

test.describe('other devices', () => {
  test.use({ userAgent: devices['Pixel 7'].userAgent });

  test('share from the mobile toolbar when they can share files', async ({ page }) => {
    test.setTimeout(90_000);
    await stubShareSheet(page, 'allow');
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.locator('.preview-toolbar').getByRole('button', { name: 'Share Image' }).click();
    await expect.poll(async () => (await shared(page)).length, { timeout: 45_000 }).toBe(1);
  });

  test('keep the plain download even when they can share files', async ({ page }) => {
    await stubShareSheet(page, 'allow');
    const save = await openSharedArtwork(page);
    const download = page.waitForEvent('download');
    await save.click();
    expect((await download).suggestedFilename()).toBe('Night Rain.png');
    expect(await shareCalls(page)).toBe(0);
  });
});
