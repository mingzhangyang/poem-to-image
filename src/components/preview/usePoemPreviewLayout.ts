import { useMemo } from 'react';
import { useFontLayoutRevision } from '../../hooks/useFontLayoutRevision';
import { createStructuredPoemLayout, getStructuredPoemSectionSpecs } from '../../poemContent';
import type { FontWeight, PoemContentData, PoemLayerStyle, TranslateFn, WritingMode } from '../../types';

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
  frameSize: { width: number; height: number };
}

/** Preview uses the same structured layout as canvas export, including font readiness. */
export function usePoemPreviewLayout({
  poem, poemStyle, t, writingMode, fontFamily, fontSize, fontWeight,
  columnCount, columnGap, liveBoxWidth, frameSize,
}: PoemPreviewLayoutOptions) {
  const poemWrapWidth = useMemo(() => {
    if (writingMode === 'horizontal-tb') {
      return Math.max(1, liveBoxWidth !== undefined ? (frameSize.width * liveBoxWidth) / 100 : frameSize.width || 1);
    }

    if (liveBoxWidth !== undefined) {
      return Math.max(1, (frameSize.width * liveBoxWidth) / 100);
    }

    return undefined;
  }, [writingMode, liveBoxWidth, frameSize.width]);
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
  const poemLayout = useMemo(
    () => createStructuredPoemLayout({
      poem,
      poemStyle,
      placeholder: poemPlaceholder,
      writingMode,
      fontFamily,
      fontSize,
      fontWeight,
      columns: columnCount,
      columnGap,
      wrapWidth: poemWrapWidth,
    }),
    [
      poem,
      poemStyle,
      poemPlaceholder,
      writingMode,
      fontFamily,
      fontSize,
      fontWeight,
      columnCount,
      columnGap,
      poemWrapWidth,
      titleFontRevision, bodyFontRevision, authorFontRevision, sourceFontRevision,
    ],
  );
  return poemLayout;
}
