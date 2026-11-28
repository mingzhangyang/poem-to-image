-- Immediate opt-in listing with a persistent moderation hold.
ALTER TABLE shared_artworks ADD COLUMN gallery_moderation_hold INTEGER NOT NULL DEFAULT 0
  CHECK (gallery_moderation_hold IN (0, 1));

CREATE TABLE IF NOT EXISTS gallery_notifications (
  share_id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT,
  lease_until TEXT,
  lease_token TEXT
);
CREATE INDEX IF NOT EXISTS idx_gallery_notifications_unsent
  ON gallery_notifications(created_at, share_id) WHERE sent_at IS NULL;

-- Release only previously opted-in, never-listed, unreported permanent shares.
INSERT OR IGNORE INTO gallery_notifications (share_id)
SELECT id FROM shared_artworks WHERE gallery_status = 'pending' AND gallery_listed_at IS NULL
  AND owner_user_id IS NOT NULL AND published_at IS NOT NULL AND revoked_at IS NULL
  AND expiry_policy = 'never' AND expires_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM share_reports r WHERE r.share_id = shared_artworks.id
    AND r.review_generation = shared_artworks.gallery_review_generation);
UPDATE shared_artworks SET gallery_status = 'listed', gallery_listed_at = CURRENT_TIMESTAMP
WHERE gallery_status = 'pending' AND gallery_listed_at IS NULL
  AND owner_user_id IS NOT NULL AND published_at IS NOT NULL AND revoked_at IS NULL
  AND expiry_policy = 'never' AND expires_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM share_reports r WHERE r.share_id = shared_artworks.id
    AND r.review_generation = shared_artworks.gallery_review_generation);
UPDATE shared_artworks SET gallery_moderation_hold = 1 WHERE gallery_status = 'pending';

-- Compatibility for an old Worker still serving requests after migration 0009.
-- New Worker moderation writes explicitly set hold = 1 and skip this trigger.
-- A legacy opt-in may be released only if it is live, owned and unreported;
-- a legacy hide (listed -> pending) must instead persist a moderation hold.
CREATE TRIGGER IF NOT EXISTS gallery_legacy_pending
AFTER UPDATE OF gallery_status ON shared_artworks
WHEN NEW.gallery_status = 'pending' AND OLD.gallery_status IS NOT 'pending'
  AND NEW.gallery_moderation_hold = 0
BEGIN
  UPDATE shared_artworks SET gallery_moderation_hold = 1
  WHERE id = NEW.id AND (
    OLD.gallery_status IS NOT NULL OR NEW.gallery_listed_at IS NOT NULL
    OR NEW.gallery_requested_at IS NULL OR NEW.owner_user_id IS NULL
    OR NEW.published_at IS NULL OR NEW.revoked_at IS NOT NULL
    OR NEW.expiry_policy IS NOT 'never' OR NEW.expires_at IS NOT NULL
    OR EXISTS (SELECT 1 FROM share_reports r WHERE r.share_id = NEW.id
      AND r.review_generation = NEW.gallery_review_generation)
  );
  INSERT OR IGNORE INTO gallery_notifications (share_id)
    SELECT id FROM shared_artworks WHERE id = NEW.id AND gallery_moderation_hold = 0;
  UPDATE shared_artworks SET gallery_status = 'listed', gallery_listed_at = CURRENT_TIMESTAMP
    WHERE id = NEW.id AND gallery_moderation_hold = 0;
END;
