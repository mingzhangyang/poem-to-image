import { expect, test, type Page } from '@playwright/test';

const KEY_A = 'a'.repeat(64);
const KEY_B = 'b'.repeat(64);

const accountShare = (id: string, title: string, galleryStatus: string) => ({
  id, title, author: 'Li Bai',
  publishedAt: '2026-11-27 10:00:00', expiresAt: null, permanent: true, galleryStatus,
  url: '/s/' + id, imageUrl: '/s/' + id + '/image.jpg', cardUrl: '/s/' + id + '/card.jpg',
});

const localShare = (id: string, deleteToken: string, title: string, state: string) => ({
  id, deleteToken, fingerprint: null, expiry: 'never', title, author: 'Du Fu', state,
  createdAt: '2026-11-26T08:00:00.000Z', updatedAt: '2026-11-26T08:00:00.000Z',
});

async function setUp(page: Page, signedIn: boolean) {
  await page.addInitScript((account) => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
    if (account) {
      (window as Window & { __INKPOEM_DEV_TEST_ACCOUNT?: unknown }).__INKPOEM_DEV_TEST_ACCOUNT = {
        userId: 'user_e2e_library', token: 'e2e-token',
      };
    }
  }, signedIn);
  await page.route('**/s/*/*.jpg', (route) => route.fulfill({ status: 404 }));
}

/** Seeds this browser's share library, as if it had published these shares. */
async function seedLocalShares(page: Page, shares: ReturnType<typeof localShare>[]) {
  await page.goto('/about', { waitUntil: 'domcontentloaded' });
  await page.evaluate(async (records) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('inkpoem-share-library', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('shares', { keyPath: 'id' });
    request.onerror = () => reject(new Error('Share library failed to open'));
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('shares', 'readwrite');
      for (const record of records) tx.objectStore('shares').put(record);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(new Error('Seeding failed'));
    };
  }), shares);
}

async function mockAccount(page: Page, shares = [
  accountShare('NEWESTSHARE1', 'Quiet Night Thought', 'listed'), accountShare('OLDERSHARE01', 'Moon Over the Mountain', 'none'),
]) {
  const state = {
    shares,
    revoked: [] as string[],
    claimed: [] as string[],
    listRequests: [] as (string | null)[],
    detailRequests: [] as string[],
    detailFailure: 0,
    holdPage: null as (() => Promise<void>) | null,
    holdOwned: null as (() => Promise<void>) | null,
  };
  await page.route('**/api/shares/entitlements', route => route.fulfill({ json: { ...{ enforced: true, tier: 'free', countLimit: 10, byteLimit: 25_000_000, shareCount: 0,
    usedBytes: 0, reservedCount: 0, reservedBytes: 0, unknownShareCount: 0, unknownAttemptCount: 0,
    cleanupBytes: 0, unknownCleanupCount: 0, allowedExpiries: ['7d', '30d', 'never'], defaultExpiry: '30d', galleryEligible: true }, shareCount: state.shares.length, usedBytes: state.shares.length * 100_000 } }));
  await page.route('**/api/me/shares**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const id = path.split('/')[4];
    if (path.endsWith('/gallery')) {
      const status = request.method() === 'PUT' ? 'listed' : 'none';
      state.shares = state.shares.map((item) => (item.id === id ? { ...item, galleryStatus: status } : item));
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ status, eligible: true }) });
    } else if (path === '/api/me/shares/claim') {
      const ids = (JSON.parse(request.postData() ?? '{}') as { shares: { id: string }[] }).shares.map((share) => share.id);
      state.claimed.push(...ids);
      state.shares = [...ids.map((claimed) => accountShare(claimed, 'Spring View', 'none')), ...state.shares];
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ claimed: ids, ownedElsewhere: [] }) });
    } else if (request.method() === 'DELETE') {
      state.revoked.push(id);
      state.shares = state.shares.filter((item) => item.id !== id);
      await route.fulfill({ contentType: 'application/json', body: '{"revoked":true}' });
    } else if (path === '/api/me/shares/owned') {
      await state.holdOwned?.();
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ owned: state.claimed }) });
    } else if (id) {
      state.detailRequests.push(id);
      const share = state.shares.find((item) => item.id === id);
      await route.fulfill({ contentType: 'application/json', status: state.detailFailure || (share ? 200 : 404),
        body: JSON.stringify(share && !state.detailFailure ? { share } : { code: 'NOT_FOUND' }) });
    } else {
      const cursor = new URL(request.url()).searchParams.get('cursor');
      state.listRequests.push(cursor);
      const offset = cursor ? Number(cursor) : 0;
      const shares = state.shares.slice(offset, offset + 50);
      const nextCursor = offset + 50 < state.shares.length ? String(offset + 50) : null;
      // Capture the page before holding its response, like a server that
      // has already read the rows while a mutation is still in flight.
      const body = JSON.stringify({ shares, nextCursor });
      if (cursor) await state.holdPage?.();
      await route.fulfill({ contentType: 'application/json', body });
    }
  });
  return state;
}

