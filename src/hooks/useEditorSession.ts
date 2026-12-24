import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useAppAuth } from '../context/auth';
import { getPlainPoemText, isSamePoemContent } from '../poemContent';
import { normalizePoemLayerStyle } from '../poemStyle';
import type { Language } from '../translations';
import { DEFAULT_CANVAS_PRESET_ID, MAX_CANVAS_SIZE, MIN_CANVAS_SIZE, getCanvasSizePresetById } from '../canvasPresets';
import { createEditorDocument, createEditorExportScene, type EditorDocument } from '../editorDocument';
import type { LocalEditorDraftState } from '../editorDraftStore';
import { checkCurrentDraftWorkDeletion, readDraftWorkBinding, type DraftProjectTarget } from '../editorDraft/workBinding';
import { readCloudProjectDeletion, subscribeCloudProjectDeletionChanges } from '../editorDraft/database';
import { findLocalCopy, newLocalWorkId } from '../localWorks/store';
import { syncDraftToLibrary } from '../localWorks/draftSync';
import { createDefaultEditorDocument } from '../editor/defaultDocument';
import { DEFAULT_POEMS } from '../defaultPoems';
import { isStampSupportedForEditor } from '../stampDefaults';
import { isSealMotifId } from '../sealMotifs';
import { ensureFontLoaded } from '../fontLoader';
import { useAppLanguage } from './useAppLanguage';
import { useBackgroundConfig } from './useBackgroundConfig';
import { useBalance } from './useBalance';
import { useCheckoutReturn } from './useCheckoutReturn';
import { useCustomTemplates } from './useCustomTemplates';
import { useDecorationsConfig } from './useDecorationsConfig';
import { useEditorCommands } from './useEditorCommands';
import { useEditorHistory } from './useEditorHistory';
import { useEditorPersistence } from './useEditorPersistence';
import { usePoemAutofill } from './usePoemAutofill';
import type { ShowPanel } from './useSidebarNavigation';
import { isDeepEqual, useStructuralMemo } from './useStructuralMemo';
import { useTemplateManager } from './useTemplateManager';
import { useTypographyConfig } from './useTypographyConfig';

function clampNumber(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function normalizeCanvasSize(value: number | undefined, fallback: number) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.round(clampNumber(value, MIN_CANVAS_SIZE, MAX_CANVAS_SIZE));
}

export interface RestoreOptions {
  /** A blank new artwork: it counts as unmodified until it is edited. */
  fresh?: boolean;
  /** The local work being opened. Without it, a cloud work reuses its local
   * copy when that loses nothing, and anything else gets a new local work. */
  localWorkId?: string;
  /** The document has edits that `target` does not have in the cloud. */
  unsynced?: boolean;
}

export interface RestoreResult {
  persisted: boolean;
  /** Another local copy of this cloud work has edits that were never uploaded. */
  keptLocalEdits: boolean;
}

export interface EditorSessionInitialState {
  initialState: LocalEditorDraftState | null;
  initialRevision: number;
  promoteInitial: boolean;
}

