import { normalizeVerticalBlockCount, normalizeVerticalBlockGap } from '../poemStyle';
import { boundedSpacing, VERTICAL_CHARACTER_GAP_RANGE } from '../typographySpacing';
import { classifyVerticalPunctuation, getVerticalGlyphPresentation, isVerticalPausePunctuation, splitVerticalColumns } from '../verticalPunctuation';
import type { TextLayoutInput, TextLayoutMeasurer, TextLayoutResult, VerticalTextLayoutItem } from './contracts';
import { distributeEvenly, splitLines } from './lineGroups';
import { measureTextWidth } from './measure';
import { getCombinedRunDrawOffset, getRotatedRunDrawOffset, getUprightGlyphDrawOffset, splitVerticalLineSegments } from './verticalGlyphs';

export function normalizeVerticalLines(text: string, columns: number) {
  const sourceLines = splitLines(text || ' ');
  if (Math.max(1, columns) === 1 || sourceLines.length > 1) {
    return sourceLines;
  }
  return splitVerticalColumns(sourceLines[0] || ' ', columns);
}

type Segment = ReturnType<typeof splitVerticalLineSegments>[number];
type LineExtent = { advance: number; inkTop: number; inkBottom: number; lastAdvance?: number };
type ExtendLine = (segments: Segment[], previous?: LineExtent) => LineExtent;
const extentHeight = (extent: LineExtent) => Math.max(extent.advance, extent.inkBottom) - extent.inkTop;

/** Wrap at legal column boundaries; a mixed-script run or punctuation cluster
 * may exceed the target rather than being split, clipped, or shrunk. */
function wrapVerticalSegments(
  segments: Segment[], limit: number,
  extendLine: ExtendLine,
): Segment[][] {
  const atoms: Segment[][] = [];
  let atom: Segment[] = [];
  let ellipsisRun = 0;
  for (const segment of segments) {
    const previous = atom.at(-1);
    if (previous) {
      ellipsisRun = previous.text === '…' ? ellipsisRun + 1 : 0;
      const nextClass = classifyVerticalPunctuation(segment.text);
      const legal = classifyVerticalPunctuation(previous.text) !== 'opening'
        && nextClass !== 'closing' && nextClass !== 'pause'
        && !(segment.text === '…' && ellipsisRun % 2 === 1);
      if (legal) { atoms.push(atom); atom = []; }
    }
    atom.push(segment);
  }
  if (atom.length) atoms.push(atom);
  const lines: Segment[][] = [];
  let line: Segment[] = [];
  let extent: LineExtent | undefined;
  for (const group of atoms) {
    const candidate = extendLine(group, extent);
    if (line.length && extentHeight(candidate) > limit) {
      lines.push(line);
      line = [];
      extent = extendLine(group);
    } else {
      extent = candidate;
    }
    line.push(...group);
  }
  if (line.length) lines.push(line);
  return lines;
}

/** Balance contiguous columns without giving stanza whitespace its own block. */
export function distributeVerticalBlocks<T extends { text: string }>(lines: T[][], requestedBlocks: number): T[][][] {
  const visibleLineIndices = lines.flatMap((line, index) => line.some(segment => segment.text.trim()) ? [index] : []);
  const blockCount = Math.max(1, Math.min(requestedBlocks, visibleLineIndices.length));
  let offset = 0;
  let firstVisible = 0;
  return Array.from({ length: blockCount }, (_, index) => {
    const remaining = blockCount - index;
    if (remaining === 1) return lines.slice(offset);

    // Aim for equal physical column counts, but include one visible column
    // in this block and leave at least one for each remaining block.
    const minEnd = visibleLineIndices[firstVisible] + 1;
    const maxEnd = visibleLineIndices[visibleLineIndices.length - remaining + 1];
    const idealEnd = offset + Math.ceil((lines.length - offset) / remaining);
    const end = Math.max(minEnd, Math.min(maxEnd, idealEnd));
    const group = lines.slice(offset, end);
    offset = end;
    while (firstVisible < visibleLineIndices.length && visibleLineIndices[firstVisible] < end) {
      firstVisible += 1;
    }
    return group;
  });
}

