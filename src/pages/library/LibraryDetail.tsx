import { useEffect, useState, type ReactNode } from 'react';
import { Check, Copy, ExternalLink, ImageOff, Loader2, Trash2 } from 'lucide-react';
import type { AccountShare } from '../../sharing/accountSharesApi';
import { shareCopy } from '../../sharing/copy';
import { galleryCopy } from '../../sharing/galleryCopy';
import { RevokeConfirm } from '../../sharing/RevokeConfirm';
import type { LocalShare } from '../../sharing/shareLibrary';
import { formatShareDate, isInGallery, type AccountSharesState } from '../../sharing/useAccountShares';
import type { LocalSharesState } from '../../sharing/useLocalShares';
import type { Language } from '../../translations';
import { formatLocalDate, localStatus, shareUrl } from './libraryDisplay';

function DetailFrame({ heading, preview, children }: { heading: ReactNode; preview: ReactNode; children: ReactNode }) {
  return (
    <article className="space-y-5">
      {heading}
      <div className="library-preview-stage">{preview}</div>
      {children}
    </article>
  );
}

function PreviewImage({ id, src, alt }: { id: string; src: string; alt: string }) {
  return (
    <a href={'/s/' + id} target="_blank" rel="noopener noreferrer"
      className="mx-auto flex w-fit max-w-full justify-center overflow-hidden rounded-sm">
      <img src={src} alt={alt} fetchPriority="high" decoding="async"
        className="library-preview-image" />
    </a>
  );
}

function LinkActions({ id, language, copied, onCopy }: { id: string; language: Language; copied: boolean; onCopy: () => void }) {
  const copy = shareCopy[language];
  const gallery = galleryCopy[language];
  return (
    <div className="library-detail-panel space-y-3 p-4">
      <label className="block text-sm font-medium">
        {gallery.managerLink}
        <input readOnly value={shareUrl(id)} onFocus={(event) => event.target.select()}
          className="mt-1 w-full rounded-lg border border-(--app-accent-200) bg-white p-2 text-sm text-slate-900" />
      </label>
      <div className="flex flex-wrap gap-2">
        <a href={'/s/' + id} target="_blank" rel="noopener noreferrer"
          className="library-secondary inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-2 text-sm">
          <ExternalLink size={15} />{copy.view}
        </a>
        <button type="button" onClick={onCopy}
          className="library-secondary inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-2 text-sm">
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? copy.copied : copy.copy}
        </button>
      </div>
    </div>
  );
}

const revokeTriggerClass = 'inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-sm text-red-800 disabled:opacity-50';

