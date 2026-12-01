import { useCallback, useEffect, useRef, useState } from 'react';
import { useUndoHistory } from './useUndoHistory';
import { isDeepEqual } from './useStructuralMemo';
import { releaseEditorDraftAssets, retainEditorDraftAssets } from '../editorDraftStore';
import { getEditorDocumentAssetUrls, type EditorDocument } from '../editorDocument';

interface UseEditorHistoryParams {
  /** The exact same canonical scene supplied to persistence and export. */
  document: EditorDocument;
  restoreDocument: (snapshot: EditorDocument) => void;
  discreteRevision?: number;
  /** A deliberate new document boundary must not undo into another project. */
  resetRevision?: number;
}

export function useEditorHistory({ document, restoreDocument, discreteRevision = 0, resetRevision = 0 }: UseEditorHistoryParams) {
  const {
    push: pushSnapshot,
    reset: resetHistory,
    undo: undoHistory,
    redo: redoHistory,
    canUndo,
    canRedo,
    getSnapshots,
    getCurrentSnapshot,
  } = useUndoHistory<EditorDocument>();
  const assetOwnerRef = useRef(crypto.randomUUID());
  const assetLeaseRef = useRef(0);

  // Always use the committed document instead of rebuilding a second snapshot
  // from multiple independently changing hook values.
  const documentRef = useRef(document);
  documentRef.current = document;
  const restoreRef = useRef(restoreDocument);
  restoreRef.current = restoreDocument;

  useEffect(() => {
    const lease = ++assetLeaseRef.current;
    return () => {
      // History must outlive detached saves; defer asset release past
      // StrictMode's synchronous effect cleanup/replay.
      setTimeout(() => {
        if (assetLeaseRef.current === lease) releaseEditorDraftAssets(assetOwnerRef.current);
      }, 0);
    };
  }, []);

  const restoringRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<EditorDocument | null>(null);
  const [hasPendingEdit, setHasPendingEdit] = useState(false);
  const observedRef = useRef(document);
  const discreteRevisionRef = useRef(discreteRevision);
  const firstRef = useRef(true);
  const resetRevisionRef = useRef(resetRevision);

  const refreshAssetReferences = useCallback(() => {
    const urls = new Set<string>();
    for (const scene of [...getSnapshots(), documentRef.current]) {
      for (const url of getEditorDocumentAssetUrls(scene)) urls.add(url);
    }
    retainEditorDraftAssets(assetOwnerRef.current, urls);
  }, [getSnapshots]);

  const clearPending = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    pendingRef.current = null;
    setHasPendingEdit(false);
  }, []);

  const flushPending = useCallback(() => {
    const pending = pendingRef.current;
    clearPending();
    if (!pending) return;
    // A -> B -> A inside the debounce window is not a new history entry.
    // In particular, don't discard the redo branch for a net-zero edit.
    if (!isDeepEqual(pending, getCurrentSnapshot())) {
      pushSnapshot(pending);
    }
    refreshAssetReferences();
  }, [clearPending, getCurrentSnapshot, pushSnapshot, refreshAssetReferences]);

  useEffect(() => {
    const discrete = discreteRevisionRef.current !== discreteRevision;
    discreteRevisionRef.current = discreteRevision;
    if (resetRevisionRef.current !== resetRevision) {
      resetRevisionRef.current = resetRevision;
      firstRef.current = false;
      restoringRef.current = false;
      observedRef.current = document;
      clearPending();
      resetHistory(document);
      refreshAssetReferences();
      return;
    }
    if (restoringRef.current) {
      restoringRef.current = false;
      observedRef.current = document;
      clearPending();
      refreshAssetReferences();
      return;
    }
    if (firstRef.current) {
      firstRef.current = false;
      pushSnapshot(document);
      refreshAssetReferences();
      return;
    }
    if (observedRef.current === document) return;
    const previous = observedRef.current;
    observedRef.current = document;
    if (discrete || (previous.decorations.logos !== document.decorations.logos
      && previous.decorations.logos.filter(item => item.ornamentId).length
        !== document.decorations.logos.filter(item => item.ornamentId).length)) {
      // Each click adds or removes one layer, even during a burst of clicks.
      flushPending();
      if (!isDeepEqual(document, getCurrentSnapshot())) pushSnapshot(document);
      refreshAssetReferences();
      return;
    }
    if (isDeepEqual(document, getCurrentSnapshot())) {
      // Reverted edits should stop being pending immediately, not after 800ms.
      clearPending();
      refreshAssetReferences();
      return;
    }
    pendingRef.current = document;
    setHasPendingEdit(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flushPending, 800);
    refreshAssetReferences();
  }, [clearPending, document, discreteRevision, flushPending, getCurrentSnapshot, pushSnapshot, refreshAssetReferences, resetHistory, resetRevision]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const restore = useCallback((snapshot: EditorDocument) => {
    clearPending();
    // If nothing changes, the document effect will not run to disarm this ref.
    // Arming it here would cause the NEXT genuine edit to be ignored.
    if (isDeepEqual(snapshot, documentRef.current)) return;
    restoringRef.current = true;
    restoreRef.current(snapshot);
  }, [clearPending]);

  const handleUndo = useCallback(() => {
    // A user may press Undo before the 800ms coalescing timer fires.
    // Commit the current edit first, then undo it as a single step.
    flushPending();
    const snapshot = undoHistory();
    if (snapshot) restore(snapshot);
  }, [flushPending, undoHistory, restore]);

  const handleRedo = useCallback(() => {
    flushPending();
    const snapshot = redoHistory();
    if (snapshot) restore(snapshot);
  }, [flushPending, redoHistory, restore]);

  const handleUndoRef = useRef(handleUndo);
  const handleRedoRef = useRef(handleRedo);
  handleUndoRef.current = handleUndo;
  handleRedoRef.current = handleRedo;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndoRef.current();
      } else if (e.key === 'y' || (e.key === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleRedoRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Until the debounce elapses the live edit is still undoable. Conversely,
  // a new pending edit invalidates the old redo branch immediately.
  return { canUndo: canUndo || hasPendingEdit, canRedo: canRedo && !hasPendingEdit, handleUndo, handleRedo };
}
