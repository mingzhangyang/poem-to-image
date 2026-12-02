/** Account-scoped local session metadata; never part of an exported artwork. */
export interface DraftProjectTarget {
  accountId: string;
  id: string;
  revision: number;
  title: string;
  /** A PUT or deletion may have committed without a definitive acknowledgement. */
  uncertain?: true;
  /** Retain the browser scene, but never reuse a deleted cloud ID. */
  deleted?: true;
}
export interface DraftWorkBinding extends DraftProjectTarget {
  clean: boolean;
}

export function readDraftWorkBinding(value: unknown): DraftWorkBinding | null {
  if (!value || typeof value !== 'object') return null;
  const b = value as Partial<DraftWorkBinding>;
  if (typeof b.accountId !== 'string' || !b.accountId
    || typeof b.id !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(b.id)
    || typeof b.revision !== 'number' || !Number.isSafeInteger(b.revision) || b.revision < 0
    || typeof b.title !== 'string' || !b.title.trim() || b.title.length > 120
    || typeof b.clean !== 'boolean') return null;
  const deleted = b.deleted === true;
  const uncertain = b.uncertain === true && !deleted;
  return { accountId: b.accountId, id: b.id, revision: b.revision, title: b.title,
    clean: b.revision > 0 && b.clean && !deleted && !uncertain,
    ...(deleted ? { deleted: true as const } : {}), ...(uncertain ? { uncertain: true as const } : {}) };
}

export function draftTargetForAccount(binding: DraftWorkBinding | null, accountId: string | null) {
  return accountId && binding?.accountId === accountId && !binding.deleted ? binding : null;
}

export interface DraftDeletionMarker {
  revision: number;
  confirmed: boolean;
}

/** Only a marker looked up by this exact account/project key may be applied. */
export function reconcileDraftWorkDeletion(binding: DraftWorkBinding, marker: DraftDeletionMarker | null): DraftWorkBinding {
  if (!marker || binding.deleted) return binding;
  if (marker.confirmed) return { ...binding, clean: false, deleted: true };
  // A later acknowledged revision supersedes an unconfirmed deletion attempt.
  if (binding.revision > marker.revision || binding.uncertain) return binding;
  return { ...binding, clean: false, uncertain: true };
}

/** Reconcile an already-mounted editor using authoritative local storage.
 * A stale read (another work/revision, edits, or unmount) cannot invalidate
 * a replacement binding or authorize an unconfirmed destructive transition.
 */
export async function checkCurrentDraftWorkDeletion(
  target: DraftProjectTarget,
  readCurrent: () => DraftWorkBinding | null,
  readMarker: (accountId: string, projectId: string) => Promise<DraftDeletionMarker | null>,
  invalidate: (binding: DraftWorkBinding) => void,
): Promise<boolean> {
  const before = readCurrent();
  if (!before || before.deleted || before.accountId !== target.accountId
    || before.id !== target.id || before.revision !== target.revision) return false;
  let marker: DraftDeletionMarker | null;
  try {
    marker = await readMarker(before.accountId, before.id);
  } catch {
    // Storage could not establish that the old acknowledgement is still
    // valid. Preserve the draft and require explicit confirmation.
    marker = { revision: before.revision, confirmed: false };
  }
  if (readCurrent() !== before) return false;
  const next = reconcileDraftWorkDeletion(before, marker);
  if (next !== before) {
    invalidate(next);
    return false;
  }
  return before.clean;
}
