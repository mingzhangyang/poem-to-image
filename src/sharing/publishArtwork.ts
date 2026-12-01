import {
  PendingShareConflict, fingerprintArtwork, removePublishCredentialsSafely,
} from './publishProtocol';
import {
  prepareLocalShare, markLocalSharePublished, markLocalShareExpired, markLocalShareRevokedSafely,
} from './shareLibrary';

export interface PublishedShare {
  id: string;
  url: string;
  deleteToken: string;
  /** Set when the public share is live but saving its revocation token failed
   * and a best-effort automatic rollback did not confirm removal. */
  recoveryRequired?: boolean;
  /** A request may have committed even though the response was lost.
   * Keep the pre-persisted ID and deletion capability and retry idempotently. */
  statusUnknown?: boolean;
  /** Diagnostic status only; never includes a deletion key or server message. */
  failureDetail?: string;
  /** A different canvas cannot safely replay the previous snapshot. */
  pendingChanged?: boolean;
  failureCode?: 'SHARE_QUOTA_EXCEEDED' | 'SHARE_USAGE_PENDING' | 'SHARE_EXPIRY_NOT_ALLOWED' | 'SHARE_POLICY_CHANGED' | 'SHARE_AUTH_REQUIRED'
    | 'SHARE_PUBLISH_PAUSED' | 'SHARE_DAILY_BUDGET_EXCEEDED' | 'SHARE_STORAGE_BUDGET_EXCEEDED'
    | 'SHARE_BUDGET_UNAVAILABLE' | 'SHARE_BUDGET_WARMING_UP';
}

type ShareExpiry = '7d' | '30d' | 'never';
interface ShareAssets {
  artwork: Blob;
  card: Blob;
  thumbnail: Blob | null;
}

/** Publish an immutable rendered snapshot, independently of React or dialog state.
 * Keep credentials and recovery decisions at the publication boundary.
 */
