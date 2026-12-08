# IndependentChain Free Data Engine

**Status:** architecture directive and implementation gate
**Policy:** zero paid services, zero paid API plans, zero paid infrastructure. No trial that silently converts to paid.

## 1. Objective

Build an IndependentChain-owned market and on-chain data pipeline using public blockchain data, free-to-access public APIs, and open-source software. IndependentChain must own collection schedules, normalization, validation, metric definitions, historical records, and analytical conclusions.

Do not build a thin UI wrapper around CoinGecko, CoinMarketCap, or another aggregator. Third-party providers may be attributed inputs or cross-checks, never silently treated as IndependentChain's source of truth.

## 2. Important terminology

- Open-source software means collector, transformation, validation, and analytics code can be inspected, reproduced, and self-hosted.
- Public/free API means an endpoint is accessible without payment at documented limits.
- Open data means the underlying dataset has a license permitting the intended reuse. Publicly accessible data is not automatically open-licensed or redistributable.
- Before public or commercial redistribution, record source terms, attribution, rate limits, retention rules, and permitted use. Never infer redistribution rights from a free endpoint.

## 3. Source strategy

| Source | Initial use | Limitations |
|---|---|---|
| DEX Screener public API | Pair discovery, token/pair snapshots, price, liquidity, volume and pair metadata | Provider-aggregated; endpoint-specific rate limits; not a complete trade archive |
| GeckoTerminal public API | Pool discovery, pool snapshots and OHLCV where available | Beta API; public limit approximately 10 calls/minute; cached responses; avoid high-frequency polling |
| DeFiLlama free API | Protocol directory, chain/protocol TVL and selected public analytics | Endpoint-specific availability; some endpoints deprecated or paid; do not assume every endpoint is free |
| Exchange public APIs | Exchange-specific trades, tickers, order books and candles | Independent rate limits, symbols and market conventions |
| Public blockchain RPCs | Ground-truth reads and verification of on-chain state | Shared, rate-limited, no SLA; bounded low-volume workloads only |

Source terms are an engineering gate, not a footnote:
- CoinPaprika's keyless/free plan is described as personal-use only; its own developer documentation says commercial use starts on a paid plan. Do not use the free plan in a public commercial IndependentChain product.
- CoinGecko's Demo/free plan does not include commercial rights. Paid plans are required for commercial display; redistribution has additional restrictions. Do not use the free plan as a commercial production dependency.
- DEX Screener permits commercial use subject to its terms, but its API terms prohibit using the API to build/market a product whose primary purpose directly competes with DEX Screener. IndependentChain must not become a thin DEX Screener clone or depend on its API as the core of the product.
- GeckoTerminal's public API is free subject to separate API Terms of Service. Its website terms restrict general site-content use to personal, non-commercial use; review the linked API terms specifically before persistent storage, public redistribution or commercial use. Treat it as optional comparison/validation until cleared.
- DeFiLlama API: verify endpoint-level terms and limits before each integration; free does not imply a redistribution license.

Official references:
- DEX Screener API reference: https://docs.dexscreener.com/api/reference
- DEX Screener API terms: https://docs.dexscreener.com/api/api-terms-and-conditions
- GeckoTerminal API: https://api.geckoterminal.com/docs/index.html
- GeckoTerminal terms: https://www.geckoterminal.com/terms-conditions
- CoinPaprika developer hub: https://coinpaprika.com/developers
- CoinGecko API pricing/licensing: https://www.coingecko.com/en/api/pricing
- CoinGecko API terms: https://www.coingecko.com/en/api_terms
- DeFiLlama API: https://api-docs.defillama.com/
- Solana RPC limits and production warning: https://solana.com/developers/docs/references/clusters
- Solana RPC provider guidance: https://solana.com/developers/docs/rpc/providers

### Direct on-chain sources

Start with Solana and expand only after the collector and validation pipeline are stable. Use public RPC methods for bounded reads and DEX program/pool state for verification. A public RPC endpoint is not an unlimited production data service. Do not promise complete historical coverage from an RPC method that returns only a bounded recent window.

For Solana DEX coverage, build a curated, versioned registry of verified program IDs and pool/account layouts. Do not assume an aggregator address is an AMM pool or that signatures involving a program represent unique users, trades, revenue, or TVL.

## 4. Data architecture

