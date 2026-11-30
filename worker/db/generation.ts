import { getBalance } from './accounts';
import { newId } from './ids';

export interface GenerationRequest {
  id: string;
  user_id: string;
  provider: string;
  cost_credits: number;
  status: string;
  reservation_token: string | null;
  reserved_at: string | null;
}

export class DuplicateGenerationRequestError extends Error {
  constructor(public readonly requestStatus: string) {
    super('Duplicate generation request.');
  }
}

export class InsufficientCreditsError extends Error {
  constructor() {
    super('Insufficient credits.');
  }
}

/**
 * Reserve a pending generation: inserts generation_request + credit_transaction (both pending).
 * Returns the IDs for later finalization.
 */
export async function reserveGeneration(
  db: D1Database,
  userId: string,
  requestId: string,
  provider: string,
  promptLength: number,
  costCredits: number,
): Promise<{ requestId: string; transactionId: string; balance: number }> {
  const existing = await db
    .prepare(
      `SELECT r.user_id, r.provider, r.prompt_length, r.cost_credits, r.status,
              r.reservation_token, t.id AS transaction_id
       FROM generation_requests r
       LEFT JOIN credit_transactions t
         ON t.related_request_id = r.id AND t.type = 'generate_debit'
       WHERE r.id = ?`,
    )
    .bind(requestId)
    .first<{
      user_id: string;
      provider: string;
      prompt_length: number;
      cost_credits: number;
      status: string;
      reservation_token: string | null;
      transaction_id: string | null;
    }>();

  if (existing) {
    if (
      existing.user_id !== userId
      || existing.provider !== provider
      || existing.prompt_length !== promptLength
      || existing.cost_credits !== costCredits
    ) {
      throw new DuplicateGenerationRequestError('conflict');
    }
    if (existing.transaction_id || existing.status !== 'pending') {
      throw new DuplicateGenerationRequestError(existing.status);
    }

    // A token without a debit can only be left by an interrupted no-op claim.
    // The transactional reservation below never commits a debit without the
    // matching account update.
    if (existing.reservation_token) {
      await db
        .prepare(
          `UPDATE generation_requests SET reservation_token = NULL
           WHERE id = ? AND user_id = ? AND status = 'pending'
             AND reservation_token = ?
             AND NOT EXISTS (
               SELECT 1 FROM credit_transactions
               WHERE related_request_id = ? AND type = 'generate_debit'
             )`,
        )
        .bind(requestId, userId, existing.reservation_token, requestId)
        .run();
    }
  }

  await db
    .prepare(
      'INSERT OR IGNORE INTO generation_requests (id, user_id, provider, prompt_length, cost_credits, status) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .bind(requestId, userId, provider, promptLength, costCredits, 'pending')
    .run();

  const claimToken = newId();
  const transactionId = newId();
  const results = await db.batch([
    db
      .prepare(
        `UPDATE generation_requests
         SET reservation_token = ?
         WHERE id = ? AND user_id = ? AND status = 'pending'
           AND reservation_token IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM credit_transactions
             WHERE related_request_id = ? AND type = 'generate_debit'
           )`,
      )
      .bind(claimToken, requestId, userId, requestId),
    db
      .prepare(
        `INSERT INTO credit_transactions (
           id, user_id, type, amount, balance_after, related_request_id, provider, status
         )
         SELECT ?, r.user_id, 'generate_debit', -r.cost_credits,
                a.balance - r.cost_credits, r.id, r.provider, 'pending'
         FROM generation_requests r
         JOIN credit_accounts a ON a.user_id = r.user_id
         WHERE r.id = ? AND r.user_id = ? AND r.status = 'pending'
           AND r.reservation_token = ? AND a.balance >= r.cost_credits`,
      )
      .bind(transactionId, requestId, userId, claimToken),
    db
      .prepare(
        `UPDATE credit_accounts
         SET balance = balance + (
           SELECT amount FROM credit_transactions
           WHERE id = ? AND related_request_id = ? AND user_id = ?
             AND type = 'generate_debit' AND status = 'pending'
         ), updated_at = CURRENT_TIMESTAMP
         WHERE user_id = ? AND EXISTS (
           SELECT 1 FROM credit_transactions
           WHERE id = ? AND related_request_id = ? AND type = 'generate_debit'
             AND status = 'pending'
         )`,
      )
      .bind(transactionId, requestId, userId, userId, transactionId, requestId),
    db
      .prepare(
        `UPDATE generation_requests
         SET reservation_token = NULL, reserved_at = CURRENT_TIMESTAMP
         WHERE id = ? AND user_id = ? AND reservation_token = ?
           AND EXISTS (
             SELECT 1 FROM credit_transactions
             WHERE id = ? AND related_request_id = ? AND type = 'generate_debit'
               AND status = 'pending'
           )`,
      )
      .bind(requestId, userId, claimToken, transactionId, requestId),
  ]);

  if (results.every((result) => result.meta.changes === 1)) {
    return { requestId, transactionId, balance: await getBalance(db, userId) };
  }

  const current = await db
    .prepare(
      `SELECT r.user_id, r.status, a.balance, t.id AS transaction_id
       FROM generation_requests r
       JOIN credit_accounts a ON a.user_id = r.user_id
       LEFT JOIN credit_transactions t
         ON t.related_request_id = r.id AND t.type = 'generate_debit'
       WHERE r.id = ?`,
    )
    .bind(requestId)
    .first<{ user_id: string; status: string; balance: number; transaction_id: string | null }>();

  if (current?.transaction_id) {
    throw new DuplicateGenerationRequestError(current.user_id === userId ? current.status : 'conflict');
  }

  await db
    .prepare(
      `UPDATE generation_requests
       SET status = 'failed', error_message = 'Insufficient credits.',
           reservation_token = NULL, completed_at = CURRENT_TIMESTAMP
       WHERE id = ? AND user_id = ? AND status = 'pending'
         AND reservation_token = ?
         AND NOT EXISTS (
           SELECT 1 FROM credit_transactions
           WHERE related_request_id = ? AND type = 'generate_debit'
         )`,
    )
    .bind(requestId, userId, claimToken, requestId)
    .run();

  throw new InsufficientCreditsError();
}

/**
 * Finalize a successful generation. Credits were already deducted at reservation
 * time, so this only marks the generation request and its debit transaction as
 * succeeded. Returns the current balance.
 */
export async function finalizeGenerationSuccess(
  db: D1Database,
  userId: string,
  requestId: string,
  transactionId: string,
): Promise<number> {
  const results = await db.batch([
    db
      .prepare(
        `UPDATE generation_requests SET status = 'succeeded', completed_at = CURRENT_TIMESTAMP
         WHERE id = ? AND user_id = ? AND status = 'pending'
           AND EXISTS (
             SELECT 1 FROM credit_transactions
             WHERE id = ? AND related_request_id = ? AND user_id = ?
               AND type = 'generate_debit' AND status = 'pending'
           )`,
      )
      .bind(requestId, userId, transactionId, requestId, userId),
    db
      .prepare(
        `UPDATE credit_transactions
         SET status = 'succeeded',
             balance_after = (SELECT balance FROM credit_accounts WHERE user_id = ?)
         WHERE id = ? AND related_request_id = ? AND user_id = ?
           AND type = 'generate_debit' AND status = 'pending'
           AND EXISTS (
             SELECT 1 FROM generation_requests
             WHERE id = ? AND user_id = ? AND status = 'succeeded'
           )`,
      )
      .bind(userId, transactionId, requestId, userId, requestId, userId),
  ]);

  if (results.every((result) => result.meta.changes === 1)) {
    return getBalance(db, userId);
  }

  const current = await db
    .prepare(
      `SELECT r.status AS request_status, t.status AS transaction_status
       FROM generation_requests r
       LEFT JOIN credit_transactions t ON t.id = ? AND t.related_request_id = r.id
       WHERE r.id = ? AND r.user_id = ?`,
    )
    .bind(transactionId, requestId, userId)
    .first<{ request_status: string; transaction_status: string | null }>();

  if (current?.request_status === 'succeeded' && current.transaction_status === 'succeeded') {
    return getBalance(db, userId);
  }
  throw new Error('Generation success could not be finalized from its current state.');
}

/** Finalize failed generation: mark both records failed, no balance change. */
export async function finalizeGenerationFailure(
  db: D1Database,
  userId: string,
  requestId: string,
  transactionId: string,
  errorMessage: string,
): Promise<void> {
  // Both statements are conditional and batched so a retry can never refund a
  // succeeded request or restore the same reservation twice.
  const results = await db.batch([
    db
      .prepare(
        `UPDATE credit_accounts
         SET balance = balance - (
           SELECT amount FROM credit_transactions
           WHERE id = ? AND related_request_id = ? AND user_id = ?
             AND type = 'generate_debit' AND status = 'pending' AND amount < 0
         ), updated_at = CURRENT_TIMESTAMP
         WHERE user_id = ? AND EXISTS (
           SELECT 1 FROM generation_requests r
           JOIN credit_transactions t ON t.related_request_id = r.id
           WHERE r.id = ? AND r.user_id = ? AND r.status = 'pending'
             AND t.id = ? AND t.user_id = ? AND t.type = 'generate_debit'
             AND t.status = 'pending' AND t.amount < 0
         )`,
      )
      .bind(
        transactionId,
        requestId,
        userId,
        userId,
        requestId,
        userId,
        transactionId,
        userId,
      ),
    db
      .prepare(
        `UPDATE credit_transactions
         SET status = 'failed',
             balance_after = (SELECT balance FROM credit_accounts WHERE user_id = ?)
         WHERE id = ? AND related_request_id = ? AND user_id = ?
           AND type = 'generate_debit' AND status = 'pending'
           AND EXISTS (
             SELECT 1 FROM generation_requests
             WHERE id = ? AND user_id = ? AND status = 'pending'
           )`,
      )
      .bind(userId, transactionId, requestId, userId, requestId, userId),
    db
      .prepare(
        `UPDATE generation_requests
         SET status = 'failed', error_message = ?, completed_at = CURRENT_TIMESTAMP
         WHERE id = ? AND user_id = ? AND status = 'pending'
           AND EXISTS (
             SELECT 1 FROM credit_transactions
             WHERE id = ? AND related_request_id = ? AND user_id = ?
               AND type = 'generate_debit' AND status = 'failed'
           )`,
      )
      .bind(errorMessage.slice(0, 500), requestId, userId, transactionId, requestId, userId),
  ]);

  if (results.every((result) => result.meta.changes === 1)) {
    return;
  }

  const current = await db
    .prepare(
      `SELECT r.status AS request_status, t.status AS transaction_status
       FROM generation_requests r
       LEFT JOIN credit_transactions t ON t.id = ? AND t.related_request_id = r.id
       WHERE r.id = ? AND r.user_id = ?`,
    )
    .bind(transactionId, requestId, userId)
    .first<{ request_status: string; transaction_status: string | null }>();

  if (
    (current?.request_status === 'failed' && current.transaction_status === 'failed')
    || (current?.request_status === 'succeeded' && current.transaction_status === 'succeeded')
  ) {
    return;
  }

  throw new Error('Generation failure could not be finalized from its current state.');
}
