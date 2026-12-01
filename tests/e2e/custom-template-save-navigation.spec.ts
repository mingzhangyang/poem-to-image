import { expect, test, type Page, type Route } from '@playwright/test';
import { isDesktopLayout, openPanel } from './helpers/sidebarNavigation';

// A signed-in save keeps running while the Templates panel is unmounted (the
// desktop rail or the mobile drawer shows another panel, or the drawer
// closes). Coming back must show that save as pending, never offer a second
// create for it, and a failed save must keep its typed name.

interface CloudTemplates {
  saved: Array<Record<string, unknown>>;
  posts: number;
  /** Resolves the oldest held POST with the given status. */
  release: (status?: number, code?: string) => Promise<void>;
  holdRefresh: boolean;
  refresh: Route | null;
}

async function signInWithCloudTemplates(page: Page): Promise<CloudTemplates> {
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
    // Development-server test account (see src/main.tsx).
    (window as Window & { __INKPOEM_DEV_TEST_ACCOUNT?: unknown }).__INKPOEM_DEV_TEST_ACCOUNT = {
      userId: 'user_e2e_templates',
      token: 'e2e-token',
    };
  });

  const state: CloudTemplates = { saved: [], posts: 0, release: async () => {}, holdRefresh: false, refresh: null };
  const held: Array<{ route: Route; body: Record<string, unknown> }> = [];
  state.release = async (status = 201, code) => {
    const next = held.shift();
    if (!next) throw new Error('no held POST');
    if (status >= 400) {
      await next.route.fulfill({ status, json: { error: 'failed', code } });
      return;
    }
    const template = { ...next.body, id: `custom-cloud-${state.saved.length + 1}`, createdAt: Date.now() };
    state.saved.unshift(template);
    await next.route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(template) });
  };

  // Balance, billing history and the rest of the API are not under test.
  await page.route('**/api/**', (route) => route.fulfill({
    status: 404, contentType: 'application/json', body: '{"error":"not found"}',
  }));
  await page.route('**/api/billing/packages', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ packages: [] }),
  }));
  await page.route('**/api/templates', async (route) => {
    const request = route.request();
    expect(request.headers().authorization).toBe('Bearer e2e-token');
    if (request.method() === 'POST') {
      state.posts += 1;
      held.push({ route, body: request.postDataJSON() as Record<string, unknown> });
      return;
    }
    if (state.holdRefresh && state.posts > 0) {
      state.refresh = route;
      return;
    }
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ templates: state.saved }) });
  });
  return state;
}

/** The container the active panel renders into on this layout. */
function panelRoot(page: Page) {
  return page.locator(isDesktopLayout(page) ? '#desktop-controls-panel' : '#mobile-controls-drawer');
}

/** Unmounts the Templates panel and shows it again. */
async function leaveAndReturnToTemplates(page: Page, tab: 'Templates' | 'Background') {
  if (isDesktopLayout(page)) {
    await openPanel(page, 'Content');
    await expect(page.getByPlaceholder('Template name...')).toHaveCount(0);
  } else {
    await page.locator('#mobile-controls-drawer').getByRole('button', { name: 'Close controls' }).first().click();
    await expect(page.locator('#mobile-controls-drawer')).toHaveCount(0);
  }
  await openPanel(page, tab);
}

async function startSave(page: Page, name: string, tab: 'Templates' | 'Background') {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, tab);
  const root = panelRoot(page);
  await root.getByRole('button', { name: 'Save as Template' }).click();
  await root.getByPlaceholder('Template name...').fill(name);
  await root.getByRole('button', { name: 'Save', exact: true }).click();
}

for (const tab of ['Templates', 'Background'] as const) {
  test(`a pending cloud save stays guarded after leaving and returning to ${tab}`, async ({ page }) => {
    const cloud = await signInWithCloudTemplates(page);
    await startSave(page, 'Pending Cloud Template', tab);
    await expect.poll(() => cloud.posts).toBe(1);

    await leaveAndReturnToTemplates(page, tab);
    const root = panelRoot(page);
    const nameInput = root.getByPlaceholder('Template name...');
    const saveButton = root.getByRole('button', { name: 'Save', exact: true });
    await expect(nameInput).toHaveValue('Pending Cloud Template');
    await expect(nameInput).toBeDisabled();
    await expect(saveButton).toBeDisabled();
    await expect(root.getByRole('button', { name: 'My Templates', exact: true })).toBeDisabled();

    // Navigating once more must not start a second creation either.
    await leaveAndReturnToTemplates(page, tab);
    await expect(panelRoot(page).getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    await page.waitForTimeout(300);
    expect(cloud.posts).toBe(1);

    await cloud.release();
    const cards = panelRoot(page).getByTestId('custom-template-card');
    await expect(cards).toHaveCount(1);
    await expect(cards.getByText('Pending Cloud Template', { exact: true })).toBeVisible();
    await expect(panelRoot(page).getByPlaceholder('Template name...')).toHaveCount(0);
    await expect(panelRoot(page).getByRole('button', { name: 'Save as Template' })).toBeVisible();
    await expect(panelRoot(page).getByRole('button', { name: 'My Templates', exact: true })).toHaveAttribute('aria-expanded', 'true');
    await expect(panelRoot(page).getByRole('button', { name: 'My Templates', exact: true })).toBeEnabled();
    expect(cloud.posts).toBe(1);
  });

  test(`a failed cloud save keeps its typed name across ${tab} navigation for a deliberate retry`, async ({ page }) => {
    const cloud = await signInWithCloudTemplates(page);
    await startSave(page, 'Retry Me', tab);
    await expect.poll(() => cloud.posts).toBe(1);

    await leaveAndReturnToTemplates(page, tab);
    await cloud.release(500);
    const root = panelRoot(page);
    await expect(root.getByText('The server may already have saved the change', { exact: false })).toBeVisible();
    const nameInput = root.getByPlaceholder('Template name...');
    await expect(nameInput).toHaveValue('Retry Me');
    await expect(nameInput).toBeEnabled();

    await leaveAndReturnToTemplates(page, tab);
    await expect(panelRoot(page).getByPlaceholder('Template name...')).toHaveValue('Retry Me');
    await expect(panelRoot(page).getByTestId('custom-template-card')).toHaveCount(0);
    expect(cloud.posts).toBe(1);

    await panelRoot(page).getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => cloud.posts).toBe(2);
    await cloud.release();
    const cards = panelRoot(page).getByTestId('custom-template-card');
    await expect(cards).toHaveCount(1);
    await expect(cards.getByText('Retry Me', { exact: true })).toBeVisible();
  });
}

