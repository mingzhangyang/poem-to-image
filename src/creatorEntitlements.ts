/** R1 reports only shipped entitlements; no promised cloud-project capacity. */
export interface CreatorEntitlements {
  tier: 'free' | 'creator';
  /** UTC expiry of the last eligible purchase, including expired grants. */
  expiresAt: string | null;
  templateCount: number;
  templateLimit: number;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseCreatorEntitlements(payload: unknown, expectedUserId: string): CreatorEntitlements {
  if (!record(payload) || payload.userId !== expectedUserId || !record(payload.entitlements)) {
    throw new Error('INVALID_ENTITLEMENTS_RESPONSE');
  }
  const { tier, expiresAt, templateCount, templateLimit } = payload.entitlements;
  if ((tier !== 'free' && tier !== 'creator')
    || (expiresAt !== null && (typeof expiresAt !== 'string'
      || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(expiresAt)
      || !Number.isFinite(Date.parse(expiresAt))))
    || (tier === 'creator' && expiresAt === null)
    || typeof templateCount !== 'number' || !Number.isSafeInteger(templateCount) || templateCount < 0
    || typeof templateLimit !== 'number' || !Number.isSafeInteger(templateLimit) || templateLimit <= 0) {
    throw new Error('INVALID_ENTITLEMENTS_RESPONSE');
  }
  // An expired account may legitimately own more than its current limit.
  return { tier, expiresAt, templateCount, templateLimit };
}
