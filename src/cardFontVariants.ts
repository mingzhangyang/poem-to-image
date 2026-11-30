import type { CmapCoverage } from './fontCmap';
import { loadFontCoverage } from './sealFontCoverage';
import { getVerifiedSealFont } from './sealFontSources';
import { CNS_SEAL_FONT_STACK, SMALL_SEAL_FONT_FAMILY, SMALL_SEAL_FONT_URL } from './sealTypography';
import { getTraditionalCalligraphyFace } from './traditionalCalligraphySources';
import type { SealVariantMap } from './sealVariantChoices';

export interface CardFontVariant {
  original: string;
  candidates: string[];
}

function familyName(value: string) {
  return value.split(',')[0]?.trim().replace(/^["']|["']$/g, '') ?? '';
}

/** Coverage is unknown for other fonts; CSS fallback is not evidence of
 * coverage, so never infer missing characters from document.fonts.check(). */
export function hasCardFontCoverage(font: string): boolean {
  const family = familyName(font);
  return !!getVerifiedSealFont(font) || !!getTraditionalCalligraphyFace(family)
    || family === SMALL_SEAL_FONT_FAMILY;
}

const traditionalCoverage = new Map<string, Promise<CmapCoverage>>();

export async function loadCardFontCoverage(font: string): Promise<CmapCoverage | null> {
  const verified = getVerifiedSealFont(font);
  if (verified) return loadFontCoverage(verified.url);
  const family = familyName(font);
  if (family === SMALL_SEAL_FONT_FAMILY) return loadFontCoverage(SMALL_SEAL_FONT_URL);
  if (!getTraditionalCalligraphyFace(family)) return null;
  const cached = traditionalCoverage.get(family);
  if (cached) return cached;
  const request = import('virtual:inkpoem-traditional-coverage').then(({ default: data }) => {
    const characters = data[family];
    if (typeof characters !== 'string') throw new Error('Missing calligraphy coverage');
    const points = new Set(Array.from(characters, char => char.codePointAt(0)));
    return { hasCodePoint: (point: number) => points.has(point) };
  });
  traditionalCoverage.set(family, request);
  void request.catch(() => {
    if (traditionalCoverage.get(family) === request) traditionalCoverage.delete(family);
  });
  return request;
}

/** Unlike stamp inspection, card text is not capped at eight characters.
 * Only suggest candidates with a verified mapping in the chosen font.
 * Preserve variation-selector sequences and do not guess at meanings. */
export function planCardFontVariants(
  text: string, coverage: CmapCoverage, variants: SealVariantMap, font = '',
): CardFontVariant[] {
  const result: CardFontVariant[] = [];
  const chars = Array.from(text);
  const seen = new Set<string>();
  const isCns = getVerifiedSealFont(font)?.value === CNS_SEAL_FONT_STACK;
  for (let i = 0; i < chars.length; i++) {
    const original = chars[i];
    if (/\p{Variation_Selector}/u.test(chars[i + 1] ?? '') || seen.has(original)) continue;
    seen.add(original);
    const options = variants.get(original);
    if (!options || (coverage.hasCodePoint(original.codePointAt(0) ?? -1) && !(isCns && original === '宁'))) continue;
    const candidates = [...new Set(options)].filter(candidate => candidate !== original
      && coverage.hasCodePoint(candidate.codePointAt(0) ?? -1));
    if (candidates.length) result.push({ original, candidates });
  }
  return result;
}
