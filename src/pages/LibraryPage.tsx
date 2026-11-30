import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, ChevronRight, Copy, ExternalLink, ImageOff, LayoutGrid, List, Loader2, LogIn, Plus, Trash2 } from 'lucide-react';
import { AuthSignInButton } from '../components/auth/ClerkUi';
import { Logo } from '../components/logo';
import { useAppAuth } from '../context/auth';
import { useLang } from '../hooks/useLang';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { readOwnedElsewhere, type AccountShare } from '../sharing/accountSharesApi';
import { shareCopy } from '../sharing/copy';
import { galleryCopy } from '../sharing/galleryCopy';
import { RevokeConfirm } from '../sharing/RevokeConfirm';
import { createLocalSharesReader, type LocalShare } from '../sharing/shareLibrary';
import { formatShareDate, isInGallery, useAccountShares, type AccountSharesState } from '../sharing/useAccountShares';
import { useLocalShares, type LocalSharesState } from '../sharing/useLocalShares';
import type { Language } from '../translations';
import './library.css';

type Item = { kind: 'account'; share: AccountShare } | { kind: 'local'; share: LocalShare };
interface Group { title?: string; items: Item[]; footer?: ReactNode }
type LibraryView = 'grid' | 'list';
interface CollectionPosition { scrollY: number; artworkId?: string }
interface LibraryNavigationState { collectionKey?: string }
const VIEW_KEY = 'poem-to-image.library-view';

function readLibraryView(): LibraryView {
  try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'; }
  catch { return 'grid'; }
}

function shareUrl(id: string): string {
  return new URL('/s/' + id, window.location.origin).toString();
}

