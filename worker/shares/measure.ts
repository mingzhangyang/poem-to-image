import type { WorkerEnv } from '../env';
import { logError } from '../observability';
import { available } from './common';
import { thumbnailKey } from './cleanup';

/** Read-only legacy measurement. Fair retry ordering means missing objects or
 * a transient HEAD failure cannot starve the rest of the bounded queue.
 * A required missing object remains unknown; never delete or rewrite artwork.
 */
export async function measureLegacyShareBytes(env: WorkerEnv, maxBatch = 25): Promise<number> {
  if (!available(env)) return 0;
  const { results } = await env.DB.prepare(`
    SELECT id, image_key, card_key FROM shared_artworks
    WHERE storage_bytes IS NULL AND published_at IS NOT NULL AND revoked_at IS NULL
      AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
    ORDER BY byte_checked_at, id LIMIT ?
  `).bind(maxBatch).all<{ id: string; image_key: string | null; card_key: string | null }>();
  let measured = 0;
  for (const row of results) {
    let bytes: number | null = null;
    try {
      if (row.image_key && row.card_key) {
        const [image, card, thumb] = await Promise.all([
          env.ARTWORKS.head(row.image_key), env.ARTWORKS.head(row.card_key),
          env.ARTWORKS.head(thumbnailKey(row.card_key)),
        ]);
        // Count even a physically present thumbnail whose original PUT was
        // ambiguous and hence never exposed through thumbnail_ready.
        if (image && card) bytes = image.size + card.size + (thumb?.size ?? 0);
      }
    } catch (error) {
      logError('share.measurement_failed', error, { id: row.id });
    }
    const changed = await env.DB.prepare(`
      UPDATE shared_artworks SET storage_bytes = ?, byte_checked_at = CURRENT_TIMESTAMP
      WHERE id = ? AND storage_bytes IS NULL AND revoked_at IS NULL
        AND image_key IS ? AND card_key IS ?
      RETURNING id
    `).bind(bytes, row.id, row.image_key, row.card_key).first<{ id: string }>();
    if (bytes !== null && changed?.id === row.id) measured++;
  }
  return measured;
}
