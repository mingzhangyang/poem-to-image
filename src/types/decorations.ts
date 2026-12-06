import type { SealMotifId } from '../sealMotifs';
import type { WritingMode } from './typography';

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

export interface CustomText {
  /** Horizontal-only spacing overrides; missing values retain legacy card defaults. */
  lineHeight?: number;
  letterSpacing?: number;
  /** Vertical-only spacing; sideways runs retain the legacy card letter spacing. */
  verticalCharacterGap?: number;
  verticalLineGap?: number;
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
  /**
   * Text box width as a percentage of the container width. undefined = max-content (auto).
   * Vertical layouts use it (legacy rule: width decides the column count) only when
   * `boxHeight` is undefined.
   */
  boxWidth?: number;
  /**
   * Vertical-only column length limit as a percentage of the container height.
   * undefined = no limit. When set, vertical layouts fold columns by it and ignore
   * `boxWidth`; horizontal layouts ignore it.
   */
  boxHeight?: number;
}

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
