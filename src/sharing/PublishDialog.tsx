import { Link2, Loader2, X } from 'lucide-react';
import { shareCopy } from './copy';
import { usePublishDialogController, type PublishDialogProps } from './usePublishDialogController';
import { PublishOptions } from './dialog/PublishOptions';
import { PublishLibrary } from './dialog/PublishLibrary';
import { PublishRecovery } from './dialog/PublishRecovery';
import { PublishedResult } from './dialog/PublishedResult';

export type { PublishedShare } from './publishArtwork';

export function PublishDialog(props: PublishDialogProps) {
  const controller = usePublishDialogController(props);
  const { language, dialogRef, result, revoked, publishing, error, showLibrary, unresolved, close, canClose, handlePublish } = controller;
  const copy = shareCopy[language];
  if (!props.isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto px-4 py-8">
      <button type="button" className="app-scrim absolute inset-0" onClick={close} aria-label={copy.close} />
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="publish-dialog-title" tabIndex={-1}
        className="app-dialog relative z-10 my-auto w-full max-w-lg p-6 sm:p-8">
        <button type="button" onClick={close} disabled={!canClose} aria-label={copy.close}
          className="absolute right-4 top-4 rounded-full p-2 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40">
          <X size={20} />
        </button>
        <div className="mb-5 flex items-center gap-3 text-(--app-accent-800)">
          <span className="rounded-2xl bg-(--app-accent-50) p-3"><Link2 size={22} /></span>
          <h2 id="publish-dialog-title" className="pr-9 text-xl font-semibold">
            {showLibrary ? copy.manageShares
              : revoked ? copy.recoveryRevoked
              : result?.statusUnknown ? copy.pendingTitle
                : result?.recoveryRequired ? copy.recoveryTitle
                : result ? copy.published : copy.publishTitle}
          </h2>
        </div>

        {!showLibrary && !result && !revoked ? (
          <PublishOptions
              language={controller.language}
              expiry={controller.expiry}
              setExpiry={controller.setExpiry}
              publishing={controller.publishing}
              allowedExpiries={controller.allowedExpiries}
              policy={controller.policy}
              canPublish={controller.canPublish}
              submitToGallery={controller.submitToGallery}
              isSignedIn={controller.isSignedIn}
              setSubmitToGallery={controller.setSubmitToGallery}
            />
        ) : null}
        {showLibrary ? (
          <PublishLibrary
              language={controller.language}
              activeAccountId={controller.activeAccountId}
              isSignedIn={controller.isSignedIn}
              local={controller.local}
              records={controller.records}
              localRecords={controller.localRecords}
              libraryAction={controller.libraryAction}
              exposedKey={controller.exposedKey}
              handleAccountIds={controller.handleAccountIds}
              handleNewPublication={controller.handleNewPublication}
              close={controller.close}
              canClose={controller.canClose}
            />
        ) : revoked ? (
          <div className="space-y-5">
            <p role="status" className="text-sm text-(--app-accent-700)">{copy.recoveryRevoked}</p>
            <button type="button" onClick={close}
              className="app-button-primary w-full rounded-xl px-4 py-3 font-semibold">{copy.close}</button>
          </div>
        ) : unresolved && result ? (
          <PublishRecovery
              language={controller.language}
              result={result}
              recoveryKeyRef={controller.recoveryKeyRef}
              recoveryBusy={controller.recoveryBusy}
              recoveryCopied={controller.recoveryCopied}
              error={controller.error}
              publishing={controller.publishing}
              backupConfirmed={controller.backupConfirmed}
              setBackupConfirmed={controller.setBackupConfirmed}
              close={controller.close}
              canClose={controller.canClose}
              handleCopyRecovery={controller.handleCopyRecovery}
              handleRetrySave={controller.handleRetrySave}
              handleRevoke={controller.handleRevoke}
            />
        ) : result ? (
          <PublishedResult
              language={controller.language}
              result={result}
              urlRef={controller.urlRef}
              copied={controller.copied}
              afterPublish={controller.afterPublish}
              setShowLibrary={controller.setShowLibrary}
              close={controller.close}
              handleCopy={controller.handleCopy}
            />
        ) : (
          <div className="space-y-5">
            <p className="text-sm leading-6 text-(--app-accent-700)">{copy.publishDescription}</p>
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">{copy.publishWarning}</p>
            {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
            <button type="button" onClick={() => void handlePublish()} disabled={!controller.canPublish}
              className="app-button-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 font-semibold disabled:opacity-60">
              {publishing ? <Loader2 className="animate-spin" size={17} /> : <Link2 size={17} />}
              {publishing ? copy.publishing : copy.publish}
            </button>
            <button type="button" onClick={close} disabled={publishing}
              className="block w-full rounded-xl py-2 text-sm text-(--app-accent-700) disabled:opacity-50">{copy.cancel}</button>
          </div>
        )}
      </div>
    </div>
  );
}
