import { Check, Copy, Loader2, Trash2 } from 'lucide-react';
import { shareCopy } from '../copy';
import { quotaCopy } from '../quotaCopy';
import type { PublishDialogController } from '../usePublishDialogController';

type Props = Pick<PublishDialogController,
  'language' | 'result' | 'recoveryKeyRef' | 'recoveryBusy' | 'recoveryCopied' | 'error' | 'publishing' | 'backupConfirmed' | 'setBackupConfirmed' | 'close' | 'canClose' | 'handleCopyRecovery' | 'handleRetrySave' | 'handleRevoke'
> & { result: NonNullable<PublishDialogController['result']> };

export function PublishRecovery({ language, result, recoveryKeyRef, recoveryBusy, recoveryCopied, error, publishing, backupConfirmed, setBackupConfirmed, close, canClose, handleCopyRecovery, handleRetrySave, handleRevoke }: Props) {
  const copy = shareCopy[language];
  const quota = quotaCopy[language];
  const reason = result.failureCode && ({ SHARE_QUOTA_EXCEEDED: quota.full, SHARE_USAGE_PENDING: quota.unknown,
    SHARE_EXPIRY_NOT_ALLOWED: quota.expiryDenied, SHARE_POLICY_CHANGED: quota.changed, SHARE_AUTH_REQUIRED: quota.auth,
    SHARE_PUBLISH_PAUSED: quota.sitePaused, SHARE_DAILY_BUDGET_EXCEEDED: quota.siteDaily,
    SHARE_STORAGE_BUDGET_EXCEEDED: quota.sitePaused, SHARE_BUDGET_UNAVAILABLE: quota.sitePaused,
    SHARE_BUDGET_WARMING_UP: quota.siteDaily })[result.failureCode];
  return (
    <div className="space-y-4">
      <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
        {reason ?? (result.pendingChanged ? copy.pendingChangedWarning
          : result.statusUnknown ? copy.pendingWarning : copy.recoveryWarning)}
      </p>
      {result.failureCode === 'SHARE_QUOTA_EXCEEDED' && <div className="flex flex-wrap gap-3 text-sm">
        <a className="app-accent-link underline" href="/library" target="_blank" rel="noopener">{quota.manage}</a>
        <a className="app-accent-link underline" href="/pricing" target="_blank" rel="noopener">{quota.compare}</a>
      </div>}
      {result.failureDetail ? (
        <p role="status" className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700">
          {result.failureDetail}
        </p>
      ) : null}
      <p className="break-all text-sm text-(--app-accent-700)">{result.url}</p>
      <label className="block space-y-2 text-sm font-semibold text-(--app-accent-800)">
        <span>{copy.recoveryKey}</span>
        <input ref={recoveryKeyRef} readOnly value={result.deleteToken} onFocus={(event) => event.target.select()}
          aria-label={copy.recoveryKey} autoComplete="off" spellCheck={false}
          className="w-full rounded-xl border border-amber-300 bg-white px-3 py-3 font-mono text-xs font-normal text-slate-900" />
      </label>
      <button type="button" onClick={() => void handleCopyRecovery()} disabled={recoveryBusy}
        className="app-button-secondary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 font-medium disabled:opacity-50">
        {recoveryCopied ? <Check size={17} /> : <Copy size={17} />}
        {recoveryCopied ? copy.recoveryCopied : copy.recoveryCopy}
      </button>
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {!result.pendingChanged && result.failureCode !== 'SHARE_POLICY_CHANGED' && result.failureCode !== 'SHARE_EXPIRY_NOT_ALLOWED' ? (
          <button type="button" onClick={() => void handleRetrySave()} disabled={recoveryBusy || publishing}
            className="app-button-secondary rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-50">
            {publishing ? copy.publishing : result.statusUnknown ? copy.pendingRetry : copy.recoveryRetry}
          </button>
        ) : null}
        <button type="button" onClick={() => void handleRevoke()} disabled={recoveryBusy || publishing}
          className="flex items-center justify-center gap-2 rounded-xl border border-red-300 bg-white px-4 py-3 text-sm font-semibold text-red-800 disabled:opacity-50">
          {recoveryBusy ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
          {copy.recoveryRevoke}
        </button>
      </div>
      <label className="flex items-start gap-3 rounded-xl border border-(--app-accent-200) px-3 py-3 text-sm text-(--app-accent-800)">
        <input type="checkbox" className="mt-1 h-4 w-4 shrink-0"
          checked={backupConfirmed} onChange={(event) => setBackupConfirmed(event.target.checked)} />
        <span>{copy.recoverySavedConfirm}</span>
      </label>
      <button type="button" onClick={close} disabled={!canClose}
        className="app-button-primary w-full rounded-xl px-4 py-3 font-semibold disabled:cursor-not-allowed disabled:opacity-50">
        {copy.close}
      </button>
    </div>
  );
}
