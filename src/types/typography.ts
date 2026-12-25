export type WritingMode = 'horizontal-tb' | 'vertical-rl';
export type TextAlign = 'left' | 'center' | 'right';
/** Multi-weight font faces available in the typography picker. */
export type FontWeight = 400 | 500 | 700;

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
  /** Explicit spacing overrides; absent values use the original document geometry. */
  titleHorizontalLineHeight?: number;
  titleHorizontalLetterSpacing?: number;
  authorHorizontalLineHeight?: number;
  authorHorizontalLetterSpacing?: number;
  bodyHorizontalLineHeight?: number;
  bodyHorizontalLetterSpacing?: number;
  sourceHorizontalLineHeight?: number;
  sourceHorizontalLetterSpacing?: number;
  titleVerticalCharacterGap?: number;
  authorVerticalCharacterGap?: number;
  bodyVerticalCharacterGap?: number;
  sourceVerticalCharacterGap?: number;
  titleVerticalLineGap?: number;
  authorVerticalLineGap?: number;
  bodyVerticalLineGap?: number;
  sourceVerticalLineGap?: number;
  titleSectionGap?: number;
  authorSectionGap?: number;
  sourceSectionGap?: number;
  bodyHorizontalColumns?: number;
  bodyHorizontalColumnGap?: number;
  bodyVerticalColumns?: number;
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
  /** 章法: vertical 手写 bodies are composed as one piece of calligraphy, not an even grid. */
  bodyCalligraphyLayout?: boolean;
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
