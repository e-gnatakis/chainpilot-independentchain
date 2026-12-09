const test = require('node:test');
const assert = require('node:assert/strict');
const { enrichPoolObservations } = require('../lib/market-freshness');

const NOW = Date.parse('2026-12-09T12:00:00.000Z');

test('observations at the freshness boundary remain included', () => {
  const result = enrichPoolObservations([
    { pool_address: 'fresh', observed_at: '2026-12-09T11:30:00.000Z', spot_price_usdc_per_sol: 60, slot: 100 },
  ], NOW, 1800);
  assert.equal(result.freshRows.length, 1);
  assert.equal(result.staleRows.length, 0);
  assert.equal(result.enrichedRows[0].observationAgeSeconds, 1800);
});

test('stale and missing timestamps are excluded from current aggregates', () => {
  const result = enrichPoolObservations([
    { pool_address: 'fresh', observed_at: '2026-12-09T11:59:00.000Z', spot_price_usdc_per_sol: 60, slot: 100 },
    { pool_address: 'stale', observed_at: '2026-12-09T11:00:00.000Z', spot_price_usdc_per_sol: 900, slot: 90 },
    { pool_address: 'missing', observed_at: null, spot_price_usdc_per_sol: 1200, slot: 80 },
  ], NOW, 1800);
  assert.equal(result.freshRows.length, 1);
  assert.equal(result.staleRows.length, 2);
  assert.equal(result.medianPrice, 60);
  assert.equal(result.latestFreshSlot, 100);
  assert.equal(result.latestObservedAt, '2026-12-09T11:59:00.000Z');
});

test('swap permission is not the same as pool-state eligibility', () => {
  const result = enrichPoolObservations([
    { pool_address: 'future', observed_at: '2026-12-09T11:59:00.000Z', swap_enabled: true, pool_open_at: '2026-12-09T12:05:00.000Z' },
    { pool_address: 'open', observed_at: '2026-12-09T11:59:00.000Z', swap_enabled: true, pool_open_at: '2026-12-09T11:00:00.000Z' },
    { pool_address: 'blocked', observed_at: '2026-12-09T11:59:00.000Z', swap_enabled: false, pool_open_at: null },
    { pool_address: 'unknown', observed_at: '2026-12-09T11:59:00.000Z', swap_enabled: null, pool_open_at: null },
    { pool_address: 'missing-open-time', observed_at: '2026-12-09T11:59:00.000Z', swap_enabled: true, pool_open_at: null },
  ], NOW, 1800);
  assert.deepEqual(result.enrichedRows.map((pool) => pool.poolStateEligibleForSwap), [false, true, false, null, null]);
  assert.deepEqual(result.enrichedRows.map((pool) => pool.poolStateEligibility), ['not_yet_open', 'eligible', 'disabled', 'unknown', 'unknown']);
});

test('invalid opening timestamps remain unknown', () => {
  const result = enrichPoolObservations([
    { pool_address: 'invalid-open', observed_at: '2026-12-09T11:59:00.000Z', swap_enabled: true, pool_open_at: 'not-a-date' },
  ], NOW, 1800);
  assert.equal(result.enrichedRows[0].poolStateEligibleForSwap, null);
  assert.equal(result.enrichedRows[0].poolStateEligibility, 'unknown');
});

test('invalid and materially future-dated observations are stale', () => {
  const result = enrichPoolObservations([
    { pool_address: 'invalid', observed_at: 'not-a-date', spot_price_usdc_per_sol: 100 },
    { pool_address: 'future', observed_at: '2026-12-09T12:02:00.000Z', spot_price_usdc_per_sol: 200 },
    { pool_address: 'valid', observed_at: '2026-12-09T11:59:00.000Z', spot_price_usdc_per_sol: 60 },
  ], NOW, 1800);
  assert.equal(result.staleRows.length, 2);
  assert.equal(result.medianPrice, 60);
  assert.equal(result.latestObservedAt, '2026-12-09T12:02:00.000Z');
  assert.equal(result.enrichedRows[1].isFutureDated, true);
});

test('fresh observations without a valid positive price are excluded from aggregates', () => {
  const result = enrichPoolObservations([
    { pool_address: 'priced', observed_at: '2026-12-09T11:59:00.000Z', spot_price_usdc_per_sol: 60 },
    { pool_address: 'null-price', observed_at: '2026-12-09T11:59:00.000Z', spot_price_usdc_per_sol: null },
    { pool_address: 'zero-price', observed_at: '2026-12-09T11:59:00.000Z', spot_price_usdc_per_sol: 0 },
  ], NOW, 1800);
  assert.equal(result.freshRows.length, 3);
  assert.equal(result.freshPriceRows.length, 1);
  assert.equal(result.unpricedFreshRows.length, 2);
  assert.equal(result.medianPrice, 60);
});
