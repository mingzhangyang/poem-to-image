import { useEffect, useMemo, useRef, useState } from 'react';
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
  nudgePreviewPosition, resizePreviewTextBox, resizePreviewTextBoxByKeyboard,
} from '../../positioningRect';
import { createCanvasTextMeasurer, createTextLayout } from '../../textLayout';
import { resolveCustomTextSpacing } from '../../typographySpacing';
import type { CustomText } from '../../types';
import { TextLayoutBlock } from './TextLayoutBlock';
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
  onCustomTextSelect: (id: string | null) => void;
  onCustomTextChange: (id: string, updates: Partial<CustomText>) => void;
  onInteractionStart: () => void;
  onInteractionEnd: () => void;
}

interface DraggableCustomTextItemProps {
  ariaLabel: string;
  frameRef: RefObject<HTMLDivElement | null>;
  frameWidth: number;
  customText: CustomText;
  isSelected: boolean;
  fontFamily: string;
  lineHeight: number;
  letterSpacing: number;
  sharedTextShadow: string;
  onCustomTextSelect: (id: string | null) => void;
  onCustomTextChange: (id: string, updates: Partial<CustomText>) => void;
  onInteractionStart: () => void;
  onInteractionEnd: () => void;
}

const DraggableCustomTextItem: FC<DraggableCustomTextItemProps> = ({
  ariaLabel,
  frameRef,
  frameWidth,
  customText,
  isSelected,
  fontFamily,
  lineHeight,
  letterSpacing,
  sharedTextShadow,
  onCustomTextSelect,
  onCustomTextChange,
  onInteractionStart,
  onInteractionEnd,
}) => {
  const textBoxRef = useRef<HTMLDivElement>(null);
  const beginPointerInteraction = usePreviewPointerInteraction(onInteractionStart, onInteractionEnd);
  const [livePosition, setLivePosition] = useState({ positionX: customText.positionX, positionY: customText.positionY });
  const [liveBoxWidth, setLiveBoxWidth] = useState<number | undefined>(customText.boxWidth);
  const isDraggingRef = useRef(false);
  const isResizingRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const effectiveFont = customText.fontFamily || fontFamily;
  const fontRevision = useFontLayoutRevision(effectiveFont, customText.text);
  const spacing = resolveCustomTextSpacing(customText, { lineHeight, letterSpacing });
  const { lineHeight: effectiveLineHeight, letterSpacing: effectiveLetterSpacing, verticalCharacterGap, columnGap } = spacing;
  const textLayout = useMemo(() => createTextLayout(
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
      wrapWidth: liveBoxWidth !== undefined
        ? Math.max(1, (frameWidth * liveBoxWidth) / 100)
        : undefined,
    },
    createCanvasTextMeasurer(effectiveFont, customText.fontSize),
  ), [
    customText.text, customText.writingMode, customText.fontSize,
    effectiveLineHeight, effectiveLetterSpacing, verticalCharacterGap, columnGap, liveBoxWidth, frameWidth, effectiveFont, fontRevision,
  ]);

  useEffect(() => {
    if (!isDraggingRef.current) {
      setLivePosition({ positionX: customText.positionX, positionY: customText.positionY });
    }
  }, [customText.positionX, customText.positionY]);

  useEffect(() => {
    if (!isResizingRef.current) {
      setLiveBoxWidth(customText.boxWidth);
    }
  }, [customText.boxWidth]);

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
          ? { ...measurePreviewElement(frameRect, textRect), boxWidth: liveBoxWidth }
          : livePositionRef.current);
      },
      onCancel: () => {
        isDraggingRef.current = false;
        setIsDragging(false);
        setLivePosition(startPosition);
      },
    });
  };

  const handleResizePointerDown = (side: 'left' | 'right', event: ReactPointerEvent<HTMLDivElement>) => {
    const frameRect = frameRef.current ? getPreviewPositioningRect(frameRef.current) : null;
    const boxRect = textBoxRef.current?.getBoundingClientRect();
    if (!frameRect || !boxRect || (event.pointerType === 'mouse' && event.button !== 0)) return;

    event.preventDefault();
    event.stopPropagation();
    onCustomTextSelect(customText.id);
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
        const textRect = textBoxRef.current?.getBoundingClientRect();
        onCustomTextChange(customText.id, textRect
          ? { ...measurePreviewElement(frameRect, textRect), boxWidth: liveStateRef.current.boxWidth }
          : liveStateRef.current);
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
    onCustomTextSelect(customText.id);
    setLiveBoxWidth(undefined);

    window.requestAnimationFrame(() => {
      const positioningRect = frameRef.current ? getPreviewPositioningRect(frameRef.current) : null;
      const textRect = textBoxRef.current?.getBoundingClientRect();

      if (!positioningRect || !textRect) {
        onCustomTextChange(customText.id, { boxWidth: undefined });
        return;
      }

      onCustomTextChange(customText.id, {
        ...measurePreviewElement(positioningRect, textRect),
        boxWidth: undefined,
      });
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

    if (event.altKey && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      // Match the zoomed text box to the zoomed content frame. Do not mix
      // a logical text-layout width with a visual getBoundingClientRect width.
      const nextWidth = resizePreviewTextBoxByKeyboard(
        liveBoxWidth,
        boxRect && frameRect ? boxRect.width : textLayout.width,
        boxRect && frameRect ? frameRect.width : frameWidth,
        key,
      );
      setLiveBoxWidth(nextWidth);
      onCustomTextChange(customText.id, { ...livePosition, boxWidth: nextWidth });
      return;
    }

    const nextPosition = nudgePreviewPosition(livePosition, key, event.shiftKey, bounds);

    setLivePosition(nextPosition);
    onCustomTextChange(customText.id, { ...nextPosition, boxWidth: liveBoxWidth });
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
        className="pointer-events-auto relative cursor-move touch-none select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(20, 169, 155,0.45)]"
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
            <div
              className="pointer-events-auto absolute"
              style={{
                left: '-5px',
                top: '50%',
                transform: 'translateY(-50%)',
                width: '10px',
                height: '28px',
                cursor: 'ew-resize',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              onPointerDown={(resizeEvent) => handleResizePointerDown('left', resizeEvent)}
              onDoubleClick={handleResizeDoubleClick}
            >
              <div
                style={{
                  width: '4px',
                  height: '20px',
                  borderRadius: '2px',
                  background: 'rgba(255,255,255,0.9)',
                  boxShadow: '0 0 0 1px rgba(0,0,0,0.5)',
                }}
              />
            </div>
            <div
              className="pointer-events-auto absolute"
              style={{
                right: '-5px',
                top: '50%',
                transform: 'translateY(-50%)',
                width: '10px',
                height: '28px',
                cursor: 'ew-resize',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              onPointerDown={(resizeEvent) => handleResizePointerDown('right', resizeEvent)}
              onDoubleClick={handleResizeDoubleClick}
            >
              <div
                style={{
                  width: '4px',
                  height: '20px',
                  borderRadius: '2px',
                  background: 'rgba(255,255,255,0.9)',
                  boxShadow: '0 0 0 1px rgba(0,0,0,0.5)',
                }}
              />
            </div>
          </div>
        ) : null}

        <div
          className="max-w-full"
          style={{
            rotate: `${customText.rotation}deg`,
          }}
        >
          <TextLayoutBlock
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
          customText={customText}
          isSelected={activeCustomTextId === customText.id}
          fontFamily={fontFamily}
          lineHeight={lineHeight}
          letterSpacing={letterSpacing}
          sharedTextShadow={sharedTextShadow}
          onCustomTextSelect={onCustomTextSelect}
          onCustomTextChange={onCustomTextChange}
          onInteractionStart={onInteractionStart}
          onInteractionEnd={onInteractionEnd}
        />
      ))}
    </>
  );
}
