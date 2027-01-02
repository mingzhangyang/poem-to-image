import { getOperationalHealth, pruneExpiredRateLimits } from './db';
import { logError, logInfo } from './observability';
import type { WorkerEnv } from './env';
import { pruneOrphanedShareAttempts, pruneRevokedShareAssets } from './shares';
import { REPORT_RETENTION_DAYS } from './gallery';
import { drainGalleryNotifications } from './galleryNotifications';
import { maintainPrivateProjects } from './privateProjects/cleanup';
import { maintainPrivateBudget } from './privateProjects/budgetHealth';
import { drainPaymentRiskAlerts } from './paymentRiskNotifications';
import { sweepUnsettledOrders } from './orderSweep';
import { measureLegacyShareBytes } from './shares/measure';
import { maintainShareBudgets } from './shares/budgetHealth';

// A failed cleanup has an unknown count, not a successful count of zero.
async function cleanupCount(event: string, task: () => Promise<number>): Promise<number | null> {
  try {
    return await task();
  } catch (error) {
    logError(event, error);
    return null;
  }
}

export async function runOperationalChecks(env: WorkerEnv): Promise<void> {
  // Each cleanup step is isolated so one failing statement cannot skip the
  // notification drain or the health report that follows it.
  await env.DB.prepare(`UPDATE shared_artworks SET revoked_at = CURRENT_TIMESTAMP, title = '', author = '', assets_deleted_at = CASE WHEN image_key IS NULL AND card_key IS NULL THEN CURRENT_TIMESTAMP ELSE assets_deleted_at END WHERE revoked_at IS NULL AND expires_at IS NOT NULL AND expires_at <= CURRENT_TIMESTAMP`).run()
    .catch((error) => logError('ops.share_expiry_failed', error));
  // Drop reports of revoked or missing shares, reports a maintainer review
  // resolved (filed under an earlier review generation), and open reports past
  // the retention period, so no report is kept indefinitely.
  await env.DB.prepare(`DELETE FROM share_reports
    WHERE NOT EXISTS (SELECT 1 FROM shared_artworks s WHERE s.id = share_reports.share_id AND s.revoked_at IS NULL)
      OR review_generation < (SELECT s.gallery_review_generation FROM shared_artworks s WHERE s.id = share_reports.share_id)
      OR created_at < datetime('now', ?)`).bind('-' + REPORT_RETENTION_DAYS + ' days').run()
    .catch((error) => logError('ops.report_prune_failed', error));
  await drainGalleryNotifications(env).catch((error) => logError('gallery.notification_drain_failed', error));
  await drainPaymentRiskAlerts(env).catch(error => logError('billing.risk_drain_failed', error));
  // Before the health counts, so an order sent to review here is included.
  const orderSweep = await sweepUnsettledOrders(env).catch((error) => {
    logError('billing.order_sweep_failed', error);
    return null;
  });
  const [health, prunedRateLimits, cleanedShareAssets, cleanedOrphanedAttempts, cleanedPrivateProjectObjects, measuredLegacyShares] = await Promise.all([
    getOperationalHealth(env.DB),
    cleanupCount('ops.rate_limit_prune_failed', () => pruneExpiredRateLimits(env.DB)),
    cleanupCount('ops.share_asset_prune_failed', () => pruneRevokedShareAssets(env)),
    cleanupCount('ops.orphaned_attempt_prune_failed', () => pruneOrphanedShareAttempts(env)),
    env.PRIVATE_PROJECTS ? cleanupCount('ops.private_project_prune_failed', () => maintainPrivateProjects(env.DB, env.PRIVATE_PROJECTS!)) : Promise.resolve(null),
    cleanupCount('ops.share_measurement_failed', () => measureLegacyShareBytes(env)),
  ]);
  // Hourly lightweight budget guard; full daily/weekly reporting is gated
  // inside the task. Reporting failures cannot suppress reconciliation.
  await maintainPrivateBudget(env).catch(error => logError('private.budget_health_failed', error));
  await maintainShareBudgets(env).catch(error => logError('share.budget_health_failed', error));
  const fields = {
    ...health,
    // Unknown, not zero, when the sweep itself failed.
    recoveredPaidOrders: orderSweep?.recovered ?? null,
    failedOrderChecks: orderSweep?.failed ?? null,
    prunedRateLimits, cleanedShareAssets, cleanedOrphanedAttempts, cleanedPrivateProjectObjects, measuredLegacyShares,
  };
  const hasAlert = health.paidPendingOrders > 0
    // A recovered order means its webhook never arrived; a failed check or
    // sweep means a customer may have paid without receiving the purchase.
    || !orderSweep || orderSweep.recovered > 0 || orderSweep.failed > 0
    || health.reviewItems > 0
    || health.billingInvariantFailures > 0
    || health.staleGenerationReservations > 0
    // Without the binding (e.g. staging) mail is intentionally not sent.
    || (Boolean(env.GALLERY_REVIEW_EMAIL) && health.staleGalleryNotifications > 0);

  if (hasAlert) {
    logError('ops.reconciliation_alert', new Error('Operational reconciliation requires attention.'), fields);
    return;
  }

  logInfo('ops.reconciliation_healthy', fields);
}
