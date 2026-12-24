import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Cloud, Loader2, Plus, X } from 'lucide-react';
import type { EditorDocument } from '../editorDocument';
import type { Language } from '../translations';
import type { CanvasExportScene } from '../export/renderCanvasExport';
import { pinDraftAssetSnapshot, releaseDraftObjectUrls } from '../editorDraft/assetRegistry';
import { draftTargetForAccount, type DraftProjectTarget, type DraftWorkBinding } from '../editorDraft/workBinding';
import type { CloudOpenProject, CloudRequestOwner, PendingProjectSave } from './api';
import { cloudErrorText, cloudProjectCopy } from './copy';
import { workCopy } from './workCopy';
import { historyCopy } from './historyCopy';
import { isDeepEqual } from '../hooks/useStructuralMemo';
import { AuthSignInButton } from '../components/auth/ClerkUi';
import { useToast } from '../components/ToastProvider';

export interface CloudEditorProps {
  language: Language;
  editorDocument: EditorDocument;
  exportScene: Omit<CanvasExportScene, 'exportScale'>;
  workBinding: DraftWorkBinding | null;
  isPristine: boolean;
  onBind: (target: DraftProjectTarget, saved: EditorDocument | null) => Promise<boolean>;
  onRestore: (document: EditorDocument, target: DraftProjectTarget | null) => Promise<boolean>;
  onNew: () => Promise<boolean>;
  /** Keep the current work before it is replaced; false means stay with it. */
  onPrepareSwitch: () => Promise<boolean>;
  onVerifyClean: (target: DraftProjectTarget) => Promise<boolean>;
}

interface Props extends CloudEditorProps {
  desktopTarget: HTMLElement | null;
  mobileTarget: HTMLElement | null;
  accountId: string | null;
  authLoaded: boolean;
  initialProject?: CloudOpenProject | null;
  onClose: () => void;
  getToken: () => Promise<string | null>;
  isAccountCurrent: () => boolean;
}
interface SaveAttempt extends PendingProjectSave {
  document: EditorDocument;
}

const definitiveRejections = new Set([
  'PROJECT_QUOTA_EXCEEDED', 'PROJECT_SITE_WRITE_PAUSED', 'PROJECT_SITE_DAILY_BUDGET',
  'PROJECT_SITE_STORAGE_BUDGET', 'PROJECT_SITE_BUDGET_UNAVAILABLE', 'PROJECT_TOO_LARGE',
  'INVALID_PROJECT_BUNDLE', 'PROJECT_RATE_LIMITED', 'PROJECT_SIGN_IN_REQUIRED',
]);

