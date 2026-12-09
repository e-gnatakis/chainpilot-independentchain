/**
 * Best-effort, per-runtime-instance request guard for RPC-backed API routes.
 *
 * Vercel overwrites x-forwarded-for with the public client IP. The counters
 * below are intentionally in-memory: they are an abuse-friction layer, not a
 * globally coordinated rate limiter.
 */
const DEFAULT_API_POLICIES = Object.freeze({
  '/market/overview': { windowMs: 60_000, maxRequests: 60, maxConcurrent: 8 },
  '/solana/network': { windowMs: 60_000, maxRequests: 30, maxConcurrent: 4 },
  '/solana/history': { windowMs: 60_000, maxRequests: 20, maxConcurrent: 3 },
  '/research/dapps': { windowMs: 60_000, maxRequests: 20, maxConcurrent: 3 },
  '/research/protocols': { windowMs: 60_000, maxRequests: 8, maxConcurrent: 2 },
  '/research/token-security': { windowMs: 60_000, maxRequests: 10, maxConcurrent: 2 },
  '/research/token': { windowMs: 60_000, maxRequests: 20, maxConcurrent: 3 },
  '/research/wallet': { windowMs: 60_000, maxRequests: 10, maxConcurrent: 2 },
  '/tools/address': { windowMs: 60_000, maxRequests: 10, maxConcurrent: 2 },
  '/tools/transaction': { windowMs: 60_000, maxRequests: 15, maxConcurrent: 2 },
});

function createApiGuard(policies = DEFAULT_API_POLICIES, maxBuckets = 4096) {
  const buckets = new Map();
  const activeByRoute = new Map();

  function prune(now) {
    if (buckets.size <= maxBuckets) return;
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
    while (buckets.size > maxBuckets) {
      const oldest = buckets.keys().next();
      if (oldest.done) break;
      buckets.delete(oldest.value);
    }
  }

  function check(route, clientKey, now = Date.now()) {
    const policy = policies[route];
    if (!policy) {
      return {
        allowed: true,
        reason: null,
        limit: null,
        remaining: null,
        resetAt: null,
        retryAfterSeconds: 0,
        release() {},
      };
    }

    const normalizedClient = String(clientKey || 'unknown').slice(0, 128);
    const bucketKey = route + ':' + normalizedClient;
    let bucket = buckets.get(bucketKey);
    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + policy.windowMs };
    }
    bucket.count = Math.min(bucket.count + 1, policy.maxRequests + 1);
    buckets.set(bucketKey, bucket);
    prune(now);

    const remaining = Math.max(0, policy.maxRequests - bucket.count);
    const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    if (bucket.count > policy.maxRequests) {
      return {
        allowed: false,
        reason: 'rate',
        limit: policy.maxRequests,
        remaining,
        resetAt: bucket.resetAt,
        retryAfterSeconds,
        release() {},
      };
    }

    const active = activeByRoute.get(route) || 0;
    if (active >= policy.maxConcurrent) {
      return {
        allowed: false,
        reason: 'concurrency',
        limit: policy.maxRequests,
        remaining,
        resetAt: bucket.resetAt,
        retryAfterSeconds: 1,
        release() {},
      };
    }

    activeByRoute.set(route, active + 1);
    let released = false;
    return {
      allowed: true,
      reason: null,
      limit: policy.maxRequests,
      remaining,
      resetAt: bucket.resetAt,
      retryAfterSeconds: 0,
      release() {
        if (released) return;
        released = true;
        const current = activeByRoute.get(route) || 0;
        if (current <= 1) activeByRoute.delete(route);
        else activeByRoute.set(route, current - 1);
      },
    };
  }

  return { check };
}

module.exports = { createApiGuard, DEFAULT_API_POLICIES };
