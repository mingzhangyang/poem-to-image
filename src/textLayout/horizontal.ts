import type { HorizontalTextLayoutItem, TextLayoutInput, TextLayoutMeasurer, TextLayoutResult } from './contracts';
import { distributeEvenly, splitLines } from './lineGroups';
import { measureHorizontalVisualBounds, measureTextWidth } from './measure';

function isBreakableWhitespace(character: string | undefined) {
  return character !== undefined && /\s/u.test(character) && !/[\u00a0\u2007\u202f]/u.test(character);
}

function wrapHorizontalParagraph(measurer: TextLayoutMeasurer, paragraph: string, maxWidth: number, letterSpacing: number) {
  if (!paragraph) {
    return [''];
  }

  const wrappedLines: string[] = [];
  let currentLine = '';
  let currentWidth = 0;

  let characters = Array.from(paragraph);
  const indentLength = characters.findIndex((character) => !/\s/u.test(character));
  if (indentLength > 0) {
    // Clamp indentation only when it would leave no room for the first glyph.
    // A soft wrap must not turn an overlong indent into a blank line.
    const firstGlyphWidth = measurer.measureText(characters[indentLength]).width;
    let indentWidth = 0;
    let retainedIndent = 0;
    for (let offset = 0; offset < indentLength; offset += 1) {
      const width = measurer.measureText(characters[offset]).width;
      const nextIndentWidth = retainedIndent ? indentWidth + letterSpacing + width : width;
      if (nextIndentWidth > maxWidth || nextIndentWidth + letterSpacing + firstGlyphWidth > maxWidth) break;
      indentWidth = nextIndentWidth;
      retainedIndent += 1;
    }
    if (retainedIndent < indentLength) {
      characters = [...characters.slice(0, retainedIndent), ...characters.slice(indentLength)];
    }
  }
  let index = 0;
  let softWrapped = false;
  while (index < characters.length) {
    const character = characters[index];
    if (softWrapped && !currentLine && /\s/u.test(character)) {
      index += 1;
      continue;
    }
    const characterWidth = measurer.measureText(character).width;
    const nextWidth = currentLine ? currentWidth + letterSpacing + characterWidth : characterWidth;

    if (currentLine && nextWidth > maxWidth) {
      softWrapped = true;
      // Prefer a word boundary, while retaining character-level fallback for
      // long words and scripts which do not put spaces between words.
      if (isBreakableWhitespace(character)) {
        if (currentLine.trim()) wrappedLines.push(currentLine.trimEnd());
        currentLine = '';
        currentWidth = 0;
        index += 1;
        while (isBreakableWhitespace(characters[index])) index += 1;
      } else {
        let breakAt = currentLine.length - 1;
        while (breakAt >= 0 && !isBreakableWhitespace(currentLine[breakAt])) breakAt -= 1;
        if (breakAt > 0 && currentLine.slice(0, breakAt).trim()) {
          wrappedLines.push(currentLine.slice(0, breakAt).trimEnd());
          currentLine = currentLine.slice(breakAt + 1).trimStart();
          currentWidth = currentLine ? measureTextWidth(measurer, currentLine, letterSpacing) : 0;
        } else {
          wrappedLines.push(currentLine);
          currentLine = '';
          currentWidth = 0;
        }
      }
      continue;
    }

    currentLine = `${currentLine}${character}`;
    currentWidth = nextWidth;
    index += 1;
  }

  if (currentLine || wrappedLines.length === 0) {
    wrappedLines.push(currentLine);
  }

  return wrappedLines;
}

export function createHorizontalTextLayout(input: TextLayoutInput, measurer: TextLayoutMeasurer): TextLayoutResult {
  const actualColumns = Math.max(1, input.columns ?? 1);
  const columnGap = input.columnGap ?? 0;
  const textAlign = input.textAlign ?? 'left';
  const lineAdvance = input.fontSize * input.lineHeight;
  const paragraphs = splitLines(input.text || ' ');
  const wrapWidth = input.wrapWidth !== undefined ? Math.max(1, input.wrapWidth) : undefined;
  const targetColumnWidth = wrapWidth !== undefined
    ? Math.max(1, (wrapWidth - Math.max(0, actualColumns - 1) * columnGap) / actualColumns)
    : undefined;
  const wrappedLines = targetColumnWidth !== undefined
    ? paragraphs.flatMap((paragraph) => wrapHorizontalParagraph(measurer, paragraph, targetColumnWidth, input.letterSpacing))
    : paragraphs;
  const columnsData = distributeEvenly(wrappedLines, actualColumns);
  const columnContentWidths = columnsData.map((columnLines) => Math.max(0, ...columnLines.map((line) => measureTextWidth(measurer, line || ' ', input.letterSpacing))));
  // An indivisible glyph may exceed a narrow requested width. Keep its ink
  // inside the logical box rather than clipping or changing the font size.
  const columnRenderWidths = columnContentWidths.map(width => Math.max(targetColumnWidth ?? 0, width));
  const containerWidth = Math.max(wrapWidth ?? 0, columnRenderWidths.reduce((sum, value) => sum + value, 0) + Math.max(0, actualColumns - 1) * columnGap);
  const containerHeight = Math.max(lineAdvance, ...columnsData.map((columnLines) => Math.max(lineAdvance, columnLines.length * lineAdvance)));
  const items: HorizontalTextLayoutItem[] = [];

  let currentX = 0;
  columnsData.forEach((columnLines, columnIndex) => {
    const renderWidth = columnRenderWidths[columnIndex];

    columnLines.forEach((line, lineIndex) => {
      const lineText = line || ' ';
      const lineWidth = measureTextWidth(measurer, lineText, input.letterSpacing);
      const visualBounds = measureHorizontalVisualBounds(measurer, lineText, input.letterSpacing);
      let lineX = currentX;

      if (textAlign === 'center') {
        lineX += (renderWidth - visualBounds.width) / 2 - visualBounds.left;
      } else if (textAlign === 'right') {
        lineX += renderWidth - visualBounds.width - visualBounds.left;
      }

      items.push({
        kind: 'horizontal-line',
        text: lineText,
        x: lineX,
        y: lineIndex * lineAdvance,
        width: lineWidth,
      });
    });

    currentX += renderWidth + columnGap;
  });

  return {
    writingMode: 'horizontal-tb',
    width: Math.max(1, containerWidth),
    height: Math.max(1, containerHeight),
    items,
  };
}