/** One controller owns both responsive presentations and all cloud operations. */
export function CloudProjectDialog({
  language, editorDocument, exportScene, workBinding, isPristine, onBind, onRestore, onNew, onPrepareSwitch, onVerifyClean,
  accountId, authLoaded, initialProject, onClose, getToken, isAccountCurrent, desktopTarget, mobileTarget,
}: Props) {
  const copy = cloudProjectCopy[language];
  const labels = workCopy[language];
  const { showToast } = useToast();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const desktopTargetRef = useRef(desktopTarget);
  desktopTargetRef.current = desktopTarget;
  const documentRef = useRef(editorDocument);
  documentRef.current = editorDocument;
  const initialProjectRef = useRef(initialProject);
  initialProjectRef.current = initialProject;
  const operation = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<SaveAttempt | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [confirmation, setConfirmation] = useState<'new' | 'conflict' | null>(null);
  const active = draftTargetForAccount(workBinding, accountId);
  // A confirmed deletion invalidates any retained retry for the old ID.
  const pendingForWork = workBinding?.deleted ? null : pending;
  const clean = Boolean(active?.clean && !pendingForWork);
  const mode = initialProject ? 'open' : confirmation;
  const errorText = (caught: unknown) => caught === 'LOCAL_DRAFT_FAILED' ? labels.localFailed : cloudErrorText(copy, caught);

  useEffect(() => () => {
    operation.current?.abort();
    operation.current = null;
  }, []);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!mode || !dialog) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (previousFocus?.isConnected && previousFocus.getClientRects().length) previousFocus.focus();
      if (!previousFocus || document.activeElement !== previousFocus) {
        const fallback = window.matchMedia('(min-width: 1024px)').matches
          ? desktopTargetRef.current?.querySelector<HTMLElement>('.work-action-new:not(:disabled)')
          : document.getElementById('mobile-work-trigger');
        fallback?.focus();
      }
    };
  }, [mode]);

  const close = () => {
    if (operation.current) return;
    setConfirmation(null);
    if (initialProject) onClose();
  };

  const run = async (task: (owner: CloudRequestOwner) => Promise<void>, isSave = false) => {
    if (operation.current || !isAccountCurrent()) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setSaving(isSave);
    setError(null);
    const owner: CloudRequestOwner = {
      signal: controller.signal, getToken,
      isCurrent: () => operation.current === controller && isAccountCurrent(),
    };
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      await task(owner);
    } catch (caught) {
      if (owner.isCurrent()) {
        setError(() => caught);
        if (isSave && caught instanceof Error && caught.message === 'PROJECT_CONFLICT') {
          setConfirmation('conflict');
        } else if (!mode) {
          showToast(errorText(caught), 'error');
        }
      }
    } finally {
      clearTimeout(timer);
      if (operation.current === controller) {
        operation.current = null;
        if (isAccountCurrent()) {
          setBusy(false);
          setSaving(false);
        }
      }
    }
  };

  const startNew = async () => {
    // This is an explicit document boundary, not a cloud deletion.
    setConfirmation(null);
    if (!await onPrepareSwitch()) return;
    setPending(null);
    if (!await onNew() && isAccountCurrent()) showToast(labels.localFailed, 'error');
  };

  const save = (asCopy = false, thenNew = false) => {
    if (!accountId || operation.current) return;
    const captured = editorDocument;
    const scene = exportScene;
    const retry = asCopy ? null : pendingForWork;
    const target = asCopy ? null : active;
    // Pin the scene before any dynamic import or asynchronous preview work.
    const release = pinDraftAssetSnapshot(captured);
    void run(async owner => {
      const api = await import('./api');
      api.requireCloudOwner(owner);
      let attempt = retry;
      if (!attempt) {
        const { prepareSnapshot } = await import('./snapshot');
        api.requireCloudOwner(owner);
        const title = target?.title || captured.poem.title.trim().slice(0, 120).trim() || copy.untitled;
        const bytes = await prepareSnapshot(captured, scene, title, owner.signal);
        api.requireCloudOwner(owner);
        attempt = {
          id: target?.id ?? crypto.randomUUID(), baseRevision: target?.revision ?? 0,
          title, bytes, document: captured,
        };
      }
      // Every PUT must first durably invalidate the old clean snapshot. Undo
      // during an in-flight update must not resurrect Saved after reload.
      // The provisional ID also prevents duplicate first creates.
      setPending(attempt);
      if (!await onBind({ accountId, id: attempt.id, revision: attempt.baseRevision,
        title: attempt.title, uncertain: true }, null)) {
        throw 'LOCAL_DRAFT_FAILED';
      }
      api.requireCloudOwner(owner);
      let project;
      try {
        project = await api.putCloudProject(owner, attempt);
        api.requireCloudOwner(owner);
      } catch (caught) {
        if (!retry && owner.isCurrent() && !owner.signal.aborted && caught instanceof Error
          && definitiveRejections.has(caught.message)) setPending(null);
        throw caught;
      }
      setPending(null);
      const persisted = await onBind({ accountId, id: project.id, revision: project.revision, title: project.title }, attempt.document);
      api.requireCloudOwner(owner);
      if (!persisted) {
        // The cloud save was acknowledged; never send it a second time.
        setError('LOCAL_DRAFT_FAILED');
        showToast(labels.localFailed, 'error');
        return;
      }
      if (thenNew) {
        if (!isDeepEqual(documentRef.current, attempt.document)) {
          // Retrying an earlier snapshot cannot discard newer local edits.
          setError(new Error('PROJECT_EDITOR_CHANGED'));
          return;
        }
        // A matching deletion may have committed in another tab after the
        // save acknowledgement but before this destructive transition.
        const stillClean = await onVerifyClean({
          accountId, id: project.id, revision: project.revision, title: project.title,
        });
        api.requireCloudOwner(owner);
        if (!stillClean || !isDeepEqual(documentRef.current, attempt.document)) {
          setConfirmation('new');
          return;
        }
        await startNew();
      } else {
        setConfirmation(null);
      }
    }, true).finally(release);
  };

  const requestNew = () => {
    if (operation.current) return;
    setError(null);
    if (pendingForWork || (!clean && !isPristine)) {
      setConfirmation('new');
      return;
    }
    if (isPristine) {
      void run(async () => { await startNew(); });
      return;
    }
    const before = documentRef.current;
    void run(async owner => {
      // Do not trust the displayed Saved state or delivery of cross-tab
      // notifications. Re-read the exact target's durable deletion marker.
      const stillClean = active && await onVerifyClean(active);
      if (!owner.isCurrent() || owner.signal.aborted) return;
      if (!stillClean || documentRef.current !== before) {
        setConfirmation('new');
        return;
      }
      await startNew();
    });
  };

  const open = async (project: CloudOpenProject) => {
    if (!accountId || operation.current) return;
    // Outside run(): an answer from the person must not use up its time limit.
    if (!await onPrepareSwitch() || initialProjectRef.current !== project) return;
    const before = documentRef.current;
    void run(async owner => {
      const api = await import('./api');
      const { decodeProjectSnapshot } = await import('./codec');
      const bytes = await api.readCloudProject(owner, project);
      const loaded = await decodeProjectSnapshot(bytes, project.title, owner.signal);
      let adopted = false;
      try {
        api.requireCloudOwner(owner);
        if (documentRef.current !== before) throw new Error('PROJECT_EDITOR_CHANGED');
        const result = onRestore(loaded.document, project.historical ? null : {
          accountId, id: project.id, revision: project.revision, title: project.title,
        });
        adopted = true;
        const persisted = await result;
        api.requireCloudOwner(owner);
        setPending(null);
        onClose();
        if (!persisted) showToast(labels.localFailed, 'error');
      } finally {
        if (!adopted) releaseDraftObjectUrls(loaded.objectUrls);
      }
    });
  };

  const label = saving ? labels.saving : clean ? labels.saved : workBinding?.deleted ? labels.save
    : error || pendingForWork || active?.uncertain || active?.revision === 0
    ? labels.retry : active ? copy.update : labels.save;
  const saveButton = (mobile: boolean, onClick?: () => void) => {
    // The compact desktop action uses the same short Save label for new and
    // changed works; the mobile drawer has room for the more specific copy.
    const buttonLabel = !mobile && label === copy.update ? labels.save : label;
    return <button type="button" onClick={onClick} disabled={busy || clean || !authLoaded || Boolean(initialProject)}
      className={mobile ? `work-mobile-save app-button-secondary${clean ? ' is-saved' : ''}` : `work-action work-action-save app-icon-button${clean ? ' is-saved' : ''}`}
      aria-label={buttonLabel}>
      <span className="work-save-icon" aria-hidden="true">
        {saving ? <Loader2 size={15} className="animate-spin" /> : clean ? <Check size={15} /> : <Cloud size={15} />}
      </span>
      <span className="work-save-label">
        <span>{buttonLabel}</span>
        {!mobile && [...new Set([labels.save, labels.saving, labels.saved, labels.retry])].map(value => (
          <span key={value} aria-hidden="true" className="work-save-measure">{value}</span>
        ))}
      </span>
    </button>;
  };
  const actions = (mobile: boolean) => {
    const saveAction = accountId ? saveButton(mobile, () => save()) : (
      <AuthSignInButton mode="modal" fallback={saveButton(mobile, () => showToast(copy.signIn, 'error'))}>
        {saveButton(mobile)}
      </AuthSignInButton>
    );
    const newAction = (
      <button type="button" disabled={busy || !authLoaded || Boolean(initialProject)} onClick={requestNew}
        className={mobile ? 'work-mobile-new app-icon-button' : 'work-action work-action-new app-icon-button'}
        aria-label={labels.newWork} title={labels.newWork}>
        <Plus size={16} aria-hidden="true" className="shrink-0" />
        <span className={mobile ? undefined : 'work-action-optional'}>{labels.newWork}</span>
      </button>
    );
    return mobile ? <>{saveAction}{newAction}</> : <>{newAction}{saveAction}</>;
  };
  const primary = 'app-button-primary min-h-11 w-full px-3 text-sm';
  const secondary = 'app-button-secondary min-h-11 w-full px-3 text-sm';

  return (
    <>
      {desktopTarget && createPortal(actions(false), desktopTarget)}
      {mobileTarget && createPortal(actions(true), mobileTarget)}
      <span className="sr-only" role="status">{label}</span>
      {mode && (
        <dialog ref={dialogRef} aria-labelledby="cloud-project-title" aria-describedby="cloud-project-description"
          className="app-dialog onboarding-dialog fixed m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto p-5 text-left text-(--app-ink) sm:p-6"
          onCancel={event => { event.preventDefault(); close(); }}
          onKeyDown={event => { if (event.ctrlKey || event.metaKey) event.stopPropagation(); }}>
          <div className="flex items-center justify-between gap-3">
            <h2 id="cloud-project-title" className="text-lg font-semibold">{mode === 'new' ? labels.confirmNew : copy.heading}</h2>
            <button type="button" className="app-icon-button inline-flex h-11 w-11 shrink-0 items-center justify-center"
              aria-label={copy.close} onClick={close} disabled={busy}><X size={20} aria-hidden="true" /></button>
          </div>
          <p id="cloud-project-description" className="mt-2 text-sm leading-relaxed text-(--app-muted)">
            {mode === 'new' ? labels.unsaved : mode === 'conflict' ? copy.conflict
              : initialProject?.historical ? historyCopy[language].confirmOpen : copy.confirmOpen}
          </p>
          {mode === 'new' && pendingForWork && <p className="mt-2 text-xs text-(--app-muted)">{copy.pending}</p>}
          <div className="mt-4 space-y-3" aria-busy={busy}>
            {mode === 'open' && initialProject && <>
              <p className="break-words font-semibold">{initialProject.title}</p>
              <button type="button" className={primary} disabled={busy} onClick={() => { void open(initialProject); }}>{copy.open}</button>
            </>}
            {mode === 'new' && <>
              {accountId ? <button type="button" className={primary} disabled={busy} onClick={() => save(false, true)}>{labels.saveAndNew}</button>
                : <AuthSignInButton mode="modal" fallback={<button type="button" className={primary} onClick={() => showToast(copy.signIn, 'error')}>{labels.signInSave}</button>}>
                    <button type="button" className={primary} disabled={busy} onClick={() => {
                      dialogRef.current?.close();
                      setConfirmation(null);
                    }}>{labels.signInSave}</button>
                  </AuthSignInButton>}
              <button type="button" className={secondary} disabled={busy} onClick={() => { void run(async () => { await startNew(); }); }}>{labels.discard}</button>
              <button type="button" className="app-icon-button min-h-11 w-full text-sm" disabled={busy} onClick={close}>{labels.cancel}</button>
            </>}
            {mode === 'conflict' && <>
              <button type="button" className={primary} disabled={busy} onClick={() => save(true)}>{copy.copy}</button>
              <button type="button" className={secondary} disabled={busy} onClick={close}>{labels.cancel}</button>
            </>}
            {busy && <p role="status" className="text-sm text-(--app-muted)">{copy.working}</p>}
            {!busy && error !== null && !(mode === 'conflict' && error instanceof Error && error.message === 'PROJECT_CONFLICT')
              && <p role="alert" className="text-sm text-red-700">{errorText(error)}</p>}
          </div>
        </dialog>
      )}
    </>
  );
}
