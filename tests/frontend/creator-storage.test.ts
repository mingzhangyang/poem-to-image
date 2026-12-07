import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FALLBACK_PAID_PRIVATE_STORAGE_BYTES, FREE_PRIVATE_STORAGE_BYTES, formatStorageAmount,
  privateStorageBytesForPackage, privateStorageBytesSqlCase,
} from '../../src/creatorStorage';

test('private storage differs by package and grows with price', () => {
  assert.equal(FREE_PRIVATE_STORAGE_BYTES, 50_000_000);
  assert.equal(privateStorageBytesForPackage('starter_20'), 250_000_000);
  assert.equal(privateStorageBytesForPackage('pro_54'), 500_000_000);
  assert.equal(privateStorageBytesForPackage('plus_112'), 1_000_000_000);
  assert.equal(privateStorageBytesForPackage('unknown'), FALLBACK_PAID_PRIVATE_STORAGE_BYTES);
});

test('storage amounts format as decimal MB and GB', () => {
  assert.equal(formatStorageAmount(50_000_000), '50 MB');
  assert.equal(formatStorageAmount(250_000_000), '250 MB');
  assert.equal(formatStorageAmount(1_000_000_000), '1 GB');
  assert.equal(formatStorageAmount(1_500_000_000), '1500 MB');
});

test('the SQL CASE lists every package with the fallback', () => {
  assert.equal(
    privateStorageBytesSqlCase(),
    "CASE o.package_id WHEN 'starter_20' THEN 250000000 WHEN 'pro_54' THEN 500000000 WHEN 'plus_112' THEN 1000000000 ELSE 250000000 END",
  );
});
