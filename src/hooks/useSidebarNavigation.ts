import { useCallback, useEffect, useState } from 'react';
import { readSidebarPreferences, writeSidebarPreferences, type SidebarPreferences } from './sidebarPreferences';
import type { DesktopSidebarView, SidebarPanel, StyleTab } from '../types';

export { SIDEBAR_GROUP_STORAGE_KEY, STYLE_TAB_STORAGE_KEY } from './sidebarPreferences';

function initialPreferences(): SidebarPreferences {
  try {
    return readSidebarPreferences(window.localStorage);
  } catch {
    return { panel: 'content', styleTab: 'templates' };
  }
}

/** Settings is transient. Automatic reveals never open a mobile drawer. */
export function useSidebarNavigation() {
  const [state, setState] = useState(() => {
    const preferences = initialPreferences();
    return { ...preferences, desktopView: preferences.panel as DesktopSidebarView };
  });

  useEffect(() => {
    try {
      writeSidebarPreferences(window.localStorage, state);
    } catch {
      // Access to localStorage itself may throw.
    }
  }, [state.panel, state.styleTab]);

  const setDesktopView = useCallback((view: DesktopSidebarView) => {
    setState((current) => ({
      ...current,
      desktopView: view,
      panel: view === 'settings' ? current.panel : view,
    }));
  }, []);

  const setStyleTab = useCallback((styleTab: StyleTab) => {
    setState((current) => current.styleTab === styleTab ? current : { ...current, styleTab });
  }, []);

  const showPanel = useCallback((panel: SidebarPanel, styleTab?: StyleTab) => {
    setState((current) => ({
      ...current,
      desktopView: panel,
      panel,
      styleTab: panel === 'style' && styleTab ? styleTab : current.styleTab,
    }));
  }, []);

  return { desktopView: state.desktopView, setDesktopView, showPanel, styleTab: state.styleTab, setStyleTab };
}

export type ShowPanel = ReturnType<typeof useSidebarNavigation>['showPanel'];
