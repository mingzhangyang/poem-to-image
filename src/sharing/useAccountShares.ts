import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppAuth } from '../context/auth';
import type { Language } from '../translations';
import {
  claimShares, fetchAccountShare, fetchAccountShares, fetchOwnedShareIds, readOwnedElsewhere, rememberOwnedElsewhere,
  requestGalleryListing, revokeAccountShare, withdrawGalleryListing,
  AccountShareError, type AccountShare,
} from './accountSharesApi';
import { shareCopy } from './copy';
import { galleryCopy } from './galleryCopy';
import { libraryDeletionCopy } from './libraryDeletionCopy';
import { quotaCopy } from './quotaCopy';
import { removePublishCredentialsSafely } from './publishProtocol';
import { checkLocalShareStatus, listLocalShares, markLocalShareRevokedSafely, type LocalShare } from './shareLibrary';

export interface UseAccountSharesOptions {
  language: Language;
  /** The library route's selected share, if any. */
  detailId?: string;
  /** Reports which share IDs belong to the account, so callers can hide them from local lists. */
  onAccountIds?: (ids: ReadonlySet<string>) => void;
  /** Disables actions while the caller is busy. */
  disabled?: boolean;
  /** Optional in-flight reader shared with the browser library. */
  readLocalShares?: () => Promise<LocalShare[]>;
  onUsageChange?: () => void;
}

/**
 * State and actions for the signed-in account's shares. Mount it under a
 * component keyed by user ID so loads and mutations never cross accounts.
 */
