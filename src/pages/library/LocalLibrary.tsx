import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Download, FileUp, HardDrive, LayoutGrid, List, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { formatCloudBytes } from '../../cloudProjects/CloudStorageUsage';
import { galleryCopy } from '../../sharing/galleryCopy';
import { libraryDeletionCopy } from '../../sharing/libraryDeletionCopy';
import { shareCopy } from '../../sharing/copy';
import { RevokeConfirm } from '../../sharing/RevokeConfirm';
import type { Language } from '../../translations';
import { localWorksCopy } from '../../localWorks/copy';
import { encodeLocalWork, fileTitle, importLocalWorkFile, LOCAL_WORK_FILE_EXTENSION, saveFile } from '../../localWorks/file';
import { ensureDraftLocalWorkId } from '../../editorDraft/database';
import { syncDraftToLibrary } from '../../localWorks/draftSync';
import { prepareLocalOpen } from '../../localWorks/navigation';
import { deleteLocalWork, estimateStorage, listLocalWorks, requestPersistentStorage, type LocalWorkSummary } from '../../localWorks/store';
import { getTemplatePreviewStyle } from '../../templates/preview-style';
import type { LibraryView } from './libraryCollectionModel';
import { readLibraryView, writeLibraryView } from './useLibraryNavigation';

type Notice = { tone: 'status' | 'alert'; text: string } | null;

