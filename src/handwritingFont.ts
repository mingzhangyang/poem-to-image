import type { StyleId } from 'hanzi';

/**
 * "手写" mode: instead of a font, each Chinese character of the poem is
 * written by the hanzi module (github.com/mingzhangyang/hanzi), so the same
 * character looks slightly different every time it appears. This file only
 * names the mode; the drawing code lives in handwriting.ts and is loaded on
 * demand.
 *
 * The value is stored like any font family. Its fallbacks (LXGW WenKai) are
 * used to measure the layout and to draw anything the stroke data does not
 * cover, such as punctuation and Latin letters. The family after the first
 * names the 书风; without one it is 俊逸, as in works saved before there was a
 * choice. Browsers skip both names, and older versions of the app ignore the
 * second.
 */
export const HANDWRITING_FAMILY = 'InkPoem Handwriting';
export const HANDWRITING_FALLBACK_FONT = '"LXGW WenKai Screen", "Noto Serif SC", serif';
export const HANDWRITING_FONT = `"${HANDWRITING_FAMILY}", ${HANDWRITING_FALLBACK_FONT}`;

export type HandwritingStyle = StyleId;
/** Every 书风 hanzi has, in the order the font pickers list them. */
export const HANDWRITING_STYLES = [
  'junyi', 'shoujin', 'xionghou', 'xianjun', 'fangzhuo', 'diedang', 'pumao', 'xiaokai',
] as const satisfies readonly HandwritingStyle[];
const DEFAULT_STYLE: HandwritingStyle = 'junyi';
const STYLE_FAMILY = 'InkPoem Style ';

const familyAt = (fontValue: string, index: number) =>
  fontValue.split(',')[index]?.trim().replace(/^["']|["']$/g, '') ?? '';

/** The font value that stands for a 书风. */
export function handwritingFont(style: HandwritingStyle): string {
  return style === DEFAULT_STYLE ? HANDWRITING_FONT
    : `"${HANDWRITING_FAMILY}", "${STYLE_FAMILY}${style}", ${HANDWRITING_FALLBACK_FONT}`;
}

/** The 书风 a handwriting font value stands for. */
export function handwritingStyleOf(fontValue: string): HandwritingStyle {
  return HANDWRITING_STYLES.find((style) => familyAt(fontValue, 1) === STYLE_FAMILY + style) ?? DEFAULT_STYLE;
}

/** 章法 writes Chinese characters only; punctuation is left out, anything else keeps the even layout. */
export function isComposableText(text: string): boolean {
  const written = text.replace(/[\s\p{P}\p{S}]/gu, '');
  return written !== '' && /^\p{Script=Han}+$/u.test(written);
}

export function isHandwritingFont(fontValue: string | undefined | null): boolean {
  if (!fontValue) return false;
  return familyAt(fontValue, 0) === HANDWRITING_FAMILY;
}
