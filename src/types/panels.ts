import type { ChangeEvent, ReactNode, RefObject } from 'react';
import type { TranslationKey } from '../translations';
import type { PaperId } from '../paperStyles';
import type { AiProvider } from './billing';
import type { BackgroundType, BackgroundImageSource } from './background';
import type { FontWeight, PoemAutofillSuggestion, PoemContentData, PoemLayerStyle, TextAlign, WritingMode } from './typography';
import type { BorderStyle, CustomText, LogoConfig, PlacementArea, PositionedElement, SignatureConfig, StampConfig } from './decorations';
import type { EditorTemplateDefinition, EditorTemplateId, TemplateReconciliationStatus, UserCustomTemplate } from './templates';

/** A control panel; each one is a desktop rail tab and a mobile destination. */
export type SidebarPanel = 'content' | 'style' | 'typography' | 'canvas' | 'elements';
export type StyleTab = 'templates' | 'background';

/** What the desktop sidebar shows next to its navigation rail. */
export type DesktopSidebarView = SidebarPanel | 'settings';

export interface CustomTemplateSaveFormProps {
  isOpen: boolean;
  name: string;
  /** A save is in flight; the form is locked until it settles. */
  isSubmitting: boolean;
  onOpen: () => void;
  onClose: () => void;
  onNameChange: (name: string) => void;
  /** Saves the typed name; resolves false if the save was not confirmed. */
  onSubmit: () => Promise<boolean>;
}

export interface TemplateSectionProps {
  templates: EditorTemplateDefinition[];
  onApplyTemplate: (id: EditorTemplateId) => void;
  customTemplates: UserCustomTemplate[];
  customTemplateSyncError: 'load' | 'mutation' | 'storage' | 'limit' | null;
  customTemplatesSyncing: boolean;
  templateReconciliationStatus: TemplateReconciliationStatus;
  canSaveCustomTemplate: boolean;
  onRetryCustomTemplateSync: () => void;
  hasLegacyCustomTemplates: boolean;
  canImportLegacyCustomTemplates: boolean;
  onImportLegacyCustomTemplates: () => void;
  activeCustomTemplateId: string | null;
  onApplyCustomTemplate: (id: string) => void;
  /** The "Save as template" form; owned above the panel so it survives remounts. */
  saveForm: CustomTemplateSaveFormProps;
  onDeleteCustomTemplate: (id: string) => Promise<void>;
  onRenameCustomTemplate: (id: string, name: string) => Promise<void>;
}

export interface CanvasSizeSectionProps {
  presetSize: string;
  canvasWidth: number;
  canvasHeight: number;
  onPresetChange: (value: string) => void;
  onCanvasWidthChange: (value: number) => void;
  onCanvasHeightChange: (value: number) => void;
}

export interface ContentSectionProps {
  poem: PoemContentData;
  poemStyle: PoemLayerStyle;
  editorOpenRequestId?: number;
  onEditorOpenRequestHandled?: () => void;
  poemAutofillSuggestion: PoemAutofillSuggestion | null;
  isPoemAutofillMatching: boolean;
  onTitleChange: (value: string) => void;
  onAuthorChange: (value: string) => void;
  onBodyChange: (value: string) => void;
  onSourceNoteChange: (value: string) => void;
  onApplyPoemAutofill: () => void;
  onDismissPoemAutofill: () => void;
  onPoemStyleChange: (updates: Partial<PoemLayerStyle>) => void;
  onResetPoemStyle: () => void;
}

