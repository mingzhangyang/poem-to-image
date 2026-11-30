import assert from 'node:assert/strict';
import test from 'node:test';
import { loadEditorDraft, warmEditorDraftStorage } from '../../src/editorDraftStore';

/** Exercise the production open/transaction/read path with controllable handles. */
function mockDatabase(record?: unknown, transactionError?: DOMException) {
  let closed = false;
  let reads = 0;
  let transactions = 0;
  return {
    onversionchange: null as (() => void) | null,
    get closed() { return closed; },
    get reads() { return reads; },
    get transactions() { return transactions; },
    close() { closed = true; },
    transaction(stores: string[], mode: string) {
      transactions++;
      assert.deepEqual(stores, ['documents', 'assets']);
      assert.equal(mode, 'readonly');
      if (closed) throw new DOMException('Connection is closing', 'InvalidStateError');
      if (transactionError) throw transactionError;
      let aborted = false;
      const tx = {
        oncomplete: null as (() => void) | null,
        onabort: null as (() => void) | null,
        abort() {
          aborted = true;
          queueMicrotask(() => tx.onabort?.());
        },
        objectStore(name: string) {
          assert.equal(name, 'documents');
          return {
            get(key: string) {
              assert.equal(key, 'current');
              reads++;
              const request = { result: record, onsuccess: null as (() => void) | null };
              queueMicrotask(() => {
                request.onsuccess?.();
                if (!aborted) queueMicrotask(() => tx.oncomplete?.());
              });
              return request;
            },
          };
        },
      };
      return tx;
    },
  };
}

async function withDatabases(
  databases: ReturnType<typeof mockDatabase>[],
  run: (openCount: () => number) => Promise<void>,
) {
  const oldIndexedDB = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let opens = 0;
  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    value: {
      open(name: string, version: number) {
        assert.equal(name, 'inkpoem-editor-drafts');
        assert.equal(version, 1);
        const db = databases[opens++];
        assert.ok(db, 'unexpected additional database open');
        const request = { result: db, onsuccess: null as (() => void) | null };
        queueMicrotask(() => request.onsuccess?.());
        return request;
      },
    },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: () => null } },
  });
  try {
    await run(() => opens);
  } finally {
    if (oldIndexedDB) Object.defineProperty(globalThis, 'indexedDB', oldIndexedDB);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}

test('healthy warmed connection is reused for the authoritative draft read', async () => {
  const warm = mockDatabase();
  await withDatabases([warm], async (opens) => {
    warmEditorDraftStorage();
    assert.equal(warm.reads, 0, 'warming must not read the draft');
    assert.equal((await loadEditorDraft()).revision, 0);
    assert.equal(opens(), 1);
    assert.equal(warm.reads, 1);
    assert.equal(warm.closed, true);
  });
});

test('versionchange closes a warmed handle; authoritative read opens a fresh handle', async () => {
  const warm = mockDatabase();
  const fresh = mockDatabase();
  await withDatabases([warm, fresh], async (opens) => {
    warmEditorDraftStorage();
    await Promise.resolve(); // Allow the real openDatabase onsuccess handler to run.
    assert.ok(warm.onversionchange);
    warm.onversionchange();
    assert.equal(warm.closed, true);
    const loaded = await loadEditorDraft();
    assert.equal(loaded.revision, 0);
    assert.equal(loaded.state, null);
    assert.equal(opens(), 2);
    assert.equal(warm.reads, 0);
    assert.equal(fresh.reads, 1);
    assert.equal(fresh.closed, true);
  });
});

test('corrupt draft on a warmed handle rejects without reopening', async () => {
  const warm = mockDatabase({ version: 2, revision: 0 });
  await withDatabases([warm], async (opens) => {
    warmEditorDraftStorage();
    await assert.rejects(loadEditorDraft(), /DRAFT_INVALID/);
    assert.equal(opens(), 1);
    assert.equal(warm.reads, 1);
    assert.equal(warm.closed, true);
  });
});

test('other transaction creation errors do not trigger a retry', async () => {
  const warm = mockDatabase(undefined, new DOMException('Missing store', 'NotFoundError'));
  await withDatabases([warm], async (opens) => {
    warmEditorDraftStorage();
    await assert.rejects(loadEditorDraft(), { name: 'NotFoundError' });
    assert.equal(opens(), 1);
    assert.equal(warm.closed, true);
  });
});

test('fresh transaction failure after invalid warm handle is not retried again', async () => {
  const warm = mockDatabase(undefined, new DOMException('Closed', 'InvalidStateError'));
  const fresh = mockDatabase(undefined, new DOMException('Also closed', 'InvalidStateError'));
  await withDatabases([warm, fresh], async (opens) => {
    warmEditorDraftStorage();
    await assert.rejects(loadEditorDraft(), { name: 'InvalidStateError' });
    assert.equal(opens(), 2);
    assert.equal(warm.transactions, 1);
    assert.equal(fresh.transactions, 1);
    assert.equal(fresh.closed, true);
  });
});
