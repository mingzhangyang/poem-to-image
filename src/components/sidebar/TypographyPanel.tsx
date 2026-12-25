import { useId, useState } from 'react';
import { Columns3, LayoutTemplate, Rows3 } from 'lucide-react';
import { BAKUDAI_FONT, HANDWRITING_OPTIONS, MASA_FONT, getOtherFontOptions, getRecommendedFontOptions, getUnlistedFontOption } from '../../fontOptions';
import { handwritingStyleOf, isComposableText, isHandwritingFont } from '../../handwritingFont';
import { canUseCalligraphyLayout } from '../../poemContent';
import { getVerifiedSealFont } from '../../sealFontSources';
import type { Language } from '../../translations';
import type { ContentSectionProps, FontWeight, TranslateFn, TypographySectionProps, WritingMode } from '../../types';
import { PoemLayerControls, type PoemStyleScope } from '../PoemLayerControls';
import { ControlSection } from '../ControlSection';
import { TraditionalFontHint } from '../TraditionalFontHint';

interface TypographyPanelProps {
  language: Language;
  t: TranslateFn;
  typography: TypographySectionProps;
  content: Pick<ContentSectionProps, 'poem' | 'poemStyle' | 'onPoemStyleChange' | 'onResetPoemStyle'>;
}

function handwritingLabel(fontValue: string, t: TranslateFn) {
  const style = handwritingStyleOf(fontValue);
  return `${t('fontHandwriting')} · ${t(HANDWRITING_OPTIONS.find((option) => option.style === style)!.nameKey)}`;
}

function HandwritingOptions({ t }: { t: TranslateFn }) {
  return (
    <optgroup label={t('fontGroupHandwriting')}>
      {HANDWRITING_OPTIONS.map(({ value }) => <option key={value} value={value}>{handwritingLabel(value, t)}</option>)}
    </optgroup>
  );
}

/** 瘦劲 is thin by nature, so small or pale text can be hard to read. */
function ThinHandwritingHint({ font, t }: { font: string; t: TranslateFn }) {
  if (!isHandwritingFont(font) || handwritingStyleOf(font) !== 'shoujin') return null;
  return <p className="mt-1 text-xs text-(--app-accent-500)" role="note">{t('handwritingThinHint')}</p>;
}