export interface BackgroundSectionProps {
  hasPoemText: boolean;
  backgroundType: BackgroundType;
  paperId: PaperId;
  backgroundColor: string;
  gradientColor1: string;
  gradientColor2: string;
  gradientDirection: string;
  backgroundImage: string | null;
  backgroundImageSource: BackgroundImageSource;
  backgroundSize: 'cover' | 'contain' | 'stretch';
  bgBrightness: number;
  bgBlur: number;
  aiProvider: AiProvider;
  aiPrompt: string;
  aiError: string;
  isGeneratingAI: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onBackgroundTypeChange: (value: BackgroundType) => void;
  onPaperIdChange: (value: PaperId) => void;
  onBackgroundColorChange: (value: string) => void;
  onGradientColor1Change: (value: string) => void;
  onGradientColor2Change: (value: string) => void;
  onGradientDirectionChange: (value: string) => void;
  onImageUpload: (event: ChangeEvent<HTMLInputElement>) => void;
  onAiProviderChange: (value: AiProvider) => void;
  onAiPromptChange: (value: string) => void;
  onGenerateAiBackground: () => void;
  backgroundPosition: string;
  onBackgroundPositionChange: (value: string) => void;
  onBackgroundSizeChange: (value: 'cover' | 'contain' | 'stretch') => void;
  onBgBrightnessChange: (value: number) => void;
  onBgBlurChange: (value: number) => void;
}

export interface TypographySectionProps {
  fontFamily: string;
  fontSize: number;
  fontWeight: FontWeight;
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
  onFontFamilyChange: (value: string) => void;
  onFontSizeChange: (value: number) => void;
  onFontWeightChange: (value: FontWeight) => void;
  onTextColorChange: (value: string) => void;
  onTextAlignChange: (value: TextAlign) => void;
  onWritingModeChange: (value: WritingMode) => void;
  onPaddingChange: (value: number) => void;
  onLineHeightChange: (value: number) => void;
  onLetterSpacingChange: (value: number) => void;
  onColumnsChange: (value: number) => void;
  onColumnGapChange: (value: number) => void;
  onTextShadowEnabledChange: (value: boolean) => void;
  onTextShadowColorChange: (value: string) => void;
  onTextShadowBlurChange: (value: number) => void;
  onTextShadowOffsetYChange: (value: number) => void;
  onTextShadowOffsetXChange: (value: number) => void;
}

export interface DecorationsSectionProps {
  language: string;
  getPlacementArea: () => PlacementArea;
  onAddOrnament: (imageUrl: string, options: Partial<LogoConfig>) => string;
  showBorder: boolean;
  borderStyle: BorderStyle;
  borderColor: string;
  borderWidth: number;
  showStamp: boolean;
  stampSupported: boolean;
  stamp: StampConfig;
  poemPosition: PositionedElement;
  customTexts: CustomText[];
  logos: LogoConfig[];
  signatures: SignatureConfig[];
  onAddCustomText: () => void;
  onAddSignature: () => void;
  onShowBorderChange: (value: boolean) => void;
  onBorderStyleChange: (value: BorderStyle) => void;
  onBorderColorChange: (value: string) => void;
  onBorderWidthChange: (value: number) => void;
  onShowStampChange: (value: boolean) => void;
  onStampChange: (updates: Partial<StampConfig>) => void;
  onPoemPositionChange: (updates: Partial<PositionedElement>) => void;
  onResetStampPosition: () => void;
  onCustomTextChange: (id: string, updates: Partial<CustomText>) => void;
  onCustomTextRemove: (id: string) => void;
  onCustomTextReorder: (id: string, direction: 'up' | 'down' | 'top' | 'bottom') => void;
  onLogoUpload: (event: ChangeEvent<HTMLInputElement>) => void;
  onLogoChange: (id: string, updates: Partial<LogoConfig>) => void;
  onLogoRemove: (id: string) => void;
  onLogoReorder: (id: string, direction: 'up' | 'down' | 'top' | 'bottom') => void;
  onSignatureChange: (id: string, updates: Partial<SignatureConfig>) => void;
  onSignatureRemove: (id: string) => void;
}

export type TranslateFn = (key: TranslationKey) => string;

export interface ControlSectionProps {
  title: string;
  icon: ReactNode;
  summary?: string;
  action?: ReactNode;
  children: ReactNode;
  /** Optional per-section accent color (CSS value), e.g. 'var(--app-cat-templates)'. */
  tint?: string;
  /** Hide the visible heading when a parent tablist already titles this section. */
  hideHeading?: boolean;
}
