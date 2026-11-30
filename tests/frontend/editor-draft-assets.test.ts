import assert from 'node:assert/strict';
import test from 'node:test';
import {
  discardDraftAssetRegistration,
  discardSavedNavigationDraft,
  noteNavigationDraftSaved,
  pinDraftAssetSnapshot,
  retainDraftForNavigation,
  trackNavigationDraftFlush,
  loadEditorDraft,
  registerDraftAssetObjectUrl,
  releaseEditorDraftAssets,
  retainEditorDraftAssets,
  type EditorDraftState,
} from '../../src/editorDraftStore';

function sceneWith(url: string): EditorDraftState {
  // Only image fields are inspected by the asset pin helper.
  return {
    background: { backgroundImage: url },
    decorations: { logos: [] },
  } as unknown as EditorDraftState;
}

test('background Blob lives until both editor/history and detached save release it', () => {
  const originalRevoke = URL.revokeObjectURL;
  const revoked: string[] = [];
  URL.revokeObjectURL = (url) => { revoked.push(url); };
  try {
    const url = `blob:https://inkpoem.test/${crypto.randomUUID()}`;
    registerDraftAssetObjectUrl(url, new Blob(['background']));
    retainEditorDraftAssets('test-editor', [url]);
    const finishSave = pinDraftAssetSnapshot(sceneWith(url));

    releaseEditorDraftAssets('test-editor');
    assert.deepEqual(revoked, [], 'pending write still owns the Blob');
    finishSave();
    assert.deepEqual(revoked, [url], 'last owner releases the object URL');
  } finally {
    URL.revokeObjectURL = originalRevoke;
    releaseEditorDraftAssets('test-editor');
  }
});

test('expired history references are evicted while current assets remain live', () => {
  const originalRevoke = URL.revokeObjectURL;
  const revoked: string[] = [];
  URL.revokeObjectURL = (url) => { revoked.push(url); };
  try {
    const oldUrl = `blob:https://inkpoem.test/${crypto.randomUUID()}`;
    const currentUrl = `blob:https://inkpoem.test/${crypto.randomUUID()}`;
    registerDraftAssetObjectUrl(oldUrl, new Blob(['old']));
    registerDraftAssetObjectUrl(currentUrl, new Blob(['current']));
    retainEditorDraftAssets('test-history', [oldUrl, currentUrl]);
    retainEditorDraftAssets('test-history', [currentUrl]);
    assert.deepEqual(revoked, [oldUrl]);
    releaseEditorDraftAssets('test-history');
    assert.deepEqual(revoked, [oldUrl, currentUrl]);
  } finally {
    URL.revokeObjectURL = originalRevoke;
    releaseEditorDraftAssets('test-history');
  }
});

test('new upload cannot be collected between registration and React adoption', () => {
  const originalRevoke = URL.revokeObjectURL;
  const revoked: string[] = [];
  URL.revokeObjectURL = (url) => { revoked.push(url); };
  const newUrl = `blob:https://inkpoem.test/${crypto.randomUUID()}`;
  try {
    const oldUrl = `blob:https://inkpoem.test/${crypto.randomUUID()}`;
    registerDraftAssetObjectUrl(oldUrl, new Blob(['old']));
    retainEditorDraftAssets('race-editor', [oldUrl]);
    const finishOlderSave = pinDraftAssetSnapshot(sceneWith(oldUrl));

    // Simulate an upload finishing before React commits its new background.
    registerDraftAssetObjectUrl(newUrl, new Blob(['new']));
    finishOlderSave();
    assert.deepEqual(revoked, [], 'older save must not collect a staged upload');

    retainEditorDraftAssets('race-editor', [newUrl]);
    assert.deepEqual(revoked, [oldUrl], 'history adopts new upload and drops old');
    discardDraftAssetRegistration(newUrl);
    assert.deepEqual(revoked, [oldUrl], 'discard after adoption must not revoke owned URL');
    releaseEditorDraftAssets('race-editor');
    assert.deepEqual(revoked, [oldUrl, newUrl]);
  } finally {
    discardDraftAssetRegistration(newUrl);
    releaseEditorDraftAssets('race-editor');
    URL.revokeObjectURL = originalRevoke;
  }
});

