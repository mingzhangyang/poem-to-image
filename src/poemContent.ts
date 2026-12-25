import { isHandwritingFont } from './handwritingFont';
import { createCanvasTextMeasurer, createTextLayout, type TextComposer, type TextLayoutMeasurer, type TextLayoutResult, type VerticalTextLayoutItem } from './textLayout';
import { getBodyFontScale, resolveAuthorPlacement, resolvePoemFontWeight } from './poemStyle';
import { boundedSpacing, resolvePoemColumns, resolvePoemLineGap, resolvePoemSectionSpacing, SECTION_GAP_RANGE, VERTICAL_CHARACTER_GAP_RANGE } from './typographySpacing';
import type { FontWeight, PoemContentData, PoemLayerStyle, TextAlign, WritingMode } from './types';

export interface StructuredPoemSectionLayout {
  key: 'title' | 'body' | 'author' | 'sourceNote';
  layout: TextLayoutResult;
  fontSize: number;
  fontFamily: string;
  fontWeight: FontWeight;
  lineHeight: number;
  letterSpacing: number;
  opacity: number;
  x: number;
  y: number;
}

export interface StructuredPoemLayout {
  writingMode: WritingMode;
  width: number;
  height: number;
  scale?: number;
  sections: StructuredPoemSectionLayout[];
}

interface CreateStructuredPoemLayoutParams {
  poem: PoemContentData;
  poemStyle: PoemLayerStyle;
  placeholder: string;
  writingMode: WritingMode;
  fontFamily: string;
  fontSize: number;
  fontWeight?: FontWeight;
  columns: number;
  columnGap: number;
  frame?: { width: number; height: number };
  wrapWidth?: number;
  /** Physical text-box constraints in layout pixels; absent retains intrinsic layout. */
  bounds?: { width?: number; height?: number };
  measurerFactory?: (fontFamily: string, fontSize: number, fontWeight: FontWeight) => TextLayoutMeasurer;
  /** Writes the body as 章法 when the style asks for it; absent until its data is loaded. */
  composeBody?: TextComposer;
}

interface BaseSectionSpec {
  key: 'title' | 'body' | 'author' | 'sourceNote';
  text: string;
  fontSize: number;
  fontWeight: FontWeight;
  lineHeight: number;
  letterSpacing: number;
  opacity: number;
  textAlign: TextAlign;
  gapBefore?: number;
}

function createGap(baseFontSize: number, value: number) {
  return Math.max(0, Math.round(baseFontSize * value));
}

type SpacingScope = 'title' | 'body' | 'author' | 'source';
function sectionScope(key: BaseSectionSpec['key']): SpacingScope {
  return key === 'sourceNote' ? 'source' : key;
}

export function getPoemSectionFontSize(scope: SpacingScope, fontSize: number, style: PoemLayerStyle, mode: WritingMode) {
  const metaScale = mode === 'vertical-rl' ? 0.74 : 0.72;
  const scale = scope === 'title' ? (mode === 'vertical-rl' ? 1.12 : 1.18) * style.titleScale
    : scope === 'body' ? getBodyFontScale(style)
    : scope === 'author' ? metaScale * style.authorScale
    : (metaScale - 0.04) * style.sourceScale;
  return Math.max(12, Math.round(fontSize * scale));
}

function normalizeSourceNoteForWritingMode(sourceNote: string, writingMode: WritingMode) {
  if (writingMode !== 'vertical-rl') {
    return sourceNote;
  }

  return sourceNote.replace(/[《》〈〉]/g, '').trim();
}

