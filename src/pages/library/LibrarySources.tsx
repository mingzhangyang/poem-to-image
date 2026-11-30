import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { AuthSignInButton } from '../../components/auth/ClerkUi';
import { readOwnedElsewhere } from '../../sharing/accountSharesApi';
import { shareCopy } from '../../sharing/copy';
import { galleryCopy } from '../../sharing/galleryCopy';
import { createLocalSharesReader, type LocalShare } from '../../sharing/shareLibrary';
import { useAccountShares } from '../../sharing/useAccountShares';
import { useLocalShares } from '../../sharing/useLocalShares';
import type { Language } from '../../translations';
import { AccountDetail, LocalDetail } from './LibraryDetail';
import { LibraryLayout } from './LibraryLayout';
import { projectSignedInCollection, type Group, type Item } from './libraryCollectionModel';

/** Anonymous and account sources keep their existing ownership and hook lifetimes. */
export function AnonymousLibrary({ language, signInLabel }: { language: Language; signInLabel: string }) {
  const local = useLocalShares({ language });
  const gallery = galleryCopy[language];
  const copy = shareCopy[language];
  const ownedElsewhere = useMemo(() => readOwnedElsewhere(), []);
  const items = local.records.map((share): Item => ({ kind: 'local', share }));
  return (
    <LibraryLayout
      language={language}
      loading={!local.loaded}
      promos={null}
      alerts={(
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--app-accent-200) bg-(--app-accent-50) p-3 text-sm text-(--app-accent-800)">
            <p className="min-w-0 flex-1">{gallery.managerSignInHint}</p>
            <AuthSignInButton mode="modal">
              <button type="button" className="app-button-primary inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold">
                <LogIn className="h-4 w-4" />{signInLabel}
              </button>
            </AuthSignInButton>
          </div>
          {local.error ? <p role="alert" className="text-sm text-red-700">{local.error}</p> : null}
        </>
      )}
      groups={[{ items }]}
      empty={copy.libraryEmpty}
      renderDetail={(item) => item.kind === 'local' ? (
        <LocalDetail share={item.share} language={language} local={local}
          ownedElsewhere={ownedElsewhere.has(item.share.id)} />
      ) : null}
    />
  );
}

export function SignedInLibrary({ language }: { language: Language }) {
  const { id: detailId } = useParams();
  const [accountIds, setAccountIds] = useState<ReadonlySet<string> | null>(null);
  const readLocalShares = useMemo(() => createLocalSharesReader(), []);
  const account = useAccountShares({ language, detailId, onAccountIds: setAccountIds, readLocalShares });
  const local = useLocalShares({ language, readLocalShares });
  const gallery = galleryCopy[language];
  const { shares, detailShare, detailLoading, detailError, retryDetail, nextCursor, loadingMore,
    unclaimed, loadFailed, loadDiagnostic, busy, error, notice, claimAll, load, loadMore } = account;
  // Recomputed after each account load, which is when a claim can change it.
  const ownedElsewhere = useMemo(() => (accountIds ? readOwnedElsewhere() : new Set<string>()), [accountIds]);

  const claim = async (targets?: LocalShare[]) => {
    await claimAll(targets);
    await local.refresh();
  };

  const { visibleShares, localOnly, collectionPending } = projectSignedInCollection({
    shares, detailShare, accountIds, localRecords: local.records, localLoaded: local.loaded, busy,
  });
  const groups: Group[] = [];
  if (visibleShares?.length || nextCursor) {
    groups.push({
      title: gallery.libraryAccountGroup,
      items: (visibleShares ?? []).map((share) => ({ kind: 'account', share })),
      footer: nextCursor ? (
        <button type="button" onClick={() => void loadMore()} disabled={loadingMore || account.ownershipLoading}
          className="library-secondary mx-auto mt-5 block min-h-11 rounded-lg px-6 py-2.5 text-sm font-medium disabled:opacity-50">
          {loadingMore ? gallery.loading : gallery.loadMore}
        </button>
      ) : undefined,
    });
  }
  if (!collectionPending && localOnly.length) {
    groups.push({ title: gallery.localOnlyTitle, items: localOnly.map((share) => ({ kind: 'local', share })) });
  }

  return (
    <LibraryLayout
      language={language}
      loading={(shares === null && !loadFailed) || detailLoading
        || (!!detailId && (account.ownershipLoading || collectionPending))
        || (collectionPending && !visibleShares?.length)}
      collectionPending={collectionPending}
      detailUnavailable={loadFailed || !!detailError}
      promos={unclaimed.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--app-accent-200) bg-(--app-accent-50) p-3 text-sm text-(--app-accent-800)">
          <p className="min-w-0 flex-1 basis-48" title={(loadFailed ? gallery.claimRecoveryBanner : gallery.claimBanner).replace('{count}', String(unclaimed.length))}>
            {(loadFailed ? gallery.claimRecoveryBanner : gallery.claimBannerShort).replace('{count}', String(unclaimed.length))}
          </p>
          <button type="button" onClick={() => void claim()} disabled={!!busy}
            className="app-button-secondary shrink-0 rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50">
            {busy === 'claim' ? gallery.loading : gallery.claimButton}
          </button>
        </div>
      ) : null}
      alerts={(
        <>
          {notice ? <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">{notice}</p> : null}
          {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
          {local.error ? <p role="alert" className="text-sm text-red-700">{local.error}</p> : null}
          {detailError ? (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              <span>{gallery.accountLoadError}<span className="block text-xs">{detailError}</span></span>
              <button type="button" onClick={retryDetail} className="shrink-0 underline">{gallery.retry}</button>
            </div>
          ) : null}
          {loadFailed ? (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              <span>{gallery.accountLoadError}{loadDiagnostic ? <span className="block text-xs">{loadDiagnostic}</span> : null}</span>
              <button type="button" onClick={() => void load()} className="shrink-0 underline">{gallery.retry}</button>
            </div>
          ) : null}
        </>
      )}
      groups={groups}
      empty={loadFailed ? null : gallery.accountEmpty}
      renderDetail={(item) => item.kind === 'account' ? (
        <AccountDetail share={item.share} language={language} state={account} />
      ) : (
        <LocalDetail share={item.share} language={language} local={local}
          ownedElsewhere={ownedElsewhere.has(item.share.id)}
          onClaim={() => void claim([item.share])} claiming={busy === 'claim'} />
      )}
    />
  );
}
