import { parseProjectBundle, type ParsedProjectBundle } from '../../src/cloudProjectBundle';
import { validJpegDimensions } from '../jpeg';

function matches(bytes: Uint8Array, offset: number, text: string): boolean {
  return offset + text.length <= bytes.length
    && [...text].every((char, index) => bytes[offset + index] === char.charCodeAt(0));
}

function validPng(bytes: Uint8Array, max: number): boolean {
  if (bytes.length < 45 || ![137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b)
    || !matches(bytes, 12, 'IHDR') || !matches(bytes, bytes.length - 8, 'IEND')) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const w = view.getUint32(16);
  const h = view.getUint32(20);
  return view.getUint32(8) === 13 && w > 0 && h > 0 && w <= max && h <= max;
}

function validWebp(bytes: Uint8Array, max: number): boolean {
  if (bytes.length < 30 || !matches(bytes, 0, 'RIFF') || !matches(bytes, 8, 'WEBP')) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunkSize = view.getUint32(16, true);
  if (view.getUint32(4, true) + 8 !== bytes.length || 20 + chunkSize > bytes.length) return false;
  let w: number, h: number;
  if (matches(bytes, 12, 'VP8X') && chunkSize === 10) {
    if ((bytes[20] & 2) !== 0) return false; // no animated containers
    w = 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16);
    h = 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16);
  } else if (matches(bytes, 12, 'VP8L') && chunkSize >= 5 && bytes[20] === 0x2f) {
    const bits = view.getUint32(21, true);
    w = 1 + (bits & 0x3fff);
    h = 1 + ((bits >>> 14) & 0x3fff);
  } else if (matches(bytes, 12, 'VP8 ') && chunkSize >= 10
    && bytes[23] === 0x9d && bytes[24] === 1 && bytes[25] === 0x2a) {
    w = view.getUint16(26, true) & 0x3fff;
    h = view.getUint16(28, true) & 0x3fff;
  } else {
    return false;
  }
  return w > 0 && h > 0 && w <= max && h <= max;
}

/** Check actual byte boundaries, raster signatures and advertised dimensions
 * before reserving storage. Full codec decoding remains a client concern.
 */
export function validateProjectBundle(bytes: Uint8Array): ParsedProjectBundle {
  const parsed = parseProjectBundle(bytes);
  for (const [id, asset] of Object.entries(parsed.assetIndex)) {
    const raw = bytes.subarray(asset.offset, asset.offset + asset.bytes);
    const max = id === 'thumbnail' ? 1024 : 8192;
    const valid = asset.mime === 'image/png' ? validPng(raw, max)
      : asset.mime === 'image/jpeg' ? validJpegDimensions(raw, max) : validWebp(raw, max);
    if (!valid) throw new Error('INVALID_PROJECT_ASSET');
  }
  return parsed;
}