for (const failure of ['cache write', 'cloud read'] as const) {
  test(`a definitive quota rejection survives a failed follow-up ${failure}`, async ({ page }) => {
    const cloud = await signInWithCloudTemplates(page);
    cloud.holdRefresh = true;
    await startSave(page, 'Quota Rejected Template', 'Templates');
    await expect.poll(() => cloud.posts).toBe(1);

    await cloud.release(400, 'TEMPLATE_LIMIT_REACHED');
    const root = panelRoot(page);
    const quota = root.getByRole('alert').filter({ hasText: 'Cloud template limit reached. No new template was saved.' });
    const syncing = root.getByText('Syncing saved templates…', { exact: true });
    await expect(quota).toBeVisible();
    await expect.poll(() => cloud.refresh !== null).toBe(true);
    await expect(syncing).toBeVisible();
    const refresh = cloud.refresh;
    if (!refresh) throw new Error('Expected an automatic GET after quota rejection');

    if (failure === 'cache write') {
      // Install the failure only after the automatic post-mutation GET has
      // begun, so the initial cache load cannot satisfy this regression.
      await page.evaluate(() => {
        const originalSet = Storage.prototype.setItem;
        const state = window as Window & { __quotaTestCacheWrites?: number };
        state.__quotaTestCacheWrites = 0;
        Storage.prototype.setItem = function (key, value) {
          if (key === 'poem-to-image.custom-templates.v2.account%3Auser_e2e_templates') {
            state.__quotaTestCacheWrites = (state.__quotaTestCacheWrites ?? 0) + 1;
            throw new DOMException('Quota exceeded', 'QuotaExceededError');
          }
          return originalSet.call(this, key, value);
        };
      });
      await refresh.fulfill({ json: { templates: [] } });
      await expect.poll(() => page.evaluate(() =>
        (window as Window & { __quotaTestCacheWrites?: number }).__quotaTestCacheWrites,
      )).toBe(1);
    } else {
      await refresh.fulfill({ status: 503, json: { error: 'Unavailable' } });
    }

    // Wait for the read to settle, not just for the POST rejection.
    await expect(syncing).toHaveCount(0);
    await expect(quota).toBeVisible();
    await expect(root.getByPlaceholder('Template name...')).toHaveValue('Quota Rejected Template');
    await expect(root.getByTestId('custom-template-card')).toHaveCount(0);
    expect(cloud.posts).toBe(1);

    cloud.holdRefresh = false;
    await quota.getByRole('button', { name: 'Retry sync' }).click();
    await expect(quota).toHaveCount(0);
  });
}

test('personal template disclosure is keyboard-operable and locked while naming a save', async ({ page }) => {
  const cloud = await signInWithCloudTemplates(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openPanel(page, 'Templates');
  const root = panelRoot(page);
  const disclosure = root.getByRole('button', { name: 'My Templates', exact: true });
  const section = root.getByRole('region', { name: 'My Templates', exact: true });
  await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  await disclosure.press('Enter');
  await expect(section).toBeVisible();
  await disclosure.press('Space');
  await expect(section).toHaveCount(0);

  await root.getByRole('button', { name: 'Save as Template' }).click();
  const name = root.getByPlaceholder('Template name...');
  await name.fill('Unsaved name');
  await expect(disclosure).toBeDisabled();
  await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
  await disclosure.click({ force: true });
  await disclosure.focus();
  await expect(disclosure).not.toBeFocused();
  await expect(name).toHaveValue('Unsaved name');
  await expect(section).toBeVisible();
  await section.getByRole('button', { name: 'Close controls' }).click();
  await expect(name).toHaveCount(0);
  await expect(disclosure).toBeEnabled();
  await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
  await disclosure.click();
  await expect(section).toHaveCount(0);
  expect(cloud.posts).toBe(0);
});
