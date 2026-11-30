import type { ReactNode } from 'react';
import type { AccountShare } from '../../sharing/accountSharesApi';
import type { LocalShare } from '../../sharing/shareLibrary';

export type Item = { kind: 'account'; share: AccountShare } | { kind: 'local'; share: LocalShare };
export interface Group { title?: string; items: Item[]; footer?: ReactNode }
export type LibraryView = 'grid' | 'list';

interface SignedInCollectionInput {
  shares: AccountShare[] | null;
  detailShare: AccountShare | null;
  accountIds: ReadonlySet<string> | null;
  localRecords: LocalShare[];
  localLoaded: boolean;
  busy: string;
}

/** Keep ownership reconciliation separate from the rendering and mutation lifecycle. */
export function projectSignedInCollection({
  shares, detailShare, accountIds, localRecords, localLoaded, busy,
}: SignedInCollectionInput) {
  const visibleShares = detailShare ? [...(shares ?? []), detailShare] : shares;

  // Only a completed ownership lookup may hide this browser's keys; until
  // then, and if the account cannot be loaded, every local share stays listed.
  // A share being claimed stays listed until the reloaded account list has it,
  // so the open preview never disappears in between.
  const inAccountList = new Set(visibleShares?.map((share) => share.id));
  const localOnly = localRecords.filter((share) => !accountIds?.has(share.id)
    || (busy === 'claim' && !inAccountList.has(share.id)));
  const collectionPending = accountIds === null || !localLoaded;
  return { visibleShares, localOnly, collectionPending };
}
