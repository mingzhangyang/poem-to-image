import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, ExternalLink, ImageOff, Loader2, LogIn, Trash2 } from 'lucide-react';
import { AuthSignInButton } from '../components/auth/ClerkUi';
import { Logo } from '../components/logo';
import { useAppAuth } from '../context/auth';
import { useLang } from '../hooks/useLang';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { readOwnedElsewhere, type AccountShare } from '../sharing/accountSharesApi';
import { shareCopy } from '../sharing/copy';
import { galleryCopy } from '../sharing/galleryCopy';
import { RevokeConfirm } from '../sharing/RevokeConfirm';
import type { LocalShare } from '../sharing/shareLibrary';
import { formatShareDate, isInGallery, useAccountShares, type AccountSharesState } from '../sharing/useAccountShares';
import { useLocalShares, type LocalSharesState } from '../sharing/useLocalShares';
import type { Language } from '../translations';

type Item = { kind: 'account'; share: AccountShare } | { kind: 'local'; share: LocalShare };
interface Group { title?: string; items: Item[]; footer?: ReactNode }

function shareUrl(id: string): string {
  return new URL('/s/' + id, window.location.origin).toString();
}

function formatLocalDate(value: string, language: Language): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(language, { year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * The creator's library: shares in their account and shares this browser
 * published, as a list on the left and a large preview with actions on the
 * right. On narrow screens the list and the detail are separate views, linked
 * by `/library/:id`. Signed out, it shows this browser's shares only.
 */
export function LibraryPage() {
  const { isLoaded, isSignedIn, userId } = useAppAuth();
  const { t, language } = useLang();
  const gallery = galleryCopy[language];
  const title = shareCopy[language].manageShares;
  usePageMetadata({ title: title + ' – InkPoem', robots: 'noindex, nofollow' });

  return (
    <div className="min-h-screen bg-transparent">
      <header className="sticky top-0 z-10 border-b border-[rgba(34,48,52,0.08)] bg-[rgba(255,253,249,0.92)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold text-(--app-accent-900)">
            <Logo className="h-7 w-7" />
            <span>InkPoem</span>
          </Link>
          <nav aria-label="InkPoem" className="flex items-center gap-4 text-sm text-gray-500">
            {isSignedIn ? <Link to="/account" className="hover:text-(--app-accent-800)">{t('account')}</Link> : null}
            <Link to="/" className="flex items-center gap-1.5 hover:text-(--app-accent-800)">
              <ArrowLeft className="h-4 w-4" />{t('backToEditor')}
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="mb-5 text-2xl font-bold text-gray-900">{title}</h1>
        {!isLoaded ? (
          <p role="status" className="flex items-center gap-2 text-sm text-(--app-accent-700)">
            <Loader2 size={15} className="animate-spin" />{gallery.loading}
          </p>
        ) : isSignedIn ? (
          // Keyed by account so loads and mutations never cross accounts.
          <SignedInLibrary key={userId} language={language} />
        ) : (
          <AnonymousLibrary language={language} signInLabel={t('signIn')} />
        )}
      </main>
    </div>
  );
}

function AnonymousLibrary({ language, signInLabel }: { language: Language; signInLabel: string }) {
  const local = useLocalShares({ language });
  const gallery = galleryCopy[language];
  const copy = shareCopy[language];
  const ownedElsewhere = useMemo(() => readOwnedElsewhere(), []);
  const items = local.records.map((share): Item => ({ kind: 'local', share }));
  return (
    <LibraryLayout
      language={language}
      loading={!local.loaded}
      banners={(
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--app-accent-200) bg-(--app-accent-50) p-3 text-sm text-(--app-accent-800)">
            <p className="min-w-0 flex-1">{gallery.managerSignInHint}</p>
            <AuthSignInButton mode="modal">
              <button type="button" className="app-button-primary inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold">
                <LogIn className="h-4 w-4" />{signInLabel}
              </button>
            </AuthSignInButton>
          </div>
          {local.error ? <p role="alert" className="text-sm text-red-700">{local.error}</p> : null}
        </>
      )}
      groups={[{ items }]}
      empty={copy.libraryEmpty}
      renderDetail={(item) => item.kind === 'local' ? (
        <LocalDetail share={item.share} language={language} local={local}
          ownedElsewhere={ownedElsewhere.has(item.share.id)} />
      ) : null}
    />
  );
}

function SignedInLibrary({ language }: { language: Language }) {
  const [accountIds, setAccountIds] = useState<ReadonlySet<string> | null>(null);
  const account = useAccountShares({ language, onAccountIds: setAccountIds });
  const local = useLocalShares({ language });
  const gallery = galleryCopy[language];
  const { shares, nextCursor, loadingMore, unclaimed, loadFailed, loadDiagnostic, busy, error, notice, claimAll, load, loadMore } = account;
  // Recomputed after each account load, which is when a claim can change it.
  const ownedElsewhere = useMemo(() => (accountIds ? readOwnedElsewhere() : new Set<string>()), [accountIds]);

  const claim = async (targets?: LocalShare[]) => {
    await claimAll(targets);
    await local.refresh();
  };

  // Only a completed ownership lookup may hide this browser's keys; until
  // then, and if the account cannot be loaded, every local share stays listed.
  // A share being claimed stays listed until the reloaded account list has it,
  // so the open preview never disappears in between.
  const inAccountList = new Set(shares?.map((share) => share.id));
  const localOnly = local.records.filter((share) => !accountIds?.has(share.id)
    || (busy === 'claim' && !inAccountList.has(share.id)));
  const groups: Group[] = [];
  if (shares?.length) {
    groups.push({
      title: gallery.accountTitle,
      items: shares.map((share) => ({ kind: 'account', share })),
      footer: nextCursor ? (
        <button type="button" onClick={() => void loadMore()} disabled={loadingMore}
          className="app-button-secondary mt-1 w-full rounded-xl px-4 py-2.5 text-sm font-medium disabled:opacity-50">
          {loadingMore ? gallery.loading : gallery.loadMore}
        </button>
      ) : undefined,
    });
  }
  if (localOnly.length) {
    groups.push({ title: gallery.localOnlyTitle, items: localOnly.map((share) => ({ kind: 'local', share })) });
  }

  return (
    <LibraryLayout
      language={language}
      loading={(shares === null && !loadFailed) || !local.loaded}
      banners={(
        <>
          {unclaimed.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--app-accent-200) bg-(--app-accent-50) p-3 text-sm text-(--app-accent-800)">
              <p className="min-w-0 flex-1">{(loadFailed ? gallery.claimRecoveryBanner : gallery.claimBanner).replace('{count}', String(unclaimed.length))}</p>
              <button type="button" onClick={() => void claim()} disabled={!!busy}
                className="app-button-secondary rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50">
                {busy === 'claim' ? gallery.loading : gallery.claimButton}
              </button>
            </div>
          ) : null}
          {notice ? <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">{notice}</p> : null}
          {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
          {local.error ? <p role="alert" className="text-sm text-red-700">{local.error}</p> : null}
          {loadFailed ? (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              <span>{gallery.accountLoadError}{loadDiagnostic ? <span className="block text-xs">{loadDiagnostic}</span> : null}</span>
              <button type="button" onClick={() => void load()} className="shrink-0 underline">{gallery.retry}</button>
            </div>
          ) : null}
        </>
      )}
      groups={groups}
      empty={loadFailed ? null : gallery.accountEmpty}
      renderDetail={(item) => item.kind === 'account' ? (
        <AccountDetail share={item.share} language={language} state={account} />
      ) : (
        <LocalDetail share={item.share} language={language} local={local}
          ownedElsewhere={ownedElsewhere.has(item.share.id)}
          onClaim={() => void claim([item.share])} claiming={busy === 'claim'} />
      )}
    />
  );
}

function LibraryLayout({ language, loading, banners, groups, empty, renderDetail }: {
  language: Language;
  loading: boolean;
  banners: ReactNode;
  groups: Group[];
  empty: string | null;
  renderDetail: (item: Item) => ReactNode;
}) {
  const gallery = galleryCopy[language];
  const { id } = useParams();
  const navigate = useNavigate();
  const all = groups.flatMap((group) => group.items);
  const selected = id ? all.find((item) => item.share.id === id) ?? null : null;
  // Wide screens preview the first artwork when none is chosen.
  const preview = selected ?? (id ? null : all[0] ?? null);

  // After the open artwork is removed, return to the list instead of "not found".
  const shownId = useRef('');
  useEffect(() => {
    if (selected) shownId.current = selected.share.id;
    else if (id && !loading && shownId.current === id) {
      shownId.current = '';
      void navigate('/library', { replace: true });
    }
  }, [id, loading, navigate, selected]);

  return (
    <div className="space-y-4">
      {banners}
      {loading ? (
        <p role="status" className="flex items-center gap-2 text-sm text-(--app-accent-700)">
          <Loader2 size={15} className="animate-spin" />{gallery.loading}
        </p>
      ) : all.length === 0 ? (
        empty ? (
          <div className="app-panel-surface space-y-3 rounded-2xl p-8 text-center text-sm text-(--app-accent-700)">
            <p>{empty}</p>
            <Link to="/" className="app-button-primary inline-flex rounded-xl px-4 py-2 font-medium">{gallery.create}</Link>
          </div>
        ) : null
      ) : (
        <div className="grid gap-6 md:grid-cols-[minmax(16rem,20rem)_1fr]">
          <nav aria-label={gallery.managerAll} className={id ? 'hidden md:block' : undefined}>
            <div className="space-y-5 md:max-h-[calc(100dvh-12rem)] md:overflow-y-auto md:pr-1">
              {groups.map((group, index) => (
                <section key={group.title ?? index} aria-label={group.title} className="space-y-2">
                  {group.title && groups.length > 1 ? (
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-400">{group.title}</h2>
                  ) : null}
                  <ul className="space-y-2">
                    {group.items.map((item) => (
                      <li key={item.share.id}>
                        <LibraryListItem item={item} language={language}
                          current={item.share.id === preview?.share.id} implicit={!id} />
                      </li>
                    ))}
                  </ul>
                  {group.footer}
                </section>
              ))}
            </div>
          </nav>
          <section className={id ? undefined : 'hidden md:block'}>
            {id ? (
              <Link to="/library" className="mb-3 inline-flex items-center gap-1.5 text-sm text-(--app-accent-800) md:hidden">
                <ArrowLeft className="h-4 w-4" />{gallery.managerAll}
              </Link>
            ) : null}
            {preview ? (
              <div key={preview.kind + preview.share.id}>{renderDetail(preview)}</div>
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

function localStatus(share: LocalShare, language: Language): string {
  const copy = shareCopy[language];
  return share.state === 'published' ? copy.libraryPublished
    : share.state === 'pending' ? copy.libraryPending : copy.libraryUnverified;
}

function LibraryListItem({ item, language, current, implicit }: {
  item: Item; language: Language; current: boolean;
  /** The artwork is previewed by default, which only wide screens show. */
  implicit: boolean;
}) {
  const gallery = galleryCopy[language];
  const idle = 'border-(--app-accent-200) bg-white/75 hover:bg-(--app-accent-50)';
  const active = 'border-(--app-accent-400) bg-(--app-accent-50)';
  const state = !current ? idle : implicit
    ? idle + ' md:border-(--app-accent-400) md:bg-(--app-accent-50)' : active;
  const { share } = item;
  const published = item.kind === 'account' || item.share.state === 'published';
  const status = item.kind === 'account'
    ? (isInGallery(item.share) || item.share.galleryStatus === 'rejected' ? gallery.status[item.share.galleryStatus] : '')
    : localStatus(item.share, language);
  const date = item.kind === 'account'
    ? formatShareDate(item.share.publishedAt, language) : formatLocalDate(item.share.createdAt, language);
  return (
    <Link to={'/library/' + share.id} aria-current={current && !implicit ? 'page' : undefined}
      className={'flex items-center gap-3 rounded-xl border p-2 transition-colors ' + state}>
      {published ? (
        <img src={'/s/' + share.id + '/card.jpg'} alt="" loading="lazy" width={1200} height={630}
          className="aspect-[1200/630] w-24 shrink-0 rounded-md bg-white object-cover" />
      ) : (
        <span className="flex aspect-[1200/630] w-24 shrink-0 items-center justify-center rounded-md bg-white/80 text-(--app-accent-400)">
          <ImageOff size={18} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-(--app-accent-900)">{share.title || gallery.untitled}</span>
        <span className="block text-xs text-(--app-accent-600)">{date}</span>
        {status ? <span className="block truncate text-xs text-(--app-accent-700)">{status}</span> : null}
      </span>
    </Link>
  );
}

function DetailFrame({ preview, children }: { preview: ReactNode; children: ReactNode }) {
  return (
    <article className="app-panel-surface grid gap-5 rounded-2xl p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      {preview}
      <div className="space-y-4">{children}</div>
    </article>
  );
}

function PreviewImage({ id, src, alt }: { id: string; src: string; alt: string }) {
  return (
    <a href={'/s/' + id} target="_blank" rel="noopener noreferrer"
      className="flex justify-center overflow-hidden rounded-xl bg-[#f7f4ed] p-2 sm:p-4">
      <img src={src} alt={alt}
        className="max-h-[65dvh] w-auto max-w-full rounded-md object-contain shadow-sm lg:max-h-[calc(100dvh-14rem)]" />
    </a>
  );
}

function LinkActions({ id, language, copied, onCopy }: { id: string; language: Language; copied: boolean; onCopy: () => void }) {
  const copy = shareCopy[language];
  const gallery = galleryCopy[language];
  return (
    <>
      <label className="block text-xs text-(--app-accent-700)">
        {gallery.managerLink}
        <input readOnly value={shareUrl(id)} onFocus={(event) => event.target.select()}
          className="mt-1 w-full rounded-lg border border-(--app-accent-200) bg-white p-2 text-sm text-slate-900" />
      </label>
      <div className="flex flex-wrap gap-2">
        <a href={'/s/' + id} target="_blank" rel="noopener noreferrer"
          className="app-button-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm">
          <ExternalLink size={15} />{copy.view}
        </a>
        <button type="button" onClick={onCopy}
          className="app-button-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm">
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? copy.copied : copy.copy}
        </button>
      </div>
    </>
  );
}

const revokeTriggerClass = 'inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-sm text-red-800 disabled:opacity-50';

function AccountDetail({ share, language, state }: { share: AccountShare; language: Language; state: AccountSharesState }) {
  const copy = shareCopy[language];
  const gallery = galleryCopy[language];
  const { busy, copiedId, confirmingId, setConfirmingId, revoke, toggleGallery, copyLink } = state;
  return (
    <DetailFrame preview={<PreviewImage id={share.id} src={share.imageUrl} alt={share.title || gallery.untitled} />}>
      <div>
        <h2 className="text-xl font-semibold text-(--app-accent-900)">{share.title || gallery.untitled}</h2>
        {share.author ? <p className="text-sm text-(--app-accent-700)">{share.author}</p> : null}
        <p className="mt-1 text-xs text-(--app-accent-600)">
          {gallery.managerPublished.replace('{date}', formatShareDate(share.publishedAt, language))} · {share.permanent || !share.expiresAt
            ? gallery.permanent : gallery.expiresOn.replace('{date}', formatShareDate(share.expiresAt, language))}
        </p>
      </div>
      <LinkActions id={share.id} language={language} copied={copiedId === share.id} onCopy={() => void copyLink(share)} />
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

function LocalDetail({ share, language, local, ownedElsewhere, onClaim, claiming = false }: {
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
    <DetailFrame preview={preview}>
      <div>
        <h2 className="text-xl font-semibold text-(--app-accent-900)">{share.title || gallery.untitled}</h2>
        {share.author ? <p className="text-sm text-(--app-accent-700)">{share.author}</p> : null}
        <p className="mt-1 text-xs text-(--app-accent-600)">
          {gallery.managerCreated.replace('{date}', formatLocalDate(share.createdAt, language))} · {localStatus(share, language)}
        </p>
      </div>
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
            className="app-button-primary rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50">
            {claiming ? gallery.loading : gallery.claimButton}
          </button>
        ) : null}
        <button type="button" onClick={() => void local.check(share)} disabled={busy}
          className="app-button-secondary rounded-lg px-3 py-2 text-sm disabled:opacity-50">
          {local.action === share.id ? copy.loading : copy.libraryCheck}
        </button>
      </div>
      <details className="text-xs text-(--app-accent-700)">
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
      <div className="flex flex-wrap border-t border-(--app-accent-100) pt-4">
        <RevokeConfirm confirming={local.confirmingId === share.id} disabled={busy}
          onRequest={() => local.setConfirmingId(share.id)} onCancel={() => local.setConfirmingId('')}
          onConfirm={() => void local.remove(share)} triggerClassName={revokeTriggerClass}
          trigger={<><Trash2 size={15} />{local.action === share.id ? copy.revoking : copy.revoke}</>}
          message={copy.revokeConfirm} confirmLabel={copy.revokeConfirmAction} cancelLabel={copy.cancel} />
      </div>
    </DetailFrame>
  );
}
