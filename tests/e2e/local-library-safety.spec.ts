import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { parseProjectBundle } from '../../src/cloudProjectBundle';
import { readDraft } from './helpers/readDraft';
import { openPanel } from './helpers/sidebarNavigation';

// Switching between works must never lose an edit or a work's cloud link.
test.use({ viewport: { width: 1440, height: 900 } });
test.setTimeout(60_000);

const NOW = '2026-12-01T12:00:00Z';
type FailureWindow = Window & { __failLibrary?: boolean; __failDraft?: boolean };

/** A signed-in cloud that stores what is uploaded, checked by base revision. */
async function mockCloud(context: BrowserContext) {
  const projects = new Map<string, { id: string; title: string; revision: number; bytes: Buffer }>();
  await context.addInitScript(() => {
    (window as Window & { __INKPOEM_DEV_TEST_ACCOUNT?: unknown }).__INKPOEM_DEV_TEST_ACCOUNT = { userId: 'local-library-owner', token: 'local-library-token' };
  });
  await context.route(/\/api\/me\/projects(?:\/|$)/, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice('/api/me/projects'.length);
    const summary = ({ bytes, ...project }: { id: string; title: string; revision: number; bytes: Buffer }) => ({
      ...project, byteSize: bytes.length, createdAt: NOW, updatedAt: NOW, hasThumbnail: false,
    });
    if (path === '') return route.fulfill({ json: { projects: [...projects.values()].map(summary) } });
    if (path === '/usage') {
      return route.fulfill({ json: { usage: { tier: 'free', projectCount: projects.size, projectLimit: 5,
        usedBytes: 0, byteLimit: 50_000_000, reservedBytes: 0, cleanupBytes: 0 } } });
    }
    const [, id, action] = path.split('/');
    const stored = projects.get(id);
    if (request.method() === 'PUT') {
      if (Number(request.headers()['x-project-revision']) !== (stored?.revision ?? 0)) {
        return route.fulfill({ status: 409, json: { code: 'PROJECT_CONFLICT' } });
      }
      const bytes = request.postDataBuffer()!;
      const project = { id, title: parseProjectBundle(new Uint8Array(bytes)).manifest.title, revision: (stored?.revision ?? 0) + 1, bytes };
      projects.set(id, project);
      return route.fulfill({ status: 201, json: { project: summary(project), replayed: false } });
    }
    if (request.method() === 'DELETE' && stored) {
      projects.delete(id);
      return route.fulfill({ json: { deleted: true } });
    }
    if (action === 'snapshot' && stored) {
      return route.fulfill({ body: stored.bytes, contentType: 'application/octet-stream', headers: { 'X-Project-Revision': String(stored.revision) } });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  return projects;
}

test.beforeEach(async ({ context }) => {
  await context.route('**/api/**', (route) => route.fulfill({ status: 404, json: {} }));
  await context.route('**/api/billing/balance', (route) => route.fulfill({ json: { balance: 0 } }));
  await context.route('**/api/billing/packages', (route) => route.fulfill({ json: { packages: [] } }));
  await context.route('**/api/templates', (route) => route.fulfill({ json: { templates: [] } }));
  await context.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    // Refuse writes to one database, as a full disk does, while a test asks.
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      const flags = window as FailureWindow;
      const name = this.transaction.db.name;
      if ((flags.__failLibrary && name === 'inkpoem-local-works') || (flags.__failDraft && name === 'inkpoem-editor-drafts')) {
        throw new DOMException('Storage is full', 'QuotaExceededError');
      }
      return put.call(this, value, key);
    };
  });
});

const setFailure = (page: Page, flag: '__failLibrary' | '__failDraft', on: boolean) =>
  page.evaluate(([name, value]) => { (window as unknown as Record<string, unknown>)[name as string] = value; }, [flag, on] as const);

