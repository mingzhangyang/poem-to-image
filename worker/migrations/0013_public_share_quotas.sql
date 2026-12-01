-- R3-C1: additive bookkeeping. NULL means not measured, never zero.
-- Existing URLs, keys, expiry, ownership and moderation state stay unchanged.
ALTER TABLE shared_artworks ADD COLUMN storage_bytes INTEGER CHECK (storage_bytes IS NULL OR storage_bytes > 0);
ALTER TABLE shared_artworks ADD COLUMN share_policy_version INTEGER NOT NULL DEFAULT 0 CHECK (share_policy_version IN (0, 1));
ALTER TABLE shared_artworks ADD COLUMN byte_checked_at TEXT;
ALTER TABLE shared_artwork_upload_attempts ADD COLUMN reserved_bytes INTEGER CHECK (reserved_bytes IS NULL OR reserved_bytes > 0);
ALTER TABLE shared_artwork_upload_attempts ADD COLUMN released_at TEXT;
CREATE INDEX IF NOT EXISTS idx_shared_artwork_attempts_share ON shared_artwork_upload_attempts(share_id);
CREATE INDEX IF NOT EXISTS idx_shared_artworks_unknown_bytes ON shared_artworks(byte_checked_at, id)
  WHERE storage_bytes IS NULL AND published_at IS NOT NULL AND revoked_at IS NULL;
