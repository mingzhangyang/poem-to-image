import type { PreviewPositioningRect, RelativePosition } from './positioningRect';
import type { TextBoxBounds } from './textLayout';
import type { PositionedElement } from './types';

export type TextBoxResizeSide = 'left' | 'right' | 'top' | 'bottom';
export type TextBoxDimensions = Pick<PositionedElement, 'boxWidth' | 'boxHeight'>;
type Size = { width: number; height: number };
type LayoutForSize = (width: number | undefined, height: number | undefined) => Size;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Convert persisted percentages to the same unscaled pixels in preview and export. */
export function resolveTextBoxBounds(
  dimensions: TextBoxDimensions, frame: Size, defaultFullWidth = false,
): TextBoxBounds {
  const pixels = (percent: number | undefined, extent: number) =>
    percent !== undefined && Number.isFinite(percent)
      ? Math.max(1, extent * clamp(percent, 5, 100) / 100)
      : undefined;
  return {
    width: pixels(dimensions.boxWidth, frame.width) ?? (defaultFullWidth ? Math.max(1, frame.width) : undefined),
    height: pixels(dimensions.boxHeight, frame.height),
  };
}

export function isHorizontalResize(side: TextBoxResizeSide): boolean {
  return side === 'left' || side === 'right';
}

/**
 * The pointer moves in screen pixels; the layout is in unscaled pixels.
 * Resolve the requested size first, then anchor the opposite edge using the
 * REAL reflowed box, including overflow from indivisible text. This avoids
 * jumps when a vertical line becomes another column or a horizontal line wraps.
 */
export function resizeTextBoxFromPointer(
  side: TextBoxResizeSide,
  frame: PreviewPositioningRect,
  box: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>,
  delta: number,
  dimensions: TextBoxDimensions,
  position: RelativePosition,
  layoutFrame: Size,
  layoutForSize: LayoutForSize,
): RelativePosition & TextBoxDimensions {
  const horizontal = isHorizontalResize(side);
  const leading = side === 'left' || side === 'top';
  const direction = leading ? -1 : 1;
  const frameStart = horizontal ? frame.left : frame.top;
  const frameExtent = Math.max(1, horizontal ? frame.width : frame.height);
  const start = horizontal ? box.left : box.top;
  const end = horizontal ? box.right : box.bottom;
  const anchor = ((leading ? end : start) - frameStart) * 100 / frameExtent;
  const maxSize = clamp(leading ? anchor : 100 - anchor, 5, 100);
  const percent = clamp((end - start + direction * delta) * 100 / frameExtent, 5, maxSize);
  const next = horizontal ? { ...dimensions, boxWidth: percent } : { ...dimensions, boxHeight: percent };
  const layout = layoutForSize(next.boxWidth, next.boxHeight);
  const layoutExtent = Math.max(1, horizontal ? layoutFrame.width : layoutFrame.height);
  const actualPercent = (horizontal ? layout.width : layout.height) * 100 / layoutExtent;
  const center = clamp(anchor + direction * actualPercent / 2, 0, 100);
  // Keep the other axis inside the frame after reflow. If the actual box
  // exceeds that axis, center it (the same policy as ordinary dragging).
  const crossExtent = Math.max(1, horizontal ? layoutFrame.height : layoutFrame.width);
  const halfCross = Math.min(50, (horizontal ? layout.height : layout.width) * 50 / crossExtent);
  const crossCenter = clamp(horizontal ? position.positionY : position.positionX, halfCross, 100 - halfCross);
  return {
    ...next,
    positionX: horizontal ? center : crossCenter,
    positionY: horizontal ? crossCenter : center,
  };
}
