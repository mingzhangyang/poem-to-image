import type { EditorDocument } from '../editorDocument';
import type { CanvasExportScene } from '../export/renderCanvasExport';
import { renderCanvasExport } from '../export/renderCanvasExport';
import { prepareStoredScene, pinDraftAssetSnapshot } from '../editorDraft/assetRegistry';
import { abortable, encodeVerifiedProjectSnapshot } from './codec';

/** Optional preview for the *captured* scene. Never call the publish path.
 * Bound its wait; the canonical artwork and original image bytes take priority.
 */
async function thumbnail(scene: Omit<CanvasExportScene, 'exportScale'>): Promise<Blob | null> {
  let canvas: HTMLCanvasElement | undefined;
  let preview: HTMLCanvasElement | undefined;
  try {
    canvas = await renderCanvasExport({ ...scene, exportScale: 1 });
    const scale = Math.min(1, 384 / Math.max(canvas.width, canvas.height));
    preview = document.createElement('canvas');
    preview.width = Math.max(1, Math.round(canvas.width * scale));
    preview.height = Math.max(1, Math.round(canvas.height * scale));
    const ctx = preview.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(canvas, 0, 0, preview.width, preview.height);
    return await new Promise<Blob | null>(resolve => preview!.toBlob(resolve, 'image/webp', 0.82));
  } catch {
    return null;
  } finally {
    if (canvas) canvas.width = canvas.height = 0;
    if (preview) preview.width = preview.height = 0;
  }
}

export async function prepareSnapshot(doc: EditorDocument, scene: Omit<CanvasExportScene, 'exportScale'>, title: string, signal: AbortSignal) {
  // Keep the captured images alive through serialization and optional preview
  // work. A timed-out preview is abandoned and can never affect the save.
  const unpin = pinDraftAssetSnapshot(doc);
  try {
    const { scene: stored, assets } = await abortable(prepareStoredScene(doc), signal);
    const unpinPreview = pinDraftAssetSnapshot(doc);
    const render = thumbnail(scene);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let preview: Blob | null = null;
    try {
      preview = await abortable(Promise.race([
        render, new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 7000); }),
      ]), signal);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      // A timed-out optional render is abandoned, not allowed to retain a
      // document's image URLs indefinitely. Its late failure is harmless.
      unpinPreview();
    }
    return await abortable(encodeVerifiedProjectSnapshot(stored, title, assets, signal, preview), signal);
  } finally {
    unpin();
  }
}

