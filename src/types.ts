// Compatibility entry point. Domain modules import their direct type dependencies.
export type {
  WritingMode, TextAlign, FontWeight, PoemContentData,
  PoemAutofillSuggestion, PoemSectionPlacement, PoemLayerStyle,
} from './types/typography';
export type {
  BorderStyle, StampStyle, SignatureFlourish, CustomText,
  LogoConfig, PositionedElement, SignatureConfig, StampGlyphEdit,
  StampConfig, PlacementArea,
} from './types/decorations';
export type {
  BackgroundType, BackgroundImageSource, TemplateBackgroundConfig,
} from './types/background';
export type {
  EditorTemplateId, TemplateTypographyConfig, TemplateDecorationsConfig, EditorTemplateDefinition,
  UserCustomTemplate, TemplateReconciliationStatus,
} from './types/templates';
export { CREDIT_COST } from './types/billing';
export type {
  AiProvider, BillingPackage, BillingTransactionItem, BillingSectionProps,
} from './types/billing';
export type {
  SidebarPanel, StyleTab, DesktopSidebarView, CustomTemplateSaveFormProps,
  TemplateSectionProps, CanvasSizeSectionProps, ContentSectionProps, BackgroundSectionProps,
  TypographySectionProps, DecorationsSectionProps, TranslateFn, ControlSectionProps,
} from './types/panels';
export type {
  ExportScale, ExportFormat, SidebarProps, CanvasPreviewProps,
} from './types/editorViews';
