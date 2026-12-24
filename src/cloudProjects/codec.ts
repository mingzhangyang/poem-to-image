import {
  MAX_PROJECT_ASSETS, MAX_PROJECT_ASSET_BYTES, MAX_PROJECT_BYTES,
  MAX_PROJECT_MANIFEST_BYTES, MAX_PROJECT_THUMBNAIL_BYTES, parseProjectBundle,
  type CloudProjectManifest, type ProjectAssetMime,
} from '../cloudProjectBundle';
import { hydrateStoredDraft, releaseDraftObjectUrls } from '../editorDraft/assetRegistry';
import type { EditorDraftState, LocalEditorDraftState } from '../editorDraft/format';
import type { EditorDocument } from '../editorDocument';
import { migrateLegacyTemplateBackground } from '../backgroundImageSource';
import { abortable } from './abortable';
export { abortable } from './abortable';

function rasterMime(blob: Blob): ProjectAssetMime {
  const mime = blob.type.toLowerCase();
  if (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp') return mime;
  // The local draft remains untouched. Do not silently flatten unsupported
  // animated/vector logos or remove an asset to make cloud saving succeed.
  throw new Error('PROJECT_UNSUPPORTED_ASSET');
}

/** Encode the same binary envelope that R2-A validates. Preserve raw asset
 * bytes; a thumbnail is optional and never displaces document content.
 */
export async function encodeProjectSnapshot(
  document: EditorDraftState, title: string, assets: ReadonlyMap<string, Blob>, thumbnail?: Blob | null,
): Promise<Uint8Array<ArrayBuffer>> {
  if (assets.size > MAX_PROJECT_ASSETS) throw new Error('PROJECT_TOO_LARGE');
  const entries = [...assets].map(([id, blob]) => {
    if (blob.size > MAX_PROJECT_ASSET_BYTES) throw new Error('PROJECT_TOO_LARGE');
    return { id, mime: rasterMime(blob), bytes: blob.size, blob };
  });
  const requiredBytes = entries.reduce((sum, entry) => sum + entry.bytes, 0);
  const { work: _work, ...artwork } = document as LocalEditorDraftState;
  void _work;
  const header = (items: typeof entries) => {
    const manifest: CloudProjectManifest = {
      schemaVersion: 1, title, document: artwork,
      assets: items.map(({ id, mime, bytes }) => ({ id, mime, bytes })),
    };
    return new TextEncoder().encode(JSON.stringify(manifest));
  };
  let encoded = header(entries);
  if (encoded.length > MAX_PROJECT_MANIFEST_BYTES || 4 + encoded.length + requiredBytes > MAX_PROJECT_BYTES) {
    throw new Error('PROJECT_TOO_LARGE');
  }
  if (thumbnail && thumbnail.size >= 16 && thumbnail.size <= MAX_PROJECT_THUMBNAIL_BYTES
    && entries.length < MAX_PROJECT_ASSETS) {
    try {
      const preview = { id: 'thumbnail', mime: rasterMime(thumbnail), bytes: thumbnail.size, blob: thumbnail };
      const withPreview = header([...entries, preview]);
      if (withPreview.length <= MAX_PROJECT_MANIFEST_BYTES
        && 4 + withPreview.length + requiredBytes + thumbnail.size <= MAX_PROJECT_BYTES) {
        entries.push(preview);
        encoded = withPreview;
      }
    } catch {
      // Preview generation/encoding is best-effort, not an artwork asset.
    }
  }
  const result = new Uint8Array(4 + encoded.length + entries.reduce((sum, entry) => sum + entry.bytes, 0));
  new DataView(result.buffer).setUint32(0, encoded.length);
  result.set(encoded, 4);
  let offset = 4 + encoded.length;
  for (const entry of entries) {
    result.set(new Uint8Array(await entry.blob.arrayBuffer()), offset);
    offset += entry.bytes;
  }
  parseProjectBundle(result);
  return result;
}

async function verifyImageUrl(url: string, signal: AbortSignal): Promise<void> {
  if (signal.aborted) throw new Error('PROJECT_REQUEST_ABORTED');
  const image = new Image();
  image.src = url;
  try {
    await abortable(image.decode(), signal);
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth > 8192 || image.naturalHeight > 8192) {
      throw new Error('INVALID_PROJECT_BUNDLE');
    }
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error('INVALID_PROJECT_BUNDLE', { cause: error });
  }
}

