// Stable entry point. The implementation modules share one asset registry,
// one detached navigation handoff, and one speculative IndexedDB connection.
import type { LoadedEditorDraft } from './editorDraft/format';
import { getNavigationDraftFlush, recoverNavigationDraft } from './editorDraft/navigation';
import { readStoredDraft } from './editorDraft/database';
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
export { warmEditorDraftStorage, saveEditorDraft } from './editorDraft/database';
export { checkpointEditorDraft } from './editorDraft/recovery';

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
  if (retained) return retained;
  const { record, blobs } = await readStoredDraft();
  const pending = pendingEmergencyDraft(record?.revision ?? 0);
  if (!record) return {
    state: pending ?? legacyDraft(),
    revision: 0, objectUrls: [], recoveredPending: pending !== null,
  };
  // Metadata-only checkpoint recovery needs no hydrated binary URLs. Creating
  // them only to discard them leaves an unowned Blob cache behind.
  if (pending) return {
    state: pending,
    revision: record.revision,
    objectUrls: [],
    recoveredPending: true,
  };

  return hydrateStoredDraft(record, blobs);
}
