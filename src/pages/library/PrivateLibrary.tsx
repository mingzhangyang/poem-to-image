import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, History, LayoutGrid, List, Lock, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { deleteCloudProject, getCloudProjectUsage, listCloudProjects, type CloudProject, type CloudOpenProject } from '../../cloudProjects/api';
import { CloudStorageUsage, formatCloudBytes } from '../../cloudProjects/CloudStorageUsage';
import { useCloudOwner, useCloudQuery } from '../../cloudProjects/useCloudQueries';
import { prepareCloudOpen } from '../../cloudProjects/navigation';
import { privateLibraryCopy } from '../../cloudProjects/libraryCopy';
import { cloudProjectCopy } from '../../cloudProjects/copy';
import { galleryCopy } from '../../sharing/galleryCopy';
import { libraryDeletionCopy } from '../../sharing/libraryDeletionCopy';
import { shareCopy } from '../../sharing/copy';
import { RevokeConfirm } from '../../sharing/RevokeConfirm';
import type { Language } from '../../translations';
import type { LibraryView } from './libraryCollectionModel';
import { readLibraryView, writeLibraryView } from './useLibraryNavigation';
import { PrivateProjectThumbnail } from './PrivateProjectThumbnail';
import { historyCopy } from '../../cloudProjects/historyCopy';
import { workCopy } from '../../cloudProjects/workCopy';
import { noteCloudProjectDeletion } from '../../editorDraftStore';

const ProjectHistoryDialog = lazy(async () => ({ default: (await import('./ProjectHistoryDialog')).ProjectHistoryDialog }));

