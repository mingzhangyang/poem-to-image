import { isShareId, type ShareExpiry } from './common';

export interface ShareRecord {
  id: string;
  title: string;
  author: string;
  image_key: string;
  image_type: string;
  card_key: string;
  thumbnail_ready: number;
  created_at: string;
  expiry_policy: ShareExpiry;
  expires_at: string | null;
}

export async function lookupShare(db: D1Database, id: string): Promise<ShareRecord | null> {
  if (!isShareId(id)) return null;
  return db.prepare(
    `SELECT id, title, author, image_key, image_type, card_key, thumbnail_ready, created_at, expiry_policy, expires_at
     FROM shared_artworks WHERE id = ? AND published_at IS NOT NULL AND revoked_at IS NULL
       AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)`,
  ).bind(id).first<ShareRecord>();
}

export interface ExistingShare extends Omit<ShareRecord, 'image_key' | 'image_type' | 'card_key'> {
  image_key: string | null;
  image_type: string | null;
  card_key: string | null;
  delete_token_hash: string;
  content_fingerprint: string | null;
  published_at: string | null;
  revoked_at: string | null;
  owner_user_id: string | null;
  share_policy_version: number;
}

export async function findShareById(db: D1Database, id: string): Promise<ExistingShare | null> {
  return db.prepare(
    'SELECT id, title, author, image_key, image_type, card_key, created_at, delete_token_hash, content_fingerprint, published_at, revoked_at, expiry_policy, expires_at, owner_user_id, share_policy_version FROM shared_artworks WHERE id = ?',
  ).bind(id).first<ExistingShare>();
}
