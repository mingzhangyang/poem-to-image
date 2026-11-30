import { Maximize2, Minus, Plus, Undo2, Redo2 } from 'lucide-react';
import type { CanvasPreviewProps } from '../../types';
import { clamp, ZOOM_MIN, ZOOM_MAX, ZOOM_STEP } from './previewViewportMath';

type PreviewToolbarProps = Pick<CanvasPreviewProps,
  't' | 'previewZoom' | 'onPreviewZoomChange' | 'canUndo' | 'canRedo' | 'onUndo' | 'onRedo'
> & {
  hasSelectedElement: boolean;
  onEditSelected: () => void;
  onFitViewport: () => void;
};

export function PreviewToolbar({
  t, previewZoom, onPreviewZoomChange, canUndo, canRedo, onUndo, onRedo,
  hasSelectedElement, onEditSelected, onFitViewport,
}: PreviewToolbarProps) {
  // The slider controls zoom relative to the fitted canvas, not its pixel-to-CSS scale.
  const previewScalePercent = Math.round(previewZoom * 100);
  return (
    <>
      {hasSelectedElement && (
        <button type="button" onClick={onEditSelected}
          className="absolute z-20 right-4 top-[calc(4.5rem+env(safe-area-inset-top))] min-h-11 rounded-full border border-(--app-accent-300) bg-white px-4 text-sm text-(--app-accent-800) shadow-md lg:hidden">
          {t('editSelectedElement')}
        </button>
      )}

      <div className="flex absolute left-[calc(1rem+env(safe-area-inset-left))] top-[calc(1rem+env(safe-area-inset-top))] z-20 items-center gap-1 rounded-full border border-[rgba(20,169,155,0.16)] bg-[rgba(255,253,249,0.72)] px-1.5 py-1 text-xs text-(--app-accent-700) shadow-[0_10px_24px_var(--app-accent-shadow)] backdrop-blur-sm opacity-80 transition-opacity duration-200 hover:opacity-100 focus-within:opacity-100 lg:left-6 lg:top-6">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          className="app-icon-button flex items-center justify-center w-9 h-9 rounded-full text-(--app-accent-700) hover:bg-(--app-accent-50) hover:text-(--app-accent-900) transition-colors disabled:opacity-30 disabled:cursor-not-allowed lg:w-10 lg:h-10"
          aria-label={t('undo')}
          title={`${t('undo')} (Ctrl+Z)`}
        >
          <Undo2 size={16} />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          className="app-icon-button flex items-center justify-center w-9 h-9 rounded-full text-(--app-accent-700) hover:bg-(--app-accent-50) hover:text-(--app-accent-900) transition-colors disabled:opacity-30 disabled:cursor-not-allowed lg:w-10 lg:h-10"
          aria-label={t('redo')}
          title={`${t('redo')} (Ctrl+Y)`}
        >
          <Redo2 size={16} />
        </button>
      </div>

      <div className="flex absolute right-[calc(1rem+env(safe-area-inset-right))] top-[calc(1rem+env(safe-area-inset-top))] z-20 items-center gap-0.5 rounded-full border border-[rgba(20,169,155,0.16)] bg-[rgba(255,253,249,0.72)] px-1.5 py-1 text-xs text-(--app-accent-700) shadow-[0_10px_24px_var(--app-accent-shadow)] backdrop-blur-sm opacity-80 transition-opacity duration-200 hover:opacity-100 focus-within:opacity-100 lg:right-6 lg:top-6">
        <button
          type="button"
          onClick={() => onPreviewZoomChange(clamp(previewZoom - ZOOM_STEP, ZOOM_MIN, ZOOM_MAX))}
          className="app-icon-button flex items-center justify-center w-9 h-9 rounded-full text-(--app-accent-700) hover:bg-(--app-accent-50) hover:text-(--app-accent-900) transition-colors lg:w-10 lg:h-10"
          aria-label={t('zoomOut')}
        >
          <Minus size={14} />
        </button>

        <span className="min-w-8 text-center font-medium text-(--app-accent-900) tabular-nums">{previewScalePercent}%</span>

        <input
          type="range"
          min={Math.round(ZOOM_MIN * 100)}
          max={Math.round(ZOOM_MAX * 100)}
          step="1"
          value={Math.round(previewZoom * 100)}
          onChange={(event) => onPreviewZoomChange(Number(event.target.value) / 100)}
          className="hidden lg:block h-1.5 w-20 cursor-pointer accent-(--app-accent-700)"
          aria-label={t('previewZoom')}
          title={t('previewZoom')}
        />

        <button
          type="button"
          onClick={() => onPreviewZoomChange(clamp(previewZoom + ZOOM_STEP, ZOOM_MIN, ZOOM_MAX))}
          className="app-icon-button flex items-center justify-center w-9 h-9 rounded-full text-(--app-accent-700) hover:bg-(--app-accent-50) hover:text-(--app-accent-900) transition-colors lg:w-10 lg:h-10"
          aria-label={t('zoomIn')}
        >
          <Plus size={14} />
        </button>

        <div className="w-px h-3 bg-[rgba(20, 169, 155,0.22)] mx-0.5" />

        <button
          type="button"
          onClick={onFitViewport}
          className="app-icon-button flex items-center justify-center w-9 h-9 rounded-full text-(--app-accent-700) hover:bg-(--app-accent-50) hover:text-(--app-accent-900) transition-colors lg:w-10 lg:h-10"
          aria-label={t('fitToViewport')}
          title={t('fitToViewport')}
        >
          <Maximize2 size={14} />
        </button>
      </div>
    </>
  );
}