type Field = 'title' | 'author';
const draftPoem = async (page: Page) => (await readDraft(page))?.scene.poem as { title: string; author: string } | undefined;
async function type(page: Page, field: Field, value: string) {
  await openPanel(page, 'Content');
  await page.getByRole('textbox', { name: field === 'title' ? 'Title' : 'Author', exact: true }).fill(value);
}
async function edit(page: Page, field: Field, value: string) {
  await type(page, field, value);
  await expect.poll(async () => (await draftPoem(page))?.[field]).toBe(value);
}
/** The stored works as "title / author", oldest first. */
const storedWorks = (page: Page) => page.evaluate(() => new Promise<string[]>((resolve, reject) => {
  const open = indexedDB.open('inkpoem-local-works', 1);
  open.onupgradeneeded = () => { open.result.createObjectStore('works'); open.result.createObjectStore('assets'); };
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const db = open.result;
    const read = db.transaction('works').objectStore('works').getAll();
    read.onsuccess = () => {
      db.close();
      // Exclude the revision-only markers for untouched scenes.
      resolve((read.result.filter(row => row.kind !== 'untouched') as { createdAt: string; scene: { poem: { title: string; author: string } } }[])
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(({ scene }) => scene.poem.title + ' / ' + scene.poem.author));
    };
  };
}));
const saved = (page: Page) => page.getByRole('button', { name: 'Saved', exact: true });
async function saveToCloud(page: Page) {
  await page.getByRole('button', { name: 'Save work', exact: true }).click();
  await expect(saved(page)).toBeVisible();
}
async function startNew(page: Page, confirm: boolean) {
  await page.getByRole('button', { name: 'New', exact: true }).click();
  if (confirm) await page.getByRole('button', { name: 'Keep on this device and start new' }).click();
}
const blank = (page: Page) => expect.poll(async () => (await draftPoem(page))?.title).toBe('');
async function openFromCloud(page: Page, title: string) {
  await page.goto('/library?tab=private', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Continue editing: ' + title, exact: true }).click();
  await page.getByRole('dialog', { name: 'Cloud projects', exact: true }).getByRole('button', { name: 'Open', exact: true }).click();
  await expect(saved(page)).toBeVisible();
}
const localCard = (page: Page, title: string) => page.getByRole('list', { name: 'Works on this device' })
  .getByRole('button', { name: 'Continue editing: ' + title, exact: true });
async function openFromDevice(page: Page, title: string) {
  await page.goto('/library?tab=local', { waitUntil: 'domcontentloaded' });
  await localCard(page, title).click();
  await expect.poll(async () => (await draftPoem(page))?.title).toBe(title);
}

test('reopening a cloud work keeps local edits that were never uploaded', async ({ page, context }) => {
  await mockCloud(context);
  await page.goto('/');
  await edit(page, 'title', 'Cloud poem');
  await edit(page, 'author', 'In the cloud');
  await saveToCloud(page);
  await startNew(page, false);
  await blank(page);
  // Edit the copy that was opened from the cloud, then open it from there again.
  await openFromCloud(page, 'Cloud poem');
  await edit(page, 'author', 'Only on this device');
  await startNew(page, true);
  await blank(page);

  await openFromCloud(page, 'Cloud poem');
  expect(await storedWorks(page)).toContain('Cloud poem / Only on this device');
  await expect(page.getByText('They are kept as a separate work under On this device.', { exact: false }).first()).toBeVisible();
  await expect.poll(() => storedWorks(page)).toEqual(['Cloud poem / Only on this device', 'Cloud poem / In the cloud']);

  await page.goto('/library?tab=local', { waitUntil: 'domcontentloaded' });
  await expect(localCard(page, 'Cloud poem').filter({ hasText: 'Has edits not saved to the cloud' })).toHaveCount(1);
  // The kept copy still belongs to its cloud project and is not shown as saved.
  await localCard(page, 'Cloud poem').filter({ hasText: 'Has edits not saved to the cloud' }).click();
  await expect.poll(async () => (await draftPoem(page))?.author).toBe('Only on this device');
  await expect(page.getByRole('button', { name: 'Save work', exact: true })).toBeEnabled();
});

test('a work saved to the cloud stays one project and one local work', async ({ page, context }) => {
  const projects = await mockCloud(context);
  await page.goto('/');
  await edit(page, 'title', 'Linked poem');
  await edit(page, 'author', 'First');
  await saveToCloud(page);
  await startNew(page, false);
  await blank(page);

  await openFromDevice(page, 'Linked poem');
  await expect(saved(page)).toBeVisible();
  await edit(page, 'author', 'Second');
  await saveToCloud(page);
  expect([...projects.values()].map(({ title, revision }) => title + ' r' + revision)).toEqual(['Linked poem r2']);

  await startNew(page, false);
  await blank(page);
  await openFromCloud(page, 'Linked poem');
  await expect.poll(() => storedWorks(page)).toEqual(['Linked poem / Second']);
});

test('a work whose cloud project was deleted is not shown as saved', async ({ page, context }) => {
  const projects = await mockCloud(context);
  await page.goto('/');
  await edit(page, 'title', 'Deleted poem');
  await saveToCloud(page);
  const [deletedId] = projects.keys();
  await startNew(page, false);
  await blank(page);
  await page.goto('/library?tab=private', { waitUntil: 'domcontentloaded' });
  const row = page.getByRole('listitem').filter({ hasText: 'Deleted poem' });
  await row.getByRole('button', { name: 'Artwork actions: Deleted poem', exact: true }).click();
  await row.getByRole('button', { name: 'Delete cloud project', exact: true }).click();
  await row.getByRole('button', { name: 'Confirm deletion', exact: true }).click();
  await expect(page.getByText('Cloud project deleted.', { exact: true })).toBeVisible();

  // The work is still here, and saving it makes a new project.
  await openFromDevice(page, 'Deleted poem');
  await saveToCloud(page);
  expect([...projects.values()].map(({ title, revision }) => title + ' r' + revision)).toEqual(['Deleted poem r1']);
  expect([...projects.keys()]).not.toContain(deletedId);
});

test('a library copy that fell behind the draft catches up before another work opens', async ({ page }) => {
  await page.goto('/');
  await edit(page, 'title', 'Other work');
  await startNew(page, true);
  await edit(page, 'title', 'Work A');
  await expect.poll(() => storedWorks(page)).toHaveLength(2);
  // The same state as a tab closed between the draft write and the copy.
  await setFailure(page, '__failLibrary', true);
  await edit(page, 'author', 'Last edit');
  expect((await storedWorks(page))[1]).not.toContain('Last edit');

  await openFromDevice(page, 'Other work');
  expect((await storedWorks(page))[1]).toBe('Work A / Last edit');
  await openFromDevice(page, 'Work A');
  await expect.poll(async () => (await draftPoem(page))?.author).toBe('Last edit');
});

test('a work the browser cannot store is not replaced without asking', async ({ page }) => {
  await page.goto('/');
  await setFailure(page, '__failLibrary', true);
  await edit(page, 'title', 'Never stored');
  await startNew(page, true);
  const dialog = page.getByRole('dialog', { name: 'This work was not saved on this device' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Try again' }).click();
  await expect(dialog.getByRole('alert')).toContainText('It still could not be saved.');
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Save as file' }).click();
  expect((await download).suggestedFilename()).toBe('Never stored.inkpoem');
  await expect(dialog.getByRole('status')).toContainText('Saved as a file.');

  await dialog.getByRole('button', { name: 'Stay on this work' }).click();
  await expect(dialog).toBeHidden();
  expect((await draftPoem(page))?.title).toBe('Never stored');

  // Once there is room again, Try again keeps the work and carries on.
  await startNew(page, true);
  await expect(dialog).toBeVisible();
  await setFailure(page, '__failLibrary', false);
  await dialog.getByRole('button', { name: 'Try again' }).click();
  await blank(page);
  await expect(dialog).toBeHidden();
  expect((await storedWorks(page)).filter((work) => work.startsWith('Never stored'))).toHaveLength(1);

  await setFailure(page, '__failLibrary', true);
  await edit(page, 'title', 'Thrown away');
  await startNew(page, true);
  await dialog.getByRole('button', { name: 'Discard the edits and continue' }).click();
  await blank(page);
});

test('opening a work from the library does not drop an edit the draft could not save', async ({ page }) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/');
  await edit(page, 'title', 'Other work');
  await startNew(page, true);
  await edit(page, 'title', 'Work A');
  await setFailure(page, '__failDraft', true);
  await type(page, 'author', 'Unsaved edit');
  await expect(page.getByRole('alert').filter({ hasText: 'have not been saved' })).toBeVisible();
  await page.locator('a[href="/library"]:visible').first().click();
  await page.getByRole('link', { name: 'On this device' }).click();
  await localCard(page, 'Other work').click();

  const dialog = page.getByRole('dialog', { name: 'This work was not saved on this device' });
  await dialog.getByRole('button', { name: 'Stay on this work' }).click();
  await openPanel(page, 'Content');
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Work A');
  await expect(page.getByRole('textbox', { name: 'Author', exact: true })).toHaveValue('Unsaved edit');
});

test('new artworks join the library once they are edited', async ({ page }) => {
  await page.goto('/');
  await edit(page, 'title', 'Real work');
  for (let i = 0; i < 2; i += 1) {
    await page.goto('/library?tab=local', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'New artwork' }).click();
    await blank(page);
  }
  await page.goto('/library?tab=local', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('list', { name: 'Works on this device' }).getByRole('listitem')).toHaveCount(1);
  await page.goto('/');
  await edit(page, 'title', 'Second work');
  await expect.poll(async () => (await storedWorks(page)).map((work) => work.split(' / ')[0])).toEqual(['Real work', 'Second work']);
});
