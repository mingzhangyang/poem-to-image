import { expect, test, type Page } from '@playwright/test';

const share = (id: string, title: string, galleryStatus: string) => ({
  id, title, author: 'Li Bai',
  publishedAt: '2026-11-27 10:00:00', expiresAt: null, permanent: true, galleryStatus,
  url: '/s/' + id, imageUrl: '/s/' + id + '/image.jpg', cardUrl: '/s/' + id + '/card.jpg',
});

async function signInWithShares(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('poem-to-image.onboarding-dismissed', 'true');
    localStorage.setItem('poem-to-image.language', 'en');
    (window as Window & { __INKPOEM_DEV_TEST_ACCOUNT?: unknown }).__INKPOEM_DEV_TEST_ACCOUNT = {
      userId: 'user_e2e_shares', token: 'e2e-token',
    };
  });
  await page.route('**/s/*/*.jpg', (route) => route.fulfill({ status: 404 }));
  const state = {
    shares: [share('NEWESTSHARE1', 'Quiet Night Thought', 'listed'), share('OLDERSHARE01', 'Moon Over the Mountain', 'none')],
    revoked: [] as string[],
  };
  await page.route('**/api/me/shares**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const id = path.split('/')[4];
    if (path.endsWith('/gallery')) {
      const status = request.method() === 'PUT' ? 'listed' : 'none';
      state.shares = state.shares.map((item) => (item.id === id ? { ...item, galleryStatus: status } : item));
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ status, eligible: true }) });
    } else if (request.method() === 'DELETE') {
      state.revoked.push(id);
      state.shares = state.shares.filter((item) => item.id !== id);
      await route.fulfill({ contentType: 'application/json', body: '{"revoked":true}' });
    } else if (path === '/api/me/shares/owned') {
      await route.fulfill({ contentType: 'application/json', body: '{"owned":[]}' });
    } else {
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ shares: state.shares, nextCursor: null }) });
    }
  });
  return state;
}

test('signed-in creators manage shares on a dedicated page with a preview', async ({ page }, testInfo) => {
  const mobile = testInfo.project.name === 'chromium-mobile';
  const state = await signInWithShares(page);
  await page.goto('/shares', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'My shares', level: 1 })).toBeVisible();
  const list = page.getByRole('navigation', { name: 'All shares' });
  await expect(list.getByRole('link', { name: /Quiet Night Thought/ })).toBeVisible();

  if (mobile) {
    // Narrow screens show the list first; the preview is its own view.
    await expect(page.getByRole('heading', { name: 'Quiet Night Thought', level: 2 })).toBeHidden();
  } else {
    // Wide screens preview the newest share straight away.
    await expect(page.getByRole('heading', { name: 'Quiet Night Thought', level: 2 })).toBeVisible();
  }

  await list.getByRole('link', { name: /Moon Over the Mountain/ }).click();
  await expect(page).toHaveURL(/\/shares\/OLDERSHARE01$/);
  if (!mobile) await expect(list.getByRole('link', { name: /Moon Over the Mountain/ })).toHaveAttribute('aria-current', 'page');
  const detail = page.getByRole('article');
  await expect(detail.getByRole('heading', { name: 'Moon Over the Mountain' })).toBeVisible();
  await expect(detail.getByRole('textbox', { name: 'Share link' })).toHaveValue('http://127.0.0.1:3000/s/OLDERSHARE01');
  await expect(list).toBeVisible({ visible: !mobile });

  await detail.getByRole('button', { name: 'Submit to gallery' }).click();
  await expect(detail.getByText('Public gallery: In the gallery')).toBeVisible();

  await detail.getByRole('button', { name: 'Remove this share' }).click();
  await detail.getByRole('button', { name: 'Remove share', exact: true }).click();
  // The revoked share leaves the list and the page returns to it.
  await expect(page).toHaveURL(/\/shares$/);
  expect(state.revoked).toEqual(['OLDERSHARE01']);
  await expect(page.getByRole('link', { name: /Moon Over the Mountain/ })).toHaveCount(0);

  if (mobile) {
    await page.goto('/shares/NEWESTSHARE1', { waitUntil: 'domcontentloaded' });
    await page.getByRole('link', { name: 'All shares' }).click();
    await expect(page).toHaveURL(/\/shares$/);
  }
});

test('an unknown share ID says it is not in the account', async ({ page }) => {
  await signInWithShares(page);
  await page.goto('/shares/MISSINGSHARE', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('This artwork is not in your account, or it was removed.')).toBeVisible();
});
