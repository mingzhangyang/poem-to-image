import { useCallback, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Download, X } from 'lucide-react';
import type { CanvasPreviewProps } from '../../types';
import { useDialogA11y } from '../../hooks/useDialogA11y';
import { SidebarFooter } from '../sidebar/SidebarFooter';

type PreviewExportDialogProps = Pick<CanvasPreviewProps,
  't' | 'canvasWidth' | 'canvasHeight' | 'exportFormat' | 'onExportFormatChange' |
  'exportScale' | 'onExportScaleChange' | 'onDownload' | 'onShare' | 'onCopy' |
  'onPublishLink' | 'publishLinkLabel' | 'onManageShares' | 'manageSharesLabel' |
  'isExporting' | 'isSharing' | 'canShare'
>;

/** Desktop export trigger and its dialog share the same focus-trap lifetime. */
export function PreviewExportDialog({
  t, canvasWidth, canvasHeight, exportFormat, onExportFormatChange,
  exportScale, onExportScaleChange, onDownload, onShare, onCopy,
  onPublishLink, publishLinkLabel, onManageShares, manageSharesLabel,
  isExporting, isSharing, canShare,
}: PreviewExportDialogProps) {
  const reduceMotion = useReducedMotion();
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const exportDialogRef = useRef<HTMLDivElement>(null);
  const closeExportModal = useCallback(() => setIsExportModalOpen(false), []);

  useDialogA11y({ isOpen: isExportModalOpen, dialogRef: exportDialogRef, onClose: closeExportModal });
  const isOutputBusy = isExporting || isSharing;

  const handleOpenExportModal = () => {
    if (isOutputBusy) {
      return;
    }

    setIsExportModalOpen(true);
  };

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
      <button
        type="button"
        onClick={handleOpenExportModal}
        disabled={isOutputBusy}
        className="app-button-primary hidden lg:flex absolute bottom-6 right-6 z-20 items-center justify-center gap-2 rounded-2xl border border-white/70 px-5 py-3 text-sm font-semibold shadow-[0_20px_48px_var(--app-accent-shadow)] backdrop-blur-md disabled:cursor-not-allowed disabled:opacity-70"
      >
        <Download className="h-4 w-4" />
        {t(canShare ? 'exportAndShare' : 'exportImage')}
      </button>

      <AnimatePresence>
        {isExportModalOpen ? (
          <>
            <motion.button
              type="button"
              className="hidden lg:block fixed inset-0 z-30 bg-[rgba(31,52,54,0.36)] backdrop-blur-[3px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeExportModal}
              aria-label={t('closeControls')}
            />

            <motion.div
              className="hidden lg:flex fixed inset-0 z-40 items-center justify-center p-6"
              initial={{ opacity: 0, y: reduceMotion ? 0 : 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduceMotion ? 0 : 12 }}
            >
              <div
                ref={exportDialogRef}
                className="w-full max-w-md overflow-hidden rounded-[2rem] border border-white/75 bg-[linear-gradient(180deg,rgba(255,253,249,0.98),rgba(255,250,242,0.96))] shadow-[0_28px_80px_var(--app-accent-shadow)]"
                role="dialog"
                aria-modal="true"
                aria-labelledby="export-dialog-title"
                aria-describedby="export-dialog-description"
                tabIndex={-1}
              >
                <div className="flex items-start justify-between gap-4 border-b border-[rgba(34,48,52,0.06)] px-6 py-5">
                  <div className="min-w-0">
                    <p id="export-dialog-title" className="text-xs font-semibold uppercase tracking-[0.24em] text-(--app-accent-500)">
                      {t(canShare ? 'exportAndShare' : 'exportImage')}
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
