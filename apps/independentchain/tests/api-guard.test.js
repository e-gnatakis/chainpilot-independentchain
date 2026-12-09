const test = require('node:test');
const assert = require('node:assert/strict');
const { createApiGuard } = require('../lib/api-guard');

test('enforces route-specific per-client fixed-window limits', () => {
  const guard = createApiGuard({
    '/expensive': { windowMs: 60_000, maxRequests: 2, maxConcurrent: 10 },
    '/light': { windowMs: 60_000, maxRequests: 5, maxConcurrent: 10 },
  });
  const first = guard.check('/expensive', '203.0.113.1', 1_000);
  const second = guard.check('/expensive', '203.0.113.1', 1_001);
  const blocked = guard.check('/expensive', '203.0.113.1', 1_002);
  const otherRoute = guard.check('/light', '203.0.113.1', 1_002);
  const otherClient = guard.check('/expensive', '203.0.113.2', 1_002);

  assert.equal(first.allowed, true);
  assert.equal(second.allowed, true);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, 'rate');
  assert.equal(blocked.remaining, 0);
  assert.equal(otherRoute.allowed, true);
  assert.equal(otherClient.allowed, true);
  first.release();
  second.release();
  otherRoute.release();
  otherClient.release();
});

test('resets the client bucket at the fixed-window boundary', () => {
  const guard = createApiGuard({
    '/route': { windowMs: 1_000, maxRequests: 1, maxConcurrent: 2 },
  });
  const first = guard.check('/route', 'client', 1_000);
  first.release();
  const blocked = guard.check('/route', 'client', 1_500);
  const afterReset = guard.check('/route', 'client', 2_000);

  assert.equal(blocked.allowed, false);
  assert.equal(afterReset.allowed, true);
  afterReset.release();
});

test('enforces per-route concurrency and releases slots idempotently', () => {
  const guard = createApiGuard({
    '/route': { windowMs: 60_000, maxRequests: 10, maxConcurrent: 1 },
  });
  const first = guard.check('/route', 'client-a', 1_000);
  const blocked = guard.check('/route', 'client-b', 1_001);

  assert.equal(first.allowed, true);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, 'concurrency');

  first.release();
  first.release();
  const afterRelease = guard.check('/route', 'client-b', 1_002);
  assert.equal(afterRelease.allowed, true);
  afterRelease.release();
});

test('does not impose a policy on routes not explicitly configured', () => {
  const guard = createApiGuard({});
  const result = guard.check('/placeholder', 'client', 1_000);
  assert.equal(result.allowed, true);
  assert.equal(result.limit, null);
  result.release();
});
