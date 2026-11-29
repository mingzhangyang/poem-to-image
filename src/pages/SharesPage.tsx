import { useEffect, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, ExternalLink, Loader2, LogIn, Trash2 } from 'lucide-react';
import { AuthSignInButton } from '../components/auth/ClerkUi';
import { Logo } from '../components/logo';
import { useAppAuth } from '../context/auth';
import { useLang } from '../hooks/useLang';
import { usePageMetadata } from '../hooks/usePageMetadata';
import type { AccountShare } from '../sharing/accountSharesApi';
import { shareCopy } from '../sharing/copy';
import { galleryCopy } from '../sharing/galleryCopy';
import { RevokeConfirm } from '../sharing/RevokeConfirm';
import { formatShareDate, isInGallery, useAccountShares, type AccountSharesState } from '../sharing/useAccountShares';
import type { Language } from '../translations';

const CLERK_CONFIGURED = !!import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

/**
 * Signed-in management page for the account's shares: a list on the left and
 * a large preview with actions on the right. On narrow screens the list and
 * the detail are separate views, linked by `/shares/:id`.
 */
export function SharesPage() {
  const { isLoaded, isSignedIn, userId } = useAppAuth();
  const { t, language } = useLang();
  const copy = shareCopy[language];
  const gallery = galleryCopy[language];
  usePageMetadata({ title: copy.manageShares + ' – InkPoem', robots: 'noindex, nofollow' });

  return (
    <div className="min-h-screen bg-transparent">
      <header className="sticky top-0 z-10 border-b border-[rgba(34,48,52,0.08)] bg-[rgba(255,253,249,0.92)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold text-(--app-accent-900)">
            <Logo className="h-7 w-7" />
            <span>InkPoem</span>
          </Link>
          <nav className="flex items-center gap-4 text-sm text-gray-500">
            <Link to="/account" className="hover:text-(--app-accent-800)">{t('account')}</Link>
            <Link to="/" className="flex items-center gap-1.5 hover:text-(--app-accent-800)">
              <ArrowLeft className="h-4 w-4" />{t('backToEditor')}
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="mb-5 text-2xl font-bold text-gray-900">{copy.manageShares}</h1>
        {!isLoaded ? (
          <p role="status" className="flex items-center gap-2 text-sm text-(--app-accent-700)">
            <Loader2 size={15} className="animate-spin" />{gallery.loading}
          </p>
        ) : !isSignedIn ? (
          <div className="app-panel-surface mx-auto max-w-md space-y-4 rounded-2xl p-8 text-center">
            <p className="text-sm text-gray-600">{gallery.accountHint}</p>
            {CLERK_CONFIGURED ? (
              <AuthSignInButton mode="modal">
                <button type="button" className="app-button-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium">
                  <LogIn className="h-4 w-4" /> {t('signIn')}
                </button>
              </AuthSignInButton>
            ) : (
              <p className="text-xs text-gray-400">{t('authNotConfigured')}</p>
            )}
          </div>
        ) : (
          // Keyed by account so loads and mutations never cross accounts.
          <SignedInShares key={userId} language={language} />
        )}
      </main>
    </div>
  );
}

