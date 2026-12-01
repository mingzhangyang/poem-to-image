import { galleryCopy } from '../galleryCopy';
import { quotaCopy } from '../quotaCopy';
import { ShareStorageUsage } from '../ShareStorageUsage';
import type { ShareExpiry } from '../shareEntitlements';
import type { PublishDialogController } from '../usePublishDialogController';

type Props = Pick<PublishDialogController,
  'language' | 'expiry' | 'setExpiry' | 'publishing' | 'submitToGallery' | 'isSignedIn' | 'setSubmitToGallery'
  | 'allowedExpiries' | 'policy' | 'canPublish'
>;

export function PublishOptions({ language, expiry, setExpiry, publishing, submitToGallery, isSignedIn, setSubmitToGallery,
  allowedExpiries, policy, canPublish }: Props) {
  const gallery = galleryCopy[language];
  const copy = quotaCopy[language];
  const labels = { '7d': copy.week, '30d': copy.month, never: copy.permanent };
  return (
    <>
      <label className="mb-3 block text-sm text-(--app-accent-800)">
        {copy.expiry}
        <select value={expiry} onChange={(event) => setExpiry(event.target.value as ShareExpiry)}
          disabled={!canPublish || allowedExpiries.length < 2} className="app-select mt-1 block">
          {(allowedExpiries.length ? allowedExpiries : [expiry]).map(value => <option key={value} value={value}>{labels[value]}</option>)}
        </select>
      </label>
      {isSignedIn ? <div className="mb-4 rounded-xl border border-(--app-line) p-3">
        <h3 className="mb-2 text-sm font-semibold">{copy.heading}</h3>
        <ShareStorageUsage language={language} {...policy} retry={() => void policy.refetch()} compact />
      </div> : <p className="mb-4 text-xs leading-relaxed text-(--app-muted)">{copy.anonymousHint}</p>}
      <label className="mb-4 flex items-start gap-3 rounded-xl border border-(--app-accent-200) px-3 py-3 text-sm text-(--app-accent-800)">
        <input type="checkbox" className="app-checkbox mt-1 h-4 w-4 shrink-0"
          checked={submitToGallery && isSignedIn && expiry === 'never'}
          disabled={publishing || !canPublish || !isSignedIn || expiry !== 'never'}
          onChange={(event) => setSubmitToGallery(event.target.checked)} />
        <span>
          <span className="block font-medium">{gallery.submit}</span>
          <span className="mt-1 block text-xs leading-5 text-(--app-accent-600)">
            {!isSignedIn ? gallery.loginToSubmit : expiry === 'never' ? gallery.submitHint : gallery.needsPermanent}
          </span>
        </span>
      </label>
    </>
  );
}
