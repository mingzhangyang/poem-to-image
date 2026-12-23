import { expect, test, type Page } from '@playwright/test';
import { openPanel, panelSummary } from './helpers/sidebarNavigation';

const SIDEBAR_GROUP_KEY = 'poem-to-image.sidebar-group';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/billing/packages', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ packages: [] }) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.language', 'en');
  });
});

async function dismissOnboarding(page: Page) {
  await page.addInitScript(() => localStorage.setItem('poem-to-image.onboarding-dismissed', 'true'));
}

const rail = (page: Page) => page.getByRole('tablist', { name: 'Control panels' });
const tab = (page: Page, name: string) => name === 'Settings' ? page.getByRole('button', { name, exact: true }) : rail(page).getByRole('tab', { name, exact: true });
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

test.describe('desktop navigation rail', () => {
  test.skip(({ isMobile }) => isMobile, 'The rail is the desktop layout');
  test.use({ viewport: { width: 1440, height: 900 } });

  test('rail tabs show one panel at a time and label the tab panel', async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    await expect(rail(page)).toHaveAttribute('aria-orientation', 'vertical');
    await expect(rail(page).getByRole('tab').locator('[id^="sidebar-rail-label-"]')).toHaveText(
      ['Content', 'Style', 'Layout', 'Canvas', 'Elements'],
    );
    // Content is the first-visit default.
    await expect(tab(page, 'Content')).toHaveAttribute('aria-selected', 'true');
    await expect(region(page, 'Content')).toBeVisible();

    const panels = [
      ['Style', 'Built-in backgrounds'],
      ['Canvas', 'Canvas Size'],
      ['Layout (Typography)', 'Typography'],
      ['Elements', 'Decorations & Elements'],
    ] as const;
    for (const [label, title] of panels) {
      await tab(page, label).click();
      await expect(tab(page, label)).toHaveAttribute('aria-selected', 'true');
      await expect(tab(page, label)).toHaveAttribute('aria-controls', 'desktop-controls-panel');
      await expect(page.getByRole('tabpanel', { name: label, exact: true })).toBeVisible();
      await expect(region(page, title)).toBeVisible();
      await expect(region(page, title)).toHaveCount(1);
    }

    await tab(page, 'Settings').click();
    await expect(page.locator('#desktop-controls-panel').getByText('Language', { exact: true })).toBeVisible();
    await expect(region(page, 'Decorations & Elements')).toHaveCount(0);
  });

  test('the app mark heads the rail, outside the tab list, and the panel column has no brand header', async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const brand = page.getByRole('heading', { level: 1, name: 'InkPoem' });
    await expect(brand).toBeVisible();
    await expect(rail(page).getByRole('heading')).toHaveCount(0);
    const brandBox = await brand.boundingBox();
    const firstTabBox = await tab(page, 'Style').boundingBox();
    expect(brandBox!.x + brandBox!.width).toBeLessThanOrEqual(72);
    expect(brandBox!.y + brandBox!.height).toBeLessThanOrEqual(firstTabBox!.y);
    // The subtitle and wordmark header no longer sit above the active panel.
    await expect(page.getByText('Poetic moods', { exact: false })).toBeHidden();
  });

  test('rail tabs show visible labels, with the full title as a hover and focus tooltip', async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const railBox = (await rail(page).boundingBox())!;
    expect(railBox.width).toBeLessThanOrEqual(72);
    // Labels take visible space.
    const labelSizes = await rail(page).locator('[id^="sidebar-rail-label-"]').evaluateAll(
      (labels) => labels.map((label) => label.getBoundingClientRect().width),
    );
    expect(labelSizes).toHaveLength(5);
    for (const width of labelSizes) expect(width).toBeGreaterThan(1);

    const sizeTooltip = page.locator('[data-rail-tooltip]').filter({ hasText: 'Canvas' });
    await expect(sizeTooltip).toBeHidden();
    await tab(page, 'Canvas').hover();
    await expect(sizeTooltip).toBeVisible();
    await expect(sizeTooltip).toHaveText('Canvas');
    // The tooltip sits beside the rail and paints above the panel column.
    const tooltipBox = (await sizeTooltip.boundingBox())!;
    expect(tooltipBox.x).toBeGreaterThan(railBox.x + railBox.width);
    // elementFromPoint skips pointer-events: none, so hit-test the tooltip for this check only.
    const onTop = await sizeTooltip.evaluate((node, [x, y]) => {
      (node as HTMLElement).style.pointerEvents = 'auto';
      const hit = node.contains(document.elementFromPoint(x!, y!));
      (node as HTMLElement).style.pointerEvents = '';
      return hit;
    },
      [tooltipBox.x + tooltipBox.width - 4, tooltipBox.y + tooltipBox.height / 2]);
    expect(onTop).toBe(true);

    await page.mouse.move(800, 400);
    await tab(page, 'Content').focus();
    await page.keyboard.press('ArrowDown');
    await expect(tab(page, 'Style')).toBeFocused();
    await expect(page.locator('[data-rail-tooltip]').filter({ hasText: 'Style' })).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 480 });
    await tab(page, 'Canvas').hover();
    await expect(sizeTooltip).toBeVisible();
    await expect.poll(() => sizeTooltip.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      (node as HTMLElement).style.pointerEvents = 'auto';
      const hit = node.contains(document.elementFromPoint(rect.right - 4, rect.top + rect.height / 2));
      (node as HTMLElement).style.pointerEvents = '';
      return hit;
    })).toBe(true);
  });

  test('tooltips stay in the viewport when rail tabs are partially scrolled', async ({ page }) => {
    await dismissOnboarding(page);
    await page.setViewportSize({ width: 1280, height: 260 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(rail(page)).toBeVisible();

    for (const [name, title, edge] of [
      ['Content', 'Content', 'top'],
      ['Elements', 'Elements', 'bottom'],
    ] as const) {
      await page.mouse.move(800, 100);
      // Scroll manually: locator.hover() would scroll the whole tab into view.
      const point = await tab(page, name).evaluate((node, edge) => {
        const scroller = node.closest('[role="tablist"]')!.parentElement!;
        const bounds = scroller.getBoundingClientRect();
        const before = node.getBoundingClientRect();
        const top = Math.max(0, bounds.top);
        const bottom = Math.min(window.innerHeight, bounds.bottom);
        // Use a reachable scroll offset; the first/last tabs may be too close
        // to the scroll boundary after the rail was shortened to five items.
        scroller.scrollTop += edge === 'top' ? before.bottom - top - 4 : before.top - bottom + 4;
        const rect = node.getBoundingClientRect();
        const visibleTop = Math.max(top, rect.top);
        const visibleBottom = Math.min(bottom, rect.bottom);
        const x = rect.left + rect.width / 2;
        const y = (visibleTop + visibleBottom) / 2;
        return { x, y, visibleHeight: visibleBottom - visibleTop, fullHeight: rect.height, hit: node.contains(document.elementFromPoint(x, y)) };
      }, edge);
      expect(point.visibleHeight).toBeGreaterThan(0);
      expect(point.visibleHeight).toBeLessThan(point.fullHeight);
      expect(point.hit).toBe(true);
      await page.mouse.move(point.x, point.y);
      const tooltip = page.locator('[data-rail-tooltip]').filter({ hasText: title });
      await expect(tooltip).toBeVisible();
      await expect.poll(() => tooltip.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        const inside = rect.top >= 0 && rect.bottom <= window.innerHeight &&
          rect.left >= 0 && rect.right <= window.innerWidth;
        (node as HTMLElement).style.pointerEvents = 'auto';
        const hit = node.contains(document.elementFromPoint(rect.right - 4, rect.top + rect.height / 2));
        (node as HTMLElement).style.pointerEvents = '';
        return inside && hit;
      })).toBe(true);
    }
  });

  test('the rail links to the library and public gallery outside the tab list', async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const works = page.getByRole('link', { name: 'My Works', exact: true });
    const gallery = page.getByRole('link', { name: 'Public gallery', exact: true }).first();
    await expect(works).toBeVisible();
    await expect(works).toHaveAttribute('href', '/library');
    await expect(gallery).toBeVisible();
    await expect(rail(page).getByRole('link')).toHaveCount(0);
    const feedback = page.getByRole('link', { name: 'Contact', exact: true });
    await expect(feedback).toBeVisible();
    await expect(feedback).toHaveAttribute('href', 'mailto:contact@inkpoem.com');
    await feedback.focus();
    await expect(feedback).toBeFocused();
    const galleryBox = (await gallery.boundingBox())!;
    const settingsBox = (await tab(page, 'Settings').boundingBox())!;
    expect(galleryBox.x + galleryBox.width).toBeLessThanOrEqual(72);
    expect(galleryBox.y).toBeLessThan(settingsBox.y);
    await works.focus();
    await expect(works).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/library$/);
    await page.goBack();
    await expect(works).toBeVisible();

    await tab(page, 'Settings').click();
    await expect(page.locator('#desktop-controls-panel').getByRole('link', { name: 'Public gallery', exact: true })).toHaveCount(0);
    await gallery.click();
    await expect(page).toHaveURL(/\/gallery$/);
  });

  test('the desktop panel fills an opaque column flat and pins its heading while scrolling', async ({ page }) => {
    await dismissOnboarding(page);
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await tab(page, 'Layout (Typography)').click();

    const section = page.locator('#desktop-controls-panel > div > section');
    const look = await section.evaluate((node) => {
      const style = getComputedStyle(node);
      const aside = node.closest('aside')!;
      return { radius: style.borderTopLeftRadius, shadow: style.boxShadow, asideBg: getComputedStyle(aside).backgroundColor };
    });
    expect(look.radius).toBe('0px');
    // Tailwind composes shadow-none from transparent layers, so check that none is visible.
    const visibleShadows = look.shadow.split(/,(?![^(]*\))/).filter((layer) => layer.trim() !== 'none' && !layer.includes('rgba(0, 0, 0, 0)'));
    expect(visibleShadows).toEqual([]);
    expect(look.asideBg).toBe('rgb(255, 253, 248)');

    const heading = region(page, 'Typography').getByRole('heading', { level: 2 });
    const before = (await heading.boundingBox())!.y;
    await page.locator('#desktop-controls-panel > div').evaluate((node) => { node.scrollTop = node.scrollHeight; });
    await expect.poll(async () => (await heading.boundingBox())!.y).toBeCloseTo(before, 0);
  });

  test('the Content panel edits the poem in place and the full editor focuses on text', async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await tab(page, 'Content').click();
    const panel = page.getByRole('tabpanel', { name: 'Content', exact: true });

    await panel.getByRole('textbox', { name: 'Title', exact: true }).fill('Inline Panel Title');
    await panel.getByRole('textbox', { name: 'Body', exact: true }).fill('First inline line\nSecond inline line');
    await expect(page.locator('div[aria-label="Body"]')).toContainText('Second inline line');
    await expect(page.getByText('Inline Panel Title').first()).toBeVisible();

    // The full editor shows the same text, and the panel fields are inert behind it.
    await panel.getByRole('button', { name: /Open Editor/ }).click();
    const editor = page.getByRole('dialog');
    await expect(editor.getByPlaceholder('Title')).toHaveValue('Inline Panel Title');
    await expect(editor.getByRole('slider')).toHaveCount(0);
    await expect(page.locator('[data-content-inline-fields]')).toHaveAttribute('inert', '');
    await editor.getByPlaceholder('Title').fill('Edited In Editor');
    await page.keyboard.press('Escape');
    await expect(editor).toHaveCount(0);
    await expect(panel.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Edited In Editor');
    await expect(page.locator('[data-content-inline-fields]')).not.toHaveAttribute('inert', '');
  });

  test('the Content panel offers a recognized poem only when applying it would change something', async ({ page }) => {
    await dismissOnboarding(page);
    await page.addInitScript(() => localStorage.setItem('poem-to-image.language', 'zh-CN'));
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const fields = page.locator('[data-content-inline-fields]');
    const author = fields.getByRole('textbox', { name: '作者', exact: true });
    const apply = fields.getByRole('button', { name: '一键套用' });

    // The default 静夜思 writes "唐·李白", which already covers author 李白 and era 唐.
    await expect(author).toHaveValue('唐·李白');
    await fields.getByRole('textbox', { name: '正文', exact: true }).press('End');
    await page.waitForTimeout(600);
    await expect(apply).toHaveCount(0);

    await author.fill('');
    await expect(apply).toBeVisible();
    await apply.click();
    await expect(author).toHaveValue('李白');
    await expect(apply).toHaveCount(0);
  });

  test('arrow keys, Home and End move focus and select tabs with a roving tab index', async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const content = tab(page, 'Content');
    await expect(content).toHaveAttribute('tabindex', '0');
    await expect(tab(page, 'Style')).toHaveAttribute('tabindex', '-1');
    await content.focus();

    await page.keyboard.press('ArrowDown');
    await expect(tab(page, 'Style')).toBeFocused();
    await expect(tab(page, 'Style')).toHaveAttribute('aria-selected', 'true');
    await expect(content).toHaveAttribute('tabindex', '-1');
    await page.keyboard.press('End');
    await expect(tab(page, 'Elements')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(content).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(tab(page, 'Elements')).toBeFocused();
    await page.keyboard.press('Home');
    await expect(content).toBeFocused();
  });

  test('the last panel survives a reload; Settings does not', async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await openPanel(page, 'Background');
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), SIDEBAR_GROUP_KEY)).toBe('style');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(tab(page, 'Style')).toHaveAttribute('aria-selected', 'true');
    await expect(region(page, 'Background')).toBeVisible();

    await openPanel(page, 'Settings');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(tab(page, 'Style')).toHaveAttribute('aria-selected', 'true');
  });

  test('an unreadable stored panel falls back to Content', async ({ page }) => {
    await dismissOnboarding(page);
    await page.addInitScript((key) => localStorage.setItem(key, 'unknown-panel'), SIDEBAR_GROUP_KEY);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(tab(page, 'Content')).toHaveAttribute('aria-selected', 'true');
  });

  test('starting from onboarding shows Content even when another panel was remembered', async ({ page }) => {
    await page.addInitScript((key) => localStorage.setItem(key, 'background'), SIDEBAR_GROUP_KEY);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const welcome = page.getByRole('dialog', { name: 'Every word, exactly right.' });
    await welcome.getByRole('button', { name: "Got it, let's start" }).click();
    const editor = page.getByRole('dialog', { name: 'Poem Editor' });
    await expect(editor).toBeVisible();
    await editor.getByRole('button', { name: 'Done' }).click();
    await expect(tab(page, 'Content')).toHaveAttribute('aria-selected', 'true');
  });

  test('applying a template, adding a text box and selecting an ornament switch panels', async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // A template applied from the gallery keeps the gallery in view.
    await openPanel(page, 'Templates');
    await page.getByRole('button', { name: /^Browse all backgrounds \(/ }).click();
    await page.getByRole('dialog', { name: 'Built-in backgrounds' }).getByRole('button', { name: /Song Floral/ }).click();
    await expect(tab(page, 'Style')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('button[aria-pressed]').filter({ hasText: 'Song Floral' }).first()).toHaveAttribute('aria-pressed', 'true');

    // A new text box reveals Decorations, where it is edited.
    await openPanel(page, 'Decor');
    const summary = panelSummary(page, 'Decorations & Elements');
    const before = Number((await summary.textContent())?.match(/(\d+) Custom Texts/)?.[1]);
    await page.getByRole('button', { name: 'Add Text Box' }).click();
    await expect(tab(page, 'Elements')).toHaveAttribute('aria-selected', 'true');
    await expect(summary).toContainText(`${before + 1} Custom Texts`);

    // Selecting an ornament on the canvas brings its controls back.
    await page.getByRole('button', { name: /^Ornaments/ }).click();
    await page.getByRole('button', { name: 'Autumn', exact: true }).click();
    await page.getByRole('button', { name: 'Chrysanthemum', exact: true }).click();
    const ornament = page.locator('[data-artwork-canvas] div[tabindex="0"][aria-label="Chrysanthemum"]').first();
    await expect(ornament).toBeVisible();
    await openPanel(page, 'Content');
    await expect(page.getByRole('slider', { name: 'Rotation', exact: true })).toHaveCount(0);
    await ornament.click();
    await expect(tab(page, 'Elements')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('slider', { name: 'Rotation', exact: true })).toBeVisible();
  });
});

