import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { ElementSelectionContext, type ElementSelection } from './elementSelection';
import { useAppAuth } from './context/auth';
import { useToast } from './components/ToastProvider';
import { getPlainPoemText, isSamePoemContent } from './poemContent';
import { DEFAULT_POEM_STYLE, normalizePoemLayerStyle } from './poemStyle';
import { type Language } from './translations';
import { CanvasPreview } from './components/CanvasPreview';
import { Sidebar } from './components/Sidebar';
import { useBackgroundConfig } from './hooks/useBackgroundConfig';
import { DEFAULT_CANVAS_PRESET_ID, getCanvasSizePresetById } from './canvasPresets';
import { useCanvasScale } from './hooks/useCanvasScale';
import { useDecorationsConfig } from './hooks/useDecorationsConfig';
import { useEditorViewModels } from './hooks/useEditorViewModels';
import { useSidebarNavigation } from './hooks/useSidebarNavigation';
import { useImageExporter } from './hooks/useImageExporter';
import { useTypographyConfig } from './hooks/useTypographyConfig';
import { useCustomTemplates } from './hooks/useCustomTemplates';
import { useTemplateManager } from './hooks/useTemplateManager';
import { usePoemAutofill } from './hooks/usePoemAutofill';
import { useAppLanguage } from './hooks/useAppLanguage';
import { useBalance } from './hooks/useBalance';
import { useCheckoutReturn } from './hooks/useCheckoutReturn';
import { useEditorHistory } from './hooks/useEditorHistory';
import { useEditorCommands } from './hooks/useEditorCommands';
import { createEditorDocument, createEditorExportScene } from './editorDocument';
import { useEditorPersistence } from './hooks/useEditorPersistence';
import { loadEditorDraft, releaseDraftObjectUrls, type EditorDraftState, type LoadedEditorDraft } from './editorDraftStore';
import { getDraftSafetyMessages } from './editorDraftMessages';
import { DEFAULT_POEMS } from './defaultPoems';
import { editorTemplates } from './templates';
import { isStampSupportedForEditor } from './stampDefaults';
import { isSealMotifId } from './sealMotifs';
import { ensureFontLoaded } from './fontLoader';
import { usePageMetadata } from './hooks/usePageMetadata';
import { useStructuralMemo } from './hooks/useStructuralMemo';
import type { ExportFormat, ExportScale } from './types';
import type { PublishedShare } from './sharing/PublishDialog';
import { PublishDialogLoading } from './sharing/PublishDialogLoading';
import { shareCopy } from './sharing/copy';
import {
  PendingShareConflict, fingerprintArtwork, removePublishCredentialsSafely,
} from './sharing/publishProtocol';
import {
  prepareLocalShare, markLocalSharePublished, markLocalShareExpired, markLocalShareRevokedSafely,
} from './sharing/shareLibrary';

const ONBOARDING_DISMISSED_STORAGE_KEY = 'poem-to-image.onboarding-dismissed';
const PublishDialog = lazy(async () => ({ default: (await import('./sharing/PublishDialog')).PublishDialog }));
const OnboardingModal = lazy(async () => ({ default: (await import('./components/OnboardingModal')).OnboardingModal }));
const MIN_CANVAS_SIZE = 100;
const MAX_CANVAS_SIZE = 4000;

function clampNumber(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function normalizeCanvasSize(value: number | undefined, fallback: number) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.round(clampNumber(value, MIN_CANVAS_SIZE, MAX_CANVAS_SIZE));
}

interface EditorAppProps {
  initialState: EditorDraftState | null;
  initialRevision: number;
  promoteInitial: boolean;
}