test('an abandoned staged upload releases its cached Blob and URL', () => {
  const originalRevoke = URL.revokeObjectURL;
  const revoked: string[] = [];
  URL.revokeObjectURL = (url) => { revoked.push(url); };
  try {
    const url = `blob:https://inkpoem.test/${crypto.randomUUID()}`;
    registerDraftAssetObjectUrl(url, new Blob(['abandoned']));
    discardDraftAssetRegistration(url);
    assert.deepEqual(revoked, [url]);
    discardDraftAssetRegistration(url);
    assert.deepEqual(revoked, [url], 'discard must be idempotent');
  } finally {
    URL.revokeObjectURL = originalRevoke;
  }
});

test('SPA route detachment recovers via loadEditorDraft before transferring asset ownership', async () => {
  const originalRevoke = URL.revokeObjectURL;
  const priorIndexedDB = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  const revoked: string[] = [];
  URL.revokeObjectURL = (url) => { revoked.push(url); };
  // Simulate the same storage outage that caused the detached save to fail.
  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    value: { open: () => { throw new Error('IndexedDB still unavailable'); } },
  });
  const url = `blob:https://inkpoem.test/${crypto.randomUUID()}`;
  let ticket: number | null = null;
  try {
    registerDraftAssetObjectUrl(url, new Blob(['unsaved after failed write']));
    retainEditorDraftAssets('leaving-editor', [url]);
    ticket = retainDraftForNavigation(sceneWith(url), 4);
    releaseEditorDraftAssets('leaving-editor');
    assert.deepEqual(revoked, [], 'failed detached write may not evict the in-memory scene');

    // This real loader marks the retained scene as offered for adoption.
    // It must work without opening IndexedDB and must preserve its revision.
    const recovered = await loadEditorDraft();
    assert.equal(recovered.revision, 4);
    assert.equal(recovered.recoveredPending, true);
    assert.deepEqual(recovered.objectUrls, []);
    assert.equal(recovered.state?.background.backgroundImage, url);
    assert.deepEqual(revoked, [], 'the loader keeps the binary alive until the editor takes it');

    retainEditorDraftAssets('returning-editor', [url]);
    assert.deepEqual(revoked, [], 'new editor assumes ownership before recovery lease goes away');
    releaseEditorDraftAssets('returning-editor');
    assert.deepEqual(revoked, [url], 'resource released once no editor, save or recovery owns it');
  } finally {
    if (ticket !== null) discardSavedNavigationDraft(ticket);
    releaseEditorDraftAssets('leaving-editor');
    releaseEditorDraftAssets('returning-editor');
    URL.revokeObjectURL = originalRevoke;
    if (priorIndexedDB) Object.defineProperty(globalThis, 'indexedDB', priorIndexedDB);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  }
});

test('a partial detached save must retain dirty images until the final commit', () => {
  const originalRevoke = URL.revokeObjectURL;
  const revoked: string[] = [];
  URL.revokeObjectURL = (url) => { revoked.push(url); };
  const url = `blob:https://inkpoem.test/${crypto.randomUUID()}`;
  const ticket = (() => {
    registerDraftAssetObjectUrl(url, new Blob(['edited while saving']));
    retainEditorDraftAssets('partial-save-editor', [url]);
    return retainDraftForNavigation(sceneWith(url), 2);
  })();
  try {
    releaseEditorDraftAssets('partial-save-editor');
    noteNavigationDraftSaved(ticket, 3, false);
    assert.deepEqual(revoked, [], 'an intermediate write cannot discard the final dirty scene');
    noteNavigationDraftSaved(ticket, 4, true);
    assert.deepEqual(revoked, [url], 'the last confirmed save releases recovery ownership');
  } finally {
    discardSavedNavigationDraft(ticket);
    releaseEditorDraftAssets('partial-save-editor');
    URL.revokeObjectURL = originalRevoke;
  }
});

