import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { BookOpenText, X } from 'lucide-react';
import type { ContentSectionProps, TranslateFn } from '../types';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { PoemAutofillNotice } from './PoemAutofillNotice';

interface PoemEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  t: TranslateFn;
  content: ContentSectionProps;
}

export function PoemEditorModal({ isOpen, onClose, t, content }: PoemEditorModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y({ isOpen, dialogRef, onClose });

  if (!isOpen) {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      <div className="fixed inset-0 z-[90]">
        <motion.button
          type="button"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-[rgba(20,29,31,0.45)] backdrop-blur-[4px]"
          onClick={onClose}
          aria-label={t('closeControls')}
        />

        <motion.div
          ref={dialogRef}
          initial={{ opacity: 0, scale: 0.96, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 20 }}
          className="relative z-[91] flex h-[100dvh] w-screen flex-col overflow-hidden bg-[linear-gradient(180deg,rgba(255,253,249,0.995),rgba(255,249,241,0.98))] shadow-[0_32px_100px_rgba(26,44,46,0.24)]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="poem-editor-title"
          aria-describedby="poem-editor-description"
          tabIndex={-1}
        >
          <div className="flex items-start justify-between gap-4 border-b border-[rgba(34,48,52,0.06)] px-5 py-5 sm:px-7 lg:px-10">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-(--app-accent-500)">
                {t('content')}
              </div>
              <h2 id="poem-editor-title" className="mt-2 text-2xl font-semibold text-(--app-ink)">{t('poemEditorTitle')}</h2>
              <p id="poem-editor-description" className="mt-2 max-w-2xl text-sm leading-6 text-(--app-accent-500)">{t('poemEditorHint')}</p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[rgba(34,48,52,0.08)] bg-white/80 text-(--app-accent-700) transition-colors hover:bg-(--app-accent-50)"
              aria-label={t('closeControls')}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7 lg:px-10">
            <div className="mx-auto max-w-4xl">
              <div className="mb-5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-(--app-accent-500)">
                <BookOpenText className="h-4 w-4" />
                <span>{t('poemEditorTextSection')}</span>
              </div>

              <PoemAutofillNotice t={t} content={content} className="mb-4" />

              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <label htmlFor="poem-editor-title-input" className="mb-1.5 block text-xs text-(--app-accent-600)">{t('poemTitle')}</label>
                    <input
                      id="poem-editor-title-input"
                      className="app-input text-sm"
                      value={content.poem.title}
                      onChange={(event) => content.onTitleChange(event.target.value)}
                      placeholder={t('poemTitle')}
                    />
                  </div>

                  <div>
                    <label htmlFor="poem-editor-author-input" className="mb-1.5 block text-xs text-(--app-accent-600)">{t('poemAuthor')}</label>
                    <input
                      id="poem-editor-author-input"
                      className="app-input text-sm"
                      value={content.poem.author}
                      onChange={(event) => content.onAuthorChange(event.target.value)}
                      placeholder={t('poemAuthor')}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="poem-editor-body-input" className="mb-1.5 block text-xs text-(--app-accent-600)">{t('poemBody')}</label>
                  <textarea
                    id="poem-editor-body-input"
                    className="app-textarea h-[min(56vh,42rem)] resize-none text-sm leading-7"
                    value={content.poem.body}
                    onChange={(event) => content.onBodyChange(event.target.value)}
                    placeholder={t('enterPoem')}
                  />
                </div>

                <div>
                  <label htmlFor="poem-editor-source-input" className="mb-1.5 block text-xs text-(--app-accent-600)">{t('poemSource')}</label>
                  <input
                    id="poem-editor-source-input"
                    className="app-input text-sm"
                    value={content.poem.sourceNote}
                    onChange={(event) => content.onSourceNoteChange(event.target.value)}
                    placeholder={t('poemSource')}
                  />
                </div>
              </div>
            </div>

          </div>

          <div className="flex justify-end border-t border-[rgba(34,48,52,0.06)] px-5 py-4 sm:px-7">
            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl bg-(--app-accent-700) px-6 py-3 text-sm font-semibold text-white shadow-[0_18px_36px_var(--app-accent-shadow)] transition-colors hover:bg-(--app-accent-800)"
            >
              {t('doneEditingPoem')}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
    ,
    document.body,
  );
}
