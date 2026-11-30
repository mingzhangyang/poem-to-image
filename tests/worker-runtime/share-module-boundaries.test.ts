import { describe, expect, it } from 'vitest';
import * as share from '../../worker/shares';
import { publishShare } from '../../worker/shares/publish';
import { deleteShare } from '../../worker/shares/revoke';
import { verifyShareForRecovery } from '../../worker/shares/recovery';
import { getShareReadiness } from '../../worker/shares/readiness';
import { getShareApi, getShareImage, getShareHtml } from '../../worker/shares/publicRead';
import { deleteRevokedShareAssets, pruneRevokedShareAssets, pruneOrphanedShareAttempts, thumbnailKey } from '../../worker/shares/cleanup';
import { MAX_ARTWORK_BYTES, MAX_CARD_BYTES, MAX_SHARE_REQUEST_BYTES, MAX_THUMBNAIL_BYTES, validImage } from '../../worker/shares/uploadValidation';
import { hasAllowedOrigin, imagePath, isShareId, tokenHash } from '../../worker/shares/common';

describe('share module boundaries', () => {
  it('keeps the existing entry point identical to the domain implementations', () => {
    const publicExports = {
      publishShare, deleteShare, verifyShareForRecovery, getShareReadiness,
      getShareApi, getShareImage, getShareHtml, deleteRevokedShareAssets,
      pruneRevokedShareAssets, pruneOrphanedShareAttempts, hasAllowedOrigin,
      imagePath, isShareId, tokenHash, MAX_ARTWORK_BYTES, MAX_CARD_BYTES,
      MAX_SHARE_REQUEST_BYTES, MAX_THUMBNAIL_BYTES,
    };
    expect(Object.keys(share).sort()).toEqual(Object.keys(publicExports).sort());
    for (const key of Object.keys(publicExports) as (keyof typeof publicExports)[]) {
      expect(share[key]).toBe(publicExports[key]);
    }
  });

  it('retains the validation and deterministic object-key rules across modules', async () => {
    const id = 'ARTWORK00001';
    expect(isShareId(id)).toBe(true);
    expect(isShareId(id + '/')).toBe(false);
    expect(imagePath(id, 'image/png')).toBe('/s/' + id + '/image.png');
    expect(imagePath(id, 'image/jpeg')).toBe('/s/' + id + '/image.jpg');
    expect(thumbnailKey('shares/' + id + '/attempt/card.jpg')).toBe('shares/' + id + '/attempt/card.jpg.thumb.jpg');
    const bytes = new Uint8Array(24);
    bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
    const view = new DataView(bytes.buffer);
    view.setUint32(16, 1080);
    view.setUint32(20, 1350);
    const png = new File([bytes], 'artwork.png', { type: 'image/png' });
    expect(await validImage(png, 'artwork')).toBe(true);
    expect(await validImage(png, 'card')).toBe(false);
    view.setUint32(16, 4097);
    expect(await validImage(new File([bytes], 'large.png', { type: 'image/png' }), 'artwork')).toBe(false);
  });
});
