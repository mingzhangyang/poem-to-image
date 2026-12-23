import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  FC,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from 'react';
import { useElementSize } from '../../hooks/useElementSize';
import { useFontLayoutRevision } from '../../hooks/useFontLayoutRevision';
import {
  getKeyboardDragBounds, getPreviewDragBounds, getPreviewPositioningRect,
  isArrowDirection, measurePreviewElement, movePreviewPosition,
  nudgePreviewPosition, resizePreviewTextBoxByKeyboard,
} from '../../positioningRect';
import { createCanvasTextMeasurer, createTextBoxLayout } from '../../textLayout';
import { isHorizontalResize, resizeTextBoxFromPointer, resolveTextBoxBounds, type TextBoxDimensions, type TextBoxResizeSide } from '../../textBoxGeometry';
import { resolveCustomTextSpacing } from '../../typographySpacing';
import type { CustomText } from '../../types';
import { TextLayoutBlock } from './TextLayoutBlock';
import { TextBoxResizeHandles } from './TextBoxResizeHandles';
import { usePreviewPointerInteraction } from './previewInteraction';

interface CustomTextItemsProps {
  ariaLabel: string;
  frameRef: RefObject<HTMLDivElement | null>;
  frameWidth: number;
  customTexts: CustomText[];
  activeCustomTextId: string | null;
  fontFamily: string;
  lineHeight: number;
  letterSpacing: number;
  sharedTextShadow: string;
  effectiveScale: number;
  onCustomTextSelect: (id: string | null) => void;
  onCustomTextChange: (id: string, updates: Partial<CustomText>) => void;
  onInteractionStart: () => void;
  onInteractionEnd: () => void;
}

interface DraggableCustomTextItemProps {
  ariaLabel: string;
  frameRef: RefObject<HTMLDivElement | null>;
  frameWidth: number;
  frameHeight: number;
  customText: CustomText;
  isSelected: boolean;
  fontFamily: string;
  lineHeight: number;
  letterSpacing: number;
  sharedTextShadow: string;
  effectiveScale: number;
  onCustomTextSelect: (id: string | null) => void;
  onCustomTextChange: (id: string, updates: Partial<CustomText>) => void;
  onInteractionStart: () => void;
  onInteractionEnd: () => void;
}

