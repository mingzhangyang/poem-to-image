import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { EditorRouteLink } from './EditorRouteLink';
import type { DesktopSidebarView, TranslateFn } from '../../types';
import { Logo } from '../logo';
import { APPLICATION_LINKS, PANEL_GROUP_ORDER, PANEL_GROUPS, SETTINGS_ITEM, getPanelAccessibleName, type NavigationItem } from './panelGroups';

interface RailItem extends NavigationItem {
  view: DesktopSidebarView;
}

const RAIL_GROUP_ITEMS: readonly RailItem[] = PANEL_GROUP_ORDER.map((view) => ({ view, ...PANEL_GROUPS[view] }));
const RAIL_VIEWS: readonly DesktopSidebarView[] = RAIL_GROUP_ITEMS.map((item) => item.view);

export const getRailTabId = (view: DesktopSidebarView) => `sidebar-rail-tab-${view}`;
/** Id of a tab's visible label, which names the tab panel without the badge. */
export const getRailLabelId = (view: DesktopSidebarView) => `sidebar-rail-label-${view}`;

interface SidebarRailProps {
  t: TranslateFn;
  activeView: DesktopSidebarView;
  onViewChange: (view: DesktopSidebarView) => void;
  /** Id of the tab panel the rail controls. */
  panelId: string;
  /** Optional counts shown as a small badge on a rail item. */
  badges?: Partial<Record<DesktopSidebarView, number>>;
}

/**
 * Vertical creation tab list with visible labels and full-title tooltips.
 * Application links and Settings sit outside the tab list; focus
 * follows the roving tab index and arrow keys move and activate in one step.
 */
export function SidebarRail({ t, activeView, onViewChange, panelId, badges }: SidebarRailProps) {
  const tabRefs = useRef(new Map<DesktopSidebarView, HTMLButtonElement>());

  const activate = (view: DesktopSidebarView) => {
    onViewChange(view);
    const button = tabRefs.current.get(view);
    button?.focus();
    button?.scrollIntoView({ block: 'nearest' });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, view: DesktopSidebarView) => {
    const index = RAIL_VIEWS.indexOf(view);
    const last = RAIL_VIEWS.length - 1;
    const target = {
      ArrowDown: index === last ? 0 : index + 1,
      ArrowUp: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    activate(RAIL_VIEWS[target]!);
  };

  const renderItem = ({ view, icon: Icon, labelKey, titleKey }: RailItem, placement = '') => {
    const selected = activeView === view;
    const badge = badges?.[view] ?? 0;
    return (
      <button
        key={view}
        ref={(node) => {
          if (node) tabRefs.current.set(view, node);
          else tabRefs.current.delete(view);
        }}
        type="button"
        role="tab"
        id={getRailTabId(view)}
        aria-selected={selected}
        aria-label={getPanelAccessibleName(t, labelKey, titleKey)}
        aria-controls={panelId}
        tabIndex={selected || (activeView === 'settings' && view === 'content') ? 0 : -1}
        onClick={() => onViewChange(view)}
        onKeyDown={(event) => handleKeyDown(event, view)}
        className={`${placement} group relative mx-auto flex min-h-12 w-full shrink-0 flex-col items-center justify-center gap-0.5 rounded-2xl px-0.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-(--app-accent-500) ${
          selected
            ? 'bg-(--app-accent-700) text-white shadow-[0_10px_22px_var(--app-accent-shadow)]'
            : 'text-(--app-accent-600) hover:bg-[rgba(237,244,243,0.8)]'
        }`}
      >
        <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
        {badge > 0 ? (
          <span
            aria-hidden="true"
            className={`absolute right-0.5 top-0.5 min-w-4 rounded-full px-1 text-center text-[10px] font-semibold leading-4 ${
              selected ? 'bg-white text-(--app-accent-700)' : 'bg-(--app-accent-600) text-white'
            }`}
          >
            {badge > 99 ? '99+' : badge}
          </span>
        ) : null}
        <span id={getRailLabelId(view)} className="max-w-full [overflow-wrap:anywhere] text-center text-[11px] font-medium leading-tight">{t(labelKey)}</span>
        <RailTooltip>{t(titleKey)}</RailTooltip>
      </button>
    );
  };

  return (
    <div
      role="tablist"
      aria-orientation="vertical"
      aria-label={t('controlsNavigation')}
      className="flex min-h-fit w-full flex-1 flex-col gap-1.5 px-1 pt-2 pb-2"
    >
      <div className="my-auto flex shrink-0 flex-col gap-1.5">
        {RAIL_GROUP_ITEMS.map((item) => renderItem(item))}
      </div>
    </div>
  );
}

/**
 * Hover and keyboard-focus full title for a rail item. It repeats the
 * item's accessible name, so it is hidden from assistive technology.
 */
function RailTooltip({ children }: { children: string }) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    const anchor = anchorRef.current?.parentElement;
    if (!anchor) return;
    const update = () => {
      const rect = anchor.getBoundingClientRect();
      const rail = anchor.closest('aside');
      const bounds = rail?.getBoundingClientRect();
      const visibleTop = Math.max(rect.top, bounds?.top ?? 0, 0);
      const visibleBottom = Math.min(rect.bottom, bounds?.bottom ?? window.innerHeight, window.innerHeight);
      const visible = rect.width > 0 && visibleBottom > visibleTop;
      setPosition(visible && (anchor.matches(':hover') || anchor.matches(':focus-visible'))
        ? { left: rect.right + 12, top: (visibleTop + visibleBottom) / 2 }
        : null);
    };
    const events = ['mouseenter', 'mouseleave', 'focus', 'blur', 'keydown'] as const;
    for (const event of events) anchor.addEventListener(event, update);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    update();
    return () => {
      for (const event of events) anchor.removeEventListener(event, update);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, []);

  // The portal escapes rail clipping; measure it before paint and keep its
  // entire box inside the viewport, even when only a sliver of the tab is visible.
  useLayoutEffect(() => {
    const tooltip = tooltipRef.current;
    if (!position || !tooltip) return;
    const clamp = () => {
      const { width, height } = tooltip.getBoundingClientRect();
      tooltip.style.left = `${Math.max(0, Math.min(position.left, window.innerWidth - width))}px`;
      tooltip.style.top = `${Math.max(0, Math.min(position.top - height / 2, window.innerHeight - height))}px`;
    };
    clamp();
    const observer = new ResizeObserver(clamp);
    observer.observe(tooltip);
    return () => observer.disconnect();
  }, [position, children]);

  return (
    <>
      <span ref={anchorRef} hidden />
      {position && createPortal(
        <span
          ref={tooltipRef}
          aria-hidden="true"
          data-rail-tooltip=""
          className="pointer-events-none fixed z-30 whitespace-nowrap rounded-lg bg-[rgba(24,36,40,0.92)] px-2.5 py-1.5 text-xs font-medium text-white shadow-lg"
          style={position}
        >
          {children}
        </span>,
        document.body,
      )}
    </>
  );
}

