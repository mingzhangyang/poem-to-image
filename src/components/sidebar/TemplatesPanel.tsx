import { Expand, Search, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import type { BackgroundSectionProps, TemplateSectionProps, TranslateFn } from '../../types';
import { ControlSection } from '../ControlSection';
import { BackgroundAdjustments } from './BackgroundAdjustments';
import { useDialogA11y } from '../../hooks/useDialogA11y';
import { getTemplatePreviewStyle } from '../../templates/preview-style';
import { backgroundIdentity, groupGalleryTemplates, matchesGallerySearch, uniqueBackgroundTemplates } from '../../templates/gallery';
import { fallbackTranslations, loadTranslations, type TranslationKey } from '../../translations';
import type { useTemplatePanelSession } from './useTemplatePanelSession';

const BUILT_IN_PREVIEW_LIMIT = 4;

type BuiltInTemplate = TemplateSectionProps['templates'][number];

interface TemplatesPanelProps {
  t: TranslateFn;
  templates: TemplateSectionProps;
  background: BackgroundSectionProps;
  session: ReturnType<typeof useTemplatePanelSession>;
}

interface BuiltInTemplateCardProps {
  key?: string | number;
  t: TranslateFn;
  template: BuiltInTemplate;
  isActive: boolean;
  onApply: (id: BuiltInTemplate['id']) => void;
  variant?: 'compact' | 'library';
}

function GalleryFilterChip({ label, count, selected, onClick }: { label: string; count: number; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className="app-chip inline-flex min-h-11 shrink-0 items-center gap-1.5 px-3 text-sm"
    >
      {label} <span className="text-xs opacity-75">{count}</span>
    </button>
  );
}

/** Image-backed previews are existing reduced artwork files; never use the
 * Graceful Whitespace SVG (it embeds poem text and a seal) for paper. */
function BackgroundThumbnail({ template, className }: { template: BuiltInTemplate; className: string }) {
  const [failed, setFailed] = useState(false);
  const src = template.background.backgroundType === 'image' ? template.previewImage : undefined;
  const style = getTemplatePreviewStyle(template);
  return (
    <div
      className={`overflow-hidden border border-(--app-line) bg-(--app-surface) ${className}`}
      style={src && !failed ? undefined : style}
    >
      {src && !failed && <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} className="block h-full w-full object-contain" />}
    </div>
  );
}

