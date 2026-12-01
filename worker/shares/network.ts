/**
 * The network a public share request comes from. IPv4 addresses count individually; an
 * IPv6 address counts as its /64, because one subscriber is routinely given a
 * whole /64 and can pick a fresh address in it at will.
 */
export function reporterNetwork(address: string): string {
  const value = address.trim().toLowerCase();
  if (!value.includes(':')) return value;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(value);
  if (mapped) return mapped[1]!;
  const halves = value.split('::');
  if (halves.length > 2) return value;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (![...head, ...tail].every((group) => /^[0-9a-f]{1,4}$/.test(group))
    || (halves.length === 1 ? missing !== 0 : missing < 1)) return value;
  const groups = [...head, ...Array<string>(missing).fill('0'), ...tail];
  return groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(':') + '::/64';
}

/**
 * Keyed hash of a visitor's network. An unkeyed hash of an address can be
 * reversed by trying every IPv4 address, so stored identifiers use HMAC with
 * the Worker secret `SHARE_REPORT_SECRET`.
 */
export async function networkHmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Use a domain-separated keyed hash, not an enumerable plain IPv4 hash. */
export function publicationNetworkHash(secret: string, address: string, action: 'publish' | 'cancel'): Promise<string> {
  return networkHmac(secret, 'share-' + action + ':' + reporterNetwork(address));
}
