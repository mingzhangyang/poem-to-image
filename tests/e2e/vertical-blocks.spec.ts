import { expect, test } from '@playwright/test';
import { openPanel, isDesktopLayout } from './helpers/sidebarNavigation';
import { readDraft } from './helpers/readDraft';

test('vertical block controls reflow the live body and survive a reload', async ({ page }) => {
  await page.route('**/api/billing/packages', route => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ packages: [] }),
  }));
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const mobile = !isDesktopLayout(page);
  const drawer = page.locator('#mobile-controls-drawer');
  if (mobile) await openPanel(page, 'Content');
  await page.getByRole('button', { name: 'Open Editor' }).click();
  const editor = page.getByRole('dialog', { name: 'Poem Editor' });
  const text = '甲乙\n丙丁\n戊己\n庚辛';
  await editor.getByPlaceholder('Enter your poem here...').fill(text);
  await editor.getByRole('button', { name: 'Done' }).click();
  if (mobile) {
    await drawer.getByRole('button', { name: 'Close controls' }).click();
    await expect(drawer).toBeHidden();
  }
  await openPanel(page, 'Typography');
  await page.getByRole('button', { name: 'Vertical', exact: true }).click();
  const blocks = page.getByRole('slider', { name: 'Vertical blocks', exact: true });
  const layout = page.getByRole('region', { name: 'Typography' }).getByRole('button', { name: /^Layout/ });
  const openLayout = async () => {
    // Wait for the lazy panel before checking its expansion state.
    await expect(layout).toBeVisible();
    if (await layout.getAttribute('aria-expanded') === 'false') await layout.click();
    await expect(layout).toHaveAttribute('aria-expanded', 'true');
  };
  await openLayout();
  await expect(blocks).toHaveValue('1');
  const body = page.locator('[data-poem-section="body"] svg[data-vertical-text-layout="true"]');
  const centers = async () => body.locator('text').evaluateAll(nodes => nodes.map(node => {
    const match = node.getAttribute('transform')!.match(/translate\(([^ ]+) ([^)]+)\)/)!;
    return { x: Number(match[1]), y: Number(match[2]) };
  }));
  await expect(body.locator('text')).toHaveCount(8);
  const before = await centers();
  expect(before[0].x).toBeGreaterThan(before[4].x);
  await blocks.fill('2');
  const gap = page.getByRole('slider', { name: 'Block gap', exact: true });
  await expect(gap).toBeVisible();
  await expect.poll(async () => {
    const items = await centers();
    return items[0].x === items[4].x && items[4].y > items[0].y;
  }).toBe(true);
  const two = await centers();
  await gap.fill('80');
  await expect.poll(async () => {
    const items = await centers();
    return items[4].y - items[0].y;
  }).toBeCloseTo(two[4].y - two[0].y + 48, 3);
  await expect.poll(async () => (await readDraft(page))?.scene.poemStyle).toMatchObject({
    bodyVerticalBlocks: 2, bodyVerticalBlockGap: 80,
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(body.locator('text')).toHaveCount(8);
  await expect.poll(async () => {
    const items = await centers();
    return items[0].x === items[4].x && items[4].y > items[0].y;
  }).toBe(true);
  await openPanel(page, 'Typography');
  await openLayout();
  await expect(blocks).toHaveValue('2');
  await expect(gap).toHaveValue('80');
});