function BuiltInTemplateCard({ t, template, isActive, onApply, variant = 'compact' }: BuiltInTemplateCardProps) {
  if (variant === 'library') {
    return (
      <button
        type="button"
        key={template.id}
        onClick={() => onApply(template.id)}
        aria-pressed={isActive}
        aria-label={t(template.nameKey)}
        title={t(template.nameKey)}
        className="group flex w-full min-w-0 flex-col border-0 bg-transparent p-0 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--app-accent-700)"
      >
        <div
          data-testid={template.id === 'graceful-whitespace' ? 'graceful-gallery-artwork' : 'template-gallery-artwork'}
          className={`relative aspect-[2/3] w-full overflow-hidden rounded-lg transition-all ${
            isActive
              ? 'ring-2 ring-(--app-brand) ring-offset-2 ring-offset-(--app-surface-strong)'
              : 'group-hover:ring-1 group-hover:ring-(--app-accent-300) group-hover:ring-offset-2 group-hover:ring-offset-(--app-surface-strong)'
          }`}
        >
          <BackgroundThumbnail template={template} className="absolute inset-0 rounded-lg" />

          {isActive && <span className="absolute right-2 top-2 max-w-[60%] truncate rounded-full bg-(--app-accent-700) px-2 py-1 text-[10px] font-semibold text-white sm:right-3 sm:top-3" title={t('backgroundPresetApplied')}>{t('backgroundPresetApplied')}</span>}
        </div>
        <span
          aria-hidden="true"
          data-testid="template-gallery-label"
          className={`mt-2 block w-full truncate px-0.5 text-xs leading-5 ${
            isActive ? 'font-semibold text-(--app-accent-800)' : 'font-medium text-(--app-ink)'
          }`}
        >
          {t(template.nameKey)}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      key={template.id}
      onClick={() => onApply(template.id)}
      aria-pressed={isActive}
      className={`app-card flex min-h-28 w-full min-w-0 items-stretch gap-3 p-3 text-left transition-colors ${
        isActive
          ? 'app-card-selected'
          : 'app-card-interactive'
      }`}
    >
      <BackgroundThumbnail
        template={template}
        className="aspect-[2/3] w-16 shrink-0 self-center rounded-lg"
      />
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2 py-0.5">
        <div className="min-w-0">
          {/* Wraps the Apply pill below the name when the sidebar is narrow. */}
          <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
            <div className="min-w-0 break-words text-sm font-semibold leading-5 text-(--app-ink)">{t(template.nameKey)}</div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                isActive ? 'bg-(--app-accent-700) text-white' : 'bg-(--app-accent-50) text-(--app-accent-700)'
              }`}
            >
              {isActive ? t('backgroundPresetApplied') : t('applyBackgroundPreset')}
            </span>
          </div>
        </div>
        {template.usesBackgroundImage ? (
          <span className="w-fit rounded-full border border-[rgba(37,99,235,0.24)] bg-[rgba(59,130,246,0.08)] px-2 py-0.5 text-xs font-semibold text-[#1d4ed8]">
            {t('templateImageBadge')}
          </span>
        ) : null}
      </div>
    </button>
  );
}

export function TemplatesPanel({ t, templates, background, session }: TemplatesPanelProps) {
  // The actual save operation and its form remain owned above navigation.
  const { libraryCategory, setLibraryCategory, librarySearch, setLibrarySearch } = session;
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  const [chinese, setChinese] = useState<typeof fallbackTranslations>();
  useEffect(() => {
    if (isLibraryOpen && !chinese) void loadTranslations('zh-CN').then(setChinese);
  }, [isLibraryOpen, chinese]);
  const libraryDialogRef = useRef<HTMLDivElement>(null);
  const libraryResultsRef = useRef<HTMLDivElement>(null);

  const identity = backgroundIdentity(background);
  const builtIns = useMemo(() => uniqueBackgroundTemplates(templates.templates), [templates.templates]);
  const activeBuiltIn = identity ? builtIns.find(template => backgroundIdentity(template.background) === identity) : undefined;
  const activeName = activeBuiltIn;
  const groupedTemplates = useMemo(() => groupGalleryTemplates(builtIns), [builtIns]);
  const matchingGroups = groupedTemplates.map(group => ({
    ...group,
    items: group.items.filter(template => matchesGallerySearch(librarySearch, [
      ...[template.nameKey, template.descriptionKey, template.seriesKey, group.key]
        .flatMap(key => [t(key), fallbackTranslations[key], chinese?.[key] ?? '']),
    ])),
  }));
  const visibleGroups = matchingGroups.filter(group =>
    group.items.length > 0 && (libraryCategory === 'all' || libraryCategory === group.key),
  );
  const totalMatching = matchingGroups.reduce((total, group) => total + group.items.length, 0);
  const visibleCount = visibleGroups.reduce((total, group) => total + group.items.length, 0);

  const selectLibraryCategory = (category: TranslationKey | 'all') => {
    setLibraryCategory(category);
    if (libraryResultsRef.current) libraryResultsRef.current.scrollTop = 0;
  };

  const previewBuiltIns = useMemo(() => {
    const current = activeBuiltIn;
    if (!current) {
      return builtIns.slice(0, BUILT_IN_PREVIEW_LIMIT);
    }

    return [
      current,
      ...builtIns.filter((template) => template.id !== current.id),
    ].slice(0, BUILT_IN_PREVIEW_LIMIT);
  }, [activeBuiltIn, builtIns]);

  const handleApplyTemplate = (id: BuiltInTemplate['id']) => {
    templates.onApplyTemplate(id);
    setLibraryCategory('all');
    setLibrarySearch('');
    setIsLibraryOpen(false);
  };

  useDialogA11y({ isOpen: isLibraryOpen, dialogRef: libraryDialogRef, onClose: () => setIsLibraryOpen(false) });

  return (
    <>
      <ControlSection
        title={t('builtInBackgrounds')}
        icon={<Sparkles className="w-4 h-4" />}
        tint="var(--app-cat-templates)"
        summary={activeName ? t(activeName.nameKey) : t('backgroundLibraryHint')}
      >
        <div className="space-y-4">
          <div>
            <div className="mb-3 flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-(--app-accent-500) uppercase tracking-wide">{t('builtInBackgrounds')}</span>
              <button
                type="button"
                onClick={() => {
                  setIsLibraryOpen(true);
                }}
                className="app-button-primary inline-flex min-h-10 items-center gap-1.5 px-3 py-1 text-xs"
              >
                <Expand className="h-3.5 w-3.5" />
                {t('browseBackgrounds')} ({builtIns.length})
              </button>
            </div>

            <div className="grid gap-3" data-testid="compact-template-grid">
              {previewBuiltIns.map((template) => (
                <BuiltInTemplateCard
                  key={template.id}
                  t={t}
                  template={template}
                  isActive={activeName?.id === template.id}
                  onApply={handleApplyTemplate}
                />
              ))}
            </div>
          </div>
          <BackgroundAdjustments t={t} background={background} />


        </div>
      </ControlSection>

      {isLibraryOpen ? createPortal(
        <AnimatePresence>
          <div className="fixed inset-0 z-[90]">
            <motion.button
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="app-scrim absolute inset-0"
              onClick={() => setIsLibraryOpen(false)}
              aria-label={t('closeControls')}
            />

            <motion.div
              ref={libraryDialogRef}
              initial={{ opacity: 0, scale: 0.96, y: 24 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 24 }}
              className="app-fullscreen-dialog relative z-[91] flex h-[100dvh] w-screen flex-col overflow-hidden"
              role="dialog"
              aria-modal="true"
              aria-labelledby="template-library-title"
              aria-describedby="template-library-description"
              tabIndex={-1}
            >
              <div className="flex items-start justify-between gap-4 px-5 pb-2 pt-[max(1rem,env(safe-area-inset-top))] sm:px-7 lg:px-10 lg:pb-5">
                <div className="min-w-0">
                  <div className="hidden text-[11px] font-semibold uppercase tracking-[0.24em] text-(--app-accent-500) lg:block">
                    {t('navStyle')}
                  </div>
                  <h2 id="template-library-title" className="text-xl font-semibold text-(--app-ink) lg:mt-2 lg:text-2xl">{t('builtInBackgrounds')}</h2>
                  <p id="template-library-description" className="mt-1 max-w-2xl text-xs leading-5 text-(--app-accent-500) lg:mt-2 lg:text-sm">{t('backgroundLibraryHint')}</p>
                </div>

                <button
                  type="button"
                  onClick={() => setIsLibraryOpen(false)}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[rgba(34,48,52,0.08)] bg-white/80 text-(--app-accent-700) transition-colors hover:bg-(--app-accent-50)"
                  aria-label={t('closeControls')}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2 border-b border-[rgba(34,48,52,0.08)] px-5 pb-3 sm:space-y-3 sm:px-7 lg:px-10">
                <div className="relative max-w-lg">
                  <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-(--app-accent-500)" />
                  <input
                    type="search"
                    aria-label={t('backgroundSearch')}
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="search"
                    placeholder={t('backgroundSearch')}
                    value={librarySearch}
                    onChange={(event) => {
                      setLibrarySearch(event.target.value);
                      if (libraryResultsRef.current) libraryResultsRef.current.scrollTop = 0;
                    }}
                    className="app-input min-h-11 w-full rounded-xl text-sm"
                    style={{ paddingLeft: '2.5rem' }}
                  />
                </div>
                <div className="relative">
                  <div role="group" aria-label={t('backgroundCategories')} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 pr-7 lg:flex-wrap lg:overflow-visible lg:pr-1">
                    <GalleryFilterChip label={t('templateFilterAll')} count={totalMatching} selected={libraryCategory === 'all'} onClick={() => selectLibraryCategory('all')} />
                    {matchingGroups.map((group) => (
                      <GalleryFilterChip
                        key={group.key}
                        label={t(group.key)}
                        count={group.items.length}
                        selected={libraryCategory === group.key}
                        onClick={() => selectLibraryCategory(group.key)}
                      />
                    ))}
                  </div>
                  <div aria-hidden="true" className="pointer-events-none absolute right-0 top-0 h-11 w-6 bg-gradient-to-l from-(--app-surface-strong) to-transparent lg:hidden" />
                </div>
              </div>

              <div ref={libraryResultsRef} className="min-h-0 flex-1 overflow-y-auto px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:px-7 sm:pt-5 lg:px-10">
                <p role="status" aria-live="polite" className="mb-4 text-xs text-(--app-accent-500)">{t('templateResults')}: {visibleCount}</p>
                {visibleCount === 0 && <p className="app-soft-surface px-4 py-8 text-sm text-(--app-accent-600)">{t('backgroundNoResults')}</p>}
                <div className="space-y-6">
                  {visibleGroups.map((group) => (
                    <div key={group.key} className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-(--app-accent-600) uppercase tracking-wide">{t(group.key)}</h3>
                        <span className="text-xs font-medium text-(--app-muted)">{group.items.length}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(210px,1fr))] sm:gap-x-4 sm:gap-y-6">
                        {group.items.map((template) => (
                          <BuiltInTemplateCard
                            key={template.id}
                            t={t}
                            template={template}
                            isActive={activeName?.id === template.id}
                            onApply={handleApplyTemplate}
                            variant="library"
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          </div>
        </AnimatePresence>,
        document.body,
      ) : null}
    </>
  );
}
