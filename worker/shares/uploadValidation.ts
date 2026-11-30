import { validJpegDimensions } from '../jpeg';
import type { ShareExpiry } from './common';

export const MAX_SHARE_REQUEST_BYTES = 9 * 1024 * 1024;
export const MAX_ARTWORK_BYTES = 6 * 1024 * 1024;
export const MAX_CARD_BYTES = 1_500_000;
export const MAX_THUMBNAIL_BYTES = 160_000;
export const TITLE_LIMIT = 120;
export const AUTHOR_LIMIT = 100;
export const validExpiry = (value: unknown): value is ShareExpiry => value === '7d' || value === '30d' || value === 'never';

export function isPng(file: File): boolean {
  return file.type === 'image/png';
}

export function isJpeg(file: File): boolean {
  return file.type === 'image/jpeg';
}

export async function validImage(file: File, kind: 'artwork' | 'card'): Promise<boolean> {
  const max = kind === 'card' ? MAX_CARD_BYTES : MAX_ARTWORK_BYTES;
  if (file.size < 16 || file.size > max) return false;
  if (isJpeg(file)) {
    return validJpegDimensions(new Uint8Array(await file.arrayBuffer()));
  }
  const header = new Uint8Array(await file.slice(0, 24).arrayBuffer());
  if (kind === 'card' || !isPng(file) || header.length < 24) return false;
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!sig.every((b, i) => header[i] === b)) return false;
  if (String.fromCharCode(...header.slice(12, 16)) !== 'IHDR') return false;
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  return width > 0 && height > 0 && width <= 4096 && height <= 4096;
}
