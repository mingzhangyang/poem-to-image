import { Download, FileText, FolderOpen, Frame, Images, Palette, Settings, Shapes, Type, type LucideIcon } from 'lucide-react';
import type { TranslationKey } from '../../translations';
import type { SidebarPanel, TranslateFn } from '../../types';

export interface NavigationItem {
  icon: LucideIcon;
  /** Short visible label for compact navigation. */
  labelKey: TranslationKey;
  /** Full title: the panel heading, the mobile drawer title and the desktop rail tooltip. */
  titleKey: TranslationKey;
}

/** Keep the visible label first for voice control, retaining the full title. */
export function getPanelAccessibleName(t: TranslateFn, labelKey: TranslationKey, titleKey: TranslationKey): string {
  const label = t(labelKey);
  const title = t(titleKey);
  return title.startsWith(label) ? title : `${label} (${title})`;
}

/**
 * Control panels, one per desktop rail tab and mobile destination. The
 * desktop rail and the mobile dock and More menu are all built from this
 * definition; Sidebar.tsx maps each id to its panel component.
 */
export const PANEL_GROUPS: Record<SidebarPanel, NavigationItem> = {
  content: { icon: FileText, labelKey: 'content', titleKey: 'content' },
  style: { icon: Palette, labelKey: 'navStyle', titleKey: 'navStyle' },
  typography: { icon: Type, labelKey: 'navTypographyShort', titleKey: 'typography' },
  canvas: { icon: Frame, labelKey: 'navCanvas', titleKey: 'navCanvas' },
  elements: { icon: Shapes, labelKey: 'navElements', titleKey: 'navElements' },
};

/** Panel order on the desktop rail and in the mobile destination list. */
export const PANEL_GROUP_ORDER: readonly SidebarPanel[] = [
  'content', 'style', 'typography', 'canvas', 'elements',
];

/** Panel shown on a first visit. */
export const DEFAULT_PANEL_GROUP: SidebarPanel = 'content';

/** App-level destinations leave the editor and must remain links, not panel tabs. */
export interface ApplicationLink extends NavigationItem {
  to: '/library' | '/gallery';
}
export const APPLICATION_LINKS: readonly ApplicationLink[] = [
  { to: '/library', icon: FolderOpen, labelKey: 'myWorksShort', titleKey: 'myWorks' },
  { to: '/gallery', icon: Images, labelKey: 'publicGalleryShort', titleKey: 'publicGallery' },
];

export const SETTINGS_ITEM: NavigationItem = { icon: Settings, labelKey: 'settings', titleKey: 'settings' };
export const EXPORT_ITEM: NavigationItem = { icon: Download, labelKey: 'quickExport', titleKey: 'exportAndShare' };

export function isPanelGroup(value: unknown): value is SidebarPanel {
  return typeof value === 'string' && Object.hasOwn(PANEL_GROUPS, value);
}