async function verifyImage(blob: Blob, signal: AbortSignal): Promise<void> {
  const url = URL.createObjectURL(blob);
  try {
    await verifyImageUrl(url, signal);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Apply the same required-image and canvas validation to save and open.
 * The optional thumbnail is never a required document asset.
 */
async function readVerifiedAssets(bytes: Uint8Array, expectedTitle: string, signal: AbortSignal) {
  const { manifest, assetIndex } = parseProjectBundle(bytes);
  if (manifest.title !== expectedTitle || manifest.document.canvasWidth < 100
    || manifest.document.canvasHeight < 100 || manifest.document.canvasWidth > 4000
    || manifest.document.canvasHeight > 4000) throw new Error('INVALID_PROJECT_BUNDLE');
  // Built-ins remain same-origin static assets, not uploads. Verify they
  // still exist (including the existing legacy background path migration)
  // before committing a cloud revision or replacing the local draft.
  const builtinUrls = new Set([
    migrateLegacyTemplateBackground(manifest.document.background.backgroundImage),
    ...manifest.document.decorations.logos.map(logo => logo.imageUrl),
  ].filter((url): url is string => typeof url === 'string' && url.startsWith('/')));
  for (const url of builtinUrls) await verifyImageUrl(url, signal);
  const assets = new Map<string, Blob>();
  for (const asset of manifest.assets) {
    if (signal.aborted) throw new Error('PROJECT_REQUEST_ABORTED');
    if (asset.id === 'thumbnail') continue;
    const range = assetIndex[asset.id];
    const blob = new Blob([bytes.slice(range.offset, range.offset + range.bytes) as Uint8Array<ArrayBuffer>], { type: range.mime });
    await verifyImage(blob, signal);
    assets.set(asset.id, blob);
  }
  if (signal.aborted) throw new Error('PROJECT_REQUEST_ABORTED');
  return { manifest, assets };
}

/** The pure encoder is useful for envelope tests; the editor must validate
 * the exact bytes before any PUT can replace the retained cloud revision.
 */
export async function encodeVerifiedProjectSnapshot(
  document: EditorDraftState, title: string, assets: ReadonlyMap<string, Blob>, signal: AbortSignal, thumbnail?: Blob | null,
): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = await encodeProjectSnapshot(document, title, assets, thumbnail);
  await readVerifiedAssets(bytes, title, signal);
  return bytes;
}

/** Decode every required raster before mounting any of the new document.
 * The existing draft asset registry owns hydrated URLs until editor adoption.
 * A cancelled/failed open releases them without changing the current scene.
 */
export async function decodeProjectSnapshot(
  bytes: Uint8Array, expectedTitle: string, signal: AbortSignal,
): Promise<{ document: EditorDocument; objectUrls: string[] }> {
  const { manifest, assets } = await readVerifiedAssets(bytes, expectedTitle, signal);
  if (signal.aborted) throw new Error('PROJECT_REQUEST_ABORTED');
  // Cloud revision is deliberately not an IndexedDB revision.
  const hydrated = hydrateStoredDraft({ version: 2, revision: 1, scene: manifest.document }, assets);
  if (!hydrated.state || signal.aborted) {
    releaseDraftObjectUrls(hydrated.objectUrls);
    throw new Error('INVALID_PROJECT_BUNDLE');
  }
  const { work: _work, ...artwork } = hydrated.state;
  void _work;
  return {
    document: { ...artwork, presetSize: artwork.presetSize ?? 'custom' },
    objectUrls: hydrated.objectUrls,
  };
}

/** Read a project file chosen by the user (a local-work export): the same
 * envelope and image checks as a cloud open, with the file's own title.
 * Returns the stored document and its raw assets, without hydrating URLs.
 */
export async function readProjectFile(bytes: Uint8Array, signal: AbortSignal): Promise<{ title: string; document: EditorDraftState; assets: Map<string, Blob> }> {
  const { manifest } = parseProjectBundle(bytes);
  const { assets } = await readVerifiedAssets(bytes, manifest.title, signal);
  return { title: manifest.title, document: manifest.document, assets };
}
