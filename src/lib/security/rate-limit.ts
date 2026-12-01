import Redis from "ioredis";

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

const memoryBuckets = new Map<string, { count: number; resetAt: number }>();
const MAX_MEMORY_BUCKETS = 10_000;
let warnedInMemoryFallback = false;

let redisClient: Redis | null = null;
function getRedis(): Redis | null {
  if (!process.env.REDIS_URL) return null;
  if (!redisClient) {
    redisClient = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
    });
  }
  return redisClient;
}

async function checkUpstashRest(
  key: string,
  limit: number,
  windowSeconds: number,
  now: number
): Promise<RateLimitResult | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  try {
    const redisKey = `rl:${key}`;
    const res = await fetch(`${url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", redisKey],
        ["EXPIRE", redisKey, windowSeconds, "NX"],
        ["TTL", redisKey],
      ]),
    });

    if (!res.ok) return null;
    const results = (await res.json()) as Array<{ result?: number }>;
    const count = Number(results[0]?.result ?? 1);
    const ttl = Math.max(1, Number(results[2]?.result ?? windowSeconds));

    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      resetAt: now + ttl * 1000,
    };
  } catch {
    return null;
  }
}

/**
 * Sliding/fixed-window rate limiter backed by Upstash Redis REST or REDIS_URL (ioredis)
 * when configured, with a bounded in-memory fallback for local development.
 */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const now = Date.now();

  const upstashResult = await checkUpstashRest(key, limit, windowSeconds, now);
  if (upstashResult) return upstashResult;

  const redis = getRedis();
  if (redis) {
    try {
      const redisKey = `rl:${key}`;
      const count = await redis.incr(redisKey);
      if (count === 1) {
        await redis.expire(redisKey, windowSeconds);
      }
      const ttl = await redis.ttl(redisKey);
      return {
        allowed: count <= limit,
        remaining: Math.max(0, limit - count),
        resetAt: now + Math.max(1, ttl) * 1000,
      };
    } catch {
      // Fall back to in-memory limiter if Redis is temporarily unreachable
    }
  }

  if (process.env.NODE_ENV === "production" && !warnedInMemoryFallback) {
    warnedInMemoryFallback = true;
    console.warn(
      "[zelvo:rate-limit] Neither UPSTASH_REDIS_REST_URL nor REDIS_URL is configured; using in-memory rate-limit fallback which resets across serverless cold starts."
    );
  }

  // Prune expired entries when map grows large
  if (memoryBuckets.size >= MAX_MEMORY_BUCKETS) {
    for (const [k, v] of memoryBuckets.entries()) {
      if (v.resetAt <= now) memoryBuckets.delete(k);
    }
  }

  const bucket = memoryBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    const resetAt = now + windowSeconds * 1000;
    memoryBuckets.set(key, { count: 1, resetAt });
    return { allowed: true, remaining: limit - 1, resetAt };
  }

  bucket.count += 1;
  return {
    allowed: bucket.count <= limit,
    remaining: Math.max(0, limit - bucket.count),
    resetAt: bucket.resetAt,
  };
}
