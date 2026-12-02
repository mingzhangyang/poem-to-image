import { isVerticalSidewaysRunGlyph } from '../verticalPunctuation';
import type { TextLayoutMeasurer } from './contracts';
import { measureHorizontalVisualBounds, measureTextWidth } from './measure';

function isHorizontalRunGlyph(text: string) {
  return isVerticalSidewaysRunGlyph(text);
}

interface VerticalLineSegment {
  text: string;
  sideways: boolean;
  combined?: boolean;
}

export function splitVerticalLineSegments(line: string) {
  const characters = Array.from(line || ' ');
  const segments: VerticalLineSegment[] = [];
  let sidewaysBuffer = '';

  const flushSidewaysBuffer = () => {
    const text = sidewaysBuffer.trim();

    // CLREQ horizontal-in-vertical: short standalone ASCII/fullwidth digit
    // tokens stay upright in one cell. Long or mixed runs remain sideways.
    if (/^[0-9０-９]{1,3}$/u.test(text)) {
      segments.push({ text, sideways: false, combined: true });
    } else if (text) {
      segments.push({ text, sideways: true });
    }

    sidewaysBuffer = '';
  };

  characters.forEach((character) => {
    if (isHorizontalRunGlyph(character)) {
      sidewaysBuffer += character;
      return;
    }

    flushSidewaysBuffer();
    segments.push({ text: character, sideways: false });
  });

  flushSidewaysBuffer();

  if (segments.length === 0) {
    segments.push({ text: ' ', sideways: false });
  }

  return segments;
}

export function getRotatedRunDrawOffset(measurer: TextLayoutMeasurer, text: string, letterSpacing: number) {
  const metrics = measurer.measureText(text);
  const measuredWidth = measureTextWidth(measurer, text, letterSpacing);
  const actualLeft = metrics.actualBoundingBoxLeft;
  const actualRight = metrics.actualBoundingBoxRight;
  const actualAscent = metrics.actualBoundingBoxAscent;
  const actualDescent = metrics.actualBoundingBoxDescent;
  const visualWidth = Math.max(measuredWidth, actualLeft + actualRight);
  const startX = -visualWidth / 2 + actualLeft;
  // After a 90-degree rotation, horizontal ink coordinates become vertical
  // ink bounds. Canvas paints per character only with positive spacing.
  const ink = letterSpacing !== 0
    ? measureHorizontalVisualBounds(measurer, text, letterSpacing)
    : { left: -actualLeft, right: actualRight };

  return {
    startX,
    baselineY: (actualAscent - actualDescent) / 2,
    width: visualWidth,
    height: actualAscent + actualDescent,
    inkTopY: startX + ink.left,
    inkBottomY: startX + ink.right,
  };
}

/**
 * Ink positioning is independent of logical cell advance. Mainland-style
 * Chinese stop punctuation sits in the upper-right part of its own full cell,
 * bounded by measured glyph ink rather than fixed per-font pixel offsets.
 */
export function getUprightGlyphDrawOffset(
  measurer: TextLayoutMeasurer,
  renderText: string,
  fontSize: number,
  upperRight: boolean,
) {
  const metrics = measurer.measureText(renderText);
  const left = Math.max(0, metrics.actualBoundingBoxLeft);
  const right = Math.max(0, metrics.actualBoundingBoxRight);
  const ascent = Math.max(0, metrics.actualBoundingBoxAscent);
  const descent = Math.max(0, metrics.actualBoundingBoxDescent);
  const inkWidth = left + right;
  const inkHeight = ascent + descent;
  const inset = fontSize * 0.08;
  const centerX = upperRight ? Math.max(0, (fontSize - inkWidth) / 2 - inset) : 0;
  // The em square stays centered inside line-height leading. Punctuation
  // should rise within that square, not jump into the preceding line's gap.
  const centerY = upperRight ? -Math.max(0, (fontSize - inkHeight) / 2 - inset) : 0;
  return {
    startX: centerX + (left - right) / 2,
    baselineY: centerY + (ascent - descent) / 2,
    width: inkWidth,
    height: inkHeight,
    inkTopY: centerY - inkHeight / 2,
    inkBottomY: centerY + inkHeight / 2,
  };
}

/** Fit upright short numbers to one em, centered by actual painted ink. */
export function getCombinedRunDrawOffset(measurer: TextLayoutMeasurer, text: string, fontSize: number) {
  const metrics = getUprightGlyphDrawOffset(measurer, text, fontSize, false);
  const width = Math.max(metrics.width, measurer.measureText(text).width);
  const scaleX = width > fontSize ? fontSize / width : 1;
  return { ...metrics, width: metrics.width * scaleX, scaleX };
}
