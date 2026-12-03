import { expect, test, type Page } from '@playwright/test';
import { parseProjectBundle } from '../../src/cloudProjectBundle';
import type { CloudProject } from '../../src/cloudProjects/api';
import { readDraft } from './helpers/readDraft';
import { isDesktopLayout, openPanel, openWork } from './helpers/sidebarNavigation';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGP0XhDPAANMDEgANwcAQWQBUlRTZ6oAAAAASUVORK5CYII=', 'base64');

async function editTitle(page: Page, title: string) {
  await closeDrawer(page);
  await openPanel(page, 'Content');
  await page.getByRole('button', { name: 'Open Editor' }).click();
  await page.getByPlaceholder('Title').fill(title);
  await page.getByRole('button', { name: 'Done' }).click();
  await closeDrawer(page);
}
async function closeDrawer(page: Page) {
  if (!isDesktopLayout(page)) {
    const drawer = page.locator('#mobile-controls-drawer');
    if (await drawer.isVisible()) await drawer.getByRole('button', { name: 'Close controls' }).click();
    await expect(drawer).toBeHidden();
  }
}

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('poem-to-image.language', 'en');
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
  });
  await context.route('**/api/billing/balance', route => route.fulfill({ json: { balance: 0 } }));
  await context.route('**/api/billing/packages', route => route.fulfill({ json: { packages: [] } }));
  await context.route('**/api/templates', route => route.fulfill({ json: { templates: [] } }));
});

