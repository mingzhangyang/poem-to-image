import { useState } from 'react';
import { MoreHorizontal, Trash2 } from 'lucide-react';
import { shareCopy } from '../../sharing/copy';
import { libraryDeletionCopy } from '../../sharing/libraryDeletionCopy';
import { RevokeConfirm } from '../../sharing/RevokeConfirm';
import type { Language } from '../../translations';

interface Props {
  language: Language;
  title: string;
  compact?: boolean;
  disabled: boolean;
  onDelete: () => void;
  onForget?: () => void;
}

/** The collection and detail share the same destructive actions, but
 * collection buttons are siblings of the artwork link, never nested in it. */
export function LibraryDeleteActions({ language, title, compact = false, disabled, onDelete, onForget }: Props) {
  const copy = libraryDeletionCopy[language];
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'delete' | 'forget' | null>(null);
  const cancel = () => setMode(null);
  const triggerClass = 'inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-sm text-red-800 disabled:opacity-50';
  const panel = (
    <div className={compact ? 'library-card-action-panel' : 'flex flex-wrap gap-2 border-t border-(--app-line) pt-4'}>
      {mode !== 'forget' ? <RevokeConfirm confirming={mode === 'delete'} disabled={disabled}
        onRequest={() => setMode('delete')} onCancel={cancel}
        onConfirm={() => { cancel(); onDelete(); }} triggerClassName={triggerClass}
        trigger={<><Trash2 size={15} aria-hidden="true" />{copy.delete}</>}
        message={copy.confirmDelete} confirmLabel={copy.deleteAction} cancelLabel={shareCopy[language].cancel} /> : null}
      {onForget && mode !== 'delete' ? <RevokeConfirm confirming={mode === 'forget'} disabled={disabled}
        onRequest={() => setMode('forget')} onCancel={cancel}
        onConfirm={() => { cancel(); onForget(); }}
        triggerClassName="library-secondary min-h-11 rounded-lg px-3 py-2 text-sm disabled:opacity-50"
        trigger={copy.forget} message={copy.confirmForget}
        confirmLabel={copy.forgetAction} cancelLabel={shareCopy[language].cancel} /> : null}
    </div>
  );
  if (!compact) return panel;
  return (
    <>
      <button type="button" className="library-card-action-trigger" aria-expanded={open}
        aria-label={copy.actions + ': ' + title} title={copy.actions}
        disabled={disabled} onClick={() => { setOpen(!open); cancel(); }}>
        <MoreHorizontal size={20} aria-hidden="true" />
      </button>
      {open ? panel : null}
    </>
  );
}
