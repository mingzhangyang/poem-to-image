import { useId } from 'react';
import { AlignCenter, AlignLeft, AlignRight } from 'lucide-react';
import type { ContentSectionProps, FontWeight, PoemLayerStyle, PoemSectionPlacement, TextAlign, TranslateFn, TypographySectionProps, WritingMode } from '../types';
import { isComposableText } from '../handwritingFont';
import { getPoemSectionFontSize, getPoemSectionGapValue, usesCalligraphyLayout } from '../poemContent';
import { normalizeVerticalBlockCount, normalizeVerticalBlockGap } from '../poemStyle';
import { resolvePoemColumns, resolvePoemLineGap, resolvePoemSectionSpacing } from '../typographySpacing';
import { SpacingSlider, TextSpacingControls } from './TextSpacingControls';

interface LayerControlCardProps {
  title: string;
  writingMode: WritingMode;
  fontSize: number;
  verticalCharacterGap?: number;
  verticalLineGap: number;
  showLineGap: boolean;
  onVerticalCharacterGapChange: (value: number) => void;
  onVerticalLineGapChange: (value: number) => void;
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
  writingMode,
  fontSize,
  verticalCharacterGap,
  verticalLineGap,
  showLineGap,
  onVerticalCharacterGapChange,
  onVerticalLineGapChange,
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

        {lineHeight !== undefined && letterSpacing !== undefined && onLineHeightChange && onLetterSpacingChange ? (
          <TextSpacingControls
            t={t}
            writingMode={writingMode}
            fontSize={fontSize}
            lineHeight={lineHeight}
            letterSpacing={letterSpacing}
            verticalCharacterGap={verticalCharacterGap}
            verticalLineGap={verticalLineGap}
            showLineGap={showLineGap}
            onLineHeightChange={onLineHeightChange}
            onLetterSpacingChange={onLetterSpacingChange}
            onVerticalCharacterGapChange={onVerticalCharacterGapChange}
            onVerticalLineGapChange={onVerticalLineGapChange}
          />
        ) : null}

        {bodyGap !== undefined && onBodyGapChange ? (
          <div>
            <label htmlFor={`${controlId}-section-gap`} className="mb-1 block text-xs text-(--app-accent-600)">
              {t('sectionSpacingTowardBody')} ({bodyGap}px)
            </label>
            <input
              id={`${controlId}-section-gap`}
              type="range"
              aria-label={t('sectionSpacingTowardBody')}
              min="0"
              max={Math.max(240, Math.ceil(bodyGap))}
              step="1"
              value={bodyGap}
              aria-valuetext={`${bodyGap}px`}
              onChange={(event) => onBodyGapChange(Number(event.target.value))}
              className="app-range"
            />
          </div>
        ) : null}