test('signed-out editing never starts cloud project requests', async ({ page }) => {
  let requests = 0;
  await page.route(/\/api\/me\/projects(?:\/|$)/, route => {
    requests++;
    return route.fulfill({ status: 401, json: {} });
  });
  await page.goto('/');
  await openWork(page);
  const newButton = page.getByRole('button', { name: 'New', exact: true });
  await expect(page.getByRole('button', { name: 'Save work', exact: true })).toBeVisible();
  await newButton.click();
  await expect(page.getByRole('dialog', { name: 'Start a new work?' })).toHaveCount(0);
  await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe('');
  await editTitle(page, 'Local only');
  await openWork(page);
  await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe('Local only');
  await page.getByRole('button', { name: 'Save work', exact: true }).click();
  await newButton.click();
  const confirm = page.getByRole('dialog', { name: 'Start a new work?' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe('Local only');
  await newButton.click();
  await confirm.getByRole('button', { name: 'Start new without saving' }).click();
  await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe('');
  await page.reload();
  await openWork(page);
  await expect(page.getByRole('button', { name: 'Save work', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  expect(requests).toBe(0);
});

test('lost update acknowledgement after Undo never reloads as Saved', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    (window as Window & { __INKPOEM_DEV_TEST_ACCOUNT?: unknown }).__INKPOEM_DEV_TEST_ACCOUNT = {
      userId: 'cloud-editor-test', token: 'private-test-token',
    };
  });
  let remote: CloudProject | undefined;
  let remoteTitle = '';
  const bases: number[] = [];
  let finishUpdate = () => {};
  const acknowledgement = new Promise<void>(resolve => { finishUpdate = resolve; });
  await page.route(/\/api\/me\/projects(?:\/|$)/, async route => {
    const request = route.request();
    if (request.method() !== 'PUT') return route.fulfill({ status: 404, json: {} });
    const base = Number(request.headers()['x-project-revision']);
    bases.push(base);
    if (base !== (remote?.revision ?? 0)) return route.fulfill({ status: 409, json: { code: 'PROJECT_CONFLICT' } });
    const bytes = request.postDataBuffer()!;
    const { manifest, assetIndex } = parseProjectBundle(new Uint8Array(bytes));
    remoteTitle = manifest.document.poem.title;
    remote = { id: new URL(request.url()).pathname.split('/').at(-1)!, title: manifest.title,
      revision: base + 1, byteSize: bytes.length, createdAt: '2026-12-01T12:00:00Z',
      updatedAt: '2026-12-01T12:00:00Z', hasThumbnail: Boolean(assetIndex.thumbnail) };
    if (base === 1) {
      await acknowledgement;
      return route.fulfill({ status: 503, json: {} });
    }
    return route.fulfill({ json: { project: remote, replayed: false } });
  });
  await page.goto('/');
  await editTitle(page, 'Acknowledged A');
  await openWork(page);
  await page.getByRole('button', { name: 'Save work', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeDisabled({ timeout: 25_000 });
  await expect.poll(async () => (await readDraft(page))?.scene.work?.clean).toBe(true);
  // Reopen the acknowledged scene as the undo baseline. Save is not an
  // undo boundary; fast consecutive edits can share one history entry.
  await page.reload();
  await openWork(page);
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe('Acknowledged A');
  await editTitle(page, 'Committed B');
  await openWork(page);
  await page.getByRole('button', { name: isDesktopLayout(page) ? 'Save work' : 'Save changes', exact: true }).click();
  try {
    await expect.poll(() => bases.length).toBe(2);
    expect(remoteTitle).toBe('Committed B');
    await closeDrawer(page);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe('Acknowledged A');
    await expect.poll(async () => (await readDraft(page))?.scene.work).toMatchObject({ revision: 1, clean: false, uncertain: true });
  } finally { finishUpdate(); }
  await openWork(page);
  const retry = page.getByRole('button', { name: 'Retry save', exact: true });
  await expect(retry).toBeEnabled({ timeout: 25_000 });
  await page.reload();
  await openWork(page);
  await expect(retry).toBeEnabled();
  await page.getByRole('button', { name: 'New', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Start a new work?' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Cancel', exact: true }).click();
  await retry.click();
  await expect(page.getByRole('dialog', { name: 'Cloud projects', exact: true })).toContainText('changed on another device', { timeout: 25_000 });
  expect(bases).toEqual([0, 1, 1]);
  expect(remoteTitle).toBe('Committed B');
});

test('direct save, exact retry, conflict copy, reload identity and new-work boundary', async ({ page }, testInfo) => {
  test.setTimeout(150_000);
  await page.addInitScript(() => {
    (window as Window & { __INKPOEM_DEV_TEST_ACCOUNT?: unknown }).__INKPOEM_DEV_TEST_ACCOUNT = {
      userId: 'cloud-editor-test', token: 'private-test-token',
    };
  });
  const saved = new Map<string, { project: CloudProject; bytes: Buffer }>();
  const writes: Array<{ id: string; base: number; bytes: Buffer }> = [];
  let cloudRequests = 0;
  let loseFirstAcknowledgement = true;
  let rejectNextWrite = false;
  await page.route(/\/api\/me\/projects(?:\/|$)/, async route => {
    cloudRequests++;
    const request = route.request();
    expect(request.headers().authorization).toBe('Bearer private-test-token');
    const url = new URL(request.url());
    const suffix = url.pathname.slice('/api/me/projects'.length);
    if (suffix === '/usage') return route.fulfill({ json: { usage: {
      tier: 'free', projectCount: saved.size, projectLimit: 5,
      usedBytes: [...saved.values()].reduce((n, item) => n + item.bytes.length, 0),
      byteLimit: 50_000_000, reservedBytes: 0, cleanupBytes: 0,
    } } });
    if (!suffix) return route.fulfill({ json: { projects: [...saved.values()].map(item => item.project) } });
    const [, id, action] = suffix.split('/');
    if (request.method() === 'PUT') {
      const base = Number(request.headers()['x-project-revision']);
      const bytes = request.postDataBuffer();
      if (!bytes) throw new Error('missing binary upload');
      writes.push({ id, base, bytes });
      if (rejectNextWrite) {
        rejectNextWrite = false;
        return route.fulfill({ status: 429, json: { code: 'PROJECT_RATE_LIMITED' } });
      }
      const previous = saved.get(id);
      if (previous && previous.project.revision === base + 1 && previous.bytes.equals(bytes)) {
        return route.fulfill({ json: { project: previous.project, replayed: true } });
      }
      if (previous ? previous.project.revision !== base : base !== 0) {
        return route.fulfill({ status: 409, json: { code: 'PROJECT_CONFLICT' } });
      }
      const { manifest, assetIndex } = parseProjectBundle(new Uint8Array(bytes));
      const project = {
        id, title: manifest.title, revision: base + 1, byteSize: bytes.length,
        createdAt: '2026-12-01T12:00:00Z', updatedAt: '2026-12-01T12:00:00Z',
        hasThumbnail: Boolean(assetIndex.thumbnail),
      };
      saved.set(id, { project, bytes });
      if (loseFirstAcknowledgement) {
        loseFirstAcknowledgement = false;
        return route.fulfill({ status: 503, json: { code: 'PROJECT_STORAGE_UNAVAILABLE' } });
      }
      return route.fulfill({ status: base === 0 ? 201 : 200, json: { project, replayed: false } });
    }
    const entry = saved.get(id);
    if (action === 'snapshot' && entry && String(entry.project.revision) === url.searchParams.get('revision')) {
      return route.fulfill({ body: entry.bytes, contentType: 'application/octet-stream',
        headers: { 'X-Project-Revision': String(entry.project.revision) } });
    }
    return route.fulfill({ status: 404, json: { code: 'PROJECT_NOT_FOUND' } });
  });

  await page.goto('/');
  // Truncating the fallback project name at 120 code units must not leave a
  // trailing space that the server strips from its acknowledged title.
  const originalName = 'a'.repeat(119);
  const originalTitle = originalName + ' b';
  await editTitle(page, originalTitle);
  await openPanel(page, 'Background');
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  await page.getByLabel('Upload Image').setInputFiles({ name: 'background.png', mimeType: 'image/png', buffer: PNG });
  await expect.poll(async () => (await readDraft(page))?.scene.background.backgroundImage).toMatch(/^draft-asset:/);
  await closeDrawer(page);
  await openPanel(page, 'Decor');
  await page.getByLabel('Upload Logo').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG });
  await expect.poll(async () => (await readDraft(page))?.scene.decorations.logos[0]?.imageUrl).toMatch(/^draft-asset:/);
  await closeDrawer(page);
  expect(cloudRequests).toBe(0);

  await openWork(page);

  const save = page.getByRole('button', { name: 'Save work', exact: true });
  const retry = page.getByRole('button', { name: 'Retry save', exact: true });
  const update = page.getByRole('button', { name: isDesktopLayout(page) ? 'Save work' : 'Save changes', exact: true });
  const savedButton = page.getByRole('button', { name: 'Saved', exact: true });
  const newButton = page.getByRole('button', { name: 'New', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Cloud projects', exact: true });
  await expect(save).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath('visual-cloud-project-editor.png'), animations: 'disabled' });
  await save.click();
  await expect(retry).toBeEnabled({ timeout: 25_000 });
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('result is uncertain');
  await expect.poll(async () => (await readDraft(page))?.scene.work?.revision).toBe(0);
  await editTitle(page, 'New local edits');
  await openWork(page);
  await retry.click();
  await expect(update).toBeEnabled({ timeout: 25_000 });
  expect(writes).toHaveLength(2);
  expect(writes[0]).toEqual(writes[1]);
  expect(saved.size).toBe(1);
  const original = saved.get(writes[0].id)!;
  const manifest = parseProjectBundle(new Uint8Array(original.bytes)).manifest;
  expect(manifest.title).toBe(originalName);
  expect(original.project.title).toBe(originalName);
  expect(manifest.document.poem.title).toBe(originalTitle);
  expect(manifest.document.background.backgroundImage).toMatch(/^draft-asset:/);
  expect(manifest.document.decorations.logos[0].imageUrl).toMatch(/^draft-asset:/);

  // Another device changes the head while this editor retains revision 1.
  original.project.revision = 2;
  await update.click();
  await expect(dialog).toContainText('changed on another device', { timeout: 25_000 });
  expect(writes).toHaveLength(3);
  expect(writes[2].base).toBe(1);
  await dialog.getByRole('button', { name: 'Save as copy' }).click();
  await expect(dialog).toBeHidden({ timeout: 25_000 });
  await expect(savedButton).toBeDisabled();
  expect(saved.size).toBe(2);
  expect(writes[3].id).not.toBe(writes[0].id);
  expect(writes[3].base).toBe(0);
  expect(original.project.revision).toBe(2);
  expect(parseProjectBundle(new Uint8Array(original.bytes)).manifest.document.poem.title).toBe(originalTitle);

  await expect.poll(async () => (await readDraft(page))?.scene.work?.id).toBe(writes[3].id);
  await expect.poll(async () => (await readDraft(page))?.scene.work?.clean).toBe(true);
  await page.reload();
  await openWork(page);
  await expect(savedButton).toBeDisabled();
  expect(writes).toHaveLength(4);
  // The Library is the only normal opening/management entry.
  await page.goto('/library?tab=private');
  await page.getByRole('button', { name: 'Continue editing: ' + originalName, exact: true }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe(originalTitle);
  await expect.poll(async () => (await readDraft(page))?.scene.decorations.logos[0]?.imageUrl).toMatch(/^draft-asset:/);
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await expect.poll(() => page.locator('[data-export-layer="background"]').first().evaluate(async el => {
    const match = getComputedStyle(el).backgroundImage.match(/url\(["']?(blob:[^"')]+)["']?\)/);
    if (!match) return false;
    const image = new Image();
    image.src = match[1];
    try { await image.decode(); return image.naturalWidth > 0; } catch { return false; }
  })).toBe(true);
  // A structurally plausible PNG (IHDR + IEND, no IDAT) is not decodable.
  // Uploading it as a required logo must never replace the retained revision.
  const corruptPng = Buffer.concat([PNG.subarray(0, 33), PNG.subarray(PNG.length - 12)]);
  await openPanel(page, 'Decor');
  await page.getByLabel('Upload Logo').setInputFiles({ name: 'corrupt.png', mimeType: 'image/png', buffer: corruptPng });
  await expect.poll(async () => (await readDraft(page))?.scene.decorations.logos[1]?.imageUrl).toMatch(/^draft-asset:/);
  await closeDrawer(page);
  await openWork(page);
  await update.click();
  await expect(page.getByRole('alert')).toContainText('image could not be validated', { timeout: 25_000 });
  expect(writes).toHaveLength(4);
  expect(original.project.revision).toBe(2);
  await expect(retry).toBeEnabled();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await readDraft(page))?.scene.decorations.logos[1]?.imageUrl).toMatch(/^draft-asset:/);
  // A dirty restored work retains its original ID/base revision on reload.
  await page.reload();
  await openWork(page);
  await expect(update).toBeEnabled();
  expect((await readDraft(page))?.scene.work).toMatchObject({ id: original.project.id, revision: 2, clean: false });
  expect(writes).toHaveLength(4);

  const confirm = page.getByRole('dialog', { name: 'Start a new work?' });
  await newButton.click();
  await confirm.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect((await readDraft(page))?.scene.decorations.logos).toHaveLength(2);
  await newButton.click();
  await confirm.getByRole('button', { name: 'Start new without saving' }).click();
  await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe('');
  expect((await readDraft(page))?.scene.work).toBeUndefined();
  expect((await readDraft(page))?.scene.decorations.logos).toEqual([]);
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await expect(save).toBeEnabled();
  expect(saved.size).toBe(2);

  // Save-and-new must not erase the current work on a rejected save.
  await editTitle(page, 'Third work');
  await openWork(page);
  rejectNextWrite = true;
  await newButton.click();
  await confirm.getByRole('button', { name: 'Save and start new' }).click();
  await expect(confirm.getByRole('alert')).toContainText('Too many cloud requests', { timeout: 25_000 });
  expect((await readDraft(page))?.scene.poem.title).toBe('Third work');
  expect(saved.size).toBe(2);
  await confirm.getByRole('button', { name: 'Save and start new' }).click();
  await expect(confirm).toBeHidden({ timeout: 25_000 });
  await expect.poll(async () => (await readDraft(page))?.scene.poem.title).toBe('');
  expect((await readDraft(page))?.scene.work).toBeUndefined();
  expect(saved.size).toBe(3);
  expect(writes[4].id).toBe(writes[5].id);
  expect(writes[5].base).toBe(0);
  expect(saved.get(writes[5].id)?.project.title).toBe('Third work');
});
