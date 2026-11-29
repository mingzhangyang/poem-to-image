import { useEffect, useId, useRef, type ReactNode } from 'react';

interface Props {
  /** Whether this row is asking for confirmation. Callers keep at most one row confirming. */
  confirming: boolean;
  onRequest: () => void;
  onConfirm: () => void;
  onCancel: () => void;
  disabled?: boolean;
  /** Content of the button that starts the removal. */
  trigger: ReactNode;
  triggerClassName: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
}

/**
 * Inline two-step confirmation for removing a share. It replaces the button in
 * place instead of opening a nested modal inside the share dialog, which would
 * have to coordinate focus trapping and Escape with `useDialogA11y`.
 */
export function RevokeConfirm({
  confirming, onRequest, onConfirm, onCancel, disabled = false,
  trigger, triggerClassName, message, confirmLabel, cancelLabel,
}: Props) {
  const messageId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  useEffect(() => {
    if (confirming) {
      // Start on Cancel so a stray Enter never removes the share.
      cancelRef.current?.focus();
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      triggerRef.current?.focus();
    }
  }, [confirming]);

  const cancel = () => {
    restoreFocus.current = true;
    onCancel();
  };

  if (!confirming) {
    return (
      <button ref={triggerRef} type="button" onClick={onRequest} disabled={disabled} className={triggerClassName}>
        {trigger}
      </button>
    );
  }

  return (
    <div role="group" aria-labelledby={messageId}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        // Close only this confirmation, not the surrounding dialog.
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }}
      className="basis-full space-y-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-900">
      <p id={messageId}>{message}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onConfirm} disabled={disabled}
          className="rounded-lg bg-red-700 px-3 py-1.5 font-semibold text-white hover:bg-red-800 disabled:opacity-50">
          {confirmLabel}
        </button>
        <button ref={cancelRef} type="button" onClick={cancel}
          className="app-button-secondary rounded-lg px-3 py-1.5">
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}
