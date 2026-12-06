import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import type { ElementSelectionContextValue } from '../../elementSelection';
import { useElementSize } from '../../hooks/useElementSize';
import {
  didTextBoxDimensionsChange, getKeyboardDragBounds, getPreviewDragBounds, getPreviewPositioningRect,
  isArrowDirection, measurePreviewElement, movePreviewPosition,
  nudgePreviewPosition, resizePreviewTextBox, resizePreviewTextBoxByKeyboard,
  resizePreviewTextBoxHeight, resizePreviewTextBoxHeightByKeyboard,
} from '../../positioningRect';
import type { FontWeight, PoemContentData, PoemLayerStyle, PositionedElement, TranslateFn, WritingMode } from '../../types';
import { getBoxResizeHandleReach, type BoxResizeSide } from './BoxResizeHandle';
import { usePreviewPointerInteraction } from './previewInteraction';
import { usePoemPreviewLayout } from './usePoemPreviewLayout';

interface PoemBoxOptions {
  poemFrameRef: RefObject<HTMLDivElement | null>;
  poemPosition: PositionedElement;
  onPoemPositionChange: (updates: Partial<PositionedElement>) => void;
  onInteractionStart: () => void;
  onInteractionEnd: () => void;
  select: ElementSelectionContextValue['select'];
  poem: PoemContentData;
  poemStyle: PoemLayerStyle;
  t: TranslateFn;
  writingMode: WritingMode;
  fontFamily: string;
  fontSize: number;
  fontWeight: FontWeight;
  columnCount: number;
  columnGap: number;
  /** Canvas-to-screen scale (CanvasViewport's effectiveScale). */
  scale: number;
}

type BoxEdges = Record<BoxResizeSide, number>;
const NO_OVERFLOW: BoxEdges = { top: 0, bottom: 0, left: 0, right: 0 };

