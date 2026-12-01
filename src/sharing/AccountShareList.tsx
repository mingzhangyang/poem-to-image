import { Check, Copy, ExternalLink, Loader2, Trash2 } from 'lucide-react';
import { useAppAuth } from '../context/auth';
import type { Language } from '../translations';
import { shareCopy } from './copy';
import { galleryCopy } from './galleryCopy';
import { RevokeConfirm } from './RevokeConfirm';
import { formatShareDate, isInGallery, useAccountShares } from './useAccountShares';

interface Props {
  language: Language;
  /** Reports which share IDs belong to the account, so callers can hide them from local lists. */
  onAccountIds?: (ids: ReadonlySet<string>) => void;
  /** Disables actions while the caller is busy. */
  disabled?: boolean;
  headingClassName?: string;
  onUsageChange?: () => void;
}

/**
 * Shares owned by the signed-in account, manageable from any device without
 * removal keys. Also offers to add shares this browser published anonymously.
 */
export function AccountShareList(props: Props) {
  const { isSignedIn, userId } = useAppAuth();
  // Confirmed ownership and in-flight operations must never cross accounts.
  return isSignedIn ? <SignedInAccountShareList key={userId} {...props} /> : null;
}

function SignedInAccountShareList({
  language, onAccountIds, onUsageChange, disabled = false,
  headingClassName = 'text-sm font-semibold text-(--app-accent-900)',
}: Props) {
  const copy = shareCopy[language];
  const gallery = galleryCopy[language];
  const {
    shares, nextCursor, loadingMore, unclaimed, loadFailed, loadDiagnostic, busy, error, notice, copiedId,
    confirmingId, setConfirmingId, load, loadMore, claimAll, revoke, toggleGallery, copyLink,
  } = useAccountShares({ language, onAccountIds, disabled, onUsageChange });

  return (
    <section className="space-y-3" aria-labelledby="account-shares-title">
      <h3 id="account-shares-title" className={headingClassName}>{gallery.accountTitle}</h3>
      {unclaimed.length > 0 ? (
        <div className="space-y-2 rounded-xl border border-(--app-accent-200) bg-(--app-accent-50) p-3 text-sm text-(--app-accent-800)">
          <p>{(loadFailed ? gallery.claimRecoveryBanner : gallery.claimBanner).replace('{count}', String(unclaimed.length))}</p>
          <button type="button" onClick={() => void claimAll()} disabled={!!busy || disabled}
            className="app-button-secondary rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50">
            {busy === 'claim' ? gallery.loading : gallery.claimButton}
          </button>
        </div>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">{notice}</p>
      ) : null}
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      {loadFailed ? (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <span>{gallery.accountLoadError}{loadDiagnostic ? <span className="block text-xs">{loadDiagnostic}</span> : null}</span>
          <button type="button" onClick={() => void load()} className="shrink-0 underline">{gallery.retry}</button>
        </div>
      ) : shares === null ? (
        <p role="status" className="flex items-center gap-2 text-sm text-(--app-accent-700)">
          <Loader2 size={15} className="animate-spin" />{gallery.loading}
        </p>
      ) : shares.length === 0 ? (
        <p className="rounded-xl border border-(--app-accent-200) p-4 text-sm text-(--app-accent-700)">{gallery.accountEmpty}</p>
      ) : (
        <ul className="space-y-3">
          {shares.map((share) => {
            const inGallery = isInGallery(share);
            return (
              <li key={share.id} className="space-y-2.5 rounded-xl border border-(--app-accent-200) bg-white/75 p-3">
                <div className="flex items-center gap-3">
                  <a href={share.url} target="_blank" rel="noopener noreferrer"
                    className="block w-20 shrink-0 overflow-hidden rounded-md bg-white sm:w-28">
                    <img src={share.cardUrl} alt="" loading="lazy" width={1200} height={630} className="aspect-[1200/630] w-full object-cover" />
                  </a>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-(--app-accent-900)">{share.title || gallery.untitled}</p>
                    <p className="text-xs text-(--app-accent-600)">
                      {formatShareDate(share.publishedAt, language)} · {share.permanent || !share.expiresAt
                        ? gallery.permanent : gallery.expiresOn.replace('{date}', formatShareDate(share.expiresAt, language))}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a href={share.url} target="_blank" rel="noopener noreferrer"
                    className="app-button-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs">
                    <ExternalLink size={13} />{copy.view}
                  </a>
                  <button type="button" onClick={() => void copyLink(share)}
                    className="app-button-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs">
                    {copiedId === share.id ? <Check size={13} /> : <Copy size={13} />}
                    {copiedId === share.id ? copy.copied : copy.copy}
                  </button>
                  <RevokeConfirm confirming={confirmingId === share.id} disabled={!!busy || disabled}
                    onRequest={() => setConfirmingId(share.id)} onCancel={() => setConfirmingId('')}
                    onConfirm={() => revoke(share)}
                    triggerClassName="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs text-red-800 disabled:opacity-50"
                    trigger={<><Trash2 size={13} />{busy === share.id ? copy.revoking : copy.revoke}</>}
                    message={copy.revokeConfirm} confirmLabel={copy.revokeConfirmAction} cancelLabel={copy.cancel} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-(--app-accent-50) px-2.5 py-1.5 text-xs text-(--app-accent-800)">
                  <span>{gallery.label}: {share.permanent ? gallery.status[share.galleryStatus] : gallery.notEligible}</span>
                  {share.permanent && share.galleryStatus !== 'rejected' ? (
                    <button type="button" onClick={() => toggleGallery(share)} disabled={!!busy || disabled}
                      className="app-button-secondary rounded-lg px-2.5 py-1 text-xs disabled:opacity-50">
                      {busy === share.id ? gallery.loading : inGallery ? gallery.withdraw : gallery.request}
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {shares && nextCursor && !loadFailed ? (
        <button type="button" onClick={() => void loadMore()} disabled={loadingMore || !!busy || disabled}
          className="app-button-secondary w-full rounded-xl px-4 py-2.5 text-sm font-medium disabled:opacity-50">
          {loadingMore ? gallery.loading : gallery.loadMore}
        </button>
      ) : null}
    </section>
  );
}
