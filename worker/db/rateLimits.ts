export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export async function pruneExpiredRateLimits(db: D1Database): Promise<number> {
  const result = await db
    .prepare('DELETE FROM rate_limits WHERE expires_at < ?')
    .bind(Math.floor(Date.now() / 1000))
    .run();
  return result.meta.changes;
}

export async function consumeRateLimit(
  db: D1Database,
  key: string,
  limit: number,
  windowSeconds: number,
  nowMilliseconds = Date.now(),
): Promise<RateLimitResult> {
  const nowSeconds = Math.floor(nowMilliseconds / 1000);
  const bucketStart = Math.floor(nowSeconds / windowSeconds) * windowSeconds;
  const expiresAt = bucketStart + windowSeconds * 2;
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, bucket_start, count, expires_at)
       VALUES (?, ?, 1, ?)
       ON CONFLICT(key, bucket_start) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(key, bucketStart, expiresAt)
    .first<{ count: number }>();

  const count = row?.count ?? limit + 1;
  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    retryAfterSeconds: Math.max(1, bucketStart + windowSeconds - nowSeconds),
  };
}
