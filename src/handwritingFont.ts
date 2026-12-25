/**
 * "手写" mode: instead of a font, each Chinese character of the poem is
 * written by the hanzi module (github.com/mingzhangyang/hanzi), so the same
 * character looks slightly different every time it appears. This file only
 * names the mode; the drawing code lives in handwriting.ts and is loaded on
 * demand.
 *
 * The value is stored like any font family. Its fallbacks (LXGW WenKai) are
 * used to measure the layout and to draw anything the stroke data does not
 * cover, such as punctuation and Latin letters.
 */
export const HANDWRITING_FAMILY = 'InkPoem Handwriting';
export const HANDWRITING_FALLBACK_FONT = '"LXGW WenKai Screen", "Noto Serif SC", serif';
export const HANDWRITING_FONT = `"${HANDWRITING_FAMILY}", ${HANDWRITING_FALLBACK_FONT}`;

/** 章法 writes Chinese characters only; punctuation is left out, anything else keeps the even layout. */
export function isComposableText(text: string): boolean {
  const written = text.replace(/[\s\p{P}\p{S}]/gu, '');
  return written !== '' && /^\p{Script=Han}+$/u.test(written);
}

export function isHandwritingFont(fontValue: string | undefined | null): boolean {
  if (!fontValue) return false;
  const first = fontValue.split(',')[0]?.trim().replace(/^["']|["']$/g, '') ?? '';
  return first === HANDWRITING_FAMILY;
}
