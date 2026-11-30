import { useEffect, useState } from 'react';
import { hasCardFontCoverage, loadCardFontCoverage, planCardFontVariants, type CardFontVariant } from '../cardFontVariants';
import { loadSealVariantMap } from '../sealVariantChoices';
import type { TranslateFn } from '../types';

/** Advisory only: a missing glyph does not block card export or rewrite text. */
export function TraditionalFontHint({ font, text, t }: { font: string; text: string; t: TranslateFn }) {
  const eligible = hasCardFontCoverage(font) && /\p{Script=Han}/u.test(text);
  const key = eligible ? JSON.stringify([font, text]) : '';
  const [result, setResult] = useState<{ key: string; variants: CardFontVariant[] } | null>(null);
  useEffect(() => {
    if (!key) return;
    let current = true;
    void Promise.all([loadCardFontCoverage(font), loadSealVariantMap()])
      .then(([coverage, map]) => {
        if (current && coverage) setResult({ key, variants: planCardFontVariants(text, coverage, map, font) });
      })
      .catch(() => {
        // An offline/unknown face is not proof of missing glyphs.
        if (current) setResult(null);
      });
    return () => { current = false; };
  }, [font, text, key]);
  const variants = key && result?.key === key ? result.variants : [];
  if (!variants.length) return null;
  return (
    <div className="mt-1 space-y-1 text-xs text-amber-800" role="status" aria-live="polite" data-testid="traditional-font-hint">
      <p>{t('fontTraditionalSuggestion')}</p>
      <p className="break-words">{variants.map(({ original, candidates }) => original + ' → ' + candidates.join(' / ')).join('；')}</p>
      <p>{t('fontTraditionalMeaningHint')}</p>
    </div>
  );
}
