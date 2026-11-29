import type { SidebarPanel, StyleTab } from '../types';

export const SIDEBAR_GROUP_STORAGE_KEY = 'poem-to-image.sidebar-group';
export const STYLE_TAB_STORAGE_KEY = 'poem-to-image.style-tab';

export interface SidebarPreferences {
  panel: SidebarPanel;
  styleTab: StyleTab;
}

export function readSidebarPreferences(storage: Pick<Storage, 'getItem'>): SidebarPreferences {
  try {
    const panel = storage.getItem(SIDEBAR_GROUP_STORAGE_KEY);
    const savedTab = storage.getItem(STYLE_TAB_STORAGE_KEY);
    const styleTab: StyleTab = savedTab === 'background' ? 'background' : 'templates';
    switch (panel) {
      case 'templates': return { panel: 'style', styleTab: 'templates' };
      case 'background': return { panel: 'style', styleTab: 'background' };
      case 'canvasSize': return { panel: 'canvas', styleTab };
      case 'decorations': return { panel: 'elements', styleTab };
      case 'content':
      case 'style':
      case 'typography':
      case 'canvas':
      case 'elements': return { panel, styleTab };
      default: return { panel: 'content', styleTab };
    }
  } catch {
    return { panel: 'content', styleTab: 'templates' };
  }
}

export function writeSidebarPreferences(storage: Pick<Storage, 'setItem'>, preferences: SidebarPreferences) {
  try {
    // Write the tab before replacing a legacy panel ID.
    storage.setItem(STYLE_TAB_STORAGE_KEY, preferences.styleTab);
    storage.setItem(SIDEBAR_GROUP_STORAGE_KEY, preferences.panel);
  } catch {
    // Navigation remains usable when storage is unavailable.
  }
}
