import { useCallback, useEffect, useRef, useState } from 'react';
import type { Language } from '../translations';
import { shareCopy } from './copy';
import { removePublishCredentialsSafely } from './publishProtocol';
import { libraryDeletionCopy } from './libraryDeletionCopy';
import { checkLocalShareStatus, forgetLocalShare, listLocalShares, markLocalShareRevoked, type LocalShare } from './shareLibrary';

export interface UseLocalSharesOptions {
  language: Language;
  /** Loads while true; turning it off clears transient UI state. */
  enabled?: boolean;
  /** Optional in-flight reader shared with the account library. */
  readLocalShares?: () => Promise<LocalShare[]>;
}

/**
 * Shares this browser published, with their private removal keys, and the
 * actions that use those keys. Shared by the editor's dialog and the library page.
 */
export function useLocalShares({ language, enabled = true, readLocalShares = listLocalShares }: UseLocalSharesOptions) {
  const copy = shareCopy[language];
  const [records, setRecords] = useState<LocalShare[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [action, setAction] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [removedId, setRemovedId] = useState('');
  const [confirmingId, setConfirmingId] = useState('');
  const [exposedKey, setExposedKey] = useState<string | null>(null);
  const loadTicket = useRef(0);

  const refresh = useCallback(async () => {
    const ticket = ++loadTicket.current;
    setLoading(true);
    setError('');
    try {
      const all = await readLocalShares();
      if (ticket === loadTicket.current) setRecords(all);
    } catch {
      if (ticket === loadTicket.current) setError(copy.recoveryStorageUnavailable);
    } finally {
      if (ticket === loadTicket.current) {
        setLoading(false);
        setLoaded(true);
      }
    }
  }, [copy.recoveryStorageUnavailable, readLocalShares]);

  useEffect(() => {
    if (enabled) {
      void refresh();
    } else {
      setError('');
      setNotice('');
      setConfirmingId('');
      setExposedKey(null);
    }
    // A late load must not overwrite state after the caller stops listening.
    const tickets = loadTicket;
    return () => { tickets.current++; };
  }, [enabled, refresh]);

  const check = async (share: LocalShare) => {
    if (action) return;
    setAction(share.id);
    setError('');
    try {
      const status = await checkLocalShareStatus(share);
      setRecords(await listLocalShares());
      // Do not leave the misleading "Published" status in IndexedDB after a
      // 404 or missing image. The key is deliberately retained for recovery.
      if (status !== 'published') setError(copy.libraryNotConfirmed + ' (' + share.id + ')');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : copy.loadError);
    } finally {
      setAction('');
    }
  };

  // A committed local removal must not be undone by an older reader.
  const finishRemoval = (share: LocalShare) => {
    ++loadTicket.current;
    setLoading(false);
    setRecords((current) => current.filter((item) => item.id !== share.id));
    setExposedKey(null);
    setRemovedId(share.id);
  };

  const forget = async (share: LocalShare) => {
    if (action) return;
    setConfirmingId('');
    setAction(share.id);
    setError('');
    setNotice('');
    try {
      await forgetLocalShare(share.id, share.deleteToken);
      removePublishCredentialsSafely(share.id, share.deleteToken);
      finishRemoval(share);
      setNotice(libraryDeletionCopy[language].forgotten);
    } catch {
      setError(libraryDeletionCopy[language].forgetFailed);
    } finally {
      setAction('');
    }
  };

  const remove = async (share: LocalShare) => {
    if (action) return;
    setConfirmingId('');
    setAction(share.id);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/shares/' + encodeURIComponent(share.id), {
        method: 'DELETE', headers: { 'X-Share-Delete-Token': share.deleteToken },
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      // The remote DELETE succeeded. If browser storage fails, keep the
      // local record visible for an explicit cleanup retry, not a false
      // remote failure. The server DELETE is idempotent.
      try {
        await markLocalShareRevoked(share.id, share.deleteToken);
      } catch {
        setError(libraryDeletionCopy[language].forgetFailed);
        return;
      }
      removePublishCredentialsSafely(share.id, share.deleteToken);
      finishRemoval(share);
      setNotice(libraryDeletionCopy[language].deleted);
    } catch (caught) {
      const detail = caught instanceof Error ? caught.message : '';
      setError(copy.recoveryRevokeFailed + (detail ? ' (' + detail + ')' : ''));
    } finally {
      setAction('');
    }
  };

  /** Copies a link or, with `revealId`, a private key; the key is shown on request only if the clipboard is denied. */
  const copyText = async (value: string, revealId?: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Never append the private key to a public URL or browser history.
      if (revealId) setExposedKey(revealId);
      else setError(copy.copyFailed);
      return false;
    }
  };

  return {
    records, loading, loaded, action, error, notice, removedId, confirmingId, setConfirmingId, exposedKey,
    refresh, check, remove, forget, copyText,
  };
}

export type LocalSharesState = ReturnType<typeof useLocalShares>;
