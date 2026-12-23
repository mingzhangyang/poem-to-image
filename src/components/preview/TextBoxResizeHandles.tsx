import type { CSSProperties, MouseEvent, PointerEvent } from 'react';
import { isHorizontalResize, type TextBoxResizeSide } from '../../textBoxGeometry';

interface TextBoxResizeHandlesProps {
  effectiveScale: number;
  testIdPrefix?: string;
  onPointerDown: (side: TextBoxResizeSide, event: PointerEvent<HTMLDivElement>) => void;
  onDoubleClick: (side: TextBoxResizeSide, event: MouseEvent<HTMLDivElement>) => void;
}

const sides: TextBoxResizeSide[] = ['left', 'right', 'top', 'bottom'];

function getHandleAnchorStyle(side: TextBoxResizeSide, inverseScale: number): CSSProperties {
  switch (side) {
    case 'left':
      return {
        left: 0,
        top: '50%',
        transformOrigin: '0 0',
        transform: `scale(${inverseScale}) translate(-70%, -50%)`,
      };
    case 'right':
      return {
        right: 0,
        top: '50%',
        transformOrigin: '100% 0',
        transform: `scale(${inverseScale}) translate(70%, -50%)`,
      };
    case 'top':
      return {
        top: 0,
        left: '50%',
        transformOrigin: '0 0',
        transform: `scale(${inverseScale}) translate(-50%, -70%)`,
      };
    case 'bottom':
      return {
        bottom: 0,
        left: '50%',
        transformOrigin: '0 100%',
        transform: `scale(${inverseScale}) translate(-50%, 70%)`,
      };
  }
}

function getPillStyle(side: TextBoxResizeSide): CSSProperties {
  const horizontal = isHorizontalResize(side);
  const base: CSSProperties = {
    position: 'absolute',
    width: horizontal ? '5px' : '24px',
    height: horizontal ? '24px' : '5px',
    borderRadius: '3px',
    background: 'rgba(255,255,255,0.95)',
    boxShadow: '0 0 0 1px rgba(0,0,0,0.55)',
  };
  switch (side) {
    case 'left':
      return { ...base, left: '70%', top: '50%', transform: 'translate(-50%, -50%)' };
    case 'right':
      return { ...base, right: '70%', top: '50%', transform: 'translate(50%, -50%)' };
    case 'top':
      return { ...base, left: '50%', top: '70%', transform: 'translate(-50%, -50%)' };
    case 'bottom':
      return { ...base, left: '50%', bottom: '70%', transform: 'translate(-50%, 50%)' };
  }
}

/**
 * Shared four-way selection chrome. Handles inverse-scale against the fitted
 * canvas so screen hit targets stay >= 32x44px (44x44px on coarse touch).
 */
export function TextBoxResizeHandles({ effectiveScale, testIdPrefix, onPointerDown, onDoubleClick }: TextBoxResizeHandlesProps) {
  const inverseScale = 1 / Math.max(0.15, effectiveScale || 1);
  return <>{sides.map(side => {
    const horizontal = isHorizontalResize(side);
    return (
      <div
        key={side}
        data-textbox-resize-side={side}
        data-testid={testIdPrefix ? `${testIdPrefix}-${side}` : undefined}
        className={`pointer-events-auto absolute touch-none select-none ${
          horizontal
            ? 'h-11 w-8 [@media(pointer:coarse)]:w-11'
            : 'h-8 w-11 [@media(pointer:coarse)]:h-11'
        }`}
        style={{
          ...getHandleAnchorStyle(side, inverseScale),
          cursor: horizontal ? 'ew-resize' : 'ns-resize',
          WebkitUserSelect: 'none',
          userSelect: 'none',
          zIndex: 1,
        }}
        onPointerDown={event => onPointerDown(side, event)}
        onDoubleClick={event => onDoubleClick(side, event)}
      >
        <div style={getPillStyle(side)} />
      </div>
    );
  })}</>;
}
