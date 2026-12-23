import { ElementSelectionContext } from '../elementSelection';
import { Suspense, lazy, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Cloud, Ellipsis, FileText, MessageSquare, Shield, X } from 'lucide-react';
import { SUPPORT_MAILTO } from '../support';
import { EditorRouteLink } from './sidebar/EditorRouteLink';
import type { SidebarPanel, SidebarProps } from '../types';
import { ContentPanel } from './sidebar/ContentPanel';
import { APPLICATION_LINKS, WORK_ITEM, PANEL_GROUP_ORDER, PANEL_GROUPS, SETTINGS_ITEM, getPanelAccessibleName, isPanelGroup, type NavigationItem } from './sidebar/panelGroups';
import { SidebarFooter } from './sidebar/SidebarFooter';
import { SidebarHeader } from './sidebar/SidebarHeader';
import { RailApplicationLinks, RailBrand, SidebarRail, getRailTabId } from './sidebar/SidebarRail';
import { useTemplatePanelSession } from './sidebar/useTemplatePanelSession';
import { useDialogA11y } from '../hooks/useDialogA11y';

const CanvasSizePanel = lazy(async () => ({ default: (await import('./sidebar/CanvasSizePanel')).CanvasSizePanel }));
const DecorationsPanel = lazy(async () => ({ default: (await import('./sidebar/DecorationsPanel')).DecorationsPanel }));
const PoemEditorModal = lazy(async () => ({ default: (await import('./PoemEditorModal')).PoemEditorModal }));
const SettingsPanel = lazy(async () => ({ default: (await import('./sidebar/SettingsPanel')).SettingsPanel }));
const StylePanel = lazy(async () => ({ default: (await import('./sidebar/StylePanel')).StylePanel }));
const TypographyPanel = lazy(async () => ({ default: (await import('./sidebar/TypographyPanel')).TypographyPanel }));

function PanelLoading() {
  return <div role="status" className="p-4 text-sm" aria-label="Loading">…</div>;
}

type MobileDestination = SidebarPanel | 'work' | 'settings';
type MobilePanel = MobileDestination | 'more';

/** Control drawers pinned to the mobile dock, in order. The rest are under More. */
const MOBILE_DOCK: readonly MobileDestination[] = ['content', 'style', 'typography', 'work'];

const MOBILE_DESTINATIONS: readonly MobileDestination[] = [...PANEL_GROUP_ORDER, 'work', 'settings'];
const MOBILE_MORE: readonly MobileDestination[] = MOBILE_DESTINATIONS.filter((destination) => !MOBILE_DOCK.includes(destination));

const getMobileItem = (destination: MobileDestination): NavigationItem => {
  if (destination === 'work') return WORK_ITEM;
  if (destination === 'settings') return SETTINGS_ITEM;
  return PANEL_GROUPS[destination];
};

const DESKTOP_PANEL_ID = 'desktop-controls-panel';

