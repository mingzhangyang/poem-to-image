import { expect, test, type Page } from '@playwright/test';
import type { DraftSync } from '../../src/localWorks/draftSync';
import type { LocalEditorDraftState } from '../../src/editorDraft/format';

declare global {
  interface Window {
    library: typeof import('../../src/localWorks/store');
    drafts: typeof import('../../src/editorDraft/database');
    syncLibrary: typeof import('../../src/localWorks/draftSync').syncDraftToLibrary;
    scene: (title: string, revision: number, id?: string) => LocalEditorDraftState;
    resumeLibrary: () => Promise<number | DraftSync>;
  }
}

// Use Vite's real storage modules in same-origin tabs without editor autosaves.
async function setup(page: Page) {
  await page.route('**/storage-test', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto('/storage-test');
  await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    window.library = await load('/src/localWorks/store.ts');
    window.drafts = await load('/src/editorDraft/database.ts');
    window.syncLibrary = (await load('/src/localWorks/draftSync.ts')).syncDraftToLibrary;
    const { createDefaultEditorDocument } = await load('/src/editor/defaultDocument.ts');
    window.scene = (title, revision, id = 'work-aaa') => {
      const doc = createDefaultEditorDocument('en', true);
      doc.poem.title = title;
      doc.background.backgroundType = 'image';
      doc.background.backgroundImage = 'data:image/png;base64,' + btoa(title);
      return { ...doc, localWorkId: id, work: {
        accountId: 'owner', id: '00000000-0000-4000-8000-000000000001',
        revision, title, clean: revision === 1,
      } };
    };
  });
}

// Delay just the library connection callback, after the draft transaction has
// committed. No mock transactions, sleeps, or changes to the other tab.
async function pauseLibraryOpen(page: Page, operation: 'save' | 'sync' = 'save') {
  await page.evaluate(action => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name, version) => {
      const request = open(name, version);
      if (name === window.library.LOCAL_WORKS_DB) {
        indexedDB.open = open;
        request.addEventListener('success', event => {
          event.stopImmediatePropagation();
          window.resumeLibrary = () => {
            request.dispatchEvent(new Event('success'));
            return pending;
          };
          resolve();
        }, { once: true });
      }
      return request;
    };
    const pending = action === 'sync' ? window.syncLibrary() : window.drafts.saveEditorDraft(window.scene('old', 1), 0);
    pending.catch(reject);
  }), operation);
}

const snapshot = (page: Page) => page.evaluate(async () => {
  const { record, blobs } = await window.library.readLocalWork('work-aaa');
  return { record, images: await Promise.all([...blobs.values()].map(blob => blob.text())) };
});

test('a late mirror cannot roll back a work after another tab saves and switches', async ({ page, context }) => {
  const other = await context.newPage();
  await Promise.all([setup(page), setup(other)]);
  await pauseLibraryOpen(page);
  expect(await other.evaluate(() => window.drafts.saveEditorDraft(window.scene('new', 2), 1))).toBe(2);
  const saved = await snapshot(other);
  expect(saved).toMatchObject({ record: { draftRevision: 2, cloud: { revision: 2, clean: false } }, images: ['new'] });
  expect(await other.evaluate(() => window.syncLibrary())).toEqual({ id: 'work-aaa', kept: true });
  await other.evaluate(() => window.drafts.saveEditorDraft(window.scene('B', 3, 'work-bbb'), 2));
  expect(await page.evaluate(() => window.resumeLibrary())).toBe(1);
  expect(await other.evaluate(() => window.syncLibrary())).toEqual({ id: 'work-bbb', kept: true });
  expect(await snapshot(other)).toEqual(saved);
});

test('a delayed save cannot recreate a deleted work or its blobs', async ({ page, context }) => {
  const other = await context.newPage();
  await Promise.all([setup(page), setup(other)]);
  await pauseLibraryOpen(page);
  // Catch up the first revision, switch away, then delete the copy.
  await other.evaluate(async () => {
    await window.syncLibrary();
    await window.library.readLocalWork('work-aaa');
    await window.drafts.saveEditorDraft(window.scene('B', 2, 'work-bbb'), 1);
    await window.library.deleteLocalWork('work-aaa');
  });
  expect(await page.evaluate(() => window.resumeLibrary())).toBe(1);
  await setup(other);
  const result = await other.evaluate(async () => {
    const { listLocalWorks, LOCAL_WORKS_DB, WORK_ASSET_STORE } = window.library;
    await window.syncLibrary();
    const works = (await listLocalWorks()).map(work => work.id);
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const open = indexedDB.open(LOCAL_WORKS_DB);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const read = db.transaction(WORK_ASSET_STORE).objectStore(WORK_ASSET_STORE).getAllKeys();
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
        db.close();
      };
    });
    return { works, keys };
  });
  expect(result).toEqual({ works: ['work-bbb'], keys: [['work-bbb', expect.any(String)]] });
});

test('only one tab can commit from the same draft revision', async ({ page, context }) => {
  const other = await context.newPage();
  await Promise.all([setup(page), setup(other)]);
  const results = await Promise.all([page, other].map((tab, index) => tab.evaluate(async title => {
    try {
      await window.drafts.saveEditorDraft(window.scene(title, 1), 0);
      return title;
    } catch (error) { return (error as Error).message; }
  }, 'tab-' + index)));
  const draft = await page.evaluate(async () => (await window.drafts.readStoredDraft()).record!);
  expect(results.sort()).toEqual(['DRAFT_CONFLICT', draft.scene.poem.title]);
  expect(await snapshot(other)).toMatchObject({
    record: { scene: { poem: draft.scene.poem }, draftRevision: 1, cloud: draft.scene.work },
    images: [draft.scene.poem.title],
  });
});

