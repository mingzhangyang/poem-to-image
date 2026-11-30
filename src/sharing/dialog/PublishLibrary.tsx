import { ExternalLink } from 'lucide-react';
import { shareCopy } from '../copy';
import { galleryCopy } from '../galleryCopy';
import { AccountShareList } from '../AccountShareList';
import { RevokeConfirm } from '../RevokeConfirm';
import type { PublishDialogController } from '../usePublishDialogController';

type Props = Pick<PublishDialogController,
  'language' | 'activeAccountId' | 'isSignedIn' | 'local' | 'records' | 'localRecords' | 'libraryAction' | 'exposedKey' | 'handleAccountIds' | 'handleNewPublication' | 'close' | 'canClose'
>;

export function PublishLibrary({ language, activeAccountId, isSignedIn, local, records, localRecords, libraryAction, exposedKey, handleAccountIds, handleNewPublication, close, canClose }: Props) {
  const copy = shareCopy[language];
  const gallery = galleryCopy[language];
  return (
    <div className="space-y-4">
      <div className="max-h-[60vh] space-y-5 overflow-y-auto">
      {activeAccountId ? (
        <>
        {/* A new tab keeps the editor and this dialog where they are. */}
        <a href="/library" target="_blank" rel="noopener"
          className="inline-flex items-center gap-1 text-xs font-medium text-(--app-accent-800) underline">
          {gallery.managerOpen}<ExternalLink size={12} />
        </a>
        <AccountShareList key={activeAccountId} language={language} disabled={!!libraryAction}
          onAccountIds={handleAccountIds} />
        </>
      ) : (
        <p className="rounded-xl border border-(--app-accent-200) bg-(--app-accent-50) px-3 py-2 text-xs leading-5 text-(--app-accent-800)">
          {gallery.accountHint}
        </p>
      )}
      {isSignedIn && localRecords.length > 0 ? (
        <h3 className="text-sm font-semibold text-(--app-accent-900)">{gallery.localOnlyTitle}</h3>
      ) : null}
      {!isSignedIn || localRecords.length > 0 ? (
        <p className="text-xs leading-5 text-(--app-accent-600)">{copy.libraryLocalOnly}</p>
      ) : null}
      {local.loading ? <p role="status" className="text-sm text-(--app-accent-700)">{copy.loading}</p> : null}
      {local.error ? <p role="alert" className="text-sm text-red-700">{local.error}</p> : null}
      {!isSignedIn && !local.loading && records.length === 0 ? (
        <p className="rounded-xl border border-(--app-accent-200) p-4 text-sm text-(--app-accent-700)">{copy.libraryEmpty}</p>
      ) : null}
      <div className="space-y-3">
        {localRecords.map((share) => (
          <div key={share.id} className="space-y-2 rounded-xl border border-(--app-accent-200) bg-white/75 p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 truncate font-medium text-(--app-accent-900)">
                {share.title || share.id}
              </p>
              <span className="shrink-0 text-xs text-(--app-accent-600)">
                {share.state === 'published' ? copy.libraryPublished
                  : share.state === 'pending' ? copy.libraryPending : copy.libraryUnverified}
              </span>
            </div>
            <a className="block break-all text-xs text-teal-800 underline"
              href={'/s/' + share.id} target="_blank" rel="noopener noreferrer">
              {new URL('/s/' + share.id, window.location.origin).toString()}
            </a>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void local.copyText(new URL('/s/' + share.id, window.location.origin).toString())}
                className="app-button-secondary rounded-lg px-3 py-2 text-xs">{copy.copy}</button>
              <button type="button" disabled={!!libraryAction} onClick={() => void local.check(share)}
                className="app-button-secondary rounded-lg px-3 py-2 text-xs disabled:opacity-50">
                {libraryAction === share.id ? copy.loading : copy.libraryCheck}
              </button>
              <RevokeConfirm confirming={local.confirmingId === share.id} disabled={!!libraryAction}
                onRequest={() => local.setConfirmingId(share.id)} onCancel={() => local.setConfirmingId('')}
                onConfirm={() => void local.remove(share)}
                triggerClassName="rounded-lg border border-red-200 px-3 py-2 text-xs text-red-800 disabled:opacity-50"
                trigger={libraryAction === share.id ? copy.revoking : copy.revoke}
                message={copy.revokeConfirm} confirmLabel={copy.revokeConfirmAction} cancelLabel={copy.cancel} />
            </div>
            <details className="text-xs text-(--app-accent-700)">
              <summary className="cursor-pointer select-none">{gallery.advancedKey}</summary>
              <button type="button" onClick={() => void local.copyText(share.deleteToken, share.id)}
                className="app-button-secondary mt-2 rounded-lg px-3 py-2 text-xs">{copy.recoveryCopy}</button>
            </details>
            {exposedKey === share.id ? (
              <label className="block text-xs text-(--app-accent-700)">
                {copy.recoveryKey}
                <input readOnly value={share.deleteToken} aria-label={copy.recoveryKey}
                  onFocus={(event) => event.target.select()}
                  className="mt-1 w-full rounded-lg border border-amber-300 p-2 font-mono text-xs text-slate-900" />
              </label>
            ) : null}
          </div>
        ))}
      </div>
      </div>
      <button type="button" disabled={!!libraryAction}
        onClick={handleNewPublication}
        className="app-button-primary w-full rounded-xl px-4 py-3 font-semibold disabled:opacity-50">
        {copy.libraryNew}
      </button>
      <button type="button" onClick={close} disabled={!canClose}
        className="block w-full py-2 text-sm text-(--app-accent-700)">{copy.close}</button>
    </div>
  );
}