function createSectionSpecs(
  poem: PoemContentData,
  poemStyle: PoemLayerStyle,
  placeholder: string,
  writingMode: WritingMode,
  fontSize: number,
  fontWeight: FontWeight,
) {
  const title = poem.title.trim();
  const author = poem.author.trim();
  const body = poem.body.trim();
  const sourceNote = normalizeSourceNoteForWritingMode(poem.sourceNote.trim(), writingMode);
  const bodyText = body || placeholder;
  const authorPlacement = resolveAuthorPlacement(poemStyle.authorPlacement, writingMode);
  const titleSection = title ? {
    key: 'title' as const,
    text: title,
    fontSize: getPoemSectionFontSize('title', fontSize, poemStyle, writingMode),
    fontWeight: resolvePoemFontWeight(poemStyle.titleFontWeight, fontWeight),
    ...resolvePoemSectionSpacing(poemStyle, 'title', writingMode),
    opacity: Math.max(0, Math.min(1, poemStyle.titleOpacity)),
    textAlign: poemStyle.titleAlign,
  } : null;

  const bodySection = {
    key: 'body' as const,
    text: bodyText,
    // Independent relative size, using the same structured layout in preview
    // and export. Old drafts without bodyScale keep their original font size.
    fontSize: getPoemSectionFontSize('body', fontSize, poemStyle, writingMode),
    fontWeight: resolvePoemFontWeight(poemStyle.bodyFontWeight, fontWeight),
    ...resolvePoemSectionSpacing(poemStyle, 'body', writingMode),
    opacity: body ? 1 : 0.72,
    textAlign: poemStyle.bodyAlign,
  };

  const authorSection = author ? {
    key: 'author' as const,
    text: author,
    fontSize: getPoemSectionFontSize('author', fontSize, poemStyle, writingMode),
    fontWeight: resolvePoemFontWeight(poemStyle.authorFontWeight, fontWeight),
    ...resolvePoemSectionSpacing(poemStyle, 'author', writingMode),
    opacity: Math.max(0, Math.min(1, 0.82 * poemStyle.authorOpacity)),
    textAlign: poemStyle.authorAlign,
  } : null;

  const sourceSection = sourceNote ? {
    key: 'sourceNote' as const,
    text: sourceNote,
    fontSize: getPoemSectionFontSize('source', fontSize, poemStyle, writingMode),
    fontWeight: resolvePoemFontWeight(poemStyle.sourceFontWeight, fontWeight),
    ...resolvePoemSectionSpacing(poemStyle, 'source', writingMode),
    opacity: Math.max(0, Math.min(1, 0.68 * poemStyle.sourceOpacity)),
    textAlign: poemStyle.sourceAlign,
  } : null;

  const orderedSections: BaseSectionSpec[] = [];
  // In automatic vertical layouts, the poet attribution belongs with the
  // title: title → author → body from right to left. Explicit before/after
  // choices keep their established placement, and no-title poems keep the
  // old after-body fallback.
  const autoAuthorBesideTitle = writingMode === 'vertical-rl'
    && poemStyle.authorPlacement === 'auto'
    && titleSection !== null
    && authorSection !== null;
  const appendTitle = () => {
    if (!titleSection) return;
    orderedSections.push(titleSection);
    if (autoAuthorBesideTitle && authorSection) {
      orderedSections.push(authorSection);
      if (sourceSection && poemStyle.sourcePlacement === 'after-author') {
        orderedSections.push(sourceSection);
      }
    }
  };

  if (titleSection && poemStyle.titlePlacement === 'before-body') {
    appendTitle();
  }

  if (authorSection && !autoAuthorBesideTitle && authorPlacement === 'before-body') {
    orderedSections.push(authorSection);
    if (sourceSection && poemStyle.sourcePlacement === 'after-author') {
      orderedSections.push(sourceSection);
    }
  }

  if (sourceSection && poemStyle.sourcePlacement === 'before-body') {
    orderedSections.push(sourceSection);
  }

  orderedSections.push(bodySection);

  if (titleSection && poemStyle.titlePlacement === 'after-body') {
    appendTitle();
  }

  if (authorSection && !autoAuthorBesideTitle && authorPlacement === 'after-body') {
    orderedSections.push(authorSection);
    if (sourceSection && poemStyle.sourcePlacement === 'after-author') {
      orderedSections.push(sourceSection);
    }
  }

  if (sourceSection && poemStyle.sourcePlacement === 'after-body') {
    orderedSections.push(sourceSection);
  }

  if (sourceSection && poemStyle.sourcePlacement === 'after-author' && !authorSection) {
    orderedSections.push(sourceSection);
  }

  return orderedSections.map((section, index) => {
    const previousSection = orderedSections[index - 1];

    if (!previousSection) {
      return section;
    }

    let gapBefore = createGap(fontSize, 0.28);

    if (section.key === 'body') {
      if (previousSection.key === 'title') {
        gapBefore = poemStyle.titleBodyGap;
      } else if (previousSection.key === 'author') {
        gapBefore = poemStyle.authorBodyGap;
      } else if (previousSection.key === 'sourceNote') {
        gapBefore = poemStyle.sourceGap;
      }
    } else if (section.key === 'title') {
      gapBefore = previousSection.key === 'body' ? poemStyle.titleBodyGap : createGap(fontSize, 0.24);
    } else if (section.key === 'author') {
      gapBefore = previousSection.key === 'body' ? poemStyle.authorBodyGap : createGap(fontSize, 0.24);
    } else if (section.key === 'sourceNote') {
      gapBefore = poemStyle.sourceGap;
    }

    return {
      ...section,
      gapBefore,
    };
  });
}

