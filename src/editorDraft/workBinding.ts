/** Account-scoped local session metadata; never part of an exported artwork. */
export interface DraftProjectTarget {
  accountId: string;
  id: string;
  revision: number;
  title: string;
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
  return { accountId: b.accountId, id: b.id, revision: b.revision, title: b.title, clean: b.revision > 0 && b.clean };
}

export function draftTargetForAccount(binding: DraftWorkBinding | null, accountId: string | null) {
  return accountId && binding?.accountId === accountId ? binding : null;
}
