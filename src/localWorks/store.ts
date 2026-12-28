import type { EditorDraftState } from '../editorDraft/format';
import { referencedAssetIds } from '../editorDraft/assetRegistry';
import { isDraftState } from '../editorDraft/validation';
import { readDraftWorkBinding, type DraftWorkBinding } from '../editorDraft/workBinding';
import { migrateLegacyTemplateBackground } from '../backgroundImageSource';

/**
 * Works kept in this browser. Every saved editor draft is mirrored here under
 * the draft's local work ID, so starting a new artwork never discards the
 * previous one. The app sets no limit; the browser's own storage quota does.
 *
 * Separate from `inkpoem-editor-drafts`: that database keeps the one open
 * draft with its optimistic revision, and its schema is unchanged.
 */
export const LOCAL_WORKS_DB = 'inkpoem-local-works';
export const LOCAL_WORKS_DB_VERSION = 1;
export const WORK_STORE = 'works';
export const WORK_ASSET_STORE = 'assets';
export const LOCAL_WORK_ID = /^[A-Za-z0-9_-]{8,64}$/;

// IDs are never reused. Keeping a scalar at the original key also prevents
// an older tab (which refuses unknown records) from recreating the artwork.
const DELETED_WORK = 'deleted';

interface UntouchedMarker {
  kind: 'untouched';
  draftRevision: number;
}

function isUntouchedMarker(value: unknown): value is UntouchedMarker {
  return !!value && typeof value === 'object' && !('scene' in value)
    && 'kind' in value && value.kind === 'untouched'
    && 'draftRevision' in value && typeof value.draftRevision === 'number';
}

export interface LocalWorkRecord {
  version: 1;
  id: string;
  createdAt: string;
  updatedAt: string;
  /** Artwork with `draft-asset:` references into this work's own assets. */
  scene: EditorDraftState;
  assetIds: string[];
  /** Sum of the asset bytes plus the JSON document, for display only. */
  bytes: number;
  /** The cloud project this work belongs to. Kept beside the artwork, not in
   * it, so an exported file never carries account details. */
  cloud?: DraftWorkBinding | null;
  /** Revision of the editor draft this copy was made from. Only a later
   * revision can replace this snapshot. */
  draftRevision?: number;
}

export interface LocalWorkSummary {
  id: string;
  draftRevision: number | null;
  title: string;
  author: string;
  firstLine: string;
  createdAt: string;
  updatedAt: string;
  bytes: number;
  /** A same-origin built-in background path, if the artwork uses one. */
  builtinBackground: string | null;
  /** The artwork's own paper, gradient or solid background, which a card can
   * paint; null when it uses an image. */
  plainBackground: EditorDraftState['background'] | null;
  textColor: string;
  /** Bound to a cloud project, with edits the cloud does not have. */
  unsynced: boolean;
}

export function isLocalWorkRecord(value: unknown): value is LocalWorkRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<LocalWorkRecord>;
  return record.version === 1 && typeof record.id === 'string' && LOCAL_WORK_ID.test(record.id)
    && typeof record.createdAt === 'string' && typeof record.updatedAt === 'string'
    && Array.isArray(record.assetIds) && record.assetIds.every((id) => typeof id === 'string')
    && typeof record.bytes === 'number' && Number.isFinite(record.bytes)
    && isDraftState(record.scene);
}

/** Drop editor-session fields that are not part of the artwork. */
export function artworkOnly(scene: EditorDraftState): EditorDraftState {
  const { work: _work, localWorkId: _id, ...artwork } = scene as EditorDraftState & { work?: unknown; localWorkId?: unknown };
  void _work; void _id;
  return artwork;
}

export function summarizeLocalWork(record: LocalWorkRecord): LocalWorkSummary {
  const { poem, background } = record.scene;
  const isImage = background.backgroundType === 'image';
  const image = migrateLegacyTemplateBackground(background.backgroundImage) ?? null;
  const cloud = readDraftWorkBinding(record.cloud);
  return {
    id: record.id,
    draftRevision: record.draftRevision ?? null,
    title: poem.title.trim(),
    author: poem.author.trim(),
    firstLine: poem.body.split('\n').map((line) => line.trim()).find(Boolean) ?? '',
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    bytes: record.bytes,
    builtinBackground: isImage && image?.startsWith('/') ? image : null,
    plainBackground: isImage ? null : background,
    textColor: record.scene.typography.textColor,
    unsynced: !!cloud && !cloud.clean && !cloud.deleted,
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('LOCAL_WORKS_UNAVAILABLE'));
      return;
    }
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(LOCAL_WORKS_DB, LOCAL_WORKS_DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(WORK_STORE)) database.createObjectStore(WORK_STORE);
      if (!database.objectStoreNames.contains(WORK_ASSET_STORE)) database.createObjectStore(WORK_ASSET_STORE);
    };
    request.onerror = () => reject(request.error ?? new Error('LOCAL_WORKS_OPEN_FAILED'));
    request.onblocked = () => reject(new Error('LOCAL_WORKS_OPEN_BLOCKED'));
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
  });
}

