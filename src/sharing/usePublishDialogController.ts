import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { useAppAuth } from '../context/auth';
import type { Language } from '../translations';
import { shareCopy } from './copy';
import { claimShares, requestGalleryListing } from './accountSharesApi';
import { removePublishCredentialsSafely } from './publishProtocol';
import { markLocalSharePublished, markLocalShareRevokedSafely } from './shareLibrary';
import { useLocalShares } from './useLocalShares';
import type { PublishedShare } from './publishArtwork';
import { useShareEntitlements } from './useShareEntitlements';
import { quotaCopy } from './quotaCopy';
import { abortable } from '../cloudProjects/abortable';
import type { ShareExpiry } from './shareEntitlements';

export interface PublishDialogProps {
  language: Language;
  isOpen: boolean;
  onClose: () => void;
  publish: (expiry: ShareExpiry, getAuthorization: () => Promise<string | null>, publicationUserId: string | null) => Promise<PublishedShare>;
  initialLibrary?: boolean;
}

/** One owner for the dialog's lifetime, publication intent, credentials and recovery. */
export function usePublishDialogController({ language, isOpen, onClose, publish, initialLibrary = false }: PublishDialogProps) {
  const copy = shareCopy[language];
  const auth = useAppAuth();
  const { isLoaded, isSignedIn, userId } = auth;
  const activeAccountId = isLoaded && isSignedIn ? userId : null;
  const authRef = useRef(auth);
  useLayoutEffect(() => { authRef.current = auth; }, [auth]);
  const publishIntentRef = useRef<{ userId: string | null; submitToGallery: boolean; expiry: ShareExpiry } | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const recoveryKeyRef = useRef<HTMLInputElement>(null);
  const inFlightRef = useRef(false);
  const [result, setResult] = useState<PublishedShare | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [selection, setSelection] = useState<{ userId: string | null; expiry: ShareExpiry } | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [revoked, setRevoked] = useState(false);
  const [copied, setCopied] = useState(false);
  const [recoveryCopied, setRecoveryCopied] = useState(false);
  const [backupConfirmed, setBackupConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [showLibrary, setShowLibrary] = useState(initialLibrary);
  const [submitToGallery, setSubmitToGallery] = useState(false);
  const policy = useShareEntitlements(isOpen && !showLibrary && !result);
  const allowedExpiries: readonly ShareExpiry[] = activeAccountId ? policy.data?.allowedExpiries ?? [] : ['7d'];
  const expiry = selection?.userId === activeAccountId && allowedExpiries.includes(selection.expiry)
    ? selection.expiry : policy.data?.defaultExpiry ?? (activeAccountId ? '30d' : '7d');
  const setExpiry = (value: ShareExpiry) => setSelection({ userId: activeAccountId, expiry: value });
  const canPublish = isLoaded && (!isSignedIn || (!!activeAccountId && !!policy.data)) && !publishing;
  useEffect(() => { setSelection(null); setSubmitToGallery(false); }, [activeAccountId, isOpen]);
  // What happened after a confirmed publication: saving it to the signed-in
  // account, and the optional gallery submission (which needs the account).
  // `pending` while the requests run in the background; the result page and
  // closing the dialog never wait for them.
  const [afterPublish, setAfterPublish] = useState<
    { pending: true } | { pending: false; linked: boolean; gallery: 'submitted' | 'failed' | 'pending' | 'rejected' | null } | null
  >(null);
  const [accountOwnership, setAccountOwnership] = useState<{ userId: string; ids: ReadonlySet<string> } | null>(null);
  // Bumped whenever an account publication outcome becomes stale (dialog
  // closed or unmounted, a new publication started), so a late response
  // cannot write a notice that belongs to an earlier publication.
  const afterPublishRef = useRef(0);
  const discardAfterPublish = () => {
    afterPublishRef.current += 1;
    setAfterPublish(null);
  };

  useEffect(() => () => { afterPublishRef.current += 1; }, []);

  // A live share without persistent revocation credentials cannot be dismissed
  // accidentally. The user must first confirm an independent backup or revoke.
  const unresolved = !!(result?.recoveryRequired || result?.statusUnknown);
  // Uncertain publications already have a committed IndexedDB owner record.
  // Only failed local publication-state persistence requires external backup.
  const needsBackup = !!result?.recoveryRequired && !backupConfirmed;
  const local = useLocalShares({ language, enabled: isOpen && showLibrary });
  const { records, action: libraryAction, exposedKey } = local;
  const canClose = !inFlightRef.current && !publishing && !recoveryBusy
    && !libraryAction && !needsBackup;
  const close = () => { if (canClose) onClose(); };
  // Only a successful lookup for the current account may hide local keys.
  const localRecords = records.filter((share) => !activeAccountId
    || accountOwnership?.userId !== activeAccountId || !accountOwnership.ids.has(share.id));
  useDialogA11y({ isOpen, dialogRef, onClose: close });

  useEffect(() => {
    setAccountOwnership(null);
  }, [activeAccountId, showLibrary]);

  useEffect(() => {
    if (isOpen) {
      setShowLibrary(initialLibrary);
    } else {
      setResult(null);
      setRevoked(false);
      setCopied(false);
      setRecoveryCopied(false);
      setBackupConfirmed(false);
      setError('');
      setSubmitToGallery(false);
      afterPublishRef.current += 1;
      setAfterPublish(null);
      setAccountOwnership(null);
      publishIntentRef.current = null;
    }
  }, [isOpen, initialLibrary]);


  /** Start claiming the share (and the optional gallery submission) without
   * blocking the caller. Only the latest publication may report its outcome. */
  const startAccountPublication = (published: PublishedShare) => {
    const intent = publishIntentRef.current;
    const ticket = ++afterPublishRef.current;
    if (!intent?.userId) {
      setAfterPublish(null);
      return;
    }
    setAfterPublish({ pending: true });
    void completeAccountPublication(published, { userId: intent.userId, submitToGallery: intent.submitToGallery }).then((outcome) => {
      if (ticket === afterPublishRef.current) setAfterPublish({ pending: false, ...outcome });
    });
  };

  const completeAccountPublication = async (
    published: PublishedShare, intent: { userId: string; submitToGallery: boolean },
  ): Promise<{ linked: boolean; gallery: 'submitted' | 'failed' | 'pending' | 'rejected' | null }> => {
    // A recovery may happen after a session change. Never claim or submit on
    // behalf of a different account; show the existing failure notice instead.
    const getPublicationToken = async () => {
      const current = authRef.current;
      if (!current.isSignedIn || current.userId !== intent.userId) return null;
      const token = await current.getToken();
      return authRef.current.isSignedIn && authRef.current.userId === intent.userId ? token : null;
    };
    // Both requests time out (accountSharesApi), which counts as a failure:
    // the creator can add the share or resubmit it from the library.
    let linked: boolean;
    let galleryOutcome: 'submitted' | 'failed' | 'pending' | 'rejected' | null = null;
    try {
      linked = (await claimShares(getPublicationToken, [published])).claimed.includes(published.id);
    } catch {
      linked = false;
    }
    if (intent.submitToGallery) {
      try {
        if (!linked) throw new Error('NOT_LINKED');
        const status = await requestGalleryListing(getPublicationToken, published.id);
        galleryOutcome = status === 'listed' ? 'submitted' : status === 'none' ? 'failed' : status;
      } catch {
        // The share itself is live; the creator can resubmit from the library.
        galleryOutcome = 'failed';
      }
    }
    return { linked, gallery: galleryOutcome };
  };

  const handlePublish = async () => {
    if (inFlightRef.current) return;
    // An uncertain publication retries the original ID and account intent.
    if (!result?.statusUnknown) {
      if (!canPublish) return;
      publishIntentRef.current = { userId: activeAccountId,
        submitToGallery: !!activeAccountId && submitToGallery && expiry === 'never', expiry };
    }
    const intent = publishIntentRef.current;
    if (!intent) return;
    const sameSession = () => {
      const current = authRef.current;
      return current.isLoaded && (intent.userId === null ? !current.isSignedIn
        : current.isSignedIn && current.userId === intent.userId);
    };
    const getAuthorization = async () => {
      if (!sameSession()) throw new Error('SHARE_AUTH_REQUIRED');
      if (intent.userId === null) return null;
      const token = await abortable(authRef.current.getToken(), AbortSignal.timeout(15_000)).catch(() => null);
      if (!token || !sameSession()) throw new Error('SHARE_AUTH_REQUIRED');
      return token;
    };
    inFlightRef.current = true;
    setPublishing(true);
    setError('');
    discardAfterPublish();
    try {
      const published = await publish(intent.expiry, getAuthorization, intent.userId);
      setResult(published);
      if (!published.statusUnknown && !published.recoveryRequired) {
        startAccountPublication(published);
      }
    } catch (caught) {
      const code = caught instanceof Error ? caught.message : '';
      setError(code === 'SHARE_AUTH_REQUIRED' ? quotaCopy[language].auth
        : code === 'RATE_LIMITED' ? copy.limitError
        : code === 'PAYLOAD_TOO_LARGE' || code === 'IMAGE_TOO_LARGE' ? copy.sizeError
          : code === 'STORAGE_UNAVAILABLE' ? copy.recoveryStorageUnavailable
            : code === 'STORAGE_UNAVAILABLE_REVOKED' ? copy.recoveryStorageRolledBack
              : copy.publishError);
    } finally {
      inFlightRef.current = false;
      setPublishing(false);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.url);
      setCopied(true);
    } catch {
      urlRef.current?.focus();
      urlRef.current?.select();
    }
  };

  const handleCopyRecovery = async () => {
    if (!unresolved || !result) return;
    try {
      // The token must NEVER be appended to a public link or shared via
      // navigator.share. Clipboard access is explicit and user-initiated.
      await navigator.clipboard.writeText(result.deleteToken);
      setRecoveryCopied(true);
    } catch {
      recoveryKeyRef.current?.focus();
      recoveryKeyRef.current?.select();
    }
  };

  const handleRetrySave = async () => {
    if (!result || inFlightRef.current || recoveryBusy) return;
    if (result.statusUnknown) {
      if (result.pendingChanged) return;
      await handlePublish(); // Reuses the exact IndexedDB ID and content fingerprint.
      return;
    }
    if (!result.recoveryRequired) return;
    inFlightRef.current = true;
    setRecoveryBusy(true);
    setError('');
    try {
      await markLocalSharePublished(result.id, result.deleteToken);
      setResult({ ...result, recoveryRequired: false });
      startAccountPublication(result);
    } catch {
      setError(copy.recoveryRetryFailed);
    } finally {
      inFlightRef.current = false;
      setRecoveryBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (!unresolved || !result || recoveryBusy || inFlightRef.current) return;
    inFlightRef.current = true;
    setRecoveryBusy(true);
    setError('');
    try {
      const response = await fetch('/api/shares/' + encodeURIComponent(result.id), {
        method: 'DELETE',
        headers: { 'X-Share-Delete-Token': result.deleteToken },
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      await markLocalShareRevokedSafely(result.id, result.deleteToken);
      removePublishCredentialsSafely(result.id, result.deleteToken);
      setResult(null);
      setRevoked(true);
    } catch (caught) {
      // Never clear the private key after an unconfirmed server response.
      const detail = caught instanceof Error && /^HTTP [1-5][0-9]{2}$/.test(caught.message)
        ? ' (' + caught.message + ')' : '';
      setError(copy.recoveryRevokeFailed + detail);
    } finally {
      inFlightRef.current = false;
      setRecoveryBusy(false);
    }
  };

  const handleAccountIds = (ids: ReadonlySet<string>) => {
    if (activeAccountId && authRef.current.isSignedIn && authRef.current.userId === activeAccountId) {
      setAccountOwnership({ userId: activeAccountId, ids });
    }
  };

  const handleNewPublication = () => {
    setShowLibrary(false);
    setSelection(null);
    setSubmitToGallery(false);
    setResult(null);
    setRevoked(false);
    setError('');
    setBackupConfirmed(false);
    discardAfterPublish();
  };

  return {
    language, isSignedIn, activeAccountId, dialogRef, urlRef, recoveryKeyRef,
    result, publishing, expiry, setExpiry, allowedExpiries, policy, canPublish, recoveryBusy, revoked, copied,
    recoveryCopied, backupConfirmed, setBackupConfirmed, error, showLibrary, setShowLibrary,
    submitToGallery, setSubmitToGallery, afterPublish, unresolved,
    local, records, libraryAction, exposedKey, localRecords, canClose, close,
    handlePublish, handleCopy, handleCopyRecovery, handleRetrySave, handleRevoke,
    handleAccountIds, handleNewPublication,
  };
}

export type PublishDialogController = ReturnType<typeof usePublishDialogController>;
