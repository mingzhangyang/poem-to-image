import type { RefObject } from 'react';
import type { ElementSelectionContextValue } from '../../elementSelection';
import type { TranslateFn } from '../../types';
import type { usePoemBoxInteraction } from './usePoemBoxInteraction';
import { TextLayoutBlock } from './TextLayoutBlock';

interface PoemBoxProps {
  interaction: ReturnType<typeof usePoemBoxInteraction>;
  poemTextRef: RefObject<HTMLDivElement | null>;
  t: TranslateFn;
  selection: ElementSelectionContextValue['selection'];
  select: ElementSelectionContextValue['select'];
  textColor: string;
  sharedTextShadow: string;
}

/** Render the existing measured text box and resize handles without extra DOM wrappers. */
export function PoemBox({ interaction, poemTextRef, t, selection, select, textColor, sharedTextShadow }: PoemBoxProps) {
  const {
    poemBoxRef, livePosition, poemLayout, isDragging, isResizing,
    handlePointerDown, handleResizePointerDown, handleResizeDoubleClick, handlePoemKeyboardMove,
  } = interaction;
  return (
    <div
      ref={poemBoxRef}
      className="absolute z-10 pointer-events-none"
      style={{
        left: `${livePosition.positionX}%`,
        top: `${livePosition.positionY}%`,
        transform: 'translate(-50%, -50%)',
        width: `${poemLayout.width}px`,
        height: `${poemLayout.height}px`,
      }}
    >
      <div
        onPointerDown={handlePointerDown}
        onKeyDown={handlePoemKeyboardMove}
        onFocus={() => select({ kind: 'poem', id: 'poem' })}
        tabIndex={0}
        aria-label={t('poemBody')}
        className="pointer-events-auto relative flex cursor-move touch-none select-none flex-col items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(20, 169, 155,0.45)]"
      >
        {/* Hover/drag/resize border indicator — absolutely positioned, no effect on text layout */}
        {(selection?.kind === 'poem' || isDragging || isResizing) && (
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
            {/* Left resize handle */}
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
              onPointerDown={(e) => handleResizePointerDown('left', e)}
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
            {/* Right resize handle */}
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
              onPointerDown={(e) => handleResizePointerDown('right', e)}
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
        )}
        <div
          ref={poemTextRef}
          className="max-w-full"
        >
          <div
            className="relative"
            style={{
              width: `${poemLayout.width}px`,
              height: `${poemLayout.height}px`,
            }}
          >
            {poemLayout.sections.map((section) => (
              <div
                key={section.key}
                data-poem-section={section.key}
                className="absolute left-0 top-0"
                style={{
                  left: `${section.x}px`,
                  top: `${section.y}px`,
                  opacity: section.opacity,
                }}
              >
                <TextLayoutBlock
                  layout={section.layout}
                  fontFamily={section.fontFamily}
                  fontSize={section.fontSize}
                  fontWeight={section.fontWeight}
                  color={textColor}
                  letterSpacing={section.letterSpacing}
                  lineHeight={section.lineHeight}
                  textShadow={sharedTextShadow}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
