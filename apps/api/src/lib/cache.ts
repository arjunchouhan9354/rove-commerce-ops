import { Redis } from "ioredis";
import type { Logger } from "pino";

/**
 * A small key/value cache for expensive reads (the dashboard's aggregates).
 * Redis when available (shared by every API instance), otherwise in this process's memory.
 * A cache failure must never break the page: errors are logged and the caller just recomputes.
 */
export interface Cache {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, ttlSeconds: number): Promise<void>;
  /** Removes every key that starts with `prefix`. */
  clear(prefix: string): Promise<void>;
  close(): Promise<void>;
}

export function createMemoryCache(): Cache {
  const entries = new Map<string, { value: unknown; expiresAt: number }>();
  return {
    async get<T>(key: string) {
      const entry = entries.get(key);
      if (!entry || entry.expiresAt < Date.now()) return null;
      return entry.value as T;
    },
    async set(key, value, ttlSeconds) {
      entries.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
    },
    async clear(prefix) {
      for (const key of entries.keys())
        if (key.startsWith(prefix)) entries.delete(key);
    },
    async close() {
      entries.clear();
    },
  };
}

export function createRedisCache(redisUrl: string, logger: Logger): Cache {
  const redis = new Redis(redisUrl);
  const PREFIX = "rove:cache:";
  return {
    async get<T>(key: string) {
      try {
        const raw = await redis.get(PREFIX + key);
        return raw ? (JSON.parse(raw) as T) : null;
      } catch (err) {
        logger.warn({ err, key }, "Cache read failed");
        return null;
      }
    },
    async set(key, value, ttlSeconds) {
      await redis
        .set(PREFIX + key, JSON.stringify(value), "EX", ttlSeconds)
        .catch((err) => logger.warn({ err, key }, "Cache write failed"));
    },
    async clear(prefix) {
      try {
        // SCAN, not KEYS: it doesn't block Redis while walking the keyspace.
        let cursor = "0";
        do {
          const [next, keys] = await redis.scan(
            cursor,
            "MATCH",
            `${PREFIX}${prefix}*`,
            "COUNT",
            100
          );
          if (keys.length > 0) await redis.del(...keys);
          cursor = next;
        } while (cursor !== "0");
      } catch (err) {
        logger.warn({ err, prefix }, "Cache clear failed");
      }
    },
    async close() {
      await redis.quit();
    },
  };
}
