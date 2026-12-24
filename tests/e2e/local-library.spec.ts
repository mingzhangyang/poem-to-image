import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { readDraft } from './helpers/readDraft';
import { openPanel } from './helpers/sidebarNavigation';

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ context }) => {
  await context.route('**/api/billing/packages', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ packages: [] }) });
  });
  await context.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
    // Use the ordinary download path; the native save picker cannot be driven.
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
  });
});

async function setTitle(page: Page, title: string) {
  await openPanel(page, 'Content');
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill(title);
  await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe(title);
}

const works = (page: Page) => page.getByRole('list', { name: 'Works on this device' });

test('every artwork stays on this device and reopens from the library', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await setTitle(page, 'First local poem');

  await page.goto('/library?tab=local', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'On this device', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'On this device' })).toHaveAttribute('aria-current', 'page');
  const first = works(page).getByRole('button', { name: 'Continue editing: First local poem' });
  await expect(first).toBeVisible();
  await expect(first).toContainText('Open in the editor');

  await page.getByRole('button', { name: 'New artwork' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(async () => (await readDraft(page))?.scene.poem.title).not.toBe('First local poem');
  await setTitle(page, 'Second local poem');

  await page.goto('/library?tab=local', { waitUntil: 'domcontentloaded' });
  await expect(works(page).getByRole('listitem')).toHaveCount(2);
  await works(page).getByRole('button', { name: 'Continue editing: First local poem' }).click();
  await expect(page).toHaveURL(/\/$/);
  await openPanel(page, 'Content');
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('First local poem');

  // Both works are still there, and the second one was not overwritten.
  await page.goto('/library?tab=local', { waitUntil: 'domcontentloaded' });
  await expect(works(page).getByRole('button', { name: 'Continue editing: Second local poem' })).toBeVisible();
  await expect(works(page).getByRole('button', { name: 'Continue editing: First local poem' })).toContainText('Open in the editor');
});

test('a draft saved before local works appears as a work without being edited', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await setTitle(page, 'Older single draft');
  // Remove what this version added, so the stored data looks like before.
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('inkpoem-editor-drafts', 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('documents', 'readwrite');
        const store = tx.objectStore('documents');
        const read = store.get('current');
        read.onsuccess = () => {
          const record = read.result;
          delete record.scene.localWorkId;
          store.put(record, 'current');
        };
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
    });
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase('inkpoem-local-works');
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  });
  const revision = (await readDraft(page))?.revision;

  await page.goto('/library?tab=local', { waitUntil: 'domcontentloaded' });
  await expect(works(page).getByRole('button', { name: 'Continue editing: Older single draft' })).toBeVisible();
  // Adding the ID does not change the revision an open editor checks against.
  await expect.poll(async () => (await readDraft(page))?.revision).toBe(revision);
});

test('a work saved as a file can be opened again as a new work', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await setTitle(page, 'Poem in a file');

  await page.goto('/library?tab=local', { waitUntil: 'domcontentloaded' });
  await works(page).getByRole('button', { name: 'Work actions: Poem in a file' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as file' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Poem in a file.inkpoem');
  const path = await file.path();
  const buffer = await readFile(path);

  await page.locator('input[type="file"]').setInputFiles({ name: 'Poem in a file.inkpoem', mimeType: 'application/octet-stream', buffer });
  await expect(page.getByText('File added to this device.')).toBeVisible();
  await expect(works(page).getByRole('button', { name: 'Continue editing: Poem in a file' })).toHaveCount(2);
});
