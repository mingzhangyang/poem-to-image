import { ASSET_STORE, DB_NAME, DB_VERSION, DOCUMENT_KEY, DOCUMENT_STORE, DraftConflictError, type LocalEditorDraftState, type StoredDraft } from './format';
import { pinSaveAssets, prepareStoredScene, referencedAssetIds } from './assetRegistry';
import { isStoredDraft } from './validation';
import { mirrorLegacyWithoutAssets } from './recovery';
import type { DraftDeletionMarker } from './workBinding';
import { LOCAL_WORK_ID, newLocalWorkId, saveLocalWork } from '../localWorks/store';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('DRAFT_STORAGE_UNAVAILABLE'));
      return;
    }
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(DOCUMENT_STORE)) database.createObjectStore(DOCUMENT_STORE);
      if (!database.objectStoreNames.contains(ASSET_STORE)) database.createObjectStore(ASSET_STORE);
    };
    request.onerror = () => reject(request.error ?? new Error('DRAFT_OPEN_FAILED'));
    request.onblocked = () => reject(new Error('DRAFT_OPEN_BLOCKED'));
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
  });
}

// Warm only the connection, not a draft snapshot: navigation recovery and
// revision selection must still happen at the actual editor mount.
let warmConnection: Promise<IDBDatabase | null> | null = null;
let warmTimer: ReturnType<typeof setTimeout> | undefined;

export function warmEditorDraftStorage(): void {
  if (warmConnection) return;
  const connection = openDatabase().catch(() => null);
  warmConnection = connection;
  warmTimer = setTimeout(() => {
    if (warmConnection !== connection) return;
    warmConnection = null;
    void connection.then(db => db?.close());
  }, 10_000);
}

export async function readStoredDraft(): Promise<{ record: StoredDraft | null; blobs: Map<string, Blob> }> {
  const connection = warmConnection;
  if (connection) {
    warmConnection = null;
    clearTimeout(warmTimer);
    const db = await connection;
    if (db) {
      try {
        // Only synchronous transaction creation errors can reach this catch.
        // Returning (not awaiting) preserves validation/read rejections.
        return readDraftFromDatabase(db);
      } catch (error) {
        if (!(error instanceof DOMException) || error.name !== 'InvalidStateError') throw error;
        // Version changes or forced closure can invalidate a warmed handle.
        // Retry once with a fresh connection, never retry a failed read.
      }
    }
  }
  // A speculative open failure must not poison a real load or retry.
  return readDraftFromDatabase(await openDatabase());
}

function readDraftFromDatabase(db: IDBDatabase): Promise<{ record: StoredDraft | null; blobs: Map<string, Blob> }> {
  let tx: IDBTransaction;
  try {
    tx = db.transaction([DOCUMENT_STORE, ASSET_STORE], 'readonly');
  } catch (error) {
    db.close();
    throw error;
  }
  return new Promise((resolve, reject) => {
    const blobs = new Map<string, Blob>();
    let record: StoredDraft | null = null;
    let failure: Error | null = null;
    const request = tx.objectStore(DOCUMENT_STORE).get(DOCUMENT_KEY);
    request.onsuccess = () => {
      if (request.result === undefined) return;
      if (!isStoredDraft(request.result)) {
        failure = new Error('DRAFT_INVALID');
        tx.abort();
        return;
      }
      const stored = request.result as StoredDraft;
      record = stored;
      for (const id of referencedAssetIds(stored.scene)) {
        const assetRequest = tx.objectStore(ASSET_STORE).get(id);
        assetRequest.onsuccess = () => {
          if (!(assetRequest.result instanceof Blob)) {
            failure = new Error('DRAFT_ASSET_MISSING');
            tx.abort();
          } else {
            blobs.set(id, assetRequest.result);
          }
        };
      }
    };
    tx.oncomplete = () => { db.close(); resolve({ record, blobs }); };
    tx.onerror = () => { failure ??= tx.error ?? new Error('DRAFT_READ_FAILED'); };
    tx.onabort = () => { db.close(); reject(failure ?? tx.error ?? new Error('DRAFT_READ_FAILED')); };
  });
}

// Separate keys in the existing document store survive detached route writes
// and emergency recovery without modifying the artwork, assets or revision.
const deletionKey = (accountId: string, projectId: string) => ['cloud-project-deletion', accountId, projectId];
const deletionChannelName = 'inkpoem-cloud-project-deletions';

/** Notifications are only a hint; the IndexedDB marker is authoritative. */
function notifyCloudProjectDeletion(): void {
  try {
    const channel = new BroadcastChannel(deletionChannelName);
    try { channel.postMessage(null); } finally { channel.close(); }
  } catch {
    // Older/restricted browsers still have the focus and New preflight checks.
  }
}

export function subscribeCloudProjectDeletionChanges(refresh: () => void): () => void {
  try {
    const channel = new BroadcastChannel(deletionChannelName);
    channel.addEventListener('message', refresh);
    return () => channel.close();
  } catch {
    return () => {};
  }
}

export async function noteCloudProjectDeletion(accountId: string, projectId: string, revision: number, confirmed: boolean): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DOCUMENT_STORE, 'readwrite');
      const store = tx.objectStore(DOCUMENT_STORE);
      const key = deletionKey(accountId, projectId);
      const read = store.get(key);
      read.onsuccess = () => {
        const previous = read.result as DraftDeletionMarker | undefined;
        // A concurrent or retried request cannot downgrade a confirmed marker.
        store.put({ revision: Math.max(revision, previous?.revision ?? 0),
          confirmed: confirmed || previous?.confirmed === true } satisfies DraftDeletionMarker, key);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('DRAFT_WRITE_FAILED'));
    });
  } finally { db.close(); }
  // Never announce a marker that has not committed.
  notifyCloudProjectDeletion();
}