export async function publishArtwork(
  createShareAssets: () => Promise<ShareAssets>,
  poem: { title: string; author: string },
  expiry: ShareExpiry = '7d',
  getAuthorization: () => Promise<string | null> = async () => null,
  publicationUserId: string | null = null,
): Promise<PublishedShare> {
  const { artwork, card, thumbnail } = await createShareAssets();
  const title = poem.title.trim().slice(0, 120);
  const author = poem.author.trim().slice(0, 100);
  const fingerprint = await fingerprintArtwork(artwork, card, title, author);
  const link = (id: string) => new URL('/s/' + id, window.location.origin).toString();

  let credentials;
  try {
    credentials = await prepareLocalShare(fingerprint, title, author, expiry, publicationUserId);
  } catch (error) {
    if (error instanceof PendingShareConflict) {
      // Never silently replace credentials for a possibly public prior
      // upload. Surface the old ID/key so the creator can resolve it first.
      const pending = error.pending;
      return {
        id: pending.id, url: link(pending.id),
        deleteToken: pending.deleteToken, statusUnknown: true, pendingChanged: true,
      };
    }
    throw error;
  }

  const unknown = (failureDetail: string): PublishedShare => ({
    id: credentials.id, url: link(credentials.id),
    deleteToken: credentials.deleteToken, statusUnknown: true, failureDetail,
  });

  const confirmed = async (): Promise<PublishedShare> => {
    try {
      await markLocalSharePublished(credentials.id, credentials.deleteToken, title, author);
    } catch {
      // Publishing succeeded remotely but we could not update local history.
      // Keep the key in this recovery dialog for an independent backup.
      return { id: credentials.id, url: link(credentials.id),
        deleteToken: credentials.deleteToken, recoveryRequired: true };
    }
    return { id: credentials.id, url: link(credentials.id), deleteToken: credentials.deleteToken };
  };

  // A dropped POST may have completed. A creator-authorized read-only
  // verification checks BOTH the deletion capability and the exact image
  // fingerprint. Public metadata alone could be somebody else's ID.
  // Both R2 images must also be publicly readable before reporting success.
  const confirmPublished = async (): Promise<boolean> => {
    // One shared deadline covers the authenticated D1 check AND both R2 HEADs.
    // A stuck optional probe must not lock the creator's recovery dialog.
    const signal = AbortSignal.timeout(8_000);
    try {
      const result = await fetch('/api/shares/' + encodeURIComponent(credentials.id) + '/verify', {
        method: 'POST',
        headers: {
          'X-Share-Delete-Token': credentials.deleteToken,
          'X-Share-Fingerprint': credentials.fingerprint,
        },
        cache: 'no-store',
        signal,
      });
      if (!result.ok) return false;
      const share = await result.json() as { status?: string; imageUrl?: string; cardUrl?: string };
      const base = '/s/' + credentials.id + '/';
      const imageUrl = share.imageUrl ?? '';
      const cardUrl = share.cardUrl ?? '';
      if (share.status !== 'published' || ![base + 'image.png', base + 'image.jpg'].includes(imageUrl)
        || cardUrl !== base + 'card.jpg') return false;
      const [image, card] = await Promise.all([
        fetch(imageUrl, { method: 'HEAD', cache: 'no-store', signal }),
        fetch(cardUrl, { method: 'HEAD', cache: 'no-store', signal }),
      ]);
      return image.ok && card.ok;
    } catch {
      return false;
    }
  };
  const uncertainUnlessPublished = async (failureDetail: string): Promise<PublishedShare> =>
    await confirmPublished() ? await confirmed() : unknown(failureDetail);

  const form = new FormData();
  form.append('id', credentials.id);
  form.append('deleteToken', credentials.deleteToken);
  form.append('artwork', artwork, artwork.type === 'image/png' ? 'artwork.png' : 'artwork.jpg');
  form.append('card', card, 'card.jpg');
  // Derived preview is intentionally outside the immutable publication
  // fingerprint, so existing pending credentials remain replayable.
  if (thumbnail) form.append('thumbnail', thumbnail, 'thumb.jpg');
  form.append('title', title);
  form.append('author', author);
  form.append('expiry', expiry);

  // Get the original account token immediately before upload, after durable
  // local credential persistence. Never downgrade a signed-in failure.
  const token = await getAuthorization();
  if (publicationUserId === null ? token !== null : !token) throw new Error('SHARE_AUTH_REQUIRED');
  let response: Response;
  try {
    response = await fetch('/api/shares', { method: 'POST', body: form,
      headers: token ? { Authorization: 'Bearer ' + token } : undefined, redirect: 'error' });
  } catch {
    // Keep the pre-stored ID and token: a transport failure may follow a
    // successful server commit, which the read-only probe can detect.
    return uncertainUnlessPublished('NETWORK_ERROR');
  }

  let body: Partial<PublishedShare> & { code?: string };
  try {
    body = await response.json() as Partial<PublishedShare> & { code?: string };
  } catch {
    return uncertainUnlessPublished('HTTP ' + response.status + ' · INVALID_RESPONSE');
  }
  if (!response.ok) {
    if (response.status === 410 && body.code === 'SHARE_EXPIRED') {
      await markLocalShareExpired(credentials.id, credentials.deleteToken);
      throw new Error('SHARE_EXPIRED');
    }
    if (body.code === 'SHARE_CANCELLED') {
      await markLocalShareRevokedSafely(credentials.id, credentials.deleteToken);
      removePublishCredentialsSafely(credentials.id, credentials.deleteToken);
      throw new Error('SHARE_CANCELLED');
    }
    if (body.code === 'SHARE_CONTENT_MISMATCH' || body.code === 'SHARE_ID_CONFLICT') {
      // The server explicitly rejected this snapshot or creator capability.
      // A public artwork with the same ID must never override that conflict.
      return unknown('HTTP ' + response.status + ' · ' + body.code);
    }
    const failureCode = response.status === 401 ? 'SHARE_AUTH_REQUIRED' : body.code;
    if (failureCode === 'SHARE_QUOTA_EXCEEDED' || failureCode === 'SHARE_USAGE_PENDING'
      || failureCode === 'SHARE_EXPIRY_NOT_ALLOWED' || failureCode === 'SHARE_POLICY_CHANGED' || failureCode === 'SHARE_AUTH_REQUIRED'
      || failureCode === 'SHARE_PUBLISH_PAUSED' || failureCode === 'SHARE_DAILY_BUDGET_EXCEEDED'
      || failureCode === 'SHARE_STORAGE_BUDGET_EXCEEDED' || failureCode === 'SHARE_BUDGET_UNAVAILABLE'
      || failureCode === 'SHARE_BUDGET_WARMING_UP') {
      if (await confirmPublished()) return await confirmed();
      return { ...unknown('HTTP ' + response.status + ' · ' + failureCode), failureCode };
    }
    // 4xx and 5xx responses must not be mislabeled as an interrupted
    // response. Keep the pending reservation until server-confirmed revoke.
    const code = typeof body.code === 'string' && /^[A-Z][A-Z0-9_]{1,63}$/.test(body.code)
      ? ' · ' + body.code : '';
    return uncertainUnlessPublished('HTTP ' + response.status + code);
  }
  if (body.id !== credentials.id || body.deleteToken !== credentials.deleteToken) {
    return uncertainUnlessPublished('HTTP ' + response.status + ' · INVALID_RESPONSE');
  }
  return await confirmed();
}
