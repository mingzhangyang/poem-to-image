import { useEffect, useRef, useState } from 'react';
import { Cloud, X } from 'lucide-react';
import type { EditorDocument } from '../editorDocument';
import type { Language } from '../translations';
import type { CanvasExportScene } from '../export/renderCanvasExport';
import { renderCanvasExport } from '../export/renderCanvasExport';
import { prepareStoredScene, pinDraftAssetSnapshot, releaseDraftObjectUrls } from '../editorDraft/assetRegistry';
import { abortable, decodeProjectSnapshot, encodeVerifiedProjectSnapshot } from './codec';
import { listCloudProjects, putCloudProject, readCloudProject, requireCloudOwner, type CloudProject, type CloudOpenProject, type CloudRequestOwner, type PendingProjectSave } from './api';
import { cloudErrorText, cloudProjectCopy } from './copy';
import { historyCopy } from './historyCopy';

export interface CloudEditorProps {
  language: Language;
  editorDocument: EditorDocument;
  exportScene: Omit<CanvasExportScene, 'exportScale'>;
  onRestore: (document: EditorDocument) => void;
}

interface Props extends CloudEditorProps {
  isOpen: boolean;
  initialProject?: CloudOpenProject | null;
  onClose: () => void;
  getToken: () => Promise<string | null>;
  isAccountCurrent: () => boolean;
}

interface SaveAttempt extends PendingProjectSave {
  document: EditorDocument;
}

/** Optional preview for the *captured* scene. Never call the publish path.
 * Bound its wait; the canonical artwork and original image bytes take priority.
 */
async function thumbnail(scene: Omit<CanvasExportScene, 'exportScale'>): Promise<Blob | null> {
  let canvas: HTMLCanvasElement | undefined;
  let preview: HTMLCanvasElement | undefined;
  try {
    canvas = await renderCanvasExport({ ...scene, exportScale: 1 });
    const scale = Math.min(1, 384 / Math.max(canvas.width, canvas.height));
    preview = document.createElement('canvas');
    preview.width = Math.max(1, Math.round(canvas.width * scale));
    preview.height = Math.max(1, Math.round(canvas.height * scale));
    const ctx = preview.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(canvas, 0, 0, preview.width, preview.height);
    return await new Promise<Blob | null>(resolve => preview!.toBlob(resolve, 'image/webp', 0.82));
  } catch {
    return null;
  } finally {
    if (canvas) canvas.width = canvas.height = 0;
    if (preview) preview.width = preview.height = 0;
  }
}

async function prepareSnapshot(doc: EditorDocument, scene: Props['exportScene'], title: string, signal: AbortSignal) {
  // Keep the captured images alive through serialization and optional preview
  // work. A timed-out preview is abandoned and can never affect the save.
  const unpin = pinDraftAssetSnapshot(doc);
  try {
    const { scene: stored, assets } = await abortable(prepareStoredScene(doc), signal);
    const unpinPreview = pinDraftAssetSnapshot(doc);
    const render = thumbnail(scene);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let preview: Blob | null = null;
    try {
      preview = await abortable(Promise.race([
        render, new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 7000); }),
      ]), signal);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      // A timed-out optional render is abandoned, not allowed to retain a
      // document's image URLs indefinitely. Its late failure is harmless.
      unpinPreview();
    }
    return await abortable(encodeVerifiedProjectSnapshot(stored, title, assets, signal, preview), signal);
  } finally {
    unpin();
  }
}

/** Account-keyed component survives closing the dialog, not leaving the editor.
 * The active cloud binding and uncertain request bytes are deliberately
 * session-only; a later editor mount must explicitly reopen a project.
 */
