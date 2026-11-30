import { ASSET_PREFIX, type EditorDraftState, type LoadedEditorDraft, type StoredDraft } from './format';

interface Asset {
  key: string;
  blob: Blob;
}

// A URL remains usable while the active editor/undo history or an in-flight
// write owns it. Never revoke it merely because React replays an effect.
const liveAssets = new Map<string, Asset>();
const editorReferences = new Map<string, Set<string>>();
const saveReferences = new Map<string, number>();
// Uploads are staged synchronously before React can commit their new URL.
// The editor's history lease adopts them after commit; until then an unrelated
// save is never allowed to revoke their URL or discard their Blob.
const stagedAssets = new Set<string>();

export function sceneAssetUrls(scene: EditorDraftState): string[] {
  return [scene.background.backgroundImage, ...scene.decorations.logos.map((logo) => logo.imageUrl)]
    .filter((url): url is string => typeof url === 'string' && (url.startsWith('blob:') || url.startsWith('data:')));
}

export function pruneUnusedAssets(): void {
  const retained = new Set(stagedAssets);
  for (const urls of editorReferences.values()) for (const url of urls) retained.add(url);
  for (const url of saveReferences.keys()) retained.add(url);
  for (const url of liveAssets.keys()) {
    if (retained.has(url)) continue;
    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    liveAssets.delete(url);
  }
}

/** Transfer staging ownership before the navigation handoff can be released. */
export function adoptEditorAssetReferences(editorId: string, urls: Iterable<string>): Set<string> {
  const ownedUrls = new Set(urls);
  // Atomically transfer staging ownership to the committed editor/history.
  editorReferences.set(editorId, ownedUrls);
  for (const url of ownedUrls) stagedAssets.delete(url);
  return ownedUrls;
}

export function releaseEditorDraftAssets(editorId: string): void {
  editorReferences.delete(editorId);
  pruneUnusedAssets();
}

/** Register ownership *before* scheduling React state updates. */
export function registerDraftAssetObjectUrl(url: string, blob: Blob): void {
  if (!url.startsWith('blob:')) return;
  liveAssets.set(url, { key: crypto.randomUUID(), blob });
  stagedAssets.add(url);
}

/**
 * Discard an upload that never became the current editor scene. If the URL
 * was already adopted by history or pinned by a save, those owners keep it.
 */
export function discardDraftAssetRegistration(url: string): void {
  if (stagedAssets.delete(url)) pruneUnusedAssets();
}

/** Hold the latest unsaved scene across unmount and any detached save chain. */
export function pinDraftAssetSnapshot(scene: EditorDraftState): () => void {
  return pinSaveAssets(scene);
}

export function pinSaveAssets(scene: EditorDraftState): () => void {
  const urls = sceneAssetUrls(scene);
  for (const url of urls) saveReferences.set(url, (saveReferences.get(url) ?? 0) + 1);
  return () => {
    for (const url of urls) {
      const remaining = (saveReferences.get(url) ?? 1) - 1;
      if (remaining > 0) saveReferences.set(url, remaining);
      else saveReferences.delete(url);
    }
    pruneUnusedAssets();
  };
}

function resourceId(url: string | null | undefined): string | null {
  return url?.startsWith(ASSET_PREFIX) ? url.slice(ASSET_PREFIX.length) : null;
}

export function referencedAssetIds(scene: EditorDraftState): Set<string> {
  const ids = new Set<string>();
  const urls = [
    scene.background.backgroundImage,
    ...scene.decorations.logos.map((logo) => logo.imageUrl),
  ];
  for (const url of urls) {
    const id = resourceId(url);
    if (id) ids.add(id);
  }
  return ids;
}

/** Hydrate the authoritative document only after recovery-source selection. */
export function hydrateStoredDraft(record: StoredDraft, blobs: Map<string, Blob>): LoadedEditorDraft {
  const urlById = new Map<string, string>();
  const objectUrls: string[] = [];
  try {
    for (const [id, blob] of blobs) {
      const url = URL.createObjectURL(blob);
      urlById.set(id, url);
      objectUrls.push(url);
      liveAssets.set(url, { key: id, blob });
      // Boot loading is asynchronous too; an older editor save can finish
      // before this newly created URL is adopted by React's editor history.
      stagedAssets.add(url);
    }
    const hydrateUrl = (url: string | null | undefined): string | null => {
      const id = resourceId(url);
      if (!id) return url ?? null;
      const hydrated = urlById.get(id);
      if (!hydrated) throw new Error('DRAFT_ASSET_MISSING');
      return hydrated;
    };
    return {
      state: {
        ...record.scene,
        background: {
          ...record.scene.background,
          backgroundImage: hydrateUrl(record.scene.background.backgroundImage),
        },
        decorations: {
          ...record.scene.decorations,
          logos: record.scene.decorations.logos.map((logo) => ({
            ...logo, imageUrl: hydrateUrl(logo.imageUrl) ?? '',
          })),
        },
      },
      revision: record.revision,
      objectUrls,
      recoveredPending: false,
    };
  } catch (error) {
    releaseDraftObjectUrls(objectUrls);
    throw error;
  }
}

export function releaseDraftObjectUrls(urls: string[]): void {
  // Used for cancelled boot loads, before an editor can own these URLs.
  for (const url of urls) {
    stagedAssets.delete(url);
    URL.revokeObjectURL(url);
    liveAssets.delete(url);
  }
}

async function persistUrl(url: string | null | undefined, assets: Map<string, Blob>): Promise<string | null> {
  if (!url || (!url.startsWith('blob:') && !url.startsWith('data:'))) return url ?? null;
  let asset = liveAssets.get(url);
  if (!asset) {
    // Blob and data URLs are only valid in their creating browser session.
    // Resolve all of them before opening the short-lived IndexedDB transaction.
    const response = await fetch(url);
    if (!response.ok) throw new Error('DRAFT_ASSET_UNREADABLE');
    const blob = await response.blob();
    if (!blob.size) throw new Error('DRAFT_ASSET_UNREADABLE');
    asset = { key: crypto.randomUUID(), blob };
    liveAssets.set(url, asset);
  }
  assets.set(asset.key, asset.blob);
  return ASSET_PREFIX + asset.key;
}

export async function prepareStoredScene(scene: EditorDraftState): Promise<{ scene: EditorDraftState; assets: Map<string, Blob> }> {
  const assets = new Map<string, Blob>();
  const [backgroundImage, logos] = await Promise.all([
    persistUrl(scene.background.backgroundImage, assets),
    Promise.all(scene.decorations.logos.map(async (logo) => ({
      ...logo,
      imageUrl: (await persistUrl(logo.imageUrl, assets)) ?? '',
    }))),
  ]);
  return {
    scene: {
      ...scene,
      background: { ...scene.background, backgroundImage },
      decorations: { ...scene.decorations, logos },
    },
    assets,
  };
}
