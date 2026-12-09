function enrichPoolObservations(rows, nowMs = Date.now(), maxAgeSeconds = 30 * 60) {
  const enrichedRows = rows.map((pool) => {
    const observedAtMs = Date.parse(String(pool.observed_at || ''));
    const rawAgeSeconds = Number.isFinite(observedAtMs) ? Math.floor((nowMs - observedAtMs) / 1000) : null;
    const ageSeconds = rawAgeSeconds === null ? null : Math.max(0, rawAgeSeconds);
    const isFutureDated = rawAgeSeconds !== null && rawAgeSeconds < -60;
    const isStale = ageSeconds === null || isFutureDated || ageSeconds > maxAgeSeconds;
    const openAtMs = pool.pool_open_at ? Date.parse(String(pool.pool_open_at)) : null;
    const poolStateEligibleForSwap = pool.swap_enabled === true
      ? (openAtMs === null ? true : Number.isFinite(openAtMs) ? nowMs >= openAtMs : null)
      : pool.swap_enabled === false ? false : null;
    const poolStateEligibility = pool.swap_enabled === false
      ? 'disabled'
      : pool.swap_enabled === true && openAtMs !== null && Number.isFinite(openAtMs) && nowMs < openAtMs
        ? 'not_yet_open'
        : poolStateEligibleForSwap === true ? 'eligible' : 'unknown';

    return { ...pool, observationAgeSeconds: ageSeconds, isStale, isFutureDated, poolStateEligibleForSwap, poolStateEligibility };
  });
  const freshRows = enrichedRows.filter((pool) => !pool.isStale);
  const staleRows = enrichedRows.filter((pool) => pool.isStale);
  const prices = freshRows
    .map((pool) => Number(pool.spot_price_usdc_per_sol))
    .filter((price) => Number.isFinite(price) && price > 0)
    .sort((a, b) => a - b);
  const middle = Math.floor(prices.length / 2);
  const medianPrice = prices.length
    ? prices.length % 2 ? prices[middle] : (prices[middle - 1] + prices[middle]) / 2
    : null;
  const latestFreshAt = freshRows.reduce(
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
  const latestFreshSlot = freshRows.reduce(
    (latest, pool) => Math.max(latest, Number(pool.slot) || 0),
    0
  ) || null;
  const distinctSnapshotSlotCount = new Set(freshRows.map((pool) => Number(pool.slot)).filter(Number.isFinite)).size;

  return {
    enrichedRows,
    freshRows,
    staleRows,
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
