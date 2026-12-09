# ChainPilot + IndependentChain

Private development workspace for two separate Web3 products. AppDeploy remains the primary production home; this repository is the portable development mirror.

## IndependentChain

Evidence-first crypto and on-chain intelligence. The public market surface now reads from an IndependentChain-owned on-chain data engine; coverage is deliberately partial while protocol adapters expand. No CoinMarketCap, CoinGecko, CoinPaprika, DeFiLlama, DEX Screener, GeckoTerminal or comparable market-data aggregator is a production dependency. No sponsored rankings, boosts or paid placement are used.

Current portable beta implementation:
- Live Solana network health, confirmed slot, epoch and bounded recent-performance sample.
- Stored Solana network history through the existing Supabase `ic` schema (requires server-side Supabase configuration). Legacy third-party TVL records remain internal-only and are not displayed.
- Solana dApp program observations for a small curated registry.
- Native Raydium CPMM WSOL/USDC pool monitor is active; current coverage is 14 pools from direct Solana RPC, not full Solana DEX coverage.
- Native protocol directory and contract-derived TVL are not yet available; third-party aggregator outputs are intentionally withheld.
- Token mint, wallet, address and transaction inspection through public Solana RPC.
- A dedicated scam-intelligence workspace that currently reports that a curated incident feed is not connected. It must not imply an empty feed means no scams exist.

Important metric caveats:
- Recent-performance sample TPS is not continuous real-time TPS.
- Vote accounts are not independent validator operators.
- Program-address signature counts are bounded samples, not protocol users or full transaction volume.
- Market-wide prices, market capitalization, DEX volume and protocol TVL are not yet published until IndependentChain's own collectors can verify and reproduce them.
- Historical third-party market/TVL records remain internal for provenance and are not exposed as native IndependentChain metrics.
- Scam allegations require attributable evidence, source links, timestamps and confidence labels.

Market data status:
- `/api/market/overview` returns pair-specific Raydium CPMM pool observations from a public RLS-protected Supabase view; it does not represent global market prices, total volume, market cap or total DEX coverage.
- `/api/research/ecosystem` and `/api/research/tvl` withhold third-party aggregator outputs pending native indexing.
- CoinGecko, CoinPaprika and DeFiLlama collection schedules were disabled; EVM RPC telemetry and the Raydium CPMM SOL/USDC collector remain active.
- Orca's prototype collector is paused and removed pending license review; its historical test observations remain private.

Server environment:
- `SUPABASE_URL` (defaults to the existing project URL)
- `SUPABASE_ANON_KEY` (public key used only with the narrowly scoped RLS-protected native pool view)
- No Supabase service-role key is required by the Vercel application; bounded Solana history uses a `SECURITY INVOKER` RPC with the anon key and existing RLS.
- `SOLANA_RPC_URL` (optional override)

## ChainPilot

AI-assisted Web3 engineering and security workspace.

Current portable beta implementation:
- Existing project-architecture UI with a server-side OpenAI-compatible endpoint. It requires `OPENAI_API_KEY`; no model request is made until configured and invoked.
- Live read-only RPC monitor for Ethereum, Arbitrum One, Optimism, BNB Chain, Base and Solana.
- Local Solidity pattern scanner for selected risky constructs. This is a heuristic aid, not Slither, formal verification or an audit.
- Local-browser sandbox credit ledger. Credits are simulated, non-transferable and not redeemable; no payment is processed.

Server environment:
- `OPENAI_API_KEY`
- `OPENAI_MODEL` (defaults to `gpt-4.1-mini`)
- `OPENAI_BASE_URL` (optional OpenAI-compatible endpoint override)
- `SOLANA_RPC_URL` (optional override)

## Development

Each application is independently buildable:

```bash
cd apps/independentchain
npm install
npm run build
npm run typecheck
```

```bash
cd apps/chainpilot
npm install
npm run build
npm run typecheck
```

GitHub Actions runs both build and type-check gates on pushes to `main`.

## Security and deployment

- Do not commit secrets, API keys, private keys or service-role credentials.
- External penetration testing must require explicit written authorization and a defined scope.
- Do not perform destructive or funds-moving tests against production contracts.
- No deployment is configured by this repository at present.
- Do not describe an untested feature as operational or an automated scan as a professional audit.