export function createVerticalTextLayout(input: TextLayoutInput, measurer: TextLayoutMeasurer): TextLayoutResult {
  const actualColumns = Math.max(1, input.columns ?? 1);
  const columnGap = input.columnGap ?? 0;
  const wrapWidth = input.wrapWidth !== undefined ? Math.max(1, input.wrapWidth) : undefined;
  const maxVisibleLines = wrapWidth !== undefined
    ? Math.max(1, Math.floor((wrapWidth + columnGap) / (input.fontSize + columnGap)))
    : actualColumns;
  const blockCount = normalizeVerticalBlockCount(input.verticalBlocks);
  const blockGap = normalizeVerticalBlockGap(input.verticalBlockGap);
  // For unbroken text, use the existing punctuation-safe splitter. With a
  // width constraint, the number of available vertical lines is per block.
  const splitCount = blockCount === 1
    ? maxVisibleLines
    : wrapWidth !== undefined
      ? maxVisibleLines * blockCount
      : Math.max(maxVisibleLines, blockCount);
  const items: VerticalTextLayoutItem[] = [];
  const explicitGap = boundedSpacing(input.verticalCharacterGap, VERTICAL_CHARACTER_GAP_RANGE);
  const advanceFor = (segment: Segment) => {
    const runWidth = segment.sideways
      ? Math.max(input.fontSize, measureTextWidth(measurer, segment.text, input.letterSpacing))
      : input.fontSize;
    if (explicitGap !== undefined) return Math.max(runWidth * 0.5, runWidth + input.fontSize * explicitGap / 100);
    return segment.sideways ? runWidth : input.fontSize * input.lineHeight;
  };
  const extraAfter = (advance: number, last: boolean) =>
    explicitGap !== undefined || last ? 0 : Math.max(input.letterSpacing, -advance * 0.5);

  const getSegmentGeometry = (segment: Segment) => {
    const candidate = segment.sideways
      ? { renderText: segment.text, rotation: 90 as const }
      : getVerticalGlyphPresentation(segment.text);
    const supportsVariant = candidate.renderText === segment.text
      || measurer.supportsGlyph?.(candidate.renderText) !== false;
    const presentation = supportsVariant
      ? candidate
      : getVerticalGlyphPresentation(segment.text, false);
    const combinedMetrics = segment.combined
      ? getCombinedRunDrawOffset(measurer, presentation.renderText, input.fontSize)
      : undefined;
    const metrics = combinedMetrics ?? (presentation.rotation === 90
      ? getRotatedRunDrawOffset(measurer, presentation.renderText, input.letterSpacing)
      : getUprightGlyphDrawOffset(
        measurer, presentation.renderText, input.fontSize,
        isVerticalPausePunctuation(segment.text),
      ));
    return { advance: advanceFor(segment), presentation, combinedMetrics, metrics };
  };
  const segmentGeometry = new Map<Segment, ReturnType<typeof getSegmentGeometry>>();
  const measureSegment = (segment: Segment) => {
    let geometry = segmentGeometry.get(segment);
    if (!geometry) {
      geometry = getSegmentGeometry(segment);
      segmentGeometry.set(segment, geometry);
    }
    return geometry;
  };
  // Accumulate ink and logical advance separately: negative spacing may make
  // the painted extent larger than the nominal pitch. Appending an atom is
  // linear in that atom's size, not in the entire column.
  const extendLine: ExtendLine = (segments, previous) => {
    let { advance, inkTop, inkBottom, lastAdvance } = previous ?? {
      advance: 0, inkTop: 0, inkBottom: 0, lastAdvance: undefined,
    };
    for (const segment of segments) {
      if (lastAdvance !== undefined) advance += extraAfter(lastAdvance, false);
      const geometry = measureSegment(segment);
      const center = advance + geometry.advance / 2;
      inkTop = Math.min(inkTop, center + geometry.metrics.inkTopY);
      inkBottom = Math.max(inkBottom, center + geometry.metrics.inkBottomY);
      advance += geometry.advance;
      lastAdvance = geometry.advance;
    }
    return { advance, inkTop, inkBottom, lastAdvance };
  };

  const normalizedLines = normalizeVerticalLines(input.text || ' ', splitCount)
    .map(splitVerticalLineSegments);
  const availableHeight = input.wrapHeight === undefined
    ? undefined
    : Math.max(1, (input.wrapHeight - (blockCount - 1) * blockGap) / blockCount);
  const lines = availableHeight === undefined ? normalizedLines
    : normalizedLines.flatMap(segments => wrapVerticalSegments(segments, availableHeight, extendLine));
  const columnGroups = blockCount > 1
    ? distributeVerticalBlocks(lines, blockCount)
    : distributeEvenly(lines, actualColumns).filter((group) => group.length > 0);
  const stacked = blockCount > 1 && columnGroups.length > 1;

  const groupMeasurements = columnGroups.map((group) => {
    const lineLayouts = group.map((segments) => {
      const extent = extendLine(segments);
      return { segments, extent, offsetY: 0, height: Math.max(input.fontSize, extent.advance) };
    });
    return {
      lineLayouts,
      width: Math.max(1, group.length) * input.fontSize + Math.max(0, group.length - 1) * columnGap,
      height: Math.max(input.fontSize, ...lineLayouts.map((layout) => layout.height)),
    };
  });

  if (availableHeight !== undefined) {
    const commonTop = Math.min(0, ...groupMeasurements.flatMap(group => group.lineLayouts.map(line => line.extent.inkTop)));
    for (const measurement of groupMeasurements) {
      const top = stacked ? Math.min(0, ...measurement.lineLayouts.map(line => line.extent.inkTop)) : commonTop;
      for (const line of measurement.lineLayouts) {
        const { extent } = line;
        const bottom = Math.max(extent.advance, extent.inkBottom);
        // Preserve a shared column origin when it fits. If a different glyph's
        // overhang would push this column beyond the budget, shift only as
        // much as needed. Indivisible atoms retain their full painted height.
        const budget = Math.max(input.fontSize, availableHeight, extentHeight(extent));
        line.offsetY = Math.min(-top, budget - bottom);
        line.height = Math.max(input.fontSize, bottom + line.offsetY);
      }
      measurement.height = Math.max(input.fontSize, ...measurement.lineLayouts.map(line => line.height));
    }
  }

  const width = stacked
    ? Math.max(input.fontSize, ...groupMeasurements.map((measurement) => measurement.width))
    : groupMeasurements.reduce((sum, measurement) => sum + measurement.width, 0)
      + Math.max(0, groupMeasurements.length - 1) * columnGap;
  let height = Math.max(input.fontSize, ...groupMeasurements.map((measurement) => measurement.height));

  // Legacy one-block geometry is unchanged unless an explicit gap is set. Multiple blocks share a right
  // edge; read each block right-to-left, then continue in the block below.
  let currentGroupRight = width;
  let currentBlockTop = 0;
  columnGroups.forEach((group, groupIndex) => {
    const measurement = groupMeasurements[groupIndex];
    if (!stacked) currentGroupRight -= measurement.width;
    const lineOriginX = (stacked ? width : currentGroupRight + measurement.width) - input.fontSize / 2;
    const groupItemStart = items.length;

    group.forEach((_, lineIndex) => {
      const lineLayout = measurement.lineLayouts[lineIndex];
      const columnX = lineOriginX - lineIndex * (input.fontSize + columnGap);
      let cursorY = lineLayout.offsetY;

      lineLayout.segments.forEach((segment, segmentIndex) => {
        const { advance, presentation, combinedMetrics, metrics } = measureSegment(segment);
        const centerY = cursorY + advance / 2;

        items.push({
          kind: 'vertical-segment',
          text: segment.text,
          renderText: presentation.renderText,
          rotation: presentation.rotation,
          sideways: segment.sideways,
          ...(combinedMetrics ? { scaleX: combinedMetrics.scaleX, letterSpacing: 0 } : {}),
          x: columnX,
          y: centerY,
          width: metrics.width,
          height: metrics.height,
          startX: metrics.startX,
          baselineY: metrics.baselineY,
          inkTopY: metrics.inkTopY,
          inkBottomY: metrics.inkBottomY,
        });
        cursorY += advance + extraAfter(advance, segmentIndex === lineLayout.segments.length - 1);
      });
    });
    if (stacked) {
      // Tight character pitches can paint beyond the nominal line box.
      // Include the visible ink bounds so even a zero gap cannot overlap
      // adjacent blocks, without changing legacy single-block placement.
      let inkTop = 0;
      let inkBottom = measurement.height;
      for (let index = groupItemStart; index < items.length; index += 1) {
        const item = items[index];
        inkTop = Math.min(inkTop, item.y + item.inkTopY);
        inkBottom = Math.max(inkBottom, item.y + item.inkBottomY);
      }
      for (let index = groupItemStart; index < items.length; index += 1) {
        items[index].y += currentBlockTop - inkTop;
      }
      currentBlockTop += inkBottom - inkTop;
      if (groupIndex < columnGroups.length - 1) currentBlockTop += blockGap;
      height = currentBlockTop;
    } else {
      currentGroupRight -= columnGap;
    }
  });

  // Side-by-side groups share one top origin. Normalize their ink together,
  // not independently, so explicit tight pitches preserve column alignment.
  if (!stacked && (explicitGap !== undefined || input.wrapHeight !== undefined)) {
    let inkTop = 0;
    let inkBottom = height;
    for (const item of items) {
      inkTop = Math.min(inkTop, item.y + item.inkTopY);
      inkBottom = Math.max(inkBottom, item.y + item.inkBottomY);
    }
    for (const item of items) item.y -= inkTop;
    height = inkBottom - inkTop;
  }

  return {
    writingMode: 'vertical-rl',
    width: Math.max(1, width),
    height: Math.max(1, height),
    items,
  };
}
