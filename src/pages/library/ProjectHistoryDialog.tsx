import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  deleteCloudVersion, listCloudVersions, requireCloudOwner, restoreCloudVersion,
  type CloudOpenProject, type CloudProject, type CloudRequestOwner, type CloudProjectVersion,
} from '../../cloudProjects/api';
import { cloudErrorText, cloudProjectCopy } from '../../cloudProjects/copy';
import { historyCopy } from '../../cloudProjects/historyCopy';
import { privateLibraryCopy } from '../../cloudProjects/libraryCopy';
import { formatCloudBytes } from '../../cloudProjects/CloudStorageUsage';
import { useCloudQuery, type MakeCloudOwner } from '../../cloudProjects/useCloudQueries';
import type { Language } from '../../translations';
import { PrivateProjectThumbnail } from './PrivateProjectThumbnail';

interface Props {
  project: CloudProject;
  language: Language;
  makeOwner: MakeCloudOwner;
  onClose: () => void;
  onOpen: (project: CloudOpenProject) => void;
  onRefresh: () => void;
}

/** Browsing is read-only. Mutations use the displayed head and deliberate
 * confirmation; an uncertain response requires refresh. */
export function ProjectHistoryDialog({ project, language, makeOwner, onClose, onOpen, onRefresh }: Props) {
  const copy = historyCopy[language];
  const cloud = cloudProjectCopy[language];
  const library = privateLibraryCopy[language];
  const query = useCallback((owner: CloudRequestOwner) => listCloudVersions(owner, project.id), [project.id]);
  const versions = useCloudQuery(makeOwner, query);
  const dialog = useRef<HTMLDialogElement>(null);
  const operation = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const head = versions.data?.[0];
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      operation.current?.abort();
      operation.current = null;
      element?.close();
    };
  }, []);

  const refresh = () => {
    if (operation.current) return;
    setError(null);
    setNotice(null);
    void versions.refetch();
    onRefresh();
  };
  const mutate = async (version: CloudProjectVersion, restore: boolean) => {
    if (!head || version.isCurrent || operation.current || error || versions.loading) return;
    if (!window.confirm(restore ? copy.confirmRestore : copy.confirmRemove)) return;
    const controller = new AbortController();
    const owner = makeOwner(controller.signal);
    if (!owner.isCurrent()) return;
    operation.current = controller;
    setBusy(true);
    setNotice(null);
    const current = () => operation.current === controller && owner.isCurrent();
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      if (restore) await restoreCloudVersion(owner, version, head);
      else await deleteCloudVersion(owner, version, head);
      requireCloudOwner(owner);
      if (!current()) return;
      setNotice(restore ? copy.restored : copy.removed);
      void versions.refetch();
      onRefresh();
    } catch (caught) {
      if (!current()) return;
      const code = caught instanceof Error ? caught.message : '';
      setError(code === 'PROJECT_CONFLICT' ? copy.conflict
        : ['PROJECT_QUOTA_EXCEEDED', 'PROJECT_SITE_WRITE_PAUSED', 'PROJECT_SITE_DAILY_BUDGET', 'PROJECT_SITE_STORAGE_BUDGET', 'PROJECT_SITE_BUDGET_UNAVAILABLE', 'PROJECT_RATE_LIMITED', 'PROJECT_SIGN_IN_REQUIRED'].includes(code)
          ? cloudErrorText(cloud, caught) : copy.uncertain);
      // The server may have committed the mutation (or another client changed
      // the head). Reconcile the Library even if the dialog is closed now.
      // Keep the history error until the user explicitly refreshes the list.
      onRefresh();
    } finally {
      clearTimeout(timer);
      if (operation.current === controller) {
        operation.current = null;
        if (owner.isCurrent()) setBusy(false);
      }
    }
  };
  return (
    <dialog ref={dialog} aria-labelledby="history-title" aria-describedby="history-policy"
      className="app-dialog onboarding-dialog fixed m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto p-5 text-left text-(--app-ink) sm:p-6"
      onCancel={event => { event.preventDefault(); if (!operation.current) onClose(); }}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="history-title" className="text-lg font-semibold">{copy.heading}</h2>
        <button type="button" aria-label={cloud.close} disabled={busy} onClick={onClose}
          className="app-icon-button inline-flex h-11 w-11 shrink-0 items-center justify-center"><X size={20} aria-hidden="true"/></button>
      </div>
      <p className="mt-2 break-words font-medium">{head?.title ?? project.title}</p>
      <p id="history-policy" className="mt-2 text-xs leading-relaxed text-(--app-muted)">{copy.policy}</p>
      <button type="button" className="app-button-secondary mt-3 min-h-11 px-3 text-sm" disabled={busy || versions.loading} onClick={refresh}>{library.reload}</button>
      {notice && <p role="status" className="mt-2 text-sm text-(--app-brand)">{notice}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      {versions.loading || busy ? <p role="status" className="mt-3 text-sm text-(--app-muted)">{cloud.working}</p> : null}
      {versions.error && <p role="alert" className="mt-3 text-sm text-red-700">{copy.loadFailed}</p>}
      <ul className="mt-2 divide-y divide-(--app-line)" aria-label={copy.heading} aria-busy={busy || versions.loading}>
        {versions.data?.map(version => (
          <li key={version.revision} className="space-y-2 py-3">
            <div className="flex items-center gap-3">
              <div className="w-16 shrink-0 overflow-hidden rounded-lg">
                <PrivateProjectThumbnail project={version} makeOwner={makeOwner} retainedVersion/>
              </div>
              <div className="min-w-0 flex-1 text-sm">
                <p className="break-words font-medium">{version.title}</p>
                <p className="text-xs text-(--app-muted)">{copy.revision} {version.revision}{version.isCurrent ? ' · ' + copy.current : ''}</p>
                <p className="text-xs text-(--app-muted)">
                  <time dateTime={version.updatedAt}>{new Date(version.updatedAt).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })}</time>
                  {' · '}{formatCloudBytes(version.byteSize, language)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || !!error || versions.loading} className="app-button-secondary min-h-11 px-3 text-xs"
                onClick={() => { if (!operation.current) onOpen(version.isCurrent ? version : { ...version, historical: true }); }}>
                {version.isCurrent ? library.edit : copy.open}
              </button>
              {!version.isCurrent && <>
                <button type="button" disabled={busy || !!error || versions.loading} className="app-button-secondary min-h-11 px-3 text-xs"
                  onClick={() => void mutate(version, true)}>{copy.restore}</button>
                <button type="button" disabled={busy || !!error || versions.loading} className="min-h-11 rounded-lg border border-red-200 px-3 text-xs text-red-800 disabled:opacity-50"
                  onClick={() => void mutate(version, false)}>{copy.remove}</button>
              </>}
            </div>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
