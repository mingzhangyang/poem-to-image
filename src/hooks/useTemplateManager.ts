import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { DEFAULT_POEM_STYLE, isSamePoemLayerStyle } from '../poemStyle';
import { createAsyncIntentGate } from '../asyncIntentGate';
import { createCustomTemplateSaveForm } from '../customTemplateSaveForm';
import { createReusableTemplateParts, type EditorDocument } from '../editorDocument';
import type { EditorTemplateParts, EditorTemplateSections } from '../editorCommands';
import { resolveTemplateForLanguage } from '../templates';
import { matchesTemplateCustomTexts } from '../templates/templateCustomTextMatching';
import type { Language } from '../translations';
import type { ShowPanel } from './useSidebarNavigation';
import type {
  BorderStyle,
  CustomText,
  EditorTemplateId,
  LogoConfig,
  PoemLayerStyle,
  StampConfig,
  SignatureConfig,
  TemplateBackgroundConfig,
  TemplateDecorationsConfig,
  TemplateTypographyConfig,
  TextAlign,
  UserCustomTemplate,
  WritingMode,
} from '../types';

const ACTIVE_TEMPLATE_STORAGE_KEY = 'poem-to-image.active-template';


interface TypographyState {
  fontFamily: string;
  fontSize: number;
  fontWeight?: number;
  textColor: string;
  textAlign: TextAlign;
  writingMode: WritingMode;
  padding: number;
  lineHeight: number;
  letterSpacing: number;
  columns: number;
  columnGap: number;
  textShadowEnabled: boolean;
  textShadowColor: string;
  textShadowBlur: number;
  textShadowOffsetY: number;
  textShadowOffsetX: number;
}

interface DecorationsState {
  showBorder: boolean;
  borderStyle: BorderStyle;
  borderColor: string;
  borderWidth: number;
  showStamp: boolean;
  signatures: SignatureConfig[];
  poemPosition: { positionX: number; positionY: number };
  stamp: StampConfig;
  customTexts: CustomText[];
  logos: LogoConfig[];
}

interface CustomTemplatesState {
  customTemplates: UserCustomTemplate[];
  canSaveCustomTemplate: boolean;
  saveCustomTemplate: (
    name: string,
    background: TemplateBackgroundConfig,
    typography: TemplateTypographyConfig,
    decorations: TemplateDecorationsConfig,
    poemStyle: PoemLayerStyle,
    shouldActivate: () => boolean,
  ) => Promise<UserCustomTemplate | null>;
  applyCustomTemplate: (id: string) => void;
  clearActiveCustomTemplate: () => void;
}

interface UseTemplateManagerParams {
  language: Language;
  hasPersistedEditorState: boolean;
  typography: TypographyState;
  decorations: DecorationsState;
  poemStyle: PoemLayerStyle;
  editorDocument: EditorDocument;
  applyEditorTemplate: (template: EditorTemplateParts, sections?: EditorTemplateSections) => void;
  selectCanvasPreset: (id: string) => void;
  /** Shows a sidebar panel on the user's behalf. */
  showPanel: ShowPanel;
  customTemplates: CustomTemplatesState;
}

function matchesTypography(
  templateId: EditorTemplateId,
  lang: Language,
  typography: TypographyState,
): boolean {
  const resolved = resolveTemplateForLanguage(templateId, lang);
  if (!resolved) return false;
  const t = resolved.typography;
  return (
    typography.fontFamily === t.fontFamily &&
    typography.fontSize === t.fontSize &&
    (typography.fontWeight ?? 400) === (t.fontWeight ?? 400) &&
    typography.textColor === t.textColor &&
    typography.textAlign === t.textAlign &&
    typography.writingMode === t.writingMode &&
    typography.padding === t.padding &&
    typography.lineHeight === t.lineHeight &&
    typography.letterSpacing === t.letterSpacing &&
    typography.columns === t.columns &&
    typography.columnGap === t.columnGap &&
    typography.textShadowEnabled === t.textShadowEnabled &&
    typography.textShadowColor === t.textShadowColor &&
    typography.textShadowBlur === t.textShadowBlur &&
    typography.textShadowOffsetY === t.textShadowOffsetY &&
    typography.textShadowOffsetX === t.textShadowOffsetX
  );
}

