import { galleryCopy } from '../galleryCopy';
import type { PublishDialogController } from '../usePublishDialogController';

type Props = Pick<PublishDialogController,
  'language' | 'expiry' | 'setExpiry' | 'publishing' | 'submitToGallery' | 'isSignedIn' | 'setSubmitToGallery'
>;

export function PublishOptions({ language, expiry, setExpiry, publishing, submitToGallery, isSignedIn, setSubmitToGallery }: Props) {
  const gallery = galleryCopy[language];
  return (
    <>
      <label className="mb-3 block text-sm text-(--app-accent-800)">
        {(language === 'zh-CN' || language === 'zh-TW') ? '分享有效期' : 'Share expiration'}
        <select value={expiry} onChange={(event) => setExpiry(event.target.value as '7d' | '30d' | 'never')}
          disabled={publishing} className="mt-1 block w-full rounded-lg border p-2">
          <option value="7d">{(language === 'zh-CN' || language === 'zh-TW') ? '一周' : 'One week'}</option>
          <option value="30d">{(language === 'zh-CN' || language === 'zh-TW') ? '一个月' : 'One month'}</option>
          <option value="never">{(language === 'zh-CN' || language === 'zh-TW') ? '永不过期' : 'Never'}</option>
        </select>
      </label>
      <label className="mb-4 flex items-start gap-3 rounded-xl border border-(--app-accent-200) px-3 py-3 text-sm text-(--app-accent-800)">
        <input type="checkbox" className="mt-1 h-4 w-4 shrink-0"
          checked={submitToGallery && isSignedIn && expiry === 'never'}
          disabled={publishing || !isSignedIn || expiry !== 'never'}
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
