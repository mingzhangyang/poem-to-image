import { useId } from 'react';
import type { TranslateFn, WritingMode } from '../types';
import { getVerticalCharacterGap, VERTICAL_CHARACTER_GAP_RANGE, VERTICAL_LINE_GAP_RANGE } from '../typographySpacing';

export function SpacingSlider({ label, value, min, max, step = 1, unit = '', onChange }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs text-(--app-accent-600)">{label} ({value}{unit})</label>
      <input id={id} type="range" aria-label={label} aria-valuetext={`${value}${unit}`}
        min={Math.min(min, Math.floor(value))} max={Math.max(max, Math.ceil(value))} step={step} value={value}
        onChange={event => onChange(Number(event.target.value))} className="app-range" />
    </div>
  );
}

interface Props {
  t: TranslateFn;
  writingMode: WritingMode;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  verticalCharacterGap?: number;
  verticalLineGap: number;
  showLineGap: boolean;
  onLineHeightChange: (value: number) => void;
  onLetterSpacingChange: (value: number) => void;
  onVerticalCharacterGapChange: (value: number) => void;
  onVerticalLineGapChange: (value: number) => void;
}

/** The only spacing vocabulary in the editor: along-line and between-lines. */
export function TextSpacingControls({
  t, writingMode, fontSize, lineHeight, letterSpacing, verticalCharacterGap, verticalLineGap,
  showLineGap, onLineHeightChange, onLetterSpacingChange, onVerticalCharacterGapChange, onVerticalLineGapChange,
}: Props) {
  const vertical = writingMode === 'vertical-rl';
  return (
    <div className="space-y-3">
      {vertical ? (
        <SpacingSlider label={t('characterSpacingVertical')}
          value={getVerticalCharacterGap(fontSize, lineHeight, letterSpacing, verticalCharacterGap)}
          min={VERTICAL_CHARACTER_GAP_RANGE[0]} max={VERTICAL_CHARACTER_GAP_RANGE[1]} unit="%"
          onChange={onVerticalCharacterGapChange} />
      ) : (
        <SpacingSlider label={t('characterSpacingHorizontal')} value={letterSpacing} min={-8} max={20} unit="px"
          onChange={onLetterSpacingChange} />
      )}
      {showLineGap && (vertical ? (
        <SpacingSlider label={t('lineSpacingVertical')} value={verticalLineGap}
          min={VERTICAL_LINE_GAP_RANGE[0]} max={VERTICAL_LINE_GAP_RANGE[1]} unit="px" onChange={onVerticalLineGapChange} />
      ) : (
        <SpacingSlider label={t('lineSpacingHorizontal')} value={Math.round((lineHeight - 1) * 100)}
          min={-15} max={200} unit="%" onChange={value => onLineHeightChange(1 + value / 100)} />
      ))}
    </div>
  );
}
