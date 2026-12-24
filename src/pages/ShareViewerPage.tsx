import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { PageHeader } from './PageHeader';
import { Check, Copy, Download, ExternalLink, Flag, Loader2, Share2, Trash2 } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { useToast } from '../components/ToastProvider';
import { downloadBlob, downloadUrl, openShareSheet, savesThroughShareSheet } from '../export/saveImage';
import { readPreferredLanguage } from '../hooks/useLang';
import { SHARE_OWNER_KEY_PREFIX, shareCopy } from '../sharing/copy';
import { removePublishCredentialsSafely } from '../sharing/publishProtocol';
import { findLocalShare, markLocalShareRevokedSafely } from '../sharing/shareLibrary';
import { REPORT_REASONS, reportShare, type ReportReason } from '../sharing/galleryApi';
import { galleryCopy } from '../sharing/galleryCopy';
import { RevokeConfirm } from '../sharing/RevokeConfirm';

interface PublicArtwork {
  id: string; title: string; author: string; createdAt: string;
  url: string; imageUrl: string; cardUrl: string;
}

function imageFileName(artwork: PublicArtwork): string {
  return artwork.title + (artwork.imageUrl.endsWith('.png') ? '.png' : '.jpg');
}

async function fetchImageFile(artwork: PublicArtwork): Promise<File> {
  const response = await fetch(artwork.imageUrl);
  if (!response.ok) throw new Error('Artwork image unavailable');
  const blob = await response.blob();
  return new File([blob], imageFileName(artwork), { type: blob.type });
}

