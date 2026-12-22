import { useEffect, useRef } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import type { CanvasPreviewProps } from '../../types';
import { useDialogA11y } from '../../hooks/useDialogA11y';
import { SidebarFooter } from '../sidebar/SidebarFooter';

type PreviewExportDialogProps = Pick<CanvasPreviewProps,
  't' | 'canvasWidth' | 'canvasHeight' | 'exportFormat' | 'onExportFormatChange' |
  'exportScale' | 'onExportScaleChange' | 'onDownload' | 'onShare' | 'onCopy' |
  'onPublishLink' | 'publishLinkLabel' | 'onManageShares' | 'manageSharesLabel' |
  'isExporting' | 'isSharing' | 'canShare'
> & { isOpen: boolean; onClose: () => void };

/** Desktop export trigger and its dialog share the same focus-trap lifetime. */
export function PreviewExportDialog({
  t, canvasWidth, canvasHeight, exportFormat, onExportFormatChange,
  exportScale, onExportScaleChange, onDownload, onShare, onCopy,
  onPublishLink, publishLinkLabel, onManageShares, manageSharesLabel,
  isExporting, isSharing, canShare, isOpen, onClose,
}: PreviewExportDialogProps) {
  const reduceMotion = useReducedMotion();
  const exportDialogRef = useRef<HTMLDivElement>(null);
  const closeExportModal = onClose;

  useDialogA11y({ isOpen, dialogRef: exportDialogRef, onClose: closeExportModal });

  useEffect(() => {
    if (!isOpen) return;
    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeOnMobile = () => { if (!desktop.matches) onClose(); };
    desktop.addEventListener('change', closeOnMobile);
    closeOnMobile();
    return () => desktop.removeEventListener('change', closeOnMobile);
  }, [isOpen, onClose]);

  const handleSaveFromModal = () => {
    onDownload();
    closeExportModal();
  };

  const handleShareFromModal = () => {
    onShare();
    closeExportModal();
  };

  const handleCopyFromModal = () => {
    void onCopy();
    closeExportModal();
  };

  const handlePublishFromModal = () => {
    closeExportModal();
    onPublishLink();
  };
  const handleManageSharesFromModal = () => {
    closeExportModal();
    onManageShares();
  };

  return (
    <>
      <AnimatePresence>
        {isOpen ? (
          <>
            <motion.button
              type="button"
              className="app-scrim hidden lg:block fixed inset-0 z-30"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeExportModal}
              aria-label={t('closeControls')}
            />

            <motion.div
              className="pointer-events-none hidden lg:flex fixed inset-0 z-40 items-center justify-center p-6"
              initial={{ opacity: 0, y: reduceMotion ? 0 : 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduceMotion ? 0 : 12 }}
            >
              <div
                ref={exportDialogRef}
                className="app-dialog pointer-events-auto w-full max-w-md overflow-hidden"
                role="dialog"
                aria-modal="true"
                aria-labelledby="export-dialog-title"
                aria-describedby="export-dialog-description"
                tabIndex={-1}
              >
                <div className="flex items-start justify-between gap-4 border-b border-(--app-line) px-6 py-5">
                  <div className="min-w-0">
                    <p id="export-dialog-title" className="text-xs font-semibold uppercase tracking-[0.24em] text-(--app-accent-500)">
                      {t('exportAndShare')}
                    </p>
                    <p id="export-dialog-description" className="mt-2 text-sm leading-5 text-(--app-accent-700)">
                      {t('saveImageModalDescription')}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={closeExportModal}
                    className="app-icon-button inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[rgba(34,48,52,0.08)] bg-white/80 p-0 text-(--app-accent-700) transition-colors hover:bg-(--app-accent-50)"
                    aria-label={t('closeControls')}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="px-6 py-6">
                  <SidebarFooter
                    t={t}
                    canvasWidth={canvasWidth}
                    canvasHeight={canvasHeight}
                    exportFormat={exportFormat}
                    onExportFormatChange={onExportFormatChange}
                    exportScale={exportScale}
                    onExportScaleChange={onExportScaleChange}
                    onDownload={handleSaveFromModal}
                    onShare={handleShareFromModal}
                    onCopy={handleCopyFromModal}
                    onPublishLink={handlePublishFromModal}
                    publishLinkLabel={publishLinkLabel}
                    onManageShares={handleManageSharesFromModal}
                    manageSharesLabel={manageSharesLabel}
                    isExporting={isExporting}
                    isSharing={isSharing}
                    canShare={canShare}
                    actionMode={canShare ? 'both' : 'save'}
                    surface="modal"
                  />
                </div>
              </div>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
    </>
  );
}