function matchesDecorations(
  templateId: EditorTemplateId,
  lang: Language,
  decorations: DecorationsState,
): boolean {
  const resolved = resolveTemplateForLanguage(templateId, lang);
  if (!resolved) return false;
  const d = resolved.decorations;
  return (
    decorations.showBorder === d.showBorder &&
    decorations.borderStyle === d.borderStyle &&
    decorations.borderColor === (d.borderColor ?? resolved.typography.textColor) &&
    decorations.borderWidth === (d.borderWidth ?? 4) &&
    decorations.showStamp === d.showStamp &&
    decorations.poemPosition.positionX === d.poemPosition.positionX &&
    decorations.poemPosition.positionY === d.poemPosition.positionY &&
    decorations.stamp.text === d.stamp.text &&
    // Missing IDs on legacy text seals are equal; selecting a motif is a user edit.
    decorations.stamp.motifId === d.stamp.motifId &&
    decorations.stamp.style === d.stamp.style &&
    // A user-chosen seal mode, face, ink, weathering or font makes these
    // decorations custom; switching UI language must not reapply the stamp.
    decorations.stamp.mode === d.stamp.mode &&
    // A manually chosen optical layout must survive language switching.
    decorations.stamp.compositionMode === d.stamp.compositionMode &&
    decorations.stamp.compositionTightness === d.stamp.compositionTightness &&
    decorations.stamp.compositionVariant === d.stamp.compositionVariant &&
    // Per-character edits are document-specific and must not be localized away.
    JSON.stringify(decorations.stamp.glyphEdits ?? []) === JSON.stringify(d.stamp.glyphEdits ?? []) &&
    decorations.stamp.colorScheme === d.stamp.colorScheme &&
    decorations.stamp.inkColor === d.stamp.inkColor &&
    decorations.stamp.weathering === d.stamp.weathering &&
    decorations.stamp.textScale === d.stamp.textScale &&
    // A pre-upgrade built-in draft has no stroke field. Absence means legacy
    // ink, not a user edit, so it must still receive localized decorations.
    (decorations.stamp.textStrokeWidthPct === d.stamp.textStrokeWidthPct ||
      (decorations.stamp.textStrokeWidthPct === undefined && d.stamp.textStrokeWidthPct === 2)) &&
    decorations.stamp.textureStyle === d.stamp.textureStyle &&
    decorations.stamp.textureSeed === d.stamp.textureSeed &&
    decorations.stamp.fontFamily === d.stamp.fontFamily &&
    decorations.stamp.positionX === d.stamp.positionX &&
    decorations.stamp.positionY === d.stamp.positionY &&
    decorations.stamp.size === d.stamp.size &&
    decorations.stamp.rotation === d.stamp.rotation &&
    decorations.stamp.opacity === d.stamp.opacity &&
    // A text-box edit (including its font) must not be overwritten by localization.
    matchesTemplateCustomTexts(decorations.customTexts, d.customTexts) &&
    // Preserve any user-edited signature during a language switch instead of
    // silently replacing it with the template's localized placeholder.
    decorations.signatures.length === (d.signatures?.length ?? 0) &&
    decorations.signatures.every((sig, index) => {
      const expected = d.signatures?.[index];
      return expected !== undefined &&
        (Object.keys(expected) as Array<keyof SignatureConfig>).every((key) => sig[key] === expected[key]);
    })
  );
}

function matchesPoemStyle(
  templateId: EditorTemplateId,
  lang: Language,
  poemStyle: PoemLayerStyle,
): boolean {
  const resolved = resolveTemplateForLanguage(templateId, lang);
  if (!resolved?.poemStyle) return false;
  return isSamePoemLayerStyle(poemStyle, resolved.poemStyle);
}

