import { useEffect, useRef, type PointerEvent } from 'react';
import { Download, LayoutTemplate, PencilLine, Sparkles, X } from 'lucide-react';
import type { TranslateFn } from '../types';
import { EditorRouteLink } from './sidebar/EditorRouteLink';

interface OnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartEditing: () => void;
  canLeaveEditor: () => boolean;
  t: TranslateFn;
}

export function OnboardingModal({ isOpen, onClose, onStartEditing, canLeaveEditor, t }: OnboardingModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const startButtonRef = useRef<HTMLButtonElement>(null);
  const pressedOutside = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (isOpen && dialog && !dialog.open) {
      // React's autoFocus runs before the closed dialog can receive focus.
      startButtonRef.current?.setAttribute('autofocus', '');
      dialog.showModal();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const steps = [
    { icon: LayoutTemplate, label: t('builtInBackgrounds') },
    { icon: PencilLine, label: t('content') },
    { icon: Download, label: t('exportImage') },
  ];
  const isOutside = (event: PointerEvent<HTMLDialogElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return event.clientX < bounds.left || event.clientX > bounds.right
      || event.clientY < bounds.top || event.clientY > bounds.bottom;
  };

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog onboarding-dialog fixed m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[29rem] overflow-y-auto p-0 text-left"
      aria-labelledby="onboarding-modal-title"
      aria-describedby="onboarding-modal-description"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onPointerDown={(event) => { pressedOutside.current = isOutside(event); }}
      onPointerUp={(event) => {
        if (pressedOutside.current && isOutside(event)) onClose();
        pressedOutside.current = false;
      }}
    >
      <div className="relative p-5 sm:p-7 [@media(max-height:32rem)]:px-4 [@media(max-height:32rem)]:py-3">
        <button
          type="button"
          onClick={onClose}
          className="app-icon-button absolute right-3 top-3 inline-flex h-11 w-11 items-center justify-center text-(--app-accent-600)"
          aria-label={t('closeControls')}
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </button>

        <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-(--app-radius-card) bg-(--app-accent-100) text-(--app-brand) [@media(max-height:32rem)]:hidden">
          <Sparkles aria-hidden="true" className="h-5 w-5" />
        </div>
        <h1 id="onboarding-modal-title" className="pr-9 text-2xl font-bold leading-tight tracking-tight text-(--app-ink) [@media(max-height:32rem)]:text-xl">
          {t('onboardingWelcome')}
        </h1>
        <p id="onboarding-modal-description" className="mt-2 text-sm leading-relaxed text-(--app-accent-700) [@media(max-height:32rem)]:mt-1">
          {t('onboardingSubtitle')}
        </p>

        <div className="app-soft-surface mt-5 p-3 sm:p-4 [@media(max-height:32rem)]:mt-3 [@media(max-height:32rem)]:p-2">
          <h2 className="text-xs font-semibold text-(--app-accent-800)">{t('onboardingWorkflowTitle')}</h2>
          <ol className="mt-3 grid grid-cols-3 gap-2 [@media(max-height:32rem)]:mt-2">
            {steps.map(({ icon: Icon, label }, index) => (
              <li key={label} className="flex min-w-0 flex-col items-center gap-1.5 text-center">
                <span className="relative grid h-9 w-9 place-items-center rounded-xl bg-white text-(--app-accent-700) [@media(max-height:32rem)]:h-7 [@media(max-height:32rem)]:w-7">
                  <Icon aria-hidden="true" className="h-4 w-4" />
                  <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-(--app-accent-700) text-[10px] font-bold text-white">{index + 1}</span>
                </span>
                <span className="break-words text-xs font-medium leading-snug text-(--app-accent-800)">{label}</span>
              </li>
            ))}
          </ol>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-(--app-accent-600) [@media(max-height:32rem)]:mt-2"><EditorRouteLink to="/pricing" canLeaveEditor={canLeaveEditor} className="app-accent-link underline underline-offset-2">{t('onboardingPricingNote')}</EditorRouteLink></p>
        <button
          type="button"
          ref={startButtonRef}
          onClick={onStartEditing}
          className="app-button-primary mt-4 min-h-11 w-full px-4 py-3 text-sm [@media(max-height:32rem)]:mt-2"
        >
          {t('onboardingStart')}
        </button>
      </div>
    </dialog>
  );
}
