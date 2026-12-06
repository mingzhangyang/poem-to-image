import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';

export type BoxResizeSide = 'left' | 'right' | 'top' | 'bottom';

/** Screen-pixel sizes; divided by the canvas scale so zoom never shrinks them. */
const BAR_LENGTH = 24;
const BAR_THICKNESS = 6;
const HIT_SIZE = 32;
/** How far the hit area reaches inside the selection outline, in screen px. */
const HIT_INSET = 8;
/** The selection outline sits this far outside the text box, in canvas px. */
const OUTLINE_GAP = 8;

const unitFor = (scale: number) => 1 / (Number.isFinite(scale) && scale > 0 ? scale : 1);

/** How far a handle's touch area extends beyond the text box edge, in canvas px. */
export function getBoxResizeHandleReach(scale: number): number {
  return OUTLINE_GAP + (HIT_SIZE - HIT_INSET) * unitFor(scale);
}

interface BoxResizeHandleProps {
  side: BoxResizeSide;
  /** Canvas-to-screen scale of the preview (CanvasViewport's effectiveScale). */
  scale: number;
  /** Canvas px to move the handle towards the box, e.g. to stay inside a clipping canvas. */
  inset?: number;
  onPointerDown: (side: BoxResizeSide, event: ReactPointerEvent<HTMLDivElement>) => void;
  onDoubleClick: (event: ReactMouseEvent) => void;
}

/**
 * Edge handle for a text box, placed on the selection outline. Its visible
 * bar (24×6) and touch area (32×32) keep the same screen size at any canvas
 * scale. The touch area lies mostly outside the outline, so it never covers
 * the box's own drag area.
 */
export function BoxResizeHandle({ side, scale, inset = 0, onPointerDown, onDoubleClick }: BoxResizeHandleProps) {
  const unit = unitFor(scale);
  const vertical = side === 'top' || side === 'bottom';
  const hit = HIT_SIZE * unit;
  // Centre of the touch area, measured outward from the outline edge.
  const outward = (HIT_SIZE / 2 - HIT_INSET) * unit;
  const edgeOffset = `${Math.max(0, inset) - outward}px`;
  const placement = vertical
    ? { left: '50%', [side]: edgeOffset, transform: `translate(-50%, ${side === 'top' ? '-50%' : '50%'})` }
    : { top: '50%', [side]: edgeOffset, transform: `translate(${side === 'left' ? '-50%' : '50%'}, -50%)` };
  // Keep the bar centred on the outline: offset it back towards the box.
  const barOffset = outward;
  return (
    <div
      data-resize-handle={side}
      className="pointer-events-auto absolute touch-none"
      style={{
        ...placement,
        width: `${hit}px`,
        height: `${hit}px`,
        cursor: vertical ? 'ns-resize' : 'ew-resize',
      }}
      onPointerDown={(event) => onPointerDown(side, event)}
      onDoubleClick={onDoubleClick}
    >
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: `${(vertical ? BAR_LENGTH : BAR_THICKNESS) * unit}px`,
          height: `${(vertical ? BAR_THICKNESS : BAR_LENGTH) * unit}px`,
          transform: `translate(calc(-50% + ${side === 'left' ? barOffset : side === 'right' ? -barOffset : 0}px), calc(-50% + ${side === 'top' ? barOffset : side === 'bottom' ? -barOffset : 0}px))`,
          borderRadius: `${(BAR_THICKNESS / 2) * unit}px`,
          background: 'rgba(255,255,255,0.9)',
          boxShadow: `0 0 0 ${unit}px rgba(0,0,0,0.5)`,
        }}
      />
    </div>
  );
}
