import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type { Item, LibraryView } from './libraryCollectionModel';

interface CollectionPosition { scrollY: number; artworkId?: string }
interface LibraryNavigationState { collectionKey?: string }
const VIEW_KEY = 'poem-to-image.library-view';

export function readLibraryView(): LibraryView {
  try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'; }
  catch { return 'grid'; }
}

export function writeLibraryView(view: LibraryView): void {
  try { localStorage.setItem(VIEW_KEY, view); }
  catch { /* The preference still works for this visit. */ }
}

interface LibraryNavigationOptions {
  items: Item[];
  loading: boolean;
  collectionPending: boolean;
  detailUnavailable: boolean;
  /** Explicitly completed local removal, independent of account lookup errors. */
  removedId: string;
}

/** One mounted library owns view preference and collection history across detail routes. */
export function useLibraryNavigation({ items, loading, collectionPending, detailUnavailable, removedId }: LibraryNavigationOptions) {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const originKey = (location.state as LibraryNavigationState | null)?.collectionKey;
  const [view, setView] = useState<LibraryView>(readLibraryView);
  const positions = useRef(new Map<string, CollectionPosition>());
  const navigation = useRef<{ key: string; restored: boolean } | null>(null);
  const layoutRef = useRef<HTMLDivElement>(null);
  const selected = id ? items.find((item) => item.share.id === id) ?? null : null;

  const chooseView = (next: LibraryView) => {
    setView(next);
    writeLibraryView(next);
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
    else if (shownId.current === id && (removedId === id || (!loading && !detailUnavailable))) {
      shownId.current = '';
      void navigate('/library', { replace: true, state: { collectionKey: originKey } });
    }
  }, [id, loading, detailUnavailable, removedId, navigate, originKey, selected]);

  return { id, originKey, view, chooseView, layoutRef, selected, collectionKey: location.key, rememberOpen };
}