export function PrivateLibrary({ language, accountId }: { language: Language; accountId: string }) {
  const copy = privateLibraryCopy[language];
  const gallery = galleryCopy[language];
  const navigate = useNavigate();
  const makeOwner = useCloudOwner(accountId);
  const projects = useCloudQuery(makeOwner, listCloudProjects);
  const usage = useCloudQuery(makeOwner, getCloudProjectUsage);
  const [view, setView] = useState<LibraryView>(readLibraryView);
  const [historyProject, setHistoryProject] = useState<CloudProject | null>(null);
  const [actions, setActions] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const [notice, setNotice] = useState<'deleted' | 'failed' | 'conflict' | 'localFailed' | null>(null);
  const deletion = useRef<AbortController | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => () => {
    deletion.current?.abort();
    deletion.current = null;
  }, []);
  const remove = async (project: CloudProject) => {
    if (deletion.current) return;
    const controller = new AbortController();
    const owner = makeOwner(controller.signal);
    if (!owner.isCurrent()) return;
    deletion.current = controller;
    setBusy(true);
    setNotice(null);
    const timer = setTimeout(() => controller.abort(), 20_000);
    const current = () => deletion.current === controller && owner.isCurrent();
    try {
      // Preserve the displayed revision even after an uncertain result. A
      // conflict is not permission to delete a different, newer snapshot.
      // Persist uncertainty before dispatch, so even a lost DELETE response
      // cannot leave the matching browser draft falsely marked Saved.
      await noteCloudProjectDeletion(accountId, project.id, project.revision, false);
      await deleteCloudProject(owner, project);
      let persisted = true;
      try {
        await noteCloudProjectDeletion(accountId, project.id, project.revision, true);
      } catch {
        // The remote deletion succeeded; the preflight marker still protects
        // the retained draft from being treated as clean.
        persisted = false;
      }
      if (!current() || controller.signal.aborted) return;
      setRemoved(previous => new Set([...previous, project.id]));
      setConfirming(null);
      setActions(null);
      setNotice(persisted ? 'deleted' : 'localFailed');
      headingRef.current?.focus({ preventScroll: true });
      void usage.refetch();
    } catch (error) {
      if (current()) setNotice(error instanceof Error && error.message === 'PROJECT_CONFLICT' ? 'conflict' : 'failed');
    } finally {
      clearTimeout(timer);
      if (deletion.current === controller) {
        deletion.current = null;
        if (owner.isCurrent()) setBusy(false);
      }
    }
  };
  const refresh = () => {
    if (deletion.current) return;
    setNotice(null);
    setActions(null);
    setConfirming(null);
    void projects.refetch();
    void usage.refetch();
  };
  const open = (project: CloudOpenProject) => {
    if (deletion.current) return;
    // A fresh editor must confirm replacing its local draft after boot.
    // Keep only an opaque one-shot nonce in router history state.
    const nonce = prepareCloudOpen(accountId, project);
    void navigate('/', { state: { cloudOpenNonce: nonce } });
  };
  const chooseView = (next: LibraryView) => { setView(next); writeLibraryView(next); };
  const visible = projects.data?.filter(project => !removed.has(project.id)) ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 ref={headingRef} tabIndex={-1} className="library-heading app-page-title">{copy.private}</h1>
          <p className="library-muted mt-1.5 text-sm">{copy.privateHint}</p>
        </div>
        <Link to="/" className="library-primary inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold">
          <Plus size={17} aria-hidden="true" />{copy.create}
        </Link>
      </div>
      <section className="library-detail-panel p-4 sm:p-5" aria-label={copy.storage}>
        <CloudStorageUsage language={language} {...usage} retry={() => void usage.refetch()} />
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" className="library-secondary min-h-11 rounded-lg px-3 text-sm" disabled={busy || projects.loading}
          onClick={refresh}>{copy.reload}</button>
        <div role="group" aria-label={gallery.libraryView} className="library-view-toggle">
          <button type="button" aria-pressed={view === 'grid'} onClick={() => chooseView('grid')}><LayoutGrid size={16} aria-hidden="true"/>{gallery.libraryGrid}</button>
          <button type="button" aria-pressed={view === 'list'} onClick={() => chooseView('list')}><List size={16} aria-hidden="true"/>{gallery.libraryList}</button>
        </div>
      </div>
      {notice && <p role={notice === 'deleted' ? 'status' : 'alert'} className={notice === 'deleted' ? 'text-sm text-(--app-brand)' : 'text-sm text-red-700'}>
        {notice === 'deleted' ? copy.deleted : notice === 'conflict' ? copy.deleteConflict
          : notice === 'localFailed' ? workCopy[language].localFailed : copy.deleteFailed}
      </p>}
      {projects.loading ? <p role="status" className="text-sm text-(--app-muted)">{gallery.loading}</p>
        : projects.error ? <p role="alert" className="text-sm text-red-700">{copy.loadFailed}</p>
        : visible.length === 0 ? <p className="library-detail-panel p-10 text-center text-sm text-(--app-muted)">{cloudProjectCopy[language].empty}</p>
        : (
          <ul className={view === 'grid' ? 'library-grid' : 'library-list'} data-view={view} aria-label={copy.private}>
            {visible.map(project => (
              <li key={project.id + ':' + project.revision}>
                <button type="button" className="library-item w-full text-left disabled:opacity-70"
                  aria-label={copy.edit + ': ' + project.title} disabled={busy} onClick={() => open(project)}>
                  <PrivateProjectThumbnail project={project} makeOwner={makeOwner}/>
                  <span className="library-item-info">
                    <span className="library-item-title">{project.title}</span>
                    <span className="library-muted library-item-author inline-flex items-center gap-1"><Lock size={12} aria-hidden="true"/>{copy.edit}</span>
                  </span>
                  <span className="library-item-meta">
                    <time className="library-muted library-date" dateTime={project.updatedAt}>{new Date(project.updatedAt).toLocaleDateString(language)}</time>
                    <span className="library-muted">{formatCloudBytes(project.byteSize, language)}</span>
                  </span>
                  <ChevronRight size={17} className="library-item-chevron" aria-hidden="true"/>
                </button>
                <button type="button" className="library-card-action-trigger"
                  aria-label={libraryDeletionCopy[language].actions + ': ' + project.title}
                  aria-expanded={actions === project.id} disabled={busy}
                  onClick={() => { setActions(actions === project.id ? null : project.id); setConfirming(null); }}>
                  <MoreHorizontal size={20} aria-hidden="true"/>
                </button>
                {actions === project.id && (
                  <div className="library-card-action-panel">
                    <button type="button" className="library-secondary inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-2 text-sm"
                      disabled={busy} onClick={() => { setHistoryProject(project); setActions(null); setConfirming(null); }}>
                      <History size={15} aria-hidden="true"/>{historyCopy[language].heading}
                    </button>
                    <RevokeConfirm confirming={confirming === project.id} disabled={busy}
                      onRequest={() => setConfirming(project.id)} onCancel={() => setConfirming(null)}
                      onConfirm={() => void remove(project)}
                      triggerClassName="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-sm text-red-800 disabled:opacity-50"
                      trigger={<><Trash2 size={15} aria-hidden="true"/>{copy.delete}</>}
                      message={copy.confirmDelete} confirmLabel={libraryDeletionCopy[language].deleteAction} cancelLabel={shareCopy[language].cancel} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      {historyProject && <Suspense fallback={<p role="status">{gallery.loading}</p>}>
        <ProjectHistoryDialog key={historyProject.id} project={historyProject} language={language} makeOwner={makeOwner}
          onClose={() => setHistoryProject(null)} onOpen={open} onRefresh={() => { void projects.refetch(); void usage.refetch(); }} />
      </Suspense>}
    </div>
  );
}