/** Application routes are outside the tab list and have visible short labels. */
export function RailApplicationLinks({ t, canLeaveEditor, activeView, onViewChange, panelId }: Pick<SidebarRailProps, 't' | 'activeView' | 'onViewChange' | 'panelId'> & { canLeaveEditor: () => boolean }) {
  const SettingsIcon = SETTINGS_ITEM.icon;
  const selected = activeView === 'settings';
  return (
    <div className="flex shrink-0 flex-col items-center gap-1 border-t border-[rgba(34,48,52,0.06)] px-1 pt-2 pb-4">
      {APPLICATION_LINKS.map(({ to, icon: Icon, labelKey, titleKey }) => (
        <EditorRouteLink
          key={to}
          to={to}
          canLeaveEditor={canLeaveEditor}
          aria-label={t(titleKey)}
          className="group relative flex min-h-12 w-full flex-col items-center justify-center gap-0.5 rounded-2xl px-0.5 py-1 text-(--app-accent-800) transition-colors hover:bg-[rgba(237,244,243,0.8)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-(--app-accent-500)"
        >
          <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-(--app-accent-600)" />
          <span className="max-w-full [overflow-wrap:anywhere] text-center text-[11px] font-medium leading-tight">{t(labelKey)}</span>
          <RailTooltip>{t(titleKey)}</RailTooltip>
        </EditorRouteLink>
      ))}
      <button type="button" id={getRailTabId('settings')} aria-controls={panelId} aria-pressed={selected}
        onClick={() => onViewChange('settings')}
        className={`group relative flex min-h-12 w-full flex-col items-center justify-center gap-0.5 rounded-2xl px-0.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-(--app-accent-500) ${selected ? 'bg-(--app-accent-700) text-white shadow-[0_10px_22px_var(--app-accent-shadow)]' : 'text-(--app-accent-800) hover:bg-[rgba(237,244,243,0.8)]'}`}>
        <SettingsIcon aria-hidden="true" className="h-5 w-5 shrink-0" />
        <span className="max-w-full [overflow-wrap:anywhere] text-center text-[11px] font-medium leading-tight">{t(SETTINGS_ITEM.labelKey)}</span>
        <RailTooltip>{t(SETTINGS_ITEM.titleKey)}</RailTooltip>
      </button>
    </div>
  );
}

/**
 * App mark at the top of the desktop rail. It sits outside the tab list so
 * arrow-key navigation skips it, and it carries the page's heading: the
 * wordmark is screen-reader text because the rail is too narrow to show it.
 */
export function RailBrand({ t }: { t: TranslateFn }) {
  return (
    <h1 className="flex shrink-0 justify-center pt-4 pb-2" title={t('appTitle')}>
      <span aria-hidden="true">
        <Logo className="h-9 w-9" />
      </span>
      <span className="sr-only">{t('appTitle')}</span>
    </h1>
  );
}