/** Compose the existing document owners without replacing their state or commands. */
export function useEditorSession(
  { initialState, initialRevision, promoteInitial }: EditorSessionInitialState,
  showPanel: ShowPanel,
) {
  const { getToken, isLoaded, isSignedIn, userId } = useAppAuth();

  const { language, initialLanguageRef, t, changeLanguage } = useAppLanguage();
  const [initialDocument] = useState<LocalEditorDraftState | EditorDocument>(
    () => initialState ?? createDefaultEditorDocument(initialLanguageRef.current),
  );

  const [poem, setPoem] = useState(() => initialDocument.poem);
  const [poemStyle, setPoemStyle] = useState(() => normalizePoemLayerStyle(initialDocument.poemStyle));
  const poemAutofill = usePoemAutofill({ poem, language });

  const [canvasWidth, setCanvasWidthState] = useState(() => normalizeCanvasSize(initialDocument.canvasWidth, 1080));
  const [canvasHeight, setCanvasHeightState] = useState(() => normalizeCanvasSize(initialDocument.canvasHeight, 1350));
  const [presetSize, setPresetSize] = useState(() => {
    const savedPresetId = initialDocument.presetSize ?? DEFAULT_CANVAS_PRESET_ID;
    const savedPreset = getCanvasSizePresetById(savedPresetId);
    // Legacy selectors persist their dimensions as a ratio ID (e.g. 1080x1350).
    // Accept those IDs only when their recorded dimensions still match.
    const legacySize = /^(\d+)x(\d+)$/.exec(savedPresetId);
    const savedWidth = savedPreset?.width ?? (legacySize ? Number(legacySize[1]) : null);
    const savedHeight = savedPreset?.height ?? (legacySize ? Number(legacySize[2]) : null);
    return savedWidth === canvasWidth && savedHeight === canvasHeight ? savedPresetId : 'custom';
  });

  const { balance, isLoading: isLoadingBalance, refetch: refetchBalance } = useBalance();
  useCheckoutReturn({ getToken, refetchBalance });

  const setCanvasWidth = useCallback((value: number) => {
    setCanvasWidthState((current) => normalizeCanvasSize(value, current));
  }, []);

  const setCanvasHeight = useCallback((value: number) => {
    setCanvasHeightState((current) => normalizeCanvasSize(value, current));
  }, []);

  const typography = useTypographyConfig(language, initialDocument.typography, !initialState);
  const decorations = useDecorationsConfig({
    language,
    t,
    fontSize: typography.fontSize,
    textColor: typography.textColor,
    writingMode: typography.writingMode,
    onCustomTextAdded: () => showPanel('elements'),
    initialDraft: initialDocument.decorations,
  });
  const background = useBackgroundConfig({
    text: getPlainPoemText(poem),
    canvasWidth,
    canvasHeight,
    layout: {
      writingMode: typography.writingMode,
      positionX: decorations.poemPosition.positionX,
      positionY: decorations.poemPosition.positionY,
      boxWidth: decorations.poemPosition.boxWidth,
      textColor: typography.textColor,
    },
    t,
    getToken,
    accountId: isSignedIn ? userId : null,
    onBalanceChange: refetchBalance,
    initialDraft: initialDocument.background,
  });
  // Commands are the only multi-field edit boundary; one canonical snapshot
  // then feeds history, persistence, reusable templates and export.
  const editorCommands = useEditorCommands({
    setPoem,
    setPoemStyle,
    setCanvasWidth,
    setCanvasHeight,
    setPresetSize,
    applyBackground: background.applyBackgroundTemplate,
    applyTypography: typography.applyTypographyTemplate,
    applyDecorations: decorations.applyDecorationsTemplate,
  });
  const editorDocument = useStructuralMemo(createEditorDocument({
    poem,
    poemStyle,
    canvasWidth,
    canvasHeight,
    presetSize,
    background,
    typography,
    decorations,
  }));

  const customTemplates = useCustomTemplates({ isLoaded, isSignedIn, userId, getToken });

  const { backgroundSelectionRevision, clearTemplateSelection, handleApplyTemplate, handleApplyCustomTemplate, customTemplateSaveForm } =
    useTemplateManager({
      editorDocument,
      applyEditorTemplate: editorCommands.applyTemplate,
      showPanel,
      customTemplates,
    });

  // Keep the seal opt-in with the actual artwork, including custom templates.
  // This shared capability gates preview, export, controls and font preload.
  const stampSupported = isStampSupportedForEditor(language);

  // Load Google Fonts on demand: the currently selected poem font, and the stamp
  // font when a stamp is shown. Other families are never fetched.
  useEffect(() => {
    ensureFontLoaded(typography.fontFamily);
  }, [typography.fontFamily]);

  useEffect(() => {
    // A valid graphic seal never draws its retained text glyphs.
    if (decorations.showStamp && stampSupported && !isSealMotifId(decorations.stamp.motifId)) {
      ensureFontLoaded(decorations.stamp.fontFamily);
    }
  }, [decorations.showStamp, stampSupported, decorations.stamp.fontFamily, decorations.stamp.motifId]);

  // Hooks initialize directly from the loaded draft. No restore effects run
  // after the first render, so StrictMode cannot create phantom edits.

  // Export is a view of the very same document used by draft and history.
  // Stamp capability and transient 'ai' mode are presentation-only policies.
  const exportScene = useStructuralMemo(createEditorExportScene(editorDocument, {
    backgroundType: background.backgroundType,
    stampSupported,
  }));

  const documentRef = useRef(editorDocument);
  documentRef.current = editorDocument;
  const pristineRef = useRef<EditorDocument | null>(initialState ? null : editorDocument);
  const [workState, setWorkState] = useState<{ target: DraftProjectTarget | null; saved: EditorDocument | null }>(() => {
    const binding = readDraftWorkBinding(initialState?.work);
    return { target: binding, saved: binding?.clean ? editorDocument : null };
  });
  const workBinding = useStructuralMemo(workState.target ? {
    ...workState.target,
    clean: !workState.target.uncertain && !workState.target.deleted
      && workState.target.revision > 0 && workState.saved !== null && isDeepEqual(workState.saved, editorDocument),
  } : null);
  // A separate Library tab may delete this target without changing the
  // current scene revision. Reconcile even while this editor stays mounted.
  const workBindingRef = useRef(workBinding);
  workBindingRef.current = workBinding;
  const workMountedRef = useRef(true);
  useEffect(() => {
    workMountedRef.current = true;
    return () => { workMountedRef.current = false; };
  }, []);
  const reconcileCloudWork = useCallback((target: DraftProjectTarget) => checkCurrentDraftWorkDeletion(
    target,
    () => workMountedRef.current ? workBindingRef.current : null,
    readCloudProjectDeletion,
    binding => flushSync(() => setWorkState({ target: binding, saved: null })),
  ), []);
  useEffect(() => {
    if (!workBinding || workBinding.deleted) return;
    const refresh = () => { void reconcileCloudWork(workBinding); };
    const unsubscribe = subscribeCloudProjectDeletionChanges(refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    // Covers the gap between load, save acknowledgement and subscription.
    refresh();
    return () => {
      unsubscribe();
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [workBinding, reconcileCloudWork]);
  // The browser-local work this scene is mirrored into. A draft from before
  // local works has none; its first save assigns one (see saveEditorDraft).
  const [localWorkId, setLocalWorkId] = useState<string | undefined>(() => initialState?.localWorkId);
  // Scene and identity are persisted in the same optimistic IndexedDB write.
  const localDocument = useStructuralMemo<LocalEditorDraftState>({
    ...editorDocument, ...(workBinding ? { work: workBinding } : {}), ...(localWorkId ? { localWorkId } : {}),
  });
  const isPristine = !workBinding && (
    isDeepEqual(editorDocument, pristineRef.current)
    || isDeepEqual(editorDocument, createDefaultEditorDocument(language))
    || isDeepEqual(editorDocument, createDefaultEditorDocument(language, true))
  );
  const [cloudResetRevision, setCloudResetRevision] = useState(0);
  const { canUndo, canRedo, handleUndo, handleRedo } = useEditorHistory({
    document: editorDocument,
    discreteRevision: backgroundSelectionRevision,
    resetRevision: cloudResetRevision,
    restoreDocument: editorCommands.restoreDocument,
  });

  const { saveError, retrySave, flushCurrent } = useEditorPersistence({
    document: localDocument,
    initialRevision,
    promoteInitial,
  });

  const bindCloudWork = useCallback((target: DraftProjectTarget, saved: EditorDocument | null) => {
    flushSync(() => setWorkState({ target, saved }));
    return flushCurrent();
  }, [flushCurrent]);

  const nothingToKeepRef = useRef(false);
  nothingToKeepRef.current = isPristine || !!workBinding?.clean;
  /**
   * Make sure the current scene survives being replaced: it is in the works
   * library, in the cloud as it stands, or not edited at all. Call this before
   * restoreCloudDocument; on false, ask before going on.
   */
  const keepCurrentWork = useCallback(async (): Promise<boolean> => {
    try {
      if (await flushCurrent() && (await syncDraftToLibrary()).kept) return true;
    } catch {
      // The draft database itself failed; fall through.
    }
    return nothingToKeepRef.current;
  }, [flushCurrent]);

  const restoreCloudDocument = useCallback(async (
    document: EditorDocument, target: DraftProjectTarget | null,
    { fresh = false, localWorkId: openedId, unsynced = false }: RestoreOptions = {},
  ): Promise<RestoreResult> => {
    // Edits made since keepCurrentWork still belong to the current scene.
    await flushCurrent();
    const copy = target && !openedId
      ? await findLocalCopy(target).catch(() => ({ id: null, keptLocalEdits: false })) : null;
    flushSync(() => {
      clearTemplateSelection();
      editorCommands.restoreDocument(document);
      setCloudResetRevision(revision => revision + 1);
      setWorkState({ target, saved: null });
      setLocalWorkId(openedId ?? copy?.id ?? newLocalWorkId());
    });
    // Older compatible snapshots may normalize defaults during restore.
    if (target && !unsynced) flushSync(() => setWorkState({ target, saved: documentRef.current }));
    pristineRef.current = fresh ? documentRef.current : null;
    return { persisted: await flushCurrent(), keptLocalEdits: copy?.keptLocalEdits ?? false };
  }, [clearTemplateSelection, editorCommands.restoreDocument, flushCurrent]);

  const { setShowStamp } = decorations;
  const handleLanguageChange = useCallback(
    (newLang: Language) => {
      const wasPristineShowcase = !workBindingRef.current
        && isDeepEqual(documentRef.current, createDefaultEditorDocument(language));
      setPoem((prev) => {
        const isDefault = Object.values(DEFAULT_POEMS).some((item) => isSamePoemContent(item, prev));
        return isDefault ? DEFAULT_POEMS[newLang] : prev;
      });
      if (wasPristineShowcase) {
        setShowStamp(isStampSupportedForEditor(newLang));
        pristineRef.current = createDefaultEditorDocument(newLang);
      }
      changeLanguage(newLang);
    },
    [changeLanguage, setShowStamp, language],
  );

  return {
    language, t, handleLanguageChange, poem, setPoem, poemStyle, setPoemStyle,
    poemAutofill, canvasWidth, canvasHeight, presetSize, setCanvasWidth, setCanvasHeight,
    background, typography, decorations, editorCommands,
    customTemplates, handleApplyTemplate, handleApplyCustomTemplate, customTemplateSaveForm,
    stampSupported, editorDocument, exportScene, keepCurrentWork, restoreCloudDocument, canUndo, canRedo, handleUndo, handleRedo,
    workBinding, bindCloudWork, reconcileCloudWork, isPristine,
    saveError, retrySave, balance, isLoadingBalance,
  };
}
