import { useEffect, useRef, useState } from 'react';
import type { EditorDocument } from '../editorDocument';
import type { Language } from '../translations';
import { localWorksCopy } from './copy';
import type { UnkeptWork } from './useUnkeptWork';

/** Shown when the current work could not be stored and is about to be replaced. */
export function UnkeptWorkDialog({ language, editorDocument, onRetry, onDiscard, onCancel }: UnkeptWork & {
  language: Language;
  editorDocument: EditorDocument;
}) {
  const copy = localWorksCopy[language];
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'status' | 'alert'; text: string } | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  const run = async (task: () => Promise<{ tone: 'status' | 'alert'; text: string } | null>) => {
    setBusy(true);
    setNotice(null);
    setNotice(await task());
    setBusy(false);
  };
  const retry = () => run(async () => (await onRetry() ? null : { tone: 'alert', text: copy.unkeptRetryFailed }));
  const saveAsFile = () => run(async () => {
    try {
      // Loaded on demand: ordinary editing never needs the file encoder.
      const { encodeEditorDocument, fileTitle, saveFile } = await import('./file');
      const { blob, fileName } = await encodeEditorDocument(editorDocument, fileTitle(editorDocument.poem.title, copy.untitled));
      return await saveFile(blob, fileName, copy.fileDescription) ? { tone: 'status', text: copy.unkeptFileSaved } : null;
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      return { tone: 'alert', text: message === 'PROJECT_TOO_LARGE' || message === 'PROJECT_UNSUPPORTED_ASSET' ? copy.exportTooLarge : copy.exportFailed };
    }
  });

  const secondary = 'app-button-secondary min-h-11 w-full px-3 text-sm';
  return (
    <dialog ref={dialogRef} aria-labelledby="unkept-work-title" aria-describedby="unkept-work-description"
      className="app-dialog onboarding-dialog fixed m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto p-5 text-left text-(--app-ink) sm:p-6"
      onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}
      onKeyDown={(event) => { if (event.ctrlKey || event.metaKey) event.stopPropagation(); }}>
      <h2 id="unkept-work-title" className="text-lg font-semibold">{copy.unkeptTitle}</h2>
      <p id="unkept-work-description" className="mt-2 text-sm leading-relaxed text-(--app-muted)">{copy.unkeptBody}</p>
      <div className="mt-4 space-y-3" aria-busy={busy}>
        <button type="button" className="app-button-primary min-h-11 w-full px-3 text-sm" disabled={busy} onClick={() => void retry()}>{copy.unkeptRetry}</button>
        <button type="button" className={secondary} disabled={busy} onClick={() => void saveAsFile()}>{copy.exportFile}</button>
        <button type="button" className={secondary} disabled={busy} onClick={onDiscard}>{copy.unkeptDiscard}</button>
        <button type="button" className="app-icon-button min-h-11 w-full text-sm" disabled={busy} onClick={onCancel}>{copy.unkeptCancel}</button>
        {notice ? <p role={notice.tone} className={notice.tone === 'status' ? 'text-sm text-(--app-brand)' : 'text-sm text-red-700'}>{notice.text}</p> : null}
      </div>
    </dialog>
  );
}
