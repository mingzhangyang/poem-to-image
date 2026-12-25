import type { Columns } from 'hanzi/sheet';
import type { TextAlign, WritingMode } from '../types/typography';

export interface MeasuredText {
  width: number;
  actualBoundingBoxLeft: number;
  actualBoundingBoxRight: number;
  actualBoundingBoxAscent: number;
  actualBoundingBoxDescent: number;
}

export interface TextLayoutMeasurer {
  measureText: (text: string) => MeasuredText;
  /** Best-effort font coverage check; a false result triggers rotated-source fallback. */
  supportsGlyph?: (character: string) => boolean;
}

export interface TextLayoutInput {
  text: string;
  writingMode: WritingMode;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  /** Extra vertical advance as a percent of font size; undefined uses legacy geometry. */
  verticalCharacterGap?: number;
  columns?: number;
  columnGap?: number;
  /** Vertical-only: top-to-bottom groups of right-to-left text lines. */
  verticalBlocks?: number;
  verticalBlockGap?: number;
  textAlign?: TextAlign;
  wrapWidth?: number;
  /** Available column height for vertical reflow, in layout pixels. */
  wrapHeight?: number;
}

/** Physical text-box constraints in unscaled layout pixels. */
export interface TextBoxBounds {
  width?: number;
  height?: number;
}

export interface HorizontalTextLayoutItem {
  kind: 'horizontal-line';
  text: string;
  x: number;
  y: number;
  width: number;
}

export interface VerticalTextLayoutItem {
  kind: 'vertical-segment';
  text: string;
  sideways: boolean;
  /** Actual glyph to paint; the source text remains unchanged. */
  renderText: string;
  rotation: 0 | 90;
  /** Horizontal-in-vertical run compression, applied equally by both painters. */
  scaleX?: number;
  /** Combined digits have no inter-digit letter spacing. */
  letterSpacing?: number;
  x: number;
  y: number;
  width: number;
  height: number;
  startX: number;
  baselineY: number;
  /** Painted vertical ink bounds relative to item.y, after any rotation. */
  inkTopY: number;
  inkBottomY: number;
}

export type TextLayoutItem = HorizontalTextLayoutItem | VerticalTextLayoutItem;

export interface TextLayoutResult {
  writingMode: WritingMode;
  width: number;
  height: number;
  items: TextLayoutItem[];
  /** 章法: calligraphy to paint instead of the items, which then only describe where it is. */
  composition?: Array<{ piece: Columns; x: number; y: number; scale: number }>;
}

/** The poem body as 章法 needs it: explicit lines and a size, but no spacing. */
export interface ComposeTextInput {
  text: string;
  /** The handwriting font value; it names the 书风. */
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  seedKey: string;
  maxHeight?: number;
  /** For unbroken text only, as in TextLayoutInput. */
  columns?: number;
  verticalBlocks?: number;
  verticalBlockGap?: number;
}
/** Null keeps the ordinary layout. */
export type TextComposer = (input: ComposeTextInput) => TextLayoutResult | null;
