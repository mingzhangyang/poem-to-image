import assert from 'node:assert/strict';
import test from 'node:test';
import { formatBillingPackagePrice, parseBillingPackages } from '../../src/billingPackages';

const starter = { id: 'starter', name: 'Starter', credits: 20, priceCents: 199, currency: 'usd' };

test('billing packages reflect live USD cents without hard-coded prices', () => {
  const [pkg] = parseBillingPackages({ packages: [{ ...starter, credits: 23, priceCents: 249 }] });
  assert.equal(pkg.credits, 23);
  assert.equal(formatBillingPackagePrice(pkg), '$2.49');
  assert.deepEqual(parseBillingPackages({ packages: [] }), []);
});

test('invalid billing responses never become advertised or purchasable prices', () => {
  for (const response of [
    null, {}, { packages: 'invalid' }, { packages: [null] },
    { packages: [starter, starter] },
    ...[{ credits: 0 }, { credits: 3.5 }, { priceCents: -1 }, { priceCents: '199' }, { currency: 'cny' }, { id: '' }].map(change => ({ packages: [{ ...starter, ...change }] })),
  ]) {
    assert.throws(() => parseBillingPackages(response), /Invalid billing/);
  }
});
