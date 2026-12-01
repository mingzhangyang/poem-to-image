import { expect, test, type Page } from '@playwright/test';
import type { CloudProject } from '../../src/cloudProjects/api';
import { encodeProjectSnapshot } from '../../src/cloudProjects/codec';
import type { EditorDraftState } from '../../src/editorDraft/format';
import { DEFAULT_POEM_STYLE } from '../../src/poemStyle';
import { readDraft } from './helpers/readDraft';
import { openPanel, isDesktopLayout } from './helpers/sidebarNavigation';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGP0XhDPAANMDEgANwcAQWQBUlRTZ6oAAAAASUVORK5CYII=', 'base64');
const ID = '00000000-0000-4000-8000-000000000001';
const ASSET = '00000000-0000-4000-8000-000000000002';
const now = '2026-12-01T12:00:00Z';

function fixture(): EditorDraftState {
  return {
    poem: { title: 'Restored private poem', author: 'Author', body: 'A quiet night', sourceNote: '' },
    poemStyle: { ...DEFAULT_POEM_STYLE }, presetSize: 'custom', canvasWidth: 1080, canvasHeight: 1350,
    background: {
      backgroundType: 'image', backgroundColor: '#fff', gradientColor1: '#fff',
      gradientColor2: '#eee', gradientDirection: 'to bottom', bgBrightness: 100, bgBlur: 0,
      backgroundImage: 'draft-asset:' + ASSET, backgroundImageSource: 'upload',
    },
    typography: {
      fontFamily: 'serif', fontSize: 42, textColor: '#000', textAlign: 'center',
      writingMode: 'horizontal-tb', padding: 40, lineHeight: 1.5,
      letterSpacing: 0, columns: 1, columnGap: 0, textShadowEnabled: false,
      textShadowColor: '#000', textShadowBlur: 0, textShadowOffsetX: 0, textShadowOffsetY: 0,
    },
    decorations: {
      showBorder: false, borderStyle: 'solid', showStamp: false,
      stamp: { text: '印', style: 'brush', fontFamily: 'serif', positionX: 80, positionY: 80, size: 120, rotation: 0, opacity: 1 },
      poemPosition: { positionX: 50, positionY: 50 }, customTexts: [], logos: [], signatures: [],
    },
  };
}

async function signIn(page: Page, dismissOnboarding = true) {
  await page.addInitScript((dismiss) => {
    (window as Window & { __INKPOEM_DEV_TEST_ACCOUNT?: unknown }).__INKPOEM_DEV_TEST_ACCOUNT = {
      userId: 'private-library-owner', token: 'private-library-token',
    };
    localStorage.setItem('poem-to-image.language', 'en');
    if (dismiss) localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.library-view', 'grid');
  }, dismissOnboarding);
  await page.route('**/api/billing/balance', route => route.fulfill({ json: { balance: 0 } }));
  await page.route('**/api/billing/packages', route => route.fulfill({ json: { packages: [] } }));
  await page.route('**/api/billing/history', route => route.fulfill({ json: { items: [] } }));
  await page.route('**/api/me/entitlements', route => route.fulfill({ json: {
    userId: 'private-library-owner', entitlements: { tier: 'free', expiresAt: null, templateCount: 0, templateLimit: 50 },
  } }));
  await page.route('**/api/me/shares**', route => route.fulfill({ json:
    new URL(route.request().url()).pathname.endsWith('/owned') ? { owned: [] } : { shares: [], nextCursor: null },
  }));
  await page.route('**/api/templates', route => route.fulfill({ json: { templates: [] } }));
}

