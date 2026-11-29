import { useId } from 'react';
import { AlignCenter, AlignLeft, AlignRight } from 'lucide-react';
import type { ContentSectionProps, FontWeight, PoemLayerStyle, PoemSectionPlacement, TextAlign, TranslateFn } from '../types';

interface LayerControlCardProps {
  title: string;
  scale?: number;
  fontWeight?: FontWeight | 'inherit';
  opacity?: number;
  lineHeight?: number;
  letterSpacing?: number;
  bodyGap?: number;
  align?: TextAlign;
  placement?: PoemSectionPlacement | 'auto';
  onScaleChange?: (value: number) => void;
  onFontWeightChange?: (value: FontWeight | 'inherit') => void;
  onOpacityChange?: (value: number) => void;
  onLineHeightChange?: (value: number) => void;
  onLetterSpacingChange?: (value: number) => void;
  onBodyGapChange?: (value: number) => void;
  onAlignChange?: (value: TextAlign) => void;
  onPlacementChange?: (value: PoemSectionPlacement | 'auto') => void;
  placementOptions?: Array<{ value: PoemSectionPlacement | 'auto'; label: string }>;
  t: TranslateFn;
}

function LayerControlCard({
  title,
  scale,
  fontWeight,
  opacity,
  lineHeight,
  letterSpacing,
  bodyGap,
  align,
  placement,
  onScaleChange,
  onFontWeightChange,
  onOpacityChange,
  onLineHeightChange,
  onLetterSpacingChange,
  onBodyGapChange,
  onAlignChange,
  onPlacementChange,
  placementOptions,
  t,
}: LayerControlCardProps) {
  const controlId = useId();

  return (
    <div className="rounded-[1.35rem] border border-[rgba(34,48,52,0.08)] bg-[rgba(255,253,249,0.9)] p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold text-(--app-ink)">{title}</h4>
        {scale !== undefined ? (
          <span className="rounded-full bg-[rgba(237,244,243,0.88)] px-2.5 py-1 text-[11px] font-medium text-(--app-accent-700)">
            {Math.round(scale * 100)}%
          </span>
        ) : null}
      </div>

      <div className="space-y-3">
        {scale !== undefined && onScaleChange ? (
          <div>
            <label htmlFor={`${controlId}-scale`} className="mb-1 block text-xs text-(--app-accent-600)">
              {t('relativeFontSize')} ({Math.round(scale * 100)}%)
            </label>
            <input
              id={`${controlId}-scale`}
              type="range"
              aria-label={`${title}: ${t('relativeFontSize')}`}
              min="70"
              max="160"
              step="1"
              value={Math.round(scale * 100)}
              aria-valuetext={`${Math.round(scale * 100)}%`}
              onChange={(event) => onScaleChange(Number(event.target.value) / 100)}
              className="app-range"
            />
          </div>
        ) : null}

        {fontWeight !== undefined && onFontWeightChange ? (
          <div>
            <label htmlFor={`${controlId}-font-weight`} className="mb-1 block text-xs text-(--app-accent-600)">{t('fontWeight')}</label>
            <select
              id={`${controlId}-font-weight`}
              aria-label={`${title}: ${t('fontWeight')}`}
              value={fontWeight}
              onChange={(event) => onFontWeightChange(event.target.value === 'inherit' ? 'inherit' : Number(event.target.value) as FontWeight)}
              className="app-select text-sm"
            >
              <option value="inherit">{t('weightInherit')}</option>
              <option value={400}>{t('weightRegular')} (400)</option>
              <option value={500}>{t('weightMedium')} (500)</option>
              <option value={700}>{t('weightBold')} (700)</option>
            </select>
          </div>
        ) : null}

        {opacity !== undefined && onOpacityChange ? (
          <div>
            <label htmlFor={`${controlId}-opacity`} className="mb-1 block text-xs text-(--app-accent-600)">
              {t('opacity')} ({Math.round(opacity * 100)}%)
            </label>
            <input
              id={`${controlId}-opacity`}
              type="range"
              min="0"
              max="100"
              step="1"
              value={Math.round(opacity * 100)}
              aria-valuetext={`${Math.round(opacity * 100)}%`}
              onChange={(event) => onOpacityChange(Number(event.target.value) / 100)}
              className="app-range"
            />
          </div>
        ) : null}

        {lineHeight !== undefined && onLineHeightChange ? (
          <div>
            <label htmlFor={`${controlId}-line-height`} className="mb-1 block text-xs text-(--app-accent-600)">
              {t('lineHeight')} ({lineHeight.toFixed(2)})
            </label>
            <input
              id={`${controlId}-line-height`}
              type="range"
              min="0.85"
              max="3"
              step="0.05"
              value={lineHeight}
              aria-valuetext={lineHeight.toFixed(2)}
              onChange={(event) => onLineHeightChange(Number(event.target.value))}
              className="app-range"
            />
          </div>
        ) : null}

        {letterSpacing !== undefined && onLetterSpacingChange ? (
          <div>
            <label htmlFor={`${controlId}-letter-spacing`} className="mb-1 block text-xs text-(--app-accent-600)">
              {t('letterSpacing')} ({letterSpacing}px)
            </label>
            <input
              id={`${controlId}-letter-spacing`}
              type="range"
              min="-8"
              max="20"
              step="1"
              value={letterSpacing}
              aria-valuetext={`${letterSpacing}px`}
              onChange={(event) => onLetterSpacingChange(Number(event.target.value))}
              className="app-range"
            />
          </div>
        ) : null}

        {bodyGap !== undefined && onBodyGapChange ? (
          <div>
            <label htmlFor={`${controlId}-section-gap`} className="mb-1 block text-xs text-(--app-accent-600)">
              {t('sectionGap')} ({bodyGap}px)
            </label>
            <input
              id={`${controlId}-section-gap`}
              type="range"
              min="0"
              max="120"
              step="1"
              value={bodyGap}
              aria-valuetext={`${bodyGap}px`}
              onChange={(event) => onBodyGapChange(Number(event.target.value))}
              className="app-range"
            />
          </div>
        ) : null}

        {align !== undefined && onAlignChange ? (
          <div>
            <label className="mb-1.5 block text-xs text-(--app-accent-500)">{t('alignment')}</label>
            <div className="app-segment flex p-1 rounded-lg">
              {([
                { value: 'left', icon: <AlignLeft className="h-4 w-4" />, label: t('alignLeft') },
                { value: 'center', icon: <AlignCenter className="h-4 w-4" />, label: t('alignCenter') },
                { value: 'right', icon: <AlignRight className="h-4 w-4" />, label: t('alignRight') },
              ] as const).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => onAlignChange(option.value)}
                  className={`flex-1 rounded-md py-1.5 flex items-center justify-center transition-all ${
                    align === option.value ? 'app-segment-button-active' : 'text-(--app-accent-500) hover:text-(--app-accent-800)'
                  }`}
                  aria-label={option.label}
                  aria-pressed={align === option.value}
                >
                  {option.icon}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {placement !== undefined && onPlacementChange && placementOptions ? (
          <div>
            <label htmlFor={`${controlId}-placement`} className="mb-1 block text-xs text-(--app-accent-600)">{t('relativePosition')}</label>
            <select
              id={`${controlId}-placement`}
              value={placement}
              onChange={(event) => onPlacementChange(event.target.value as typeof placement)}
              className="app-select text-sm"
            >
              {placementOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export type PoemStyleScope = 'title' | 'author' | 'body' | 'source';

export function PoemLayerControls({ t, content, scope }: { t: TranslateFn; content: Pick<ContentSectionProps, 'poemStyle' | 'onPoemStyleChange' | 'onResetPoemStyle'>; scope?: PoemStyleScope }) {
  const titlePlacementOptions = [
    { value: 'before-body' as const, label: t('positionBeforeBody') },
    { value: 'after-body' as const, label: t('positionAfterBody') },
  ];
  const authorPlacementOptions = [
    { value: 'auto' as const, label: t('positionAutomatic') },
    { value: 'before-body' as const, label: t('positionBeforeBody') },
    { value: 'after-body' as const, label: t('positionAfterBody') },
  ];
  const sourcePlacementOptions = [
    { value: 'before-body' as const, label: t('positionBeforeBody') },
    { value: 'after-body' as const, label: t('positionAfterBody') },
    { value: 'after-author' as const, label: t('positionAfterAuthor') },
  ];

  return (
    <div className="space-y-4">
      {(!scope || scope === 'title') && (
        <LayerControlCard
          title={t('poemTitle')}
          scale={content.poemStyle.titleScale}
          fontWeight={content.poemStyle.titleFontWeight ?? 'inherit'}
          opacity={content.poemStyle.titleOpacity}
          onScaleChange={(value) => content.onPoemStyleChange({ titleScale: value })}
          onFontWeightChange={(value) => content.onPoemStyleChange({ titleFontWeight: value })}
          onOpacityChange={(value) => content.onPoemStyleChange({ titleOpacity: value })}
          lineHeight={content.poemStyle.titleLineHeight}
          letterSpacing={content.poemStyle.titleLetterSpacing}
          bodyGap={content.poemStyle.titleBodyGap}
          align={content.poemStyle.titleAlign}
          placement={content.poemStyle.titlePlacement}
          onLineHeightChange={(value) => content.onPoemStyleChange({ titleLineHeight: value })}
          onLetterSpacingChange={(value) => content.onPoemStyleChange({ titleLetterSpacing: value })}
          onBodyGapChange={(value) => content.onPoemStyleChange({ titleBodyGap: value })}
          onAlignChange={(value) => content.onPoemStyleChange({ titleAlign: value })}
          onPlacementChange={(value) => content.onPoemStyleChange({ titlePlacement: value as 'before-body' | 'after-body' })}
          placementOptions={titlePlacementOptions}
          t={t}
        />
      )}
      {(!scope || scope === 'body') && (
        <LayerControlCard
          title={t('poemBody')}
          scale={content.poemStyle.bodyScale}
          fontWeight={content.poemStyle.bodyFontWeight ?? 'inherit'}
          onScaleChange={(value) => content.onPoemStyleChange({ bodyScale: value })}
          onFontWeightChange={(value) => content.onPoemStyleChange({ bodyFontWeight: value })}
          lineHeight={content.poemStyle.bodyLineHeight}
          letterSpacing={content.poemStyle.bodyLetterSpacing}
          align={content.poemStyle.bodyAlign}
          onLineHeightChange={(value) => content.onPoemStyleChange({ bodyLineHeight: value })}
          onLetterSpacingChange={(value) => content.onPoemStyleChange({ bodyLetterSpacing: value })}
          onAlignChange={(value) => content.onPoemStyleChange({ bodyAlign: value })}
          t={t}
        />
      )}
      {(!scope || scope === 'author') && (
        <LayerControlCard
          title={t('poemAuthor')}
          scale={content.poemStyle.authorScale}
          fontWeight={content.poemStyle.authorFontWeight ?? 'inherit'}
          opacity={content.poemStyle.authorOpacity}
          onScaleChange={(value) => content.onPoemStyleChange({ authorScale: value })}
          onFontWeightChange={(value) => content.onPoemStyleChange({ authorFontWeight: value })}
          onOpacityChange={(value) => content.onPoemStyleChange({ authorOpacity: value })}
          lineHeight={content.poemStyle.authorLineHeight}
          letterSpacing={content.poemStyle.authorLetterSpacing}
          bodyGap={content.poemStyle.authorBodyGap}
          align={content.poemStyle.authorAlign}
          placement={content.poemStyle.authorPlacement}
          onLineHeightChange={(value) => content.onPoemStyleChange({ authorLineHeight: value })}
          onLetterSpacingChange={(value) => content.onPoemStyleChange({ authorLetterSpacing: value })}
          onBodyGapChange={(value) => content.onPoemStyleChange({ authorBodyGap: value })}
          onAlignChange={(value) => content.onPoemStyleChange({ authorAlign: value })}
          onPlacementChange={(value) => content.onPoemStyleChange({ authorPlacement: value as PoemLayerStyle['authorPlacement'] })}
          placementOptions={authorPlacementOptions}
          t={t}
        />
      )}
      {(!scope || scope === 'source') && (
        <LayerControlCard
          title={t('poemSource')}
          scale={content.poemStyle.sourceScale}
          fontWeight={content.poemStyle.sourceFontWeight ?? 'inherit'}
          opacity={content.poemStyle.sourceOpacity}
          lineHeight={content.poemStyle.sourceLineHeight}
          letterSpacing={content.poemStyle.sourceLetterSpacing}
          bodyGap={content.poemStyle.sourceGap}
          align={content.poemStyle.sourceAlign}
          placement={content.poemStyle.sourcePlacement}
          onScaleChange={(value) => content.onPoemStyleChange({ sourceScale: value })}
          onFontWeightChange={(value) => content.onPoemStyleChange({ sourceFontWeight: value })}
          onOpacityChange={(value) => content.onPoemStyleChange({ sourceOpacity: value })}
          onLineHeightChange={(value) => content.onPoemStyleChange({ sourceLineHeight: value })}
          onLetterSpacingChange={(value) => content.onPoemStyleChange({ sourceLetterSpacing: value })}
          onBodyGapChange={(value) => content.onPoemStyleChange({ sourceGap: value })}
          onAlignChange={(value) => content.onPoemStyleChange({ sourceAlign: value })}
          onPlacementChange={(value) => content.onPoemStyleChange({ sourcePlacement: value as PoemSectionPlacement })}
          placementOptions={sourcePlacementOptions}
          t={t}
        />
      )}
      {!scope && <button type="button" onClick={content.onResetPoemStyle} className="inline-flex rounded-full border border-[rgba(34,48,52,0.08)] bg-white/80 px-4 py-2 text-sm font-medium text-(--app-accent-700) transition-colors hover:bg-(--app-accent-50)">
        {t('resetLayerStyles')}
      </button>}
    </div>
  );
}
