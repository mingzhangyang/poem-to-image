import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type FocusEvent, type ReactNode } from 'react';
import { isValidLanguage, type Language } from '../translations';
import { readPreferredLanguage } from '../hooks/useLang';
import { toastCopy } from './toastCopy';

interface Toast {
  id: number;
  message: string;
  type: 'success' | 'error';
}

interface ToastContextProps {
  showToast: (message: string, type?: 'success' | 'error') => void;
}

const TOAST_DURATION_MS = 3800;

const ToastContext = createContext<ToastContextProps>({ showToast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

function readActiveLanguage(): Language {
  if (typeof document !== 'undefined' && isValidLanguage(document.documentElement.lang)) {
    return document.documentElement.lang;
  }
  return readPreferredLanguage();
}

function supportsPopoverApi(): boolean {
  return typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;
}

type DocumentWithAriaNotify = Document & {
  ariaNotify?: (message: string, options?: { priority?: 'normal' | 'high' }) => void;
};

function supportsAriaNotify(): boolean {
  return typeof document !== 'undefined' && typeof (document as DocumentWithAriaNotify).ariaNotify === 'function';
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [politeAnnouncement, setPoliteAnnouncement] = useState<{ id: number; message: string } | null>(null);
  const [assertiveAnnouncement, setAssertiveAnnouncement] = useState<{ id: number; message: string } | null>(null);
  const [language, setLanguage] = useState<Language>(readActiveLanguage);
  const reduceMotion = useReducedMotion();
  const regionRef = useRef<HTMLDivElement>(null);
  const toastsRef = useRef<Toast[]>(toasts);
  toastsRef.current = toasts;
  const timersRef = useRef<Map<number, number>>(new Map());
  const pausedRef = useRef<Set<number>>(new Set());
  const nextIdRef = useRef(1);
  const lastPromotedIdRef = useRef<number | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const popoverSupported = supportsPopoverApi();
  const ariaNotifySupported = supportsAriaNotify();

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const syncLanguage = () => setLanguage(readActiveLanguage());
    syncLanguage();
    const observer = new MutationObserver(syncLanguage);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    return () => observer.disconnect();
  }, []);

  const clearTimer = useCallback((id: number) => {
    const handle = timersRef.current.get(id);
    if (handle !== undefined) {
      window.clearTimeout(handle);
      timersRef.current.delete(id);
    }
  }, []);

  const removeToast = useCallback((id: number, restoreFocus = false) => {
    clearTimer(id);
    pausedRef.current.delete(id);
    const current = toastsRef.current;
    const index = current.findIndex((item) => item.id === id);
    const nextRemaining = current.filter((item) => item.id !== id);
    setToasts(nextRemaining);
    if (!nextRemaining.some((item) => item.type === 'success')) setPoliteAnnouncement(null);
    if (!nextRemaining.some((item) => item.type === 'error')) setAssertiveAnnouncement(null);

    if (restoreFocus) {
      window.requestAnimationFrame(() => {
        const region = regionRef.current;
        if (nextRemaining.length > 0 && region) {
          const buttons = region.querySelectorAll<HTMLButtonElement>('[data-toast-dismiss]');
          const target = buttons[Math.min(Math.max(index, 0), buttons.length - 1)];
          if (target) {
            target.focus();
            return;
          }
        }
        const previous = previousFocusRef.current;
        previousFocusRef.current = null;
        if (previous?.isConnected && previous.getClientRects().length > 0) {
          previous.focus();
        }
      });
    }
  }, [clearTimer]);

  const scheduleDismiss = useCallback((id: number) => {
    clearTimer(id);
    if (pausedRef.current.has(id)) return;
    const handle = window.setTimeout(() => {
      timersRef.current.delete(id);
      if (pausedRef.current.has(id)) return;
      removeToast(id);
    }, TOAST_DURATION_MS);
    timersRef.current.set(id, handle);
  }, [clearTimer, removeToast]);

  const pauseToast = useCallback((id: number) => {
    pausedRef.current.add(id);
    clearTimer(id);
  }, [clearTimer]);

  const resumeToast = useCallback((id: number, element: HTMLElement | null) => {
    if (element && element.contains(document.activeElement)) return;
    if (!pausedRef.current.delete(id)) return;
    if (toastsRef.current.some((item) => item.id === id)) {
      scheduleDismiss(id);
    }
  }, [scheduleDismiss]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const handle of timers.values()) window.clearTimeout(handle);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    const region = regionRef.current;
    if (!region || !popoverSupported || toasts.length === 0) return;
    const latestId = toasts[toasts.length - 1]!.id;
    const addedNew = latestId !== lastPromotedIdRef.current;
    lastPromotedIdRef.current = latestId;
    region.setAttribute('popover', 'manual');
    try {
      if (!region.matches(':popover-open')) {
        region.showPopover();
      } else if (addedNew && !region.contains(document.activeElement)) {
        // Re-promote above any modal dialog opened since the previous toast.
        region.hidePopover();
        region.showPopover();
      }
    } catch {
      // Ignore if the element is detached during rapid transitions.
    }
  }, [toasts, popoverSupported]);

  const hidePopoverIfEmpty = useCallback(() => {
    const region = regionRef.current;
    if (!region || !popoverSupported || toastsRef.current.length > 0) return;
    try {
      if (region.matches(':popover-open')) region.hidePopover();
    } catch {
      // Ignore if already closed or detached.
    }
  }, [popoverSupported]);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    const id = nextIdRef.current++;
    setLanguage(readActiveLanguage());
    setToasts((prev) => [...prev, { id, message, type }]);
    scheduleDismiss(id);
    if (ariaNotifySupported) {
      (document as DocumentWithAriaNotify).ariaNotify?.(message, {
        priority: type === 'error' ? 'high' : 'normal',
      });
    } else if (type === 'error') {
      setAssertiveAnnouncement({ id, message });
    } else {
      setPoliteAnnouncement({ id, message });
    }
  }, [ariaNotifySupported, scheduleDismiss]);

  const handleRegionFocusCapture = (event: FocusEvent<HTMLDivElement>) => {
    const region = regionRef.current;
    const related = event.relatedTarget;
    if (related instanceof HTMLElement && (!region || !region.contains(related))) {
      previousFocusRef.current = related;
    }
  };

  const copy = toastCopy[language];

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {!ariaNotifySupported ? (
        <div className="sr-only" data-toast-live-region="">
          {(politeAnnouncement || assertiveAnnouncement) ? <p>{copy.region}</p> : null}
          <div aria-live="polite" aria-atomic="true">
            {politeAnnouncement ? <span key={politeAnnouncement.id}>{politeAnnouncement.message}</span> : null}
          </div>
          <div aria-live="assertive" aria-atomic="true">
            {assertiveAnnouncement ? <span key={assertiveAnnouncement.id}>{assertiveAnnouncement.message}</span> : null}
          </div>
        </div>
      ) : null}
      <div
        ref={regionRef}
        role="region"
        aria-label={copy.region}
        onFocusCapture={handleRegionFocusCapture}
        className="app-toast-region"
      >
        <AnimatePresence onExitComplete={hidePopoverIfEmpty}>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
              transition={{ duration: reduceMotion ? 0.01 : 0.18 }}
              onMouseEnter={() => pauseToast(toast.id)}
              onMouseLeave={(event) => resumeToast(toast.id, event.currentTarget)}
              onFocus={() => pauseToast(toast.id)}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  resumeToast(toast.id, null);
                }
              }}
              className={`app-toast pointer-events-auto flex w-full items-center justify-between gap-3 py-2.5 pl-4 pr-2 text-sm font-medium leading-5 ${
                toast.type === 'error' ? 'app-toast-error' : 'app-toast-success'
              }`}
              role={toast.type === 'error' ? 'alert' : 'status'}
              aria-live="off"
            >
              <span className="min-w-0 flex-1 break-words">{toast.message}</span>
              <button
                type="button"
                data-toast-dismiss=""
                onClick={() => removeToast(toast.id, true)}
                className="app-toast-close inline-flex h-10 w-10 shrink-0 items-center justify-center"
                aria-label={copy.dismiss}
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}
