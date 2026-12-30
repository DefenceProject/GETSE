/**
 * Lightweight in-memory rate limiter & failed-login lockout helper.
 * Protects authentication routes against brute-force password guessing
 * without adding external dependencies.
 */

const ipBuckets = new Map();
const emailFailures = new Map();

const CLEANUP_INTERVAL_MS = 10 * 60 * 1000;
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of ipBuckets.entries()) {
    if (now > entry.resetAt) ipBuckets.delete(key);
  }
  for (const [key, entry] of emailFailures.entries()) {
    if (now > entry.resetAt && (!entry.lockedUntil || now > entry.lockedUntil)) {
      emailFailures.delete(key);
    }
  }
}, CLEANUP_INTERVAL_MS).unref();

function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 10, message } = {}) {
  return (req, res, next) => {
    const ip = req.ip || req.headers['x-forwarded-for'] || req.connection?.remoteAddress || 'unknown';
    const key = `${req.baseUrl}${req.path}:${ip}`;
    const now = Date.now();
    const existing = ipBuckets.get(key);

    if (!existing || now > existing.resetAt) {
      ipBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (existing.count >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        message: message || `Too many attempts. Please try again in ${Math.ceil(retryAfterSec / 60)} minute(s).`,
      });
    }

    existing.count += 1;
    return next();
  };
}

function getLockoutRemainingSeconds(email) {
  const key = String(email || '').trim().toLowerCase();
  if (!key) return 0;
  const entry = emailFailures.get(key);
  if (!entry || !entry.lockedUntil) return 0;
  const remainingMs = entry.lockedUntil - Date.now();
  if (remainingMs <= 0) {
    emailFailures.delete(key);
    return 0;
  }
  return Math.ceil(remainingMs / 1000);
}

function recordFailedLogin(email, { maxAttempts = 5, windowMs = 15 * 60 * 1000, lockoutMs = 15 * 60 * 1000 } = {}) {
  const key = String(email || '').trim().toLowerCase();
  if (!key) return { locked: false, attemptsLeft: maxAttempts };
  const now = Date.now();
  const existing = emailFailures.get(key);

  if (!existing || now > existing.resetAt) {
    const next = { count: 1, resetAt: now + windowMs, lockedUntil: null };
    emailFailures.set(key, next);
    return { locked: false, attemptsLeft: Math.max(0, maxAttempts - 1) };
  }

  existing.count += 1;
  if (existing.count >= maxAttempts) {
    existing.lockedUntil = now + lockoutMs;
    return { locked: true, attemptsLeft: 0 };
  }
  return { locked: false, attemptsLeft: Math.max(0, maxAttempts - existing.count) };
}

function clearFailedLogins(email) {
  const key = String(email || '').trim().toLowerCase();
  if (key) emailFailures.delete(key);
}

module.exports = {
  createRateLimiter,
  getLockoutRemainingSeconds,
  recordFailedLogin,
  clearFailedLogins,
};
