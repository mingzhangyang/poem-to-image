import { expect, test, type Page } from '@playwright/test';

const fixture = '/tests/e2e/fixtures/publish-dialog.html?mode=real';
type Saved = { id: string; deleteToken: string; state: string; publicationUserId?: string | null };

async function readSaved(page: Page, id: string): Promise<Saved | null> {
  return page.evaluate(id => new Promise<Saved | null>((resolve, reject) => {
    const request = indexedDB.open('inkpoem-share-library', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('shares', 'readonly');
      const get = tx.objectStore('shares').get(id);
      get.onsuccess = () => resolve(get.result ?? null);
      get.onerror = () => reject(get.error);
      tx.oncomplete = () => db.close();
    };
  }), id);
}

async function changeAccount(page: Page, userId: string | null) {
  await page.evaluate(id => window.dispatchEvent(new CustomEvent('test-auth-change', { detail: id })), userId);
}

async function reopen(page: Page, userId: string | null) {
  await changeAccount(page, userId);
  await page.evaluate(() => window.dispatchEvent(new Event('test-open')));
}

async function publish(page: Page, { pending = false, anonymous = false } = {}) {
  const dialog = page.getByRole('dialog', { name: 'Publish this artwork' });
  const expiry = dialog.getByRole('combobox');
  if (anonymous) {
    await expect(expiry).toBeDisabled();
    await expect(expiry.locator('option')).toHaveCount(1);
  } else {
    await expect(expiry).toBeEnabled();
    await expiry.selectOption('7d');
  }
  await expect(expiry).toHaveValue('7d');
  await dialog.getByRole('button', { name: 'Publish artwork', exact: true }).click();
  const result = page.getByRole('dialog', { name: pending ? 'Publication status uncertain' : 'Your artwork is published' });
  await expect(result).toBeVisible();
  await result.getByRole('button', { name: 'Close', exact: true }).last().click();
  await expect(result).toBeHidden();
}

function multipartValue(payload: Buffer | null, field: string): string {
  const match = new RegExp('name="' + field + '"\r\n\r\n([^\r\n]+)').exec(payload?.toString('latin1') ?? '');
  expect(match, 'Missing multipart field: ' + field).not.toBeNull();
  return match![1];
}

async function mockPublication(page: Page, failFirst: boolean) {
  const uploads: { id: string; deleteToken: string; authorization: string | undefined }[] = [];
  await page.route('**/api/shares', async route => {
    const request = route.request();
    const id = multipartValue(request.postDataBuffer(), 'id');
    const deleteToken = multipartValue(request.postDataBuffer(), 'deleteToken');
    const authorization = request.headers().authorization;
    const saved = await readSaved(page, id);
    expect(saved).toMatchObject({ id, deleteToken, publicationUserId: authorization?.slice(7) ?? null });
    expect(multipartValue(request.postDataBuffer(), 'expiry')).toBe('7d');
    uploads.push({ id, deleteToken, authorization });
    if (failFirst && uploads.length === 1) {
      await route.fulfill({ status: 503, json: { code: 'SHARE_SCHEMA_UNAVAILABLE' } });
    } else {
      await route.fulfill({ status: 201, json: { id, deleteToken, url: '/s/' + id } });
    }
  });
  return uploads;
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/shares/entitlements', route => route.fulfill({ json: {
    enforced: true, tier: 'creator', countLimit: 100, byteLimit: 250_000_000, shareCount: 0,
    usedBytes: 0, reservedCount: 0, reservedBytes: 0, unknownShareCount: 0, unknownAttemptCount: 0,
    cleanupBytes: 0, unknownCleanupCount: 0, allowedExpiries: ['7d', '30d', 'never'], defaultExpiry: 'never', galleryEligible: true,
  } }));
  await page.route('**/api/shares/*/verify', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/me/shares/claim', route => route.fulfill({ json: {
    claimed: route.request().postDataJSON().shares.map((share: { id: string }) => share.id), ownedElsewhere: [],
  } }));
});

for (const initial of ['pending', 'published'] as const) {
  test(`${initial} publication replays only for the original account or anonymous intent`, async ({ page }) => {
    const uploads = await mockPublication(page, initial === 'pending');
    await page.goto(fixture);
    await publish(page, { pending: initial === 'pending' });
    const a = uploads[0];
    expect(a.authorization).toBe('Bearer account-a');
    expect((await readSaved(page, a.id))?.state).toBe(initial);

    await reopen(page, 'account-b');
    await publish(page);
    const b = uploads[1];
    expect(b.authorization).toBe('Bearer account-b');
    expect(b.id).not.toBe(a.id);
    expect(b.deleteToken).not.toBe(a.deleteToken);
    expect((await readSaved(page, a.id))?.state).toBe(initial);

    await reopen(page, null);
    await publish(page, { anonymous: true });
    const anonymous = uploads[2];
    expect(anonymous.authorization).toBeUndefined();
    expect(anonymous.id).not.toBe(a.id);
    expect(anonymous.id).not.toBe(b.id);
    expect(anonymous.deleteToken).not.toBe(a.deleteToken);
    expect(anonymous.deleteToken).not.toBe(b.deleteToken);

    await reopen(page, 'account-a');
    await publish(page);
    expect(uploads[3]).toEqual(a);
    await page.reload();
    await publish(page);
    expect(uploads[4]).toEqual(a);
    await reopen(page, 'account-b');
    await publish(page);
    expect(uploads[5]).toEqual(b);
    await reopen(page, null);
    await publish(page, { anonymous: true });
    expect(uploads[6]).toEqual(anonymous);
  });
}

test('unknown legacy pending identity retains its capability but never replays under a current account', async ({ page }) => {
  const uploads = await mockPublication(page, true);
  await page.goto(fixture);
  await publish(page, { pending: true });
  const old = uploads[0];
  await page.evaluate(id => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('inkpoem-share-library', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('shares', 'readwrite');
      const store = tx.objectStore('shares');
      const get = store.get(id);
      get.onsuccess = () => {
        const record = get.result as Saved;
        delete record.publicationUserId;
        store.put(record);
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }), old.id);
  await page.reload();
  await publish(page);
  expect(uploads[1].id).not.toBe(old.id);
  expect(uploads[1].deleteToken).not.toBe(old.deleteToken);
  const saved = await readSaved(page, old.id);
  expect(saved).toMatchObject({ id: old.id, deleteToken: old.deleteToken, state: 'pending' });
  expect(saved?.publicationUserId).toBeUndefined();
});
