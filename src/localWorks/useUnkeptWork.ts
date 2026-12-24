import { useCallback, useRef, useState } from 'react';

export interface UnkeptWork {
  /** Try to keep the work again; resolves false if it still fails. */
  onRetry: () => Promise<boolean>;
  onDiscard: () => void;
  onCancel: () => void;
}

/**
 * Before another work replaces the current one, keep it or ask. The question
 * appears only when the browser refused to store edited work; the caller waits
 * for the answer and goes on only when `prepareSwitch` resolves true.
 */
export function useUnkeptWork(keepCurrentWork: () => Promise<boolean>) {
  const [answer, setAnswer] = useState<((proceed: boolean) => void) | null>(null);
  const running = useRef<Promise<boolean> | null>(null);

  const prepareSwitch = useCallback((): Promise<boolean> => {
    // Two quick clicks share one check, and one question.
    running.current ??= (async () => {
      if (await keepCurrentWork()) return true;
      return new Promise<boolean>((resolve) => setAnswer(() => resolve));
    })().finally(() => { running.current = null; });
    return running.current;
  }, [keepCurrentWork]);

  const finish = (proceed: boolean) => { setAnswer(null); answer?.(proceed); };
  const unkeptWork: UnkeptWork | null = answer ? {
    onRetry: async () => {
      if (!await keepCurrentWork()) return false;
      finish(true);
      return true;
    },
    onDiscard: () => finish(true),
    onCancel: () => finish(false),
  } : null;
  return { prepareSwitch, unkeptWork };
}