test('navigation handoff waits for complete adoption of every image lease', async () => {
  const originalRevoke = URL.revokeObjectURL;
  const revoked: string[] = [];
  URL.revokeObjectURL = (url) => { revoked.push(url); };
  const background = `blob:https://inkpoem.test/${crypto.randomUUID()}`;
  const logo = `blob:https://inkpoem.test/${crypto.randomUUID()}`;
  const scene = {
    background: { backgroundImage: background },
    decorations: { logos: [{ imageUrl: logo }] },
  } as unknown as EditorDraftState;
  let ticket: number | null = null;
  try {
    registerDraftAssetObjectUrl(background, new Blob(['background']));
    registerDraftAssetObjectUrl(logo, new Blob(['logo']));
    retainEditorDraftAssets('multi-image-leaving', [background, logo]);
    ticket = retainDraftForNavigation(scene, 7);
    // Even a complete lease from the old editor cannot adopt a not-yet-offered handoff.
    retainEditorDraftAssets('multi-image-leaving', [background, logo]);
    releaseEditorDraftAssets('multi-image-leaving');
    assert.deepEqual(revoked, []);

    const recovered = await loadEditorDraft();
    assert.equal(recovered.state, scene);
    assert.equal(recovered.revision, 7);
    retainEditorDraftAssets('multi-image-partial', [background]);
    releaseEditorDraftAssets('multi-image-partial');
    assert.deepEqual(revoked, [], 'partial adoption must not release either recovered image');

    retainEditorDraftAssets('multi-image-returning', [background, logo]);
    assert.deepEqual(revoked, []);
    releaseEditorDraftAssets('multi-image-returning');
    assert.deepEqual(new Set(revoked), new Set([background, logo]));
    assert.equal(revoked.length, 2);
  } finally {
    if (ticket !== null) discardSavedNavigationDraft(ticket);
    releaseEditorDraftAssets('multi-image-leaving');
    releaseEditorDraftAssets('multi-image-partial');
    releaseEditorDraftAssets('multi-image-returning');
    discardDraftAssetRegistration(background);
    discardDraftAssetRegistration(logo);
    URL.revokeObjectURL = originalRevoke;
  }
});

test('loading waits for the captured flush and then recovers the latest navigation handoff', async () => {
  const originalRevoke = URL.revokeObjectURL;
  const revoked: string[] = [];
  URL.revokeObjectURL = (url) => { revoked.push(url); };
  const firstUrl = `blob:https://inkpoem.test/${crypto.randomUUID()}`;
  const latestUrl = `blob:https://inkpoem.test/${crypto.randomUUID()}`;
  let settle!: () => void;
  const flush = new Promise<void>((resolve) => { settle = resolve; });
  let firstTicket: number | null = null;
  let latestTicket: number | null = null;
  try {
    registerDraftAssetObjectUrl(firstUrl, new Blob(['first']));
    registerDraftAssetObjectUrl(latestUrl, new Blob(['latest']));
    retainEditorDraftAssets('flush-leaving', [firstUrl, latestUrl]);
    firstTicket = retainDraftForNavigation(sceneWith(firstUrl), 3);
    trackNavigationDraftFlush(firstTicket, flush);
    retainEditorDraftAssets('flush-leaving', [latestUrl]);

    let finished = false;
    const loading = loadEditorDraft().then((draft) => { finished = true; return draft; });
    await Promise.resolve();
    assert.equal(finished, false, 'the loader must wait for the detached write');
    // A newer retained scene can replace the original while the load is waiting.
    latestTicket = retainDraftForNavigation(sceneWith(latestUrl), 4);
    releaseEditorDraftAssets('flush-leaving');
    noteNavigationDraftSaved(firstTicket, 99, true);
    settle();
    const recovered = await loading;
    assert.equal(recovered.state?.background.backgroundImage, latestUrl);
    assert.equal(recovered.revision, 4);
    assert.equal(recovered.recoveredPending, true);
    assert.ok(!revoked.includes(latestUrl), 'stale completion must not discard the newer lease');
    retainEditorDraftAssets('flush-returning', [latestUrl]);
    releaseEditorDraftAssets('flush-returning');
    assert.ok(revoked.includes(latestUrl));
  } finally {
    settle();
    if (firstTicket !== null) discardSavedNavigationDraft(firstTicket);
    if (latestTicket !== null) discardSavedNavigationDraft(latestTicket);
    releaseEditorDraftAssets('flush-leaving');
    releaseEditorDraftAssets('flush-returning');
    discardDraftAssetRegistration(firstUrl);
    discardDraftAssetRegistration(latestUrl);
    URL.revokeObjectURL = originalRevoke;
  }
});
