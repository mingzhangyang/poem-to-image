import { readFileSync } from 'node:fs';
import path from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { inspectUnicodeCmap } from '../src/fontCmap.ts';
import { SEAL_VARIANT_TABLE } from '../src/sealVariantTable.ts';
import { TRADITIONAL_CALLIGRAPHY_FACES } from '../src/traditionalCalligraphySources.ts';

// WOFF2 table-directory tags relevant to transform handling (specification
// section 4). Other predefined tags need not be named to skip their data.
const knownTags = { 0: 'cmap', 3: 'hmtx', 10: 'glyf', 11: 'loca' };
const maxDecodedBytes = 32_000_000;

/** Extract the untransformed cmap from a single-face WOFF2. WOFF2's table
 * stream is Brotli-compressed; reconstructing glyf/loca is not necessary.
 * This runs in Node at build time, never in the user's browser. */
export function inspectWoff2Cmap(bytes) {
  if (bytes.length < 48 || bytes.readUInt32BE(0) !== 0x774f4632
      || bytes.readUInt32BE(4) === 0x74746366
      || bytes.readUInt32BE(8) !== bytes.length) {
    throw new Error('Expected a complete single-face WOFF2');
  }
  const count = bytes.readUInt16BE(12);
  const compressedSize = bytes.readUInt32BE(20);
  let cursor = 48;
  let decodedOffset = 0;
  let cmapOffset = -1;
  let cmapLength = 0;

  function nextByte() {
    if (cursor >= bytes.length) throw new Error('Truncated WOFF2 directory');
    return bytes[cursor++];
  }
  function readBase128() {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = nextByte();
      if (i === 0 && byte === 0x80) throw new Error('Invalid WOFF2 length');
      value = value * 128 + (byte & 0x7f);
      if (value > 0xffffffff) throw new Error('WOFF2 length overflow');
      if (!(byte & 0x80)) return value;
    }
    throw new Error('Invalid WOFF2 length');
  }
  for (let i = 0; i < count; i++) {
    const flags = nextByte();
    const tagIndex = flags & 63;
    const version = flags >>> 6;
    let tag = knownTags[tagIndex];
    if (tagIndex === 63) {
      tag = String.fromCharCode(nextByte(), nextByte(), nextByte(), nextByte());
    }
    const originalLength = readBase128();
    const transformed = tag === 'glyf' || tag === 'loca' ? version !== 3 : version !== 0;
    const storedLength = transformed ? readBase128() : originalLength;
    if (tag === 'cmap') {
      if (transformed || cmapOffset !== -1) throw new Error('Invalid WOFF2 cmap');
      cmapOffset = decodedOffset;
      cmapLength = storedLength;
    }
    decodedOffset += storedLength;
    if (decodedOffset > maxDecodedBytes) throw new Error('WOFF2 exceeds inspection limit');
  }
  if (cmapOffset < 0 || cmapLength < 4 || cursor + compressedSize > bytes.length) {
    throw new Error('Missing or truncated WOFF2 cmap');
  }
  const decoded = brotliDecompressSync(bytes.subarray(cursor, cursor + compressedSize), {
    maxOutputLength: maxDecodedBytes,
  });
  if (decoded.length !== decodedOffset) throw new Error('WOFF2 table stream length mismatch');

  // Supply the existing sfnt parser with a single-table sfnt directory. It
  // only inspects cmap; the rest of the font is deliberately not reconstructed.
  const sfnt = new ArrayBuffer(28 + cmapLength);
  const view = new DataView(sfnt);
  view.setUint32(0, bytes.readUInt32BE(4));
  view.setUint16(4, 1);
  view.setUint32(12, 0x636d6170); // cmap
  view.setUint32(20, 28);
  view.setUint32(24, cmapLength);
  new Uint8Array(sfnt, 28).set(decoded.subarray(cmapOffset, cmapOffset + cmapLength));
  return inspectUnicodeCmap(sfnt);
}

/** Only OpenCC candidates are needed, not every glyph in a multi-MB font.
 * The returned strings encode the exact covered code points for each face. */
export function buildTraditionalCalligraphyCoverage(directory) {
  const candidates = [...new Set(SEAL_VARIANT_TABLE)].filter(char => /\p{Script=Han}/u.test(char));
  return Object.fromEntries(TRADITIONAL_CALLIGRAPHY_FACES.map(({ family, file }) => {
    const coverage = inspectWoff2Cmap(readFileSync(path.join(directory, file)));
    return [family, candidates.filter(char => coverage.hasCodePoint(char.codePointAt(0))).join('')];
  }));
}