function getSectionGap(
  baseFontSize: number,
  writingMode: WritingMode,
  currentKey: BaseSectionSpec['key'],
  nextSection?: Pick<BaseSectionSpec, 'key' | 'gapBefore'>,
) {
  if (!nextSection) {
    return 0;
  }

  if (nextSection.gapBefore !== undefined) {
    return nextSection.gapBefore;
  }

  if (writingMode === 'vertical-rl') {
    if (currentKey === 'title' || nextSection.key === 'body') {
      return Math.round(baseFontSize * 0.6);
    }

    return Math.round(baseFontSize * 0.4);
  }

  if (currentKey === 'title' || nextSection.key === 'body') {
    return Math.round(baseFontSize * 0.5);
  }

  return Math.round(baseFontSize * 0.28);
}

export function getPlainPoemText(poem: PoemContentData) {
  const title = poem.title.trim();
  const author = poem.author.trim();
  const body = poem.body.trim();
  const sourceNote = poem.sourceNote.trim();
  const parts: string[] = [];

  if (title) {
    parts.push(title);
  }

  if (author) {
    parts.push(author);
  }

  if (body) {
    if (parts.length > 0) {
      parts.push('');
    }

    parts.push(body);
  }

  if (sourceNote) {
    if (parts.length > 0) {
      parts.push('');
    }

    parts.push(sourceNote);
  }

  return parts.join('\n').trim();
}

export function isSamePoemContent(left: PoemContentData, right: PoemContentData) {
  return left.title === right.title
    && left.author === right.author
    && left.body === right.body
    && left.sourceNote === right.sourceNote;
}

/** Whether the style asks for 章法 and the body is set the way it needs. */
export function usesCalligraphyLayout(poemStyle: PoemLayerStyle, writingMode: WritingMode, fontFamily: string) {
  return poemStyle.bodyCalligraphyLayout === true && canUseCalligraphyLayout(poemStyle, writingMode, fontFamily);
}
export function canUseCalligraphyLayout(poemStyle: PoemLayerStyle, writingMode: WritingMode, fontFamily: string) {
  return writingMode === 'vertical-rl' && isHandwritingFont(poemStyle.bodyFontFamily || fontFamily);
}

