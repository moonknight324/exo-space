import { afterEach, vi } from 'vitest';

const hoisted = vi.hoisted(() => {
  const store = new Map();

  const isExpired = (entry) =>
    entry?.expiresAt !== null && entry?.expiresAt !== undefined && Date.now() >= entry.expiresAt;

  const getLiveEntry = (key) => {
    const entry = store.get(key);
    if (!entry) return null;
    if (isExpired(entry)) {
      store.delete(key);
      return null;
    }
    return entry;
  };

  const cloneValue = (value) => {
    if (value === undefined || value === null) return value;
    return JSON.parse(JSON.stringify(value));
  };

  const mockRedis = {
    async get(key) {
      const entry = getLiveEntry(key);
      return entry ? cloneValue(entry.value) : null;
    },

    async set(key, value, options = {}) {
      if (options?.nx && getLiveEntry(key)) {
        return null;
      }

      const expiresAt =
        typeof options?.ex === 'number' && options.ex > 0
          ? Date.now() + options.ex * 1000
          : null;

      store.set(key, { value: cloneValue(value), expiresAt });
      return 'OK';
    },

    async del(...keys) {
      const flatKeys = keys.flat().filter(Boolean);
      let deleted = 0;
      for (const key of flatKeys) {
        if (store.delete(key)) {
          deleted += 1;
        }
      }
      return deleted;
    },

    async exists(...keys) {
      const flatKeys = keys.flat().filter(Boolean);
      let count = 0;
      for (const key of flatKeys) {
        if (getLiveEntry(key)) {
          count += 1;
        }
      }
      return count;
    },

    async incr(key) {
      const existing = getLiveEntry(key);
      const current = existing ? Number(existing.value) || 0 : 0;
      const next = current + 1;
      store.set(key, {
        value: next,
        expiresAt: existing ? existing.expiresAt : null
      });
      return next;
    },

    async expire(key, seconds) {
      const existing = getLiveEntry(key);
      if (!existing) return 0;
      existing.expiresAt = Date.now() + seconds * 1000;
      store.set(key, existing);
      return 1;
    },

    async ping() {
      return 'PONG';
    }
  };

  return { store, mockRedis };
});

const defaultLimitResult = () => ({
  success: true,
  limit: 100,
  remaining: 99,
  reset: Date.now() + 60_000
});

const hoistedLimiters = vi.hoisted(() => ({
  authRatelimit: { limit: vi.fn() },
  writeRatelimit: { limit: vi.fn() },
  readRatelimit: { limit: vi.fn() },
  chatRatelimit: { limit: vi.fn() }
}));

export const mockRedis = hoisted.mockRedis;
export const mockLimiters = hoistedLimiters;

function resetRateLimiters() {
  for (const limiter of Object.values(hoistedLimiters)) {
    limiter.limit.mockReset();
    limiter.limit.mockImplementation(async () => defaultLimitResult());
  }
}

resetRateLimiters();

vi.mock('../../src/config/redis.js', () => ({
  redis: hoisted.mockRedis,
  cacheKey(domain, identifier) {
    const ns = process.env.NODE_ENV === 'production' ? 'prod' : 'dev';
    return `exospace:${ns}:${domain}:${identifier}`;
  },
  authRatelimit: hoistedLimiters.authRatelimit,
  writeRatelimit: hoistedLimiters.writeRatelimit,
  readRatelimit: hoistedLimiters.readRatelimit,
  chatRatelimit: hoistedLimiters.chatRatelimit
}));

export function clearRedisMock() {
  hoisted.store.clear();
  resetRateLimiters();
}

afterEach(() => {
  clearRedisMock();
});
