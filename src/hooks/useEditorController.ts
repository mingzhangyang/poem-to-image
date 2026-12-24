import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import type { ElementSelection } from '../elementSelection';
import type { EditorDocument } from '../editorDocument';
import type { DraftProjectTarget } from '../editorDraft/workBinding';
import { createDefaultEditorDocument } from '../editor/defaultDocument';
import { useToast } from '../components/ToastProvider';
import { getPlainPoemText } from '../poemContent';
import { DEFAULT_POEM_STYLE } from '../poemStyle';
import { getDraftSafetyMessages } from '../editorDraftMessages';
import { editorTemplates } from '../templates';
import type { ExportFormat, ExportScale } from '../types';
import { shareCopy } from '../sharing/copy';
import { publishArtwork as publishShareArtwork } from '../sharing/publishArtwork';
import { useCanvasScale } from './useCanvasScale';
import { useEditorViewModels } from './useEditorViewModels';
import { useSidebarNavigation } from './useSidebarNavigation';
import { useImageExporter } from './useImageExporter';
import { useEditorSession, type EditorSessionInitialState, type RestoreOptions } from './useEditorSession';
import { localWorksCopy } from '../localWorks/copy';
import { useUnkeptWork } from '../localWorks/useUnkeptWork';
import { useSceneSettlement } from './useSceneSettlement';

const ONBOARDING_DISMISSED_STORAGE_KEY = 'poem-to-image.onboarding-dismissed';

/** Coordinate transient editor UI and project the session into existing view models. */
export function useEditorController(initial: EditorSessionInitialState) {
  const { showToast } = useToast();
  const { desktopView, setDesktopView, showPanel, styleTab, setStyleTab } = useSidebarNavigation();
  const {
    language, t, handleLanguageChange, poem, setPoem, poemStyle, setPoemStyle,
    poemAutofill, canvasWidth, canvasHeight, presetSize, setCanvasWidth, setCanvasHeight,
    background, typography, decorations, editorCommands,
    customTemplates, handleApplyTemplate, handleApplyCustomTemplate, customTemplateSaveForm,
    stampSupported, editorDocument, exportScene, keepCurrentWork, restoreCloudDocument, canUndo, canRedo, handleUndo, handleRedo,
    workBinding, bindCloudWork, reconcileCloudWork, isPristine,
    saveError, retrySave, balance, isLoadingBalance,
  } = useEditorSession(initial, showPanel);
  const draftMessages = getDraftSafetyMessages(language);

  const [exportFormat, setExportFormat] = useState<ExportFormat>('png');
  const [exportScale, setExportScale] = useState<ExportScale>(2);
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

  // Normal navigation relies on the persistence hook's same-tab handoff.
  // If a write has already failed, require an explicit choice to leave.
  const canLeaveEditor = () => !saveError || window.confirm(
    (saveError === 'conflict' ? draftMessages.saveConflict : draftMessages.saveFailed) +
    '\n\n' + t('leaveUnsavedPrompt'),
  );

  const { onInteractionStart, onInteractionEnd, waitForSceneSettled } = useSceneSettlement();

  const logoUploadEpoch = useRef(0);
  const openCloudDocument = useCallback(async (document: EditorDocument, target: DraftProjectTarget | null, options?: RestoreOptions) => {
    logoUploadEpoch.current += 1;
    selectElement(null);
    setPreviewZoom(1);
    setIsOnboardingOpen(false);
    const { persisted, keptLocalEdits } = await restoreCloudDocument(document, target, options);
    if (keptLocalEdits) showToast(localWorksCopy[language].keptLocalEdits);
    return persisted;
  }, [language, restoreCloudDocument, selectElement, showToast]);
  const newArtwork = useCallback(() => {
    return openCloudDocument(createDefaultEditorDocument(language, true), null, { fresh: true });
  }, [language, openCloudDocument]);
  const { prepareSwitch, unkeptWork } = useUnkeptWork(keepCurrentWork);

  const handleLogoUpload = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;
      const epoch = logoUploadEpoch.current;
      const reader = new FileReader();
      reader.onload = (e) => {
        if (logoUploadEpoch.current !== epoch) return;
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
    shareImage,
    copyImage,
    createShareAssets,
    isExporting,
    isSharing,
    canShare,
  } = useImageExporter(exportFormat, exportScale, exportScene, waitForSceneSettled);

  const publishArtwork = (expiry: '7d' | '30d' | 'never', getAuthorization: () => Promise<string | null>, publicationUserId: string | null = null) =>
    publishShareArtwork(createShareAssets, poem, expiry, getAuthorization, publicationUserId);

  const handleDownload = async () => {
    try {
      const result = await exportImage();
      if (result === 'saved') showToast(t('exportSuccess') || 'Image exported successfully.', 'success');
      else if (result === 'ready') showToast(t('exportTapAgain'), 'success');
    } catch {
      showToast(t('exportFailed') || 'Image export failed.', 'error');
    }
  };

  const handleShare = async () => {
    try {
      const result = await shareImage();
      if (result === 'downloaded') showToast(t('exportSuccess'), 'success');
      else if (result === 'ready') showToast(t('shareTapAgain'), 'success');
    } catch {
      showToast(t('exportFailed'), 'error');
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
    if (initial.initialState) return; // Returning user — skip onboarding.
    const isDismissed = window.localStorage.getItem(ONBOARDING_DISMISSED_STORAGE_KEY) === 'true';
    if (!isDismissed) setIsOnboardingOpen(true);
  }, [initial.initialState]);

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
      onBodyChange: (value) => {
        typography.detectBodyFont(value);
        setPoem((prev) => ({ ...prev, body: value }));
      },
      onSourceNoteChange: (value) => setPoem((prev) => ({ ...prev, sourceNote: value })),
      onApplyPoemAutofill: () => {
        const suggestion = poemAutofill.applySuggestionToPoem();
        if (!suggestion) return;
        setPoem(prev => ({
          ...prev,
          title: prev.title.trim() ? prev.title : suggestion.title,
          author: prev.author.trim() ? prev.author : suggestion.author,
          sourceNote: prev.sourceNote.trim() ? prev.sourceNote : suggestion.sourceNote,
        }));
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
    manageSharesLabel: t('managePublishedShares'),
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

  return {
    language, t, draftMessages, elementSelection, sidebarProps, canvasPreviewProps,
    editorDocument, exportScene, openCloudDocument, newArtwork, prepareSwitch, unkeptWork, workBinding, bindCloudWork, reconcileCloudWork, isPristine,
    canLeaveEditor, saveError, retrySave, canUndo, canRedo, handleUndo, handleRedo,
    publishDialogVisited, publishDialogOpen, shareLibraryOpen, setPublishDialogOpen, publishArtwork,
    isOnboardingOpen, handleCloseOnboarding, handleStartFromOnboarding,
  };
}