        {writingMode === 'horizontal-tb' && align !== undefined && onAlignChange ? (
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

export function PoemLayerControls({ t, content, scope, typography }: {
  t: TranslateFn;
  content: Pick<ContentSectionProps, 'poem' | 'poemStyle' | 'onPoemStyleChange'>;
  scope: PoemStyleScope;
  typography: Pick<TypographySectionProps, 'writingMode' | 'fontFamily' | 'fontSize' | 'columns' | 'columnGap'>;
}) {
  const { writingMode, fontSize, columns, columnGap } = typography;
  const style = content.poemStyle;
  const isVertical = writingMode === 'vertical-rl';
  // 章法 sets the body's spacing itself, so its spacing sliders would do nothing.
  const composed = usesCalligraphyLayout(style, writingMode, typography.fontFamily) && isComposableText(content.poem.body);
  const sectionText = scope === 'source' ? content.poem.sourceNote : content.poem[scope];
  const sharedSpacing = {
    writingMode,
    fontSize: getPoemSectionFontSize(scope, fontSize, style, writingMode),
    verticalCharacterGap: style[`${scope}VerticalCharacterGap`],
    verticalLineGap: resolvePoemLineGap(style, scope, writingMode, columnGap),
    showLineGap: !isVertical || scope === 'body' || sectionText.trim().includes('\n'),
    onVerticalCharacterGapChange: (value: number) => content.onPoemStyleChange({ [`${scope}VerticalCharacterGap`]: value }),
    onVerticalLineGapChange: (value: number) => content.onPoemStyleChange({ [`${scope}VerticalLineGap`]: value }),
  };
  const sectionGap = (key: Exclude<PoemStyleScope, 'body'>) => getPoemSectionGapValue({
    poem: content.poem, poemStyle: style, writingMode, fontSize, columnGap,
  }, key);
  const bodyColumns = resolvePoemColumns(style, writingMode, columns);
  const bodyColumnGap = resolvePoemLineGap(style, 'body', writingMode, columnGap);
  const blocks = normalizeVerticalBlockCount(style.bodyVerticalBlocks);
  const blockGap = normalizeVerticalBlockGap(style.bodyVerticalBlockGap);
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
      {(scope === 'title') && (
        <LayerControlCard
          {...sharedSpacing}
          title={t('poemTitle')}
          scale={content.poemStyle.titleScale}
          fontWeight={content.poemStyle.titleFontWeight ?? 'inherit'}
          opacity={content.poemStyle.titleOpacity}
          onScaleChange={(value) => content.onPoemStyleChange({ titleScale: value })}
          onFontWeightChange={(value) => content.onPoemStyleChange({ titleFontWeight: value })}
          onOpacityChange={(value) => content.onPoemStyleChange({ titleOpacity: value })}
          {...resolvePoemSectionSpacing(style, 'title', writingMode)}
          bodyGap={sectionGap('title')}
          align={content.poemStyle.titleAlign}
          placement={content.poemStyle.titlePlacement}
          onLineHeightChange={(value) => content.onPoemStyleChange({ titleHorizontalLineHeight: value })}
          onLetterSpacingChange={(value) => content.onPoemStyleChange({ titleHorizontalLetterSpacing: value })}
          onBodyGapChange={(value) => content.onPoemStyleChange({ titleSectionGap: value })}
          onAlignChange={(value) => content.onPoemStyleChange({ titleAlign: value })}
          onPlacementChange={(value) => content.onPoemStyleChange({ titlePlacement: value as 'before-body' | 'after-body' })}
          placementOptions={titlePlacementOptions}
          t={t}
        />
      )}
      {(scope === 'body') && (
        <LayerControlCard
          {...sharedSpacing}
          title={t('poemBody')}
          scale={content.poemStyle.bodyScale}
          fontWeight={content.poemStyle.bodyFontWeight ?? 'inherit'}
          onScaleChange={(value) => content.onPoemStyleChange({ bodyScale: value })}
          onFontWeightChange={(value) => content.onPoemStyleChange({ bodyFontWeight: value })}
          {...(composed ? {} : resolvePoemSectionSpacing(style, 'body', writingMode))}
          align={content.poemStyle.bodyAlign}
          onLineHeightChange={(value) => content.onPoemStyleChange({ bodyHorizontalLineHeight: value })}
          onLetterSpacingChange={(value) => content.onPoemStyleChange({ bodyHorizontalLetterSpacing: value })}
          onAlignChange={(value) => content.onPoemStyleChange({ bodyAlign: value })}
          t={t}
        />
      )}
      {scope === 'body' && (
        <div className="rounded-xl border border-[rgba(34,48,52,0.08)] bg-[rgba(255,253,249,0.9)] p-4 space-y-3">
          <h4 className="text-sm font-semibold text-(--app-ink)">{t('layout')}</h4>
          {composed && <p className="text-xs leading-5 text-(--app-accent-500)" role="note">{t('calligraphyLayoutSpacing')}</p>}
          {isVertical ? (
            <>
              <SpacingSlider label={t('verticalBlockCount')} value={blocks} min={1} max={4}
                onChange={value => content.onPoemStyleChange({ bodyVerticalBlocks: value })} />
              {blocks > 1 && <SpacingSlider label={t('verticalBlockGap')} value={blockGap} min={0} max={200} unit="px"
                onChange={value => content.onPoemStyleChange({ bodyVerticalBlockGap: value })} />}
              {!sectionText.trim().includes('\n') && <SpacingSlider label={t('verticalSingleLineColumns')} value={bodyColumns} min={1} max={4}
                onChange={value => content.onPoemStyleChange({ bodyVerticalColumns: value })} />}
            </>
          ) : (
            <>
              <SpacingSlider label={t('columns')} value={bodyColumns} min={1} max={4}
                onChange={value => content.onPoemStyleChange({ bodyHorizontalColumns: value })} />
              {bodyColumns > 1 && <SpacingSlider label={t('columnGap')} value={bodyColumnGap} min={0} max={200} unit="px"
                onChange={value => content.onPoemStyleChange({ bodyHorizontalColumnGap: value })} />}
            </>
          )}
        </div>
      )}
      {(scope === 'author') && (
        <LayerControlCard
          {...sharedSpacing}
          title={t('poemAuthor')}
          scale={content.poemStyle.authorScale}
          fontWeight={content.poemStyle.authorFontWeight ?? 'inherit'}
          opacity={content.poemStyle.authorOpacity}
          onScaleChange={(value) => content.onPoemStyleChange({ authorScale: value })}
          onFontWeightChange={(value) => content.onPoemStyleChange({ authorFontWeight: value })}
          onOpacityChange={(value) => content.onPoemStyleChange({ authorOpacity: value })}
          {...resolvePoemSectionSpacing(style, 'author', writingMode)}
          bodyGap={sectionGap('author')}
          align={content.poemStyle.authorAlign}
          placement={content.poemStyle.authorPlacement}
          onLineHeightChange={(value) => content.onPoemStyleChange({ authorHorizontalLineHeight: value })}
          onLetterSpacingChange={(value) => content.onPoemStyleChange({ authorHorizontalLetterSpacing: value })}
          onBodyGapChange={(value) => content.onPoemStyleChange({ authorSectionGap: value })}
          onAlignChange={(value) => content.onPoemStyleChange({ authorAlign: value })}
          onPlacementChange={(value) => content.onPoemStyleChange({ authorPlacement: value as PoemLayerStyle['authorPlacement'] })}
          placementOptions={authorPlacementOptions}
          t={t}
        />
      )}
      {(scope === 'source') && (
        <LayerControlCard
          {...sharedSpacing}
          title={t('poemSource')}
          scale={content.poemStyle.sourceScale}
          fontWeight={content.poemStyle.sourceFontWeight ?? 'inherit'}
          opacity={content.poemStyle.sourceOpacity}
          {...resolvePoemSectionSpacing(style, 'source', writingMode)}
          bodyGap={sectionGap('source')}
          align={content.poemStyle.sourceAlign}
          placement={content.poemStyle.sourcePlacement}
          onScaleChange={(value) => content.onPoemStyleChange({ sourceScale: value })}
          onFontWeightChange={(value) => content.onPoemStyleChange({ sourceFontWeight: value })}
          onOpacityChange={(value) => content.onPoemStyleChange({ sourceOpacity: value })}
          onLineHeightChange={(value) => content.onPoemStyleChange({ sourceHorizontalLineHeight: value })}
          onLetterSpacingChange={(value) => content.onPoemStyleChange({ sourceHorizontalLetterSpacing: value })}
          onBodyGapChange={(value) => content.onPoemStyleChange({ sourceSectionGap: value })}
          onAlignChange={(value) => content.onPoemStyleChange({ sourceAlign: value })}
          onPlacementChange={(value) => content.onPoemStyleChange({ sourcePlacement: value as PoemSectionPlacement })}
          placementOptions={sourcePlacementOptions}
          t={t}
        />
      )}
    </div>
  );
}