async function withTransaction<T>(
  mode: IDBTransactionMode,
  body: (stores: { works: IDBObjectStore; assets: IDBObjectStore }, fail: (error: Error) => void) => () => T,
): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction([WORK_STORE, WORK_ASSET_STORE], mode);
    } catch (error) {
      db.close();
      reject(error);
      return;
    }
    let failure: Error | null = null;
    const fail = (error: Error) => { failure = error; tx.abort(); };
    const result = body({ works: tx.objectStore(WORK_STORE), assets: tx.objectStore(WORK_ASSET_STORE) }, fail);
    tx.oncomplete = () => { db.close(); resolve(result()); };
    tx.onerror = () => { failure ??= tx.error ?? new Error('LOCAL_WORKS_TRANSACTION_FAILED'); };
    tx.onabort = () => { db.close(); reject(failure ?? tx.error ?? new Error('LOCAL_WORKS_TRANSACTION_FAILED')); };
  });
}

const assetKey = (workId: string, assetId: string) => [workId, assetId];

export interface SaveLocalWorkOptions {
  cloud?: DraftWorkBinding | null;
  draftRevision?: number;
  /** Keep an existing work current, but do not add a new one. */
  onlyIfPresent?: boolean;
}

/**
 * Replace one work's document and assets atomically. `assets` holds every blob
 * the scene references, keyed by the asset ID used in its `draft-asset:` URLs.
 */
export function saveLocalWork(
  id: string, scene: EditorDraftState, assets: ReadonlyMap<string, Blob>,
  { cloud = null, draftRevision, onlyIfPresent = false }: SaveLocalWorkOptions = {},
): Promise<void> {
  if (!LOCAL_WORK_ID.test(id)) return Promise.reject(new Error('LOCAL_WORK_INVALID_ID'));
  if (draftRevision !== undefined && (!Number.isSafeInteger(draftRevision) || draftRevision < 1)) {
    return Promise.reject(new Error('LOCAL_WORK_INVALID_REVISION'));
  }
  const artwork = artworkOnly(scene);
  const assetIds = [...referencedAssetIds(artwork)];
  for (const assetId of assetIds) {
    if (!assets.has(assetId)) return Promise.reject(new Error('LOCAL_WORK_ASSET_MISSING'));
  }
  const now = new Date().toISOString();
  const documentBytes = new TextEncoder().encode(JSON.stringify(artwork)).byteLength;
  const bytes = assetIds.reduce((sum, assetId) => sum + (assets.get(assetId)?.size ?? 0), documentBytes);
  return withTransaction('readwrite', ({ works, assets: assetStore }, fail) => {
    const read = works.get(id);
    read.onsuccess = () => {
      const previous: unknown = read.result;
      if (previous === DELETED_WORK) {
        fail(new Error('LOCAL_WORK_DELETED'));
        return;
      }
      if (previous !== undefined && !isUntouchedMarker(previous) && !isLocalWorkRecord(previous)) {
        fail(new Error('LOCAL_WORK_INVALID'));
        return;
      }
      // Compare inside the write transaction, before touching any blobs.
      // Unversioned file imports are creates. A retry of a committed mirror
      // must not change even updatedAt or the cloud acknowledgement.
      if (previous) {
        const revision = previous.draftRevision;
        if (draftRevision === undefined || (revision !== undefined
          && (!Number.isSafeInteger(revision) || revision < 1 || revision > draftRevision))) {
          fail(new Error('LOCAL_WORK_CONFLICT'));
          return;
        }
        if (revision === draftRevision) return;
      }
      const old = isUntouchedMarker(previous) ? undefined : previous;
      if (!old && onlyIfPresent) {
        // Undo may have restored the blank scene before the first edit's
        // mirror arrived. Remember its revision without listing an artwork.
        if (draftRevision !== undefined) works.put({ kind: 'untouched', draftRevision } satisfies UntouchedMarker, id);
        return;
      }
      for (const assetId of assetIds) assetStore.put(assets.get(assetId)!, assetKey(id, assetId));
      for (const oldId of old?.assetIds ?? []) {
        if (!assetIds.includes(oldId)) assetStore.delete(assetKey(id, oldId));
      }
      works.put({
        version: 1, id, createdAt: old?.createdAt ?? now, updatedAt: now,
        scene: artwork, assetIds, bytes, cloud,
        ...(draftRevision === undefined ? {} : { draftRevision }),
      } satisfies LocalWorkRecord, id);
    };
    return () => undefined;
  });
}

