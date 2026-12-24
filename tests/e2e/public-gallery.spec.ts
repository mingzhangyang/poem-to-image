import { expect, test, type Page } from '@playwright/test';

function multipartValue(payload: Buffer | null, field: string): string {
  const text = payload?.toString('latin1') ?? '';
  const match = new RegExp('name="' + field + '"\r\n\r\n([^\r\n]+)').exec(text);
  expect(match, 'Missing multipart field: ' + field).not.toBeNull();
  return match![1];
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
  });
  await page.route('**/api/billing/packages', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: '{"packages":[]}' });
  });
});

async function openPublishDialog(page: Page, isMobile: boolean) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  if (isMobile) await page.getByRole('button', { name: 'Works', exact: true }).click();
  else await page.getByRole('button', { name: /Export & Share/ }).click();
  await page.getByRole('dialog', { name: /Export|Works/ }).getByRole('button', { name: 'Publish shareable link' }).click();
  const dialog = page.getByRole('dialog', { name: 'Publish this artwork' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function mockPublish(page: Page, authorization: string | undefined, expiry: '7d' | 'never') {
  const published = { id: '', token: '' };
  await page.route('**/api/shares', async (route) => {
    const bytes = route.request().postDataBuffer();
    expect(route.request().headers().authorization).toBe(authorization);
    expect(multipartValue(bytes, 'expiry')).toBe(expiry);
    published.id = multipartValue(bytes, 'id');
    published.token = multipartValue(bytes, 'deleteToken');
    await route.fulfill({
      status: 201, contentType: 'application/json',
      body: JSON.stringify({ id: published.id, url: 'http://127.0.0.1:3000/s/' + published.id, deleteToken: published.token }),
    });
  });
  return published;
}

test('anonymous creators publish without an account and are not offered the gallery', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const published = await mockPublish(page, undefined, '7d');
  const accountCalls: string[] = [];
  await page.route('**/api/me/**', async (route) => {
    accountCalls.push(route.request().url());
    await route.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
  });

  const dialog = await openPublishDialog(page, testInfo.project.name === 'chromium-mobile');
  const expiry = dialog.getByRole('combobox');
  await expect(expiry).toBeDisabled();
  await expect(expiry).toHaveValue('7d');
  await expect(expiry.locator('option')).toHaveCount(1);
  await expect(dialog.getByRole('checkbox', { name: /Also publish in the public gallery/ })).toBeDisabled();
  await expect(dialog.getByText('Sign in to submit artworks to the public gallery.')).toBeVisible();

  await dialog.getByRole('button', { name: 'Publish artwork', exact: true }).click();
  const done = page.getByRole('dialog', { name: 'Your artwork is published' });
  await expect(done).toBeVisible({ timeout: 45_000 });
  await expect(done.getByText('You can remove this share at any time from the Library in this browser.')).toBeVisible();

  await done.getByRole('button', { name: 'Library' }).click();
  const library = page.getByRole('dialog', { name: 'Library' });
  await expect(library.getByText(/Sign in before publishing to keep artworks in your account/)).toBeVisible();
  // The removal key stays available, but out of the way.
  const copyKey = library.getByRole('button', { name: 'Copy private removal key' });
  await expect(copyKey).toBeHidden();
  await library.getByText('Back up removal key (for another device)').click();
  await expect(copyKey).toBeVisible();
  expect(published.id).toMatch(/^[A-Za-z0-9_-]{12}$/);
  expect(accountCalls).toEqual([]);
});

test('signed-in creators save shares to their account and can submit them to the gallery', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    (window as Window & { __INKPOEM_DEV_TEST_ACCOUNT?: unknown }).__INKPOEM_DEV_TEST_ACCOUNT = {
      userId: 'user_e2e_gallery', token: 'e2e-token',
    };
  });
  await page.route('**/api/me', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ userId: 'user_e2e_gallery', email: null, balance: 0 }),
  }));
  await page.route('**/api/templates', (route) => route.fulfill({ contentType: 'application/json', body: '{"templates":[]}' }));
  await page.route('**/api/billing/**', (route) => route.fulfill({ contentType: 'application/json', body: '{"packages":[],"balance":0,"items":[]}' }));
  await page.route('**/api/shares/entitlements', route => {
    expect(route.request().headers().authorization).toBe('Bearer e2e-token');
    return route.fulfill({ json: {
      enforced: true, tier: 'free', countLimit: 10, byteLimit: 25_000_000, shareCount: 0,
      usedBytes: 0, reservedCount: 0, reservedBytes: 0, unknownShareCount: 0, unknownAttemptCount: 0,
      cleanupBytes: 0, unknownCleanupCount: 0, allowedExpiries: ['7d', '30d', 'never'], defaultExpiry: '30d', galleryEligible: true,
    } });
  });
  const published = await mockPublish(page, 'Bearer e2e-token', 'never');
  const calls: { method: string; path: string; auth: string | undefined; body: string | null }[] = [];
  let galleryStatus = 'none';
  let claimedOnce = false;
  await page.route('**/api/me/shares**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    calls.push({ method: request.method(), path, auth: request.headers().authorization, body: request.postData() });
    if (path === '/api/me/shares/claim') {
      claimedOnce = true;
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ claimed: [published.id] }) });
    } else if (path === '/api/me/shares/owned') {
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ owned: claimedOnce ? [published.id] : [] }) });
    } else if (path.endsWith('/gallery')) {
      galleryStatus = request.method() === 'PUT' ? 'listed' : 'none';
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: galleryStatus, eligible: true }) });
    } else {
      // Two pages: the published share, then an older one behind the cursor.
      const cursor = new URL(request.url()).searchParams.get('cursor');
      const share = (id: string, title: string, status: string) => ({
        id, title, author: 'William Shakespeare',
        publishedAt: '2026-11-27 10:00:00', expiresAt: null, permanent: true, galleryStatus: status,
        url: '/s/' + id, imageUrl: '/s/' + id + '/image.png', cardUrl: '/s/' + id + '/card.jpg',
      });
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify(cursor === 'page-2'
          ? { shares: [share('OLDERSHARE01', 'An older poem', 'none')], nextCursor: null }
          : { shares: [share(published.id, 'Sonnet 18', galleryStatus)], nextCursor: 'page-2' }),
      });
    }
  });
  await page.route('**/s/*/card.jpg', (route) => route.fulfill({ status: 404 }));

  const dialog = await openPublishDialog(page, testInfo.project.name === 'chromium-mobile');
  const optIn = dialog.getByRole('checkbox', { name: /Also publish in the public gallery/ });
  // Wait for the verified free-tier policy before testing its default.
  await expect(dialog.getByRole('combobox')).toBeEnabled();
  await expect(dialog.getByRole('combobox')).toHaveValue('30d');
  // The default one-month expiry cannot be listed.
  await expect(optIn).toBeDisabled();
  await expect(dialog.getByText('Only shares that never expire can be submitted to the gallery.')).toBeVisible();
  await dialog.getByRole('combobox').selectOption('never');
  await optIn.check();

  await dialog.getByRole('button', { name: 'Publish artwork', exact: true }).click();
  const done = page.getByRole('dialog', { name: 'Your artwork is published' });
  await expect(done).toBeVisible({ timeout: 45_000 });
  await expect(done.getByText('Saved to your account. You can manage it on any device.')).toBeVisible();
  await expect(done.getByText(/Published in the public gallery/)).toBeVisible();

  const claim = calls.find((call) => call.path === '/api/me/shares/claim');
  expect(claim?.auth).toBe('Bearer e2e-token');
  expect(JSON.parse(claim!.body!)).toEqual({ shares: [{ id: published.id, deleteToken: published.token }] });
  expect(calls.some((call) => call.method === 'PUT' && call.path === '/api/me/shares/' + published.id + '/gallery')).toBe(true);
  expect(calls.every((call) => !call.path.includes(published.token))).toBe(true);

  await done.getByRole('button', { name: 'Library' }).click();
  const library = page.getByRole('dialog', { name: 'Library' });
  await expect(library.getByRole('heading', { name: 'Public links' })).toBeVisible();
  await expect(library.getByText('Public gallery: In the gallery')).toBeVisible();
  // The account share is not listed again as a browser-only share.
  await expect(library.getByText('Shares saved only in this browser')).toBeHidden();
  await library.getByRole('button', { name: 'Withdraw from gallery' }).click();
  await expect(library.getByText('Public gallery: Not submitted')).toBeVisible();
  await library.getByRole('button', { name: 'Load more' }).click();
  await expect(library.getByText('An older poem')).toBeVisible();
  await expect(library.getByRole('button', { name: 'Load more' })).toBeHidden();
});