export function useAccountShares({ language, detailId, onAccountIds, disabled = false, readLocalShares = listLocalShares, onUsageChange }: UseAccountSharesOptions) {
  const { getToken } = useAppAuth();
  const copy = shareCopy[language];
  const gallery = galleryCopy[language];
  const [shares, setShares] = useState<AccountShare[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [detailLookup, setDetailLookup] = useState<{ id: string; share: AccountShare | null; error: string } | null>(null);
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [removedId, setRemovedId] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [unclaimed, setUnclaimed] = useState<LocalShare[]>([]);
  const [localById, setLocalById] = useState<Map<string, LocalShare>>(new Map());
  const [loadFailed, setLoadFailed] = useState(false);
  const [ownershipLoading, setOwnershipLoading] = useState(true);
  const [loadDiagnostic, setLoadDiagnostic] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [confirmingId, setConfirmingId] = useState('');
  const loadTicket = useRef(0);
  // A page may have been read before a concurrent mutation completed. Only
  // retain overrides for that request; future pages can use fresh server data.
  const pageMutations = useRef<Map<string, AccountShare['galleryStatus'] | null> | null>(null);
  const active = useRef(false);
  const knownOwned = useRef(new Set<string>());
  const onAccountIdsRef = useRef(onAccountIds);
  useEffect(() => { onAccountIdsRef.current = onAccountIds; }, [onAccountIds]);

  const load = useCallback(async () => {
    if (!active.current) return;
    const ticket = ++loadTicket.current;
    setLoadFailed(false);
    setLoadDiagnostic('');
    setOwnershipLoading(true);
    // The confirmed account list is independent of the browser's private keys.
    // Start both immediately and reveal the account page as soon as it arrives.
    setUnclaimed([]);
    let local: LocalShare[] = [];
    const pageTask = fetchAccountShares(getToken).then((page) => {
      if (ticket !== loadTicket.current) return;
      for (const share of page.shares) knownOwned.current.add(share.id);
      setShares(page.shares);
      setNextCursor(page.nextCursor);
      setDetailLookup(null);
      setDetailAttempt((attempt) => attempt + 1);
    });
    const ownedTask = readLocalShares().catch(() => [] as LocalShare[]).then(async (records) => {
      local = records;
      if (ticket !== loadTicket.current) return new Set<string>();
      setLocalById(new Map(local.map((share) => [share.id, share])));
      // The first page does not show every share, including revoked shares.
      return local.length ? fetchOwnedShareIds(getToken, local.map((share) => share.id)) : new Set<string>();
    });
    const [pageResult, ownedResult] = await Promise.allSettled([pageTask, ownedTask]);
    if (ticket !== loadTicket.current) return;
    // Keep local recovery available if the account page itself failed. Only
    // hide keys after a successful lookup for the current account.
    if (pageResult.status === 'fulfilled' && ownedResult.status === 'fulfilled') {
      for (const id of ownedResult.value) knownOwned.current.add(id);
    }
    const failure = pageResult.status === 'rejected' ? pageResult
      : ownedResult.status === 'rejected' ? ownedResult : null;
    if (failure) {
      setLoadFailed(true);
      setLoadDiagnostic(failure.reason instanceof AccountShareError ? failure.reason.message : 'NETWORK_OR_RESPONSE_ERROR');
    }
    const elsewhere = readOwnedElsewhere();
    const owned = knownOwned.current;
    setUnclaimed(local.filter((share) => share.state === 'published'
      && !owned.has(share.id) && !elsewhere.has(share.id)));
    onAccountIdsRef.current?.(new Set(owned));
    setOwnershipLoading(false);
  }, [getToken, readLocalShares]);

  useEffect(() => {
    active.current = true;
    setShares(null);
    setUnclaimed([]);
    setLocalById(new Map());
    // StrictMode replays setup/cleanup synchronously. Start the parallel
    // reads only for the surviving setup, rather than issuing a stale GET.
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) void load(); });
    // Invalidate in-flight loads and prevent old-account mutations from reloading.
    const tickets = loadTicket;
    const lifetime = active;
    return () => { cancelled = true; lifetime.current = false; tickets.current++; };
  }, [load]);

  // Keep the separately fetched item outside the paginated list, so loading
  // subsequent pages preserves their order and cursor, without duplicates.
  const needsDetail = !!detailId && !!nextCursor && shares !== null && !loadFailed && !ownershipLoading
    && removedId !== detailId && !shares.some((share) => share.id === detailId);
  useEffect(() => {
    setDetailLookup(null);
    if (!needsDetail || !detailId) return;
    let cancelled = false;
    void fetchAccountShare(getToken, detailId).then((share) => {
      if (cancelled) return;
      knownOwned.current.add(share.id);
      onAccountIdsRef.current?.(new Set(knownOwned.current));
      setUnclaimed((current) => current.filter((item) => item.id !== share.id));
      setDetailLookup({ id: detailId, share, error: '' });
    }).catch((caught: unknown) => {
      if (cancelled) return;
      const error = caught instanceof AccountShareError ? caught.message : 'NETWORK_OR_RESPONSE_ERROR';
      setDetailLookup({ id: detailId, share: null, error: error === 'NOT_FOUND' ? '' : error });
    });
    return () => { cancelled = true; };
  }, [detailId, needsDetail, getToken, detailAttempt]);

  const detail = needsDetail && detailLookup?.id === detailId ? detailLookup : null;
  const detailLoading = needsDetail && !detail;
  const detailError = detail?.error ?? '';
  const retryDetail = () => {
    setDetailLookup(null);
    setDetailAttempt((attempt) => attempt + 1);
  };

  const loadMore = async () => {
    if (!nextCursor || ownershipLoading || loadingMore || pageMutations.current) return;
    const ticket = loadTicket.current;
    const mutations = new Map<string, AccountShare['galleryStatus'] | null>();
    pageMutations.current = mutations;
    setLoadingMore(true);
    setError('');
    try {
      const page = await fetchAccountShares(getToken, nextCursor);
      if (ticket !== loadTicket.current) return;
      // Snapshot the reconciliation before scheduling the React update. A
      // later mutation will update the merged list through its own setter.
      const incoming = page.shares.flatMap((share) => {
        const status = mutations.get(share.id);
        if (status === null) return []; // Successfully revoked during this request.
        return [status === undefined ? share : { ...share, galleryStatus: status }];
      });
      setShares((current) => {
        const seen = new Set(current?.map((share) => share.id));
        return [...(current ?? []), ...incoming.filter((share) => !seen.has(share.id))];
      });
      setNextCursor(page.nextCursor);
    } catch {
      if (ticket === loadTicket.current) setError(gallery.accountLoadError);
    } finally {
      pageMutations.current = null;
      setLoadingMore(false);
    }
  };

  const run = async (id: string, action: () => Promise<void>, failure: string) => {
    if (busy || disabled || ownershipLoading) return;
    setBusy(id);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error && caught.message === 'NOT_PERMANENT' ? gallery.needsPermanent : failure);
    } finally {
      setBusy('');
      if (active.current) onUsageChange?.();
    }
  };

  /** Claims `targets` (by default every unclaimed local share) for this account. */
  const claimAll = (targets: LocalShare[] = unclaimed) => run('claim', async () => {
    const { claimed, ownedElsewhere, quotaRejected = [] } = await claimShares(getToken, targets);
    if (!active.current) return;
    rememberOwnedElsewhere(ownedElsewhere);
    for (const id of claimed) knownOwned.current.add(id);
    onAccountIdsRef.current?.(new Set(knownOwned.current));
    // Neither claimed nor held elsewhere: the share was revoked or expired, or
    // the key no longer matches. Re-check it so its local state stops saying
    // "published" and the banner does not offer it again.
    const settled = new Set([...claimed, ...ownedElsewhere]);
    const blocked = new Set(quotaRejected);
    const unavailable = targets.filter((share) => !settled.has(share.id) && !blocked.has(share.id));
    setUnclaimed((current) => current.filter((share) => !settled.has(share.id)));
    const messages = [];
    if (claimed.length) messages.push(gallery.linked);
    if (ownedElsewhere.length) messages.push(gallery.claimOwnedElsewhere.replace('{count}', String(ownedElsewhere.length)));
    if (blocked.size) messages.push(quotaCopy[language].claimRejected);
    if (unavailable.length) messages.push(gallery.claimUnavailable.replace('{count}', String(unavailable.length)));
    setNotice(messages.join(' '));
    await Promise.all(unavailable.map((share) => checkLocalShareStatus(share).catch(() => null)));
    await load();
  }, gallery.claimFailed);

  const revoke = (share: AccountShare) => {
    setConfirmingId('');
    void run(share.id, async () => {
      await revokeAccountShare(getToken, share.id);
      // Retire this browser's copy of the key too, so it is not offered again.
      const local = localById.get(share.id);
      if (local) {
        await markLocalShareRevokedSafely(share.id, local.deleteToken);
        removePublishCredentialsSafely(share.id, local.deleteToken);
      }
      pageMutations.current?.set(share.id, null);
      setRemovedId(share.id);
      setShares((current) => current?.filter((item) => item.id !== share.id) ?? null);
      setDetailLookup((current) => current?.id === share.id ? null : current);
      setNotice(libraryDeletionCopy[language].deleted);
    }, copy.revokeError);
  };

  const toggleGallery = (share: AccountShare) => void run(share.id, async () => {
    const status = isInGallery(share)
      ? await withdrawGalleryListing(getToken, share.id)
      : await requestGalleryListing(getToken, share.id);
    pageMutations.current?.set(share.id, status);
    setShares((current) => current?.map((item) => (item.id === share.id ? { ...item, galleryStatus: status } : item)) ?? null);
    setDetailLookup((current) => current?.share?.id === share.id
      ? { ...current, share: { ...current.share, galleryStatus: status } } : current);
  }, gallery.actionFailed);

  const copyLink = async (share: AccountShare) => {
    try {
      await navigator.clipboard.writeText(new URL(share.url, window.location.origin).toString());
      setCopiedId(share.id);
    } catch {
      setError(copy.copyFailed);
    }
  };

  return {
    shares, detailShare: detail?.share ?? null, detailLoading, detailError, retryDetail,
    nextCursor, loadingMore, ownershipLoading, unclaimed, loadFailed, loadDiagnostic,
    // Do not allow destructive actions before local removal keys are read.
    busy: busy || (ownershipLoading ? 'loading' : ''), error, notice, copiedId,
    confirmingId, setConfirmingId, load, loadMore, claimAll, revoke, toggleGallery, copyLink,
  };
}

export type AccountSharesState = ReturnType<typeof useAccountShares>;

/** Formats a D1 UTC timestamp (`YYYY-MM-DD HH:MM:SS`) as a local date. */
export function formatShareDate(value: string, language: Language): string {
  const date = new Date(value.replace(' ', 'T') + 'Z');
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(language, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function isInGallery(share: AccountShare): boolean {
  return share.galleryStatus === 'pending' || share.galleryStatus === 'listed';
}
