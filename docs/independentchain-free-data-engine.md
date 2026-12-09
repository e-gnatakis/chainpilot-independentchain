# IndependentChain Free Data Engine

**Status:** architecture directive and implementation gate
**Policy:** zero paid services, zero paid API plans, zero paid infrastructure. No trial that silently converts to paid.

## 1. Objective

Build an IndependentChain-owned market and on-chain data pipeline using public blockchain data, free-to-access public APIs, and open-source software. IndependentChain must own collection schedules, normalization, validation, metric definitions, historical records, and analytical conclusions.

Do not build a thin UI wrapper around any market-data or TVL aggregator. Competitor aggregators are excluded from production, discovery, fallback, cross-check and ranking inputs; IndependentChain must derive its own observations from primary chain and protocol data.

## 2. Important terminology

- Open-source software means collector, transformation, validation, and analytics code can be inspected, reproduced, and self-hosted.
- Public/free API means an endpoint is accessible without payment at documented limits.
- Open data means the underlying dataset has a license permitting the intended reuse. Publicly accessible data is not automatically open-licensed or redistributable.
- Before public or commercial redistribution, record source terms, attribution, rate limits, retention rules, and permitted use. Never infer redistribution rights from a free endpoint.

## 3. Source strategy

| Primary source | Intended use | Rights and limitations |
|---|---|---|
| Solarchive public Parquet datasets | Historical Solana transactions, account snapshots and token metadata | Dataset distribution is CC BY 4.0 with attribution. Historical archive has publication lag; not a live feed. Check partition availability and checksums before ingestion. |
| AWS Public Blockchain Data | Bulk historical analytics for supported networks, including Ethereum, Bitcoin, Arbitrum, Base and BNB Chain | Dataset maintainers vary. Verify the licence and attribution requirements for each individual dataset before reuse; AWS listing alone is not a blanket redistribution licence. |
| Official chain JSON-RPC | Live blocks, transactions, logs, accounts, balances, token supply and program state | Public shared endpoints are rate-limited and have no SLA. Use bounded requests, backoff and explicit degraded states. |
| Protocol-owned program sources, IDLs and SDKs | Decode pool state, swaps, vaults, token mints and protocol-specific events | Pin versions and verify program IDs against official protocol sources and deployed chain state. Respect each repository's software licence. |
| IndependentChain-derived observations | Prices, pool liquidity, sampled volume, protocol TVL and risk indicators | Calculated only from our own validated observations, with published formulas, timestamps, coverage and confidence. |

**Strict production exclusion:** CoinMarketCap, CoinGecko, CoinPaprika, DeFiLlama, DEX Screener, GeckoTerminal and comparable market-data or TVL aggregators are not production data dependencies, discovery dependencies, fallback sources or public ranking inputs. Do not display their rankings, boosts, sponsored placement or provider-generated scores. Existing historical records from those sources are retained only for internal provenance/audit and are excluded from public IndependentChain metrics.

Source terms are an engineering gate, not a footnote:
- Solarchive's curated Parquet distribution states CC BY 4.0 and permits commercial reuse with attribution. Its archive is historical and can lag current chain activity; it is not suitable as a live market feed.
- AWS Public Blockchain Data is a catalogue of datasets maintained by different parties. Check the licence and terms of each dataset separately; do not assume one umbrella licence.
- Public blockchain data is not automatically equivalent to a redistributable curated dataset. Record the source, collection method, licence/terms and attribution for every imported dataset.
- Open-source code licences apply to software, not automatically to the data produced by that software.
- Protocol-owned RPC/API endpoints may be used for protocol-specific discovery only when their terms permit the intended use; on-chain account state remains the verification source. They must not be used as a substitute for our own validation.
- No source may require a paid plan, paid RPC, credit card, paid trial, sponsored placement or affiliate relationship.

Official references:
- Solarchive data and licence: https://solarchive.org/
- Solarchive dataset repository: https://huggingface.co/datasets/solarchive/solarchive
- AWS Public Blockchain Data catalogue: https://registry.opendata.aws/aws-public-blockchain/
- Solana RPC documentation: https://solana.com/docs/rpc
- Raydium CPMM program source (Apache-2.0): https://github.com/raydium-io/raydium-cp-swap
- Raydium canonical program addresses: https://github.com/raydium-io/raydium-docs-v1/reference/program-addresses
- Orca's current repository license is restrictive for competing platforms; do not use its SDK, source or account parser for production without prior written permission.
- Ethereum JSON-RPC documentation: https://ethereum.org/developers/docs/apis/json-rpc/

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