1. Source adapters: one adapter per provider/network; return typed raw observations and source metadata.
2. Normalization: canonical chain IDs, token mint/contract addresses, pool identifiers, quote currencies, decimal handling and UTC timestamps.
3. Validation: schema checks, numeric bounds, timestamp freshness, duplicate detection, outlier flags, source disagreement and partial-response handling.
4. Canonical records: preserve raw provider payload references or compact raw payloads alongside normalized values and provenance.
5. Storage: use the existing Supabase database initially because historical Solana observations already exist. Keep SQL access behind a repository interface so storage can be changed without rewriting collectors.
6. Analytics: calculate IndependentChain metrics from documented inputs; store formulas and methodology versions.
7. API/UI: read-only dashboards. Page refreshes must never create observations or trigger unbounded provider calls.

Required observation metadata: source/provider and endpoint family; chain/network; observed_at (UTC collection time); provider_updated_at when supplied; token/pool/program identifiers; raw/normalized status; methodology_version; confidence/quality flags; sample window and coverage boundaries; request/ingestion ID for deduplication and audit.

## 5. Initial scope: Solana DEX data

- Discover Solana pools from free DEX data sources.
- Cross-check pool and token identifiers against on-chain account data where feasible.
- Collect pool price, liquidity, 24-hour volume, transaction counts and source timestamps.
- Preserve provider-reported fields separately from IndependentChain-derived calculations.
- Build pool/token observation history using the existing database.
- Add source freshness, coverage and collection-health indicators.
- Never claim market-wide volume or complete chain-wide coverage from a sampled pool universe.

Do not initially ingest every swap or every account on Solana. That requires an indexer/streaming architecture and is not realistic under a strict zero-budget constraint using shared public RPC endpoints alone.

## 6. Market Overview replacement

The current portable API route uses CoinMarketCap for global market overview and top-50 rankings. That feed is not an acceptable permanent dependency under the zero-paid-provider policy.

Replace it in stages, without mislabelling DEX data as the entire cryptocurrency market:
- Keep a Global Market Snapshot only if a free source permits the intended use; otherwise show unavailable rather than inventing or extrapolating global market capitalization.
- Add a distinct DEX Markets view for the observed pool universe.
- Label pool/token values as provider-reported or independently calculated.
- Never sum overlapping pools into market-wide figures without a defined deduplication and methodology.
- Never use DEX Screener boosts, ads, trending lists, or paid promotion status as evidence of quality, safety, popularity, or ranking merit.
- CoinGecko/CoinPaprika may remain optional comparison sources for personal/non-commercial research under their free-plan terms, but must not be assumed eligible for commercial production. Production must not require their API keys or paid plans. Prefer independently derived on-chain data for the core product.

## 7. Free-only engineering constraints

- No paid RPC, indexer, API, database, scheduler, hosting, AI, monitoring, or analytics service.
- No credit card or payment method requirement as a hidden prerequisite.
- Reuse current GitHub/Vercel/Supabase setup while it remains within free limits and account terms.
- Vercel Hobby is not a commercial production license. Do not represent a commercial launch as compliant with Hobby terms; before commercial operation, choose a genuinely no-cost, permitted hosting arrangement or pause public commercial operation.
- Free shared RPCs are a bootstrap path, not an SLA. Rate-limit, cache, batch, back off on 429/5xx, and expose degraded status.

## 8. Reliability and scientific standards

- Idempotent ingestion: repeated scheduler invocations must not create duplicate logical observations.
- Bounded concurrency and explicit request budgets per provider.
- Exponential backoff with jitter for transient failures; respect Retry-After.
- Circuit breaker/cooldown after repeated provider failures.
- Staleness detection and explicit partial/unavailable states.
- Preserve source timestamp separately from collection timestamp.
- Never replace missing values with zero or silently forward-fill missing prices/metrics.
- Use robust outlier flags and cross-source disagreement checks; do not automatically discard legitimate volatility.
- Version formulas and keep reproducible calculation inputs.
- Add deterministic tests for parsers, normalization, deduplication, validation and rate-limit handling.
- Never present mock fixtures as live production data.

## 9. Security and operations

