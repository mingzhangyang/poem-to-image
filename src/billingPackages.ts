import type { BillingPackage } from './types/billing';

/** The public API sells one-time USD credit packages. Reject malformed data
 * rather than advertise a made-up or stale fallback price. */
export function parseBillingPackages(value: unknown): BillingPackage[] {
  if (!value || typeof value !== 'object' || !('packages' in value) || !Array.isArray(value.packages)) {
    throw new Error('Invalid billing packages response.');
  }
  const ids = new Set<string>();
  const packages: BillingPackage[] = [];
  for (const item of value.packages as unknown[]) {
    if (!item || typeof item !== 'object') throw new Error('Invalid billing package.');
    const { id, name, credits, priceCents, currency } = item as Record<string, unknown>;
    if (typeof id !== 'string' || !id.trim() || ids.has(id)
      || typeof name !== 'string' || !name.trim()
      || typeof credits !== 'number' || !Number.isSafeInteger(credits) || credits <= 0
      || typeof priceCents !== 'number' || !Number.isSafeInteger(priceCents) || priceCents <= 0
      || typeof currency !== 'string' || currency.toLowerCase() !== 'usd') {
      throw new Error('Invalid billing package.');
    }
    ids.add(id);
    packages.push({ id, name, credits, priceCents, currency: 'usd' });
  }
  return packages;
}

export function formatBillingPackagePrice(pkg: Pick<BillingPackage, 'priceCents'>): string {
  return '$' + (pkg.priceCents / 100).toFixed(2);
}