The first production adapter is Raydium CPMM WSOL/USDC, using the Apache-2.0 Raydium source repository as a technical reference and public Solana RPC as the data transport. Orca Whirlpools was prototyped but paused after its current license was found to restrict use by competing platforms; its collector is unscheduled, non-primary and removed from the active database function set.

- Discover Solana pools from free DEX data sources.
- Cross-check pool and token identifiers against on-chain account data where feasible.
- Collect pool price, liquidity, 24-hour volume, transaction counts and source timestamps.
- Preserve provider-reported fields separately from IndependentChain-derived calculations.
- Build pool/token observation history using the existing database.
- Add source freshness, coverage and collection-health indicators.
- Never claim market-wide volume or complete chain-wide coverage from a sampled pool universe.

Do not initially ingest every swap or every account on Solana. That requires an indexer/streaming architecture and is not realistic under a strict zero-budget constraint using shared public RPC endpoints alone.

## 6. Market Overview replacement

The current `/market/overview` route reads the IndependentChain-owned Raydium CPMM WSOL/USDC pool index. It returns partial, pair-specific reserve-derived spot observations with per-pool freshness and pool-state eligibility; it does not report global market capitalization, a market-wide SOL price, total trading volume, or full DEX coverage.

Replace it in stages, without mislabelling DEX data as the entire cryptocurrency market:
- Keep a Global Market Snapshot only if a free source permits the intended use; otherwise show unavailable rather than inventing or extrapolating global market capitalization.
- Add a distinct DEX Markets view for the observed pool universe.
- Label pool/token values as provider-reported or independently calculated.
- Never sum overlapping pools into market-wide figures without a defined deduplication and methodology.
- Never use DEX Screener boosts, ads, trending lists, or paid promotion status as evidence of quality, safety, popularity, or ranking merit.
- No CoinGecko, CoinPaprika, CoinMarketCap, DeFiLlama, DEX Screener, GeckoTerminal or comparable market-data aggregator may be used as a production input, fallback, discovery source, cross-check or public ranking source. Historical imported records remain internal audit material only.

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

**Initial adapter delivered:** Raydium CPMM WSOL/USDC. The feature-branch collector replacement discovers pools using exact on-chain account filters; validates the mainnet program owner, discriminator, account size, token programs, mints, vault token-account owner PDA, initialized/unfrozen vault state, pool status and open time; fetches pool and vault accounts at a finalized snapshot; subtracts accrued protocol/fund/creator fees; calculates a reserve-ratio spot price; and stores observations idempotently by pool and slot. The live database function remains on the pre-correction implementation until the pending migrations are applied. The scheduled collector runs every 15 minutes. Current coverage is pair-specific and does not imply full Raydium or Solana DEX coverage.
- Start with conservative pool discovery and sampling cadence.
- Persist observations idempotently.
- Add collection-health and freshness endpoints.
- Validate a sample of pools directly against on-chain state.
Gate: at least 24 hours of verified collection, no duplicate logical samples, visible gaps, repeatable calculations.

### Phase D — user-facing DEX Markets
- Introduce DEX Markets view and provenance display.
- Do not call it global market capitalization or total market volume.
- Verify that production market endpoints and UI operate without competitor aggregator API keys or provider-generated rankings.
Gate: UI values reconcile to stored observations and source methodology.

### Phase E — expansion
- Add EVM DEXs and additional protocols only after Solana pipeline is stable.
- Add deeper transaction indexing only if it can be operated within the zero-budget constraint.

## 11. Current known repository facts