export function Sidebar({
  language,
  onLanguageChange,
  t,
  desktopView,
  onDesktopViewChange,
  styleTab,
  onStyleTabChange,
  templates,
  canvas,
  content,
  background,
  typography,
  decorations,
  billing,
  canvasWidth,
  canvasHeight,
  exportFormat,
  onExportFormatChange,
  exportScale,
  onExportScaleChange,
  onDownload,
  onShare,
  onCopy,
  onPublishLink,
  publishLinkLabel,
  onManageShares,
  manageSharesLabel,
  isExporting,
  isSharing,
  canShare,
  canLeaveEditor,
  saveNotice,
  workActionsRef,
}: SidebarProps & { canLeaveEditor: () => boolean; saveNotice?: ReactNode; workActionsRef: (element: HTMLDivElement | null) => void }) {
  const { editRequest } = useContext(ElementSelectionContext);
  const [activeMobilePanel, setActiveMobilePanel] = useState<MobilePanel | null>(null);
  const [isMobilePoemEditorOpen, setIsMobilePoemEditorOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  const templateSession = useTemplatePanelSession();
  const showPreview = activeMobilePanel === 'typography' || activeMobilePanel === 'style';
  const isMobileControlsOpen = activeMobilePanel !== null;
  const mobileDialogRef = useRef<HTMLElement>(null);
  const closeMobilePanel = useCallback(() => setActiveMobilePanel(null), []);
  const handlePublishFromMobile = () => {
    closeMobilePanel();
    onPublishLink();
  };
  const handleManageSharesFromMobile = () => {
    closeMobilePanel();
    onManageShares();
  };

  useDialogA11y({ isOpen: isMobileControlsOpen, dialogRef: mobileDialogRef, onClose: closeMobilePanel });

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const handleChange = (event: MediaQueryListEvent) => {
      setIsDesktop(event.matches);
      if (event.matches) {
        setActiveMobilePanel(null);
        setIsMobilePoemEditorOpen(false);
      }
    };

    mediaQuery.addEventListener('change', handleChange);
    setIsDesktop(mediaQuery.matches);
    if (mediaQuery.matches) {
      setActiveMobilePanel(null);
      setIsMobilePoemEditorOpen(false);
    }
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  // The onboarding CTA requests the editor directly on phones without an extra drawer hop.
  const editorOpenRequestId = content.editorOpenRequestId;
  const onEditorOpenRequestHandled = content.onEditorOpenRequestHandled;
  useEffect(() => {
    if (!isDesktop && editorOpenRequestId && editorOpenRequestId > 0) {
      setActiveMobilePanel(null);
      onDesktopViewChange('content');
      setIsMobilePoemEditorOpen(true);
      onEditorOpenRequestHandled?.();
    }
  }, [isDesktop, editorOpenRequestId, onDesktopViewChange, onEditorOpenRequestHandled]);

  useEffect(() => {
    if (editRequest > 0 && !window.matchMedia('(min-width: 1024px)').matches) {
      setIsMobilePoemEditorOpen(false);
      setActiveMobilePanel('elements');
    }
  }, [editRequest]);

  const openMobilePanel = (destination: MobilePanel) => {
    if (destination === 'content') {
      setActiveMobilePanel(null);
      onDesktopViewChange('content');
      setIsMobilePoemEditorOpen(true);
      return;
    }
    setIsMobilePoemEditorOpen(false);
    setActiveMobilePanel(destination);
    if (isPanelGroup(destination)) onDesktopViewChange(destination);
  };

  const chooseFromMore = (destination: MobileDestination) => {
    openMobilePanel(destination);
    // The chosen menu item unmounts; keep focus inside the open drawer.
    window.requestAnimationFrame(() => mobileDialogRef.current?.focus());
  };

  const isDockButtonActive = (panel: MobilePanel) => (
    panel === 'content'
      ? isMobilePoemEditorOpen
      : panel === 'more'
        ? activeMobilePanel === 'more' || (activeMobilePanel !== null && MOBILE_MORE.includes(activeMobilePanel))
        : activeMobilePanel === panel
  );

  const mobileButtonClassName = (isActive: boolean) => (
    `app-nav-item flex min-w-0 min-h-12 flex-1 flex-col items-center justify-center gap-1 px-0.5 py-2 text-[11px] font-medium leading-tight ${isActive ? 'app-nav-item-active' : ''}`
  );

  // Each control panel is defined once here; the desktop rail and the mobile
  // drawer both show one panel at a time, picked from PANEL_GROUPS.
  const renderPanel = (panel: SidebarPanel) => {
    switch (panel) {
      case 'content':
        return <ContentPanel t={t} content={content} />;
      case 'style':
        return <StylePanel t={t} language={language} templates={templates} background={background}
          balance={billing.balance} tab={styleTab} onTabChange={onStyleTabChange} templateSession={templateSession} canLeaveEditor={canLeaveEditor} />;
      case 'canvas':
        return <CanvasSizePanel t={t} canvas={canvas} decorations={decorations} />;
      case 'typography':
        return <TypographyPanel language={language} t={t} typography={typography} content={content} />;
      case 'elements':
        return <DecorationsPanel t={t} decorations={decorations} cardFontFamily={typography.fontFamily} legacySpacing={typography} />;
    }
  };

  const renderGroup = (panel: SidebarPanel) => (
    <div key={panel} className="app-sidebar-scrollbar min-h-0 p-4 sm:p-6 lg:p-0 flex-1 overflow-y-auto overscroll-contain">
      <Suspense fallback={<PanelLoading />}>{renderPanel(panel)}</Suspense>
    </div>
  );

  const moreButton = (destination: MobileDestination) => {
    const { icon: Icon, titleKey } = getMobileItem(destination);
    return (
      <li key={destination}>
        <button type="button" onClick={() => chooseFromMore(destination)}
          className="app-nav-item flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium">
          <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-(--app-accent-600)" />
          <span>{t(titleKey)}</span>
        </button>
      </li>
    );
  };

  const moreMenu = () => (
    <div className="app-sidebar-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-3">
      <section aria-labelledby="more-creation-heading">
        <h4 id="more-creation-heading" className="px-4 text-xs font-semibold text-(--app-accent-700)">{t('navCreationTools')}</h4>
        <ul className="space-y-1.5">{MOBILE_MORE.filter(isPanelGroup).map(moreButton)}</ul>
      </section>
      <section aria-labelledby="more-account-heading" className="border-t border-[rgba(34,48,52,0.08)] pt-3">
        <h4 id="more-account-heading" className="px-4 text-xs font-semibold text-(--app-accent-700)">{t('navWorksAccount')}</h4>
        <ul className="space-y-1.5">
          {APPLICATION_LINKS.map(({ to, icon: Icon, titleKey }) => (
            <li key={to}>
              <EditorRouteLink to={to} canLeaveEditor={canLeaveEditor}
                className="app-nav-item flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium">
                <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-(--app-accent-600)" />
                <span>{t(titleKey)}</span>
              </EditorRouteLink>
            </li>
          ))}
          {moreButton('settings')}
          {([{ to: '/privacy', icon: Shield, label: 'privacyPolicy' }, { to: '/terms', icon: FileText, label: 'termsOfService' }] as const).map(({ to, icon: Icon, label }) => (
            <li key={to}>
              <EditorRouteLink to={to} canLeaveEditor={canLeaveEditor}
                className="app-nav-item flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium">
                <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-(--app-accent-600)" />
                <span>{t(label)}</span>
              </EditorRouteLink>
            </li>
          ))}
          <li>
            <a href={SUPPORT_MAILTO}
              className="app-nav-item flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium">
              <MessageSquare aria-hidden="true" className="h-5 w-5 shrink-0 text-(--app-accent-600)" />
              <span>{t('helpFeedback')}</span>
            </a>
          </li>
        </ul>
      </section>
    </div>
  );

  const settingsPanel = () => (
    <Suspense fallback={<PanelLoading />}>
      <SettingsPanel t={t} language={language} onLanguageChange={onLanguageChange} billing={billing} canLeaveEditor={canLeaveEditor} />
    </Suspense>
  );

  const mobileSections = () => {
    if (activeMobilePanel === 'more') return moreMenu();
    if (activeMobilePanel === 'settings') return settingsPanel();
    if (isPanelGroup(activeMobilePanel)) return renderGroup(activeMobilePanel);

    if (activeMobilePanel === 'work') {
      return (
        <div className="app-sidebar-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <SidebarFooter
            t={t}
            canvasWidth={canvasWidth}
            canvasHeight={canvasHeight}
            exportFormat={exportFormat}
            onExportFormatChange={onExportFormatChange}
            exportScale={exportScale}
            onExportScaleChange={onExportScaleChange}
            onDownload={onDownload}
            onShare={onShare}
            onCopy={onCopy}
            onPublishLink={handlePublishFromMobile}
            publishLinkLabel={publishLinkLabel}
            onManageShares={handleManageSharesFromMobile}
            manageSharesLabel={manageSharesLabel}
            isExporting={isExporting}
            isSharing={isSharing}
            canShare={canShare}
            actionMode={canShare ? 'both' : 'save'}
            title={t('exportAndShare')}
            surface="work"
          />
          <section
            className="work-mobile-section mx-4 mt-2 border-t border-(--app-line) pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:mx-6"
            aria-labelledby="current-work-heading"
          >
            <div className="work-mobile-section-header space-y-0.5">
              <h4 id="current-work-heading" className="flex items-center gap-1.5 text-sm font-semibold text-(--app-ink)">
                <Cloud aria-hidden="true" className="h-4 w-4 text-(--app-brand)" />
                <span>{t('currentWork')}</span>
              </h4>
              <p className="text-xs leading-5 text-(--app-muted)">{t('cloudWorkHint')}</p>
            </div>
            <div ref={workActionsRef} className="work-mobile-actions" />
            <EditorRouteLink to="/library" canLeaveEditor={canLeaveEditor}
              className="work-mobile-library app-icon-button">
              {t('myWorks')}
            </EditorRouteLink>
          </section>
        </div>
      );
    }

    return null;
  };

  const mobileDrawerTitle = () => {
    if (activeMobilePanel === 'work') return t('myWorksShort');
    if (activeMobilePanel === 'more') return t('quickMore');
    if (activeMobilePanel) return t(getMobileItem(activeMobilePanel).titleKey);
    return t('controlsPanelTitle');
  };

  // Layers placed on the artwork, counted on the Elements rail tab.
  const placedDecorationCount = decorations.customTexts.length + decorations.logos.length + decorations.signatures.length;

  return (
    <>
      {saveNotice ? (
        <div className="hidden lg:block fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-xl">{saveNotice}</div>
      ) : null}
      {/* Mobile dock */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-20 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pointer-events-none">
        {!isMobileControlsOpen && saveNotice ? (
          <div className="pointer-events-auto mx-auto mb-2 max-w-md max-h-[40dvh] overflow-y-auto">{saveNotice}</div>
        ) : null}
        <div id="mobile-dock" className="app-dock-surface pointer-events-auto mx-auto grid max-w-md grid-cols-5 items-stretch gap-1 p-2">
          {MOBILE_DOCK.map((destination) => {
            const { icon: Icon, labelKey, titleKey } = getMobileItem(destination);
            const isActive = isDockButtonActive(destination);
            return (
              <button
                key={destination}
                id={destination === 'work' ? 'mobile-work-trigger' : undefined}
                type="button"
                onClick={() => openMobilePanel(destination)}
                aria-label={destination === 'work' ? t(labelKey) : getPanelAccessibleName(t, labelKey, titleKey)}
                className={mobileButtonClassName(isActive)}
                aria-haspopup="dialog"
                aria-expanded={isActive}
                aria-controls={destination === 'content' ? undefined : 'mobile-controls-drawer'}
              >
                <Icon aria-hidden="true" className="h-4 w-4" />
                <span className="max-w-full break-words text-center">{t(labelKey)}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setIsMobilePoemEditorOpen(false);
              setActiveMobilePanel('more');
            }}
            className={mobileButtonClassName(isDockButtonActive('more'))}
            aria-haspopup="dialog"
            aria-expanded={isDockButtonActive('more')}
            aria-controls="mobile-controls-drawer"
          >
            <Ellipsis aria-hidden="true" className="h-4 w-4" />
            <span className="max-w-full break-words text-center">{t('quickMore')}</span>
          </button>
        </div>
      </div>

      {/* Mobile drawer */}
      <AnimatePresence>
        {isMobileControlsOpen && !isDesktop ? (
          <>
            <motion.button
              type="button"
              className="app-scrim lg:hidden fixed inset-0 z-30"
              onClick={closeMobilePanel}
              initial={{ opacity: 0 }}
              animate={{ opacity: showPreview ? 0.12 : 1 }}
              exit={{ opacity: 0 }}
              aria-label={t('closeControls')}
            />

            <motion.aside
              ref={mobileDialogRef}
              id="mobile-controls-drawer"
              data-show-preview={showPreview || undefined}
              className={`app-drawer lg:hidden fixed inset-x-0 bottom-0 z-40 overflow-hidden flex flex-col ${
                showPreview ? 'max-h-[50dvh]' : 'max-h-[85dvh]'
              }`}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 350, damping: 35 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="mobile-controls-title"
              tabIndex={-1}
            >
              <div className="app-surface-header px-5 pt-2 pb-1 sticky top-0 z-10">
                <div className="mobile-drawer-handle" />
                <div className="flex items-center justify-between gap-4 mb-2">
                  <h3 id="mobile-controls-title" className="text-sm font-bold text-(--app-accent-900)">
                    {mobileDrawerTitle()}
                  </h3>
                  <div className="flex items-center">
                    <button
                      type="button"
                      onClick={closeMobilePanel}
                      className="app-icon-button inline-flex h-10 w-10 items-center justify-center bg-(--app-accent-50) text-(--app-accent-700)"
                      aria-label={t('closeControls')}
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                </div>
              </div>

              {saveNotice ? (
                <div className="shrink-0 max-h-[30dvh] overflow-y-auto px-4 pt-2 pb-1">{saveNotice}</div>
              ) : null}
              {activeMobilePanel === 'settings' ? <SidebarHeader t={t} balance={billing.balance} /> : null}
              {!isDesktop ? mobileSections() : null}
            </motion.aside>
          </>
        ) : null}
      </AnimatePresence>

      {!isDesktop && isMobilePoemEditorOpen ? (
        <Suspense fallback={null}>
          <PoemEditorModal
            isOpen={isMobilePoemEditorOpen}
            onClose={() => setIsMobilePoemEditorOpen(false)}
            t={t}
            content={content}
          />
        </Suspense>
      ) : null}

      {/* Desktop sidebar: an opaque column holding the navigation rail and the active panel, flat against the page */}
      <aside className="app-sidebar-surface hidden lg:flex lg:order-1 lg:h-screen shrink-0 z-10 flex-row">
        <div className="app-rail-surface flex w-[72px] shrink-0 flex-col overflow-y-auto">
          <RailBrand t={t} />
          <SidebarRail
            t={t}
            activeView={desktopView}
            onViewChange={onDesktopViewChange}
            panelId={DESKTOP_PANEL_ID}
            badges={{ elements: placedDecorationCount }}
          />
          <RailApplicationLinks t={t} canLeaveEditor={canLeaveEditor} activeView={desktopView} onViewChange={onDesktopViewChange} panelId={DESKTOP_PANEL_ID} />
        </div>
        <div className="flex min-w-0 flex-col lg:w-[320px] xl:w-[360px]">
          <div
            id={DESKTOP_PANEL_ID}
            role={desktopView === 'settings' ? 'region' : 'tabpanel'}
            aria-labelledby={getRailTabId(desktopView)}
            className="flex min-h-0 flex-1 flex-col"
          >
            {isDesktop ? (desktopView === 'settings' ? settingsPanel() : renderGroup(desktopView)) : null}
          </div>
        </div>
      </aside>
    </>
  );
}
