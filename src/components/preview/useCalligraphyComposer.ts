import { useEffect, useState } from 'react';
import { isComposableText } from '../../handwritingFont';
import type { TextComposer } from '../../textLayout';
import type { PoemContentData } from '../../types';

/** Composing writes the whole poem again, so wait for a pause in the typing. */
const TYPING_PAUSE_MS = 120;
/** An input method puts Latin letters in the text for a moment; do not drop 章法 for those. */
const INPUT_METHOD_PAUSE_MS = 1500;

interface SettledPoem {
  poem: PoemContentData;
  composeBody: TextComposer;
}

/**
 * Prepares 章法 for the preview: loads hanzi and the stroke data, then hands
 * back the poem to lay out. While the poem is being edited that is still the
 * previous one, so the preview never falls back to the even layout in between.
 */
export function useCalligraphyComposer(poem: PoemContentData, bodyText: string, enabled: boolean) {
  const [settled, setSettled] = useState<SettledPoem | null>(null);
  const started = settled !== null;

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const pause = !started ? 0 : isComposableText(bodyText) ? TYPING_PAUSE_MS : INPUT_METHOD_PAUSE_MS;
    const timeout = window.setTimeout(() => {
      void import('../../handwriting').then(async (module) => {
        // Offline, characters without data are drawn in the fallback face.
        await module.loadHandwritingGlyphs(bodyText).catch(() => {});
        if (alive) setSettled({ poem, composeBody: module.composeHandwrittenText });
      }).catch(() => {
        // Without the module the preview keeps the even layout.
      });
    }, pause);
    return () => {
      alive = false;
      window.clearTimeout(timeout);
    };
  }, [enabled, poem, bodyText, started]);

  // Forget the poem when 章法 is switched off, so switching it on again starts from the current one.
  useEffect(() => {
    if (enabled) return () => setSettled(null);
    return undefined;
  }, [enabled]);

  return enabled && settled
    ? { ...settled, pending: false }
    : { poem, composeBody: undefined, pending: enabled };
}