/** Unreadable records are skipped rather than hiding the rest. */
function readRecords(): Promise<LocalWorkRecord[]> {
  return withTransaction('readonly', ({ works }) => {
    const request = works.getAll();
    return () => (request.result as unknown[]).filter(isLocalWorkRecord);
  });
}

/** Newest first. */
export async function listLocalWorks(): Promise<LocalWorkSummary[]> {
  return (await readRecords()).map(summarizeLocalWork).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Latest mirrored revision, including a deliberately unlisted blank scene. */
export function readLocalWorkDraftRevision(id: string): Promise<number | null> {
  return withTransaction('readonly', ({ works }) => {
    const request = works.get(id);
    return () => (isLocalWorkRecord(request.result) || isUntouchedMarker(request.result)
      ? request.result.draftRevision ?? null : null);
  });
}

export interface LocalCopyChoice {
  /** The work an opened cloud project may replace, or null to add a new one. */
  id: string | null;
  /** Another copy holds edits the cloud does not have, and stays as it is. */
  keptLocalEdits: boolean;
}

/**
 * Where to put a cloud project that is being opened. A copy the cloud already
 * has in full is replaced, so one project keeps one local work. A copy with
 * edits that were never uploaded is never replaced.
 */
export function chooseLocalCopy(records: readonly LocalWorkRecord[], target: { accountId: string; id: string }): LocalCopyChoice {
  const copies = records.flatMap((record) => {
    const cloud = readDraftWorkBinding(record.cloud);
    return cloud && !cloud.deleted && cloud.accountId === target.accountId && cloud.id === target.id
      ? [{ id: record.id, clean: cloud.clean }] : [];
  });
  return { id: copies.find((copy) => copy.clean)?.id ?? null, keptLocalEdits: copies.some((copy) => !copy.clean) };
}

export async function findLocalCopy(target: { accountId: string; id: string }): Promise<LocalCopyChoice> {
  return chooseLocalCopy(await readRecords(), target);
}

export function readLocalWork(id: string): Promise<{ record: LocalWorkRecord; blobs: Map<string, Blob> }> {
  return withTransaction('readonly', ({ works, assets }, fail) => {
    const blobs = new Map<string, Blob>();
    let record: LocalWorkRecord | null = null;
    const read = works.get(id);
    read.onsuccess = () => {
      if (!isLocalWorkRecord(read.result)) {
        const missing = read.result === undefined || read.result === DELETED_WORK || isUntouchedMarker(read.result);
        fail(new Error(missing ? 'LOCAL_WORK_NOT_FOUND' : 'LOCAL_WORK_INVALID'));
        return;
      }
      record = read.result;
      for (const assetId of record.assetIds) {
        const asset = assets.get(assetKey(id, assetId));
        asset.onsuccess = () => {
          if (asset.result instanceof Blob) blobs.set(assetId, asset.result);
          else fail(new Error('LOCAL_WORK_ASSET_MISSING'));
        };
      }
    };
    return () => ({ record: record!, blobs });
  });
}

export function deleteLocalWork(id: string, expectedRevision?: number | null): Promise<void> {
  if (!LOCAL_WORK_ID.test(id)) return Promise.reject(new Error('LOCAL_WORK_INVALID_ID'));
  return withTransaction('readwrite', ({ works, assets }, fail) => {
    const read = works.get(id);
    read.onsuccess = () => {
      const old: unknown = read.result;
      // A stale card must not delete a newer save from another tab.
      if (expectedRevision !== undefined && old !== undefined && old !== DELETED_WORK
        && (!isLocalWorkRecord(old) || (old.draftRevision ?? null) !== expectedRevision)) {
        fail(new Error('LOCAL_WORK_CONFLICT'));
        return;
      }
      // Also remove assets of a damaged record: its key range is still ours.
      assets.delete(IDBKeyRange.bound([id], [id, []]));
      works.put(DELETED_WORK, id);
    };
    return () => undefined;
  });
}

export function newLocalWorkId(): string {
  return crypto.randomUUID();
}

/** Ask the browser not to clear this site's storage under pressure. */
export async function requestPersistentStorage(): Promise<boolean | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return null;
    if (await navigator.storage.persisted?.()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export async function estimateStorage(): Promise<{ usage: number; quota: number } | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
    const { usage, quota } = await navigator.storage.estimate();
    return typeof usage === 'number' && typeof quota === 'number' ? { usage, quota } : null;
  } catch {
    return null;
  }
}
