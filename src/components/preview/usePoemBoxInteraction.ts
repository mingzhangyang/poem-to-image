import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import type { ElementSelectionContextValue } from '../../elementSelection';
import { useElementSize } from '../../hooks/useElementSize';
import {
  didTextBoxDimensionsChange, getKeyboardDragBounds, getPreviewDragBounds, getPreviewPositioningRect,
  isArrowDirection, measurePreviewElement, movePreviewPosition,
  nudgePreviewPosition, resizePreviewTextBox, resizePreviewTextBoxByKeyboard,
} from '../../positioningRect';
import type { FontWeight, PoemContentData, PoemLayerStyle, PositionedElement, TranslateFn, WritingMode } from '../../types';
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
  const poemLayout = usePoemPreviewLayout({
    poem, poemStyle, t, writingMode, fontFamily, fontSize, fontWeight,
    columnCount, columnGap, liveBoxWidth, liveBoxHeight, frameSize,
  });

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

  const handleResizePointerDown = (side: 'left' | 'right', event: ReactPointerEvent<HTMLDivElement>) => {
    const frameRect = poemFrameRef.current ? getPreviewPositioningRect(poemFrameRef.current) : null;
    const boxRect = poemBoxRef.current?.getBoundingClientRect();
    if (!frameRect || !boxRect || (event.pointerType === 'mouse' && event.button !== 0)) return;

    event.preventDefault();
    event.stopPropagation();
    select({ kind: 'poem', id: 'poem' });
    const startX = event.clientX;
    const startPosition = livePosition;
    const startBoxWidth = liveBoxWidth;
    const liveStateRef = { current: { ...startPosition, boxWidth: startBoxWidth } };
    isResizingRef.current = true;
    setIsResizing(true);
    beginPointerInteraction(event.pointerId, {
      onMove: (moveEvent) => {
        const { positionX, boxWidth } = resizePreviewTextBox(side, frameRect, boxRect, moveEvent.clientX - startX);
        liveStateRef.current = { ...startPosition, positionX, boxWidth };
        setLivePosition((current) => ({ ...current, positionX }));
        setLiveBoxWidth(boxWidth);
      },
      onCommit: () => {
        isResizingRef.current = false;
        setIsResizing(false);
        const poemRect = poemBoxRef.current?.getBoundingClientRect();
        onPoemPositionChange(poemRect
          ? { ...measurePreviewElement(frameRect, poemRect), boxWidth: liveStateRef.current.boxWidth }
          : { ...liveStateRef.current, exportLeft: undefined, exportTop: undefined });
      },
      onCancel: () => {
        isResizingRef.current = false;
        setIsResizing(false);
        setLivePosition(startPosition);
        setLiveBoxWidth(startBoxWidth);
      },
    });
  };

  const handleResizeDoubleClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    select({ kind: 'poem', id: 'poem' });
    setLiveBoxWidth(undefined);
    window.requestAnimationFrame(() => {
      const positioningRect = poemFrameRef.current ? getPreviewPositioningRect(poemFrameRef.current) : null;
      const poemRect = poemBoxRef.current?.getBoundingClientRect();

      if (!positioningRect || !poemRect) {
        onPoemPositionChange({ boxWidth: undefined });
        return;
      }

      onPoemPositionChange({
        ...measurePreviewElement(positioningRect, poemRect),
        boxWidth: undefined,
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
    poemBoxRef, frameSize, livePosition, poemLayout, isDragging, isResizing,
    handlePointerDown, handleResizePointerDown, handleResizeDoubleClick, handlePoemKeyboardMove,
  };
}
