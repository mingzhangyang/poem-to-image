import { useContext } from 'react';
import { ElementSelectionContext } from '../elementSelection';
import type { CanvasPreviewProps } from '../types';
import { CanvasViewport } from './preview/CanvasViewport';
import { PreviewToolbar } from './preview/PreviewToolbar';
import { PreviewExportDialog } from './preview/PreviewExportDialog';
import { TransparentGrid } from './preview/TransparentGrid';
import { useViewportGestures } from './preview/useViewportGestures';

/** Compose preview controls, one gesture owner, and the rendered artwork. */
export function CanvasPreview(props: CanvasPreviewProps) {
  const { containerRef, t, backgroundType, showStamp, customTexts, signatures, logos } = props;
  const { selection, edit } = useContext(ElementSelectionContext);
  const hasSelectedElement = selection && (
    selection.kind === 'poem' ? false :
    selection.kind === 'stamp' ? showStamp :
    selection.kind === 'text' ? customTexts.some(item => item.id === selection.id) :
    selection.kind === 'signature' ? signatures.some(item => item.id === selection.id) :
    logos.some(item => item.id === selection.id && Boolean(item.ornamentId) === (selection.kind === 'ornament'))
  );
  const viewport = useViewportGestures(props);

  return (
    <section
      ref={containerRef}
      className="order-1 flex items-center justify-center bg-[radial-gradient(circle_at_top,rgba(191,214,213,0.34),transparent_34%),linear-gradient(180deg,rgba(255,250,242,0.6),rgba(246,243,236,0.92))] overflow-hidden relative h-dvh min-h-105 p-4 pt-6 pb-24 sm:p-6 lg:order-2 lg:flex-1 lg:h-screen lg:min-h-screen lg:max-h-screen lg:px-8 lg:pb-8 lg:pt-24"
    >
      <TransparentGrid visible={backgroundType === 'transparent'} />
      <PreviewToolbar
        t={t}
        previewZoom={props.previewZoom}
        onPreviewZoomChange={props.onPreviewZoomChange}
        canUndo={props.canUndo}
        canRedo={props.canRedo}
        onUndo={props.onUndo}
        onRedo={props.onRedo}
        hasSelectedElement={Boolean(hasSelectedElement)}
        onEditSelected={edit}
        onFitViewport={viewport.handleFitViewport}
      />

      <PreviewExportDialog
        t={t}
        canvasWidth={props.canvasWidth}
        canvasHeight={props.canvasHeight}
        exportFormat={props.exportFormat}
        onExportFormatChange={props.onExportFormatChange}
        exportScale={props.exportScale}
        onExportScaleChange={props.onExportScaleChange}
        onDownload={props.onDownload}
        onShare={props.onShare}
        onCopy={props.onCopy}
        onPublishLink={props.onPublishLink}
        publishLinkLabel={props.publishLinkLabel}
        onManageShares={props.onManageShares}
        manageSharesLabel={props.manageSharesLabel}
        isExporting={props.isExporting}
        isSharing={props.isSharing}
        canShare={props.canShare}
      />

      <CanvasViewport artwork={props} viewport={viewport} />
    </section>
  );
}
