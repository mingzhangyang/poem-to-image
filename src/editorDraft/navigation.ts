import type { LocalEditorDraftState, LoadedEditorDraft } from './format';
import { adoptEditorAssetReferences, pinSaveAssets, pruneUnusedAssets, sceneAssetUrls } from './assetRegistry';

/**
 * A same-tab SPA route change does not fire beforeunload. Keep the *entire*
 * dirty scene and its binary owners across route unmounts until a detached
 * save succeeds or a new editor has adopted the recovered scene.
 */
interface DetachedNavigationDraft {
  id: number;
  scene: LocalEditorDraftState;
  baseRevision: number;
  release: () => void;
  flush: Promise<void> | null;
  offeredForAdoption: boolean;
}
let detachedNavigationDraft: DetachedNavigationDraft | null = null;
let nextDetachedNavigationId = 0;

// The editor's own listener is removed on router unmount. Keep protection
// with the retained dirty snapshot, including while its write is pending.
function warnIfDetachedDraftUnsaved(event: BeforeUnloadEvent): void {
  if (!detachedNavigationDraft) return;
  event.preventDefault();
  event.returnValue = '';
}

function forgetDetachedNavigationDraft(id: number): void {
  if (detachedNavigationDraft?.id !== id) return;
  const old = detachedNavigationDraft;
  detachedNavigationDraft = null;
  if (typeof window !== 'undefined') window.removeEventListener('beforeunload', warnIfDetachedDraftUnsaved);
  old.release();
}

export function retainDraftForNavigation(scene: LocalEditorDraftState, baseRevision: number): number {
  // Acquire the new binary lease *before* releasing an older one.
  const release = pinSaveAssets(scene);
  const previous = detachedNavigationDraft;
  const id = ++nextDetachedNavigationId;
  detachedNavigationDraft = {
    id, scene, baseRevision, release, flush: null, offeredForAdoption: false,
  };
  if (!previous && typeof window !== 'undefined') {
    window.addEventListener('beforeunload', warnIfDetachedDraftUnsaved);
  }
  previous?.release();
  return id;
}

export function trackNavigationDraftFlush(id: number, flush: Promise<void>): void {
  if (detachedNavigationDraft?.id === id) detachedNavigationDraft.flush = flush;
}

export function noteNavigationDraftSaved(id: number, revision: number, fullySaved: boolean): void {
  if (detachedNavigationDraft?.id !== id) return;
  if (fullySaved) forgetDetachedNavigationDraft(id);
  else detachedNavigationDraft.baseRevision = revision;
}

export function discardSavedNavigationDraft(id: number): void {
  forgetDetachedNavigationDraft(id);
}

export function retainEditorDraftAssets(editorId: string, urls: Iterable<string>): void {
  const ownedUrls = adoptEditorAssetReferences(editorId, urls);
  // Only the just-mounted editor with *all* the recovered image references may
  // take over this lease; a previously mounted editor cannot clear it.
  const detached = detachedNavigationDraft;
  if (detached?.offeredForAdoption
    && sceneAssetUrls(detached.scene).every((url) => ownedUrls.has(url))) {
    forgetDetachedNavigationDraft(detached.id);
  }
  pruneUnusedAssets();
}

/** Capture the current flush without adding a new await on the ordinary load path. */
export function getNavigationDraftFlush(): Promise<void> | null {
  return detachedNavigationDraft?.flush ?? null;
}

/** Re-read the retained handoff after the captured flush settles. */
export function recoverNavigationDraft(): LoadedEditorDraft | null {
  const retained = detachedNavigationDraft;
  if (retained) {
    // A detached write may have failed because IndexedDB is unavailable.
    // Recover the in-memory scene BEFORE trying to read the same broken store.
    // Its saved base revision still enforces optimistic conflict detection
    // once writes become available again.
    retained.offeredForAdoption = true;
    return {
      state: retained.scene,
      revision: retained.baseRevision,
      objectUrls: [],
      recoveredPending: true,
    };
  }
  return null;
}
