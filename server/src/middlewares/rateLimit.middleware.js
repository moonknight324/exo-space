import { authRatelimit, writeRatelimit, readRatelimit } from '../config/redis.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function createRateLimiter(limiter, keySelector) {
  return asyncHandler(async (req, res, next) => {
    const identifier = keySelector(req);
    const { success, limit, remaining, reset } = await limiter.limit(identifier);

    res.setHeader('X-RateLimit-Limit', limit);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, remaining));
    res.setHeader('X-RateLimit-Reset', reset);

    if (!success) {
      const retryAfterSeconds = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
      res.setHeader('Retry-After', retryAfterSeconds);
      throw new ApiError(
        429,
        `Too many requests. Please try again in ${retryAfterSeconds} seconds.`,
        'RATE_LIMIT_EXCEEDED'
      );
    }

    next();
  });
}

/**
 * Auth endpoints: 10 requests / 15 minutes per IP.
 */
export const authRateLimiter = createRateLimiter(authRatelimit, getClientIp);

/**
 * Write endpoints: 20 requests / 10 minutes per authenticated userId (fallback to IP).
 */
export const writeRateLimiter = createRateLimiter(
  writeRatelimit,
  (req) => req.user?.id || getClientIp(req)
);

/**
 * General read endpoints: 120 requests / 1 minute per IP.
 */
export const readRateLimiter = createRateLimiter(readRatelimit, getClientIp);
