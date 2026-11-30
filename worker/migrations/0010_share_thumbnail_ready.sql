-- Mark only derivatives whose PUT was confirmed before publication finalization.
-- Existing shares default to the original-image path without an R2 miss.
ALTER TABLE shared_artworks ADD COLUMN thumbnail_ready INTEGER NOT NULL DEFAULT 0
  CHECK (thumbnail_ready IN (0, 1));
