import { useEffect, useState, type ReactNode } from 'react';
import { loadEditorDraft, releaseDraftObjectUrls, type LoadedEditorDraft } from '../editorDraftStore';
import { getDraftSafetyMessages } from '../editorDraftMessages';

/**
 * Refuse to mount the editable app until the authoritative draft has loaded.
 * On storage errors, allow retry but never overwrite an unread or corrupt draft.
 */
export function EditorDraftGate({ children }: { children: (draft: LoadedEditorDraft) => ReactNode }) {
  const [loaded, setLoaded] = useState<LoadedEditorDraft | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void loadEditorDraft().then((draft) => {
      if (cancelled) releaseDraftObjectUrls(draft.objectUrls);
      else setLoaded(draft);
    }).catch(() => {
      if (!cancelled) setLoadFailed(true);
    });
    return () => { cancelled = true; };
  }, [loadAttempt]);

  // The normal editor uses the user's selected language. During an IndexedDB
  // failure it is not mounted; use the browser's language for a recovery notice.
  const bootLanguage = typeof navigator !== 'undefined' && navigator.language.startsWith('zh') ? 'zh-CN' : 'en';
  const messages = getDraftSafetyMessages(bootLanguage);
  if (loadFailed) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-5 p-6 text-center">
        <p role="alert" className="max-w-lg text-red-700">{messages.loadFailed}</p>
        <button
          type="button"
          onClick={() => { setLoadFailed(false); setLoadAttempt((current) => current + 1); }}
          className="rounded-lg border border-(--app-accent-300) px-5 py-3"
        >
          {messages.retryLoading}
        </button>
      </main>
    );
  }
  if (!loaded) {
    return <main role="status" className="flex min-h-dvh items-center justify-center p-6">{messages.loading}</main>;
  }
  return children(loaded);
}
