import { ASSET_PREFIX, type EditorDraftState } from './editorDraft/format';
import { isDraftState } from './editorDraft/validation';

/** R2-A binary envelope. Four big-endian bytes = UTF-8 manifest length,
 * then manifest JSON, then raw assets in declared order. No base64 overhead.
 * The document uses existing draft-asset: references, never device Blob URLs.
 */
export const MAX_PROJECT_BYTES = 16 * 1024 * 1024;
export const MAX_PROJECT_MANIFEST_BYTES = 256 * 1024;
export const MAX_PROJECT_ASSET_BYTES = 8 * 1024 * 1024;
export const MAX_PROJECT_THUMBNAIL_BYTES = 512 * 1024;
export const MAX_PROJECT_ASSETS = 32;
export const PROJECT_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export const PROJECT_ASSET_ID = /^(?:thumbnail|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/;
export type ProjectAssetMime = 'image/png' | 'image/jpeg' | 'image/webp';
export interface ProjectAssetRange {
  mime: ProjectAssetMime;
  offset: number;
  bytes: number;
}
export interface ProjectAssetDescriptor {
  id: string;
  mime: ProjectAssetMime;
  bytes: number;
}
export interface CloudProjectManifest {
  schemaVersion: 1;
  title: string;
  document: EditorDraftState;
  assets: ProjectAssetDescriptor[];
}
export interface ParsedProjectBundle {
  manifest: CloudProjectManifest;
  assetIndex: Record<string, ProjectAssetRange>;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function invalid(): never {
  throw new Error('INVALID_PROJECT_BUNDLE');
}
function mime(value: unknown): value is ProjectAssetMime {
  return value === 'image/png' || value === 'image/jpeg' || value === 'image/webp';
}
function collectReferences(document: EditorDraftState): Set<string> {
  const ids = new Set<string>();
  for (const url of [document.background.backgroundImage, ...document.decorations.logos.map(logo => logo.imageUrl)]) {
    if (!url) continue;
    if (url.startsWith(ASSET_PREFIX)) {
      const id = url.slice(ASSET_PREFIX.length);
      if (!PROJECT_ID.test(id)) invalid();
      ids.add(id);
    } else if (!/^\/(?:template-backgrounds|ornaments)\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.(?:webp|png|jpg|jpeg|svg)$/.test(url)) {
      // Only existing same-origin built-in assets or explicitly included
      // private raster data. Do not persist external/data/blob URLs.
      invalid();
    }
  }
  return ids;
}

export function parseProjectBundle(bytes: Uint8Array): ParsedProjectBundle {
  if (bytes.byteLength < 5 || bytes.byteLength > MAX_PROJECT_BYTES) invalid();
  const headerLength = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
  if (!headerLength || headerLength > MAX_PROJECT_MANIFEST_BYTES || headerLength + 4 > bytes.byteLength) invalid();
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(4, 4 + headerLength))) as unknown;
  } catch {
    invalid();
  }
  if (!record(raw) || raw.schemaVersion !== 1 || typeof raw.title !== 'string'
    || !raw.title.trim() || raw.title.length > 120 || !isDraftState(raw.document)
    || raw.document.canvasWidth <= 0 || raw.document.canvasHeight <= 0
    || raw.document.canvasWidth > 8192 || raw.document.canvasHeight > 8192
    || !Array.isArray(raw.assets) || raw.assets.length > MAX_PROJECT_ASSETS) invalid();
  const expected = collectReferences(raw.document);
  const index: Record<string, ProjectAssetRange> = {};
  const assets: ProjectAssetDescriptor[] = [];
  let offset = 4 + headerLength;
  for (const item of raw.assets) {
    if (!record(item) || typeof item.id !== 'string' || !PROJECT_ASSET_ID.test(item.id)
      || Object.hasOwn(index, item.id) || !mime(item.mime)
      || typeof item.bytes !== 'number' || !Number.isSafeInteger(item.bytes) || item.bytes < 16
      || item.bytes > (item.id === 'thumbnail' ? MAX_PROJECT_THUMBNAIL_BYTES : MAX_PROJECT_ASSET_BYTES)
      || offset + item.bytes > bytes.byteLength) invalid();
    if (item.id !== 'thumbnail' && !expected.delete(item.id)) invalid();
    index[item.id] = { mime: item.mime, offset, bytes: item.bytes };
    assets.push({ id: item.id, mime: item.mime, bytes: item.bytes });
    offset += item.bytes;
  }
  if (expected.size || offset !== bytes.byteLength) invalid();
  return {
    manifest: { schemaVersion: 1, title: raw.title.trim(), document: raw.document, assets },
    assetIndex: index,
  };
}