for (const { width, eagerCount } of [
  { width: 390, eagerCount: 1 },
  { width: 768, eagerCount: 2 },
  { width: 1280, eagerCount: 3 },
]) {
  test(`the gallery page prioritizes only the first row and loads more at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const item = (id: string, title: string, thumbnailUrl: string | null = null) => ({
      id, title, author: 'Poet', listedAt: '2026-11-27 10:00:00',
      url: '/s/' + id, imageUrl: '/s/' + id + '/image.png', cardUrl: '/s/' + id + '/card.jpg', thumbnailUrl,
    });
    await page.route('**/s/*/card.jpg', (route) => route.fulfill({ status: 404 }));
    await page.route('**/s/*/thumb.jpg', (route) => route.fulfill({ status: 404 }));
    await page.route('**/api/gallery*', async (route) => {
      const cursor = new URL(route.request().url()).searchParams.get('cursor');
      const body = cursor === 'next'
        ? { items: [item('EEEEEEEEEEEE', 'Fifth', '/s/EEEEEEEEEEEE/thumb.jpg')], nextCursor: null }
        : { items: [
          item('AAAAAAAAAAAA', 'First', '/s/AAAAAAAAAAAA/thumb.jpg'),
          item('BBBBBBBBBBBB', '', 'https://example.invalid/thumb.jpg'),
          item('CCCCCCCCCCCC', 'Third'),
          item('DDDDDDDDDDDD', 'Fourth', '/s/DDDDDDDDDDDD/thumb.jpg'),
        ], nextCursor: 'next' };
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    });

    await page.goto('/gallery');
    await expect(page.getByRole('heading', { name: 'Public gallery' })).toBeVisible();
    const links = page.locator('main ul a');
    await expect(links).toHaveCount(4);
    await expect(links.first()).toHaveAttribute('href', '/s/AAAAAAAAAAAA');
    await expect(links.nth(1)).toContainText('Untitled');
    await expect(links.first().locator('img')).toHaveAttribute('src', '/s/AAAAAAAAAAAA/thumb.jpg');
    await expect(links.nth(1).locator('img')).toHaveAttribute('src', '/s/BBBBBBBBBBBB/card.jpg');
    await expect(links.nth(2).locator('img')).toHaveAttribute('src', '/s/CCCCCCCCCCCC/card.jpg');
    await expect(links.nth(3).locator('img')).toHaveAttribute('src', '/s/DDDDDDDDDDDD/thumb.jpg');
    for (let index = 0; index < 4; index++) {
      const image = links.nth(index).locator('img');
      await expect(image).toHaveAttribute('loading', index < eagerCount ? 'eager' : 'lazy');
      await expect(image).toHaveAttribute('fetchpriority', index === 0 ? 'high' : 'auto');
    }

    await page.getByRole('button', { name: 'Load more' }).click();
    await expect(links).toHaveCount(5);
    const appended = links.nth(4);
    await expect(appended).toHaveAttribute('href', '/s/EEEEEEEEEEEE');
    await expect(appended.locator('img')).toHaveAttribute('src', '/s/EEEEEEEEEEEE/thumb.jpg');
    await expect(appended.locator('img')).toHaveAttribute('loading', 'lazy');
    await expect(appended.locator('img')).toHaveAttribute('fetchpriority', 'auto');
    await expect(page.getByRole('button', { name: 'Load more' })).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test('after signing in, shares published anonymously in this browser can be added to the account', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'chromium-mobile', 'Account page flow is the same on mobile');
  test.setTimeout(90_000);
  const published = await mockPublish(page, undefined, '7d');
  const dialog = await openPublishDialog(page, false);
  await dialog.getByRole('button', { name: 'Publish artwork', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Your artwork is published' })).toBeVisible({ timeout: 45_000 });

  // Sign in (the dev-only test account is read when the app loads).
  await page.addInitScript(() => {
    (window as Window & { __INKPOEM_DEV_TEST_ACCOUNT?: unknown }).__INKPOEM_DEV_TEST_ACCOUNT = {
      userId: 'user_e2e_claim', token: 'e2e-token',
    };
  });
  await page.route('**/api/me', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ userId: 'user_e2e_claim', email: null, balance: 0 }),
  }));
  await page.route('**/api/billing/**', (route) => route.fulfill({ contentType: 'application/json', body: '{"packages":[],"balance":0,"items":[]}' }));
  let claimed = false;
  let claimBody: unknown = null;
  await page.route('**/api/me/shares**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/me/shares/owned') {
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ owned: claimed ? [published.id] : [] }) });
      return;
    }
    if (path === '/api/me/shares/claim') {
      claimBody = JSON.parse(route.request().postData() ?? 'null');
      claimed = true;
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ claimed: [published.id] }) });
      return;
    }
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ nextCursor: null, shares: claimed ? [{
        id: published.id, title: 'Sonnet 18', author: '', publishedAt: '2026-11-27 10:00:00', expiresAt: '2026-12-27 10:00:00',
        permanent: false, galleryStatus: 'none',
        url: '/s/' + published.id, imageUrl: '/s/' + published.id + '/image.png', cardUrl: '/s/' + published.id + '/card.jpg',
      }] : [] }),
    });
  });
  await page.route('**/s/*/card.jpg', (route) => route.fulfill({ status: 404 }));

  await page.goto('/account');
  await expect(page.getByRole('heading', { name: 'Public links' })).toBeVisible();
  await expect(page.getByText(/Artworks this browser published without an account: 1\./)).toBeVisible();
  await page.getByRole('button', { name: 'Add to my account' }).click();
  await expect(page.getByText('Sonnet 18')).toBeVisible();
  await expect(page.getByText(/Artworks this browser published without an account/)).toBeHidden();
  // A one-month share stays manageable but cannot go to the gallery.
  await expect(page.getByText('Public gallery: Permanent shares only')).toBeVisible();
  expect(claimBody).toEqual({ shares: [{ id: published.id, deleteToken: published.token }] });
});

test('a share held by another account stops being offered after one claim attempt', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'chromium-mobile', 'Account page flow is the same on mobile');
  test.setTimeout(90_000);
  const published = await mockPublish(page, undefined, '7d');
  const dialog = await openPublishDialog(page, false);
  await dialog.getByRole('button', { name: 'Publish artwork', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Your artwork is published' })).toBeVisible({ timeout: 45_000 });

  await page.addInitScript(() => {
    (window as Window & { __INKPOEM_DEV_TEST_ACCOUNT?: unknown }).__INKPOEM_DEV_TEST_ACCOUNT = {
      userId: 'user_e2e_second', token: 'e2e-token',
    };
  });
  await page.route('**/api/me', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ userId: 'user_e2e_second', email: null, balance: 0 }),
  }));
  await page.route('**/api/billing/**', (route) => route.fulfill({ contentType: 'application/json', body: '{"packages":[],"balance":0,"items":[]}' }));
  let claims = 0;
  await page.route('**/api/me/shares**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/me/shares/owned') {
      await route.fulfill({ contentType: 'application/json', body: '{"owned":[]}' });
      return;
    }
    if (path === '/api/me/shares/claim') {
      claims++;
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ claimed: [], ownedElsewhere: [published.id] }) });
      return;
    }
    await route.fulfill({ contentType: 'application/json', body: '{"nextCursor":null,"shares":[]}' });
  });

  await page.goto('/account');
  await expect(page.getByText(/Artworks this browser published without an account: 1\./)).toBeVisible();
  await page.getByRole('button', { name: 'Add to my account' }).click();
  await expect(page.getByText(/1 of them belong to another account and were not added/)).toBeVisible();
  await expect(page.getByText(/Artworks this browser published without an account/)).toBeHidden();

  // The browser remembers it, so a later visit does not offer the claim again.
  await page.reload();
  // Wait for the account list to load before checking the banner is absent.
  await expect(page.getByText('No published artworks in your account yet.')).toBeVisible();
  await expect(page.getByText(/Artworks this browser published without an account/)).toBeHidden();
  expect(claims).toBe(1);
});

for (const failure of ['list', 'owned'] as const) {
  test('successful local claim survives unavailable ' + failure + ' refresh', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'chromium-mobile', 'Account page flow is the same on mobile');
    test.setTimeout(90_000);
    const published = await mockPublish(page, undefined, '7d');
    const dialog = await openPublishDialog(page, false);
    await dialog.getByRole('button', { name: 'Publish artwork', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Your artwork is published' })).toBeVisible({ timeout: 45_000 });

    await page.addInitScript(() => {
      (window as Window & { __INKPOEM_DEV_TEST_ACCOUNT?: unknown }).__INKPOEM_DEV_TEST_ACCOUNT = {
        userId: 'user_e2e_partial_outage', token: 'e2e-token',
      };
    });
    await page.route('**/api/me', (route) => route.fulfill({
      contentType: 'application/json', body: JSON.stringify({ userId: 'user_e2e_partial_outage', email: null, balance: 0 }),
    }));
    await page.route('**/api/templates', (route) => route.fulfill({ contentType: 'application/json', body: '{"templates":[]}' }));
    await page.route('**/api/billing/**', (route) => route.fulfill({ contentType: 'application/json', body: '{"packages":[],"balance":0,"items":[]}' }));
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    let claims = 0;
    let failedRequests = 0;
    await page.route('**/api/me/shares**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/me/shares/claim') {
        claims++;
        await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ claimed: [published.id], ownedElsewhere: [] }) });
        return;
      }
      if ((path === '/api/me/shares' && failure === 'list') || (path.endsWith('/owned') && failure === 'owned')) {
        failedRequests++;
        await pending;
        await route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
        return;
      }
      await route.fulfill({ contentType: 'application/json', body: '{"nextCursor":null,"shares":[]}' });
    });

    await page.goto('/account');
    await expect(page.getByRole('heading', { name: 'Public links' })).toBeVisible();
    const account = page.locator('section[aria-labelledby="account-shares-title"]');
    await expect.poll(() => failedRequests).toBe(1);
    // Wait for the pending-request render, rather than asserting before load starts.
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect(account.getByRole('button', { name: 'Add to my account' })).toBeHidden();
    release();
    await expect(account.getByText('Local published artworks to check: 1.', { exact: false })).toBeVisible();
    await account.getByRole('button', { name: 'Add to my account' }).click();
    await expect.poll(() => failedRequests).toBe(2);
    await expect(account.getByText('Saved to your account. You can manage it on any device.')).toBeVisible();
    await expect(account.getByText('Could not load the artworks in your account.')).toBeVisible();
    await expect(account.getByRole('button', { name: 'Add to my account' })).toBeHidden();
    await account.getByRole('button', { name: 'Try again' }).click();
    await expect.poll(() => failedRequests).toBe(3);
    await expect(account.getByText('Could not load the artworks in your account.')).toBeVisible();
    await expect(account.getByRole('button', { name: 'Add to my account' })).toBeHidden();
    expect(claims).toBe(1);
  });
}