/** Works kept in this browser: every artwork the editor saved, newest first. */
export function LocalLibrary({ language }: { language: Language }) {
  const copy = localWorksCopy[language];
  const gallery = galleryCopy[language];
  const navigate = useNavigate();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [works, setWorks] = useState<LocalWorkSummary[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'unavailable'>('loading');
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const [persisted, setPersisted] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [actions, setActions] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [view, setView] = useState<LibraryView>(() => readLibraryView());
  const mounted = useRef(true);

  useLayoutEffect(() => { headingRef.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const load = useCallback(async () => {
    try {
      // The editor's work first catches up with its draft. A draft from before
      // local works becomes the first work here.
      const current = await syncDraftToLibrary().catch((error: unknown) => {
        if (error instanceof Error && error.message === 'DRAFT_STORAGE_UNAVAILABLE') throw new Error('LOCAL_WORKS_UNAVAILABLE');
        return null;
      });
      const list = await listLocalWorks();
      if (!mounted.current) return;
      setOpenId(current?.id ?? null);
      if (current?.kept === false) setNotice({ tone: 'alert', text: copy.draftNotKept });
      setWorks(list);
      setState('ready');
      const estimate = await estimateStorage();
      if (mounted.current) setStorage(estimate);
      if (list.length > 0) {
        const kept = await requestPersistentStorage();
        if (mounted.current) setPersisted(kept === true);
      }
    } catch (error) {
      if (!mounted.current) return;
      setState(error instanceof Error && error.message === 'LOCAL_WORKS_UNAVAILABLE' ? 'unavailable' : 'failed');
    }
  }, [copy]);
  useEffect(() => { void load(); }, [load]);

  const titleOf = (work: LocalWorkSummary) => work.title || work.firstLine || copy.untitled;
  const handOff = (request: Parameters<typeof prepareLocalOpen>[0]) => {
    void navigate('/', { state: { localOpenNonce: prepareLocalOpen(request) } });
  };
  const open = (work: LocalWorkSummary) => {
    // The open work is the editor's draft already; just go back to it.
    if (work.id === openId) void navigate('/');
    else handOff({ kind: 'open', id: work.id });
  };
  const exportWork = async (work: LocalWorkSummary) => {
    setBusy(true);
    setNotice(null);
    try {
      const { blob, fileName } = await encodeLocalWork(work.id, fileTitle(titleOf(work), copy.untitled));
      await saveFile(blob, fileName, copy.fileDescription);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      setNotice({ tone: 'alert', text: message === 'PROJECT_TOO_LARGE' || message === 'PROJECT_UNSUPPORTED_ASSET' ? copy.exportTooLarge : copy.exportFailed });
    } finally {
      if (mounted.current) { setBusy(false); setActions(null); }
    }
  };
  const remove = async (work: LocalWorkSummary) => {
    setBusy(true);
    setNotice(null);
    try {
      // Another tab can open or edit this work after the list was rendered.
      if ((await ensureDraftLocalWorkId())?.id === work.id) {
        if (!mounted.current) return;
        setNotice({ tone: 'alert', text: copy.openDeleteHint });
        await load();
        return;
      }
      await deleteLocalWork(work.id, work.draftRevision);
      if (!mounted.current) return;
      setWorks((current) => current?.filter((item) => item.id !== work.id) ?? null);
      setNotice({ tone: 'status', text: copy.deleted });
    } catch {
      if (mounted.current) {
        setNotice({ tone: 'alert', text: libraryDeletionCopy[language].forgetFailed });
        await load();
      }
    } finally {
      if (mounted.current) { setBusy(false); setActions(null); setConfirming(null); }
    }
  };
  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setNotice(null);
    try {
      await importLocalWorkFile(file, new AbortController().signal);
      const list = await listLocalWorks();
      if (!mounted.current) return;
      setWorks(list);
      setNotice({ tone: 'status', text: copy.imported });
    } catch {
      if (mounted.current) setNotice({ tone: 'alert', text: copy.importFailed });
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const chooseView = (next: LibraryView) => { setView(next); writeLibraryView(next); };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 ref={headingRef} tabIndex={-1} className="library-heading app-page-title">{copy.local}</h1>
          <p className="library-muted mt-1.5 text-sm">{copy.hint}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="library-secondary inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium"
            disabled={busy || state !== 'ready'} onClick={() => fileRef.current?.click()}>
            <FileUp size={16} aria-hidden="true" />{copy.importFile}
          </button>
          <input ref={fileRef} type="file" hidden accept={LOCAL_WORK_FILE_EXTENSION + ',application/octet-stream'}
            onChange={(event) => void importFile(event)} />
          <button type="button" className="library-primary inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold"
            disabled={busy} onClick={() => handOff({ kind: 'new' })}>
            <Plus size={17} aria-hidden="true" />{copy.create}
          </button>
        </div>
      </div>
      {state === 'ready' ? (
        <section className="library-detail-panel space-y-1.5 p-4 text-sm sm:p-5" aria-label={copy.local}>
          {storage ? <p>{copy.usage.replace('{used}', formatCloudBytes(storage.usage, language)).replace('{quota}', formatCloudBytes(storage.quota, language))}</p> : null}
          <p className="library-muted text-xs">{persisted ? copy.persisted + ' ' : ''}{copy.storageNote}</p>
        </section>
      ) : null}
      {state === 'ready' && works && works.length > 0 ? (
        <div className="flex justify-end">
          <div role="group" aria-label={gallery.libraryView} className="library-view-toggle">
            <button type="button" aria-pressed={view === 'grid'} onClick={() => chooseView('grid')}><LayoutGrid size={16} aria-hidden="true"/>{gallery.libraryGrid}</button>
            <button type="button" aria-pressed={view === 'list'} onClick={() => chooseView('list')}><List size={16} aria-hidden="true"/>{gallery.libraryList}</button>
          </div>
        </div>
      ) : null}
      {notice ? <p role={notice.tone} className={notice.tone === 'status' ? 'text-sm text-(--app-brand)' : 'text-sm text-red-700'}>{notice.text}</p> : null}
      {state === 'loading' ? <p role="status" className="text-sm text-(--app-muted)">{gallery.loading}</p>
        : state === 'unavailable' ? <p role="alert" className="text-sm text-red-700">{copy.unavailable}</p>
        : state === 'failed' ? <p role="alert" className="text-sm text-red-700">{copy.loadFailed}</p>
        : !works?.length ? <p className="library-detail-panel p-10 text-center text-sm text-(--app-muted)">{copy.empty}</p>
        : (
          <ul className={view === 'grid' ? 'library-grid' : 'library-list'} data-view={view} aria-label={copy.works}>
            {works.map((work) => {
              const title = titleOf(work);
              const isOpen = work.id === openId;
              return (
                <li key={work.id + ':' + work.updatedAt} data-local-work={work.id}>
                  <button type="button" className="library-item w-full text-left disabled:opacity-70"
                    aria-label={copy.edit + ': ' + title} disabled={busy} onClick={() => open(work)}>
                    <span className="library-thumb-frame library-local-thumb"
                      style={work.plainBackground ? getTemplatePreviewStyle({ background: work.plainBackground }) : undefined}>
                      {work.builtinBackground ? <img src={work.builtinBackground} alt="" className="library-thumb" decoding="async" loading="lazy" />
                        : work.firstLine ? <span className="library-local-thumb-text" aria-hidden="true"
                            style={work.plainBackground ? { color: work.textColor } : undefined}>{work.firstLine}</span>
                        : <HardDrive size={22} aria-hidden="true" />}
                    </span>
                    <span className="library-item-info">
                      <span className="library-item-title">{title}</span>
                      <span className="library-muted library-item-author">{isOpen ? copy.openInEditor : work.author || copy.edit}</span>
                      {work.unsynced ? <span className="library-muted library-item-author">{copy.unsynced}</span> : null}
                    </span>
                    <span className="library-item-meta">
                      <time className="library-muted library-date" dateTime={work.updatedAt}>{new Date(work.updatedAt).toLocaleDateString(language)}</time>
                      <span className="library-muted">{formatCloudBytes(work.bytes, language)}</span>
                    </span>
                    <ChevronRight size={17} className="library-item-chevron" aria-hidden="true"/>
                  </button>
                  <button type="button" className="library-card-action-trigger"
                    aria-label={copy.actions + ': ' + title} aria-expanded={actions === work.id} disabled={busy}
                    onClick={() => { setActions(actions === work.id ? null : work.id); setConfirming(null); }}>
                    <MoreHorizontal size={20} aria-hidden="true"/>
                  </button>
                  {actions === work.id && (
                    <div className="library-card-action-panel">
                      <button type="button" className="library-secondary inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-2 text-sm"
                        disabled={busy} onClick={() => void exportWork(work)}>
                        <Download size={15} aria-hidden="true"/>{copy.exportFile}
                      </button>
                      {isOpen ? <p className="library-muted text-xs">{copy.openDeleteHint}</p> : (
                        <RevokeConfirm confirming={confirming === work.id} disabled={busy}
                          onRequest={() => setConfirming(work.id)} onCancel={() => setConfirming(null)}
                          onConfirm={() => void remove(work)}
                          triggerClassName="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-sm text-red-800 disabled:opacity-50"
                          trigger={<><Trash2 size={15} aria-hidden="true"/>{copy.delete}</>}
                          message={copy.confirmDelete} confirmLabel={libraryDeletionCopy[language].deleteAction} cancelLabel={shareCopy[language].cancel} />
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
    </div>
  );
}
