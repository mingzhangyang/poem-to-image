import { useEffect, useId, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, ChevronDown, ChevronRight, LayoutTemplate, Text, TextCursorInput } from 'lucide-react';
import { BAKUDAI_FONT, MASA_FONT, getOtherFontOptions, getRecommendedFontOptions } from '../../fontOptions';
import { getVerifiedSealFont } from '../../sealFontSources';
import { normalizeVerticalBlockCount, normalizeVerticalBlockGap } from '../../poemStyle';
import type { Language } from '../../translations';
import type { ContentSectionProps, FontWeight, TextAlign, TranslateFn, TypographySectionProps, WritingMode } from '../../types';
import { PoemLayerControls, type PoemStyleScope } from '../PoemLayerControls';
import { ControlSection } from '../ControlSection';
import { TraditionalFontHint } from '../TraditionalFontHint';

interface TypographyPanelProps {
  language: Language;
  t: TranslateFn;
  typography: TypographySectionProps;
  content: Pick<ContentSectionProps, 'poem' | 'poemStyle' | 'onPoemStyleChange' | 'onResetPoemStyle'>;
}

export function TypographyPanel({ language, t, typography, content }: TypographyPanelProps) {
  const [scope, setScope] = useState<'global' | PoemStyleScope>('global');
  const lineHeightId = useId();
  const bodyPitchId = useId();
  const isVertical = typography.writingMode === 'vertical-rl';
  const verticalBlocks = normalizeVerticalBlockCount(content.poemStyle.bodyVerticalBlocks);
  const verticalBlockGap = normalizeVerticalBlockGap(content.poemStyle.bodyVerticalBlockGap);
  const showSingleLineSplits = isVertical && !content.poem.body.trim().includes('\n');
  const columnGapLabel = t(isVertical ? 'verticalLineGap' : 'columnGap');
  const recommendedFonts = getRecommendedFontOptions(language);
  const otherFonts = getOtherFontOptions(language);
  const globalFontText = [
    content.poemStyle.titleFontFamily ? '' : content.poem.title,
    content.poemStyle.authorFontFamily ? '' : content.poem.author,
    content.poemStyle.bodyFontFamily ? '' : content.poem.body,
    content.poem.sourceNote,
  ].join('\n');
  const fontName = typography.fontFamily
    .split(',')[0]
    ?.replaceAll("'", '')
    .trim();
  const summary = `${fontName} · ${t('baseFontSize')} ${typography.fontSize}px · ${typography.writingMode === 'vertical-rl' ? t('vertical') : t('horizontal')}`;
  const hasAdvancedLayoutAdjustments = (
    typography.padding !== 64 ||
    typography.lineHeight !== 1.8 ||
    typography.letterSpacing !== 4 ||
    typography.columns !== 1 ||
    typography.columnGap !== 32 ||
    (isVertical && (verticalBlocks !== 1 || verticalBlockGap !== 32))
  );
  const [isLayoutOpen, setIsLayoutOpen] = useState(hasAdvancedLayoutAdjustments);

  useEffect(() => {
    if (hasAdvancedLayoutAdjustments) {
      setIsLayoutOpen(true);
    }
  }, [hasAdvancedLayoutAdjustments]);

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
          <div className="app-segment flex-1 p-1 rounded-lg flex">
            {(['left', 'center', 'right'] as TextAlign[]).map((align) => (
              <button
                key={align}
                type="button"
                onClick={() => typography.onTextAlignChange(align)}
                aria-label={align === 'left' ? t('alignLeft') : align === 'center' ? t('alignCenter') : t('alignRight')}
                aria-pressed={typography.textAlign === align}
                className={`flex-1 py-1.5 flex justify-center items-center rounded-md transition-all ${
                  typography.textAlign === align ? 'app-segment-button-active' : 'text-(--app-accent-500) hover:text-(--app-accent-700)'
                }`}
              >
                {align === 'left' ? <AlignLeft className="w-4 h-4" /> : null}
                {align === 'center' ? <AlignCenter className="w-4 h-4" /> : null}
                {align === 'right' ? <AlignRight className="w-4 h-4" /> : null}
              </button>
            ))}
          </div>
          <div className="app-segment flex-1 p-1 rounded-lg flex">
            {(['horizontal-tb', 'vertical-rl'] as WritingMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => typography.onWritingModeChange(mode)}
                className={`flex-1 py-1.5 flex justify-center items-center rounded-md transition-all ${
                  typography.writingMode === mode ? 'app-segment-button-active' : 'text-(--app-accent-500) hover:text-(--app-accent-700)'
                }`}
                aria-label={mode === 'horizontal-tb' ? t('horizontal') : t('vertical')}
                aria-pressed={typography.writingMode === mode}
              >
                {mode === 'horizontal-tb' ? <Text className="w-4 h-4" /> : <TextCursorInput className="w-4 h-4 rotate-90" />}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-2 border-t border-[rgba(34,48,52,0.06)]">
          <button
            type="button"
            onClick={() => setIsLayoutOpen((current) => !current)}
            className="flex w-full items-center justify-between gap-3 rounded-xl border border-[rgba(34,48,52,0.08)] bg-[rgba(255,253,249,0.94)] px-3 py-2.5 text-left transition-colors hover:border-(--app-accent-200) hover:bg-(--app-accent-50)"
            aria-expanded={isLayoutOpen}
          >
            <span className="min-w-0">
              <span className="block text-xs font-semibold uppercase tracking-[0.18em] text-(--app-accent-500)">{t('layout')}</span>
              <span className="mt-1 block text-xs text-(--app-accent-500)">
                {typography.padding}px · {typography.lineHeight} · {isVertical ? verticalBlocks : typography.columns} {t(isVertical ? 'verticalBlockCount' : 'columns')}
              </span>
            </span>
            <span className="shrink-0 rounded-full border border-[rgba(34,48,52,0.08)] bg-white p-1 text-(--app-accent-600)">
              {isLayoutOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </span>
          </button>

          {isLayoutOpen ? (
            <div className="mt-3 space-y-3 rounded-2xl border border-[rgba(34,48,52,0.06)] bg-[rgba(255,250,242,0.6)] p-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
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
                <div>
                  <label htmlFor={lineHeightId} className="block text-xs text-(--app-accent-500) mb-1">{t('lineHeight')} ({typography.lineHeight})</label>
                  <input
                    id={lineHeightId}
                    type="range"
                    aria-valuetext={String(typography.lineHeight)}
                    min="0.85"
                    max="3"
                    step="0.05"
                    value={typography.lineHeight}
                    onChange={(event) => typography.onLineHeightChange(Number(event.target.value))}
                    className="app-range"
                  />
                </div>
              </div>

              {isVertical ? (
                <div>
                  <label htmlFor={bodyPitchId} className="block text-xs text-(--app-accent-500) mb-1">{t('verticalCharacterPitch')} ({content.poemStyle.bodyLineHeight})</label>
                  <input
                    id={bodyPitchId}
                    type="range"
                    aria-valuetext={String(content.poemStyle.bodyLineHeight)}
                    min="0.85"
                    max="3"
                    step="0.05"
                    value={content.poemStyle.bodyLineHeight}
                    onChange={(event) => content.onPoemStyleChange({ bodyLineHeight: Number(event.target.value) })}
                    className="app-range"
                  />
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-(--app-accent-500) mb-1">{t('letterSpacing')} ({typography.letterSpacing}px)</label>
                  <input
                    type="range"
                    aria-label={t('letterSpacing')}
                    aria-valuetext={`${typography.letterSpacing}px`}
                    min="-8"
                    max="20"
                    value={typography.letterSpacing}
                    onChange={(event) => typography.onLetterSpacingChange(Number(event.target.value))}
                    className="app-range"
                  />
                </div>
                <div>
                  <label className="block text-xs text-(--app-accent-500) mb-1">{t(isVertical ? 'verticalBlockCount' : 'columns')} ({isVertical ? verticalBlocks : typography.columns})</label>
                  <input
                    type="range"
                    aria-label={t(isVertical ? 'verticalBlockCount' : 'columns')}
                    aria-valuetext={String(isVertical ? verticalBlocks : typography.columns)}
                    min="1"
                    max="4"
                    value={isVertical ? verticalBlocks : typography.columns}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      if (isVertical) content.onPoemStyleChange({ bodyVerticalBlocks: value });
                      else typography.onColumnsChange(value);
                    }}
                    className="app-range"
                  />
                </div>
              </div>

              {isVertical && verticalBlocks > 1 ? (
                <div>
                  <label className="block text-xs text-(--app-accent-500) mb-1">{t('verticalBlockGap')} ({verticalBlockGap}px)</label>
                  <input
                    type="range"
                    aria-label={t('verticalBlockGap')}
                    aria-valuetext={`${verticalBlockGap}px`}
                    min="0"
                    max="200"
                    value={verticalBlockGap}
                    onChange={(event) => content.onPoemStyleChange({ bodyVerticalBlockGap: Number(event.target.value) })}
                    className="app-range"
                  />
                </div>
              ) : null}

              {showSingleLineSplits ? (
                <div>
                  <label className="block text-xs text-(--app-accent-500) mb-1">{t('verticalSingleLineColumns')} ({typography.columns})</label>
                  <input
                    type="range"
                    aria-label={t('verticalSingleLineColumns')}
                    aria-valuetext={String(typography.columns)}
                    min="1"
                    max="4"
                    value={typography.columns}
                    onChange={(event) => typography.onColumnsChange(Number(event.target.value))}
                    className="app-range"
                  />
                </div>
              ) : null}

              <div>
                <label className="block text-xs text-(--app-accent-500) mb-1">{columnGapLabel} ({typography.columnGap}px)</label>
                <input
                  type="range"
                  aria-label={columnGapLabel}
                  aria-valuetext={`${typography.columnGap}px`}
                  min="0"
                  max="100"
                  value={typography.columnGap}
                  onChange={(event) => typography.onColumnGapChange(Number(event.target.value))}
                  className="app-range"
                />
              </div>
            </div>
          ) : null}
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
            </div>
          )}
          <PoemLayerControls t={t} content={content} scope={scope} />
          <button type="button" onClick={content.onResetPoemStyle} className="inline-flex rounded-full border border-[rgba(34,48,52,0.08)] bg-white/80 px-4 py-2 text-sm font-medium text-(--app-accent-700) transition-colors hover:bg-(--app-accent-50)">
            {t('resetLayerStyles')}
          </button>
        </div>
      )}
    </ControlSection>
  );
}
