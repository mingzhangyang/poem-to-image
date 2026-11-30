import type { MeasuredText, TextLayoutMeasurer } from './contracts';

export function createCanvasTextMeasurer(
  fontFamily: string,
  fontSize: number,
  context?: CanvasRenderingContext2D | null,
  fontWeight = 400,
): TextLayoutMeasurer {
  const canvasContext = context ?? document.createElement('canvas').getContext('2d');
  const font = fontWeight === 400 ? `${fontSize}px ${fontFamily}` : `${fontWeight} ${fontSize}px ${fontFamily}`;

  if (!canvasContext) {
    return {
      measureText: () => ({
        width: 0,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: 0,
        actualBoundingBoxAscent: fontSize,
        actualBoundingBoxDescent: 0,
      }),
      supportsGlyph: () => false,
    };
  }

  const measureCache = new Map<string, MeasuredText>();
  const measurer: TextLayoutMeasurer = {
    measureText: (text: string) => {
      const key = text || ' ';
      const cached = measureCache.get(key);
      if (cached) return cached;

      // TextMetrics ink bounds depend on textAlign/textBaseline. Measure in
      // one consistent coordinate system, without changing the drawing context.
      canvasContext.save();
      canvasContext.font = font;
      canvasContext.textAlign = 'left';
      canvasContext.textBaseline = 'alphabetic';
      const metrics = canvasContext.measureText(key);
      canvasContext.restore();
      const measured: MeasuredText = {
        width: metrics.width,
        actualBoundingBoxLeft: metrics.actualBoundingBoxLeft ?? 0,
        actualBoundingBoxRight: metrics.actualBoundingBoxRight ?? metrics.width,
        actualBoundingBoxAscent: metrics.actualBoundingBoxAscent ?? fontSize,
        actualBoundingBoxDescent: metrics.actualBoundingBoxDescent ?? 0,
      };
      measureCache.set(key, measured);
      if (measureCache.size > 2048) {
        measureCache.clear();
        measureCache.set(key, measured);
      }
      return measured;
    },
    supportsGlyph: (character: string) => {
      const glyph = measurer.measureText(character);
      if (glyph.width <= 0 || glyph.actualBoundingBoxAscent + glyph.actualBoundingBoxDescent <= 0) return false;
      // Canvas provides no font glyph-coverage API. Treat a missing-character
      // box as unsupported when its ink metrics match the noncharacter boxes.
      // False negatives are safe: rotation of the original remains legible.
      const absentA = measurer.measureText('\u{10FFFE}');
      const absentB = measurer.measureText('\u{10FFFF}');
      const same = (sample: MeasuredText) => (
        Math.abs(glyph.width - sample.width) < 0.01
        && Math.abs(glyph.actualBoundingBoxLeft - sample.actualBoundingBoxLeft) < 0.01
        && Math.abs(glyph.actualBoundingBoxRight - sample.actualBoundingBoxRight) < 0.01
        && Math.abs(glyph.actualBoundingBoxAscent - sample.actualBoundingBoxAscent) < 0.01
        && Math.abs(glyph.actualBoundingBoxDescent - sample.actualBoundingBoxDescent) < 0.01
      );
      return !(same(absentA) && same(absentB));
    },
  };
  return measurer;
}

export function measureTextWidth(measurer: TextLayoutMeasurer, text: string, letterSpacing: number) {
  const characters = Array.from(text || ' ');

  if (characters.length === 0) {
    return 0;
  }

  return characters.reduce((width, character, index) => {
    const nextWidth = width + measurer.measureText(character).width;
    return index === characters.length - 1 ? nextWidth : nextWidth + letterSpacing;
  }, 0);
}

interface HorizontalVisualBounds {
  left: number;
  right: number;
  width: number;
}

export function measureHorizontalVisualBounds(measurer: TextLayoutMeasurer, text: string, letterSpacing: number): HorizontalVisualBounds {
  const characters = Array.from(text || ' ');

  if (characters.length === 0) {
    return { left: 0, right: 0, width: 0 };
  }

  let cursorX = 0;
  let minLeft = Number.POSITIVE_INFINITY;
  let maxRight = Number.NEGATIVE_INFINITY;

  characters.forEach((character, index) => {
    const metrics = measurer.measureText(character);
    const glyphLeft = cursorX - metrics.actualBoundingBoxLeft;
    const glyphRight = cursorX + metrics.actualBoundingBoxRight;

    minLeft = Math.min(minLeft, glyphLeft);
    maxRight = Math.max(maxRight, glyphRight);

    cursorX += metrics.width + (index === characters.length - 1 ? 0 : letterSpacing);
  });

  if (!Number.isFinite(minLeft) || !Number.isFinite(maxRight)) {
    return { left: 0, right: 0, width: 0 };
  }

  return {
    left: minLeft,
    right: maxRight,
    width: Math.max(0, maxRight - minLeft),
  };
}