export function useTemplateManager({
  language,
  hasPersistedEditorState,
  typography,
  decorations,
  poemStyle,
  editorDocument,
  applyEditorTemplate,
  selectCanvasPreset,
  showPanel,
  customTemplates,
}: UseTemplateManagerParams) {
  const [activeTemplateId, setActiveTemplateId] = useState<EditorTemplateId | null>(null);
  const previousLanguageRef = useRef(language);
  // Selection intent outlives individual cloud writes. Saving data does not
  // grant a pending request permission to replace a newer user selection.
  const selectionIntentRef = useRef(createAsyncIntentGate());
  const saveInFlightRef = useRef(false);
  // The save form lives here, not in the Templates panel, which unmounts when
  // another panel is shown while its save keeps running.
  const [saveForm] = useState(createCustomTemplateSaveForm);
  const saveFormState = useSyncExternalStore(saveForm.subscribe, saveForm.getState);

  // ── Apply built-in template ───────────────────────────────────────────────

  const applyTemplateById = useCallback(
    (templateId: EditorTemplateId, options?: { revealPanel?: boolean }): boolean => {
      const template = resolveTemplateForLanguage(templateId, language);
      if (!template) return false;

      applyEditorTemplate({
        background: template.background,
        typography: template.typography,
        decorations: template.decorations,
        poemStyle: template.poemStyle ?? { ...DEFAULT_POEM_STYLE },
      });
      setActiveTemplateId(templateId);

      if (options?.revealPanel ?? true) {
        showPanel('style', 'templates');
      }

      return true;
    },
    [language, applyEditorTemplate, showPanel],
  );

  // ── Public handlers ───────────────────────────────────────────────────────

  const handleApplyTemplate = useCallback(
    (templateId: EditorTemplateId) => {
      if (!applyTemplateById(templateId)) return;
      if (templateId === 'xunyang-autumn-moon') selectCanvasPreset('classic-16x9');
      selectionIntentRef.current.invalidate();
      customTemplates.clearActiveCustomTemplate();
    },
    [applyTemplateById, customTemplates, selectCanvasPreset],
  );

  const handleApplyCustomTemplate = useCallback(
    (id: string) => {
      const template = customTemplates.customTemplates.find((t) => t.id === id);
      if (!template) return;
      selectionIntentRef.current.invalidate();
      applyEditorTemplate({
        background: template.background,
        typography: template.typography,
        decorations: template.decorations,
        poemStyle: template.poemStyle,
      });
      customTemplates.applyCustomTemplate(id);
      setActiveTemplateId(null);
      showPanel('style', 'templates');
    },
    [applyEditorTemplate, customTemplates, showPanel],
  );

  const handleSaveCustomTemplate = useCallback(
    async (name: string): Promise<boolean> => {
      // The identity may be unresolved while Clerk loads or changes account.
      // Do not treat a silent null result as a completed user save.
      if (!customTemplates.canSaveCustomTemplate) return false;
      // Refuse an overlapping save before it can claim the selection intent
      // of the one already in flight.
      if (saveInFlightRef.current) return false;
      saveInFlightRef.current = true;
      try {
        const saveEpoch = selectionIntentRef.current.begin();
        const shouldActivate = () => selectionIntentRef.current.isCurrent(saveEpoch);
        const { background: bgConfig, typography: typConfig, decorations: decConfig, poemStyle } =
          createReusableTemplateParts(editorDocument);
        const created = await customTemplates.saveCustomTemplate(
          name, bgConfig, typConfig, decConfig, poemStyle, shouldActivate,
        );
        if (!created) return false;
        // Never reset a template selected while this save was in flight.
        if (shouldActivate()) setActiveTemplateId(null);
        return true;
      } finally {
        saveInFlightRef.current = false;
      }
    },
    [editorDocument, customTemplates],
  );

  const handleSubmitCustomTemplateSave = useCallback(
    () => saveForm.submit(handleSaveCustomTemplate),
    [saveForm, handleSaveCustomTemplate],
  );

  // ── Restore active template from localStorage on mount ────────────────────

  useEffect(() => {
    const storedTemplateId = window.localStorage.getItem(
      ACTIVE_TEMPLATE_STORAGE_KEY,
    ) as EditorTemplateId | null;
    if (!storedTemplateId) return;

    const template = resolveTemplateForLanguage(storedTemplateId, language);
    if (!template) {
      window.localStorage.removeItem(ACTIVE_TEMPLATE_STORAGE_KEY);
      return;
    }

    // A saved editor draft takes precedence over the template selection marker.
    // Applying the template again on mount would erase custom fonts/backgrounds.
    if (!hasPersistedEditorState) {
      applyEditorTemplate({
        background: template.background,
        typography: template.typography,
        decorations: template.decorations,
        poemStyle: template.poemStyle ?? { ...DEFAULT_POEM_STYLE },
      });
    }
    setActiveTemplateId(storedTemplateId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Persist active template to localStorage ───────────────────────────────

  useEffect(() => {
    if (!activeTemplateId) {
      window.localStorage.removeItem(ACTIVE_TEMPLATE_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(ACTIVE_TEMPLATE_STORAGE_KEY, activeTemplateId);
  }, [activeTemplateId]);

  // ── Sync typography/decorations on language change ────────────────────────

  useEffect(() => {
    const previousLanguage = previousLanguageRef.current;
    if (previousLanguage === language) return;

    if (!activeTemplateId) {
      previousLanguageRef.current = language;
      return;
    }

    const shouldSyncTypography = matchesTypography(activeTemplateId, previousLanguage, typography);
    const shouldSyncDecorations = matchesDecorations(
      activeTemplateId,
      previousLanguage,
      decorations,
    );
    const shouldSyncPoemStyle = matchesPoemStyle(activeTemplateId, previousLanguage, poemStyle);

    if (shouldSyncTypography || shouldSyncDecorations || shouldSyncPoemStyle) {
      const resolved = resolveTemplateForLanguage(activeTemplateId, language);
      if (resolved) {
        applyEditorTemplate({
          background: resolved.background,
          typography: resolved.typography,
          decorations: shouldSyncDecorations && decorations.stamp.textStrokeWidthPct === undefined
            ? {
              ...resolved.decorations,
              // Do not silently thicken an old seal while changing its language.
              stamp: { ...resolved.decorations.stamp, textStrokeWidthPct: undefined },
            }
            : resolved.decorations,
          poemStyle: resolved.poemStyle ?? { ...DEFAULT_POEM_STYLE },
        }, {
          background: false,
          typography: shouldSyncTypography,
          decorations: shouldSyncDecorations,
          poemStyle: shouldSyncPoemStyle,
        });
      }
    }

    previousLanguageRef.current = language;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTemplateId, language]);

  return {
    activeTemplateId,
    handleApplyTemplate,
    handleApplyCustomTemplate,
    customTemplateSaveForm: {
      ...saveFormState,
      onOpen: saveForm.open,
      onClose: saveForm.close,
      onNameChange: saveForm.setName,
      onSubmit: handleSubmitCustomTemplateSave,
    },
  };
}
