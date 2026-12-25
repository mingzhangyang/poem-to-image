import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import type { ElementSelectionContextValue } from '../../elementSelection';
import { useElementSize } from '../../hooks/useElementSize';
import {
  didTextBoxDimensionsChange, getKeyboardDragBounds, getPreviewDragBounds, getPreviewPositioningRect,
  isArrowDirection, measurePreviewElement, movePreviewPosition,
  nudgePreviewPosition, resizePreviewTextBoxByKeyboard,
} from '../../positioningRect';
import type { FontWeight, PoemContentData, PoemLayerStyle, PositionedElement, TranslateFn, WritingMode } from '../../types';
import { isHorizontalResize, resizeTextBoxFromPointer, type TextBoxResizeSide } from '../../textBoxGeometry';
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
}

/** One owner for drag/resize state, keyboard geometry and the shared pointer registry. */
export function usePoemBoxInteraction({
  poemFrameRef, poemPosition, onPoemPositionChange, onInteractionStart, onInteractionEnd, select,
  poem, poemStyle, t, writingMode, fontFamily, fontSize, fontWeight, columnCount, columnGap,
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
  const frameSize = useElementSize(poemFrameRef);
  const { poemLayout, layoutForSize, pending: layoutPending } = usePoemPreviewLayout({
    poem, poemStyle, t, writingMode, fontFamily, fontSize, fontWeight,
    columnCount, columnGap, liveBoxWidth, liveBoxHeight, frameSize,
  });

  // A drag records DOM-measured top-left anchors. Any later reflow that changes
  // the text box dimensions makes those anchors stale, even when the selected
  // weight was already loaded and the font-readiness revision stays unchanged.
  // While 章法 loads its data the box is provisional; its first real size is
  // the one the saved anchors were measured with.
  const previousTextBoxLayoutRef = useRef(layoutPending ? null : {
    width: poemLayout.width,
    height: poemLayout.height,
  });
  useEffect(() => {
    if (isResizingRef.current || layoutPending) return;
    const previous = previousTextBoxLayoutRef.current;
    const current = {
      width: poemLayout.width,
      height: poemLayout.height,
    };
    previousTextBoxLayoutRef.current = current;

    if (
      previous && didTextBoxDimensionsChange(previous, current)
      && (poemPosition.exportLeft !== undefined || poemPosition.exportTop !== undefined)
    ) {
      // Canvas derives its origin from the unchanged percentage center and the
      // latest layout dimensions instead of the old DOM top-left measurement.
      onPoemPositionChange({ exportLeft: undefined, exportTop: undefined });
    }
  }, [layoutPending, poemLayout.width, poemLayout.height, poemPosition.exportLeft, poemPosition.exportTop, onPoemPositionChange]);

  useEffect(() => {
    if (!isDraggingRef.current && !isResizingRef.current) {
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
          ? { ...measurePreviewElement(frameRect, poemRect), boxWidth: liveBoxWidth, boxHeight: liveBoxHeight }
          : { ...livePositionRef.current, exportLeft: undefined, exportTop: undefined });
      },
      onCancel: () => {
        isDraggingRef.current = false;
        setIsDragging(false);
        setLivePosition(startPosition);
      },
    });
  };

  const handleResizePointerDown = (side: TextBoxResizeSide, event: ReactPointerEvent<HTMLDivElement>) => {
    const frameRect = poemFrameRef.current ? getPreviewPositioningRect(poemFrameRef.current) : null;
    const boxRect = poemBoxRef.current?.getBoundingClientRect();
    if (!frameRect || !boxRect || !frameSize.width || !frameSize.height || (event.pointerType === 'mouse' && event.button !== 0)) return;

    event.preventDefault();
    event.stopPropagation();
    select({ kind: 'poem', id: 'poem' });
    const start = isHorizontalResize(side) ? event.clientX : event.clientY;
    const startPosition = livePosition;
    const startDimensions = { boxWidth: liveBoxWidth, boxHeight: liveBoxHeight };
    const liveStateRef: { current: PositionedElement | null } = { current: null };
    isResizingRef.current = true;
    setIsResizing(true);
    beginPointerInteraction(event.pointerId, {
      onMove: (moveEvent) => {
        const coordinate = isHorizontalResize(side) ? moveEvent.clientX : moveEvent.clientY;
        const next = resizeTextBoxFromPointer(side, frameRect, boxRect, coordinate - start,
          startDimensions, startPosition, frameSize, layoutForSize);
        liveStateRef.current = next;
        setLivePosition(next);
        setLiveBoxWidth(next.boxWidth);
        setLiveBoxHeight(next.boxHeight);
      },
      onCommit: () => {
        isResizingRef.current = false;
        setIsResizing(false);
        if (liveStateRef.current) {
          onPoemPositionChange({ ...liveStateRef.current, exportLeft: undefined, exportTop: undefined });
        }
      },
      onCancel: () => {
        isResizingRef.current = false;
        setIsResizing(false);
        setLivePosition(startPosition);
        setLiveBoxWidth(startDimensions.boxWidth);
        setLiveBoxHeight(startDimensions.boxHeight);
      },
    });
  };

  const handleResizeDoubleClick = (side: TextBoxResizeSide, event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    select({ kind: 'poem', id: 'poem' });
    const horizontal = isHorizontalResize(side);
    if (horizontal) setLiveBoxWidth(undefined);
    else setLiveBoxHeight(undefined);
    onPoemPositionChange({
      ...(horizontal ? { boxWidth: undefined } : { boxHeight: undefined }),
      exportLeft: undefined, exportTop: undefined,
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

    if (event.altKey) {
      const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
      // Use matching visual measurements, or matching unscaled layout measurements.
      const size = resizePreviewTextBoxByKeyboard(
        horizontal ? liveBoxWidth : liveBoxHeight,
        boxRect && frameRect ? (horizontal ? boxRect.width : boxRect.height) : (horizontal ? poemLayout.width : poemLayout.height),
        boxRect && frameRect ? (horizontal ? frameRect.width : frameRect.height) : (horizontal ? frameSize.width : frameSize.height),
        key,
      );
      const dimensions = horizontal ? { boxWidth: size, boxHeight: liveBoxHeight } : { boxWidth: liveBoxWidth, boxHeight: size };
      setLiveBoxWidth(dimensions.boxWidth);
      setLiveBoxHeight(dimensions.boxHeight);
      onPoemPositionChange({ ...livePosition, ...dimensions, exportLeft: undefined, exportTop: undefined });
      return;
    }

    const nextPosition = nudgePreviewPosition(livePosition, key, event.shiftKey, bounds);

    setLivePosition(nextPosition);
    onPoemPositionChange({ ...nextPosition, boxWidth: liveBoxWidth, boxHeight: liveBoxHeight, exportLeft: undefined, exportTop: undefined });
  };

  return {
    poemBoxRef, frameSize, livePosition, poemLayout, isDragging, isResizing,
    handlePointerDown, handleResizePointerDown, handleResizeDoubleClick, handlePoemKeyboardMove,
  };
}
