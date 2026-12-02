/**
 * Fixed-window rate limiter on Redis: INCR + EXPIRE on first hit (2 calls max).
 * Fails CLOSED in production for sensitive buckets, OPEN elsewhere, so a Redis
 * outage cannot be used to brute-force admin logins.
 */
import type { RedisLike } from '../cache/redis';

export type RateLimitResult = { ok: boolean; remaining: number; retryAfter: number };

export async function rateLimit(
  redis: RedisLike,
  bucket: string,
  id: string,
  limit: number,
  windowSeconds: number,
  opts: { failClosed?: boolean } = {},
): Promise<RateLimitResult> {
  const key = `rl:${bucket}:${id}`;
  try {
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, windowSeconds);
    const ok = count <= limit;
    return { ok, remaining: Math.max(0, limit - count), retryAfter: ok ? 0 : Math.max(1, await redis.ttl(key)) };
  } catch {
    return opts.failClosed ? { ok: false, remaining: 0, retryAfter: windowSeconds } : { ok: true, remaining: limit, retryAfter: 0 };
  }
}