- Active Vercel catch-all API route: apps/independentchain/pages/api/[...path].ts.
- The active `/market/overview` endpoint now returns the native Raydium CPMM WSOL/USDC dataset. It reports partial coverage and explicit methodology rather than a global market snapshot.
- The legacy `/research/ecosystem` endpoint previously called DeFiLlama; the active branch now returns an explicit native-indexer-pending response.
- On 2026-12-09, CoinGecko global, CoinPaprika top-tickers and DeFiLlama protocol-catalogue cron jobs were disabled. The mixed EVM telemetry collector was rewritten and executed successfully for six EVM networks without querying DeFiLlama. CoinGecko coin-markets and DeFiLlama chain-TVL sources are marked non-primary; historical rows are retained but not exposed as native metrics. Solana telemetry and EVM network telemetry continue through public RPC sources.
- A live database audit on 2026-12-08 observed 47 successful CoinGecko global runs out of 48 in the previous 24 hours; CoinPaprika had 96/96 successful runs and wrote 1,920 ticker observations; DeFiLlama chain TVL had 96/96 successful runs and wrote 672 observations; DeFiLlama protocol catalogue had 24/24 successful runs and wrote 2,400 observations. These are ingestion-run records, not independent validation of provider data accuracy.
- The legacy CoinGecko coin-markets collector remains in the database but is unscheduled and marked non-primary. Do not call it.
- Raydium CPMM WSOL/USDC collector is active. The live RPC scan currently discovers 14 pools. The current 14-pool set fits in one 42-account `getMultipleAccounts` request; the pending batching migration groups up to 33 pools (99 accounts) per request for future growth. The current live function does not yet validate the internal vault-authority PDA; migration `20261209010900` adds that check. The public read-only view exposes only the Raydium dataset.
- Orca Whirlpools collector was paused and removed after review of its current license restrictions for competing platforms; prior test observations remain private and non-primary.
- Current Raydium data does not include swap volume, transaction counts, full TVL, or total market coverage. Do not infer these from pool reserve snapshots.
- Solana network telemetry reads from the public Solana RPC.
- Historical Solana observations and TVL observations are read from the existing Supabase database.
- Legacy AppDeploy backend and hourly cron configuration still exist in the repository and must not be treated as retired.
- PR #3 and PR #4 are open drafts. PR #4 runtime smoke tests and deployment configuration blockers remain unresolved.
- Do not merge unrelated PRs or promote production as part of this data-engine work.

These are repository observations, not proof every endpoint is currently healthy in production.

## 12. Definition of done

IndependentChain may claim it operates an independent data engine only when collection runs on an auditable schedule; adapters and calculations are documented; persisted observations are idempotent and traceable; freshness and coverage are visible; key metrics are independently reproducible; source terms and attribution are recorded; the app works without paid API keys or hidden paid infrastructure; and production behavior has been tested from the deployed application.

Until then, use precise labels such as provider-reported, sampled, experimental, or not configured.
## 13. Implementation update — 2026-12-09

- Removed the CoinMarketCap runtime request from `/market/overview`; the endpoint now returns native Raydium CPMM WSOL/USDC observations and labels its partial coverage. Global market metrics remain unavailable.
- Removed the DeFiLlama protocol-catalogue runtime request from `/research/ecosystem`.
- Withheld legacy third-party TVL observations from the public `/research/tvl` endpoint.
- Replaced the pending market UI with the native Raydium pool dataset, including reserve-derived spot prices, per-pool freshness, pool-state eligibility and source slots. No global market cap, provider rankings, boosts or sponsored placement are shown.
- Disabled the CoinGecko global, CoinPaprika top-markets and DeFiLlama protocol-catalogue cron jobs in the existing Supabase project.
- Replaced the mixed multi-chain collector with an EVM-RPC-only collector. A manual run succeeded for Ethereum, Base, Arbitrum, Optimism, BNB Chain and Polygon (6/6) on 2026-12-09.
- Historical third-party records remain stored for audit/provenance only; they are not public IndependentChain market or TVL output.
- Native pool discovery and pool-observation persistence are implemented for the tracked Raydium CPMM WSOL/USDC pair. Swap-event parsing, volume methodology, broader pool/protocol coverage, and the 24-hour reliability gate remain outstanding.

## 13. Implementation update — 2026-12-09

- Disabled all scheduled CoinGecko, CoinPaprika and DeFiLlama collection jobs; those source records remain internal historical provenance only.
- Replaced the mixed EVM telemetry collector with direct RPC-only collection across six EVM networks.
- Removed CoinMarketCap, DeFiLlama protocol catalogue and third-party TVL outputs from the public API.
- Implemented and scheduled the Raydium CPMM WSOL/USDC pool collector using direct public Solana RPC. It currently discovers 14 pools and writes pool/vault observations every 15 minutes. Each pool and its two vaults share a finalized snapshot; after the pending batching migration, different batches may have different slots, which the API reports.
- Added a narrowly scoped RLS-protected public view for the Raydium pool dataset. An anonymous-role query returns 14 pool rows and no raw account-data column. No service-role key is exposed to the browser.
- Market API now returns a partial, pair-specific dataset and explicit methodology; global market cap, total volume and full DEX coverage remain unavailable.
- Orca prototype collection was paused and removed pending legal review of the current Orca License, which restricts use by competing platforms. No Orca source/SDK is a production dependency.
- Remaining work: historical swap parsing, defensible volume methodology, broader Raydium pool coverage, a second permissively licensed adapter, token metadata verification, and a 24-hour source-health/consistency window.


## 14. Audit hardening update — 2026-12-09