export function CloudProjectDialog({ language, editorDocument, exportScene, onRestore, isOpen, initialProject, onClose, getToken, isAccountCurrent }: Props) {
  const copy = cloudProjectCopy[language];
  const history = historyCopy[language];
  const dialogRef = useRef<HTMLDialogElement>(null);
  const documentRef = useRef(editorDocument);
  documentRef.current = editorDocument;
  const operation = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState<CloudProject | null>(null);
  const [pending, setPending] = useState<SaveAttempt | null>(null);
  const [projects, setProjects] = useState<CloudProject[] | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [savedDocument, setSavedDocument] = useState<EditorDocument | null>(null);

  useEffect(() => () => {
    operation.current?.abort();
    operation.current = null;
  }, []);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (isOpen && dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, [isOpen]);

  const run = async (task: (owner: CloudRequestOwner) => Promise<void>) => {
    if (operation.current || !isAccountCurrent()) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setError(null);
    const owner: CloudRequestOwner = {
      signal: controller.signal, getToken,
      isCurrent: () => operation.current === controller && isAccountCurrent(),
    };
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      await task(owner);
    } catch (caught) {
      if (owner.isCurrent()) setError(() => caught);
    } finally {
      clearTimeout(timer);
      if (operation.current === controller) {
        operation.current = null;
        if (isAccountCurrent()) setBusy(false);
      }
    }
  };

  const send = async (owner: CloudRequestOwner, attempt: SaveAttempt, isRetry = false) => {
    requireCloudOwner(owner);
    // Keep exact bytes, even when a timeout or malformed acknowledgement
    // makes the server result unknowable. Never auto-rebase to a new head.
    setPending(attempt);
    try {
      const project = await putCloudProject(owner, attempt);
      requireCloudOwner(owner);
      setActive(project);
      setName(project.title);
      setSavedDocument(attempt.document);
      setPending(null);
      setProjects(null);
    } catch (caught) {
      if (owner.isCurrent() && !owner.signal.aborted && caught instanceof Error
        && ['PROJECT_QUOTA_EXCEEDED', 'PROJECT_SITE_WRITE_PAUSED', 'PROJECT_SITE_DAILY_BUDGET', 'PROJECT_SITE_STORAGE_BUDGET', 'PROJECT_SITE_BUDGET_UNAVAILABLE', 'PROJECT_TOO_LARGE', 'INVALID_PROJECT_BUNDLE', 'PROJECT_RATE_LIMITED', 'PROJECT_SIGN_IN_REQUIRED'].includes(caught.message)) {
        // These HTTP rejections are definitive for this request; when this
        // was already an uncertain retry, keep its exact bytes for inspection.
        if (!isRetry) setPending(null);
      }
      throw caught;
    }
  };

  const projectName = name.trim() || active?.title || editorDocument.poem.title.trim().slice(0, 120).trim() || copy.untitled;
  const save = (asCopy: boolean) => {
    if (operation.current || (!asCopy && pending)) return;
    if (asCopy && pending && !window.confirm(copy.confirmCopy)) return;
    const doc = editorDocument;
    const scene = exportScene;
    const target = asCopy ? null : active;
    // Keep the previous uncertain attempt until the new copy's bytes are
    // ready, so a preparation failure does not destroy the only retry.
    void run(async owner => {
      const bytes = await prepareSnapshot(doc, scene, projectName, owner.signal);
      requireCloudOwner(owner);
      await send(owner, {
        id: target?.id ?? crypto.randomUUID(), baseRevision: target?.revision ?? 0, title: projectName, bytes, document: doc,
      });
    });
  };
  const refresh = () => { void run(async owner => {
    const next = await listCloudProjects(owner);
    requireCloudOwner(owner);
    setProjects(next);
  }); };
  const open = (project: CloudOpenProject, confirmed = false) => {
    if (operation.current || (!confirmed && !window.confirm(copy.confirmOpen))) return;
    const before = documentRef.current;
    void run(async owner => {
      const bytes = await readCloudProject(owner, project);
      const loaded = await decodeProjectSnapshot(bytes, project.title, owner.signal);
      let adopted = false;
      try {
        requireCloudOwner(owner);
        // An async upload, generation or another editor change may finish
        // while downloading. Never overwrite that newer local work.
        if (documentRef.current !== before) throw new Error('PROJECT_EDITOR_CHANGED');
        onRestore(loaded.document);
        adopted = true;
        // A retained revision opens as a local copy, never a stale cloud update target.
        setActive(project.historical ? null : project);
        setName(project.title);
        setPending(null);
        setSavedDocument(null);
        setProjects(null);
        onClose();
      } finally {
        if (!adopted) releaseDraftObjectUrls(loaded.objectUrls);
      }
    });
  };

  if (!isOpen) return null;
  return (
    <dialog ref={dialogRef} aria-labelledby="cloud-project-title" aria-describedby="cloud-project-description"
      className="app-dialog onboarding-dialog fixed m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto p-5 text-left text-(--app-ink) sm:p-6"
      onCancel={event => { event.preventDefault(); if (!operation.current) onClose(); }}
      onKeyDown={event => {
        // Native input undo remains available; don't route dialog shortcuts
        // to the underlying editor's global history handler.
        if (event.ctrlKey || event.metaKey) event.stopPropagation();
      }}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="cloud-project-title" className="flex min-w-0 items-center gap-2 text-lg font-semibold">
          <Cloud aria-hidden="true" className="h-5 w-5 shrink-0 text-(--app-brand)" />{copy.heading}
        </h2>
        <button type="button" className="app-icon-button inline-flex h-11 w-11 shrink-0 items-center justify-center" aria-label={copy.close}
          onClick={() => { if (!operation.current) onClose(); }} disabled={busy}><X aria-hidden="true" size={20}/></button>
      </div>
      <p id="cloud-project-description" className="mt-2 text-xs leading-relaxed text-(--app-muted)">{initialProject ? (initialProject.historical ? history.confirmOpen : copy.confirmOpen) : copy.description}</p>
      {initialProject ? (
        <div className="mt-4 space-y-3" aria-busy={busy}>
          <p className="break-words font-semibold">{initialProject.title}</p>
          <button type="button" className="app-button-primary min-h-11 w-full px-3 text-sm" disabled={busy}
            onClick={() => open(initialProject, true)}>{copy.open}</button>
          {busy && <p role="status" className="text-sm text-(--app-muted)">{copy.working}</p>}
          {!busy && error !== null && <p role="alert" className="text-sm text-red-700">{cloudErrorText(copy, error)}</p>}
        </div>
      ) : <div className="mt-4 space-y-3" aria-busy={busy}>
        {active && <p className="break-words text-sm text-(--app-muted)">{copy.active}: <strong className="text-(--app-ink)">{active.title}</strong></p>}
        <label className="block text-sm font-medium">
          {copy.name}
          <input className="app-input mt-1 w-full" maxLength={120} value={name}
            placeholder={projectName} disabled={busy} onChange={event => setName(event.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          {pending ? (
            <button type="button" className="app-button-primary min-h-11 flex-1 px-3 text-sm" disabled={busy}
              onClick={() => { void run(owner => send(owner, pending, true)); }}>{copy.retry}</button>
          ) : (
            <button type="button" className="app-button-primary min-h-11 flex-1 px-3 text-sm" disabled={busy}
              onClick={() => save(false)}>{active ? copy.update : copy.save}</button>
          )}
          {(active || pending) && <button type="button" className="app-button-secondary min-h-11 flex-1 px-3 text-sm" disabled={busy}
            onClick={() => save(true)}>{copy.copy}</button>}
        </div>
        {active && <p className="text-xs leading-relaxed text-(--app-muted)">{history.policy}</p>}
        {busy && <p role="status" className="text-sm text-(--app-muted)">{copy.working}</p>}
        {!busy && error !== null && <p role="alert" className="text-sm text-red-700">{cloudErrorText(copy, error)}</p>}
        {!busy && pending && <p className="text-xs leading-relaxed text-(--app-muted)">{copy.pending}</p>}
        {!busy && !pending && error === null && savedDocument && <p role="status" className="text-sm text-(--app-brand)">
          {savedDocument === editorDocument ? copy.saved : copy.earlier}
        </p>}
        <div className="border-t border-(--app-line) pt-3">
          <button type="button" className="app-button-secondary min-h-11 w-full px-3 text-sm" disabled={busy} onClick={refresh}>{copy.list}</button>
          {projects?.length === 0 && <p className="mt-3 text-sm text-(--app-muted)">{copy.empty}</p>}
          {projects && projects.length > 0 && (
            <ul className="mt-2 divide-y divide-(--app-line)">
              {projects.map(project => (
                <li key={project.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 break-words text-sm">
                    {project.title}
                    <span className="block text-xs text-(--app-muted)">{new Date(project.updatedAt).toLocaleDateString(language)}</span>
                  </span>
                  <button type="button" className="app-button-secondary min-h-11 shrink-0 px-3 text-sm" disabled={busy}
                    onClick={() => open(project)} aria-label={copy.open + ': ' + project.title}>{copy.open}</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>}
    </dialog>
  );
}
