import type { CSSProperties, ChangeEvent, ReactNode, RefObject } from 'react';
import type { Language, TranslationKey } from './translations';
import type { PaperId } from './paperStyles';
import type { SealMotifId } from './sealMotifs';

export type AiProvider = 'gemini' | 'openai';
export const CREDIT_COST: Record<AiProvider, number> = { gemini: 2, openai: 1 };
export type BackgroundType = 'solid' | 'paper' | 'gradient' | 'transparent' | 'image' | 'ai';
export type BackgroundImageSource = 'template' | 'upload' | 'ai' | null;
export type WritingMode = 'horizontal-tb' | 'vertical-rl';
export type TextAlign = 'left' | 'center' | 'right';
/** Multi-weight font faces available in the typography picker. */
export type FontWeight = 400 | 500 | 700;
export type BorderStyle =
  | 'solid'
  | 'dashed'
  | 'double'
  | 'shadow'
  | 'gradient'
  | 'broken'
  | 'overflow'
  | 'brush'
  | 'ink'
  | 'cloud'
  | 'wave'
  | 'fractal'
  | 'meander'
  | 'leiwen'
  | 'ornamental'
  | 'envelope';
export type StampStyle = 'square' | 'round' | 'brush' | 'rect-vertical' | 'rect-horizontal' | 'oval';
export type SignatureFlourish = 'none' | 'swoosh' | 'double' | 'loop' | 'strike' | 'wave' | 'underline';
export type EditorTemplateId =
  | 'kraft-fiber'
  | 'linen-fabric'
  | 'ink-dyed-paper'
  | 'bamboo-fiber'

  | 'vermilion-paper'
  | 'gold-fleck-paper'
  | 'ivory-silk'
  | 'ivory-fiber'
  | 'green-lined-paper'
  | 'golden-silk'

  | 'ink-wash'
  | 'bluebird-manuscript'
  | 'blue-meadow-manuscript'
  | 'blue-butterfly-manuscript'
  | 'song-floral'
  | 'blue-green-landscape'
  | 'art-nouveau'
  | 'midnight-star-chart'
  | 'botanical-specimen'
  | 'indigo-washi'
  | 'lone-fisherman'
  | 'milky-way'
  | 'tower-reaching-stars'
  | 'chrysanthemum-south-mountain'
  | 'great-river-east'
  | 'willow-breeze'
  | 'grassland-breeze'
  | 'pine-snow'
  | 'sunset-afterglow'
  | 'moonlit-landscape'
  | 'daffodil-lake'
  | 'autumn-forked-path'
  | 'dover-beach'
  | 'tudor-rose'
  | 'feathered-hope'
  | 'midnight-tyger'
  | 'gothic-rose-window'
  | 'greek-laurel'
  | 'old-library'
  | 'olive-branch'
  | 'lavender-sprigs'
  | 'ivy-vines'
  | 'oak-leaves'
  | 'scottish-moor'
  | 'coastal-lighthouse'
  | 'provence-fields'
  | 'new-england-autumn'
  | 'cross-at-dawn'
  | 'good-shepherd'
  | 'dove-and-olive'
  | 'bethlehem-star'
  | 'vine-and-branches'
  | 'resurrection-morning'
  | 'auspicious-clouds'
  | 'pastoral-homestead'
  | 'peach-blossom'
  | 'plum-blossom'
  | 'orchid-grace'
  | 'bamboo-brush'
  | 'chrysanthemum-brush'
  | 'western-pass'
  | 'listening-to-rain'
  | 'xunyang-autumn-moon'
  | 'modern-minimal'
  | 'minimal-rice-paper'
  | 'minimal-parchment'
  | 'minimal-mist-cotton'
  | 'minimal-grid-paper'
  | 'minimal-dot-paper'
  | 'minimal-writing-paper'
  | 'minimal-dawn-gradient'
  | 'cyberpunk'
  | 'japanese-magazine'
  | 'mountain-mist-photo'
  | 'ocean-dawn-photo'
  | 'city-night-photo'
  | 'ink-pine-mist-photo'
  | 'colorblock-cyan-magenta'
  | 'postcard-vintage-travel'
  | 'postcard-poetry-minimal'
  | 'postcard-botanical'
  | 'postcard-premium-europe'
  | 'postcard-premium-botanical'
  | 'postcard-premium-letter-collage'
  | 'postcard-premium-seaside'
  | 'graceful-whitespace'
  | 'parchment-scroll'
  | 'wax-sealed-letter'
  | 'illuminated-manuscript'
  | 'bamboo-scroll'
