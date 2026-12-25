// Shared layout entry point for DOM preview, canvas export and consumers.
import type { TextBoxBounds, TextLayoutInput, TextLayoutMeasurer, TextLayoutResult } from './textLayout/contracts';
import { createHorizontalTextLayout } from './textLayout/horizontal';
import { createVerticalTextLayout } from './textLayout/vertical';

export type {
  MeasuredText, TextLayoutMeasurer, TextLayoutInput, HorizontalTextLayoutItem,
  VerticalTextLayoutItem, TextLayoutItem, TextLayoutResult, TextBoxBounds,
  ComposeTextInput, TextComposer,
} from './textLayout/contracts';
export { createCanvasTextMeasurer, measureTextWidth } from './textLayout/measure';

export function createTextLayout(input: TextLayoutInput, measurer: TextLayoutMeasurer): TextLayoutResult {
  if (input.writingMode === 'vertical-rl') {
    return createVerticalTextLayout(input, measurer);
  }

  return createHorizontalTextLayout(input, measurer);
}

/** The inline axis wraps; the other axis reserves space without scaling text. */
export function createTextBoxLayout(
  input: TextLayoutInput, measurer: TextLayoutMeasurer, bounds: TextBoxBounds,
): TextLayoutResult {
  const vertical = input.writingMode === 'vertical-rl';
  const layout = createTextLayout({
    ...input,
    wrapWidth: vertical ? undefined : bounds.width,
    wrapHeight: vertical ? bounds.height : undefined,
  }, measurer);
  const width = Math.max(layout.width, bounds.width ?? 0);
  const height = Math.max(layout.height, bounds.height ?? 0);
  const offsetX = vertical ? width - layout.width : 0;
  return {
    ...layout, width, height,
    items: offsetX ? layout.items.map(item => ({ ...item, x: item.x + offsetX })) : layout.items,
  };
}
