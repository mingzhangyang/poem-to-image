import type { CloudRequestOwner } from '../cloudProjects/api';
import { requireCloudOwner } from '../cloudProjects/api';
import { abortable } from '../cloudProjects/abortable';

export type ShareExpiry = '7d' | '30d' | 'never';
export const SHARE_EXPIRIES: readonly ShareExpiry[] = ['7d', '30d', 'never'];

export interface ShareEntitlements {
  tier: 'free' | 'creator';
  enforced: boolean;
  countLimit: number;
  byteLimit: number;
  shareCount: number;
  usedBytes: number;
  reservedCount: number;
  reservedBytes: number;
  unknownShareCount: number;
  unknownAttemptCount: number;
  cleanupBytes: number;
  unknownCleanupCount: number;
  allowedExpiries: ShareExpiry[];
  defaultExpiry: ShareExpiry;
  galleryEligible: boolean;
}

const numberFields = ['countLimit', 'byteLimit', 'shareCount', 'usedBytes', 'reservedCount',
  'reservedBytes', 'unknownShareCount', 'unknownAttemptCount', 'cleanupBytes', 'unknownCleanupCount'] as const;

export function parseShareEntitlements(value: unknown): ShareEntitlements {
  if (!value || typeof value !== 'object') throw new Error('INVALID_SHARE_ENTITLEMENTS');
  const data = value as ShareEntitlements;
  if ((data.tier !== 'free' && data.tier !== 'creator')
    || typeof data.enforced !== 'boolean' || data.galleryEligible !== true
    || !numberFields.every(key => Number.isSafeInteger(data[key]) && data[key] >= 0)
    || data.countLimit === 0 || data.byteLimit === 0
    || !Array.isArray(data.allowedExpiries)
    || data.allowedExpiries.length !== SHARE_EXPIRIES.length
    || !SHARE_EXPIRIES.every(expiry => data.allowedExpiries.includes(expiry))
    || data.defaultExpiry !== (data.tier === 'creator' ? 'never' : '30d')) {
    throw new Error('INVALID_SHARE_ENTITLEMENTS');
  }
  return data;
}

export async function getShareEntitlements(owner: CloudRequestOwner): Promise<ShareEntitlements> {
  requireCloudOwner(owner);
  const token = await abortable(owner.getToken(), owner.signal);
  requireCloudOwner(owner);
  if (!token) throw new Error('SHARE_AUTH_REQUIRED');
  const response = await abortable(fetch('/api/shares/entitlements', {
    headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', redirect: 'error', signal: owner.signal,
  }), owner.signal);
  requireCloudOwner(owner);
  if (!response.ok) throw new Error('SHARE_ENTITLEMENTS_UNAVAILABLE');
  const data = parseShareEntitlements(await abortable(response.json() as Promise<unknown>, owner.signal));
  requireCloudOwner(owner);
  return data;
}

export function shareCapacityReached(data: ShareEntitlements): boolean {
  return data.shareCount + data.reservedCount >= data.countLimit
    || data.usedBytes + data.reservedBytes >= data.byteLimit;
}

export function shareQuotaUnknown(data: ShareEntitlements): boolean {
  return data.unknownShareCount > 0 || data.unknownAttemptCount > 0;
}

export function formatShareBytes(bytes: number, language: string): string {
  const unit = bytes >= 1_000_000 ? 'MB' : bytes >= 1_000 ? 'KB' : 'B';
  const divisor = unit === 'MB' ? 1_000_000 : unit === 'KB' ? 1_000 : 1;
  return new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(bytes / divisor) + ' ' + unit;
}
