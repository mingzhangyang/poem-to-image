import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function getFocusableElements(container: HTMLElement) {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) => !element.hasAttribute('aria-hidden'),
  );
}

interface UseDialogA11yOptions {
  isOpen: boolean;
  dialogRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}

export function useDialogA11y({ isOpen, dialogRef, onClose }: UseDialogA11yOptions) {
  // Keep a current callback without restarting the focus trap on every parent render.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const dialog = dialogRef.current;

    if (!dialog) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    const previousActiveElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';

    const focusInitialElement = () => {
      const focusable = getFocusableElements(dialog);
      const target = focusable[0] ?? dialog;
      target.focus();
    };

    const focusRaf = window.requestAnimationFrame(focusInitialElement);

    const handleKeyDown = (event: KeyboardEvent) => {
      // A native modal owns the keyboard even when Tab moves focus to BODY
      // or browser chrome. Modeless dialogs must not disable this trap.
      const otherNativeModal = Array.from(document.querySelectorAll('dialog:modal')).some(
        (modal) => modal !== dialog && !modal.contains(dialog),
      );
      if (otherNativeModal) return;

      // A custom sign-in dialog may also temporarily sit above the drawer.
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const activeDialog = active?.closest('dialog[open], [role="dialog"][aria-modal="true"]');
      if (activeDialog && activeDialog !== dialog && !activeDialog.contains(dialog)) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab') {
        return;
      }

      const focusable = getFocusableElements(dialog);

      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey) {
        if (active === first || !dialog.contains(active)) {
          event.preventDefault();
          last.focus();
        }
        return;
      }

      if (active === last || !dialog.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.cancelAnimationFrame(focusRaf);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousActiveElement?.focus();
    };
  }, [dialogRef, isOpen]);
}