export default function ShareViewerPage() {
  const { id = '' } = useParams();
  const language = readPreferredLanguage();
  const copy = shareCopy[language];
  const gallery = galleryCopy[language];
  const [artwork, setArtwork] = useState<PublicArtwork | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [copied, setCopied] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [confirmingRevoke, setConfirmingRevoke] = useState(false);
  const [error, setError] = useState('');
  const [deleteToken, setDeleteToken] = useState<string | null>(null);
  const [manualToken, setManualToken] = useState('');
  const linkRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();
  const [savingImage, setSavingImage] = useState(false);
  // A fetched image whose share sheet needs another tap.
  const preparedImage = useRef<{ imageUrl: string; file: File } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setNotFound(false); setLoadError(false);
    setArtwork(null); setError(''); setManualToken('');
    setDeleteToken(null);
    void findLocalShare(id).then((local) => {
      if (!controller.signal.aborted) {
        setDeleteToken(local?.state === 'revoked' ? null : (local?.deleteToken ?? null));
      }
    }).catch(() => {
      // An IndexedDB error must not prevent manual revocation with a saved
      // key, or recovery of an unmigrated localStorage owner capability.
      if (controller.signal.aborted) return;
      try { setDeleteToken(localStorage.getItem(SHARE_OWNER_KEY_PREFIX + id)); }
      catch { setDeleteToken(null); }
    });
    void fetch('/api/shares/' + encodeURIComponent(id), { signal: controller.signal })
      .then(async (response): Promise<PublicArtwork | null> => {
        if (response.status === 404) {
          if (!controller.signal.aborted) setNotFound(true);
          return null;
        }
        if (!response.ok) throw new Error('Metadata service unavailable');
        return response.json() as Promise<PublicArtwork>;
      })
      .then((value) => {
        if (!controller.signal.aborted && value) {
          if (value.id !== id) throw new Error('Mismatched artwork identifier');
          // A local Vite proxy must not leak the Worker's :8787 URL.
          setArtwork({ ...value, url: new URL('/s/' + id, window.location.origin).toString() });
        }
      })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, retryCount]);

  const handleCopy = async () => {
    if (!artwork) return;
    try { await navigator.clipboard.writeText(artwork.url); setCopied(true); }
    catch { linkRef.current?.focus(); linkRef.current?.select(); }
  };
  const handleShare = async () => {
    if (!artwork) return;
    if (typeof navigator.share !== 'function') { await handleCopy(); return; }
    try { await navigator.share({ title: artwork.title, url: artwork.url }); }
    catch { /* Cancelling the share sheet is not an error. */ }
  };
  const handleDownload = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (!artwork || !savesThroughShareSheet()) return; // The link downloads it.
    event.preventDefault();
    if (savingImage) return;
    setSavingImage(true);
    const prepared = preparedImage.current?.imageUrl === artwork.imageUrl ? preparedImage.current.file : null;
    preparedImage.current = null;
    try {
      // Do not await anything for a prepared image: the share sheet has to
      // open within this tap.
      const file = prepared ?? await fetchImageFile(artwork);
      const result = await openShareSheet(file);
      if (result === 'needs-tap' && !prepared) {
        preparedImage.current = { imageUrl: artwork.imageUrl, file };
        showToast(copy.downloadTapAgain);
      } else if (result === 'needs-tap' || result === 'failed') {
        downloadBlob(file, file.name);
      }
    } catch { downloadUrl(artwork.imageUrl, imageFileName(artwork)); }
    finally { setSavingImage(false); }
  };
  const handleRevoke = async () => {
    const token = deleteToken ?? manualToken.trim();
    if (!/^[a-f0-9]{64}$/.test(token) || !artwork || revoking) return;
    setConfirmingRevoke(false);
    setRevoking(true); setError('');
    try {
      const response = await fetch('/api/shares/' + artwork.id, {
        method: 'DELETE', headers: { 'X-Share-Delete-Token': token },
      });
      if (!response.ok) throw new Error('Revoke failed');
      await markLocalShareRevokedSafely(artwork.id, token);
      removePublishCredentialsSafely(artwork.id, token);
      setDeleteToken(null); setManualToken(''); setArtwork(null); setNotFound(true);
    } catch { setError(copy.revokeError); }
    finally { setRevoking(false); }
  };

  return (
    <div className="app-page app-page-medium">
      <PageHeader documentNavigation sticky={false}>
        <a href="/" className="app-button-primary app-page-create-link">{copy.create}</a>
      </PageHeader>
      <main className="app-page-container app-page-main flex flex-col items-center">
        {loading ? (
          <div role="status" className="flex min-h-96 items-center gap-2 text-(--app-muted)"><Loader2 size={20} className="animate-spin" />{copy.loading}</div>
        ) : loadError ? (
          <div role="alert" className="flex min-h-96 flex-col items-center justify-center gap-3 text-center">
            <h1 className="app-page-title">{copy.loadError}</h1>
            <p className="max-w-md text-(--app-muted)">{copy.loadErrorHint}</p>
            <button type="button" onClick={() => setRetryCount((count) => count + 1)}
              className="mt-4 min-h-11 app-button-primary px-5 py-2 text-sm font-medium">
              {copy.loadRetry}
            </button>
          </div>
        ) : notFound || !artwork ? (
          <div className="flex min-h-96 flex-col items-center justify-center gap-3 text-center">
            <h1 className="app-page-title">{copy.linkUnavailable}</h1>
            <p className="max-w-md text-(--app-muted)">{copy.linkUnavailableHint}</p>
            <a href="/" className="mt-4 text-(--app-accent-800) underline">{copy.create}</a>
          </div>
        ) : (
          <>
            <h1 className="app-page-title mb-2 max-w-3xl text-center">{artwork.title}</h1>
            {artwork.author ? <p className="mb-6 text-center text-sm text-(--app-muted)">{artwork.author}</p> : <div className="mb-5" />}
            <img src={artwork.imageUrl} alt={artwork.title}
              className="app-shared-artwork max-h-[78vh] max-w-full object-contain" />
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <a href={artwork.imageUrl} download={imageFileName(artwork)}
                onClick={(event) => void handleDownload(event)} aria-busy={savingImage}
                className="inline-flex min-h-11 items-center gap-2 app-button-secondary px-4 py-2 text-sm font-medium">
                {savingImage ? <Loader2 size={17} className="animate-spin" /> : <Download size={17} />}{copy.download}
              </a>
              <button type="button" onClick={() => void handleShare()}
                className="inline-flex min-h-11 items-center gap-2 app-button-primary px-4 py-2 text-sm font-medium">
                <Share2 size={17} />{copy.share}
              </button>
              <button type="button" onClick={() => void handleCopy()}
                className="inline-flex min-h-11 items-center gap-2 app-button-secondary px-4 py-2 text-sm font-medium">
                {copied ? <Check size={17} /> : <Copy size={17} />}{copied ? copy.copied : copy.copy}
              </button>
            </div>
            <input ref={linkRef} readOnly value={artwork.url} aria-label={copy.copy}
              onFocus={(event) => event.target.select()} className="app-input mt-4 max-w-md text-center text-xs" />
            <div className="mt-10 w-full max-w-md text-center">
              {!deleteToken ? (
                <details className="app-card px-4 py-3 text-left">
                  <summary className="cursor-pointer text-sm font-medium text-(--app-ink)">
                    {copy.recoveryPaste}
                  </summary>
                  <label className="mt-3 block text-xs text-(--app-muted)">
                    {copy.recoveryKey}
                    <input type="password" value={manualToken} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                      onChange={(event) => setManualToken(event.target.value)}
                      placeholder={copy.recoveryPastePlaceholder}
                      className="app-input mt-2 font-mono text-xs" />
                  </label>
                  <p className="mt-2 text-xs text-(--app-muted)">{copy.recoveryKey}</p>
                </details>
              ) : null}
              {deleteToken || /^[a-f0-9]{64}$/.test(manualToken.trim()) ? (
                <div className="mt-4">
                  <RevokeConfirm confirming={confirmingRevoke} disabled={revoking}
                    onRequest={() => setConfirmingRevoke(true)} onCancel={() => setConfirmingRevoke(false)}
                    onConfirm={() => void handleRevoke()}
                    triggerClassName="inline-flex items-center gap-2 text-xs text-red-700 underline disabled:opacity-50"
                    trigger={<>{revoking ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                      {revoking ? copy.revoking : copy.revoke}</>}
                    message={copy.revokeConfirm} confirmLabel={copy.revokeConfirmAction} cancelLabel={copy.cancel} />
                </div>
              ) : null}
              {error ? <p role="alert" className="mt-2 text-sm text-red-700">{error}</p> : null}
            </div>
            <div className="mt-12 flex flex-wrap justify-center gap-x-6 gap-y-3 text-sm">
              <a href="/" className="inline-flex items-center gap-2 text-(--app-accent-900) underline">
                {copy.poweredBy}<ExternalLink size={14} />
              </a>
              <a href="/gallery" className="text-(--app-accent-900) underline">{gallery.browse}</a>
            </div>
            {!deleteToken ? <ReportArtwork id={artwork.id} copy={gallery} /> : null}
          </>
        )}
      </main>
    </div>
  );
}

