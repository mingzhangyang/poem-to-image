/**
 * 章法: writes the poem body as one piece of calligraphy instead of an even
 * grid. The lines and the character size come from the card; the sizes,
 * weights, ink, spacing and sway come from hanzi's composeColumns. The result
 * is an ordinary TextLayoutResult, so placing, selecting and resizing the poem
 * work as for any other layout; it also carries the piece to paint.
 */
import { makeHand } from 'hanzi';
import { composeColumns, drawColumns, type Columns, type SheetChar } from 'hanzi/sheet';
import { HANDWRITING_FALLBACK_FONT, handwritingStyleOf, isComposableText, type HandwritingStyle } from './handwritingFont';
import { HAND, handwritingGlyphsReady, seedFor, strokesOf, writeOptions } from './handwritingStrokes';
import type { ComposeTextInput, TextLayoutResult, VerticalTextLayoutItem } from './textLayout';
import { distributeVerticalBlocks, normalizeVerticalLines } from './textLayout/vertical';
import { normalizeVerticalBlockCount, normalizeVerticalBlockGap } from './poemStyle';

/** Every piece is composed at this size and scaled, so changing the font size keeps the writing. */
const SIZE = 100;
const PIECE_CACHE_LIMIT = 12;
const PUNCTUATION = /[\s\p{P}\p{S}]/u;

const pieceCache = new Map<string, Columns>();
/** The last layout: while its pieces stay the same it is given back, so the preview need not repaint. */
let latest: { pieces: Columns[]; fontSize: number; blockGap: number; layout: TextLayoutResult } | null = null;

/** Punctuation is not written, but it ends a phrase, and stays in the text read aloud. */
type ComposedChar = SheetChar & { text: string };
function readLine(line: string): ComposedChar[] {
  const chars: ComposedChar[] = [];
  for (const c of line) {
    const previous = chars.at(-1);
    if (!PUNCTUATION.test(c)) chars.push({ c, text: c, strokes: strokesOf(c) });
    else if (previous) {
      previous.stop = true;
      previous.text += c;
    }
  }
  return chars;
}

function compose(lines: ComposedChar[][], style: HandwritingStyle, fontWeight: number, seed: number, room: number): Columns {
  const text = lines.map((line) => line.map((char) => char.text).join('')).join('\n');
  const key = `${style}|${fontWeight}|${seed}|${text}`;
  const previous = pieceCache.get(key);
  // Written again only when the room changes the columns.
  const piece = composeColumns(lines, {
    hand: makeHand(HAND, style), seed, size: SIZE, height: room * SIZE, options: writeOptions(fontWeight), previous,
  });
  if (handwritingGlyphsReady(text)) {
    pieceCache.delete(key); // Most recently used last, so the oldest goes first.
    if (pieceCache.size >= PIECE_CACHE_LIMIT) pieceCache.delete(pieceCache.keys().next().value as string);
    pieceCache.set(key, piece);
  }
  return piece;
}

/** Null when the text cannot be written this way, so the caller keeps the even layout. */
export function composeHandwrittenText(input: ComposeTextInput): TextLayoutResult | null {
  const { text, fontFamily, fontSize, fontWeight, seedKey, maxHeight } = input;
  if (!isComposableText(text)) return null;
  const blockCount = normalizeVerticalBlockCount(input.verticalBlocks);
  const blockGap = normalizeVerticalBlockGap(input.verticalBlockGap);
  const lines = normalizeVerticalLines(text, Math.max(input.columns ?? 1, blockCount))
    // A line of nothing but punctuation is not a stanza break.
    .filter((line) => !line.trim() || readLine(line).length > 0);
  const blocks = distributeVerticalBlocks(lines.map((line) => [{ text: line }]), blockCount)
    .map((block) => block.map(([line]) => readLine(line.text)));

  const style = handwritingStyleOf(fontFamily);
  const scale = fontSize / SIZE;
  const room = maxHeight === undefined ? Infinity
    : Math.max(1, (maxHeight - (blocks.length - 1) * blockGap) / blocks.length / fontSize);
  const pieces = blocks.map((block, index) => compose(block, style, fontWeight, seedFor(seedKey, index, ''), room));
  if (latest && latest.fontSize === fontSize && latest.blockGap === blockGap
    && latest.pieces.length === pieces.length && latest.pieces.every((piece, index) => piece === pieces[index])) {
    return latest.layout;
  }

  const width = Math.max(fontSize, ...pieces.map((piece) => piece.w * scale));
  const items: VerticalTextLayoutItem[] = [];
  const composition: NonNullable<TextLayoutResult['composition']> = [];
  let top = 0;
  pieces.forEach((piece, index) => {
    const left = width - piece.w * scale;
    const chars = blocks[index].flat();
    piece.items.forEach((item, position) => {
      const height = (item.y1 - item.y0) * scale;
      items.push({
        kind: 'vertical-segment', text: chars[position].text, renderText: item.c, sideways: false, rotation: 0,
        x: left + (item.ax ?? item.miss?.x ?? 0) * scale, y: top + (item.y0 + item.y1) / 2 * scale,
        width: fontSize, height, startX: -fontSize / 2, baselineY: height / 2,
        inkTopY: -height / 2, inkBottomY: height / 2,
      });
    });
    composition.push({ piece, x: left, y: top, scale });
    top += piece.h * scale + (index < pieces.length - 1 ? blockGap : 0);
  });
  const layout: TextLayoutResult = { writingMode: 'vertical-rl', width, height: Math.max(fontSize, top), items, composition };
  latest = { pieces, fontSize, blockGap, layout };
  return layout;
}

/** The card's text colour; as the brush dries it moves a little away from full strength. */
export function inkTone(color: string): string | ((ink: number) => string) {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!hex) return color;
  const full = hex.slice(1).map((part) => parseInt(part, 16));
  const dark = full[0] * 0.299 + full[1] * 0.587 + full[2] * 0.114 < 128;
  return (ink) => {
    const dry = 0.16 * (1 - Math.min(1, Math.max(0, ink)));
    return `rgb(${full.map((v) => Math.round(dark ? v + (255 - v) * dry : v * (1 - dry))).join(',')})`;
  };
}

export function paintComposition(
  ctx: CanvasRenderingContext2D,
  composition: NonNullable<TextLayoutResult['composition']>,
  color: string,
  offsetX: number,
  offsetY: number,
) {
  const ink = inkTone(color);
  for (const { piece, x, y, scale } of composition) {
    drawColumns(ctx, piece, { x: offsetX + x, y: offsetY + y, scale, color: ink, font: HANDWRITING_FALLBACK_FONT });
  }
}
