import { Pencil, Trash2, X } from 'lucide-react';
import { useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { BackgroundSectionProps, TemplateSectionProps, TranslateFn } from '../../types';
import type { Language } from '../../translations';
import { getTemplateSyncMessages } from '../../templateSyncMessages';
import { handleTemplateNameKey } from '../../templateNameKeyboard';
import { getTemplatePreviewStyle } from '../../templates/preview-style';
import type { useTemplatePanelSession } from './useTemplatePanelSession';

export function PersonalTemplatesPanel({ t, language, templates, background, session }: {
  t: TranslateFn; language: Language; templates: TemplateSectionProps; background: BackgroundSectionProps;
  session: ReturnType<typeof useTemplatePanelSession>;
}) {
  const { saveForm } = templates;
  const { deletingId, setDeletingId, renamingId, setRenamingId, renameValue, setRenameValue } = session;
  const renameInputRef = useRef<HTMLInputElement>(null);
  const isImageOrAiBg = background.backgroundType === 'image' || background.backgroundType === 'ai';
  const syncMessages = getTemplateSyncMessages(language);
  const reconciliationMessage = {
    idle: null,
    pending: syncMessages.reconcilePending,
    checking: syncMessages.reconcileChecking,
    refreshed: syncMessages.reconcileRefreshed,
    failed: syncMessages.reconcileFailed,
  }[templates.templateReconciliationStatus];

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    handleTemplateNameKey(event, () => {
      if (templates.canSaveCustomTemplate) void saveForm.onSubmit();
    }, () => saveForm.onClose());
  };

  const startRenaming = (id: string, currentName: string) => {
    setRenamingId(id);
    setRenameValue(currentName);
    setDeletingId(null);
    setTimeout(() => renameInputRef.current?.select(), 0);
  };

  const commitRename = () => {
    if (renamingId && renameValue.trim()) {
      void templates.onRenameCustomTemplate(renamingId, renameValue);
    }
    setRenamingId(null);
  };

  const handleRenameKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    handleTemplateNameKey(event, commitRename, () => setRenamingId(null));
  };


  return (
    <section aria-label={t('myTemplates')} className="px-3 pb-4 lg:px-6">
          <div className="border-t border-[rgba(34,48,52,0.08)] pt-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-(--app-accent-500) uppercase tracking-wide">{t('myTemplates')}</span>
            </div>

            <p className="mb-2 text-xs text-(--app-accent-600)">{t('personalTemplateHint')}</p>
            {saveForm.isOpen && (
              <div className="mb-3 space-y-2" aria-busy={saveForm.isSubmitting}>
                {isImageOrAiBg && (
                  <p className="text-xs text-amber-600 leading-4">{t('bgNotSavedNote')}</p>
                )}
                <div className="flex gap-2">
                  <input
                    autoFocus
                    type="text"
                    autoComplete="off"
                    enterKeyHint="done"
                    aria-label={t('templateNamePlaceholder')}
                    value={saveForm.name}
                    onChange={(event) => saveForm.onNameChange(event.target.value)}
                    onKeyDown={handleKeyDown}
                    disabled={saveForm.isSubmitting}
                    placeholder={t('templateNamePlaceholder')}
                    className="app-input flex-1 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => { void saveForm.onSubmit(); }}
                    disabled={!templates.canSaveCustomTemplate || saveForm.isSubmitting}
                    className="app-button-primary rounded-lg px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {t('saveTemplate')}
                  </button>
                  <button
                    onClick={saveForm.onClose}
                    disabled={saveForm.isSubmitting}
                    className="p-1.5 text-[rgba(34,48,52,0.4)] hover:text-(--app-accent-700) rounded-lg hover:bg-(--app-accent-50)"
                    aria-label={t('closeControls')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {!templates.canSaveCustomTemplate ? (
                  <p role="status" className="text-xs text-amber-700">{syncMessages.saveUnavailable}</p>
                ) : null}
              </div>
            )}

            {templates.customTemplateSyncError ? (
              <div role="alert" className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                <p>{templates.customTemplateSyncError === 'load'
                  ? syncMessages.loadFailed
                  : templates.customTemplateSyncError === 'mutation'
                    ? syncMessages.mutationFailed : templates.customTemplateSyncError === 'limit'
                      ? syncMessages.limitReached : syncMessages.cacheFailed}</p>
                <button
                  type="button"
                  onClick={templates.onRetryCustomTemplateSync}
                  className="mt-2 min-h-9 rounded-lg border border-amber-500 px-3 font-semibold"
                >
                  {syncMessages.retry}
                </button>
              </div>
            ) : null}
            {templates.customTemplatesSyncing && templates.templateReconciliationStatus !== 'checking' ? (
              <p role="status" className="mb-3 text-xs text-(--app-accent-600)">{syncMessages.syncing}</p>
            ) : null}
            {reconciliationMessage ? (
              <p
                role={templates.templateReconciliationStatus === 'failed' ? 'alert' : 'status'}
                className="mb-3 text-xs text-(--app-accent-700)"
              >
                {reconciliationMessage}
              </p>
            ) : null}
            {templates.hasLegacyCustomTemplates ? (
              <div className="mb-3 rounded-xl border border-(--app-accent-200) bg-(--app-accent-50) p-3 text-xs text-(--app-accent-800)">
                <p>{syncMessages.legacyWarning}</p>
                <button
                  type="button"
                  onClick={templates.onImportLegacyCustomTemplates}
                  disabled={!templates.canImportLegacyCustomTemplates}
                  className="mt-2 min-h-10 rounded-lg border border-(--app-accent-400) px-3 font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {syncMessages.importLegacy}
                </button>
                {!templates.canImportLegacyCustomTemplates ? (
                  <p role="status" className="mt-2">{syncMessages.legacyImportBlocked}</p>
                ) : null}
              </div>
            ) : null}

            {templates.customTemplates.length === 0 ? (
              <p className="text-xs text-[rgba(34,48,52,0.4)] py-2">{t('noCustomTemplates')}</p>
            ) : (
              <div className="grid gap-2">
                {templates.customTemplates.map((template) => {
                  const isActive = false;
                  const isConfirmingDelete = deletingId === template.id;
                  const isRenaming = renamingId === template.id;

                  return (
                    <div
                      key={template.id}
                      data-testid="custom-template-card"
                      className={`rounded-xl border p-3 transition-all ${
                        isActive
                          ? 'border-(--app-accent-300) bg-(--app-accent-50) shadow-[0_10px_24px_var(--app-accent-shadow)]'
                          : 'border-[rgba(34,48,52,0.08)] bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className="w-10 h-10 rounded-lg shrink-0"
                          style={getTemplatePreviewStyle(template)}
                        />
                        <div className="flex-1 min-w-0">
                          {isRenaming ? (
                            <input
                              ref={renameInputRef}
                              type="text"
                              aria-label={t('renameTemplate')}
                              autoComplete="off"
                              enterKeyHint="done"
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              onBlur={commitRename}
                              onKeyDown={handleRenameKeyDown}
                              className="app-input w-full text-sm py-0.5"
                              autoFocus
                            />
                          ) : (
                            <div className="text-sm font-semibold text-(--app-ink) truncate">{template.name}</div>
                          )}
                        </div>
                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => {
                                void templates.onDeleteCustomTemplate(template.id).then(() => setDeletingId(null));
                              }}
                              className="text-[11px] font-semibold text-red-600 hover:text-red-700 px-2 py-1 rounded-lg hover:bg-red-50"
                            >
                              {t('deleteTemplate')}
                            </button>
                            <button
                              onClick={() => setDeletingId(null)}
                              className="p-1 text-[rgba(34,48,52,0.4)] hover:text-(--app-accent-700) rounded-lg hover:bg-(--app-accent-50)"
                              aria-label={t('closeControls')}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : isRenaming ? null : (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => templates.onApplyCustomTemplate(template.id)}
                              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                                isActive ? 'bg-(--app-accent-700) text-white' : 'bg-(--app-accent-50) text-(--app-accent-700) hover:bg-(--app-accent-100)'
                              }`}
                            >
                              {t('applyTemplate')}
                            </button>
                            <button
                              onClick={() => startRenaming(template.id, template.name)}
                              className="p-1 text-[rgba(34,48,52,0.25)] hover:text-(--app-accent-500) rounded-lg hover:bg-(--app-accent-50) transition-colors"
                              title={t('renameTemplate')}
                              aria-label={t('renameTemplate')}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setDeletingId(template.id)}
                              className="p-1 text-[rgba(34,48,52,0.25)] hover:text-red-400 rounded-lg hover:bg-red-50 transition-colors"
                              aria-label={t('deleteTemplate')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
    </section>
  );
}
