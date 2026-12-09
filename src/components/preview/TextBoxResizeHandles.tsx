import type { MouseEvent, PointerEvent } from 'react';
import { isHorizontalResize, type TextBoxResizeSide } from '../../textBoxGeometry';

interface TextBoxResizeHandlesProps {
  onPointerDown: (side: TextBoxResizeSide, event: PointerEvent<HTMLDivElement>) => void;
  onDoubleClick: (side: TextBoxResizeSide, event: MouseEvent<HTMLDivElement>) => void;
}

const sides: TextBoxResizeSide[] = ['left', 'right', 'top', 'bottom'];

/** Shared selection chrome. Larger invisible touch targets retain the slim visual pills. */
export function TextBoxResizeHandles({ onPointerDown, onDoubleClick }: TextBoxResizeHandlesProps) {
  return <>{sides.map(side => {
    const horizontal = isHorizontalResize(side);
    return (
      <div
        key={side}
        data-textbox-resize-side={side}
        className="pointer-events-auto absolute flex items-center justify-center touch-none"
        style={{
          [side]: '-14px',
          ...(horizontal ? { top: '50%', transform: 'translateY(-50%)' }
            : { left: '50%', transform: 'translateX(-50%)' }),
          width: '28px', height: '28px',
          cursor: horizontal ? 'ew-resize' : 'ns-resize',
          zIndex: 1,
        }}
        onPointerDown={event => onPointerDown(side, event)}
        onDoubleClick={event => onDoubleClick(side, event)}
      >
        <div style={{
          width: horizontal ? '4px' : '20px',
          height: horizontal ? '20px' : '4px',
          borderRadius: '2px',
          background: 'rgba(255,255,255,0.9)',
          boxShadow: '0 0 0 1px rgba(0,0,0,0.5)',
        }} />
      </div>
    );
  })}</>;
}