;
export type ExportScale = 1 | 2 | 3;
export type ExportFormat = 'png' | 'jpg' | 'webp';

export interface CustomText {
  /** Optional per-box override; missing retains the card-wide font. */
  fontFamily?: string;
  id: string;
  text: string;
  fontSize: number;
  color: string;
  writingMode: WritingMode;
  rotation: number;
  positionX: number;
  positionY: number;
  zIndex?: number;
  exportLeft?: number;
  exportTop?: number;
  /** Text box width as a percentage of the container width. undefined = max-content (auto). */
  boxWidth?: number;
}

export interface LogoConfig {
  ornamentId?: string;
  aboveText?: boolean;
  flipped?: boolean;
  id: string;
  imageUrl: string;
  positionX: number;
  positionY: number;
  size: number;
  rotation: number;
  opacity: number;
  zIndex?: number;
  exportLeft?: number;
  exportTop?: number;
}

export interface PositionedElement {
  positionX: number;
  positionY: number;
  exportLeft?: number;
  exportTop?: number;
  /** Text box width as a percentage of the container width. undefined = max-content (auto). */
  boxWidth?: number;
}

/** A control panel; each one is a desktop rail tab and a mobile destination. */
export type SidebarPanel = 'content' | 'style' | 'typography' | 'canvas' | 'elements';
export type StyleTab = 'templates' | 'background';

/** What the desktop sidebar shows next to its navigation rail. */
export type DesktopSidebarView = SidebarPanel | 'settings';

export interface SignatureConfig {
  id: string;
  text: string;
  font: string;
  color: string;
  fontSize: number;
  slant: number;
  thickness: number;
  flourish: SignatureFlourish;
  positionX: number;
  positionY: number;
  opacity: number;
  rotation: number;
  zIndex?: number;
}

/** Per-character adjustments relative to an automatically composed seal.
 * Coordinates use percentage points of its complete width/height. */
export interface StampGlyphEdit {
  index: number;
  character: string;
  offsetX: number; // -20..20
  offsetY: number; // -20..20
  widthPct: number; // 70..130
  heightPct: number; // 70..130
  locked: boolean; // Locks adjustment fields; composition still reflows.
}

export interface StampConfig {
  text: string;
  style: StampStyle;
  /** Optional shorter/longer side ratio (0.45–0.90) for new non-square forms; legacy styles ignore it. */
  shapeRatio?: number;
  /** Optional: a hand-authored vector motif replaces glyphs without rewriting the saved text. */
  motifId?: SealMotifId;
  /** Optional: missing means legacy visual rules for all saved artworks/templates. */
  mode?: 'zhuwen' | 'baiwen' | 'modern';
  /** Optional: absent preserves previously saved fixed-cell composition exactly. */
  compositionMode?: 'legacy' | 'whole' | 'name';
  /** 0–100; only active in whole/name modes; missing means 70%. */
  compositionTightness?: number;
  /** Rank among deterministic whole-seal candidate topologies: 0 recommended, 1/2 alternatives. */
  compositionVariant?: 0 | 1 | 2;
  /** Optional for new whole-seal editors; absent preserves prior output. */
  glyphEdits?: StampGlyphEdit[];
  colorScheme?: 'outline' | 'filled';
  inkColor?: string;
  weathering?: number;
  /** Optional; missing is the original dotted texture used by saved drafts. */
  textureStyle?: 'classic' | 'natural';
  /** Stable identity of the normalized natural impression, independent of ink color/size. */
  textureSeed?: number;
  /** Glyph size relative to the historical layout (0.7–1.1); absent = 1. */
  textScale?: number;
  /** Added glyph stroke as a percentage of seal size (0–4); absent = 0 for legacy art. */
  textStrokeWidthPct?: number;
  positionX: number;
  positionY: number;
  size: number;
  rotation: number;
  opacity: number;
  fontFamily: string;
}

