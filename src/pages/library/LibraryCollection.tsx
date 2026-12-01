import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, ImageOff, LayoutGrid, List, Loader2 } from 'lucide-react';
import { galleryCopy } from '../../sharing/galleryCopy';
import { formatShareDate } from '../../sharing/useAccountShares';
import type { Language } from '../../translations';
import type { Group, Item, LibraryView } from './libraryCollectionModel';
import { formatLocalDate, localStatus } from './libraryDisplay';

interface LibraryCollectionProps {
  language: Language;
  groups: Group[];
  empty: string | null;
  view: LibraryView;
  chooseView: (view: LibraryView) => void;
  collectionKey: string;
  rememberOpen: (artworkId: string) => void;
  collectionPending: boolean;
  renderRemoval: (item: Item, compact?: boolean) => ReactNode;
}

/** Only collection presentation: keep thumbnails, paging and link semantics intact. */
export function LibraryCollection({
  language, groups, empty, view, chooseView, collectionKey, rememberOpen, collectionPending, renderRemoval,
}: LibraryCollectionProps) {
  const gallery = galleryCopy[language];
  if (!groups.some((group) => group.items.length || group.footer)) {
    return empty ? <div className="library-detail-panel p-10 text-center text-sm text-(--app-accent-800)">{empty}</div> : null;
  }
  return (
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
                <LibraryListItem item={item} language={language} collectionKey={collectionKey}
                  eager={index === 0 && itemIndex < 4} priority={index === 0 && itemIndex === 0}
                  onOpen={() => rememberOpen(item.share.id)} />
                {renderRemoval(item, true)}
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
  );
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