export function TypographyPanel({ language, t, typography, content }: TypographyPanelProps) {
  const [scope, setScope] = useState<'global' | PoemStyleScope>('global');
  const calligraphyHintId = useId();
  const recommendedFonts = getRecommendedFontOptions(language);
  const otherFonts = getOtherFontOptions(language);
  const unlistedFont = getUnlistedFontOption(typography.fontFamily);
  const globalFontText = [
    content.poemStyle.titleFontFamily ? '' : content.poem.title,
    content.poemStyle.authorFontFamily ? '' : content.poem.author,
    content.poemStyle.bodyFontFamily ? '' : content.poem.body,
    content.poem.sourceNote,
  ].join('\n');
  const allFonts = [...recommendedFonts, ...otherFonts];
  const matchedFont = allFonts.find((option) => option.value === typography.fontFamily) ?? unlistedFont;
  const rawFontLabel = isHandwritingFont(typography.fontFamily)
    ? handwritingLabel(typography.fontFamily, t)
    : matchedFont
      ? (matchedFont.value === MASA_FONT ? t('fontMasa') : matchedFont.value === BAKUDAI_FONT ? t('fontBakudai') : matchedFont.label)
      : typography.fontFamily.split(',')[0]?.replaceAll(/["']/g, '').trim() ?? '';
  const fontName = rawFontLabel.replace(/\s*[（(].*[）)]\s*$/, '').trim() || rawFontLabel;
  const summary = `${fontName} · ${t('baseFontSize')} ${typography.fontSize}px · ${typography.writingMode === 'vertical-rl' ? t('vertical') : t('horizontal')}`;
  return (
    <ControlSection
      title={t('typography')}
      icon={<LayoutTemplate className="w-4 h-4" />}
      tint="var(--app-cat-typography)"
      summary={summary}
    >
      <div role="group" aria-label={t('typography')} className="app-segment mb-3 flex flex-wrap gap-1 rounded-lg p-1">
        {([
          ['global', t('typographyGlobal')], ['title', t('poemTitle')], ['author', t('poemAuthor')], ['body', t('poemBody')], ['source', t('poemSource')],
        ] as const).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={scope === value} onClick={() => setScope(value)} className={`min-h-11 flex-1 rounded-md px-2 py-1 text-xs ${scope === value ? 'app-segment-button-active' : 'text-(--app-accent-700)'}`}>
            {label}
          </button>
        ))}
      </div>
      {scope === 'global' ? (
      <div className="space-y-3">
        <div>
          <label className="block text-xs text-(--app-accent-500) mb-1">{t('fontFamily')}</label>
          <select
            aria-label={t('fontFamily')}
            value={typography.fontFamily}
            onChange={(event) => typography.onFontFamilyChange(event.target.value)}
            className="app-select text-sm"
          >
            {unlistedFont && <option value={unlistedFont.value}>{unlistedFont.label}</option>}
            <HandwritingOptions t={t} />
            <optgroup label={t('fontGroupRecommended')}>
              {recommendedFonts.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.value === MASA_FONT ? t('fontMasa') : option.value === BAKUDAI_FONT ? t('fontBakudai') : option.label}
                </option>
              ))}
            </optgroup>
            <optgroup label={t('fontGroupAll')}>
              {otherFonts.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.value === MASA_FONT ? t('fontMasa') : option.value === BAKUDAI_FONT ? t('fontBakudai') : option.label}
                </option>
              ))}
            </optgroup>
          </select>
          <TraditionalFontHint font={typography.fontFamily} text={globalFontText} t={t} />
          {isHandwritingFont(typography.fontFamily) && (
            <p className="mt-1 text-xs text-(--app-accent-500)" role="note">{t('fontHandwritingHint')}</p>
          )}
          <ThinHandwritingHint font={typography.fontFamily} t={t} />
          {getVerifiedSealFont(typography.fontFamily) && (
            <p className="mt-1 text-xs text-amber-700" role="note">{t('fontHistoricalCoverageHint')}</p>
          )}
        </div>

        <div>
          <label htmlFor="poem-global-font-weight" className="block text-xs text-(--app-accent-500) mb-1">{t('fontWeight')}</label>
          <select
            id="poem-global-font-weight"
            aria-label={t('fontWeight')}
            value={typography.fontWeight}
            onChange={(event) => typography.onFontWeightChange(Number(event.target.value) as FontWeight)}
            className="app-select text-sm"
          >
            <option value={400}>{t('weightRegular')} (400)</option>
            <option value={500}>{t('weightMedium')} (500)</option>
            <option value={700}>{t('weightBold')} (700)</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-(--app-accent-500) mb-1">{t('baseFontSize')} ({typography.fontSize}px)</label>
            <input
              type="range"
              aria-label={t('baseFontSize')}
              aria-valuetext={`${typography.fontSize}px`}
              min="12"
              max="120"
              value={typography.fontSize}
              onChange={(event) => typography.onFontSizeChange(Number(event.target.value))}
              className="app-range"
            />
          </div>
          <div>
            <label className="block text-xs text-(--app-accent-500) mb-1">{t('textColor')}</label>
            <div className="flex items-center gap-3 rounded-xl border border-[rgba(34,48,52,0.08)] bg-[rgba(255,253,249,0.94)] px-3 py-2">
              <input
                type="color"
                aria-label={t('textColor')}
                value={typography.textColor}
                onChange={(event) => typography.onTextColorChange(event.target.value)}
                className="h-8 w-8 shrink-0 cursor-pointer rounded border-0 p-0"
              />
              <span className="min-w-0 truncate text-sm text-(--app-accent-700) uppercase font-mono">{typography.textColor}</span>
            </div>
          </div>
        </div>

        <p className="text-xs leading-5 text-(--app-accent-500)">
          {t('baseFontSizeHint')}
        </p>

        <div className="flex gap-2 pt-2 border-t border-[rgba(34,48,52,0.06)]">
          <div className="app-segment flex-1 p-1 rounded-lg flex gap-1" role="group" aria-label={`${t('horizontal')} / ${t('vertical')}`}>
            {(['horizontal-tb', 'vertical-rl'] as WritingMode[]).map((mode) => {
              const label = mode === 'horizontal-tb' ? t('horizontal') : t('vertical');
              const isActive = typography.writingMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => typography.onWritingModeChange(mode)}
                  className={`min-h-11 flex-1 flex justify-center items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition-all ${
                    isActive ? 'app-segment-button-active' : 'text-(--app-accent-700) hover:text-(--app-ink)'
                  }`}
                  aria-pressed={isActive}
                >
                  {mode === 'horizontal-tb'
                    ? <Rows3 aria-hidden="true" className="w-4 h-4 shrink-0" />
                    : <Columns3 aria-hidden="true" className="w-4 h-4 shrink-0" />}
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {canUseCalligraphyLayout(content.poemStyle, typography.writingMode, typography.fontFamily) && (
          <div>
            <label className="text-xs text-(--app-accent-700) flex min-h-11 items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={content.poemStyle.bodyCalligraphyLayout === true}
                onChange={(event) => content.onPoemStyleChange({ bodyCalligraphyLayout: event.target.checked })}
                aria-describedby={calligraphyHintId}
                className="app-checkbox rounded"
              />
              {t('calligraphyLayout')}
            </label>
            <p id={calligraphyHintId} className="text-xs leading-5 text-(--app-accent-500)">
              {t(content.poemStyle.bodyCalligraphyLayout && content.poem.body.trim() && !isComposableText(content.poem.body)
                ? 'calligraphyLayoutUnsupported' : 'calligraphyLayoutHint')}
            </p>
          </div>
        )}

        <div className="pt-2 border-t border-[rgba(34,48,52,0.06)]">
          <label className="block text-xs text-(--app-accent-500) mb-1">{t('padding')} ({typography.padding}px)</label>
          <input
            type="range"
            aria-label={t('padding')}
            aria-valuetext={`${typography.padding}px`}
            min="0"
            max="200"
            value={typography.padding}
            onChange={(event) => typography.onPaddingChange(Number(event.target.value))}
            className="app-range"
          />
        </div>

        <div className="pt-2 border-t border-[rgba(34,48,52,0.06)]">
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs text-(--app-accent-700) flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={typography.textShadowEnabled}
                onChange={(event) => typography.onTextShadowEnabledChange(event.target.checked)}
                className="app-checkbox rounded"
              />
              {t('textShadow')}
            </label>
          </div>

          {typography.textShadowEnabled ? (
            <div className="space-y-3 pl-6">
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  aria-label={t('shadowColor')}
                  value={typography.textShadowColor}
                  onChange={(event) => typography.onTextShadowColorChange(event.target.value)}
                  className="w-8 h-8 rounded cursor-pointer border-0 p-0"
                />
                <span className="text-xs text-(--app-accent-500) uppercase font-mono">{typography.textShadowColor}</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-(--app-accent-500) mb-1">{t('blur')} ({typography.textShadowBlur}px)</label>
                  <input
                    type="range"
                    aria-label={t('blur')}
                    aria-valuetext={`${typography.textShadowBlur}px`}
                    min="0"
                    max="30"
                    value={typography.textShadowBlur}
                    onChange={(event) => typography.onTextShadowBlurChange(Number(event.target.value))}
                    className="app-range"
                  />
                </div>
                <div>
                  <label className="block text-xs text-(--app-accent-500) mb-1">{t('offsetX')} ({typography.textShadowOffsetX}px)</label>
                  <input
                    type="range"
                    aria-label={t('offsetX')}
                    aria-valuetext={`${typography.textShadowOffsetX}px`}
                    min="-20"
                    max="20"
                    value={typography.textShadowOffsetX}
                    onChange={(event) => typography.onTextShadowOffsetXChange(Number(event.target.value))}
                    className="app-range"
                  />
                </div>
                <div>
                  <label className="block text-xs text-(--app-accent-500) mb-1">{t('offsetY')} ({typography.textShadowOffsetY}px)</label>
                  <input
                    type="range"
                    aria-label={t('offsetY')}
                    aria-valuetext={`${typography.textShadowOffsetY}px`}
                    min="-20"
                    max="20"
                    value={typography.textShadowOffsetY}
                    onChange={(event) => typography.onTextShadowOffsetYChange(Number(event.target.value))}
                    className="app-range"
                  />
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs leading-5 text-(--app-accent-500)">{t('relativeFontSizeHint')}</p>
          {scope !== 'source' && (
            <div>
              <label className="block text-xs text-(--app-accent-500)">
                {t('fontFamily')}
                <select className="app-select text-sm" aria-label={`${t('fontFamily')} · ${t(scope === 'title' ? 'poemTitle' : scope === 'body' ? 'poemBody' : 'poemAuthor')}`}
                  value={content.poemStyle[`${scope}FontFamily`] || ''}
                  onChange={(event) => content.onPoemStyleChange({ [`${scope}FontFamily`]: event.target.value })}>
                  <option value="">{t('fontUseCard')}</option>
                  {(() => {
                    const unlisted = getUnlistedFontOption(content.poemStyle[`${scope}FontFamily`]);
                    return unlisted && <option value={unlisted.value}>{unlisted.label}</option>;
                  })()}
                  <HandwritingOptions t={t} />
                  {[...recommendedFonts, ...otherFonts].map((option) => (
                    <option key={option.value} value={option.value}>{option.value === MASA_FONT ? t('fontMasa') : option.value === BAKUDAI_FONT ? t('fontBakudai') : option.label}</option>
                  ))}
                </select>
              </label>
              <TraditionalFontHint
                font={content.poemStyle[`${scope}FontFamily`] || typography.fontFamily}
                text={content.poem[scope]}
                t={t}
              />
              <ThinHandwritingHint font={content.poemStyle[`${scope}FontFamily`] || ''} t={t} />
            </div>
          )}
          <PoemLayerControls t={t} content={content} scope={scope} typography={typography} />
          <button type="button" onClick={content.onResetPoemStyle} className="inline-flex rounded-full border border-[rgba(34,48,52,0.08)] bg-white/80 px-4 py-2 text-sm font-medium text-(--app-accent-700) transition-colors hover:bg-(--app-accent-50)">
            {t('resetLayerStyles')}
          </button>
        </div>
      )}
    </ControlSection>
  );
}
