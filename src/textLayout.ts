// Shared layout entry point for DOM preview, canvas export and consumers.
import type { TextLayoutInput, TextLayoutMeasurer, TextLayoutResult } from './textLayout/contracts';
import { createHorizontalTextLayout } from './textLayout/horizontal';
import { createVerticalTextLayout } from './textLayout/vertical';

export type {
  MeasuredText, TextLayoutMeasurer, TextLayoutInput, HorizontalTextLayoutItem,
  VerticalTextLayoutItem, TextLayoutItem, TextLayoutResult,
} from './textLayout/contracts';
export { createCanvasTextMeasurer, measureTextWidth } from './textLayout/measure';

export function createTextLayout(input: TextLayoutInput, measurer: TextLayoutMeasurer): TextLayoutResult {
  if (input.writingMode === 'vertical-rl') {
    return createVerticalTextLayout(input, measurer);
  }

  return createHorizontalTextLayout(input, measurer);
}
