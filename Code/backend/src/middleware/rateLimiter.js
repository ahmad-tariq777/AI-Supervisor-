import { env } from '../config/env.js';
import { AppError } from '../shared/errors/AppError.js';
import { ErrorCodes } from '../shared/errors/errorCodes.js';

const MINUTE_MS = 60 * 1000;
const AUTH_WINDOW_MS = 15 * MINUTE_MS;
const DEFAULT_MAX_KEYS = 50000;

export const keyByIp = (req) => `ip:${req.ip}`;

export const keyByUserOrIp = (req) => (req.user?.id ? `user:${req.user.id}` : keyByIp(req));

export function createRateLimiter({
  windowMs,
  max,
  keyGenerator = keyByIp,
  skip,
  message = 'Too many requests. Please wait a moment and try again.',
  enabled = true,
  maxKeys = DEFAULT_MAX_KEYS,
  now = Date.now
}) {
  if (!Number.isInteger(windowMs) || windowMs <= 0) {
    throw new TypeError('rate limiter windowMs must be a positive integer');
  }
  if (!Number.isInteger(max) || max <= 0) {
    throw new TypeError('rate limiter max must be a positive integer');
  }

  const hits = new Map();
  let nextSweepAt = now() + windowMs;

  function sweep(currentTime) {
    for (const [key, entry] of hits) {
      if (entry.resetAt <= currentTime) hits.delete(key);
    }
    nextSweepAt = currentTime + windowMs;
  }

  function rateLimit(req, res, next) {
    if (!enabled || (skip && skip(req))) return next();

    const currentTime = now();
    if (currentTime >= nextSweepAt || hits.size >= maxKeys) sweep(currentTime);
    if (hits.size >= maxKeys) hits.delete(hits.keys().next().value);

    const key = keyGenerator(req);
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= currentTime) {
      entry = { count: 0, resetAt: currentTime + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - currentTime) / 1000));
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    res.setHeader('RateLimit-Reset', String(resetSeconds));

    if (entry.count > max) {
      res.setHeader('Retry-After', String(resetSeconds));
      return next(
        new AppError(ErrorCodes.RATE_LIMITED, message, {
          details: { retryAfterSeconds: resetSeconds }
        })
      );
    }
    return next();
  }

  rateLimit.reset = () => hits.clear();
  rateLimit.size = () => hits.size;

  return rateLimit;
}

const isHealthCheck = (req) => req.path.startsWith('/api/v1/health/');

export const globalRateLimiter = createRateLimiter({
  windowMs: MINUTE_MS,
  max: env.RATE_LIMIT_MAX,
  keyGenerator: keyByIp,
  skip: isHealthCheck,
  enabled: env.RATE_LIMIT_ENABLED
});

export const authRateLimiter = createRateLimiter({
  windowMs: AUTH_WINDOW_MS,
  max: env.RATE_LIMIT_AUTH_MAX,
  keyGenerator: keyByIp,
  message: 'Too many sign-in attempts. Please wait a few minutes and try again.',
  enabled: env.RATE_LIMIT_ENABLED
});

export const aiRateLimiter = createRateLimiter({
  windowMs: MINUTE_MS,
  max: env.RATE_LIMIT_AI_MAX,
  keyGenerator: keyByUserOrIp,
  message: 'Too many AI requests. Please wait a moment before trying again.',
  enabled: env.RATE_LIMIT_ENABLED
});

export const verificationRateLimiter = createRateLimiter({
  windowMs: MINUTE_MS,
  max: env.RATE_LIMIT_VERIFICATION_MAX,
  keyGenerator: keyByUserOrIp,
  message: 'Too many verification requests. Please wait a moment and try again.',
  enabled: env.RATE_LIMIT_ENABLED
});