const DraggableCustomTextItem: FC<DraggableCustomTextItemProps> = ({
  ariaLabel,
  frameRef,
  frameWidth,
  frameHeight,
  customText,
  isSelected,
  fontFamily,
  lineHeight,
  letterSpacing,
  sharedTextShadow,
  effectiveScale,
  onCustomTextSelect,
  onCustomTextChange,
  onInteractionStart,
  onInteractionEnd,
}) => {
  const textBoxRef = useRef<HTMLDivElement>(null);
  const beginPointerInteraction = usePreviewPointerInteraction(onInteractionStart, onInteractionEnd);
  const [livePosition, setLivePosition] = useState({ positionX: customText.positionX, positionY: customText.positionY });
  const [liveBoxWidth, setLiveBoxWidth] = useState<number | undefined>(customText.boxWidth);
  const [liveBoxHeight, setLiveBoxHeight] = useState<number | undefined>(customText.boxHeight);
  const isDraggingRef = useRef(false);
  const isResizingRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const effectiveFont = customText.fontFamily || fontFamily;
  const fontRevision = useFontLayoutRevision(effectiveFont, customText.text);
  const spacing = resolveCustomTextSpacing(customText, { lineHeight, letterSpacing });
  const { lineHeight: effectiveLineHeight, letterSpacing: effectiveLetterSpacing, verticalCharacterGap, columnGap } = spacing;
  const layoutForSize = useCallback((boxWidth: number | undefined, boxHeight: number | undefined) => createTextBoxLayout(
    {
      text: customText.text || ' ',
      writingMode: customText.writingMode,
      fontSize: customText.fontSize,
      lineHeight: effectiveLineHeight,
      letterSpacing: effectiveLetterSpacing,
      verticalCharacterGap,
      columns: 1,
      columnGap,
      textAlign: 'left',
    },
    createCanvasTextMeasurer(effectiveFont, customText.fontSize),
    resolveTextBoxBounds({ boxWidth, boxHeight }, { width: frameWidth, height: frameHeight }),
  ), [
    customText.text, customText.writingMode, customText.fontSize,
    effectiveLineHeight, effectiveLetterSpacing, verticalCharacterGap, columnGap, frameWidth, frameHeight, effectiveFont,
  ]);
  const textLayout = useMemo(() => layoutForSize(liveBoxWidth, liveBoxHeight),
    [layoutForSize, liveBoxWidth, liveBoxHeight, fontRevision]);

  useEffect(() => {
    if (!isDraggingRef.current && !isResizingRef.current) {
      setLivePosition({ positionX: customText.positionX, positionY: customText.positionY });
    }
  }, [customText.positionX, customText.positionY]);

  useEffect(() => {
    if (!isResizingRef.current) {
      setLiveBoxWidth(customText.boxWidth);
      setLiveBoxHeight(customText.boxHeight);
    }
  }, [customText.boxWidth, customText.boxHeight]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const frameRect = frameRef.current ? getPreviewPositioningRect(frameRef.current) : null;
    const boxRect = textBoxRef.current?.getBoundingClientRect();
    if (!frameRect || !boxRect || (event.pointerType === 'mouse' && event.button !== 0)) return;

    event.preventDefault();
    event.stopPropagation();
    onCustomTextSelect(customText.id);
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
        const textRect = textBoxRef.current?.getBoundingClientRect();
        onCustomTextChange(customText.id, textRect
          ? { ...measurePreviewElement(frameRect, textRect), boxWidth: liveBoxWidth, boxHeight: liveBoxHeight }
          : livePositionRef.current);
      },
      onCancel: () => {
        isDraggingRef.current = false;
        setIsDragging(false);
        setLivePosition(startPosition);
      },
    });
  };

  const handleResizePointerDown = (side: TextBoxResizeSide, event: ReactPointerEvent<HTMLDivElement>) => {
    const frameRect = frameRef.current ? getPreviewPositioningRect(frameRef.current) : null;
    const boxRect = textBoxRef.current?.getBoundingClientRect();
    if (!frameRect || !boxRect || !frameWidth || !frameHeight || (event.pointerType === 'mouse' && event.button !== 0)) return;

    event.preventDefault();
    event.stopPropagation();
    onCustomTextSelect(customText.id);
    const start = isHorizontalResize(side) ? event.clientX : event.clientY;
    const startPosition = livePosition;
    const startDimensions = { boxWidth: liveBoxWidth, boxHeight: liveBoxHeight };
    const liveStateRef: { current: (typeof livePosition & TextBoxDimensions) | null } = { current: null };
    isResizingRef.current = true;
    setIsResizing(true);
    beginPointerInteraction(event.pointerId, {
      onMove: (moveEvent) => {
        const coordinate = isHorizontalResize(side) ? moveEvent.clientX : moveEvent.clientY;
        const next = resizeTextBoxFromPointer(side, frameRect, boxRect, coordinate - start,
          startDimensions, startPosition, { width: frameWidth, height: frameHeight }, layoutForSize);
        liveStateRef.current = next;
        setLivePosition(next);
        setLiveBoxWidth(next.boxWidth);
        setLiveBoxHeight(next.boxHeight);
      },
      onCommit: () => {
        isResizingRef.current = false;
        setIsResizing(false);
        if (liveStateRef.current) {
          onCustomTextChange(customText.id, { ...liveStateRef.current, exportLeft: undefined, exportTop: undefined });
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
    onCustomTextSelect(customText.id);
    const horizontal = isHorizontalResize(side);
    if (horizontal) setLiveBoxWidth(undefined);
    else setLiveBoxHeight(undefined);
    onCustomTextChange(customText.id, {
      ...(horizontal ? { boxWidth: undefined } : { boxHeight: undefined }),
      exportLeft: undefined, exportTop: undefined,
    });
  };

  const handleKeyboardMove = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const key = event.key;
    if (!isArrowDirection(key)) return;
    event.preventDefault();
    event.stopPropagation();
    onCustomTextSelect(customText.id);

    const frameRect = frameRef.current ? getPreviewPositioningRect(frameRef.current) : null;
    const boxRect = textBoxRef.current?.getBoundingClientRect();
    const bounds = getKeyboardDragBounds(frameRect, boxRect);

    if (event.altKey) {
      const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
      const size = resizePreviewTextBoxByKeyboard(
        horizontal ? liveBoxWidth : liveBoxHeight,
        boxRect && frameRect ? (horizontal ? boxRect.width : boxRect.height) : (horizontal ? textLayout.width : textLayout.height),
        boxRect && frameRect ? (horizontal ? frameRect.width : frameRect.height) : (horizontal ? frameWidth : frameHeight),
        key,
      );
      const dimensions = horizontal ? { boxWidth: size, boxHeight: liveBoxHeight } : { boxWidth: liveBoxWidth, boxHeight: size };
      setLiveBoxWidth(dimensions.boxWidth);
      setLiveBoxHeight(dimensions.boxHeight);
      onCustomTextChange(customText.id, { ...livePosition, ...dimensions, exportLeft: undefined, exportTop: undefined });
      return;
    }

    const nextPosition = nudgePreviewPosition(livePosition, key, event.shiftKey, bounds);

    setLivePosition(nextPosition);
    onCustomTextChange(customText.id, { ...nextPosition, boxWidth: liveBoxWidth, boxHeight: liveBoxHeight });
  };

  return (
    <div
      ref={textBoxRef}
      className="absolute pointer-events-none"
      style={{
        left: `${livePosition.positionX}%`,
        top: `${livePosition.positionY}%`,
        transform: 'translate(-50%, -50%)',
        width: `${textLayout.width}px`,
        height: `${textLayout.height}px`,
        zIndex: (customText.zIndex ?? 0) + 20,
      }}
    >
      <div
        onPointerDown={handlePointerDown}
        onKeyDown={handleKeyboardMove}
        onFocus={() => onCustomTextSelect(customText.id)}
        tabIndex={0}
        aria-label={ariaLabel}
        className="pointer-events-auto relative cursor-move touch-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--app-focus-color) focus-visible:ring-2 focus-visible:ring-[rgba(12,114,107,0.45)]"
      >
        {(isSelected || isDragging || isResizing) ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute"
            style={{
              top: '-8px',
              left: '-8px',
              right: '-8px',
              bottom: '-8px',
              border: (isDragging || isResizing)
                ? '1.5px solid rgba(255,255,255,0.95)'
                : '1.5px dashed rgba(255,255,255,0.75)',
              borderRadius: '3px',
              boxShadow: (isDragging || isResizing)
                ? '0 0 0 1.5px rgba(0,0,0,0.55), inset 0 0 0 1px rgba(0,0,0,0.25)'
                : '0 0 0 1.5px rgba(0,0,0,0.4)',
              transition: 'border 0.12s ease, box-shadow 0.12s ease',
            }}
          >
            <TextBoxResizeHandles
              effectiveScale={effectiveScale}
              testIdPrefix="custom-text-resize"
              onPointerDown={handleResizePointerDown}
              onDoubleClick={handleResizeDoubleClick}
            />
          </div>
        ) : null}

        <div
          className="max-w-full"
          style={{
            rotate: `${customText.rotation}deg`,
          }}
        >
          <TextLayoutBlock
            sectionKey={`custom-${customText.id}`}
            layout={textLayout}
            fontFamily={effectiveFont}
            fontSize={customText.fontSize}
            color={customText.color}
            letterSpacing={effectiveLetterSpacing}
            lineHeight={effectiveLineHeight}
            textShadow={sharedTextShadow}
          />
        </div>
      </div>
    </div>
  );
}

export function CustomTextItems({
  ariaLabel,
  frameRef,
  frameWidth,
  customTexts,
  activeCustomTextId,
  fontFamily,
  lineHeight,
  letterSpacing,
  sharedTextShadow,
  effectiveScale,
  onCustomTextSelect,
  onCustomTextChange,
  onInteractionStart,
  onInteractionEnd,
}: CustomTextItemsProps) {
  const measuredFrameSize = useElementSize(frameRef);
  const effectiveFrameWidth = frameWidth || measuredFrameSize.width;

  return (
    <>
      {customTexts.map((customText) => (
        <DraggableCustomTextItem
          ariaLabel={ariaLabel}
          key={customText.id}
          frameRef={frameRef}
          frameWidth={effectiveFrameWidth}
          frameHeight={measuredFrameSize.height}
          customText={customText}
          isSelected={activeCustomTextId === customText.id}
          fontFamily={fontFamily}
          lineHeight={lineHeight}
          letterSpacing={letterSpacing}
          sharedTextShadow={sharedTextShadow}
          effectiveScale={effectiveScale}
          onCustomTextSelect={onCustomTextSelect}
          onCustomTextChange={onCustomTextChange}
          onInteractionStart={onInteractionStart}
          onInteractionEnd={onInteractionEnd}
        />
      ))}
    </>
  );
}
