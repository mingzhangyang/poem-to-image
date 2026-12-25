/**
 * What every use of 手写 mode shares: the stroke data loaded so far, the one
 * writer, and stable seeds. Loaded on demand with handwriting.ts.
 */
import { createLoader, type DataStroke, type StyleId, type WriteOptions } from 'hanzi';

const loader = createLoader({ baseUrl: '/hanzi-data/' });
const strokeCache = new Map<string, DataStroke[] | null>();
const HAN = /\p{Script=Han}/u;

/** One writer for the whole site, so a poem keeps the same hand everywhere. */
export const HAND = 0x1a2b3c4d;
/** The writer's 书风. Fixed, because the number alone would pick 瘦劲 (瘦金), not 楷书. */
export const STYLE: StyleId = 'junyi';

/** How the writer writes today; bold text is written with more pressure. */
export function writeOptions(fontWeight = 400): WriteOptions {
  return { press: fontWeight >= 600 ? 0.75 : 0.5, speed: 0.4, mess: 0.3, form: 0.55 };
}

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

/** Strokes of a character, or null when it is not Chinese, not loaded or not in the data. */
export function strokesOf(char: string): DataStroke[] | null {
  return strokeCache.get(char) ?? null;
}

export function seedFor(key: string, index: number, char: string): number {
  // FNV-1a over the section key, the character's position and the character.
  let h = 0x811c9dc5;
  const s = `${key}|${index}|${char}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
