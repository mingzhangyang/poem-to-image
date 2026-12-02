import type { CustomText, PoemLayerStyle, WritingMode } from './types';

export const VERTICAL_CHARACTER_GAP_RANGE = [-50, 400] as const;
export const VERTICAL_LINE_GAP_RANGE = [0, 200] as const;
export const SECTION_GAP_RANGE = [0, 240] as const;
export const COLUMN_COUNT_RANGE = [1, 4] as const;
export const HORIZONTAL_COLUMN_GAP_RANGE = [0, 200] as const;
export const HORIZONTAL_LINE_HEIGHT_RANGE = [0.85, 3] as const;
export const HORIZONTAL_LETTER_SPACING_RANGE = [-8, 20] as const;
export const POEM_SPACING_FIELDS = [
  'titleHorizontalLineHeight', 'authorHorizontalLineHeight', 'bodyHorizontalLineHeight', 'sourceHorizontalLineHeight',
  'titleHorizontalLetterSpacing', 'authorHorizontalLetterSpacing', 'bodyHorizontalLetterSpacing', 'sourceHorizontalLetterSpacing',
  'titleVerticalCharacterGap', 'authorVerticalCharacterGap', 'bodyVerticalCharacterGap', 'sourceVerticalCharacterGap',
  'titleVerticalLineGap', 'authorVerticalLineGap', 'bodyVerticalLineGap', 'sourceVerticalLineGap',
  'titleSectionGap', 'authorSectionGap', 'sourceSectionGap',
  'bodyHorizontalColumns', 'bodyHorizontalColumnGap', 'bodyVerticalColumns',
] as const satisfies readonly (keyof PoemLayerStyle)[];

export function boundedSpacing(value: unknown, [min, max]: readonly [number, number]): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : undefined;
}

/** Reflect the existing upright cell pitch, including legacy additive spacing. */
export function getVerticalCharacterGap(fontSize: number, lineHeight: number, letterSpacing: number, explicit?: number) {
  const advance = fontSize * lineHeight;
  return boundedSpacing(explicit, VERTICAL_CHARACTER_GAP_RANGE)
    ?? Math.round((advance + Math.max(letterSpacing, -advance * 0.5) - fontSize) / fontSize * 100);
}

/** Horizontal overrides never mutate the legacy metrics used by vertical layout. */
export function resolvePoemSectionSpacing(style: PoemLayerStyle, scope: 'title' | 'author' | 'body' | 'source', mode: WritingMode) {
  const horizontal = mode === 'horizontal-tb';
  return {
    lineHeight: (horizontal ? boundedSpacing(style[`${scope}HorizontalLineHeight`], HORIZONTAL_LINE_HEIGHT_RANGE) : undefined)
      ?? style[`${scope}LineHeight`],
    letterSpacing: (horizontal ? boundedSpacing(style[`${scope}HorizontalLetterSpacing`], HORIZONTAL_LETTER_SPACING_RANGE) : undefined)
      ?? style[`${scope}LetterSpacing`],
  };
}

export function resolvePoemColumns(style: PoemLayerStyle, mode: WritingMode, legacy: number) {
  const explicit = mode === 'vertical-rl' ? style.bodyVerticalColumns : style.bodyHorizontalColumns;
  return Math.round(boundedSpacing(explicit, COLUMN_COUNT_RANGE) ?? legacy);
}

export function resolvePoemLineGap(style: PoemLayerStyle, scope: 'title' | 'author' | 'body' | 'source', mode: WritingMode, legacy: number) {
  if (mode === 'vertical-rl') {
    return boundedSpacing(style[`${scope}VerticalLineGap`], VERTICAL_LINE_GAP_RANGE) ?? (scope === 'body' ? legacy : 0);
  }
  return scope === 'body' ? boundedSpacing(style.bodyHorizontalColumnGap, HORIZONTAL_COLUMN_GAP_RANGE) ?? legacy : 0;
}

export function resolveCustomTextSpacing(text: CustomText, legacy: { lineHeight: number; letterSpacing: number }) {
  const horizontal = text.writingMode === 'horizontal-tb';
  return {
    lineHeight: (horizontal ? boundedSpacing(text.lineHeight, HORIZONTAL_LINE_HEIGHT_RANGE) : undefined) ?? legacy.lineHeight,
    letterSpacing: (horizontal ? boundedSpacing(text.letterSpacing, HORIZONTAL_LETTER_SPACING_RANGE) : undefined) ?? legacy.letterSpacing,
    verticalCharacterGap: boundedSpacing(text.verticalCharacterGap, VERTICAL_CHARACTER_GAP_RANGE),
    columnGap: text.writingMode === 'vertical-rl'
      ? boundedSpacing(text.verticalLineGap, VERTICAL_LINE_GAP_RANGE) ?? 0
      : 0,
  };
}