async function mockProjects(page: Page) {
  const image = new Blob([new Uint8Array(PNG)], { type: 'image/png' });
  const bytes = await encodeProjectSnapshot(fixture(), 'Quiet project', new Map([[ASSET, image]]), image);
  const projects: CloudProject[] = [{
    id: ID, title: 'Quiet project', revision: 7, byteSize: bytes.length,
    createdAt: now, updatedAt: now, hasThumbnail: true,
  }, ...Array.from({ length: 5 }, (_, i): CloudProject => ({
    id: '00000000-0000-4000-8000-00000000000' + (i + 3),
    title: 'Other private project ' + (i + 1), revision: 1, byteSize: 12_000_000,
    createdAt: now, updatedAt: now, hasThumbnail: false,
  }))];
  const calls: { method: string; path: string; revision: string | undefined }[] = [];
  let failDelete = true;
  let wrongSnapshot = false;
  let usageUnavailable = false;
  await page.route(/\/api\/me\/projects(?:\/|$)/, async route => {
    const request = route.request();
    expect(request.headers().authorization).toBe('Bearer private-library-token');
    const url = new URL(request.url());
    const path = url.pathname.slice('/api/me/projects'.length);
    calls.push({ method: request.method(), path, revision: request.headers()['x-project-revision'] });
    if (path === '/usage') {
      if (usageUnavailable) return route.fulfill({ status: 503, json: {} });
      return route.fulfill({ json: { usage: {
        tier: 'free', projectCount: projects.length, projectLimit: 5,
        usedBytes: projects.reduce((sum, p) => sum + p.byteSize, 0), byteLimit: 50_000_000,
        reservedBytes: 1_000, cleanupBytes: 2_000,
      } } });
    }
    if (path === '') return route.fulfill({ json: { projects } });
    const [, id, action, asset] = path.split('/');
    const index = projects.findIndex(project => project.id === id);
    const project = projects[index];
    if (!project) return route.fulfill({ status: 404, json: {} });
    if (request.method() === 'DELETE') {
      if (failDelete) {
        failDelete = false;
        project.revision += 1;
        return route.fulfill({ status: 409, json: { code: 'PROJECT_CONFLICT' } });
      }
      expect(request.headers()['x-project-revision']).toBe(String(project.revision));
      projects.splice(index, 1);
      return route.fulfill({ json: { deleted: true } });
    }
    expect(url.searchParams.get('revision')).toBe(String(project.revision));
    if (action === 'assets' && asset === 'thumbnail') {
      return route.fulfill({ body: PNG, contentType: 'image/png', headers: {
        'Content-Length': String(PNG.length), 'X-Project-Revision': String(project.revision),
      } });
    }
    if (action === 'snapshot' && id === ID) {
      return route.fulfill({ body: Buffer.from(bytes), contentType: 'application/octet-stream', headers: {
        'X-Project-Revision': String(wrongSnapshot ? project.revision + 1 : project.revision),
      } });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  return { calls, setWrongSnapshot: (value: boolean) => { wrongSnapshot = value; },
    setUsageUnavailable: (value: boolean) => { usageUnavailable = value; } };
}

test('signed-out private query does not fetch private APIs', async ({ page }) => {
  let calls = 0;
  await page.route(/\/api\/me\/projects(?:\/|$)/, route => {
    calls++;
    return route.fulfill({ status: 401, json: {} });
  });
  await page.goto('/library?tab=private');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Private projects', exact: true })).toHaveCount(0);
  expect(calls).toBe(0);
});

test('private Library displays over-limit usage, authenticated previews, shared view preference, and revision-safe deletion', async ({ page }, testInfo) => {
  await signIn(page);
  const server = await mockProjects(page);
  await page.goto('/library');
  await expect(page.getByRole('link', { name: 'Private projects', exact: true })).toBeVisible();
  expect(server.calls).toHaveLength(0);
  await page.getByRole('link', { name: 'Private projects', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Private projects', exact: true })).toBeVisible();
  const list = page.getByRole('list', { name: 'Private projects', exact: true });
  await expect(list.getByRole('listitem')).toHaveCount(6);
  await expect(page.getByText('6 / 5', { exact: true })).toBeVisible();
  await expect(page.getByText('Existing projects remain available.', { exact: false })).toBeVisible();
  const quiet = list.getByRole('button', { name: 'Continue editing: Quiet project' });
  const thumb = quiet.locator('img');
  await expect(thumb).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => thumb.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect(server.calls.some(call => call.path === '/' + ID + '/assets/thumbnail')).toBe(true);
  expect(server.calls.some(call => call.path.includes('/snapshot'))).toBe(false);
  await page.screenshot({ path: testInfo.outputPath('visual-private-library-grid.png'), animations: 'disabled', fullPage: true });
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(list).toHaveAttribute('data-view', 'list');
  await page.screenshot({ path: testInfo.outputPath('visual-private-library-list.png'), animations: 'disabled', fullPage: true });

  const row = list.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Continue editing: Other private project 1', exact: true }) });
  const showDelete = async () => {
    await row.getByRole('button', { name: 'Artwork actions: Other private project 1' }).click();
    await row.getByRole('button', { name: 'Delete cloud project', exact: true }).click();
    await expect(row.getByText('Your current browser draft and any published images are not deleted.', { exact: false })).toBeVisible();
    await row.getByRole('button', { name: 'Confirm deletion' }).click();
  };
  await showDelete();
  await expect(page.getByRole('alert')).toContainText('Refresh the list before deleting');
  await expect(list.getByRole('listitem')).toHaveCount(6);
  expect(server.calls.filter(call => call.method === 'DELETE').map(call => call.revision)).toEqual(['1']);
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(list.getByRole('listitem')).toHaveCount(6);
  await showDelete();
  await expect(row).toHaveCount(0);
  await expect(page.getByText('5 / 5', { exact: true })).toBeVisible();
  await expect(page.getByText('Cloud project deleted.', { exact: true })).toBeVisible();
  expect(server.calls.filter(call => call.method === 'DELETE').map(call => call.revision)).toEqual(['1', '2']);

  await page.getByRole('link', { name: 'Account', exact: true }).click();
  const storage = page.getByRole('region', { name: 'Private cloud storage' });
  await expect(storage.getByText('5 / 5', { exact: true })).toBeVisible();
  await expect(storage.getByText('Pending upload: 1 KB')).toBeVisible();
  await expect(storage.getByText('Awaiting cleanup: 2 KB')).toBeVisible();
  await storage.getByRole('link', { name: 'Manage private projects' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(5);
  await expect(list).toHaveAttribute('data-view', 'list');
});

test('continue editing confirms local replacement, rejects wrong revision, and opens exact complete project', async ({ page }) => {
  test.setTimeout(60_000);
  await signIn(page);
  const server = await mockProjects(page);
  await page.goto('/');
  await openPanel(page, 'Content');
  await page.getByRole('button', { name: 'Open Editor' }).click();
  await page.getByPlaceholder('Title').fill('Keep local draft');
  await page.getByRole('button', { name: 'Done' }).click();
  if (!isDesktopLayout(page)) {
    const drawer = page.locator('#mobile-controls-drawer');
    if (await drawer.isVisible()) await drawer.getByRole('button', { name: 'Close controls' }).click();
  }
  await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe('Keep local draft');
  await page.goto('/library?tab=private');
  const edit = page.getByRole('button', { name: 'Continue editing: Quiet project', exact: true });
  await edit.click();
  const dialog = page.getByRole('dialog', { name: 'Cloud projects', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Quiet project', { exact: true })).toBeVisible();
  expect(server.calls.filter(call => call.path.includes('/snapshot'))).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe('Keep local draft');
  await page.goBack();
  await edit.click();
  await expect(dialog).toBeVisible();
  server.setWrongSnapshot(true);
  await dialog.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('could not be validated');
  await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe('Keep local draft');
  server.setWrongSnapshot(false);
  await dialog.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe('Restored private poem');
  await expect.poll(async () => (await readDraft(page))?.scene.background.backgroundImage).toMatch(/^draft-asset:/);
  await page.getByRole('button', { name: 'Cloud projects', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Save changes', exact: true })).toBeVisible();
  expect(server.calls.filter(call => call.method === 'PUT')).toHaveLength(0);
});

test('first editor visit restores onboarding after cancelled or stale Library handoff', async ({ page }) => {
  await signIn(page, false);
  const server = await mockProjects(page);
  await page.goto('/library?tab=private');
  const edit = page.getByRole('button', { name: 'Continue editing: Quiet project', exact: true });
  await edit.click();
  const cloud = page.getByRole('dialog', { name: 'Cloud projects', exact: true });
  const onboarding = page.locator('dialog[aria-labelledby="onboarding-modal-title"]');
  const routerState = () => page.evaluate(() => window.history.state?.usr ?? null);
  await expect(cloud).toBeVisible();
  await expect(onboarding).toBeHidden();
  await expect.poll(routerState).toBeNull();
  await cloud.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(cloud).toBeHidden();
  await expect(onboarding).toBeVisible();
  await page.goBack();
  await expect(edit).toBeVisible();
  await page.goForward();
  await expect(onboarding).toBeVisible();
  await expect(cloud).toBeHidden();

  // Simulate a legacy history entry that still carries an expired/consumed
  // nonce after a reload. Keep unrelated router state and the history stack.
  await page.evaluate(() => window.history.replaceState({ ...window.history.state,
    usr: { cloudOpenNonce: 'stale-cloud-handoff', unrelated: 'keep' },
  }, ''));
  await page.reload();
  await expect(onboarding).toBeVisible();
  await expect(cloud).toBeHidden();
  await expect.poll(routerState).toEqual({ unrelated: 'keep' });
  await page.goBack();
  await expect(edit).toBeVisible();
  await page.goForward();
  await expect(onboarding).toBeVisible();
  await expect(cloud).toBeHidden();
  await expect.poll(routerState).toEqual({ unrelated: 'keep' });
  expect(server.calls.filter(call => call.path.includes('/snapshot'))).toHaveLength(0);
});

test('successful Library open on a first editor visit does not reopen onboarding', async ({ page }) => {
  test.setTimeout(60_000);
  await signIn(page, false);
  await mockProjects(page);
  await page.goto('/library?tab=private');
  await page.getByRole('button', { name: 'Continue editing: Quiet project', exact: true }).click();
  const cloud = page.getByRole('dialog', { name: 'Cloud projects', exact: true });
  const onboarding = page.locator('dialog[aria-labelledby="onboarding-modal-title"]');
  await expect(cloud).toBeVisible();
  await expect(onboarding).toBeHidden();
  await cloud.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(cloud).toBeHidden();
  await expect(onboarding).toBeHidden();
  await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe('Restored private poem');
});

test('usage failure is not displayed as zero and can recover', async ({ page }) => {
  await signIn(page);
  const server = await mockProjects(page);
  server.setUsageUnavailable(true);
  await page.goto('/library?tab=private');
  const usage = page.getByRole('region', { name: 'Private cloud storage' });
  await expect(usage.getByText('Could not load storage usage.')).toBeVisible();
  await expect(usage.getByRole('progressbar')).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Private projects' }).getByRole('listitem')).toHaveCount(6);
  server.setUsageUnavailable(false);
  await usage.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(usage.getByText('6 / 5', { exact: true })).toBeVisible();
});