- Provider calls run server-side or in a dedicated collector; never expose service-role credentials.
- Validate and constrain query parameters and address formats.
- Cache public, non-user-specific responses; use private no-store for wallet/address lookups.
- Do not allow arbitrary user-supplied URLs to be fetched by the server.
- Dashboard GET routes must not write to the database.
- Separate collector identity and ingestion run IDs; maintain an auditable collector heartbeat.
- Avoid parallel legacy collectors. There must be one authoritative schedule per dataset.
- Document schema ownership, retention and recovery behavior.

## 10. Delivery phases and release gates

### Phase A — repository and source audit
- Inspect existing market endpoints, Solana RPC helpers, Supabase schema/functions, cron schedules, API tests, UI dependencies and current PRs.
- Identify existing DEX functionality before adding duplicate collectors.
- Verify every proposed source's free limits and terms.
- Produce a source matrix with endpoint, fields, limit, freshness, license/terms and fallback.
Gate: no implementation until data ownership, existing ingestion and schedule duplication are understood.

### Phase B — adapter and validation foundation
- Add typed source adapters and provider-neutral canonical schemas.
- Add fixtures and deterministic tests.
- Add rate limiting, caching and retry behavior.
- Keep existing endpoints backward compatible while new DEX endpoints are introduced.
Gate: build, typecheck and automated tests pass; no secret or paid plan required.

### Phase C — Solana DEX collector
- Start with conservative pool discovery and sampling cadence.
- Persist observations idempotently.
- Add collection-health and freshness endpoints.
- Validate a sample of pools directly against on-chain state.
Gate: at least 24 hours of verified collection, no duplicate logical samples, visible gaps, repeatable calculations.

### Phase D — user-facing DEX Markets
- Introduce DEX Markets view and provenance display.
- Do not call it global market capitalization or total market volume.
- Remove production dependence on CoinMarketCap API keys.
Gate: UI values reconcile to stored observations and source methodology.

### Phase E — expansion
- Add EVM DEXs and additional protocols only after Solana pipeline is stable.
- Add deeper transaction indexing only if it can be operated within the zero-budget constraint.

## 11. Current known repository facts

- Active Vercel catch-all API route: apps/independentchain/pages/api/[...path].ts.
- Current /market/overview endpoint uses CoinMarketCap.
- Current /research/ecosystem endpoint calls DeFiLlama's public /protocols endpoint.
- Existing Supabase-native scheduled collectors already ingest CoinGecko global market data (every 30 minutes), CoinPaprika top-20 tickers (every 15 minutes), DeFiLlama chain TVL (every 15 minutes), DeFiLlama protocol catalogue (hourly), multi-chain EVM telemetry (every 15 minutes), and Solana telemetry (every 15 minutes). These are free-access provider endpoints, not open-licensed datasets; their stored records must be treated according to each provider's plan and terms.
- A live database audit on 2026-12-08 observed 47 successful CoinGecko global runs out of 48 in the previous 24 hours; CoinPaprika had 96/96 successful runs and wrote 1,920 ticker observations; DeFiLlama chain TVL had 96/96 successful runs and wrote 672 observations; DeFiLlama protocol catalogue had 24/24 successful runs and wrote 2,400 observations. These are ingestion-run records, not independent validation of provider data accuracy.
- The CoinGecko coin-markets collector exists in the database but is not currently scheduled and its latest recorded run was failed on 2026-11-13. Do not treat it as operational.
- No DEX Screener or GeckoTerminal collector/source registration was present in the inspected source registry. Building the first DEX pool collector is therefore a real gap, not a duplicate of an existing collector.
- Solana network telemetry reads from the public Solana RPC.
- Historical Solana observations and TVL observations are read from the existing Supabase database.
- Legacy AppDeploy backend and hourly cron configuration still exist in the repository and must not be treated as retired.
- PR #3 and PR #4 are open drafts. PR #4 runtime smoke tests and deployment configuration blockers remain unresolved.
- Do not merge unrelated PRs or promote production as part of this data-engine work.

These are repository observations, not proof every endpoint is currently healthy in production.

## 12. Definition of done

IndependentChain may claim it operates an independent data engine only when collection runs on an auditable schedule; adapters and calculations are documented; persisted observations are idempotent and traceable; freshness and coverage are visible; key metrics are independently reproducible; source terms and attribution are recorded; the app works without paid API keys or hidden paid infrastructure; and production behavior has been tested from the deployed application.

Until then, use precise labels such as provider-reported, sampled, experimental, or not configured.