function ReportArtwork({ id, copy }: { id: string; copy: (typeof galleryCopy)[keyof typeof galleryCopy] }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed' | 'limited'>('idle');

  if (state === 'sent') {
    return <p role="status" className="mt-6 text-xs text-(--app-muted)">{copy.reportThanks}</p>;
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className="mt-6 inline-flex items-center gap-1.5 text-xs text-(--app-muted) underline hover:text-(--app-ink)">
        <Flag size={13} />{copy.report}
      </button>
    );
  }
  const submit = async () => {
    if (!reason || state === 'sending') return;
    setState('sending');
    try {
      await reportShare(id, reason);
      setState('sent');
    } catch (caught) {
      setState(caught instanceof Error && caught.message === 'RATE_LIMITED' ? 'limited' : 'failed');
    }
  };
  return (
    <fieldset className="app-card mt-6 w-full max-w-md px-4 py-3 text-left">
      <legend className="px-1 text-sm font-medium text-(--app-ink)">{copy.reportPrompt}</legend>
      <div className="mt-1 space-y-2">
        {REPORT_REASONS.map((value) => (
          <label key={value} className="flex items-center gap-2 text-sm text-(--app-ink)">
            <input type="radio" className="app-checkbox" name="report-reason" value={value} checked={reason === value}
              onChange={() => setReason(value)} />
            {copy.reasons[value]}
          </label>
        ))}
      </div>
      {state === 'failed' || state === 'limited' ? (
        <p role="alert" className="mt-2 text-xs text-red-700">{state === 'limited' ? copy.reportLimited : copy.reportFailed}</p>
      ) : null}
      <div className="mt-3 flex gap-3">
        <button type="button" disabled={!reason || state === 'sending'} onClick={() => void submit()}
          className="app-button-primary inline-flex min-h-9 items-center gap-2 px-3 py-1.5 text-xs">
          {state === 'sending' ? <Loader2 size={13} className="animate-spin" /> : null}{copy.reportSubmit}
        </button>
        <button type="button" onClick={() => { setOpen(false); setState('idle'); }}
          className="text-xs text-(--app-muted) underline">{copy.reportCancel}</button>
      </div>
    </fieldset>
  );
}