test.describe('mobile dock and More menu', () => {
  test.skip(({ isMobile }) => !isMobile, 'The dock is the mobile layout');

  test('tapping Content in the mobile dock opens the full-screen editor directly', async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const contentButton = page.locator('#mobile-dock').getByRole('button', { name: 'Content', exact: true });
    await contentButton.click();
    await expect(page.locator('#mobile-controls-drawer')).toHaveCount(0);
    const editor = page.getByRole('dialog', { name: 'Poem Editor' });
    await expect(editor).toBeVisible();
    await expect(editor.getByRole('textbox', { name: 'Body' })).toBeEditable();
    await expect(page.locator('[data-content-inline-fields]')).toHaveCount(0);
    await editor.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(editor).toBeHidden();
    await expect(page.locator('#mobile-controls-drawer')).toHaveCount(0);
    await expect(contentButton).toBeFocused();
  });

  test('the public gallery is a direct link in More, even on a narrow mobile viewport', async ({ page }) => {
    await dismissOnboarding(page);
    await page.setViewportSize({ width: 320, height: 700 });
    await page.route('**/api/gallery*', (route) => route.fulfill({
      contentType: 'application/json', body: JSON.stringify({ items: [], nextCursor: null }),
    }));
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const dock = page.locator('#mobile-dock');
    await expect(dock.locator('button, a')).toHaveText(['Content', 'Style', 'Layout', 'Works', 'More']);
    await expect(dock.getByRole('link', { name: 'Public gallery', exact: true })).toHaveCount(0);
    await dock.getByRole('button', { name: 'More', exact: true }).click();
    const menu = page.getByRole('dialog', { name: 'More', exact: true });
    const works = menu.getByRole('link', { name: 'My Works', exact: true });
    const gallery = menu.getByRole('link', { name: 'Public gallery', exact: true });
    await expect(works).toBeVisible();
    await expect(works).toHaveAttribute('href', '/library');
    await expect(gallery).toBeVisible();
    await expect(gallery).toHaveAttribute('href', '/gallery');
    await expect(gallery).not.toHaveAttribute('aria-controls', 'mobile-controls-drawer');
    const sizes = await dock.locator('button, a').evaluateAll((items) => items.map((item) => {
      const { width, height } = item.getBoundingClientRect();
      return { width, height };
    }));
    for (const { width, height } of sizes) {
      expect(width).toBeGreaterThanOrEqual(44);
      expect(height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await gallery.click();
    await expect(page).toHaveURL(/\/gallery$/);
    await expect(page.getByRole('heading', { name: 'Public gallery', exact: true })).toBeVisible();
    await page.goBack();
    await expect(dock.getByRole('button', { name: 'More', exact: true })).toBeVisible();
    await dock.getByRole('button', { name: 'More', exact: true }).click();
    await expect(gallery).toBeVisible();
    await works.click();
    await expect(page).toHaveURL(/\/library$/);
    await page.goBack();
    await expect(dock.getByRole('button', { name: 'More', exact: true })).toBeVisible();
  });

  test('More lists the panels that are not pinned and opens each one', async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const dock = page.locator('#mobile-dock');
    await expect(dock.getByRole('button')).toHaveText(['Content', 'Style', 'Layout', 'Works', 'More']);
    // Settings moved from a floating shortcut into More.
    await expect(page.getByRole('button', { name: 'Settings', exact: true })).toHaveCount(0);

    const more = dock.getByRole('button', { name: 'More', exact: true });
    const drawer = page.locator('#mobile-controls-drawer');
    const destinations = [
      ['Canvas', 'Canvas', page.getByRole('combobox', { name: 'Preset Sizes' })],
      ['Elements', 'Elements', page.getByRole('button', { name: 'Add Text Box' })],
      ['Settings', 'Settings', page.getByRole('button', { name: 'English', exact: true })],
    ] as const;

    await more.click();
    const menu = page.getByRole('dialog', { name: 'More', exact: true });
    await expect(menu).toBeVisible();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(menu.getByRole('listitem')).toHaveText(['Canvas', 'Elements', 'My Works', 'Public gallery', 'Settings', 'Privacy Policy', 'Terms of Service', 'Help & feedback']);
    await expect(menu.getByRole('link', { name: 'Privacy Policy', exact: true })).toHaveAttribute('href', '/privacy');
    await expect(menu.getByRole('link', { name: 'Terms of Service', exact: true })).toHaveAttribute('href', '/terms');
    await expect(menu.getByRole('link', { name: 'Help & feedback', exact: true })).toHaveAttribute('href', 'mailto:contact@inkpoem.com');
    await menu.getByRole('button', { name: 'Close controls' }).click();
    await expect(drawer).toBeHidden();

    for (const [label, title, control] of destinations) {
      await more.click();
      await page.getByRole('dialog', { name: 'More', exact: true }).getByRole('button', { name: label, exact: true }).click();
      const panel = page.getByRole('dialog', { name: title, exact: true });
      await expect(panel).toBeVisible();
      await expect(panel).toBeFocused();
      await expect(control).toBeVisible();
      if (label === 'Settings') {
        await expect(panel.getByRole('link', { name: 'Public gallery', exact: true })).toHaveCount(0);
      }
      // A destination from More keeps More highlighted.
      await expect(more).toHaveAttribute('aria-expanded', 'true');
      await expect(more).toHaveCSS('background-color', 'rgb(12, 114, 107)');
      await panel.getByRole('button', { name: 'Close controls' }).click();
      await expect(drawer).toBeHidden();
    }

    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await dock.getByRole('button', { name: 'Layout (Typography)', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Typography', exact: true })).toBeVisible();
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(more).not.toHaveCSS('background-color', 'rgb(12, 114, 107)');
  });

  test('selecting an ornament on the canvas does not open a drawer', async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await openPanel(page, 'Decor');
    await page.getByRole('button', { name: /^Ornaments/ }).click();
    await page.getByRole('button', { name: 'Autumn', exact: true }).click();
    await page.getByRole('button', { name: 'Chrysanthemum', exact: true }).click();
    const drawer = page.locator('#mobile-controls-drawer');
    await drawer.getByRole('button', { name: 'Close controls' }).click();
    await expect(drawer).toBeHidden();
    await page.locator('[data-artwork-canvas] div[tabindex="0"][aria-label="Chrysanthemum"]').first().click();
    await expect(drawer).toBeHidden();
    await page.getByRole('button', { name: 'Edit selected element' }).click();
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('combobox', { name: 'Placed ornaments' })).toBeVisible();
  });
});
