export interface CreditAccount {
  user_id: string;
  balance: number;
  updated_at: string;
}

export interface CreditTransaction {
  id: string;
  user_id: string;
  type: string;
  amount: number;
  balance_after: number | null;
  related_order_id: string | null;
  related_request_id: string | null;
  provider: string | null;
  status: string;
  created_at: string;
}

/** Ensure user + credit account exist; creates them if not. */
export async function ensureUser(db: D1Database, userId: string, email: string): Promise<void> {
  await db.batch([
    db
      .prepare('INSERT OR IGNORE INTO users (id, email) VALUES (?, ?)')
      .bind(userId, email),
    db
      .prepare('INSERT OR IGNORE INTO credit_accounts (user_id, balance) VALUES (?, 0)')
      .bind(userId),
  ]);
}

export async function getBalance(db: D1Database, userId: string): Promise<number> {
  const row = await db
    .prepare('SELECT balance FROM credit_accounts WHERE user_id = ?')
    .bind(userId)
    .first<{ balance: number }>();
  return row?.balance ?? 0;
}

export interface TransactionHistoryItem {
  id: string;
  type: string;
  amount: number;
  status: string;
  provider: string | null;
  created_at: string;
}

/** Returns only succeeded transactions — pending/failed are internal bookkeeping. */
export async function getTransactionHistory(
  db: D1Database,
  userId: string,
  limit = 20,
): Promise<TransactionHistoryItem[]> {
  const result = await db
    .prepare(
      'SELECT id, type, amount, status, provider, created_at FROM credit_transactions WHERE user_id = ? AND status = ? ORDER BY created_at DESC LIMIT ?',
    )
    .bind(userId, 'succeeded', limit)
    .all<TransactionHistoryItem>();
  return result.results;
}
