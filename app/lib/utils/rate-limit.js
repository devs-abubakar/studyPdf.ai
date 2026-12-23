const buckets = new Map();

const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
let lastCleanup = Date.now();

function pruneExpired(now) {
  if (now - lastCleanup < CLEANUP_INTERVAL_MS && buckets.size < 2000) return;
  lastCleanup = now;
  for (const [key, entry] of buckets.entries()) {
    if (entry.resetAt <= now) {
      buckets.delete(key);
    }
  }
}

/**
 * Lightweight in-memory fixed-window rate limiter per key (e.g. `chat:${userId}`).
 * Note: In multi-instance serverless deployments, pair this with Redis/Upstash for global limits.
 */
export function checkRateLimit({ key, limit = 20, windowMs = 60_000 }) {
  const now = Date.now();
  pruneExpired(now);

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterMs: 0 };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterMs: Math.max(0, existing.resetAt - now),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterMs: 0,
  };
}
