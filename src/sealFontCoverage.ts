import { getStampCharacters } from './stampRendering';
import { getVerifiedSealFont } from './sealFontSources';
import { CNS_SEAL_FONT_STACK } from './sealTypography';

import { inspectUnicodeCmap, type CmapCoverage } from './fontCmap';
export { inspectUnicodeCmap, type CmapCoverage } from './fontCmap';

export function missingGlyphs(text: string, coverage: CmapCoverage): string[] {
  return getStampCharacters(text).filter((grapheme) =>
    Array.from(grapheme).some((character) =>
      !coverage.hasCodePoint(character.codePointAt(0) ?? -1)));
}


const coverageByUrl = new Map<string, Promise<CmapCoverage>>();
export function loadFontCoverage(url: string): Promise<CmapCoverage> {
  const cached = coverageByUrl.get(url);
  if (cached) return cached;
  const pending = fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error('Font download failed: HTTP ' + response.status);
      return response.arrayBuffer();
    })
    .then(inspectUnicodeCmap);
  coverageByUrl.set(url, pending);
  void pending.catch(() => {
    if (coverageByUrl.get(url) === pending) coverageByUrl.delete(url);
  });
  return pending;
}
export function missingVerifiedGlyphs(text: string, coverage: CmapCoverage): string[] {
  return [...new Set(getStampCharacters(text).filter((grapheme) =>
    Array.from(grapheme).some((ch) => !coverage.hasCodePoint(ch.codePointAt(0) ?? -1))))];
}
/** Fail closed before copy, share or raster export. Modern and legacy WOFF2 stamps retain old behavior. */
export async function assertVerifiedSealGlyphs(fontValue: string | null | undefined, text: string): Promise<void> {
  const face = getVerifiedSealFont(fontValue);
  if (!face) return;
  let cmap: CmapCoverage;
  try {
    cmap = await loadFontCoverage(face.url);
  } catch {
    throw new Error('Cannot verify seal font ' + face.label + '. Check connectivity and retry.');
  }
  const missing = missingVerifiedGlyphs(text, cmap);
  // In the CNS historical table 宁 is zhù, not simplified níng.
  if (fontValue === CNS_SEAL_FONT_STACK && getStampCharacters(text).includes('宁')
      && !missing.includes('宁')) missing.push('宁');
  if (missing.length) throw new Error('Seal font ' + face.label + ' is missing: ' + missing.join('、') + '. Confirm traditional variants or select another font.');
}
