import assert from 'node:assert/strict';
import test from 'node:test';
import { openShareSheet, savesThroughShareSheet } from '../../src/export/saveImage';

const iPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36';

function device(userAgent: string, platform: string, maxTouchPoints: number, overrides: Partial<Navigator> = {}) {
  return { userAgent, platform, maxTouchPoints, share: async () => undefined, canShare: () => true, ...overrides };
}

const image = new File(['image'], 'poem.png', { type: 'image/png' });
const rejectWith = (error: Error) => device(iPhone, 'iPhone', 5, { share: async () => { throw error; } });

test('only iPhone and iPad save images through the share sheet', () => {
  assert.equal(savesThroughShareSheet(device(iPhone, 'iPhone', 5)), true);
  assert.equal(savesThroughShareSheet(device(mac, 'MacIntel', 5)), true, 'iPad with a desktop user agent');
  assert.equal(savesThroughShareSheet(device(mac, 'MacIntel', 0)), false, 'a real Mac downloads');
  assert.equal(savesThroughShareSheet(device(android, 'Linux armv81', 5)), false);
});

test('an iPhone browser that cannot share files keeps the download', () => {
  assert.equal(savesThroughShareSheet(device(iPhone, 'iPhone', 5, { share: undefined })), false);
  assert.equal(savesThroughShareSheet(device(iPhone, 'iPhone', 5, { canShare: undefined })), false);
  assert.equal(savesThroughShareSheet(device(iPhone, 'iPhone', 5, { canShare: () => false })), false);
});

test('the share sheet receives the image alone', async () => {
  const shared: ShareData[] = [];
  const nav = device(iPhone, 'iPhone', 5, { share: async (data?: ShareData) => { shared.push(data!); } });
  assert.equal(await openShareSheet(image, nav), 'shared');
  assert.deepEqual(shared, [{ files: [image] }]);
});

test('a dismissed, expired or broken share sheet is told apart', async () => {
  assert.equal(await openShareSheet(image, rejectWith(new DOMException('', 'AbortError'))), 'cancelled');
  assert.equal(await openShareSheet(image, rejectWith(new DOMException('', 'NotAllowedError'))), 'needs-tap');
  assert.equal(await openShareSheet(image, rejectWith(new DOMException('', 'DataError'))), 'failed');
  assert.equal(await openShareSheet(image, device(iPhone, 'iPhone', 5, { canShare: () => false })), 'failed');
});
