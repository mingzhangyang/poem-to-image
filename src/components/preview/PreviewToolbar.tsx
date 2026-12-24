import { Download, Loader2, Maximize2, Minus, Plus, Share2, Undo2, Redo2 } from 'lucide-react';
import type { CanvasPreviewProps } from '../../types';
import { clamp, ZOOM_MIN, ZOOM_MAX, ZOOM_STEP } from './previewViewportMath';

type PreviewToolbarProps = Pick<CanvasPreviewProps,
  't' | 'onDownload' | 'onShare' | 'canShare' | 'previewZoom' | 'onPreviewZoomChange' | 'canUndo' | 'canRedo' | 'onUndo' | 'onRedo'
> & {
  hasSelectedElement: boolean;
  onEditSelected: () => void;
  onFitViewport: () => void;
  workActionsRef: (element: HTMLDivElement | null) => void;
  onOpenExport: () => void;
  isOutputBusy: boolean;
};

export function PreviewToolbar({
  t, onDownload, onShare, canShare, previewZoom, onPreviewZoomChange, canUndo, canRedo, onUndo, onRedo,
  hasSelectedElement, onEditSelected, onFitViewport, workActionsRef, onOpenExport, isOutputBusy,
}: PreviewToolbarProps) {
  // The slider controls zoom relative to the fitted canvas, not its pixel-to-CSS scale.
  const previewScalePercent = Math.round(previewZoom * 100);
  // The share sheet also saves the image, so one button covers both.
  const outputLabel = t(canShare ? 'shareImage' : 'saveImage');
  const OutputIcon = isOutputBusy ? Loader2 : canShare ? Share2 : Download;
  return (
    <>
      {hasSelectedElement && (
        <button type="button" onClick={onEditSelected}
          className="absolute z-20 right-4 top-[calc(8rem+env(safe-area-inset-top))] app-button-secondary min-h-11 px-4 text-sm lg:hidden">
          {t('editSelectedElement')}
        </button>
      )}

      <div className="preview-toolbar absolute left-[calc(1rem+env(safe-area-inset-left))] right-[calc(1rem+env(safe-area-inset-right))] top-[calc(1rem+env(safe-area-inset-top))] z-20 flex items-start justify-between gap-2 lg:left-6 lg:right-6 lg:top-6">
      <div className="flex items-center gap-1 app-floating-surface px-1.5 py-1 text-xs text-(--app-accent-700)">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          className="app-icon-button flex items-center justify-center w-9 h-9 rounded-full text-(--app-accent-700) disabled:opacity-30 disabled:cursor-not-allowed lg:w-10 lg:h-10"
          aria-label={t('undo')}
          title={`${t('undo')} (Ctrl+Z)`}
        >
          <Undo2 size={16} />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          className="app-icon-button flex items-center justify-center w-9 h-9 rounded-full text-(--app-accent-700) disabled:opacity-30 disabled:cursor-not-allowed lg:w-10 lg:h-10"
          aria-label={t('redo')}
          title={`${t('redo')} (Ctrl+Y)`}
        >
          <Redo2 size={16} />
        </button>
        <button
          type="button"
          onClick={canShare ? onShare : onDownload}
          disabled={isOutputBusy}
          className="app-icon-button flex items-center justify-center w-9 h-9 rounded-full text-(--app-accent-700) disabled:cursor-not-allowed lg:hidden"
          aria-label={outputLabel}
          aria-busy={isOutputBusy}
          title={outputLabel}
        >
          <OutputIcon size={16} className={isOutputBusy ? 'animate-spin' : undefined} aria-hidden="true" />
        </button>
      </div>

      <div className="work-actions hidden lg:flex" aria-label={t('myWorks')}>
        <div ref={workActionsRef} className="work-actions-cloud" />
        <button type="button" onClick={onOpenExport} disabled={isOutputBusy}
          className="work-action work-action-export app-icon-button" aria-label={t('exportAndShare')} title={t('exportAndShare')}>
          <Download size={16} aria-hidden="true" />
          <span className="work-action-optional">{t('exportAndShare')}</span>
        </button>
      </div>

      <div className="preview-zoom flex items-center gap-0.5 app-floating-surface px-1.5 py-1 text-xs text-(--app-accent-700)">
        <button
          type="button"
          onClick={() => onPreviewZoomChange(clamp(previewZoom - ZOOM_STEP, ZOOM_MIN, ZOOM_MAX))}
          className="app-icon-button flex items-center justify-center w-9 h-9 rounded-full text-(--app-accent-700) lg:w-10 lg:h-10"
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
          className="preview-zoom-slider app-range-compact hidden lg:block w-20"
          aria-label={t('previewZoom')}
          title={t('previewZoom')}
        />

        <button
          type="button"
          onClick={() => onPreviewZoomChange(clamp(previewZoom + ZOOM_STEP, ZOOM_MIN, ZOOM_MAX))}
          className="app-icon-button flex items-center justify-center w-9 h-9 rounded-full text-(--app-accent-700) lg:w-10 lg:h-10"
          aria-label={t('zoomIn')}
        >
          <Plus size={14} />
        </button>

        <div className="w-px h-3 bg-(--app-line) mx-0.5" />

        <button
          type="button"
          onClick={onFitViewport}
          className="app-icon-button flex items-center justify-center w-9 h-9 rounded-full text-(--app-accent-700) lg:w-10 lg:h-10"
          aria-label={t('fitToViewport')}
          title={t('fitToViewport')}
        >
          <Maximize2 size={14} />
        </button>
      </div>
      </div>
    </>
  );
}