test('imports can acquire a revision, but retries and stale deletes cannot change it', async ({ page }) => {
  await setup(page);
  const createdAt = await page.evaluate(async () => {
    const { saveLocalWork, readLocalWork } = window.library;
    const doc = window.scene('import', 1);
    doc.background.backgroundImage = null;
    await saveLocalWork('work-aaa', doc, new Map());
    const imported = await readLocalWork('work-aaa');
    await window.drafts.saveEditorDraft(window.scene('edited', 2), 0);
    return imported.record.createdAt;
  });
  const saved = await snapshot(page);
  expect(saved.record).toMatchObject({ createdAt, draftRevision: 1, cloud: { clean: false } });
  await page.evaluate(async () => {
    const doc = window.scene('retry', 1);
    doc.background.backgroundImage = null;
    await window.library.saveLocalWork('work-aaa', doc, new Map(), { draftRevision: 1 });
  });
  await expect(page.evaluate(() => window.library.deleteLocalWork('work-aaa', null))).rejects.toThrow('LOCAL_WORK_CONFLICT');
  await expect(page.evaluate(() => window.library.saveLocalWork('work-aaa', window.scene('file', 1), new Map())))
    .rejects.toThrow('LOCAL_WORK_CONFLICT');
  expect(await snapshot(page)).toEqual(saved);
});

test('a deleted ID cannot be restored by catch-up or reported as safely copied', async ({ page }) => {
  await setup(page);
  await page.evaluate(async () => {
    await window.drafts.saveEditorDraft(window.scene('active', 1), 0);
    // Simulate a delete winning after a different tab checked the active ID.
    await window.library.deleteLocalWork('work-aaa', 1);
    await window.drafts.saveEditorDraft(window.scene('still editing', 2), 1);
  });
  expect(await page.evaluate(() => window.syncLibrary())).toEqual({ id: 'work-aaa', kept: false });
  expect(await page.evaluate(() => window.library.listLocalWorks())).toEqual([]);
  await expect(page.evaluate(() => window.library.readLocalWork('work-aaa'))).rejects.toThrow('LOCAL_WORK_NOT_FOUND');
  expect(await page.evaluate(async () => (await window.drafts.readStoredDraft()).record)).toMatchObject({
    revision: 2, scene: { poem: { title: 'still editing' }, work: { revision: 2, clean: false } },
  });
});

test('a stale library card cannot delete the work another tab just opened', async ({ page, context }) => {
  const editor = await context.newPage();
  await setup(editor);
  await editor.evaluate(async () => {
    await window.drafts.saveEditorDraft(window.scene('A', 1), 0);
    await window.drafts.saveEditorDraft(window.scene('B', 2, 'work-bbb'), 1);
  });
  await page.route('**/api/**', route => route.fulfill({ status: 404, json: {} }));
  await page.addInitScript(() => localStorage.setItem('poem-to-image.language', 'en'));
  await page.goto('/library?tab=local');
  await page.getByRole('button', { name: 'Work actions: A', exact: true }).click();
  await page.getByRole('button', { name: 'Delete from this device', exact: true }).click();
  await editor.evaluate(() => window.drafts.saveEditorDraft(window.scene('updated', 3), 2));
  await page.getByRole('button', { name: 'Confirm deletion', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Start a new artwork first' })).toBeVisible();
  expect(await snapshot(editor)).toMatchObject({ record: { draftRevision: 3 }, images: ['updated'] });
});

test('undoing the first edit before its mirror lands leaves no stale artwork', async ({ page, context }) => {
  const other = await context.newPage();
  await Promise.all([setup(page), setup(other)]);
  await pauseLibraryOpen(page);
  await other.evaluate(async () => {
    const path = '/src/editor/defaultDocument.ts';
    const { createDefaultEditorDocument } = await import(/* @vite-ignore */ path);
    await window.drafts.saveEditorDraft({ ...createDefaultEditorDocument('en', true), localWorkId: 'work-aaa' }, 1);
    await window.syncLibrary();
    await window.drafts.saveEditorDraft(window.scene('B', 3, 'work-bbb'), 2);
  });
  await page.evaluate(() => window.resumeLibrary());
  expect(await other.evaluate(async () => (await window.library.listLocalWorks()).map(work => work.id))).toEqual(['work-bbb']);
  await other.evaluate(() => window.drafts.saveEditorDraft(window.scene('later', 4), 3));
  expect(await snapshot(other)).toMatchObject({ record: { draftRevision: 4 }, images: ['later'] });
});

test('catch-up cannot confirm a copy if the draft changed works during the read', async ({ page, context }) => {
  const other = await context.newPage();
  await Promise.all([setup(page), setup(other)]);
  await pauseLibraryOpen(page);
  await pauseLibraryOpen(other, 'sync');
  await page.evaluate(() => window.drafts.saveEditorDraft(window.scene('B', 2, 'work-bbb'), 1));
  expect(await other.evaluate(() => window.resumeLibrary())).toEqual({ id: 'work-bbb', kept: false });
  await page.evaluate(() => window.resumeLibrary());
  expect(await snapshot(other)).toMatchObject({ record: { draftRevision: 1 }, images: ['old'] });
  expect(await other.evaluate(() => window.syncLibrary())).toEqual({ id: 'work-bbb', kept: true });
});