export async function readCloudProjectDeletion(accountId: string, projectId: string): Promise<DraftDeletionMarker | null> {
  const db = await openDatabase();
  try {
    return await new Promise<DraftDeletionMarker | null>((resolve, reject) => {
      const tx = db.transaction(DOCUMENT_STORE, 'readonly');
      const read = tx.objectStore(DOCUMENT_STORE).get(deletionKey(accountId, projectId));
      tx.oncomplete = () => resolve((read.result as DraftDeletionMarker | undefined) ?? null);
      tx.onabort = () => reject(tx.error ?? new Error('DRAFT_READ_FAILED'));
    });
  } finally { db.close(); }
}

/** Atomic document + asset replacement, with an optimistic tab-safe revision. */
export async function saveEditorDraft(scene: LocalEditorDraftState, expectedRevision: number): Promise<number> {
  // Acquire binary ownership synchronously, before the first await. Unmounts
  // may release their history while this detached transaction is in progress.
  const unpin = pinSaveAssets(scene);
  try {
  const prepared = await prepareStoredScene(scene);
  const db = await openDatabase();
  const nextRevision = expectedRevision + 1;
  let localWorkId = '';
  await new Promise<void>((resolve, reject) => {
    let failure: Error | null = null;
    const tx = db.transaction([DOCUMENT_STORE, ASSET_STORE], 'readwrite');
    const docs = tx.objectStore(DOCUMENT_STORE);
    const assets = tx.objectStore(ASSET_STORE);
    const read = docs.get(DOCUMENT_KEY);
    read.onsuccess = () => {
      const existing: unknown = read.result;
      if (existing !== undefined && !isStoredDraft(existing)) {
        failure = new Error('DRAFT_INVALID');
        tx.abort();
        return;
      }
      const previous = existing as StoredDraft | undefined;
      if ((previous?.revision ?? 0) !== expectedRevision) {
        failure = new DraftConflictError();
        tx.abort();
        return;
      }
      // Keep the draft's local work stable across saves. An editor that loaded
      // a draft written before local works existed sends no ID; the first save
      // assigns one, and later saves from that editor find it here.
      const storedId = previous?.scene.localWorkId;
      localWorkId = scene.localWorkId ?? (typeof storedId === 'string' && LOCAL_WORK_ID.test(storedId) ? storedId : newLocalWorkId());
      const newIds = referencedAssetIds(prepared.scene);
      for (const [id, blob] of prepared.assets) assets.put(blob, id);
      if (previous) {
        for (const oldId of referencedAssetIds(previous.scene)) {
          if (!newIds.has(oldId)) assets.delete(oldId);
        }
      }
      docs.put({ version: 2, revision: nextRevision, scene: { ...prepared.scene, ...(scene.work ? { work: scene.work } : {}), localWorkId } } satisfies StoredDraft, DOCUMENT_KEY);
    };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { failure ??= tx.error ?? new Error('DRAFT_WRITE_FAILED'); };
    tx.onabort = () => { db.close(); reject(failure ?? tx.error ?? new Error('DRAFT_WRITE_FAILED')); };
  });
  mirrorLegacyWithoutAssets(scene);
  // Best effort: the draft above is the authoritative copy. A failed mirror
  // is retried by the next save, which writes the whole work again.
  try {
    await saveLocalWork(localWorkId, prepared.scene, prepared.assets);
  } catch {
    // Private mode or a full disk can refuse the second database.
  }
  return nextRevision;
  } finally {
    unpin();
  }
}

/** The local work the stored draft belongs to, without reading its images. */
export async function readDraftLocalWorkId(): Promise<string | null> {
  const db = await openDatabase();
  try {
    return await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(DOCUMENT_STORE, 'readonly');
      const read = tx.objectStore(DOCUMENT_STORE).get(DOCUMENT_KEY);
      tx.oncomplete = () => {
        const id: unknown = isStoredDraft(read.result) ? read.result.scene.localWorkId : null;
        resolve(typeof id === 'string' ? id : null);
      };
      tx.onabort = () => reject(tx.error ?? new Error('DRAFT_READ_FAILED'));
    });
  } finally { db.close(); }
}

/**
 * Give a draft written before local works existed its local work ID, without
 * changing its revision, so an open editor's next save still matches it.
 * Returns the draft's ID, or null when there is no stored draft.
 */
export async function ensureDraftLocalWorkId(): Promise<string | null> {
  const db = await openDatabase();
  try {
    return await new Promise<string | null>((resolve, reject) => {
      let id: string | null = null;
      const tx = db.transaction(DOCUMENT_STORE, 'readwrite');
      const docs = tx.objectStore(DOCUMENT_STORE);
      const read = docs.get(DOCUMENT_KEY);
      read.onsuccess = () => {
        if (!isStoredDraft(read.result)) return;
        const record = read.result;
        const existing: unknown = record.scene.localWorkId;
        if (typeof existing === 'string' && LOCAL_WORK_ID.test(existing)) {
          id = existing;
          return;
        }
        id = newLocalWorkId();
        docs.put({ ...record, scene: { ...record.scene, localWorkId: id } } satisfies StoredDraft, DOCUMENT_KEY);
      };
      tx.oncomplete = () => resolve(id);
      tx.onabort = () => reject(tx.error ?? new Error('DRAFT_WRITE_FAILED'));
    });
  } finally { db.close(); }
}