/** Resolve the same sections, text, family and weight for layout and font loading. */
export function getStructuredPoemSectionSpecs({
  poem,
  poemStyle,
  placeholder,
  writingMode,
  fontFamily,
  fontSize,
  fontWeight = 400,
}: Pick<CreateStructuredPoemLayoutParams, 'poem' | 'poemStyle' | 'placeholder' | 'writingMode' | 'fontFamily' | 'fontSize' | 'fontWeight'>) {
  return createSectionSpecs(poem, poemStyle, placeholder, writingMode, fontSize, fontWeight).map((section) => ({
    ...section,
    fontFamily: section.key === 'title' ? poemStyle.titleFontFamily || fontFamily
      : section.key === 'body' ? poemStyle.bodyFontFamily || fontFamily
      : section.key === 'author' ? poemStyle.authorFontFamily || fontFamily : fontFamily,
  }));
}

/**
 * Each boundary is owned by the section farther from the body. Its control
 * therefore works even when the automatic author separates title and body.
 * Missing overrides retain the original boundary and the original column-gap
 * floor; the new body line gap never feeds that floor.
 */
function resolveSectionBoundaries<T extends Pick<BaseSectionSpec, 'key' | 'gapBefore'>>(
  sections: T[], style: PoemLayerStyle, mode: WritingMode, fontSize: number, legacyColumnGap: number,
) {
  const bodyIndex = sections.findIndex(section => section.key === 'body');
  return sections.map((section, index) => {
    const previous = sections[index - 1];
    if (!previous) return { ...section, gapOwner: undefined };
    const owner = sectionScope(index <= bodyIndex ? previous.key : section.key);
    const explicit = owner === 'body' ? undefined : boundedSpacing(style[`${owner}SectionGap`], SECTION_GAP_RANGE);
    const legacyGap = getSectionGap(fontSize, mode, previous.key, section);
    const bodyAdjacent = (section.key === 'body' && (previous.key === 'title' || previous.key === 'author'))
      || (previous.key === 'body' && (section.key === 'title' || section.key === 'author'));
    const gapBefore = explicit ?? (mode === 'vertical-rl' && bodyAdjacent
      ? Math.max(legacyGap, legacyColumnGap + Math.round(fontSize * 0.15))
      : legacyGap);
    return { ...section, gapBefore, gapOwner: owner };
  });
}

export function getPoemSectionGapValue(params: Pick<CreateStructuredPoemLayoutParams, 'poem' | 'poemStyle' | 'writingMode' | 'fontSize' | 'columnGap'>, scope: Exclude<SpacingScope, 'body'>) {
  const { poem, poemStyle, writingMode, fontSize, columnGap } = params;
  const specs = createSectionSpecs(poem, poemStyle, '', writingMode, fontSize, 400);
  const boundary = resolveSectionBoundaries(specs, poemStyle, writingMode, fontSize, columnGap)
    .find(section => section.gapOwner === scope);
  return boundary?.gapBefore ?? (boundedSpacing(poemStyle[`${scope}SectionGap`], SECTION_GAP_RANGE)
    ?? (scope === 'source' ? poemStyle.sourceGap : poemStyle[`${scope}BodyGap`]));
}

