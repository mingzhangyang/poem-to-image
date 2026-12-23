import type { Page } from '@playwright/test';

/** The desktop layout (navigation rail) starts at Tailwind's `lg` breakpoint. */
export function isDesktopLayout(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) >= 1024;
}

/** Reveal the shared work controls when they live in the mobile drawer. */
export async function openWork(page: Page): Promise<void> {
  if (isDesktopLayout(page)) {
    await page.locator('.work-action-save').waitFor({ state: 'attached', timeout: 15_000 });
    return;
  }
  const drawer = page.locator('#mobile-controls-drawer');
  if (await drawer.isVisible()) {
    if (await drawer.getByRole('heading', { name: 'Works', exact: true }).isVisible()) return;
    await drawer.getByRole('button', { name: 'Close controls' }).click();
  }
  await page.locator('#mobile-dock').getByRole('button', { name: 'Works', exact: true }).click();
}

/**
 * Opens a control panel (or Settings) by its navigation label: the desktop
 * rail tab, or on mobile the dock button or the item in the More menu. On
 * mobile the drawer must be closed, unless it already shows a docked panel.
 */
export async function openPanel(page: Page, label: string): Promise<void> {
  const sub = ({ Templates: 'Built-in backgrounds', Background: 'Custom background', '模版': '内置背景', '模板': '内置背景', '背景': '自定义背景' } as Record<string, string>)[label] ?? null;
  const aliases: Record<string, string> = { Typography: 'Layout (Typography)', Layout: 'Layout (Typography)', Templates: 'Style', Background: 'Style', Size: 'Canvas', Decor: 'Elements', '装饰': '元素', '裝飾': '元素', '模版': '风格', '模板': '风格', '背景': '风格', '尺寸': '画布' };
  label = aliases[label] ?? label;
  if (isDesktopLayout(page)) {
    await page.getByRole(['Settings', '设置', '設定', '설정', 'Ajustes', 'Paramètres', 'Einstellungen'].includes(label) ? 'button' : 'tab', { name: label, exact: true }).click();
    if (sub) await page.getByRole('tab', { name: sub, exact: true }).click();
    return;
  }
  const dock = page.locator('#mobile-dock');
  const docked = dock.getByRole('button', { name: label, exact: true });
  // The editor mounts after the draft loads and shows English labels until a
  // locale has loaded, so give a docked label a moment to appear.
  await docked.waitFor({ timeout: 3_000 }).catch(() => {});
  if (await docked.count() > 0) {
    // Already open in the drawer: the dock button controls it.
    if (await docked.getAttribute('aria-expanded') !== 'true') await docked.click();
    if (sub) await page.getByRole('tab', { name: sub, exact: true }).click();
    return;
  }
  await dock.getByRole('button').last().click();
  await page.locator('#mobile-controls-drawer').getByRole('button', { name: label, exact: true }).click();
}

/** Opens the full-screen Poem Editor: directly from the Content dock button on mobile, or via Open Editor on desktop. */
export async function openPoemEditor(page: Page): Promise<void> {
  if (isDesktopLayout(page)) {
    await openPanel(page, 'Content');
    await page.getByRole('button', { name: /Open Editor/ }).click();
    return;
  }
  const drawer = page.locator('#mobile-controls-drawer');
  if (await drawer.isVisible()) {
    await drawer.getByRole('button', { name: 'Close controls' }).click();
    await drawer.waitFor({ state: 'hidden' });
  }
  await page.locator('#mobile-dock').getByRole('button', { name: 'Content', exact: true }).click();
}

/** The summary line under a panel's heading. */
export function panelSummary(page: Page, title: string) {
  return page.getByRole('region', { name: title, exact: true }).locator('[data-section-summary]');
}