function SignedInShares({ language }: { language: Language }) {
  const state = useAccountShares({ language });
  const { shares, nextCursor, loadingMore, unclaimed, loadFailed, loadDiagnostic, busy, error, notice, claimAll, load, loadMore } = state;
  const gallery = galleryCopy[language];
  const { id } = useParams();
  const navigate = useNavigate();
  const selected = id ? shares?.find((share) => share.id === id) ?? null : null;
  // Wide screens preview the newest share when none is chosen.
  const preview = selected ?? (id ? null : shares?.[0] ?? null);

  // After the open share is revoked, go back to the list instead of showing "not found".
  const shownId = useRef('');
  useEffect(() => {
    if (selected) shownId.current = selected.id;
    else if (id && shares && shownId.current === id) {
      shownId.current = '';
      void navigate('/shares', { replace: true });
    }
  }, [id, navigate, selected, shares]);

  return (
    <div className="space-y-4">
      {unclaimed.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--app-accent-200) bg-(--app-accent-50) p-3 text-sm text-(--app-accent-800)">
          <p>{(loadFailed ? gallery.claimRecoveryBanner : gallery.claimBanner).replace('{count}', String(unclaimed.length))}</p>
          <button type="button" onClick={() => void claimAll()} disabled={!!busy}
            className="app-button-secondary rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50">
            {busy === 'claim' ? gallery.loading : gallery.claimButton}
          </button>
        </div>
      ) : null}
      {notice ? <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">{notice}</p> : null}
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
        <div className="app-panel-surface space-y-3 rounded-2xl p-8 text-center text-sm text-(--app-accent-700)">
          <p>{gallery.accountEmpty}</p>
          <Link to="/" className="app-button-primary inline-flex rounded-xl px-4 py-2 font-medium">{gallery.create}</Link>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-[minmax(16rem,20rem)_1fr]">
          <nav aria-label={gallery.managerAll} className={id ? 'hidden md:block' : undefined}>
            <ul className="space-y-2 md:max-h-[calc(100dvh-12rem)] md:overflow-y-auto md:pr-1">
              {shares.map((share) => (
                <li key={share.id}>
                  <ShareListItem share={share} language={language} current={share.id === preview?.id} implicit={!id} />
                </li>
              ))}
            </ul>
            {nextCursor ? (
              <button type="button" onClick={() => void loadMore()} disabled={loadingMore}
                className="app-button-secondary mt-3 w-full rounded-xl px-4 py-2.5 text-sm font-medium disabled:opacity-50">
                {loadingMore ? gallery.loading : gallery.loadMore}
              </button>
            ) : null}
          </nav>
          <section className={id ? undefined : 'hidden md:block'}>
            {id ? (
              <Link to="/shares" className="mb-3 inline-flex items-center gap-1.5 text-sm text-(--app-accent-800) md:hidden">
                <ArrowLeft className="h-4 w-4" />{gallery.managerAll}
              </Link>
            ) : null}
            {preview ? (
              <ShareDetail key={preview.id} share={preview} language={language} state={state} />
            ) : (
              <p className="app-panel-surface rounded-2xl p-8 text-center text-sm text-(--app-accent-700)">
                {id ? gallery.managerNotFound : gallery.managerSelect}
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function ShareListItem({ share, language, current, implicit }: {
  share: AccountShare; language: Language; current: boolean;
  /** The share is previewed by default, which only wide screens show. */
  implicit: boolean;
}) {
  const gallery = galleryCopy[language];
  const idle = 'border-(--app-accent-200) bg-white/75 hover:bg-(--app-accent-50)';
  const active = 'border-(--app-accent-400) bg-(--app-accent-50)';
  const state = !current ? idle : implicit
    ? idle + ' md:border-(--app-accent-400) md:bg-(--app-accent-50)' : active;
  return (
    <Link to={'/shares/' + share.id} aria-current={current && !implicit ? 'page' : undefined}
      className={'flex items-center gap-3 rounded-xl border p-2 transition-colors ' + state}>
      <img src={share.cardUrl} alt="" loading="lazy" width={1200} height={630}
        className="aspect-[1200/630] w-24 shrink-0 rounded-md bg-white object-cover" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-(--app-accent-900)">{share.title || gallery.untitled}</span>
        <span className="block text-xs text-(--app-accent-600)">{formatShareDate(share.publishedAt, language)}</span>
        {isInGallery(share) || share.galleryStatus === 'rejected' ? (
          <span className="block truncate text-xs text-(--app-accent-700)">{gallery.status[share.galleryStatus]}</span>
        ) : null}
      </span>
    </Link>
  );
}

function ShareDetail({ share, language, state }: { share: AccountShare; language: Language; state: AccountSharesState }) {
  const copy = shareCopy[language];
  const gallery = galleryCopy[language];
  const { busy, copiedId, confirmingId, setConfirmingId, revoke, toggleGallery, copyLink } = state;
  const absoluteUrl = new URL(share.url, window.location.origin).toString();
  return (
    <article className="app-panel-surface grid gap-5 rounded-2xl p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <a href={share.url} target="_blank" rel="noopener noreferrer"
        className="flex justify-center overflow-hidden rounded-xl bg-[#f7f4ed] p-2 sm:p-4">
        <img src={share.imageUrl} alt={share.title || gallery.untitled}
          className="max-h-[65dvh] w-auto max-w-full rounded-md object-contain shadow-sm lg:max-h-[calc(100dvh-14rem)]" />
      </a>
      <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-(--app-accent-900)">{share.title || gallery.untitled}</h2>
        {share.author ? <p className="text-sm text-(--app-accent-700)">{share.author}</p> : null}
        <p className="mt-1 text-xs text-(--app-accent-600)">
          {gallery.managerPublished.replace('{date}', formatShareDate(share.publishedAt, language))} · {share.permanent || !share.expiresAt
            ? gallery.permanent : gallery.expiresOn.replace('{date}', formatShareDate(share.expiresAt, language))}
        </p>
      </div>
      <label className="block text-xs text-(--app-accent-700)">
        {gallery.managerLink}
        <input readOnly value={absoluteUrl} onFocus={(event) => event.target.select()}
          className="mt-1 w-full rounded-lg border border-(--app-accent-200) bg-white p-2 text-sm text-slate-900" />
      </label>
      <div className="flex flex-wrap gap-2">
        <a href={share.url} target="_blank" rel="noopener noreferrer"
          className="app-button-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm">
          <ExternalLink size={15} />{copy.view}
        </a>
        <button type="button" onClick={() => void copyLink(share)}
          className="app-button-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm">
          {copiedId === share.id ? <Check size={15} /> : <Copy size={15} />}
          {copiedId === share.id ? copy.copied : copy.copy}
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-(--app-accent-50) px-3 py-2 text-sm text-(--app-accent-800)">
        <span>{gallery.label}: {share.permanent ? gallery.status[share.galleryStatus] : gallery.notEligible}</span>
        {share.permanent && share.galleryStatus !== 'rejected' ? (
          <button type="button" onClick={() => toggleGallery(share)} disabled={!!busy}
            className="app-button-secondary rounded-lg px-3 py-1.5 text-xs disabled:opacity-50">
            {busy === share.id ? gallery.loading : isInGallery(share) ? gallery.withdraw : gallery.request}
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap border-t border-(--app-accent-100) pt-4">
        <RevokeConfirm confirming={confirmingId === share.id} disabled={!!busy}
          onRequest={() => setConfirmingId(share.id)} onCancel={() => setConfirmingId('')}
          onConfirm={() => revoke(share)}
          triggerClassName="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-sm text-red-800 disabled:opacity-50"
          trigger={<><Trash2 size={15} />{busy === share.id ? copy.revoking : copy.revoke}</>}
          message={copy.revokeConfirm} confirmLabel={copy.revokeConfirmAction} cancelLabel={copy.cancel} />
      </div>
      </div>
    </article>
  );
}