export function createStructuredPoemLayout({
  poem,
  poemStyle,
  placeholder,
  writingMode,
  fontFamily,
  fontSize,
  fontWeight = 400,
  columns,
  columnGap,
  wrapWidth,
  frame,
  bounds,
  measurerFactory,
  composeBody,
}: CreateStructuredPoemLayoutParams): StructuredPoemLayout {
  const inlineWidth = bounds ? (writingMode === 'horizontal-tb' ? bounds.width : undefined) : wrapWidth;
  const specs = getStructuredPoemSectionSpecs({
    poem, poemStyle, placeholder, writingMode, fontFamily, fontSize, fontWeight,
  });
  const sections = resolveSectionBoundaries(specs, poemStyle, writingMode, fontSize, columnGap).map((section) => {
    const scope = sectionScope(section.key);
    const verticalCharacterGap = writingMode === 'vertical-rl'
      ? boundedSpacing(poemStyle[`${scope}VerticalCharacterGap`], VERTICAL_CHARACTER_GAP_RANGE)
      : undefined;
    const wrapHeight = writingMode === 'vertical-rl' ? bounds?.height ?? frame?.height : undefined;
    const composed = section.key === 'body' && usesCalligraphyLayout(poemStyle, writingMode, fontFamily)
      ? composeBody?.({
        text: section.text,
        fontFamily: section.fontFamily,
        fontSize: section.fontSize,
        fontWeight: section.fontWeight,
        seedKey: section.key,
        maxHeight: wrapHeight,
        columns: resolvePoemColumns(poemStyle, writingMode, columns),
        verticalBlocks: poemStyle.bodyVerticalBlocks,
        verticalBlockGap: poemStyle.bodyVerticalBlockGap,
      })
      : undefined;
    const layout = composed ?? createTextLayout(
      {
        text: section.text,
        writingMode,
        fontSize: section.fontSize,
        lineHeight: section.lineHeight,
        letterSpacing: section.letterSpacing,
        verticalCharacterGap,
        columns: section.key === 'body' ? resolvePoemColumns(poemStyle, writingMode, columns) : 1,
        columnGap: resolvePoemLineGap(poemStyle, scope, writingMode, columnGap),
        verticalBlocks: section.key === 'body' ? poemStyle.bodyVerticalBlocks : undefined,
        verticalBlockGap: section.key === 'body' ? poemStyle.bodyVerticalBlockGap : undefined,
        textAlign: section.textAlign,
        wrapWidth: section.key === 'body'
          ? inlineWidth
          : writingMode === 'horizontal-tb'
            ? inlineWidth
            : undefined,
        wrapHeight,
      },
      measurerFactory
        ? measurerFactory(section.fontFamily, section.fontSize, section.fontWeight)
        : createCanvasTextMeasurer(section.fontFamily, section.fontSize, undefined, section.fontWeight),
    );

    return {
      ...section,
      // In vertical mode this is used for top alignment, not a second spacing control.
      lineHeight: verticalCharacterGap === undefined ? section.lineHeight : 1 + verticalCharacterGap / 100,
      layout,
      x: 0,
      y: 0,
    };
  });

  if (sections.length === 0) {
    return {
      writingMode,
      width: 1,
      height: 1,
      sections: [],
    };
  }

  if (writingMode === 'vertical-rl') {
    const adjustedSections = sections;

    const totalGap = adjustedSections.reduce(
      (sum, section, index) => sum + getSectionGap(fontSize, writingMode, section.key, adjustedSections[index + 1]),
      0,
    );
    const contentWidth = adjustedSections.reduce((sum, section) => sum + section.layout.width, 0) + totalGap;
    const width = Math.max(contentWidth, bounds?.width ?? 0);

    // Align title/body/source by their first visible glyph, taking font-specific
    // internal top padding into account. An automatic attribution next to a
    // title is centered on that title; manual placement retains lower
    // alignment with the body.
    // 章法 fits its ink, so it has none.
    const topPaddings = adjustedSections.map((s) => s.layout.composition ? 0 : s.fontSize * ((s.lineHeight - 1) / 2 + 0.1));
    const maxTopPadding = Math.max(0, ...topPaddings);
    const bodyIndex = adjustedSections.findIndex((section) => section.key === 'body');
    // Logical cell centers differ from painted ink centers: punctuation
    // shifts inside the cell, and a rotated run's vertical span comes from
    // its horizontal ink. The renderers consume these same text metrics.
    const paintedGlyphs = (layout: TextLayoutResult) => layout.items.filter(
      (item): item is VerticalTextLayoutItem => item.kind === 'vertical-segment' && Boolean(item.text.trim()),
    );
    const lastGlyphInkCenter = (layout: TextLayoutResult) => Math.max(
      0,
      ...paintedGlyphs(layout).map((item) => item.y + (item.inkTopY + item.inkBottomY) / 2),
    );
    const bodyLastGlyphY = Math.round(maxTopPadding - topPaddings[bodyIndex])
      + lastGlyphInkCenter(adjustedSections[bodyIndex].layout);
    const visibleGlyphCenter = (layout: TextLayoutResult) => {
      let top = Number.POSITIVE_INFINITY;
      let bottom = Number.NEGATIVE_INFINITY;
      for (const item of layout.items) {
        if (item.kind !== 'vertical-segment' || !item.text.trim()) continue;
        top = Math.min(top, item.y + item.inkTopY);
        bottom = Math.max(bottom, item.y + item.inkBottomY);
      }
      return Number.isFinite(top) ? (top + bottom) / 2 : layout.height / 2;
    };
    const titleIndex = adjustedSections.findIndex((section) => section.key === 'title');
    const centerAuthorOnTitle = poemStyle.authorPlacement === 'auto'
      && titleIndex !== -1
      && adjustedSections[titleIndex + 1]?.key === 'author';
    const titleGlyphCenterY = titleIndex < 0 ? 0
      : Math.round(maxTopPadding - topPaddings[titleIndex])
        + visibleGlyphCenter(adjustedSections[titleIndex].layout);

    let currentX = width;
    const positionedSections = adjustedSections.map((section, index) => {
      currentX -= section.layout.width;
      const topAlignedY = Math.round(maxTopPadding - topPaddings[index]);
      const positionedSection = {
        ...section,
        x: currentX,
        // Pair the automatic author with the title, while keeping the old
        // lower-body alignment for explicit positions and title-less poems.
        y: section.key === 'author'
          ? centerAuthorOnTitle
            ? Math.round(titleGlyphCenterY - visibleGlyphCenter(section.layout))
            : Math.max(topAlignedY, Math.round(bodyLastGlyphY - lastGlyphInkCenter(section.layout)))
          : topAlignedY,
      };
      currentX -= getSectionGap(fontSize, writingMode, section.key, adjustedSections[index + 1]);
      return positionedSection;
    });

    // A long author beside a short title may extend above the nominal
    // origin. Shift the entire scene, rather than clamping only the author
    // and breaking the requested center alignment.
    const minY = Math.min(0, ...positionedSections.map((s) => s.y));
    const normalizedSections = minY < 0
      ? positionedSections.map((s) => ({ ...s, y: s.y - minY }))
      : positionedSections;
    const height = Math.max(...normalizedSections.map((s) => s.y + s.layout.height));

    // Fit the whole composition, including credits and indivisible runs,
    // only for automatically sized boxes. Keep manual resize geometry intact.
    const scale = frame && frame.width > 0 && frame.height > 0 && !bounds?.width && !bounds?.height
      ? Math.min(1, frame.width / width, frame.height / height)
      : 1;
    return {
      writingMode,
      ...(scale < 1 ? { scale } : {}),
      width: Math.max(1, width * scale),
      height: Math.max(1, height * scale, bounds?.height ?? 0),
      sections: normalizedSections,
    };
  }

  const width = Math.max(bounds?.width ?? 0, ...sections.map((section) => section.layout.width));
  let currentY = 0;
  const positionedSections = sections.map((section, index) => {
    const resolvedX = section.textAlign === 'center'
      ? (width - section.layout.width) / 2
      : section.textAlign === 'right'
        ? width - section.layout.width
        : 0;

    const positionedSection = {
      ...section,
      x: resolvedX,
      y: currentY,
    };

    currentY += section.layout.height + getSectionGap(fontSize, writingMode, section.key, sections[index + 1]);
    return positionedSection;
  });

  return {
    writingMode,
    width: Math.max(1, width),
    height: Math.max(1, currentY, bounds?.height ?? 0),
    sections: positionedSections,
  };
}
