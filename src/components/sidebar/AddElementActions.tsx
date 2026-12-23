import { PenLine, Stamp, TextCursorInput, Upload } from 'lucide-react';
import type { DecorationsSectionProps, TranslateFn } from '../../types';

interface AddElementActionsProps {
  t: TranslateFn;
  decorations: DecorationsSectionProps;
}

/** Buttons that add a text box, a signature or an uploaded logo to the card. */
export function AddElementActions({ t, decorations }: AddElementActionsProps) {
  return (
    <div role="group" aria-label={t('addElements')} className="app-soft-surface space-y-2 p-3">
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
        <div
          className={`flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors ${
            decorations.showStamp
              ? 'border-[rgba(185,67,54,0.32)] bg-[rgba(185,67,54,0.07)]'
              : 'border-(--app-line) bg-(--app-surface-strong)'
          }`}
        >
          <label className="flex min-h-8 flex-1 cursor-pointer items-center gap-2 text-sm font-medium text-(--app-ink)">
            <input
              type="checkbox"
              checked={decorations.showStamp}
              onChange={(event) => decorations.onShowStampChange(event.target.checked)}
              className="app-checkbox rounded"
            />
            <Stamp aria-hidden="true" className={`h-4 w-4 shrink-0 ${decorations.showStamp ? 'text-[#a03428]' : 'text-(--app-accent-600)'}`} />
            <span>{t('showStamp')}</span>
          </label>
          {decorations.showStamp ? (
            <span className="shrink-0 rounded-full bg-[rgba(185,67,54,0.12)] px-2.5 py-1 text-[11px] font-medium text-[#8a2e23]">{t('dragStampHint')}</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