- The market API now calculates observation age per pool using a 30-minute freshness threshold. Missing or older observations are marked stale and excluded from current median/minimum/maximum calculations.
- The API reports included, excluded-stale and total indexed pool counts. If no fresh observations remain, it reports `stale_data` and leaves current aggregates unavailable.
- Each returned pool includes `observationAgeSeconds`, `isStale`, `isFutureDated`, `poolStateEligibleForSwap` and `poolStateEligibility`. Pool-state eligibility combines the swap-disable bit with the opening time; it is not a guarantee that a transaction will execute.
- Wallet, address, transaction and other non-public lookup routes now use `private, no-store` caching. Only explicitly public aggregate routes receive shared cache headers.
- Public API error responses no longer echo raw upstream exception messages; details are logged server-side.
- A deterministic market-freshness helper and Node built-in tests cover freshness boundaries, stale exclusion, invalid timestamps, and swap permission versus pool-state eligibility. Missing or malformed `open_time` is classified as unknown, not eligible. A consistent finalized mainnet fixture at slot `479248276` contains the 637-byte PoolState and both 165-byte vault accounts. Tests verify the official program ID, discriminator, mint/vault addresses, token programs, derived `AUTH_SEED` vault-authority PDA and bump, vault token-account state, decimals, status, open time, fee offsets, fee-adjusted reserves and resulting reserve-ratio price.
- A corrective migration fixes Base58 encoding for byte strings with leading zeroes and includes regression checks for the WSOL, USDC and SPL Token program public keys. It is committed to the feature branch but has **not** been applied to the live database; the actual live function still returns `12` instead of `121` for bytes `00 3a`.
- Both application lockfiles are committed. IndependentChain and ChainPilot `npm ci` and `npm audit --audit-level=moderate` passed with zero reported vulnerabilities. Full GitHub Actions run `48223251476` passed on commit `b31056c583ed87b304c1150776d27ee128ca3c23`, including both `npm ci` installs, both dependency audits, ESLint, Node tests, production builds and TypeScript validation. Both npm audit reports contain zero vulnerabilities. ESLint reported 102 existing explicit-`any` warnings and zero errors. The current HEAD adds documentation only after that passing run. SQL migrations are not executed by the current CI workflow.
- The current database has 23 recorded migration versions, while the repository contains 9 SQL migration files. Migration history must be reconciled before a fresh environment can be considered reproducible. Corrective migrations are committed but have not been applied to the live database.
- Vercel reports a 24-hour build-rate limit for current PR commits; the last READY preview is from `4f29074d21096778eba7b1943ed9ba3f8c044ace` and does not contain subsequent fixes. Corrective database migrations and browser-level runtime verification remain pending. The preview protection was not disabled, no paid upgrade was attempted, and production was not promoted.


### Migration reconciliation blocker

The connected Supabase project reports 23 applied migration versions. The repository currently contains 9 SQL migration files, and none of their filename version identifiers match the live migration ledger. The missing live-ledger entries are:

- `20261111020016` — `create_independentchain_ingestion_foundation`
- `20261111020025` — `tighten_private_schema_access_and_index_foreign_keys`
- `20261111020046` — `add_restricted_solana_snapshot_ingest_rpc`
- `20261111020051` — `correct_snapshot_ingest_rpc_coalesce`
- `20261113010426` — `add_multichain_rpc_and_tvl_observations`
- `20261113010449` — `index_defi_tvl_source_foreign_key`
- `20261113010504` — `allow_public_read_of_source_metadata`
- `20261113010606` — `expose_readonly_solana_network_snapshots`
- `20261113173751` — `enable_database_http_and_cron_extensions`
- `20261113173835` — `add_multichain_rpc_and_tvl_ingestion`
- `20261113174127` — `add_solana_rpc_ingestion`
- `20261113174343` — `add_defillama_protocol_catalogue_ingestion`
- `20261113174734` — `add_coingecko_market_data_ingestion`
- `20261113174805` — `limit_coingecko_ingestion_to_global_endpoint`
- `20261113174952` — `add_coinpaprika_top_market_data`
- `20261209005418` — `independentchain_orca_sol_usdc_collector`
- `20261209005755` — `independentchain_raydium_cpmm_sol_usdc_collector`
- `20261209005846` — `independentchain_fix_base58_encoder`
- `20261209005958` — `independentchain_public_raydium_sol_usdc_pool_view`
- `20261209010124` — `independentchain_native_raydium_index_release`
- `20261209010231` — `independentchain_raydium_cpmm_native_index_reproducible`
- `20261209010257` — `independentchain_fix_raydium_plpgsql_name_conflicts`
- `20261209010526` — `independentchain_index_source_foreign_keys`

