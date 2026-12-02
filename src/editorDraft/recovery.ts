import { EMERGENCY_KEY, LEGACY_KEY, LEGACY_LIMIT_BYTES, type EditorDraftState, type LocalEditorDraftState } from './format';
import { isDraftState } from './validation';

export function legacyDraft(): EditorDraftState | null {
  const raw = window.localStorage.getItem(LEGACY_KEY);
  if (raw === null) return null;
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw) as unknown;
  } catch {
    throw new Error('LEGACY_DRAFT_INVALID');
  }
  if (!isDraftState(decoded)) throw new Error('LEGACY_DRAFT_INVALID');
  const { work: _work, ...artwork } = decoded as LocalEditorDraftState;
  void _work;
  return {
    ...artwork,
    decorations: { ...decoded.decorations, signatures: decoded.decorations.signatures ?? [] },
  };
}

interface EmergencyDraft {
  version: 1;
  baseRevision: number;
  scene: LocalEditorDraftState;
}

/** Synchronous, small metadata-only checkpoint for navigation during debounce. */
export function checkpointEditorDraft(scene: LocalEditorDraftState, baseRevision: number): void {
  const urls = [scene.background.backgroundImage, ...scene.decorations.logos.map((item) => item.imageUrl)];
  if (urls.some((url) => url?.startsWith('blob:') || url?.startsWith('data:'))) return;
  try {
    const serialized = JSON.stringify({ version: 1, baseRevision, scene } satisfies EmergencyDraft);
    if (new TextEncoder().encode(serialized).byteLength <= LEGACY_LIMIT_BYTES) {
      window.localStorage.setItem(EMERGENCY_KEY, serialized);
    }
  } catch {
    // The persistent save will surface its own failure; this is a best effort
    // checkpoint for small metadata-only changes in browsers exiting early.
  }
}

export function pendingEmergencyDraft(revision: number): LocalEditorDraftState | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(EMERGENCY_KEY);
  } catch {
    // A valid IndexedDB document must remain readable when localStorage is
    // disabled by browser policy. The emergency mirror is optional.
    return null;
  }
  if (!raw) return null;
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw) as unknown;
  } catch {
    throw new Error('DRAFT_RECOVERY_INVALID');
  }
  if (!decoded || typeof decoded !== 'object') throw new Error('DRAFT_RECOVERY_INVALID');
  const entry = decoded as Partial<EmergencyDraft>;
  if (entry.version !== 1 || !Number.isSafeInteger(entry.baseRevision)
    || !isDraftState(entry.scene)) throw new Error('DRAFT_RECOVERY_INVALID');
  // A newer committed document wins over an old tab's crash checkpoint.
  if (entry.baseRevision !== revision) return null;
  return {
    ...entry.scene,
    decorations: { ...entry.scene.decorations, signatures: entry.scene.decorations.signatures ?? [] },
  };
}

export function mirrorLegacyWithoutAssets(scene: LocalEditorDraftState): void {
  // Preserve old versions' fast metadata recovery without writing broken blob
  // URLs or exceeding localStorage limits. IndexedDB is the authoritative copy.
  const urls = [scene.background.backgroundImage, ...scene.decorations.logos.map((logo) => logo.imageUrl)];
  if (urls.some((url) => url?.startsWith('blob:') || url?.startsWith('data:'))) return;
  try {
    const { work: _work, ...artwork } = scene;
    void _work;
    const serialized = JSON.stringify(artwork);
    if (new TextEncoder().encode(serialized).byteLength <= LEGACY_LIMIT_BYTES) {
      window.localStorage.setItem(LEGACY_KEY, serialized);
    }
  } catch {
    // The IndexedDB transaction already committed. LocalStorage is optional.
  }
}