function EditorApp({ initialState, initialRevision, promoteInitial }: EditorAppProps) {
  const { showToast } = useToast();
  const { getToken, isLoaded, isSignedIn, userId } = useAppAuth();

  const { language, initialLanguageRef, t, changeLanguage } = useAppLanguage();

  // Bootstrapping is complete before the editor mounts; it cannot overwrite
  // an unread IndexedDB draft with default content during hydration.
  const draftMessages = getDraftSafetyMessages(language);

  usePageMetadata({
    title: 'InkPoem – Turn Poems into Beautiful Art with AI',
    description: 'Turn your poems into stunning visual art with AI. Customize typography, backgrounds, and styles. Export in high resolution. Free to start.',
    canonical: 'https://inkpoem.com/',
    ogTitle: 'InkPoem – Turn Poems into Beautiful Art with AI',
    ogDescription: 'Turn your poems into stunning visual art with AI. Customize typography, backgrounds, and styles. Export in high resolution.',
    ogUrl: 'https://inkpoem.com/',
    robots: 'index, follow',
  });

  const [poem, setPoem] = useState(() => initialState?.poem ?? DEFAULT_POEMS[initialLanguageRef.current]);
  const [poemStyle, setPoemStyle] = useState(() => normalizePoemLayerStyle(initialState?.poemStyle));
  const poemAutofill = usePoemAutofill({ poem, language });

  const [canvasWidth, setCanvasWidthState] = useState(() => normalizeCanvasSize(initialState?.canvasWidth, 1080));
  const [canvasHeight, setCanvasHeightState] = useState(() => normalizeCanvasSize(initialState?.canvasHeight, 1350));
  const [presetSize, setPresetSize] = useState(() => {
    const savedPresetId = initialState?.presetSize ?? DEFAULT_CANVAS_PRESET_ID;
    const savedPreset = getCanvasSizePresetById(savedPresetId);
    // Legacy selectors persist their dimensions as a ratio ID (e.g. 1080x1350).
    // Accept those IDs only when their recorded dimensions still match.
    const legacySize = /^(\d+)x(\d+)$/.exec(savedPresetId);
    const savedWidth = savedPreset?.width ?? (legacySize ? Number(legacySize[1]) : null);
    const savedHeight = savedPreset?.height ?? (legacySize ? Number(legacySize[2]) : null);
    return savedWidth === canvasWidth && savedHeight === canvasHeight ? savedPresetId : 'custom';
  });
  const [exportFormat, setExportFormat] = useState<ExportFormat>('png');
  const [exportScale, setExportScale] = useState<ExportScale>(2);
  const activeInteractionCountRef = useRef(0);
  const pendingSceneSettleResolversRef = useRef<Array<() => void>>([]);

  const { desktopView, setDesktopView, showPanel, styleTab, setStyleTab } = useSidebarNavigation();

  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [editorOpenRequestId, setEditorOpenRequestId] = useState(0);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [publishDialogVisited, setPublishDialogVisited] = useState(false);
  const [shareLibraryOpen, setShareLibraryOpen] = useState(false);

  const handleCloseOnboarding = () => {
    setIsOnboardingOpen(false);
    window.localStorage.setItem(ONBOARDING_DISMISSED_STORAGE_KEY, 'true');
  };

  const handleStartFromOnboarding = () => {
    handleCloseOnboarding();
    showPanel('content');
    setEditorOpenRequestId((current) => current + 1);
  };

  const { balance, isLoading: isLoadingBalance, refetch: refetchBalance } = useBalance();
  useCheckoutReturn({ getToken, refetchBalance });

  const setCanvasWidth = useCallback((value: number) => {
    setCanvasWidthState((current) => normalizeCanvasSize(value, current));
  }, []);

  const setCanvasHeight = useCallback((value: number) => {
    setCanvasHeightState((current) => normalizeCanvasSize(value, current));
  }, []);

  const handleLanguageChange = useCallback(
    (newLang: Language) => {
      setPoem((prev) => {
        const isDefault = Object.values(DEFAULT_POEMS).some((poem) => isSamePoemContent(poem, prev));
        return isDefault ? DEFAULT_POEMS[newLang] : prev;
      });
      changeLanguage(newLang);
    },
    [changeLanguage],
  );

  const previewRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [selectedElement, setSelectedElement] = useState<ElementSelection | null>(null);
  const [selectionRevision, setSelectionRevision] = useState(0);
  const [elementEditRequest, setElementEditRequest] = useState(0);
  const selectElement = useCallback((selection: ElementSelection | null) => {
    setSelectedElement(selection);
    setSelectionRevision(revision => revision + 1);
    if (selection && selection.kind !== 'poem') showPanel('elements');
  }, [showPanel]);
  const editElement = useCallback(() => setElementEditRequest(request => request + 1), []);
  const elementSelection = useMemo(() => ({ selection: selectedElement, revision: selectionRevision,
    editRequest: elementEditRequest, select: selectElement, edit: editElement }),
  [selectedElement, selectionRevision, elementEditRequest, selectElement, editElement]);
  const poemFrameRef = useRef<HTMLDivElement>(null);
  const poemTextRef = useRef<HTMLDivElement>(null);

  const background = useBackgroundConfig({
    text: getPlainPoemText(poem),
    canvasWidth,
    canvasHeight,
    t,
    getToken,
    accountId: isSignedIn ? userId : null,
    onBalanceChange: refetchBalance,
    initialDraft: initialState?.background,
  });
  const typography = useTypographyConfig(language, initialState?.typography);
  const decorations = useDecorationsConfig({
    language,
    t,
    fontSize: typography.fontSize,
    textColor: typography.textColor,
    writingMode: typography.writingMode,
    onCustomTextAdded: () => showPanel('elements'),
    initialDraft: initialState?.decorations,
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

  const { backgroundSelectionRevision, handleApplyTemplate, handleApplyCustomTemplate, customTemplateSaveForm } =
    useTemplateManager({
      editorDocument,
      applyEditorTemplate: editorCommands.applyTemplate,
      showPanel,
      customTemplates,
    });

  // Keep the seal opt-in with the actual artwork, including custom templates.
  // This shared capability gates preview, export, controls and font preload.
  const stampSupported = isStampSupportedForEditor(language);

  // Selection is transient and must not survive deletion, undo, template
  // replacement, or a language change that hides the seal.
  useEffect(() => {
    setSelectedElement(current => {
      if (!current || current.kind === 'poem') return current;
      const exists = current.kind === 'stamp' ? decorations.showStamp && stampSupported
        : current.kind === 'text' ? decorations.customTexts.some(item => item.id === current.id)
        : current.kind === 'signature' ? decorations.signatures.some(item => item.id === current.id)
        : decorations.logos.some(item => item.id === current.id && Boolean(item.ornamentId) === (current.kind === 'ornament'));
      return exists ? current : null;
    });
  }, [decorations.customTexts, decorations.signatures, decorations.logos, decorations.showStamp, stampSupported]);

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

  const { canUndo, canRedo, handleUndo, handleRedo } = useEditorHistory({
    document: editorDocument,
    discreteRevision: backgroundSelectionRevision,
    restoreDocument: editorCommands.restoreDocument,
  });

  const { saveError, retrySave } = useEditorPersistence({
    document: editorDocument,
    initialRevision,
    promoteInitial,
  });

  // Normal navigation relies on the persistence hook's same-tab handoff.
  // If a write has already failed, require an explicit choice to leave.
  const canLeaveEditor = () => !saveError || window.confirm(
    (saveError === 'conflict' ? draftMessages.saveConflict : draftMessages.saveFailed) +
    '\n\n' + t('leaveUnsavedPrompt'),
  );

  const onInteractionStart = useCallback(() => {
    activeInteractionCountRef.current += 1;
  }, []);

  const onInteractionEnd = useCallback(() => {
    activeInteractionCountRef.current = Math.max(0, activeInteractionCountRef.current - 1);
    if (activeInteractionCountRef.current !== 0) return;
    const resolvers = pendingSceneSettleResolversRef.current.splice(0);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        resolvers.forEach((resolve) => resolve());
      });
    });
  }, []);

  const waitForSceneSettled = useCallback(async () => {
    if (activeInteractionCountRef.current > 0) {
      await new Promise<void>((resolve) => {
        pendingSceneSettleResolversRef.current.push(resolve);
      });
      return;
    }
    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => resolve());
      });
    });
  }, []);

  const handleLogoUpload = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (e) => {
        const imageUrl = e.target?.result as string;
        decorations.addLogo(imageUrl);
        showPanel('elements');
      };
      reader.readAsDataURL(file);
      event.target.value = '';
    },
    [decorations, showPanel],
  );

  const scale = useCanvasScale(containerRef, canvasWidth, canvasHeight);

  const {
    exportImage,
    shareImage: handleShare,
    copyImage,
    createShareAssets,
    isExporting,
    isSharing,
    canShare,
  } = useImageExporter(exportFormat, exportScale, exportScene, waitForSceneSettled);

  const publishArtwork = async (expiry: '7d' | '30d' | 'never' = 'never'): Promise<PublishedShare> => {
    const { artwork, card, thumbnail } = await createShareAssets();
    const title = poem.title.trim().slice(0, 120);
    const author = poem.author.trim().slice(0, 100);
    const fingerprint = await fingerprintArtwork(artwork, card, title, author);
    const link = (id: string) => new URL('/s/' + id, window.location.origin).toString();

    let credentials;
    try {
      credentials = await prepareLocalShare(fingerprint, title, author, expiry);
    } catch (error) {
      if (error instanceof PendingShareConflict) {
        // Never silently replace credentials for a possibly public prior
        // upload. Surface the old ID/key so the creator can resolve it first.
        const pending = error.pending;
        return {
          id: pending.id, url: link(pending.id),
          deleteToken: pending.deleteToken, statusUnknown: true, pendingChanged: true,
        };
      }
      throw error;
    }

    const unknown = (failureDetail: string): PublishedShare => ({
      id: credentials.id, url: link(credentials.id),
      deleteToken: credentials.deleteToken, statusUnknown: true, failureDetail,
    });

    const confirmed = async (): Promise<PublishedShare> => {
      try {
        await markLocalSharePublished(credentials.id, credentials.deleteToken, title, author);
      } catch {
        // Publishing succeeded remotely but we could not update local history.
        // Keep the key in this recovery dialog for an independent backup.
        return { id: credentials.id, url: link(credentials.id),
          deleteToken: credentials.deleteToken, recoveryRequired: true };
      }
      return { id: credentials.id, url: link(credentials.id), deleteToken: credentials.deleteToken };
    };

    // A dropped POST may have completed. A creator-authorized read-only
    // verification checks BOTH the deletion capability and the exact image
    // fingerprint. Public metadata alone could be somebody else's ID.
    // Both R2 images must also be publicly readable before reporting success.
    const confirmPublished = async (): Promise<boolean> => {
      // One shared deadline covers the authenticated D1 check AND both R2 HEADs.
      // A stuck optional probe must not lock the creator's recovery dialog.
      const signal = AbortSignal.timeout(8_000);
      try {
        const result = await fetch('/api/shares/' + encodeURIComponent(credentials.id) + '/verify', {
          method: 'POST',
          headers: {
            'X-Share-Delete-Token': credentials.deleteToken,
            'X-Share-Fingerprint': credentials.fingerprint,
          },
          cache: 'no-store',
          signal,
        });
        if (!result.ok) return false;
        const share = await result.json() as { status?: string; imageUrl?: string; cardUrl?: string };
        const base = '/s/' + credentials.id + '/';
        const imageUrl = share.imageUrl ?? '';
        const cardUrl = share.cardUrl ?? '';
        if (share.status !== 'published' || ![base + 'image.png', base + 'image.jpg'].includes(imageUrl)
          || cardUrl !== base + 'card.jpg') return false;
        const [image, card] = await Promise.all([
          fetch(imageUrl, { method: 'HEAD', cache: 'no-store', signal }),
          fetch(cardUrl, { method: 'HEAD', cache: 'no-store', signal }),
        ]);
        return image.ok && card.ok;
      } catch {
        return false;
      }
    };
    const uncertainUnlessPublished = async (failureDetail: string): Promise<PublishedShare> =>
      await confirmPublished() ? await confirmed() : unknown(failureDetail);

    const form = new FormData();
    form.append('id', credentials.id);
    form.append('deleteToken', credentials.deleteToken);
    form.append('artwork', artwork, artwork.type === 'image/png' ? 'artwork.png' : 'artwork.jpg');
    form.append('card', card, 'card.jpg');
    // Derived preview is intentionally outside the immutable publication
    // fingerprint, so existing pending credentials remain replayable.
    if (thumbnail) form.append('thumbnail', thumbnail, 'thumb.jpg');
    form.append('title', title);
    form.append('author', author);
    form.append('expiry', expiry);

    let response: Response;
    try {
      response = await fetch('/api/shares', { method: 'POST', body: form });
    } catch {
      // Keep the pre-stored ID and token: a transport failure may follow a
      // successful server commit, which the read-only probe can detect.
      return uncertainUnlessPublished('NETWORK_ERROR');
    }

    let body: Partial<PublishedShare> & { code?: string };
    try {
      body = await response.json() as Partial<PublishedShare> & { code?: string };
    } catch {
      return uncertainUnlessPublished('HTTP ' + response.status + ' · INVALID_RESPONSE');
    }
    if (!response.ok) {
      if (response.status === 410 && body.code === 'SHARE_EXPIRED') {
        await markLocalShareExpired(credentials.id, credentials.deleteToken);
        throw new Error('SHARE_EXPIRED');
      }
      if (body.code === 'SHARE_CANCELLED') {
        await markLocalShareRevokedSafely(credentials.id, credentials.deleteToken);
        removePublishCredentialsSafely(credentials.id, credentials.deleteToken);
        throw new Error('SHARE_CANCELLED');
      }
      if (body.code === 'SHARE_CONTENT_MISMATCH' || body.code === 'SHARE_ID_CONFLICT') {
        // The server explicitly rejected this snapshot or creator capability.
        // A public artwork with the same ID must never override that conflict.
        return unknown('HTTP ' + response.status + ' · ' + body.code);
      }
      // 4xx and 5xx responses must not be mislabeled as an interrupted
      // response. Keep the pending reservation until server-confirmed revoke.
      const code = typeof body.code === 'string' && /^[A-Z][A-Z0-9_]{1,63}$/.test(body.code)
        ? ' · ' + body.code : '';
      return uncertainUnlessPublished('HTTP ' + response.status + code);
    }
    if (body.id !== credentials.id || body.deleteToken !== credentials.deleteToken) {
      return uncertainUnlessPublished('HTTP ' + response.status + ' · INVALID_RESPONSE');
    }
    return await confirmed();
  };

  const handleDownload = async () => {
    try {
      const success = await exportImage();
      if (success) showToast(t('exportSuccess') || 'Image exported successfully.', 'success');
    } catch {
      showToast(t('exportFailed') || 'Image export failed.', 'error');
    }
  };

  const handleCopy = async () => {
    const result = await copyImage();
    if (result === 'clipboard') {
      showToast(t('shareImageCopiedHint'), 'success');
    } else if (result === 'downloaded') {
      showToast(t('copyImageFallback'), 'success');
    } else {
      showToast(t('exportFailed'), 'error');
    }
  };

  useEffect(() => {
    if (initialState) return; // Returning user — skip onboarding.
    const isDismissed = window.localStorage.getItem(ONBOARDING_DISMISSED_STORAGE_KEY) === 'true';
    if (!isDismissed) setIsOnboardingOpen(true);
  }, [initialState]);

  const { sidebarProps, canvasPreviewProps } = useEditorViewModels({
    language,
    onLanguageChange: handleLanguageChange,
    t,
    desktopView,
    onDesktopViewChange: setDesktopView,
    styleTab,
    onStyleTabChange: setStyleTab,
    templates: {
      templates: editorTemplates,
      onApplyTemplate: handleApplyTemplate,
      customTemplates: customTemplates.customTemplates,
      customTemplateSyncError: customTemplates.syncError,
      customTemplatesSyncing: customTemplates.isSyncing,
      templateReconciliationStatus: customTemplates.reconciliationStatus,
      canSaveCustomTemplate: customTemplates.canSaveCustomTemplate,
      onRetryCustomTemplateSync: customTemplates.retryTemplateSync,
      hasLegacyCustomTemplates: customTemplates.hasLegacyCache,
      canImportLegacyCustomTemplates: customTemplates.canImportLegacyCustomTemplates,
      onImportLegacyCustomTemplates: customTemplates.importLegacyTemplates,
      activeCustomTemplateId: customTemplates.activeCustomTemplateId,
      onApplyCustomTemplate: handleApplyCustomTemplate,
      saveForm: customTemplateSaveForm,
      onDeleteCustomTemplate: customTemplates.deleteCustomTemplate,
      onRenameCustomTemplate: customTemplates.renameCustomTemplate,
    },
    canvas: {
      presetSize,
      canvasWidth,
      canvasHeight,
      onPresetChange: editorCommands.selectCanvasPreset,
      onCanvasWidthChange: setCanvasWidth,
      onCanvasHeightChange: setCanvasHeight,
    },
    content: {
      poem,
      poemStyle,
      editorOpenRequestId,
      onEditorOpenRequestHandled: () => setEditorOpenRequestId(0),
      poemAutofillSuggestion: poemAutofill.suggestion,
      isPoemAutofillMatching: poemAutofill.isMatching,
      onTitleChange: (value) => setPoem((prev) => ({ ...prev, title: value })),
      onAuthorChange: (value) => setPoem((prev) => ({ ...prev, author: value })),
      onBodyChange: (value) => setPoem((prev) => ({ ...prev, body: value })),
      onSourceNoteChange: (value) => setPoem((prev) => ({ ...prev, sourceNote: value })),
      onApplyPoemAutofill: () => {
        const suggestion = poemAutofill.applySuggestionToPoem();
        if (!suggestion) return;
        setPoem({
          title: suggestion.title,
          author: suggestion.author,
          body: suggestion.body,
          sourceNote: suggestion.sourceNote,
        });
      },
      onDismissPoemAutofill: poemAutofill.dismissSuggestion,
      onPoemStyleChange: (updates) => setPoemStyle((prev) => ({ ...prev, ...updates })),
      onResetPoemStyle: () => setPoemStyle({ ...DEFAULT_POEM_STYLE }),
    },
    background: {
      hasPoemText: getPlainPoemText(poem).trim().length > 0,
      backgroundType: background.backgroundType,
      paperId: background.paperId,
      backgroundColor: background.backgroundColor,
      gradientColor1: background.gradientColor1,
      gradientColor2: background.gradientColor2,
      gradientDirection: background.gradientDirection,
      backgroundImage: background.backgroundImage,
      backgroundImageSource: background.backgroundImageSource,
      bgBrightness: background.bgBrightness,
      bgBlur: background.bgBlur,
      aiProvider: background.aiProvider,
      aiPrompt: background.aiPrompt,
      aiError: background.aiError,
      isGeneratingAI: background.isGeneratingAI,
      fileInputRef: background.fileInputRef,
      onBackgroundTypeChange: background.setBackgroundType,
      onPaperIdChange: background.setPaperId,
      onBackgroundColorChange: background.setBackgroundColor,
      onGradientColor1Change: background.setGradientColor1,
      onGradientColor2Change: background.setGradientColor2,
      onGradientDirectionChange: background.setGradientDirection,
      onImageUpload: background.onImageUpload,
      onAiProviderChange: background.onAiProviderChange,
      onAiPromptChange: background.setAiPrompt,
      onGenerateAiBackground: background.onGenerateAiBackground,
      backgroundSize: background.backgroundSize,
      backgroundPosition: background.backgroundPosition,
      onBackgroundPositionChange: background.setBackgroundPosition,
      onBackgroundSizeChange: background.setBackgroundSize,
      onBgBrightnessChange: background.setBgBrightness,
      onBgBlurChange: background.setBgBlur,
    },
    typography,
    decorations: {
      showBorder: decorations.showBorder,
      borderStyle: decorations.borderStyle,
      borderColor: decorations.borderColor,
      borderWidth: decorations.borderWidth,
      showStamp: decorations.showStamp,
      stampSupported,
      stamp: decorations.stamp,
      poemPosition: decorations.poemPosition,
      customTexts: decorations.customTexts,
      logos: decorations.logos,
      signatures: decorations.signatures,
      language,
      getPlacementArea: () => {
        const frame = poemFrameRef.current;
        return {
          // The frame's padding box, which is what element percentages refer to.
          left: frame ? frame.offsetLeft + frame.clientLeft : 0,
          top: frame ? frame.offsetTop + frame.clientTop : 0,
          width: frame?.clientWidth || canvasWidth,
          height: frame?.clientHeight || canvasHeight,
          canvasWidth,
          canvasHeight,
        };
      },
      onAddOrnament: decorations.addLogo,
      onAddCustomText: decorations.addCustomText,
      onAddSignature: decorations.addSignature,
      onShowBorderChange: decorations.setShowBorder,
      onBorderStyleChange: decorations.setBorderStyle,
      onBorderColorChange: decorations.setBorderColor,
      onBorderWidthChange: decorations.setBorderWidth,
      onShowStampChange: decorations.setShowStamp,
      onStampChange: decorations.setStamp,
      onPoemPositionChange: decorations.setPoemPosition,
      onResetStampPosition: decorations.resetStampPosition,
      onCustomTextChange: decorations.updateCustomText,
      onCustomTextRemove: decorations.removeCustomText,
      onCustomTextReorder: decorations.onCustomTextReorder,
      onLogoUpload: handleLogoUpload,
      onLogoChange: decorations.updateLogo,
      onLogoRemove: decorations.removeLogo,
      onLogoReorder: decorations.onLogoReorder,
      onSignatureChange: decorations.updateSignature,
      onSignatureRemove: decorations.removeSignature,
    },
    billing: {
      balance,
      isLoadingBalance,
    },
    exportFormat,
    onExportFormatChange: setExportFormat,
    exportScale,
    onExportScaleChange: setExportScale,
    onDownload: handleDownload,
    onShare: handleShare,
    onCopy: handleCopy,
    onPublishLink: () => { setShareLibraryOpen(false); setPublishDialogVisited(true); setPublishDialogOpen(true); },
    publishLinkLabel: shareCopy[language].publishLink,
    onManageShares: () => { setShareLibraryOpen(true); setPublishDialogVisited(true); setPublishDialogOpen(true); },
    manageSharesLabel: shareCopy[language].manageShares,
    isExporting,
    isSharing,
    canShare,
    containerRef,
    previewRef,
    poemFrameRef,
    poemTextRef,
    poem,
    poemStyle,
    backgroundType: background.backgroundType,
    backgroundStyle: background.backgroundStyle,
    bgBrightness: background.bgBrightness,
    bgBlur: background.bgBlur,
    showBorder: decorations.showBorder,
    borderStyle: decorations.borderStyle,
    borderColor: decorations.borderColor,
    borderWidth: decorations.borderWidth,
    showStamp: decorations.showStamp && stampSupported,
    stamp: decorations.stamp,
    poemPosition: decorations.poemPosition,
    onPoemPositionChange: decorations.setPoemPosition,
    onStampChange: decorations.setStamp,
    canvasWidth,
    canvasHeight,
    customTexts: decorations.customTexts,
    onCustomTextChange: decorations.updateCustomText,
    logos: decorations.logos,
    onLogoChange: decorations.updateLogo,
    signatures: decorations.signatures,
    onSignatureChange: decorations.updateSignature,
    onInteractionStart,
    onInteractionEnd,
    previewZoom,
    onPreviewZoomChange: setPreviewZoom,
    onPreviewZoomReset: () => setPreviewZoom(1),
    scale,
  });

  return (
    <ElementSelectionContext.Provider value={elementSelection}>
    <div className="min-h-dvh bg-transparent flex flex-col lg:flex-row font-sans text-(--app-ink)">
      <Sidebar
        {...sidebarProps}
        canLeaveEditor={canLeaveEditor}
        saveNotice={saveError ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 shadow-lg">
            <span className="min-w-0 flex-1 break-words">{saveError === 'conflict' ? draftMessages.saveConflict : draftMessages.saveFailed}</span>
            {saveError === 'failure' ? (
              <button type="button" onClick={retrySave} className="shrink-0 rounded-md border border-red-400 px-3 py-2 font-medium hover:bg-red-100">
                {draftMessages.retrySaving}
              </button>
            ) : null}
          </div>
        ) : null}
      />

      <CanvasPreview {...canvasPreviewProps} canUndo={canUndo} canRedo={canRedo} onUndo={handleUndo} onRedo={handleRedo} />

      {publishDialogVisited ? (
        <Suspense fallback={publishDialogOpen ? (
          <PublishDialogLoading language={language} initialLibrary={shareLibraryOpen}
            onClose={() => setPublishDialogOpen(false)} />
        ) : null}>
          <PublishDialog
            language={language}
            isOpen={publishDialogOpen}
            onClose={() => setPublishDialogOpen(false)}
            initialLibrary={shareLibraryOpen}
            publish={publishArtwork}
          />
        </Suspense>
      ) : null}

      <Suspense fallback={null}>
        <OnboardingModal
          isOpen={isOnboardingOpen}
          onClose={handleCloseOnboarding}
          onStartEditing={handleStartFromOnboarding}
          t={t}
        />
      </Suspense>
    </div>
    </ElementSelectionContext.Provider>
  );
}