const pagedShares = () => Array.from({ length: 51 }, (_, i) =>
  accountShare('PAGED' + String(i + 1).padStart(7, '0'), 'Artwork ' + (i + 1), 'none'));
const oldestId = 'PAGED0000051';
const missingId = 'FOREIGNSHR01';
const missingText = 'This artwork is not in your account, or it was removed.';

test('account artworks render before slow local ownership reconciliation', async ({ page }) => {
  await setUp(page, true);
  const state = await mockAccount(page);
  await seedLocalShares(page, [localShare('LOCALSHARE01', KEY_A, 'Spring View', 'published')]);
  let finishOwned!: () => void;
  const ownership = new Promise<void>((resolve) => { finishOwned = resolve; });
  state.holdOwned = () => ownership;
  try {
    await page.goto('/library', { waitUntil: 'domcontentloaded' });
    const list = page.getByRole('navigation', { name: 'All artworks' });
    await expect(list.getByRole('link', { name: /Quiet Night Thought/ })).toBeVisible();
    await expect(list.getByRole('link', { name: /Spring View/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add to my account' })).toHaveCount(0);
    finishOwned();
    await expect(list.getByRole('link', { name: /Spring View/ })).toBeVisible();
    expect(state.listRequests).toEqual([null]);
  } finally {
    finishOwned();
  }
});

test('slow ownership reconciliation preserves early collection focus and scroll', async ({ page }) => {
  await setUp(page, true);
  const state = await mockAccount(page, pagedShares());
  const localId = state.shares[0].id;
  state.claimed.push(localId);
  await seedLocalShares(page, [localShare(localId, KEY_A, 'Artwork 1', 'published')]);
  let finishOwned!: () => void;
  const ownership = new Promise<void>((resolve) => { finishOwned = resolve; });
  state.holdOwned = () => ownership;
  try {
    await page.goto('/library', { waitUntil: 'domcontentloaded' });
    const list = page.getByRole('navigation', { name: 'All artworks' });
    const more = list.getByRole('button', { name: 'Load more' });
    await expect(more).toBeDisabled();
    const item = list.getByRole('link', { name: /^Artwork 20\b/ });
    await item.scrollIntoViewIfNeeded();
    await item.focus();
    const before = await page.evaluate(() => window.scrollY);
    expect(before).toBeGreaterThan(0);
    finishOwned();
    await expect(more).toBeEnabled();
    await expect(item).toBeFocused();
    await expect.poll(async () => Math.abs(await page.evaluate(() => window.scrollY) - before)).toBeLessThan(8);
  } finally {
    finishOwned();
  }
});

test('collection uses confirmed thumbnails and direct legacy originals, with eager first row and original detail', async ({ page }) => {
  await setUp(page, true);
  await mockAccount(page, pagedShares().map((share, index) => ({
    ...share, thumbnailUrl: index === 1 ? null : '/s/' + share.id + '/thumb.jpg',
  })));
  const requests: string[] = [];
  // Keep img nodes present with a real tiny response for attribute checks.
  await page.route('**/s/*/*.jpg', (route) => {
    requests.push(new URL(route.request().url()).pathname);
    return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>' });
  });
  await page.goto('/library', { waitUntil: 'domcontentloaded' });
  const first = page.locator('[data-library-artwork="PAGED0000001"] img');
  await expect(first).toHaveAttribute('src', '/s/PAGED0000001/thumb.jpg');
  await expect(first).toHaveAttribute('loading', 'eager');
  await expect(first).toHaveAttribute('fetchpriority', 'high');
  await expect(page.locator('[data-library-artwork="PAGED0000050"] img')).toHaveAttribute('loading', 'lazy');
  await expect.poll(() => requests.includes('/s/PAGED0000001/thumb.jpg')).toBe(true);
  const legacy = page.locator('[data-library-artwork="PAGED0000002"] img');
  await expect(legacy).toHaveAttribute('src', '/s/PAGED0000002/image.jpg');
  await expect.poll(() => requests.includes('/s/PAGED0000002/image.jpg')).toBe(true);
  expect(requests.every((path) => path.endsWith('/thumb.jpg') || path === '/s/PAGED0000002/image.jpg')).toBe(true);
  await page.locator('[data-library-artwork="PAGED0000001"]').click();
  await expect(page.getByRole('article').getByRole('img')).toHaveAttribute('src', '/s/PAGED0000001/image.jpg');
});

test('older account artwork survives pagination, refresh and direct navigation', async ({ page }) => {
  await setUp(page, true);
  const state = await mockAccount(page, pagedShares());
  await page.goto('/library', { waitUntil: 'domcontentloaded' });
  const list = page.getByRole('navigation', { name: 'All artworks' });
  await expect(list.getByRole('link', { name: /^Artwork 1\b/ })).toBeVisible();
  await expect(list.getByRole('link', { name: /^Artwork 51\b/ })).toHaveCount(0);
  await list.getByRole('button', { name: 'Load more' }).click();
  await list.getByRole('link', { name: /^Artwork 51\b/ }).click();
  const detail = page.getByRole('article');
  await expect(detail.getByRole('heading', { name: 'Artwork 51' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp('/library/' + oldestId + '$'));
  expect(state.listRequests).toEqual([null, '50']);
  expect(state.detailRequests).toEqual([]);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(detail.getByRole('heading', { name: 'Artwork 51' })).toBeVisible();
  await expect(page.getByText(missingText)).toHaveCount(0);
  expect(state.listRequests).toEqual([null, '50', null]);
  expect(state.detailRequests).toEqual([oldestId]);
  await expect(list).toHaveCount(0);

  await page.goto('/library/' + oldestId, { waitUntil: 'domcontentloaded' });
  await expect(detail.getByRole('heading', { name: 'Artwork 51' })).toBeVisible();
  expect(state.listRequests).toEqual([null, '50', null, null]);
  expect(state.detailRequests).toEqual([oldestId, oldestId]);
  await page.getByRole('link', { name: 'All artworks' }).click();
  await expect(page).toHaveURL(/\/library$/);
  await list.getByRole('button', { name: 'Load more' }).click();
  await expect(list.getByRole('button', { name: 'Load more' })).toHaveCount(0);
  await expect(list.getByRole('link', { name: /^Artwork 51\b/ })).toHaveCount(1);
  expect(state.listRequests).toEqual([null, '50', null, null, '50']);
});

test('a direct artwork lookup distinguishes a transient failure from not found', async ({ page }) => {
  await setUp(page, true);
  const state = await mockAccount(page, [...pagedShares(), accountShare('PAGED0000052', 'Artwork 52', 'none')]);
  state.detailFailure = 503;
  await page.goto('/library/' + oldestId, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('alert').getByText('HTTP_503')).toBeVisible();
  await expect(page.getByText(missingText)).toHaveCount(0);
  state.detailFailure = 0;
  await page.getByRole('button', { name: 'Try again' }).click();
  const detail = page.getByRole('article');
  await expect(detail.getByRole('heading', { name: 'Artwork 51' })).toBeVisible();
  expect(state.listRequests).toEqual([null]);
  expect(state.detailRequests).toEqual([oldestId, oldestId]);

  await detail.getByRole('button', { name: 'Submit to gallery' }).click();
  await expect(detail.getByText('Public gallery: In the gallery')).toBeVisible();
  await detail.getByRole('button', { name: 'Delete artwork' }).click();
  await detail.getByRole('button', { name: 'Confirm deletion', exact: true }).click();
  await expect(page).not.toHaveURL(new RegExp('/library/' + oldestId + '$'));
  expect(state.revoked).toEqual([oldestId]);

  await page.goto('/library/' + missingId, { waitUntil: 'domcontentloaded' });
  await expect(page.getByText(missingText)).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  expect(state.detailRequests.at(-1)).toBe(missingId);
});

for (const operation of ['revoke', 'submit', 'withdraw'] as const) {
  test(`delayed pagination cannot undo a successful ${operation} of a deep-linked artwork`, async ({ page }) => {
    await setUp(page, true);
    const shares = [...pagedShares(), accountShare('PAGED0000052', 'Artwork 52', 'none')];
    if (operation === 'withdraw') shares[50]!.galleryStatus = 'listed';
    const state = await mockAccount(page, shares);
    let releasePage!: () => void;
    const heldPage = new Promise<void>((resolve) => { releasePage = resolve; });
    state.holdPage = () => heldPage;

    await page.goto('/library/' + oldestId, { waitUntil: 'domcontentloaded' });
    const list = page.getByRole('navigation', { name: 'All artworks' });
    const detail = page.getByRole('article');
    const oldest = list.getByRole('link', { name: /^Artwork 51\b/ });
    await expect(detail.getByRole('heading', { name: 'Artwork 51' })).toBeVisible();
    expect(state.detailRequests).toEqual([oldestId]);
    await expect(list).toHaveCount(0);
    await page.getByRole('link', { name: 'All artworks' }).click();
    await expect(list.getByRole('link', { name: /^Artwork 52\b/ })).toHaveCount(0);

    const expectedStatus = operation === 'submit' ? 'In the gallery' : 'Not submitted';
    try {
      await list.getByRole('button', { name: 'Load more' }).click();
      await expect.poll(() => state.listRequests).toEqual([null, '50']);
      // Back opens the independently fetched artwork while the older page is in flight.
      await page.goBack();
      await expect(detail.getByRole('heading', { name: 'Artwork 51' })).toBeVisible();
      if (operation === 'revoke') {
        await detail.getByRole('button', { name: 'Delete artwork' }).click();
        await detail.getByRole('button', { name: 'Confirm deletion', exact: true }).click();
        await expect(page).toHaveURL(/\/library$/);
        expect(state.revoked).toEqual([oldestId]);
        await expect(oldest).toHaveCount(0);
      } else {
        await detail.getByRole('button', { name: operation === 'submit' ? 'Submit to gallery' : 'Withdraw from gallery' }).click();
        await expect(detail.getByText('Public gallery: ' + expectedStatus)).toBeVisible();
        await page.getByRole('link', { name: 'All artworks' }).click();
      }
    } finally {
      releasePage();
    }

    // A second row proves the delayed page was actually merged, not discarded.
    await expect(list.getByRole('link', { name: /^Artwork 52\b/ })).toBeVisible();
    await expect(list.getByRole('button', { name: 'Load more' })).toHaveCount(0);
    if (operation === 'revoke') {
      await expect(oldest).toHaveCount(0);
      await expect(page).toHaveURL(/\/library$/);
    } else {
      await expect(oldest).toHaveCount(1);
      await oldest.click();
      await expect(detail.getByText('Public gallery: ' + expectedStatus)).toBeVisible();
      await expect(detail.getByRole('button', { name: operation === 'submit' ? 'Withdraw from gallery' : 'Submit to gallery' })).toBeEnabled();
    }
  });
}

test('signed-in creators manage account shares in a standalone detail view', async ({ page }) => {
  await setUp(page, true);
  const state = await mockAccount(page);
  await page.goto('/library', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Public links', level: 1 })).toBeVisible();
  const list = page.getByRole('navigation', { name: 'All artworks' });
  await expect(list.getByRole('link', { name: /Quiet Night Thought/ })).toBeVisible();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByRole('article')).toHaveCount(0);

  await list.getByRole('link', { name: /Moon Over the Mountain/ }).click();
  await expect(page).toHaveURL(/\/library\/OLDERSHARE01$/);
  const detail = page.getByRole('article');
  await expect(detail.getByRole('heading', { name: 'Moon Over the Mountain' })).toBeVisible();
  await expect(detail.getByRole('textbox', { name: 'Share link' })).toHaveValue('http://127.0.0.1:3000/s/OLDERSHARE01');
  await expect(list).toHaveCount(0);

  await detail.getByRole('button', { name: 'Submit to gallery' }).click();
  await expect(detail.getByText('Public gallery: In the gallery')).toBeVisible();

  await detail.getByRole('button', { name: 'Delete artwork' }).click();
  await detail.getByRole('button', { name: 'Confirm deletion', exact: true }).click();
  await expect(page).toHaveURL(/\/library$/);
  expect(state.revoked).toEqual(['OLDERSHARE01']);
  await expect(list.getByRole('link', { name: /Moon Over the Mountain/ })).toHaveCount(0);
  await expect(list.getByRole('link', { name: /Quiet Night Thought/ })).toBeVisible();
  expect(state.listRequests).toEqual([null]);
});

test('layout preference, pagination and scroll survive navigation and reload', async ({ page }, testInfo) => {
  await setUp(page, true);
  const state = await mockAccount(page, pagedShares());
  await page.goto('/library', { waitUntil: 'domcontentloaded' });
  const list = page.getByRole('navigation', { name: 'All artworks' });
  const cards = list.getByRole('button', { name: 'Cards' });
  const rows = list.getByRole('button', { name: 'List', exact: true });
  await expect(cards).toHaveAttribute('aria-pressed', 'true');
  const grid = list.locator('ul[data-view="grid"]');
  const expectedColumns = testInfo.project.name === 'chromium-mobile' ? 2 : 4;
  await expect.poll(() => grid.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(expectedColumns);
  await expect(list.getByRole('link', { name: /^Artwork 1\b/ })).toContainText('Li Bai');
  await expect(list.getByRole('link', { name: /^Artwork 1\b/ })).toContainText('Link only');
  await rows.click();
  await expect(rows).toHaveAttribute('aria-pressed', 'true');
  await expect(list.locator('ul[data-view="list"]')).toBeVisible();
  await list.getByRole('button', { name: 'Load more' }).click();
  const oldest = list.getByRole('link', { name: /^Artwork 51\b/ });
  await oldest.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(0);
  await oldest.click();
  await expect(page.getByRole('article').getByRole('heading', { name: 'Artwork 51' })).toBeVisible();
  await expect(list).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.getByRole('link', { name: 'All artworks' }).click();
  await expect(oldest).toBeVisible();
  await expect(rows).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => Math.abs(await page.evaluate(() => window.scrollY) - before)).toBeLessThan(8);
  // A second collection entry must not overwrite the first one's position.
  const other = list.getByRole('link', { name: /^Artwork 15\b/ });
  await other.scrollIntoViewIfNeeded();
  const second = await page.evaluate(() => window.scrollY);
  expect(Math.abs(second - before)).toBeGreaterThan(100);
  await other.click();
  await expect(page.getByRole('article').getByRole('heading', { name: 'Artwork 15' })).toBeFocused();
  await page.goBack();
  await expect(other).toBeFocused();
  await expect.poll(async () => Math.abs(await page.evaluate(() => window.scrollY) - second)).toBeLessThan(8);
  await page.goBack();
  await expect(page.getByRole('article').getByRole('heading', { name: 'Artwork 51' })).toBeFocused();
  await page.goBack();
  await expect(oldest).toBeFocused();
  await expect.poll(async () => Math.abs(await page.evaluate(() => window.scrollY) - before)).toBeLessThan(8);

  // Scrolling a restored entry and leaving via Forward must save the new offset.
  const changed = before - 150;
  await page.evaluate((y) => window.scrollTo(0, y), changed);
  await expect.poll(async () => Math.abs(await page.evaluate(() => window.scrollY) - changed)).toBeLessThan(8);
  await page.goForward();
  await expect(page.getByRole('article').getByRole('heading', { name: 'Artwork 51' })).toBeFocused();
  await page.goForward();
  await expect.poll(async () => Math.abs(await page.evaluate(() => window.scrollY) - second)).toBeLessThan(8);
  await page.goBack();
  await expect(page.getByRole('article').getByRole('heading', { name: 'Artwork 51' })).toBeFocused();
  await page.goBack();
  await expect(oldest).toBeFocused();
  await expect.poll(async () => Math.abs(await page.evaluate(() => window.scrollY) - changed)).toBeLessThan(8);
  expect(state.listRequests).toEqual([null, '50']);
  expect(state.detailRequests).toEqual([]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(rows).toHaveAttribute('aria-pressed', 'true');
  await expect(list.locator('ul[data-view="list"]')).toBeVisible();
  await cards.click();
  await expect(cards).toHaveAttribute('aria-pressed', 'true');
  await expect(grid).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('keyboard navigation restores the originating artwork and direct entry falls back to the collection heading', async ({ page }) => {
  await setUp(page, true);
  await mockAccount(page, pagedShares());
  await page.goto('/library', { waitUntil: 'domcontentloaded' });
  const list = page.getByRole('navigation', { name: 'All artworks' });
  const item = list.getByRole('link', { name: /^Artwork 20\b/ });
  await item.focus();
  await page.keyboard.press('Enter');
  const detail = page.getByRole('article');
  await expect(detail.getByRole('heading', { name: 'Artwork 20' })).toBeFocused();
  const back = page.getByRole('link', { name: 'All artworks' });
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(item).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(list.getByRole('button', { name: 'Artwork actions: Artwork 20', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(list.getByRole('link', { name: /^Artwork 21\b/ })).toBeFocused();

  await page.goto('/library/' + oldestId, { waitUntil: 'domcontentloaded' });
  await expect(detail.getByRole('heading', { name: 'Artwork 51' })).toBeFocused();
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Public links', level: 1 })).toBeFocused();
});

test('signed in, browser-only shares are listed separately and can be added to the account', async ({ page }) => {
  await setUp(page, true);
  const state = await mockAccount(page);
  await page.route('**/api/shares/LOCALSHARE01', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ id: 'LOCALSHARE01', title: 'Spring View', imageUrl: '/s/LOCALSHARE01/image.jpg' }),
  }));
  await seedLocalShares(page, [
    localShare('LOCALSHARE01', KEY_A, 'Spring View', 'published'),
    localShare('PENDINGSHR01', KEY_B, 'Unconfirmed', 'pending'),
  ]);
  await page.goto('/library', { waitUntil: 'domcontentloaded' });
  const list = page.getByRole('navigation', { name: 'All artworks' });
  await expect(list.getByRole('heading', { name: 'Account artworks' })).toBeVisible();
  const browserOnly = list.getByRole('region', { name: 'Shares saved only in this browser' });
  await expect(browserOnly.getByRole('link', { name: /Unconfirmed/ })).toBeVisible();
  await browserOnly.getByRole('link', { name: /Spring View/ }).click();

  const detail = page.getByRole('article');
  await expect(detail.getByRole('heading', { name: 'Spring View' })).toBeVisible();
  await expect(detail.getByRole('img', { name: 'Spring View' })).toHaveAttribute('src', '/s/LOCALSHARE01/image.jpg');
  await detail.getByRole('button', { name: 'Add to my account' }).click();
  // The share moves into the account group and stays open.
  await expect(page.getByRole('article').getByText('Public gallery: Not submitted')).toBeVisible();
  expect(state.claimed).toEqual(['LOCALSHARE01']);
  await expect(page).toHaveURL(/\/library\/LOCALSHARE01$/);
  await page.goto('/library', { waitUntil: 'domcontentloaded' });
  await expect(list.getByRole('region', { name: 'Account artworks' }).getByRole('link', { name: /Spring View/ })).toBeVisible();
  await expect(browserOnly.getByRole('link', { name: /Spring View/ })).toHaveCount(0);

  // A share whose publication is unconfirmed offers recovery, not a preview or a claim.
  await page.goto('/library/PENDINGSHR01', { waitUntil: 'domcontentloaded' });
  const pending = page.getByRole('article');
  await expect(pending.getByText('No preview until the publication is confirmed. Check its status, or remove it.')).toBeVisible();
  await expect(pending.getByRole('button', { name: 'Check status' })).toBeVisible();
  await expect(pending.getByRole('button', { name: 'Add to my account' })).toHaveCount(0);
});

test('signed out, the library lists and removes this browser\'s shares', async ({ page }) => {
  await setUp(page, false);
  let deleted = '';
  await page.route('**/api/shares/LOCALSHARE01', async (route) => {
    if (route.request().method() === 'DELETE') {
      deleted = route.request().headers()['x-share-delete-token'] ?? '';
      await route.fulfill({ contentType: 'application/json', body: '{"revoked":true}' });
    } else {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ id: 'LOCALSHARE01', title: 'Spring View', imageUrl: 'https://evil.example/x.jpg' }),
      });
    }
  });
  const accountCalls: string[] = [];
  await page.route('**/api/me/**', async (route) => {
    accountCalls.push(route.request().url());
    await route.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
  });
  await seedLocalShares(page, [localShare('LOCALSHARE01', KEY_A, 'Spring View', 'published')]);
  await page.goto('/library/LOCALSHARE01', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText(/Signed out, the library shows the artworks published in this browser/)).toBeVisible();
  const detail = page.getByRole('article');
  await expect(detail.getByRole('heading', { name: 'Spring View' })).toBeVisible();
  // A foreign image URL from the metadata is never loaded.
  await expect(detail.getByRole('img')).toHaveCount(0);
  await expect(detail.getByRole('button', { name: 'Add to my account' })).toHaveCount(0);

  const copyKey = detail.getByRole('button', { name: 'Copy private removal key' });
  await expect(copyKey).toBeHidden();
  await detail.getByText('Back up removal key (for another device)').click();
  await expect(copyKey).toBeVisible();

  await detail.getByRole('button', { name: 'Delete artwork' }).click();
  await detail.getByRole('button', { name: 'Confirm deletion', exact: true }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByText('No saved shares yet.')).toBeVisible();
  expect(deleted).toBe(KEY_A);
  expect(accountCalls).toEqual([]);
});

test('an unknown share ID says it is not in the library', async ({ page }) => {
  await setUp(page, true);
  await mockAccount(page);
  await page.goto('/library/MISSINGSHARE', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('This artwork is not in your account, or it was removed.')).toBeVisible();
});

for (const view of ['Cards', 'List'] as const) {
  test(`local removal in ${view} works without a network and survives reload`, async ({ page }) => {
    await setUp(page, false);
    const id = 'LOCALSHARE01';
    await seedLocalShares(page, [
      localShare(id, KEY_A, 'Expired artwork', 'expired'),
      localShare('LOCALSHARE02', KEY_B, 'Keep me', 'pending'),
    ]);
    const deletes: string[] = [];
    await page.route('**/api/shares/**', async (route) => {
      if (route.request().method() === 'DELETE') deletes.push(route.request().url());
      await route.abort();
    });
    await page.goto('/library', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: view, exact: true }).click();
    const row = page.locator('li').filter({ has: page.getByRole('link', { name: /Expired artwork/ }) });
    await row.getByRole('button', { name: 'Artwork actions: Expired artwork' }).click();
    await row.getByRole('button', { name: 'Remove from this device' }).click();
    await row.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Remove from this device' }).click();
    await expect(row.getByText(/may lose the ability to delete it online/)).toBeVisible();
    await row.getByRole('button', { name: 'Confirm local removal' }).click();
    await expect(page.getByRole('link', { name: /Expired artwork/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Keep me/ })).toBeVisible();
    expect(deletes).toEqual([]);
    // A stale legacy key must not recreate the removed record.
    await page.evaluate(({ id, token }) => localStorage.setItem('inkpoem.share.owner.' + id, token), { id, token: KEY_A });
    await page.reload();
    await expect(page.getByRole('link', { name: /Keep me/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Expired artwork/ })).toHaveCount(0);
    const record = await page.evaluate(async (id) => new Promise<Record<string, unknown>>((resolve, reject) => {
      const open = indexedDB.open('inkpoem-share-library', 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const request = db.transaction('shares', 'readonly').objectStore('shares').get(id);
        request.onsuccess = () => { db.close(); resolve(request.result); };
        request.onerror = () => { db.close(); reject(request.error); };
      };
    }), id);
    expect(record).toMatchObject({ id, state: 'forgotten', deleteToken: '', fingerprint: null, title: '', author: '' });
    expect(await page.evaluate((id) => localStorage.getItem('inkpoem.share.owner.' + id), id)).toBeNull();
  });
}

test('failed permanent deletion keeps the local record until explicitly removed', async ({ page }) => {
  await setUp(page, false);
  const id = 'LOCALSHARE01';
  await seedLocalShares(page, [localShare(id, KEY_A, 'Pending artwork', 'pending')]);
  await page.route('**/api/shares/' + id, (route) => route.fulfill({ status: 503, body: '{}' }));
  await page.goto('/library/' + id, { waitUntil: 'domcontentloaded' });
  const detail = page.getByRole('article');
  await detail.getByRole('button', { name: 'Delete artwork' }).click();
  await detail.getByRole('button', { name: 'Confirm deletion' }).click();
  await expect(page.getByRole('alert')).toContainText('Could not remove the public artwork');
  await expect(detail.getByRole('heading', { name: 'Pending artwork' })).toBeVisible();
  await detail.getByRole('button', { name: 'Remove from this device' }).click();
  await detail.getByRole('button', { name: 'Confirm local removal' }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByText('No saved shares yet.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('No saved shares yet.')).toBeVisible();
});

test('account artwork can be permanently deleted from the collection', async ({ page }) => {
  await setUp(page, true);
  const state = await mockAccount(page);
  await page.goto('/library', { waitUntil: 'domcontentloaded' });
  const row = page.locator('li').filter({ has: page.getByRole('link', { name: /Quiet Night Thought/ }) });
  await row.getByRole('button', { name: 'Artwork actions: Quiet Night Thought' }).click();
  await expect(row.getByRole('button', { name: 'Remove from this device' })).toHaveCount(0);
  await row.getByRole('button', { name: 'Delete artwork' }).click();
  await row.getByRole('button', { name: 'Confirm deletion' }).click();
  await expect(page.getByRole('link', { name: /Quiet Night Thought/ })).toHaveCount(0);
  expect(state.revoked).toEqual(['NEWESTSHARE1']);
  await page.reload();
  await expect(page.getByRole('link', { name: /Moon Over the Mountain/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Quiet Night Thought/ })).toHaveCount(0);
});

test('signed-in local detail removal returns to the collection when account loading fails', async ({ page }) => {
  await setUp(page, true);
  const id = 'LOCALSHARE01';
  await seedLocalShares(page, [
    localShare(id, KEY_A, 'Offline artwork', 'pending'),
    localShare('LOCALSHARE02', KEY_B, 'Keep me', 'pending'),
  ]);
  const deletes: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'DELETE') deletes.push(request.url());
  });
  await page.route('**/api/me/shares**', (route) => route.fulfill({
    status: 503, contentType: 'application/json', body: '{}',
  }));
  await page.goto('/library/' + id, { waitUntil: 'domcontentloaded' });
  const detail = page.getByRole('article');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(detail.getByRole('heading', { name: 'Offline artwork' })).toBeVisible();
  await detail.getByRole('button', { name: 'Remove from this device' }).click();
  await detail.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(detail.getByRole('heading', { name: 'Offline artwork' })).toBeVisible();
  await detail.getByRole('button', { name: 'Remove from this device' }).click();
  await detail.getByRole('button', { name: 'Confirm local removal' }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByRole('link', { name: /Keep me/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Offline artwork/ })).toHaveCount(0);
  await expect(page.getByRole('alert')).toBeVisible();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('link', { name: /Keep me/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Offline artwork/ })).toHaveCount(0);
  expect(deletes).toEqual([]);
});


test('public Library shows account usage without truncating existing shares', async ({ page }) => {
  await setUp(page, true);
  await mockAccount(page, Array.from({ length: 12 }, (_, i) => accountShare('QUOTA' + String(i).padStart(7, '0'), 'Existing ' + i, 'none')));
  await page.goto('/library');
  await expect(page.getByTestId('public-share-usage')).toContainText('12 / 10');
  await expect(page.getByText('Existing 11', { exact: true })).toBeVisible();
});
