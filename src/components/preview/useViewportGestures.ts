import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { CanvasPreviewProps } from '../../types';
import { createPreviewInteractionRegistry } from './previewInteraction';
import { previewPinchZoom, previewPointerDistance } from './previewPinch';
import { clamp, getPreviewViewportGeometry, ZOOM_MIN, ZOOM_MAX } from './previewViewportMath';

type ViewportOptions = Pick<CanvasPreviewProps,
  'canvasWidth' | 'canvasHeight' | 'scale' | 'previewZoom' | 'onPreviewZoomChange' | 'onPreviewZoomReset'
>;

/** Single owner for the viewport, pointer captures, pan, pinch and queued zoom. */
export function useViewportGestures({
  canvasWidth, canvasHeight, scale, previewZoom, onPreviewZoomChange, onPreviewZoomReset,
}: ViewportOptions) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const panStartRef = useRef({ x: 0, y: 0 });
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDraggingPreview, setIsDraggingPreview] = useState(false);
  const [isPinching, setIsPinching] = useState(false);
  const [previewInteractions] = useState(createPreviewInteractionRegistry);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });

  // Refs for pinch-to-zoom
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ distance: number; zoom: number } | null>(null);
  const isPinchingRef = useRef(false);
  const panPointerRef = useRef<number | null>(null);
  const zoomFrameRef = useRef<number | null>(null);
  const pendingZoomRef = useRef<number | null>(null);

  // Refs to keep callbacks fresh inside non-React event listeners
  const previewZoomRef = useRef(previewZoom);
  const onPreviewZoomChangeRef = useRef(onPreviewZoomChange);
  useEffect(() => { previewZoomRef.current = previewZoom; }, [previewZoom]);
  useEffect(() => { onPreviewZoomChangeRef.current = onPreviewZoomChange; }, [onPreviewZoomChange]);
  useEffect(() => () => {
    if (zoomFrameRef.current !== null) window.cancelAnimationFrame(zoomFrameRef.current);
  }, []);

  const { effectiveScale, maxPanX, maxPanY, canPan } = getPreviewViewportGeometry({
    canvasWidth, canvasHeight, scale, previewZoom, viewportSize,
  });

  useEffect(() => {
    const updateViewportSize = () => {
      if (!viewportRef.current) {
        return;
      }

      setViewportSize({
        width: viewportRef.current.clientWidth,
        height: viewportRef.current.clientHeight,
      });
    };

    const viewport = viewportRef.current;

    updateViewportSize();
    window.addEventListener('resize', updateViewportSize);

    const resizeObserver = typeof ResizeObserver === 'undefined' || !viewport
      ? null
      : new ResizeObserver(() => updateViewportSize());

    if (resizeObserver && viewport) {
      resizeObserver.observe(viewport);
    }

    return () => {
      window.removeEventListener('resize', updateViewportSize);
      resizeObserver?.disconnect();
    };
  }, []);

  useEffect(() => {
    setPan((currentPan) => ({
      x: clamp(currentPan.x, -maxPanX, maxPanX),
      y: clamp(currentPan.y, -maxPanY, maxPanY),
    }));
  }, [maxPanX, maxPanY]);

  // Ctrl+scroll (or Cmd+scroll on Mac) wheel zoom — non-passive so we can preventDefault
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      // Scale deltaY to a reasonable zoom increment; clamp so one scroll tick isn't huge
      const delta = clamp(-e.deltaY * 0.003, -0.12, 0.12);
      const newZoom = clamp(previewZoomRef.current + delta, ZOOM_MIN, ZOOM_MAX);
      onPreviewZoomChangeRef.current(newZoom);
    };

    viewport.addEventListener('wheel', handleWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', handleWheel);
  }, []);

  const handleFitViewport = () => {
    setPan({ x: 0, y: 0 });
    onPreviewZoomReset();
  };

  const flushPendingZoom = () => {
    if (zoomFrameRef.current !== null) {
      window.cancelAnimationFrame(zoomFrameRef.current);
      zoomFrameRef.current = null;
    }
    const zoom = pendingZoomRef.current;
    pendingZoomRef.current = null;
    if (zoom !== null && Number.isFinite(zoom)) {
      previewZoomRef.current = zoom;
      onPreviewZoomChangeRef.current(zoom);
    }
  };

  const queuePinchZoom = (zoom: number) => {
    if (!Number.isFinite(zoom)) return;
    pendingZoomRef.current = zoom;
    if (zoomFrameRef.current !== null) return;
    zoomFrameRef.current = window.requestAnimationFrame(() => {
      zoomFrameRef.current = null;
      flushPendingZoom();
    });
  };

  // Capture touch starts before draggable children can stop propagation.
  const handlePointerDownCapture = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'touch') return;
    const pointers = activePointersRef.current;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size < 2) return;

    if (!isPinchingRef.current) {
      isPinchingRef.current = true;
      setIsPinching(true);
      setIsDraggingPreview(false);
      panPointerRef.current = null;
      previewInteractions.cancelAll();
      const [first, second] = [...pointers.values()];
      const distance = previewPointerDistance(first, second);
      pinchStartRef.current = distance === null ? null : { distance, zoom: previewZoomRef.current };
      // Keep both contacts within this viewport even if they started on children.
      for (const pointerId of pointers.keys()) {
        try { event.currentTarget.setPointerCapture(pointerId); } catch { /* Already cancelled by the browser. */ }
      }
    }
    // A second contact belongs to the pinch, not a new overlay edit.
    event.stopPropagation();
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || isPinchingRef.current || !canPan
      || (event.pointerType === 'mouse' && event.button !== 0)) return;
    dragStartRef.current = { x: event.clientX, y: event.clientY };
    panStartRef.current = pan;
    panPointerRef.current = event.pointerId;
    setIsDraggingPreview(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const pointers = activePointersRef.current;
    if (event.pointerType === 'touch' && pointers.has(event.pointerId)) {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (isPinchingRef.current && pointers.size >= 2) {
        const [first, second] = [...pointers.values()];
        const distance = Math.hypot(second.x - first.x, second.y - first.y);
        if (!Number.isFinite(distance)) return;
        if (!pinchStartRef.current) {
          if (distance >= 0.5) pinchStartRef.current = {
            distance, zoom: pendingZoomRef.current ?? previewZoomRef.current,
          };
          return;
        }
        const zoom = previewPinchZoom(pinchStartRef.current, distance, ZOOM_MIN, ZOOM_MAX);
        if (zoom !== null) queuePinchZoom(zoom);
        return;
      }
    }

    if (panPointerRef.current !== event.pointerId) return;
    setPan({
      x: clamp(panStartRef.current.x + event.clientX - dragStartRef.current.x, -maxPanX, maxPanX),
      y: clamp(panStartRef.current.y + event.clientY - dragStartRef.current.y, -maxPanY, maxPanY),
    });
  };

  const finishPointer = (event: PointerEvent<HTMLDivElement>) => {
    const pointers = activePointersRef.current;
    const wasTracked = pointers.delete(event.pointerId);
    if (wasTracked && isPinchingRef.current) {
      if (pointers.size >= 2) {
        const [first, second] = [...pointers.values()];
        const distance = previewPointerDistance(first, second);
        pinchStartRef.current = distance === null ? null : {
          distance, zoom: pendingZoomRef.current ?? previewZoomRef.current,
        };
      } else {
        flushPendingZoom();
        pinchStartRef.current = null;
        isPinchingRef.current = false;
        setIsPinching(false);
      }
    }
    if (panPointerRef.current === event.pointerId) {
      panPointerRef.current = null;
      setIsDraggingPreview(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  };

  return {
    viewportRef, pan, isDraggingPreview, isPinching, previewInteractions, effectiveScale, canPan,
    handleFitViewport, handlePointerDownCapture, handlePointerDown, handlePointerMove, finishPointer,
  };
}
