/**
 * Private cloud storage per paid package. Shared by the Worker (admission and
 * reports) and the pricing page. Decimal units: 1 MB = 1,000,000 bytes.
 *
 * Each eligible purchase grants its package's storage for 12 months from
 * fulfilment. With several purchases in that window, the largest applies.
 */
export const FREE_PRIVATE_STORAGE_BYTES = 50_000_000;

export const PACKAGE_PRIVATE_STORAGE_BYTES: Readonly<Record<string, number>> = {
  starter_20: 250_000_000,
  pro_54: 500_000_000,
  plus_112: 1_000_000_000,
};

/** A completed order whose package is not listed above (none exist) gets the smallest paid amount. */
export const FALLBACK_PAID_PRIVATE_STORAGE_BYTES = 250_000_000;

export function privateStorageBytesForPackage(packageId: string): number {
  return PACKAGE_PRIVATE_STORAGE_BYTES[packageId] ?? FALLBACK_PAID_PRIVATE_STORAGE_BYTES;
}

/** Short label for marketing copy: "250 MB", "1 GB". */
export function formatStorageAmount(bytes: number): string {
  return bytes >= 1_000_000_000 && bytes % 1_000_000_000 === 0
    ? `${bytes / 1_000_000_000} GB`
    : `${Math.round(bytes / 1_000_000)} MB`;
}

/** SQL CASE over `o.package_id`, generated from the table above. */
export function privateStorageBytesSqlCase(column = 'o.package_id'): string {
  const branches = Object.entries(PACKAGE_PRIVATE_STORAGE_BYTES)
    .map(([id, bytes]) => {
      if (!/^[a-z0-9_]+$/.test(id) || !Number.isSafeInteger(bytes)) throw new Error('Invalid storage tier.');
      return `WHEN '${id}' THEN ${bytes}`;
    })
    .join(' ');
  return `CASE ${column} ${branches} ELSE ${FALLBACK_PAID_PRIVATE_STORAGE_BYTES} END`;
}
