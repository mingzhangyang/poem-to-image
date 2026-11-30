import { useRef } from 'react';
import { useDialogA11y } from '../hooks/useDialogA11y';
import type { Language } from '../translations';
import { shareCopy } from './copy';

interface Props {
  language: Language;
  initialLibrary: boolean;
  onClose: () => void;
}

/** Block the editor immediately while the first publish chunk is loading.
 * Suspense unmounts this trap before the loaded dialog's effect takes over.
 * A cancelled request can still finish loading, but must not reopen a dialog.
 */
export function PublishDialogLoading({ language, initialLibrary, onClose }: Props) {
  const copy = shareCopy[language];
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y({ isOpen: true, dialogRef, onClose });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 px-4 py-8">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="publish-dialog-loading-title"
        tabIndex={-1} className="relative my-auto w-full max-w-lg rounded-3xl border border-white/70 bg-[var(--app-surface)] p-6 shadow-2xl sm:p-8">
        <h2 id="publish-dialog-loading-title" className="mb-4 text-xl font-semibold text-(--app-accent-800)">
          {initialLibrary ? copy.manageShares : copy.publishTitle}
        </h2>
        <p role="status" className="mb-4 text-sm text-(--app-accent-700)">{copy.loading}</p>
        <button type="button" onClick={onClose} className="app-button-secondary rounded-lg px-4 py-2">
          {copy.close}
        </button>
      </div>
    </div>
  );
}