/**
 * Refuse to mount the editable app until the authoritative draft has loaded.
 * On storage errors, allow retry but never overwrite an unread or corrupt draft.
 */
export default function App() {
  const [loaded, setLoaded] = useState<LoadedEditorDraft | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void loadEditorDraft().then((draft) => {
      if (cancelled) releaseDraftObjectUrls(draft.objectUrls);
      else setLoaded(draft);
    }).catch(() => {
      if (!cancelled) setLoadFailed(true);
    });
    return () => { cancelled = true; };
  }, [loadAttempt]);

  // The normal editor uses the user's selected language. During an IndexedDB
  // failure it is not mounted; use the browser's language for a recovery notice.
  const bootLanguage = typeof navigator !== 'undefined' && navigator.language.startsWith('zh') ? 'zh-CN' : 'en';
  const messages = getDraftSafetyMessages(bootLanguage);
  if (loadFailed) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-5 p-6 text-center">
        <p role="alert" className="max-w-lg text-red-700">{messages.loadFailed}</p>
        <button
          type="button"
          onClick={() => { setLoadFailed(false); setLoadAttempt((current) => current + 1); }}
          className="rounded-lg border border-(--app-accent-300) px-5 py-3"
        >
          {messages.retryLoading}
        </button>
      </main>
    );
  }
  if (!loaded) {
    return <main role="status" className="flex min-h-dvh items-center justify-center p-6">{messages.loading}</main>;
  }
  return <EditorApp initialState={loaded.state} initialRevision={loaded.revision}
    promoteInitial={loaded.state !== null && (loaded.revision === 0 || loaded.recoveredPending)} />;
}
