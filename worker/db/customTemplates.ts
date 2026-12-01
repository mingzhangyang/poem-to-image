import { newId } from './ids';
import { CREATOR_EXPIRY_SQL, CREATOR_TEMPLATE_LIMIT, FREE_TEMPLATE_LIMIT } from './creatorEntitlements';

export interface CloudTemplateRow {
  id: string;
  user_id: string;
  name: string;
  data: string; // JSON
  created_at: string;
}

export async function listUserTemplates(db: D1Database, userId: string): Promise<CloudTemplateRow[]> {
  // Creation limits must never truncate a downgraded user's existing data.
  const result = await db
    .prepare('SELECT id, user_id, name, data, created_at FROM custom_templates WHERE user_id = ? ORDER BY created_at DESC, id DESC')
    .bind(userId)
    .all<CloudTemplateRow>();
  return result.results;
}

export async function createUserTemplate(
  db: D1Database,
  userId: string,
  name: string,
  data: string,
): Promise<CloudTemplateRow> {
  const id = newId();
  // One SQL write checks BOTH the current entitlement and count. A concurrent
  // create, payment completion or downgrade cannot slip between a separate
  // limit check and insert.
  const inserted = await db.prepare(`
    INSERT INTO custom_templates (id, user_id, name, data)
       SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM custom_templates WHERE user_id = ?) <
         CASE WHEN (${CREATOR_EXPIRY_SQL}) > CURRENT_TIMESTAMP THEN ? ELSE ? END
  `).bind(id, userId, name, data, userId, userId, CREATOR_TEMPLATE_LIMIT, FREE_TEMPLATE_LIMIT).run();
  if (inserted.meta.changes !== 1) throw new Error('Template limit reached.');

  const row = await db
    .prepare('SELECT id, user_id, name, data, created_at FROM custom_templates WHERE id = ?')
    .bind(id)
    .first<CloudTemplateRow>();

  if (!row) throw new Error('Failed to retrieve created template.');
  return row;
}

export async function deleteUserTemplate(
  db: D1Database,
  userId: string,
  templateId: string,
): Promise<boolean> {
  const result = await db
    .prepare('DELETE FROM custom_templates WHERE id = ? AND user_id = ?')
    .bind(templateId, userId)
    .run();
  return result.meta.changes > 0;
}

export async function renameUserTemplate(
  db: D1Database,
  userId: string,
  templateId: string,
  name: string,
): Promise<boolean> {
  const result = await db
    .prepare('UPDATE custom_templates SET name = ? WHERE id = ? AND user_id = ?')
    .bind(name, templateId, userId)
    .run();
  return result.meta.changes > 0;
}