function formatLocalDate(value: string, language: Language): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(language, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** The creator's collection and independent artwork detail, on every screen size. */
export function LibraryPage() {
  const { isLoaded, isSignedIn, userId } = useAppAuth();
  const { t, language } = useLang();
  const gallery = galleryCopy[language];
  const title = shareCopy[language].manageShares;
  usePageMetadata({ title: title + ' – InkPoem', robots: 'noindex, nofollow' });

  return (
    <div className="library-page min-h-dvh">
      <header className="library-topbar sticky top-0 z-10">
        <div className="mx-auto flex min-h-14 max-w-6xl flex-wrap items-center justify-between gap-x-4 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold text-(--app-accent-900)">
            <Logo className="h-7 w-7" />
            <span>InkPoem</span>
          </Link>
          <nav aria-label="InkPoem" className="flex flex-wrap items-center gap-3 py-2 text-xs text-gray-600 sm:gap-5 sm:text-sm">
            {isSignedIn ? <Link to="/account" className="hover:text-(--app-accent-800)">{t('account')}</Link> : null}
            <Link to="/" className="flex items-center gap-1.5 hover:text-(--app-accent-800)">
              <ArrowLeft className="h-4 w-4" />{t('backToEditor')}
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-14 pt-7 sm:px-6 sm:pt-9">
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
      promos={null}
      alerts={(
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
  const { id: detailId } = useParams();
  const [accountIds, setAccountIds] = useState<ReadonlySet<string> | null>(null);
  const readLocalShares = useMemo(() => createLocalSharesReader(), []);
  const account = useAccountShares({ language, detailId, onAccountIds: setAccountIds, readLocalShares });
  const local = useLocalShares({ language, readLocalShares });
  const gallery = galleryCopy[language];
  const { shares, detailShare, detailLoading, detailError, retryDetail, nextCursor, loadingMore,
    unclaimed, loadFailed, loadDiagnostic, busy, error, notice, claimAll, load, loadMore } = account;
  const visibleShares = detailShare ? [...(shares ?? []), detailShare] : shares;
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
  const inAccountList = new Set(visibleShares?.map((share) => share.id));
  const localOnly = local.records.filter((share) => !accountIds?.has(share.id)
    || (busy === 'claim' && !inAccountList.has(share.id)));
  const collectionPending = accountIds === null || !local.loaded;
  const groups: Group[] = [];
  if (visibleShares?.length || nextCursor) {
    groups.push({
      title: gallery.libraryAccountGroup,
      items: (visibleShares ?? []).map((share) => ({ kind: 'account', share })),
      footer: nextCursor ? (
        <button type="button" onClick={() => void loadMore()} disabled={loadingMore || account.ownershipLoading}
          className="library-secondary mx-auto mt-5 block min-h-11 rounded-lg px-6 py-2.5 text-sm font-medium disabled:opacity-50">
          {loadingMore ? gallery.loading : gallery.loadMore}
        </button>
      ) : undefined,
    });
  }
  if (!collectionPending && localOnly.length) {
    groups.push({ title: gallery.localOnlyTitle, items: localOnly.map((share) => ({ kind: 'local', share })) });
  }

  return (
    <LibraryLayout
      language={language}
      loading={(shares === null && !loadFailed) || detailLoading
        || (!!detailId && (account.ownershipLoading || collectionPending))
        || (collectionPending && !visibleShares?.length)}
      collectionPending={collectionPending}
      detailUnavailable={loadFailed || !!detailError}
      promos={unclaimed.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--app-accent-200) bg-(--app-accent-50) p-3 text-sm text-(--app-accent-800)">
          <p className="min-w-0 flex-1 basis-48" title={(loadFailed ? gallery.claimRecoveryBanner : gallery.claimBanner).replace('{count}', String(unclaimed.length))}>
            {(loadFailed ? gallery.claimRecoveryBanner : gallery.claimBannerShort).replace('{count}', String(unclaimed.length))}
          </p>
          <button type="button" onClick={() => void claim()} disabled={!!busy}
            className="app-button-secondary shrink-0 rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50">
            {busy === 'claim' ? gallery.loading : gallery.claimButton}
          </button>
        </div>
      ) : null}
      alerts={(
        <>
          {notice ? <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">{notice}</p> : null}
          {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
          {local.error ? <p role="alert" className="text-sm text-red-700">{local.error}</p> : null}
          {detailError ? (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              <span>{gallery.accountLoadError}<span className="block text-xs">{detailError}</span></span>
              <button type="button" onClick={retryDetail} className="shrink-0 underline">{gallery.retry}</button>
            </div>
          ) : null}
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

function LibraryLayout({ language, loading, collectionPending = false, detailUnavailable = false, promos, alerts, groups, empty, renderDetail }: {
  language: Language;
  loading: boolean;
  collectionPending?: boolean;
  detailUnavailable?: boolean;
  promos: ReactNode;
  alerts: ReactNode;
  groups: Group[];
  empty: string | null;
  renderDetail: (item: Item) => ReactNode;
}) {
  const gallery = galleryCopy[language];
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const originKey = (location.state as LibraryNavigationState | null)?.collectionKey;
  const [view, setView] = useState<LibraryView>(readLibraryView);
  const positions = useRef(new Map<string, CollectionPosition>());
  const navigation = useRef<{ key: string; restored: boolean } | null>(null);
  const layoutRef = useRef<HTMLDivElement>(null);
  const all = groups.flatMap((group) => group.items);
  const selected = id ? all.find((item) => item.share.id === id) ?? null : null;
  const hasPages = groups.some((group) => group.footer);

  const chooseView = (next: LibraryView) => {
    setView(next);
    try { localStorage.setItem(VIEW_KEY, next); }
    catch { /* The preference still works for this visit. */ }
  };

  // This route keeps the account hook and loaded pages mounted. Restore the
  // collection's scroll on Back or the explicit return link, not on mutations.
  useLayoutEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => { window.history.scrollRestoration = previous; };
  }, []);
  // Each collection history entry owns its position. An explicit return link
  // creates a new entry initialized from the collection that opened the detail.
  // POP visits reuse their own saved entry instead of inheriting another visit.
  useLayoutEffect(() => {
    if (navigation.current?.key !== location.key) {
      navigation.current = { key: location.key, restored: false };
      if (id) window.scrollTo(0, 0);
    }
    if (loading || navigation.current.restored) return;
    // Fresh collections become interactive before ownership settles. Restore
    // before their first paint, never after the user has started browsing.
    const inherited = originKey ? positions.current.get(originKey) : undefined;
    const saved = positions.current.get(location.key) ?? inherited;
    if (collectionPending && (id || saved || originKey)) return;
    navigation.current.restored = true;
    const layout = layoutRef.current;
    if (id) {
      (layout?.querySelector<HTMLElement>('article h1') ??
        layout?.querySelector<HTMLElement>('[data-library-back]'))?.focus({ preventScroll: true });
      return;
    }
    const position = saved ? { ...saved } : { scrollY: 0 };
    positions.current.set(location.key, position);
    const artwork = Array.from(layout?.querySelectorAll<HTMLElement>('[data-library-artwork]') ?? [])
      .find((element) => element.dataset.libraryArtwork === position.artworkId);
    (artwork ?? layout?.querySelector<HTMLElement>('h1'))?.focus({ preventScroll: true });
    window.scrollTo(0, position.scrollY);
  }, [id, loading, collectionPending, location.key, originKey]);

  // Capture scrolling even when a user leaves via browser Back/Forward rather
  // than activating a link. Do not save during cleanup: the detail DOM can
  // already have replaced the taller collection and clamped the scroll offset.
  useLayoutEffect(() => {
    if (id || loading || !navigation.current?.restored) return;
    const save = () => {
      const position = positions.current.get(location.key) ?? { scrollY: 0 };
      position.scrollY = window.scrollY;
      positions.current.set(location.key, position);
    };
    window.addEventListener('scroll', save, { passive: true });
    // Capture before the router's popstate listener can replace the DOM.
    // A scroll event may still be queued when history traversal begins.
    window.addEventListener('popstate', save, true);
    return () => {
      window.removeEventListener('scroll', save);
      window.removeEventListener('popstate', save, true);
    };
  }, [id, loading, collectionPending, location.key]);

  const rememberOpen = (artworkId: string) => {
    positions.current.set(location.key, { scrollY: window.scrollY, artworkId });
  };

  // After a successfully removed open artwork, return to the collection.
  // A direct lookup that never resolved must still show the not-found state.
  const shownId = useRef('');
  useEffect(() => {
    if (selected) shownId.current = selected.share.id;
    else if (!id) shownId.current = '';
    else if (!loading && !detailUnavailable && shownId.current === id) {
      shownId.current = '';
      void navigate('/library', { replace: true, state: { collectionKey: originKey } });
    }
  }, [id, loading, detailUnavailable, navigate, originKey, selected]);

  return (
    <div ref={layoutRef} className="space-y-5">
      {id ? (
        <div className="mx-auto max-w-3xl">
          <Link to="/library" state={{ collectionKey: originKey }} data-library-back
            className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-(--app-accent-800) hover:underline">
            <ArrowLeft size={16} aria-hidden="true" />{gallery.managerAll}
          </Link>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 tabIndex={-1} className="library-heading">{gallery.accountTitle}</h1>
            {!loading ? <p aria-hidden={collectionPending || undefined} className={'library-muted mt-1.5 text-sm' + (collectionPending ? ' invisible' : '')}>{gallery.libraryLoaded.replace('{count}', all.length.toLocaleString(language))}</p> : null}
          </div>
          <Link to="/" className="library-primary inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold">
            <Plus size={17} aria-hidden="true" />{gallery.create}
          </Link>
        </div>
      )}
      {!id ? promos : null}
      {alerts}
      {loading ? (
        <p role="status" className="flex items-center gap-2 text-sm text-(--app-accent-700)">
          <Loader2 size={15} className="animate-spin" />{gallery.loading}
        </p>
      ) : id ? (
        <section className="mx-auto max-w-3xl">
          {selected ? (
            <div key={selected.kind + selected.share.id}>{renderDetail(selected)}</div>
          ) : detailUnavailable ? null : (
            <p className="library-detail-panel p-8 text-center text-sm text-(--app-accent-800)">{gallery.managerNotFound}</p>
          )}
        </section>
      ) : all.length === 0 && !hasPages ? (
        empty ? <div className="library-detail-panel p-10 text-center text-sm text-(--app-accent-800)">{empty}</div> : null
      ) : (
        <nav aria-label={gallery.managerAll} className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium">{gallery.managerAll}</span>
            <div role="group" aria-label={gallery.libraryView} className="library-view-toggle">
              <button type="button" aria-pressed={view === 'grid'} onClick={() => chooseView('grid')}>
                <LayoutGrid size={16} aria-hidden="true" />{gallery.libraryGrid}
              </button>
              <button type="button" aria-pressed={view === 'list'} onClick={() => chooseView('list')}>
                <List size={16} aria-hidden="true" />{gallery.libraryList}
              </button>
            </div>
          </div>
          {groups.map((group, index) => (
            <section key={group.title ?? index} aria-label={group.title} className="space-y-3">
              {group.title ? <h2 className="library-muted text-sm font-semibold">{group.title}</h2> : null}
              <ul className={view === 'grid' ? 'library-grid' : 'library-list'} data-view={view}>
                {group.items.map((item, itemIndex) => (
                  <li key={item.share.id}>
                    <LibraryListItem item={item} language={language} collectionKey={location.key}
                      eager={index === 0 && itemIndex < 4} priority={index === 0 && itemIndex === 0}
                      onOpen={() => rememberOpen(item.share.id)} />
                  </li>
                ))}
              </ul>
              {group.footer}
            </section>
          ))}
          {collectionPending ? <p role="status" className="flex items-center gap-2 text-sm text-(--app-accent-700)">
            <Loader2 size={15} className="animate-spin" />{gallery.loading}
          </p> : null}
        </nav>
      )}
    </div>
  );
}

function localStatus(share: LocalShare, language: Language): string {
  const copy = shareCopy[language];
  return share.state === 'published' ? copy.libraryPublished
    : share.state === 'pending' ? copy.libraryPending : copy.libraryUnverified;
}

function ArtworkThumb({ src, eager, priority }: { src: string; eager: boolean; priority: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <ImageOff size={22} aria-hidden="true" />;
  return (
    <img src={src} alt="" loading={eager ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : 'auto'}
      decoding="async" className="library-thumb" onError={() => setFailed(true)} />
  );
}

function LibraryListItem({ item, language, collectionKey, eager, priority, onOpen }: {
  item: Item; language: Language; collectionKey: string; eager: boolean; priority: boolean; onOpen: () => void;
}) {
  const gallery = galleryCopy[language];
  const { share } = item;
  const published = item.kind === 'account' || item.share.state === 'published';
  const listed = item.kind === 'account' && item.share.galleryStatus === 'listed';
  const status = item.kind === 'account'
    ? (item.share.galleryStatus === 'none' ? gallery.libraryLinkOnly : gallery.status[item.share.galleryStatus])
    : localStatus(item.share, language);
  const date = item.kind === 'account'
    ? formatShareDate(item.share.publishedAt, language) : formatLocalDate(item.share.createdAt, language);
  // Account rows know whether the derivative was durably published. Local
  // records use the same endpoint, which selects the original without probing R2.
  const src = item.kind === 'account' ? item.share.thumbnailUrl ?? item.share.imageUrl : '/s/' + share.id + '/thumb.jpg';
  return (
    <Link to={'/library/' + share.id} state={{ collectionKey }} data-library-artwork={share.id}
      className="library-item" onClick={(event) => {
      if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onOpen();
    }}>
      <span className="library-thumb-frame">
        {published ? <ArtworkThumb key={src} src={src} eager={eager} priority={priority} /> : <ImageOff size={22} aria-hidden="true" />}
      </span>
      <span className="library-item-info">
        <span className="library-item-title">{share.title || gallery.untitled}</span>
        {share.author ? <span className="library-muted library-item-author">{share.author}</span> : null}
      </span>
      <span className="library-item-meta">
        <span className="library-muted library-date">{date}</span>
        <span className={'library-status' + (listed ? ' library-status-listed' : '')}>{status}</span>
      </span>
      <ChevronRight size={17} className="library-item-chevron" aria-hidden="true" />
    </Link>
  );
}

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

function AccountDetail({ share, language, state }: { share: AccountShare; language: Language; state: AccountSharesState }) {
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
