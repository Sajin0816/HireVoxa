import { getDbMode } from '../config/db.js';
import { RateLimitAttempt } from '../models/RateLimitAttempt.js';

// Fallback in-memory map for non-MongoDB / testing environments
const memoryRateLimits = new Map();

export function createMongoRateLimiter({
  prefix = 'rl',
  max = 10,
  windowMs = 15 * 60 * 1000,
  message = 'Too many attempts. Please try again later.'
}) {
  return async function rateLimiterMiddleware(req, res, next) {
    // In test environment, skip unless explicitly testing rate limits
    if (process.env.NODE_ENV === 'test' && !process.env.TEST_RATE_LIMIT) {
      return next();
    }

    const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.ip || req.connection?.remoteAddress || '127.0.0.1';
    const key = `${prefix}:${ip}`;
    const mode = getDbMode();
    const now = Date.now();

    try {
      if (mode === 'in-memory-demo' || mode === 'unavailable') {
        // In-memory rate limiting fallback
        const record = memoryRateLimits.get(key);
        if (!record || record.expiresAt < now) {
          memoryRateLimits.set(key, { count: 1, expiresAt: now + windowMs });
          return next();
        }

        if (record.count >= max) {
          const retrySec = Math.ceil((record.expiresAt - now) / 1000);
          res.setHeader('Retry-After', retrySec);
          return res.status(429).json({
            success: false,
            error: message,
            retryAfter: retrySec
          });
        }

        record.count += 1;
        return next();
      }

      // MongoDB-backed distributed rate limiting (Serverless / Multi-instance safe)
      const expiresAt = new Date(now + windowMs);

      // Find existing attempt record
      let attempt = await RateLimitAttempt.findOne({ key });

      if (!attempt || attempt.expiresAt.getTime() < now) {
        // Create new or reset expired record
        await RateLimitAttempt.findOneAndUpdate(
          { key },
          { count: 1, expiresAt },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
        return next();
      }

      if (attempt.count >= max) {
        const retrySec = Math.ceil((attempt.expiresAt.getTime() - now) / 1000);
        res.setHeader('Retry-After', retrySec);
        return res.status(429).json({
          success: false,
          error: message,
          retryAfter: retrySec
        });
      }

      // Increment count
      await RateLimitAttempt.updateOne({ key }, { $inc: { count: 1 } });
      return next();
    } catch (err) {
      console.warn('Rate limiter error, proceeding gracefully:', err.message);
      return next();
    }
  };
}

// Pre-configured hardened limiters
export const loginRateLimiter = createMongoRateLimiter({
  prefix: 'auth_login',
  max: 10,
  windowMs: 15 * 60 * 1000,
  message: 'Too many login attempts from this address. Please wait 15 minutes before retrying.'
});

export const registerRateLimiter = createMongoRateLimiter({
  prefix: 'auth_reg',
  max: 5,
  windowMs: 60 * 60 * 1000,
  message: 'Too many account registrations from this address. Please wait an hour before retrying.'
});

export const forgotPasswordRateLimiter = createMongoRateLimiter({
  prefix: 'auth_forgot',
  max: 5,
  windowMs: 15 * 60 * 1000,
  message: 'Too many password reset requests from this address. Please wait 15 minutes before retrying.'
});

export const resetPasswordRateLimiter = createMongoRateLimiter({
  prefix: 'auth_reset',
  max: 5,
  windowMs: 15 * 60 * 1000,
  message: 'Too many password resets submitted from this address. Please wait 15 minutes before retrying.'
});

export const invitationValidateRateLimiter = createMongoRateLimiter({
  prefix: 'inv_validate',
  max: 30,
  windowMs: 15 * 60 * 1000,
  message: 'Too many invitation validation requests. Please wait 15 minutes before retrying.'
});

export const invitationAcceptRateLimiter = createMongoRateLimiter({
  prefix: 'inv_accept',
  max: 10,
  windowMs: 15 * 60 * 1000,
  message: 'Too many invitation activation attempts. Please wait 15 minutes before retrying.'
});
