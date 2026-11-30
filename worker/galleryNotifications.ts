import type { WorkerEnv } from './env';
import { logError, logInfo } from './observability';

/** A durable lease coordinates request and cron retries. Delivery is at
 * least once: a crash after provider acceptance can still duplicate mail. */
export async function notifyGalleryPublication(env: WorkerEnv, id: string): Promise<void> {
  try {
    if (!env.GALLERY_REVIEW_EMAIL) {
      logInfo('gallery.notification_unconfigured', { shareId: id });
      return;
    }
    const from = env.GALLERY_EMAIL_FROM?.trim();
    const to = env.GALLERY_EMAIL_TO?.trim();
    if (!from || !to) {
      logError('gallery.notification_failed', new Error('Missing email address configuration'), {
        shareId: id, reason: 'missing_email_configuration',
      });
      return;
    }
    const lease = crypto.randomUUID();
    const row = await env.DB.prepare(
      `UPDATE gallery_notifications SET lease_until = datetime('now', '+5 minutes'), lease_token = ?
       WHERE share_id = ? AND sent_at IS NULL
         AND (lease_until IS NULL OR lease_until <= CURRENT_TIMESTAMP)
         AND EXISTS (SELECT 1 FROM shared_artworks s WHERE s.id = gallery_notifications.share_id
           AND s.published_at IS NOT NULL AND s.revoked_at IS NULL)
       RETURNING share_id`,
    ).bind(lease, id).first<{ share_id: string }>();
    if (!row) return;
    // Fixed addresses, public URL only; never transmit owner keys or user emails.
    // `to` must equal `destination_address` of the send_email binding in
    // wrangler.jsonc, which rejects any other recipient.
    const result = await env.GALLERY_REVIEW_EMAIL.send({
      from,
      to,
      subject: '[InkPoem] New public gallery artwork',
      text: [
        'A creator published an artwork to the public gallery. Please review it:',
        'https://inkpoem.com/s/' + row.share_id,
        '',
        'Unlist: npm run gallery:review -- reject ' + row.share_id,
        'Revoke entirely: npm run gallery:review -- remove ' + row.share_id,
        '',
        'The creator may have withdrawn the artwork since publication.',
      ].join('\n'),
    });
    // Provider acceptance is not final delivery. Keep the durable queue pending
    // when the response does not confirm acceptance, even without an exception.
    if (typeof result?.messageId !== 'string' || !result.messageId.trim()) {
      logError('gallery.notification_failed', new Error('Missing email message ID'), {
        shareId: id, reason: 'missing_message_id',
      });
      return;
    }
    await env.DB.prepare(
      'UPDATE gallery_notifications SET sent_at = CURRENT_TIMESTAMP, lease_until = NULL, lease_token = NULL WHERE share_id = ? AND lease_token = ?',
    ).bind(id, lease).run();
    logInfo('gallery.notification_sent', { shareId: id });
  } catch (error) {
    logError('gallery.notification_failed', error, { shareId: id });
  }
}

/** Hourly fallback for failures and migrated submissions, bounded per run. */
export async function drainGalleryNotifications(env: WorkerEnv): Promise<void> {
  await env.DB.prepare(
    `DELETE FROM gallery_notifications WHERE NOT EXISTS
      (SELECT 1 FROM shared_artworks s WHERE s.id = gallery_notifications.share_id AND s.revoked_at IS NULL)`,
  ).run();
  const { results } = await env.DB.prepare(
    `SELECT share_id FROM gallery_notifications WHERE sent_at IS NULL
       AND (lease_until IS NULL OR lease_until <= CURRENT_TIMESTAMP)
       ORDER BY created_at, share_id LIMIT 20`,
  ).all<{ share_id: string }>();
  if (!env.GALLERY_REVIEW_EMAIL) {
    if (results.length) logInfo('gallery.notification_unconfigured', { pending: results.length });
    return;
  }
  for (const row of results) await notifyGalleryPublication(env, row.share_id);
}