export function AccountDetail({ share, language, state }: { share: AccountShare; language: Language; state: AccountSharesState }) {
  const copy = shareCopy[language];
  const gallery = galleryCopy[language];
  const { busy, copiedId, confirmingId, setConfirmingId, revoke, toggleGallery, copyLink } = state;
  return (
    <DetailFrame preview={<PreviewImage id={share.id} src={share.imageUrl} alt={share.title || gallery.untitled} />} heading={(
      <div>
        <h1 tabIndex={-1} className="library-heading break-words">{share.title || gallery.untitled}</h1>
        {share.author ? <p className="library-muted mt-1 text-sm">{share.author}</p> : null}
        <p className="library-muted mt-1 text-sm">
          {gallery.managerPublished.replace('{date}', formatShareDate(share.publishedAt, language))} · {share.permanent || !share.expiresAt
            ? gallery.permanent : gallery.expiresOn.replace('{date}', formatShareDate(share.expiresAt, language))}
        </p>
      </div>
    )}>
      <LinkActions id={share.id} language={language} copied={copiedId === share.id} onCopy={() => void copyLink(share)} />
      <div className="library-detail-panel flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
        <span>{gallery.label}: {share.permanent ? gallery.status[share.galleryStatus] : gallery.notEligible}</span>
        {share.permanent && share.galleryStatus !== 'rejected' ? (
          <button type="button" onClick={() => toggleGallery(share)} disabled={!!busy}
            className="library-secondary min-h-11 rounded-lg px-3 py-2 text-sm disabled:opacity-50">
            {busy === share.id ? gallery.loading : isInGallery(share) ? gallery.withdraw : gallery.request}
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap border-t border-[#e6e7e1] pt-4">
        <RevokeConfirm confirming={confirmingId === share.id} disabled={!!busy}
          onRequest={() => setConfirmingId(share.id)} onCancel={() => setConfirmingId('')}
          onConfirm={() => revoke(share)} triggerClassName={revokeTriggerClass}
          trigger={<><Trash2 size={15} />{busy === share.id ? copy.revoking : copy.revoke}</>}
          message={copy.revokeConfirm} confirmLabel={copy.revokeConfirmAction} cancelLabel={copy.cancel} />
      </div>
    </DetailFrame>
  );
}

/** The full-size image path of a published local share, read from its public metadata. */
function usePublishedImage(share: LocalShare): string | null | undefined {
  const [src, setSrc] = useState<string | null | undefined>(undefined);
  const published = share.state === 'published';
  useEffect(() => {
    if (!published) return;
    const controller = new AbortController();
    void fetch('/api/shares/' + encodeURIComponent(share.id), { signal: controller.signal })
      .then(async (response) => (response.ok ? response.json() as Promise<{ id?: string; imageUrl?: string }> : null))
      .then((body) => {
        if (controller.signal.aborted) return;
        // Only follow this share's own same-origin image path.
        const path = body?.id === share.id && body.imageUrl ? new URL(body.imageUrl, window.location.origin).pathname : '';
        setSrc(path === '/s/' + share.id + '/image.png' || path === '/s/' + share.id + '/image.jpg' ? path : null);
      })
      .catch(() => { if (!controller.signal.aborted) setSrc(null); });
    return () => controller.abort();
  }, [published, share.id]);
  return published ? src : null;
}

export function LocalDetail({ share, language, local, ownedElsewhere, onClaim, claiming = false }: {
  share: LocalShare; language: Language; local: LocalSharesState; ownedElsewhere: boolean;
  /** Present when signed in: adds this share to the account. */
  onClaim?: () => void;
  claiming?: boolean;
}) {
  const copy = shareCopy[language];
  const gallery = galleryCopy[language];
  const [copied, setCopied] = useState(false);
  const image = usePublishedImage(share);
  const published = share.state === 'published';
  const busy = !!local.action;
  const preview = image ? (
    <PreviewImage id={share.id} src={image} alt={share.title || gallery.untitled} />
  ) : (
    <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-xl bg-[#f7f4ed] p-6 text-center text-sm text-(--app-accent-700)">
      {image === undefined ? <Loader2 size={20} className="animate-spin" /> : <ImageOff size={22} />}
      {published ? null : <p className="max-w-xs">{gallery.managerNoPreview}</p>}
    </div>
  );
  return (
    <DetailFrame preview={preview} heading={(
      <div>
        <h1 tabIndex={-1} className="library-heading break-words">{share.title || gallery.untitled}</h1>
        {share.author ? <p className="library-muted mt-1 text-sm">{share.author}</p> : null}
        <p className="library-muted mt-1 text-sm">
          {gallery.managerCreated.replace('{date}', formatLocalDate(share.createdAt, language))} · {localStatus(share, language)}
        </p>
      </div>
    )}>
      <p className="rounded-lg bg-(--app-accent-50) px-3 py-2 text-xs leading-5 text-(--app-accent-800)">
        {ownedElsewhere ? gallery.managerOwnedElsewhere : copy.libraryLocalOnly}
      </p>
      {published ? (
        <LinkActions id={share.id} language={language} copied={copied} onCopy={() => {
          void local.copyText(shareUrl(share.id)).then((ok) => setCopied(ok));
        }} />
      ) : null}
      <div className="flex flex-wrap gap-2">
        {onClaim && published && !ownedElsewhere ? (
          <button type="button" onClick={onClaim} disabled={busy || claiming}
            className="library-primary min-h-11 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50">
            {claiming ? gallery.loading : gallery.claimButton}
          </button>
        ) : null}
        <button type="button" onClick={() => void local.check(share)} disabled={busy}
          className="library-secondary min-h-11 rounded-lg px-3 py-2 text-sm disabled:opacity-50">
          {local.action === share.id ? copy.loading : copy.libraryCheck}
        </button>
      </div>
      <details className="library-detail-panel p-4 text-sm text-(--app-accent-800)">
        <summary className="cursor-pointer select-none">{gallery.advancedKey}</summary>
        <button type="button" onClick={() => void local.copyText(share.deleteToken, share.id)}
          className="app-button-secondary mt-2 rounded-lg px-3 py-2 text-xs">{copy.recoveryCopy}</button>
        {local.exposedKey === share.id ? (
          <label className="mt-2 block">
            {copy.recoveryKey}
            <input readOnly value={share.deleteToken} aria-label={copy.recoveryKey}
              onFocus={(event) => event.target.select()}
              className="mt-1 w-full rounded-lg border border-amber-300 p-2 font-mono text-xs text-slate-900" />
          </label>
        ) : null}
      </details>
      <div className="flex flex-wrap border-t border-[#e6e7e1] pt-4">
        <RevokeConfirm confirming={local.confirmingId === share.id} disabled={busy}
          onRequest={() => local.setConfirmingId(share.id)} onCancel={() => local.setConfirmingId('')}
          onConfirm={() => void local.remove(share)} triggerClassName={revokeTriggerClass}
          trigger={<><Trash2 size={15} />{local.action === share.id ? copy.revoking : copy.revoke}</>}
          message={copy.revokeConfirm} confirmLabel={copy.revokeConfirmAction} cancelLabel={copy.cancel} />
      </div>
    </DetailFrame>
  );
}