This is not safe to repair by inventing no-op migration files or replaying consolidated SQL blindly. Before production release or fresh-environment certification, recover the original migration SQL or produce and review a schema-accurate baseline from the live database, then reconcile the migration ledger. The corrective migrations in this branch are pending and have not been applied.

### Live database verification (read-only, 2026-12-09)

The connected Supabase project was inspected without changing schema, data, grants, or schedules.

- The live `ic.base58_encode(bytea)` still contains the legacy trailing-`1` trim. A deterministic read-only check returned `12` for bytes `00 3a`, while the correct Base58 result is `121`. This confirms the Base58 corrective migration is not active in the database. The feature branch now includes regression checks against known WSOL, USDC and SPL Token program public keys. This does not by itself prove that any specific stored pool record is corrupt.
- The live `ic.rpc_json(text,text,jsonb)` does not currently contain the bounded timeout/retry implementation from the pending migration.
- The live `ic.collect_raydium_cpmm_sol_usdc_pools()` still uses a single `getMultipleAccounts` request rather than the pending 33-pool/99-account batching implementation. The current 14-pool sample uses 42 accounts and fits within the 100-account RPC limit; a future sample larger than 33 pools would exceed the limit without batching. The live function also lacks the bounded retry/timeout and vault-authority validation now present in the feature-branch migrations.
- The live Raydium cron is active every 15 minutes. Twelve recorded runs from 01:00 through 03:45 UTC on 2026-12-09 succeeded, collecting 14 pool observations per run. This is approximately 2 hours 45 minutes of evidence, not a 24-hour reliability test. The database currently contains 268 DEX observations across 18 distinct slots and 36 pool IDs (14 Raydium plus 22 legacy Orca); only the 14 Raydium pools are exposed through the public native-data view.
- The corrective migrations `20261209010600` (Base58), `20261209010800` (RPC retries/timeouts), `20261209010900` (99-account batching plus vault-authority/token-account-state validation), `20261209011000` (revoke legacy aggregator public access) and `20261209011100` (grant bounded read-only Solana history RPC) are present in the feature branch but are not recorded in the live migration ledger.
- The Vercel API no longer uses a service-role key for `/solana/history`; it calls the existing SECURITY INVOKER history RPC with the anon key. Migration `20261209011100` must be applied before anonymous RPC calls succeed. The function is bounded to 1–168 hours and at most 500 rows, and its underlying network snapshot table already has an anon-readable RLS policy.
- **High-severity public data exposure:** as the Supabase `anon` role, read-only queries returned 48,540 CoinPaprika ticker rows, 17,010 DeFiLlama TVL rows, 1,201 CoinGecko global-market rows and 60,800 DeFiLlama protocol-catalogue rows through four legacy `public` views. The current app market route does not use these views, and the old aggregator cron jobs are inactive, but the views remain publicly readable. Migration `20261209011000` revokes anonymous/authenticated access to the four views and their underlying tables, without deleting historical records. It is committed but not applied; this is a release blocker.

These findings reinforce the migration-reconciliation blocker above. Do not apply the corrective migrations through a bulk push or replay the consolidated historical migrations until the live schema and migration ledger have been reconciled. Applying migration `20261209011000` changes public API access, while `20261209011100` grants bounded read-only history access; both require explicit owner authorization. The GitHub API also reports both `main` and the feature branch as unprotected; branch protection and required PR checks must be enabled by a repository administrator before release. The connected GitHub integration does not expose a branch-protection write action.

### API abuse controls

RPC-backed and external-provider routes use route-specific request ceilings and per-runtime-instance concurrency caps. The guard keys rate buckets by the client IP supplied through Vercel's `x-forwarded-for` header and returns `429` for rate-limit exhaustion or `503` when a route reaches its local concurrency ceiling. It also emits `RateLimit-*` and `Retry-After` response headers.

This implementation uses bounded in-memory state and introduces no paid service or new infrastructure. It is intentionally a **best-effort per-instance control**, not a distributed/global rate limiter: counters reset on cold starts and are not shared across concurrent Vercel instances. It reduces accidental and low-effort abuse but is not a DDoS boundary. A globally coordinated limiter would require a shared state store or edge-level policy and remains an explicit production-hardening item under the zero-cost constraint.

Vercel documents that it overwrites `x-forwarded-for` with the public client IP to prevent IP spoofing: https://vercel.com/docs/headers/request-headers
