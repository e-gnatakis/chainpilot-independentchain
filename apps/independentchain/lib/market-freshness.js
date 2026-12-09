function enrichPoolObservations(rows, nowMs = Date.now(), maxAgeSeconds = 30 * 60) {
  const enrichedRows = rows.map((pool) => {
    const observedAtMs = Date.parse(String(pool.observed_at || ''));
    const rawAgeSeconds = Number.isFinite(observedAtMs) ? Math.floor((nowMs - observedAtMs) / 1000) : null;
    const ageSeconds = rawAgeSeconds === null ? null : Math.max(0, rawAgeSeconds);
    const isFutureDated = rawAgeSeconds !== null && rawAgeSeconds < -60;
    const isStale = ageSeconds === null || isFutureDated || ageSeconds > maxAgeSeconds;
    const openAtMs = pool.pool_open_at ? Date.parse(String(pool.pool_open_at)) : null;
    const hasValidOpenAt = openAtMs !== null && Number.isFinite(openAtMs);

    // Raydium CP-Swap initialization sets open_time to at least block_timestamp + 1.
    // Missing or malformed opening time is therefore unknown, never proof of eligibility.
    const poolStateEligibleForSwap = pool.swap_enabled === true
      ? (hasValidOpenAt ? nowMs >= openAtMs : null)
      : pool.swap_enabled === false ? false : null;
    const poolStateEligibility = pool.swap_enabled === false
      ? 'disabled'
      : pool.swap_enabled === true && !hasValidOpenAt
        ? 'unknown'
        : pool.swap_enabled === true && nowMs < openAtMs
          ? 'not_yet_open'
          : poolStateEligibleForSwap === true ? 'eligible' : 'unknown';

    return { ...pool, observationAgeSeconds: ageSeconds, isStale, isFutureDated, poolStateEligibleForSwap, poolStateEligibility };
  });
  const freshRows = enrichedRows.filter((pool) => !pool.isStale);
  const staleRows = enrichedRows.filter((pool) => pool.isStale);
  const freshPriceRows = freshRows.filter((pool) => {
    const price = Number(pool.spot_price_usdc_per_sol);
    return Number.isFinite(price) && price > 0;
  });
  const unpricedFreshRows = freshRows.filter((pool) => !freshPriceRows.includes(pool));
  const prices = freshPriceRows.map((pool) => Number(pool.spot_price_usdc_per_sol)).sort((a, b) => a - b);
  const middle = Math.floor(prices.length / 2);
  const medianPrice = prices.length
    ? prices.length % 2 ? prices[middle] : (prices[middle - 1] + prices[middle]) / 2
    : null;
  const latestFreshAt = freshPriceRows.reduce(
    (latest, pool) => !latest || String(pool.observed_at) > latest ? String(pool.observed_at) : latest,
    null
  );
  const latestObservedAt = enrichedRows.reduce(
    (latest, pool) => {
      const observedAtMs = Date.parse(String(pool.observed_at || ''));
      return Number.isFinite(observedAtMs) && (!latest || observedAtMs > Date.parse(latest)) ? String(pool.observed_at) : latest;
    },
    null
  );
  const latestFreshSlot = freshPriceRows.reduce(
    (latest, pool) => Math.max(latest, Number(pool.slot) || 0),
    0
  ) || null;
  const distinctSnapshotSlotCount = new Set(freshPriceRows.map((pool) => Number(pool.slot)).filter(Number.isFinite)).size;

  return {
    enrichedRows,
    freshRows,
    freshPriceRows,
    staleRows,
    unpricedFreshRows,
    prices,
    medianPrice,
    latestFreshAt,
    latestObservedAt,
    latestFreshSlot,
    distinctSnapshotSlotCount,
    maxObservationAgeSeconds: maxAgeSeconds,
  };
}

module.exports = { enrichPoolObservations };
