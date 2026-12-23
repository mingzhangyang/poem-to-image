/**
 * Draws poem text in "手写" mode with the hanzi module: every Chinese
 * character is written by brush from Kaiti stroke data, so the same character
 * looks slightly different wherever it appears. Both the live preview and the
 * canvas export call paintHandwrittenLayout with the same layout, so they
 * match. Characters the stroke data lacks (punctuation, Latin letters, rare
 * characters) are drawn with the fallback font, exactly as fillText would.
 *
 * Stroke data (Arphic Public License) is copied from the hanzi package into
 * /hanzi-data/ by scripts/sync-hanzi-data.mjs and fetched per 1/64 chunk.
 */
import { createLoader, draw, write, type DataStroke, type Glyph } from 'hanzi';
import type { TextLayoutResult } from './textLayout';
import { HANDWRITING_FALLBACK_FONT } from './handwritingFont';

const loader = createLoader({ baseUrl: '/hanzi-data/' });
const strokeCache = new Map<string, DataStroke[] | null>();
const glyphCache = new Map<string, Glyph>();
const GLYPH_CACHE_LIMIT = 600;

/** One writer for the whole site, so a poem keeps the same hand everywhere. */
const HAND = 0x1a2b3c4d;
/** In the 256-unit stroke box the baseline sits at 900/1024 of the em. */
const BASELINE = 225 / 256;

const HAN = /\p{Script=Han}/u;

/** Fetch the stroke data for every Chinese character in the text. */
export async function loadHandwritingGlyphs(text: string): Promise<void> {
  const missing = [...new Set(Array.from(text).filter((c) => HAN.test(c) && !strokeCache.has(c)))];
  if (missing.length === 0) return;
  const got = await loader.loadMany(missing.join(''));
  missing.forEach((c, i) => strokeCache.set(c, got[i]));
}

/** True when every Chinese character in the text already has its data loaded. */
export function handwritingGlyphsReady(text: string): boolean {
  return Array.from(text).every((c) => !HAN.test(c) || strokeCache.has(c));
}

function seedFor(key: string, index: number, char: string): number {
  // FNV-1a over the section key, the character's position and the character.
  let h = 0x811c9dc5;
  const s = `${key}|${index}|${char}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function glyphFor(char: string, seed: number, press: number): Glyph | null {
  const strokes = strokeCache.get(char);
  if (!strokes) return null;
  const key = `${char}|${seed}|${press}`;
  let glyph = glyphCache.get(key);
  if (!glyph) {
    glyph = write(strokes, { seed, hand: HAND, press, speed: 0.4, mess: 0.3, form: 0.55 });
    if (glyphCache.size >= GLYPH_CACHE_LIMIT) glyphCache.delete(glyphCache.keys().next().value as string);
    glyphCache.set(key, glyph);
  }
  return glyph;
}

export interface HandwritingPaintOptions {
  fontSize: number;
  fontWeight?: number;
  color: string;
  letterSpacing: number;
  /** Distinguishes sections (title, body…) so they are not written identically. */
  seedKey: string;
}

type Ctx2D = CanvasRenderingContext2D;

/**
 * Paint a text layout in handwriting. The context's transform, shadow and
 * alpha apply as for fillText. offsetX/offsetY have the same meaning as in the
 * export's drawTextLayout.
 */
export function paintHandwrittenLayout(
  ctx: Ctx2D,
  layout: TextLayoutResult,
  options: HandwritingPaintOptions,
  offsetX: number,
  offsetY: number,
) {
  const { fontSize, color, letterSpacing, seedKey } = options;
  const press = (options.fontWeight ?? 400) >= 600 ? 0.75 : 0.5;
  const size = fontSize;
  let index = 0;
  ctx.save();
  ctx.font = `${fontSize}px ${HANDWRITING_FALLBACK_FONT}`;
  ctx.fillStyle = color;

  const paintChar = (char: string, x: number, emTop: number, fallback: () => void) => {
    const glyph = HAN.test(char) ? glyphFor(char, seedFor(seedKey, index, char), press) : null;
    index += 1;
    if (glyph) draw(ctx, glyph, { x, y: emTop, size, color });
    else fallback();
  };

  for (const item of layout.items) {
    if (item.kind === 'horizontal-line') {
      // Same advance as the export's drawHorizontalLine; text is drawn from
      // the top of the line box, which is where the em box starts.
      let currentX = offsetX + item.x;
      const top = offsetY + item.y;
      for (const char of Array.from(item.text || ' ')) {
        paintChar(char, currentX, top, () => {
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(char, currentX, top);
        });
        currentX += ctx.measureText(char).width + letterSpacing;
      }
      continue;
    }
    ctx.save();
    ctx.translate(offsetX + item.x, offsetY + item.y);
    if (item.rotation) ctx.rotate((item.rotation * Math.PI) / 180);
    if (item.scaleX !== undefined && item.scaleX !== 1) ctx.scale(item.scaleX, 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const chars = Array.from(item.renderText);
    if (chars.length === 1 && item.rotation === 0) {
      paintChar(chars[0], item.startX, item.baselineY - size * BASELINE, () => {
        ctx.fillText(item.renderText, item.startX, item.baselineY);
      });
    } else {
      // Sideways or combined runs (Latin words, digits) keep the fallback font.
      let x = item.startX;
      const spacing = item.letterSpacing ?? letterSpacing;
      for (const char of chars) {
        ctx.fillText(char, x, item.baselineY);
        x += ctx.measureText(char).width + spacing;
        index += 1;
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Brush ink can reach a little past the em box; leave this much room around a block. */
export function handwritingOverhang(fontSize: number) {
  return Math.ceil(fontSize * 0.2);
}
