import { PenLine, TextCursorInput, Upload } from 'lucide-react';
import type { DecorationsSectionProps, TranslateFn } from '../../types';

interface AddElementActionsProps {
  t: TranslateFn;
  decorations: DecorationsSectionProps;
}

/** Buttons that add a text box, a signature or an uploaded logo to the card. */
export function AddElementActions({ t, decorations }: AddElementActionsProps) {
  return (
    <div role="group" aria-label={t('addElements')} className="space-y-2 rounded-2xl border border-[rgba(34,48,52,0.06)] bg-[linear-gradient(180deg,rgba(237,244,243,0.42),rgba(255,253,249,0.82))] p-3">
      <div className="text-xs font-medium text-(--app-accent-500)">{t('addElements')}</div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={decorations.onAddCustomText}
          className="app-action-button flex-[1_1_8rem]"
          title={t('addTextBox')}
          aria-label={t('addTextBox')}
        >
          <TextCursorInput aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span className="min-w-0 break-words">{t('addTextBox')}</span>
        </button>

        <button
          type="button"
          onClick={decorations.onAddSignature}
          className="app-action-button flex-[1_1_8rem]"
          title={t('addSignature')}
          aria-label={t('addSignature')}
        >
          <PenLine aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span className="min-w-0 break-words">{t('addSignature')}</span>
        </button>

        <label
          className="app-action-button flex-[1_1_8rem] cursor-pointer focus-within:ring-2 focus-within:ring-(--app-accent-300) focus-within:ring-offset-2"
          title={t('uploadLogo')}
        >
          <Upload aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span className="min-w-0 break-words">{t('uploadLogo')}</span>
          <input
            type="file"
            aria-label={t('uploadLogo')}
            accept="image/*"
            onChange={decorations.onLogoUpload}
            className="sr-only"
          />
        </label>
      </div>
      {decorations.stampSupported ? (
        <div className="flex items-center justify-between">
          <label className="text-xs text-(--app-accent-700) flex items-center gap-2">
            <input
              type="checkbox"
              checked={decorations.showStamp}
              onChange={(event) => decorations.onShowStampChange(event.target.checked)}
              className="app-checkbox rounded"
            />
            {t('showStamp')}
          </label>
          {decorations.showStamp ? (
            <span className="text-[11px] font-medium rounded-full bg-[rgba(155,95,67,0.12)] px-2 py-1 text-[#8a523b]">{t('dragStampHint')}</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
