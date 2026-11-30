import { Check, Copy, ExternalLink, Loader2 } from 'lucide-react';
import { shareCopy } from '../copy';
import { galleryCopy } from '../galleryCopy';
import type { PublishDialogController } from '../usePublishDialogController';

type Props = Pick<PublishDialogController,
  'language' | 'result' | 'urlRef' | 'copied' | 'afterPublish' | 'setShowLibrary' | 'close' | 'handleCopy'
> & { result: NonNullable<PublishDialogController['result']> };

export function PublishedResult({ language, result, urlRef, copied, afterPublish, setShowLibrary, close, handleCopy }: Props) {
  const copy = shareCopy[language];
  const gallery = galleryCopy[language];
  return (
    <div className="space-y-4">
      <p className="text-sm text-(--app-accent-700)">{copy.linkHint}</p>
      <div className="flex items-center gap-2">
        <input ref={urlRef} aria-label={copy.copy} readOnly value={result.url} onFocus={(event) => event.target.select()}
          className="min-w-0 flex-1 rounded-xl border border-(--app-accent-200) bg-white/80 px-3 py-3 text-sm text-(--app-accent-900)" />
        <button type="button" onClick={() => void handleCopy()}
          className="app-button-primary flex min-h-11 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold">
          {copied ? <Check size={16} /> : <Copy size={16} />}{copied ? copy.copied : copy.copy}
        </button>
      </div>
      {afterPublish?.pending ? (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-(--app-accent-200) bg-(--app-accent-50) px-4 py-3 text-sm leading-6 text-(--app-accent-800)">
          <Loader2 size={16} className="shrink-0 animate-spin" />{gallery.linking}
        </p>
      ) : afterPublish ? (
        <div role="status" className={'space-y-1 rounded-xl border px-4 py-3 text-sm leading-6 '
          + (afterPublish.linked && afterPublish.gallery !== 'failed'
            ? 'border-(--app-accent-200) bg-(--app-accent-50) text-(--app-accent-800)'
            : 'border-amber-300 bg-amber-50 text-amber-950')}>
          <p>{afterPublish.linked ? gallery.linked : gallery.linkFailed}</p>
          {afterPublish.gallery ? (
            <p>{afterPublish.gallery === 'submitted' ? gallery.submitted
              : afterPublish.gallery === 'failed' ? gallery.submitFailed
                : gallery.label + ': ' + gallery.status[afterPublish.gallery]}</p>
          ) : null}
        </div>
      ) : (
        <p className="text-xs leading-5 text-(--app-accent-600)">{copy.localManage}</p>
      )}
      <button type="button" onClick={() => setShowLibrary(true)}
        className="app-button-secondary w-full rounded-xl px-4 py-3 text-sm font-semibold">{copy.manageShares}</button>
      <a href={result.url} target="_blank" rel="noopener noreferrer"
        className="app-button-secondary flex items-center justify-center gap-2 rounded-xl px-4 py-3 font-semibold">
        <ExternalLink size={17} />{copy.view}
      </a>
      <button type="button" onClick={close} className="block w-full rounded-xl py-2 text-sm text-(--app-accent-700)">
        {copy.close}
      </button>
    </div>
  );
}
