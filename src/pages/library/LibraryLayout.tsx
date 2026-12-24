import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Loader2, Plus } from 'lucide-react';
import { galleryCopy } from '../../sharing/galleryCopy';
import type { Language } from '../../translations';
import { LibraryCollection } from './LibraryCollection';
import type { Group, Item } from './libraryCollectionModel';
import { useLibraryNavigation } from './useLibraryNavigation';

/** Stable route shell: the source and navigation hooks outlive either branch of the view. */
export function LibraryLayout({ language, title, subtitle, loading, collectionPending = false, detailUnavailable = false, removedId = '', promos, alerts, groups, empty, renderDetail, renderRemoval }: {
  language: Language;
  /** Heading of the collection; defaults to the shared library title. */
  title?: string;
  /** One line under the heading saying what this collection holds. */
  subtitle?: string;
  loading: boolean;
  collectionPending?: boolean;
  detailUnavailable?: boolean;
  removedId?: string;
  promos: ReactNode;
  alerts: ReactNode;
  groups: Group[];
  empty: string | null;
  renderDetail: (item: Item) => ReactNode;
  renderRemoval: (item: Item, compact?: boolean) => ReactNode;
}) {
  const gallery = galleryCopy[language];
  const all = groups.flatMap((group) => group.items);
  const { id, originKey, view, chooseView, layoutRef, selected, collectionKey, rememberOpen } =
    useLibraryNavigation({ items: all, loading, collectionPending, detailUnavailable, removedId });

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
            <h1 tabIndex={-1} className="library-heading app-page-title">{title ?? gallery.accountTitle}</h1>
            {subtitle ? <p className="library-muted mt-1.5 text-sm">{subtitle}</p> : null}
            {!loading && all.length > 0 ? <p aria-hidden={collectionPending || undefined} className={'library-muted mt-1.5 text-sm' + (collectionPending ? ' invisible' : '')}>{gallery.libraryLoaded.replace('{count}', all.length.toLocaleString(language))}</p> : null}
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
      ) : (
        <LibraryCollection language={language} groups={groups} empty={empty}
          view={view} chooseView={chooseView} collectionKey={collectionKey}
          rememberOpen={rememberOpen} collectionPending={collectionPending} renderRemoval={renderRemoval} />
      )}
    </div>
  );
}
