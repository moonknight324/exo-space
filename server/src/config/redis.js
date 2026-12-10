import { Redis } from '@upstash/redis';
import { Ratelimit } from '@upstash/ratelimit';
import { env } from './env.js';

/**
 * Upstash Redis REST client singleton.
 */
export const redis = new Redis({
  url: env.UPSTASH_REDIS_REST_URL,
  token: env.UPSTASH_REDIS_REST_TOKEN
});

/**
 * Builds a namespaced cache key: exospace:{env}:{domain}:{identifier}
 */
export function cacheKey(domain, identifier) {
  return `exospace:${env.envNamespace}:${domain}:${identifier}`;
}

/**
 * Sliding-window rate limiters backed by Upstash Redis.
 */
export const authRatelimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, '15 m'),
  prefix: `exospace:${env.envNamespace}:rl:auth`
});

export const writeRatelimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(20, '10 m'),
  prefix: `exospace:${env.envNamespace}:rl:write`
});

export const readRatelimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(120, '1 m'),
  prefix: `exospace:${env.envNamespace}:rl:read`
});

export const chatRatelimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(1, '2 s'),
  prefix: `exospace:${env.envNamespace}:rl:chat`
});
