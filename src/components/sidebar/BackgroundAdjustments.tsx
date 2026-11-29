import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { BackgroundSectionProps, TranslateFn } from '../../types';
import type { TranslationKey } from '../../translations';

const POSITIONS: readonly (readonly [string, TranslationKey])[] = [
  ['center', 'bgPositionCenter'], ['left', 'bgPositionLeft'], ['right', 'bgPositionRight'],
  ['top', 'bgPositionTop'], ['bottom', 'bgPositionBottom'],
  ['left top', 'bgPositionTopLeft'], ['right top', 'bgPositionTopRight'],
  ['left bottom', 'bgPositionBottomLeft'], ['right bottom', 'bgPositionBottomRight'],
];

export function BackgroundAdjustments({ t, background }: { t: TranslateFn; background: BackgroundSectionProps }) {
  const hasImageAdjustments = background.bgBrightness !== 100 || background.bgBlur !== 0;
  const [isImageAdjustmentsOpen, setIsImageAdjustmentsOpen] = useState(hasImageAdjustments);
  useEffect(() => {
    if (hasImageAdjustments) setIsImageAdjustmentsOpen(true);
  }, [hasImageAdjustments]);
  return (
    <>
        {(background.backgroundType === 'image' || background.backgroundType === 'ai') && background.backgroundImage ? (
          <div className="pt-3 border-t border-[rgba(34,48,52,0.06)] space-y-3" data-testid="background-adjustments">
            <div>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-(--app-accent-500)">{t('bgFillMode')}</div>
              <div className="flex gap-1.5">
                {(['cover', 'contain', 'stretch'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => background.onBackgroundSizeChange(mode)}
                    aria-pressed={background.backgroundSize === mode}
                    className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                      background.backgroundSize === mode
                        ? 'border-(--app-accent-400) bg-(--app-accent-50) text-(--app-accent-700)'
                        : 'border-[rgba(34,48,52,0.08)] bg-white text-(--app-accent-700) hover:border-(--app-accent-200) hover:bg-(--app-accent-50)'
                    }`}
                  >
                    {t(mode === 'cover' ? 'bgFillCover' : mode === 'contain' ? 'bgFillContain' : 'bgFillStretch')}
                  </button>
                ))}
              </div>
            </div>
            <label className="block space-y-1 text-xs font-medium text-(--app-accent-700)">
              <span>{t('backgroundPosition')}</span>
              <select className="app-select text-sm" value={background.backgroundPosition} onChange={event => background.onBackgroundPositionChange(event.target.value)}>
                {POSITIONS.map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
                {!POSITIONS.some(([value]) => value === background.backgroundPosition) && <option value={background.backgroundPosition}>{background.backgroundPosition}</option>}
              </select>
            </label>
            <button
              type="button"
              onClick={() => setIsImageAdjustmentsOpen((current) => !current)}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-[rgba(34,48,52,0.08)] bg-[rgba(255,253,249,0.94)] px-3 py-2.5 text-left transition-colors hover:border-(--app-accent-200) hover:bg-(--app-accent-50)"
              aria-expanded={isImageAdjustmentsOpen}
            >
              <span className="min-w-0">
                <span className="block text-xs font-semibold uppercase tracking-[0.18em] text-(--app-accent-500)">{t('brightness')} / {t('blur')}</span>
                <span className="mt-1 block text-xs text-(--app-accent-500)">
                  {background.bgBrightness}% · {background.bgBlur}px
                </span>
              </span>
              <span className="shrink-0 rounded-full border border-[rgba(34,48,52,0.08)] bg-white p-1 text-(--app-accent-600)">
                {isImageAdjustmentsOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </span>
            </button>

            {isImageAdjustmentsOpen ? (
              <div className="mt-3 space-y-3 rounded-2xl border border-[rgba(34,48,52,0.06)] bg-[rgba(255,250,242,0.6)] p-3">
                <div>
                  <div className="flex justify-between text-xs text-(--app-accent-500) mb-1">
                    <span>{t('brightness')}</span>
                    <span>{background.bgBrightness}%</span>
                  </div>
                  <input
                    type="range"
                    aria-label={t('brightness')}
                    aria-valuetext={`${background.bgBrightness}%`}
                    min="0"
                    max="200"
                    value={background.bgBrightness}
                    onChange={(event) => background.onBgBrightnessChange(Number(event.target.value))}
                    className="app-range"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs text-(--app-accent-500) mb-1">
                    <span>{t('blur')}</span>
                    <span>{background.bgBlur}px</span>
                  </div>
                  <input
                    type="range"
                    aria-label={t('blur')}
                    aria-valuetext={`${background.bgBlur}px`}
                    min="0"
                    max="20"
                    value={background.bgBlur}
                    onChange={(event) => background.onBgBlurChange(Number(event.target.value))}
                    className="app-range"
                  />
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
    </>
  );
}
