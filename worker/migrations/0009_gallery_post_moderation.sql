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