export interface TemplateBackgroundConfig {
  backgroundType: Exclude<BackgroundType, 'ai'>;
  /** Optional for backwards compatibility with templates saved before paper support. */
  paperId?: PaperId;
  backgroundColor: string;
  gradientColor1: string;
  gradientColor2: string;
  gradientDirection: string;
  backgroundImage?: string | null;
  backgroundImageSource?: BackgroundImageSource;
  backgroundSize?: 'cover' | 'contain' | 'stretch';
  backgroundPosition?: string;
  bgBrightness: number;
  bgBlur: number;
}

export interface TemplateTypographyConfig {
  fontFamily: string;
  fontSize: number;
  /** Optional on disk: legacy artwork defaults to regular 400. */
  fontWeight?: FontWeight;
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

export interface TemplateDecorationsConfig {
  showBorder: boolean;
  borderStyle: BorderStyle;
  borderColor?: string;
  borderWidth?: number;
  showStamp: boolean;
  stamp: StampConfig;
  poemPosition: PositionedElement;
  customTexts: CustomText[];
  logos: LogoConfig[];
  signatures?: SignatureConfig[];
}

export interface EditorTemplateDefinition {
  id: EditorTemplateId;
  nameKey: TranslationKey;
  descriptionKey: TranslationKey;
  seriesKey: TranslationKey;
  usesBackgroundImage?: boolean;
  previewImage?: string;
  accentFrom: string;
  accentTo: string;
  background: TemplateBackgroundConfig;
  typography: TemplateTypographyConfig;
  decorations: TemplateDecorationsConfig;
  poemStyle?: PoemLayerStyle;
}

export interface UserCustomTemplate {
  id: string;
  name: string;
  createdAt: number;
  accentFrom: string;
  accentTo: string;
  background: TemplateBackgroundConfig;
  typography: TemplateTypographyConfig;
  decorations: TemplateDecorationsConfig;
  poemStyle: PoemLayerStyle;
}

export type TemplateReconciliationStatus = 'idle' | 'pending' | 'checking' | 'refreshed' | 'failed';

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
  customTemplateSyncError: 'load' | 'mutation' | 'storage' | null;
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

export interface PoemContentData {
  title: string;
  author: string;
  body: string;
  sourceNote: string;
}

export interface PoemAutofillSuggestion extends PoemContentData {
  id: string;
  source: string;
  licenseStatus: 'public-domain';
  licenseNote: string;
  confidence: number;
}

export type PoemSectionPlacement = 'before-body' | 'after-body' | 'after-author';

export interface PoemLayerStyle {
  titleFontFamily?: string;
  bodyFontFamily?: string;
  authorFontFamily?: string;
  titleScale: number;
  /** Inherits global poem weight until explicitly overridden. */
  titleFontWeight?: FontWeight | 'inherit';
  titleOpacity: number;
  titleLineHeight: number;
  titleLetterSpacing: number;
  titleBodyGap: number;
  titleAlign: TextAlign;
  titlePlacement: Exclude<PoemSectionPlacement, 'after-author'>;
  /** Multiplier of the global base font size; 1 preserves legacy body text. */
  bodyScale: number;
  /** Inherits global poem weight until explicitly overridden. */
  bodyFontWeight?: FontWeight | 'inherit';
  bodyLineHeight: number;
  /** Optional for legacy documents; affects only vertical body layout. */
  bodyVerticalBlocks?: number;
  bodyVerticalBlockGap?: number;
  bodyLetterSpacing: number;
  bodyAlign: TextAlign;
  authorScale: number;
  /** Inherits global poem weight until explicitly overridden. */
  authorFontWeight?: FontWeight | 'inherit';
  authorOpacity: number;
  authorLineHeight: number;
  authorLetterSpacing: number;
  authorBodyGap: number;
  authorAlign: TextAlign;
  /** Auto: horizontal before-body; vertical beside the title when present, else after-body. */
  authorPlacement: 'auto' | Exclude<PoemSectionPlacement, 'after-author'>;
  sourceScale: number;
  /** Inherits global poem weight until explicitly overridden. */
  sourceFontWeight?: FontWeight | 'inherit';
  sourceOpacity: number;
  sourceLineHeight: number;
  sourceLetterSpacing: number;
  sourceGap: number;
  sourceAlign: TextAlign;
  sourcePlacement: PoemSectionPlacement;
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

/**
 * Where element positions are measured: the poem frame inside the canvas
 * padding, with its offset in the canvas and the canvas size, all in
 * unscaled canvas pixels.
 */
export interface PlacementArea {
  left: number;
  top: number;
  width: number;
  height: number;
  canvasWidth: number;
  canvasHeight: number;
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

export interface SidebarProps {
  language: Language;
  onLanguageChange: (value: Language) => void;
  t: TranslateFn;
  desktopView: DesktopSidebarView;
  onDesktopViewChange: (view: DesktopSidebarView) => void;
  styleTab: StyleTab;
  onStyleTabChange: (tab: StyleTab) => void;
  templates: TemplateSectionProps;
  canvas: CanvasSizeSectionProps;
  content: ContentSectionProps;
  background: BackgroundSectionProps;
  typography: TypographySectionProps;
  decorations: DecorationsSectionProps;
  billing: Pick<BillingSectionProps, 'balance' | 'isLoadingBalance'>;
  canvasWidth: number;
  canvasHeight: number;
  exportFormat: ExportFormat;
  onExportFormatChange: (value: ExportFormat) => void;
  exportScale: ExportScale;
  onExportScaleChange: (value: ExportScale) => void;
  onDownload: () => void;
  onShare: () => void;
  onCopy: () => void;
  onPublishLink: () => void;
  publishLinkLabel: string;
  onManageShares: () => void;
  manageSharesLabel: string;
  isExporting: boolean;
  isSharing: boolean;
  canShare: boolean;
}

export interface CanvasPreviewProps {
  containerRef: RefObject<HTMLDivElement | null>;
  previewRef: RefObject<HTMLDivElement | null>;
  poemFrameRef: RefObject<HTMLDivElement | null>;
  poemTextRef: RefObject<HTMLDivElement | null>;
  t: TranslateFn;
  language: Language;
  poem: PoemContentData;
  poemStyle: PoemLayerStyle;
  backgroundType: BackgroundType;
  backgroundImage: string | null;
  backgroundStyle: CSSProperties;
  bgBrightness: number;
  bgBlur: number;
  fontFamily: string;
  fontSize: number;
  fontWeight: FontWeight;
  textColor: string;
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
  showBorder: boolean;
  borderStyle: BorderStyle;
  borderColor: string;
  borderWidth: number;
  showStamp: boolean;
  stamp: StampConfig;
  poemPosition: PositionedElement;
  onPoemPositionChange: (updates: Partial<PositionedElement>) => void;
  onStampChange: (updates: Partial<StampConfig>) => void;
  canvasWidth: number;
  canvasHeight: number;
  customTexts: CustomText[];
  onCustomTextChange: (id: string, updates: Partial<CustomText>) => void;
  logos: LogoConfig[];
  onLogoChange: (id: string, updates: Partial<LogoConfig>) => void;
  signatures: SignatureConfig[];
  onSignatureChange: (id: string, updates: Partial<SignatureConfig>) => void;
  exportFormat: ExportFormat;
  onExportFormatChange: (value: ExportFormat) => void;
  exportScale: ExportScale;
  onExportScaleChange: (value: ExportScale) => void;
  onDownload: () => void;
  onShare: () => void;
  onCopy: () => void;
  onPublishLink: () => void;
  publishLinkLabel: string;
  onManageShares: () => void;
  manageSharesLabel: string;
  isExporting: boolean;
  isSharing: boolean;
  canShare: boolean;
  onInteractionStart: () => void;
  onInteractionEnd: () => void;
  previewZoom: number;
  onPreviewZoomChange: (value: number) => void;
  onPreviewZoomReset: () => void;
  scale: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

export interface BillingPackage {
  id: string;
  name: string;
  credits: number;
  priceCents: number;
  currency: string;
}

export interface BillingTransactionItem {
  id: string;
  type: string;
  amount: number;
  status: string;
  provider: string | null;
  created_at: string;
}

export interface BillingSectionProps {
  balance: number | null;
  isLoadingBalance: boolean;
  packages: BillingPackage[];
  isLoadingPackages: boolean;
  history: BillingTransactionItem[];
  isLoadingHistory: boolean;
  isPurchasing: boolean;
  onPurchase: (packageId: string) => Promise<void>;
}

export interface ControlSectionProps {
  title: string;
  icon: ReactNode;
  summary?: string;
  action?: ReactNode;
  children: ReactNode;
  /** Optional per-section accent color (CSS value), e.g. 'var(--app-cat-templates)'. */
  tint?: string;
}
