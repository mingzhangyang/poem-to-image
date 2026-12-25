import { useCallback, useMemo } from 'react';
import { resolveTextBoxBounds } from '../../textBoxGeometry';
import { useFontLayoutRevision } from '../../hooks/useFontLayoutRevision';
import { createStructuredPoemLayout, getStructuredPoemSectionSpecs, usesCalligraphyLayout } from '../../poemContent';
import type { FontWeight, PoemContentData, PoemLayerStyle, TranslateFn, WritingMode } from '../../types';
import { useCalligraphyComposer } from './useCalligraphyComposer';

interface PoemPreviewLayoutOptions {
  poem: PoemContentData;
  poemStyle: PoemLayerStyle;
  t: TranslateFn;
  writingMode: WritingMode;
  fontFamily: string;
  fontSize: number;
  fontWeight: FontWeight;
  columnCount: number;
  columnGap: number;
  liveBoxWidth: number | undefined;
  liveBoxHeight: number | undefined;
  frameSize: { width: number; height: number };
}

/** Preview uses the same structured layout as canvas export, including font readiness. */
export function usePoemPreviewLayout({
  poem, poemStyle, t, writingMode, fontFamily, fontSize, fontWeight,
  columnCount, columnGap, liveBoxWidth, liveBoxHeight, frameSize,
}: PoemPreviewLayoutOptions) {
  const { width: frameWidth, height: frameHeight } = frameSize;
  const poemPlaceholder = t('poemPlaceholder');
  const sectionSpecs = getStructuredPoemSectionSpecs({
    poem, poemStyle, placeholder: poemPlaceholder, writingMode, fontFamily, fontSize, fontWeight,
  });
  const title = sectionSpecs.find(section => section.key === 'title');
  const body = sectionSpecs.find(section => section.key === 'body');
  const author = sectionSpecs.find(section => section.key === 'author');
  const source = sectionSpecs.find(section => section.key === 'sourceNote');
  const titleFontRevision = useFontLayoutRevision(title?.fontFamily ?? '', title?.text ?? '', [title?.fontWeight ?? 400]);
  const bodyFontRevision = useFontLayoutRevision(body?.fontFamily ?? '', body?.text ?? '', [body?.fontWeight ?? 400]);
  const authorFontRevision = useFontLayoutRevision(author?.fontFamily ?? '', author?.text ?? '', [author?.fontWeight ?? 400]);
  const sourceFontRevision = useFontLayoutRevision(source?.fontFamily ?? '', source?.text ?? '', [source?.fontWeight ?? 400]);
  const { poem: laidOutPoem, composeBody, pending } = useCalligraphyComposer(
    poem, body?.text ?? '', usesCalligraphyLayout(poemStyle, writingMode, fontFamily),
  );
  const layoutForSize = useCallback(
    (boxWidth: number | undefined, boxHeight: number | undefined) => createStructuredPoemLayout({
      poem: laidOutPoem,
      poemStyle,
      placeholder: poemPlaceholder,
      writingMode,
      fontFamily,
      fontSize,
      fontWeight,
      columns: columnCount,
      columnGap,
      frame: frameHeight > 0 ? { width: frameWidth, height: frameHeight } : undefined,
      bounds: resolveTextBoxBounds({ boxWidth, boxHeight }, { width: frameWidth, height: frameHeight }, writingMode === 'horizontal-tb'),
      composeBody,
    }),
    [
      laidOutPoem,
      composeBody,
      poemStyle,
      poemPlaceholder,
      writingMode,
      fontFamily,
      fontSize,
      fontWeight,
      columnCount,
      columnGap,
      frameWidth, frameHeight,
    ],
  );
  const poemLayout = useMemo(
    () => layoutForSize(liveBoxWidth, liveBoxHeight),
    [layoutForSize, liveBoxWidth, liveBoxHeight, titleFontRevision, bodyFontRevision, authorFontRevision, sourceFontRevision],
  );
  return { poemLayout, layoutForSize, pending };
}
