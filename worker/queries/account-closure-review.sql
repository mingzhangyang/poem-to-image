-- RESTRICTED read-only operator output. Contains account IDs and evidence
-- references: do not include it in public release reports or email.
-- All registrations are awaiting B2; zero known objects is not proof that
-- historical untracked R2 objects or provider identities are absent.
WITH queue AS (
  SELECT * FROM account_closure_requests ORDER BY requested_at, user_id LIMIT 50
)
SELECT q.user_id, q.source, q.requested_at, q.operator_ref, q.evidence_ref,
  EXISTS(SELECT 1 FROM clerk_identity_deleted_events e WHERE e.user_id=q.user_id) AS identity_deletion_observed,
  EXISTS(SELECT 1 FROM users u WHERE u.id=q.user_id) AS has_application_account,
  (SELECT COUNT(*) FROM private_projects p WHERE p.user_id=q.user_id AND p.deleted_at IS NULL) AS live_projects,
  (SELECT COUNT(*) FROM private_project_objects o WHERE o.user_id=q.user_id AND o.state='current') AS current_objects,
  (SELECT COUNT(*) FROM private_project_objects o WHERE o.user_id=q.user_id AND o.state='history') AS historical_objects,
  (SELECT COUNT(*) FROM private_project_objects o WHERE o.user_id=q.user_id AND o.state='pending') AS pending_objects,
  (SELECT COUNT(*) FROM private_project_objects o WHERE o.user_id=q.user_id AND o.state='garbage') AS garbage_objects,
  (SELECT COUNT(*) FROM account_closure_storage_refs x WHERE x.user_id=q.user_id) AS captured_storage_refs,
  (SELECT COUNT(*) FROM shared_artworks s WHERE s.owner_user_id=q.user_id AND s.revoked_at IS NULL) AS unrevoked_shares,
  (SELECT COUNT(*) FROM shared_artworks s WHERE s.owner_user_id=q.user_id AND s.assets_deleted_at IS NULL) AS shares_without_cleanup_confirmation,
  (SELECT COUNT(*) FROM shared_artwork_upload_attempts a JOIN shared_artworks s ON s.id=a.share_id WHERE s.owner_user_id=q.user_id) AS share_attempts,
  (SELECT COUNT(*) FROM custom_templates t WHERE t.user_id=q.user_id) AS templates,
  (SELECT COUNT(*) FROM orders o WHERE o.user_id=q.user_id AND o.status IN ('pending','needs_review')) AS unsettled_orders,
  (SELECT COUNT(*) FROM generation_requests g WHERE g.user_id=q.user_id AND g.status='pending') AS pending_generation,
  'pending_authorized_cleanup' AS state
FROM queue q ORDER BY q.requested_at, q.user_id;