/** One owner for drag/resize state, keyboard geometry and the shared pointer registry. */
export function usePoemBoxInteraction({
  poemFrameRef, poemPosition, onPoemPositionChange, onInteractionStart, onInteractionEnd, select,
  poem, poemStyle, t, writingMode, fontFamily, fontSize, fontWeight, columnCount, columnGap, scale,
}: PoemBoxOptions) {
  const poemBoxRef = useRef<HTMLDivElement>(null);
  const beginPointerInteraction = usePreviewPointerInteraction(onInteractionStart, onInteractionEnd);
  const [livePosition, setLivePosition] = useState(poemPosition);
  const isDraggingRef = useRef(false);
  const isResizingRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [liveBoxWidth, setLiveBoxWidth] = useState<number | undefined>(poemPosition.boxWidth);
  const [liveBoxHeight, setLiveBoxHeight] = useState<number | undefined>(poemPosition.boxHeight);
  // While a vertical edge is dragged, the opposite edge stays put: the box
  // centre follows the reflowed height, which snaps to whole characters.
  const [heightAnchor, setHeightAnchor] = useState<{ edge: 'top' | 'bottom'; percent: number } | null>(null);
  const frameSize = useElementSize(poemFrameRef);
  const poemLayout = usePoemPreviewLayout({
    poem, poemStyle, t, writingMode, fontFamily, fontSize, fontWeight,
    columnCount, columnGap, liveBoxWidth, liveBoxHeight, frameSize,
  });
  const isVertical = writingMode === 'vertical-rl';
  const displayPosition = heightAnchor && frameSize.height > 0
    ? {
      ...livePosition,
      positionY: heightAnchor.edge === 'top'
        ? heightAnchor.percent + (poemLayout.height / frameSize.height) * 50
        : heightAnchor.percent - (poemLayout.height / frameSize.height) * 50,
    }
    : livePosition;
  // Signed distance of each box edge beyond the artwork canvas, in canvas px
  // (negative = inside). The canvas clips its content, so handles near or
  // past its edge move inward to stay reachable, and an edge drag starts
  // from the visible edge.
  const [canvasOverflow, setCanvasOverflow] = useState<BoxEdges>(NO_OVERFLOW);
  useLayoutEffect(() => {
    const box = poemBoxRef.current;
    const canvas = box?.closest<HTMLElement>('[data-artwork-canvas]');
    if (!box || !canvas || canvas.offsetHeight <= 0) return;
    const boxRect = box.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    // Ratios from one snapshot stay correct during zoom transitions.
    const screenScale = canvasRect.height / canvas.offsetHeight || 1;
    const next: BoxEdges = {
      top: (canvasRect.top - boxRect.top) / screenScale,
      bottom: (boxRect.bottom - canvasRect.bottom) / screenScale,
      left: (canvasRect.left - boxRect.left) / screenScale,
      right: (boxRect.right - canvasRect.right) / screenScale,
    };
    setCanvasOverflow((current) => ((Object.keys(next) as BoxResizeSide[])
      .every((side) => Math.abs(current[side] - next[side]) < 0.5) ? current : next));
  }, [displayPosition.positionX, displayPosition.positionY, poemLayout.width, poemLayout.height]);
  const reach = getBoxResizeHandleReach(scale);
  const handleInsets: BoxEdges = {
    top: Math.max(0, canvasOverflow.top + reach),
    bottom: Math.max(0, canvasOverflow.bottom + reach),
    left: Math.max(0, canvasOverflow.left + reach),
    right: Math.max(0, canvasOverflow.right + reach),
  };
  /** About two body characters, in unscaled canvas px. */
  const minColumnHeight = () => {
    const body = poemLayout.sections.find((section) => section.key === 'body');
    return 2 * (body ? body.fontSize * Math.max(0.5, body.lineHeight) : fontSize);
  };

  // A drag records DOM-measured top-left anchors. Any later reflow that changes
  // the text box dimensions makes those anchors stale, even when the selected
  // weight was already loaded and the font-readiness revision stays unchanged.
  const previousTextBoxLayoutRef = useRef({
    width: poemLayout.width,
    height: poemLayout.height,
  });
  useEffect(() => {
    const previous = previousTextBoxLayoutRef.current;
    const current = {
      width: poemLayout.width,
      height: poemLayout.height,
    };
    previousTextBoxLayoutRef.current = current;

    if (
      didTextBoxDimensionsChange(previous, current)
      && (poemPosition.exportLeft !== undefined || poemPosition.exportTop !== undefined)
    ) {
      // Canvas derives its origin from the unchanged percentage center and the
      // latest layout dimensions instead of the old DOM top-left measurement.
      onPoemPositionChange({ exportLeft: undefined, exportTop: undefined });
    }
  }, [poemLayout.width, poemLayout.height, poemPosition.exportLeft, poemPosition.exportTop, onPoemPositionChange]);

  useEffect(() => {
    if (!isDraggingRef.current) {
      setLivePosition(poemPosition);
    }
    if (!isResizingRef.current) {
      setLiveBoxWidth(poemPosition.boxWidth);
      setLiveBoxHeight(poemPosition.boxHeight);
    }
  }, [poemPosition]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const frameRect = poemFrameRef.current ? getPreviewPositioningRect(poemFrameRef.current) : null;
    const boxRect = poemBoxRef.current?.getBoundingClientRect();
    if (!frameRect || !boxRect || (event.pointerType === 'mouse' && event.button !== 0)) return;

    event.preventDefault();
    event.stopPropagation();
    select({ kind: 'poem', id: 'poem' });
    const startPosition = livePosition;
    const startX = event.clientX;
    const startY = event.clientY;
    const livePositionRef = { current: startPosition };
    const bounds = getPreviewDragBounds(frameRect, boxRect);
    isDraggingRef.current = true;
    setIsDragging(true);
    beginPointerInteraction(event.pointerId, {
      onMove: (moveEvent) => {
        const nextPosition = movePreviewPosition(startPosition, {
          x: moveEvent.clientX - startX, y: moveEvent.clientY - startY,
        }, frameRect, bounds);
        livePositionRef.current = nextPosition;
        setLivePosition(nextPosition);
      },
      onCommit: () => {
        isDraggingRef.current = false;
        setIsDragging(false);
        const poemRect = poemBoxRef.current?.getBoundingClientRect();
        onPoemPositionChange(poemRect
          ? { ...measurePreviewElement(frameRect, poemRect), boxWidth: liveBoxWidth }
          : { ...livePositionRef.current, exportLeft: undefined, exportTop: undefined });
      },
      onCancel: () => {
        isDraggingRef.current = false;
        setIsDragging(false);
        setLivePosition(startPosition);
      },
    });
  };

  const handleResizePointerDown = (side: BoxResizeSide, event: ReactPointerEvent<HTMLDivElement>) => {
    const frameRect = poemFrameRef.current ? getPreviewPositioningRect(poemFrameRef.current) : null;
    const boxRect = poemBoxRef.current?.getBoundingClientRect();
    if (!frameRect || !boxRect || (event.pointerType === 'mouse' && event.button !== 0)) return;

    event.preventDefault();
    event.stopPropagation();
    select({ kind: 'poem', id: 'poem' });
    const startX = event.clientX;
    const startY = event.clientY;
    const startPosition = livePosition;
    const startBoxWidth = liveBoxWidth;
    const startBoxHeight = liveBoxHeight;
    const liveStateRef = { current: { ...startPosition, boxWidth: startBoxWidth, boxHeight: startBoxHeight } };
    const heightSide = side === 'top' || side === 'bottom' ? side : null;
    // Screen px per canvas px, for the minimum height.
    const screenScale = frameSize.height > 0 ? frameRect.height / frameSize.height : 1;
    const minHeight = minColumnHeight() * screenScale;
    // Start a clipped edge from where it becomes visible; elsewhere this is
    // the measured edge, so a legacy box converts without a jump.
    const visibleBoxRect = {
      left: boxRect.left + Math.max(0, canvasOverflow.left) * screenScale,
      right: boxRect.right - Math.max(0, canvasOverflow.right) * screenScale,
      top: boxRect.top + Math.max(0, canvasOverflow.top) * screenScale,
      bottom: boxRect.bottom - Math.max(0, canvasOverflow.bottom) * screenScale,
    };
    if (heightSide) {
      // The first drag on a legacy box starts from its measured column length.
      const fixedEdge = heightSide === 'bottom' ? 'top' : 'bottom';
      const edgeY = fixedEdge === 'top' ? boxRect.top : boxRect.bottom;
      setHeightAnchor({ edge: fixedEdge, percent: ((edgeY - frameRect.top) / frameRect.height) * 100 });
    }
    isResizingRef.current = true;
    setIsResizing(true);
    const finish = () => {
      isResizingRef.current = false;
      setIsResizing(false);
      setHeightAnchor(null);
    };
    beginPointerInteraction(event.pointerId, {
      onMove: (moveEvent) => {
        if (heightSide) {
          const { positionY, boxHeight } = resizePreviewTextBoxHeight(
            heightSide, frameRect, visibleBoxRect, moveEvent.clientY - startY, minHeight,
          );
          liveStateRef.current = { ...startPosition, positionY, boxWidth: undefined, boxHeight };
          setLiveBoxHeight(boxHeight);
          return;
        }
        const { positionX, boxWidth } = resizePreviewTextBox(side as 'left' | 'right', frameRect, visibleBoxRect, moveEvent.clientX - startX);
        liveStateRef.current = { ...startPosition, positionX, boxWidth, boxHeight: startBoxHeight };
        setLivePosition((current) => ({ ...current, positionX }));
        setLiveBoxWidth(boxWidth);
      },
      onCommit: () => {
        finish();
        const poemRect = poemBoxRef.current?.getBoundingClientRect();
        const sizeUpdate = heightSide
          // Height replaces the legacy width rule for this vertical box.
          ? { boxHeight: liveStateRef.current.boxHeight, boxWidth: undefined }
          : { boxWidth: liveStateRef.current.boxWidth };
        if (poemRect) {
          const measured = measurePreviewElement(frameRect, poemRect);
          setLivePosition((current) => ({ ...current, positionX: measured.positionX, positionY: measured.positionY }));
          onPoemPositionChange({ ...measured, ...sizeUpdate });
        } else {
          onPoemPositionChange({ ...liveStateRef.current, ...sizeUpdate, exportLeft: undefined, exportTop: undefined });
        }
      },
      onCancel: () => {
        finish();
        setLivePosition(startPosition);
        setLiveBoxWidth(startBoxWidth);
        setLiveBoxHeight(startBoxHeight);
      },
    });
  };

  const handleResizeDoubleClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    select({ kind: 'poem', id: 'poem' });
    // Back to automatic layout: a vertical box drops both its height limit
    // and any legacy width; a horizontal box drops its width only.
    const reset: Partial<PositionedElement> = isVertical
      ? { boxWidth: undefined, boxHeight: undefined }
      : { boxWidth: undefined };
    setLiveBoxWidth(undefined);
    if (isVertical) setLiveBoxHeight(undefined);
    window.requestAnimationFrame(() => {
      const positioningRect = poemFrameRef.current ? getPreviewPositioningRect(poemFrameRef.current) : null;
      const poemRect = poemBoxRef.current?.getBoundingClientRect();

      if (!positioningRect || !poemRect) {
        onPoemPositionChange(reset);
        return;
      }

      onPoemPositionChange({
        ...measurePreviewElement(positioningRect, poemRect),
        ...reset,
      });
    });
  };

  const handlePoemKeyboardMove = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const key = event.key;
    if (!isArrowDirection(key)) return;
    event.preventDefault();
    event.stopPropagation();
    select({ kind: 'poem', id: 'poem' });

    const frameRect = poemFrameRef.current ? getPreviewPositioningRect(poemFrameRef.current) : null;
    const boxRect = poemBoxRef.current?.getBoundingClientRect();
    const bounds = getKeyboardDragBounds(frameRect, boxRect);

    if (event.altKey && isVertical && (key === 'ArrowUp' || key === 'ArrowDown')) {
      // Same coordinate-space rule as the width keys below.
      const measuredFrameHeight = boxRect && frameRect ? frameRect.height : frameSize.height;
      const scale = boxRect && frameRect && frameSize.height > 0 ? frameRect.height / frameSize.height : 1;
      const nextHeight = resizePreviewTextBoxHeightByKeyboard(
        liveBoxHeight,
        boxRect && frameRect ? boxRect.height : poemLayout.height,
        measuredFrameHeight,
        key,
        measuredFrameHeight ? ((minColumnHeight() * scale) / measuredFrameHeight) * 100 : 1,
      );
      setLiveBoxHeight(nextHeight);
      setLiveBoxWidth(undefined);
      onPoemPositionChange({
        ...livePosition, boxHeight: nextHeight, boxWidth: undefined, exportLeft: undefined, exportTop: undefined,
      });
      return;
    }

    // Vertical boxes size by height only; Alt+Left/Right does nothing there.
    if (event.altKey && isVertical && (key === 'ArrowLeft' || key === 'ArrowRight')) return;

    if (event.altKey && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      // Both measurements must be in the same coordinate system. DOM rects
      // are already scaled by preview zoom; computed poemLayout.width is not.
      // If either DOM rect is missing, use unscaled layout dimensions for both.
      const nextWidth = resizePreviewTextBoxByKeyboard(
        liveBoxWidth,
        boxRect && frameRect ? boxRect.width : poemLayout.width,
        boxRect && frameRect ? frameRect.width : frameSize.width,
        key,
      );
      setLiveBoxWidth(nextWidth);
      onPoemPositionChange({ ...livePosition, boxWidth: nextWidth, exportLeft: undefined, exportTop: undefined });
      return;
    }

    const nextPosition = nudgePreviewPosition(livePosition, key, event.shiftKey, bounds);

    setLivePosition(nextPosition);
    onPoemPositionChange({ ...nextPosition, boxWidth: liveBoxWidth, exportLeft: undefined, exportTop: undefined });
  };

  return {
    poemBoxRef, frameSize, livePosition: displayPosition, poemLayout, isDragging, isResizing, isVertical, handleInsets,
    handlePointerDown, handleResizePointerDown, handleResizeDoubleClick, handlePoemKeyboardMove,
  };
}
