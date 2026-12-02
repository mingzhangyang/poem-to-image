// Stable entry point. The implementation modules share one asset registry,
// one detached navigation handoff, and one speculative IndexedDB connection.
import type { LoadedEditorDraft, LocalEditorDraftState } from './editorDraft/format';
import { getNavigationDraftFlush, recoverNavigationDraft } from './editorDraft/navigation';
import { readCloudProjectDeletion, readStoredDraft } from './editorDraft/database';
import { readDraftWorkBinding, reconcileDraftWorkDeletion } from './editorDraft/workBinding';
import { legacyDraft, pendingEmergencyDraft } from './editorDraft/recovery';
import { hydrateStoredDraft } from './editorDraft/assetRegistry';

export { DraftConflictError, type EditorDraftState, type LocalEditorDraftState, type LoadedEditorDraft } from './editorDraft/format';
export {
  retainDraftForNavigation, trackNavigationDraftFlush, noteNavigationDraftSaved,
  discardSavedNavigationDraft, retainEditorDraftAssets,
} from './editorDraft/navigation';
export {
  registerDraftAssetObjectUrl, discardDraftAssetRegistration,
  pinDraftAssetSnapshot, releaseEditorDraftAssets, releaseDraftObjectUrls,
} from './editorDraft/assetRegistry';
export { warmEditorDraftStorage, saveEditorDraft, noteCloudProjectDeletion } from './editorDraft/database';
export { checkpointEditorDraft } from './editorDraft/recovery';

async function reconcileDeletedWork(scene: LocalEditorDraftState): Promise<LocalEditorDraftState> {
  const binding = readDraftWorkBinding(scene.work);
  if (!binding || binding.deleted) return scene;
  let work: ReturnType<typeof reconcileDraftWorkDeletion>;
  try {
    const marker = await readCloudProjectDeletion(binding.accountId, binding.id);
    work = reconcileDraftWorkDeletion(binding, marker);
  } catch {
    // Still recover the complete local scene when the database is unavailable,
    // but do not trust a clean cloud binding we could not check.
    work = reconcileDraftWorkDeletion(binding, { revision: binding.revision, confirmed: false });
  }
  return work === binding ? scene : { ...scene, work };
}

async function reconcileRecoveredDraft(loaded: LoadedEditorDraft): Promise<LoadedEditorDraft> {
  if (!loaded.state) return loaded;
  const state = await reconcileDeletedWork(loaded.state);
  return state === loaded.state ? loaded : { ...loaded, state, recoveredPending: true };
}

/**
 * Boot must finish before mounting the editor, otherwise its first auto-save
 * could replace a newer IndexedDB scene with the default editor scene.
 * On corruption/unavailable storage, reject: callers must not auto-save a
 * partial fallback over the existing document.
 */
export async function loadEditorDraft(): Promise<LoadedEditorDraft> {
  // Let the previous route's detached write finish before selecting a source.
  // Failure retains the in-memory scene; success reloads its committed revision.
  const flush = getNavigationDraftFlush();
  if (flush) await flush.catch(() => undefined);
  const retained = recoverNavigationDraft();
  if (retained) return reconcileRecoveredDraft(retained);
  const { record, blobs } = await readStoredDraft();
  const pending = pendingEmergencyDraft(record?.revision ?? 0);
  if (!record) return reconcileRecoveredDraft({
    state: pending ?? legacyDraft(),
    revision: 0, objectUrls: [], recoveredPending: pending !== null,
  });
  // Metadata-only checkpoint recovery needs no hydrated binary URLs. Creating
  // them only to discard them leaves an unowned Blob cache behind.
  if (pending) return reconcileRecoveredDraft({
    state: pending,
    revision: record.revision,
    objectUrls: [],
    recoveredPending: true,
  });

  const scene = await reconcileDeletedWork(record.scene);
  const loaded = hydrateStoredDraft({ ...record, scene }, blobs);
  return scene === record.scene ? loaded : { ...loaded, recoveredPending: true };
}
