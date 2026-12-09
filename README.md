# ChainPilot + IndependentChain

Public development repository for two separate Web3 products. GitHub is the source of truth for application code. IndependentChain is connected to Vercel for hosting and Supabase for database services; ChainPilot remains a separate application.

## IndependentChain

Evidence-first crypto and on-chain intelligence. The platform is designed to avoid sponsored rankings and market-aggregator dependencies.

Current product areas:
- Market Overview
- Network Observatory
- dApp Intelligence
- Token and Wallet Research
- Protocol and DeFi Analytics
- On-chain Tools
- Rugpull and Scam Intelligence

### Current implementation

- **Market Overview:** native Raydium CPMM WSOL/USDC pool observations collected directly from Solana mainnet RPC. Current coverage is 14 tracked pools, not the whole Solana DEX market.
- **Network Observatory:** direct Solana RPC health, slot, epoch and bounded performance samples. TPS is a recent sample, not continuous real-time TPS.
- **dApp Intelligence:** small curated program registry and bounded signature observations; not complete protocol activity.
- **Token and Wallet Research:** public Solana RPC inspection.
- **Protocol and DeFi Analytics:** native TVL and protocol directory are not yet available; unsupported aggregator outputs are withheld.
- **Rugpull and Scam Intelligence:** no curated incident feed is connected yet. An empty feed must not be interpreted as proof that no scams exist.

### Data-independence rules

CoinGecko, CoinMarketCap, CoinPaprika, DeFiLlama, DEX Screener, GeckoTerminal and comparable market-data aggregators are not production data dependencies, fallbacks or ranking authorities.

The old aggregator collection jobs are disabled. Historical aggregator observations are retained internally, but legacy Supabase views still expose some of those records publicly until migration 20261209011000 is applied. Do not promote this release or treat the historical records as native IndependentChain data before that access-control migration is applied and verified.

### Release status

PR #6 is still a draft. Production promotion is not authorized.

Known release blockers and the current engineering evidence are tracked in the IndependentChain data-engine and release audit at docs/independentchain-free-data-engine.md. In particular:
- Legacy public aggregator views need their anonymous access revoked.
- Supabase's live migration ledger must be reconciled with the migration files in this repository before bulk migration operations.
- Corrective migrations 20261209010600, 20261209010800, 20261209010900, 20261209011000 and 20261209011100 are committed but not applied.
- A 24-hour collector reliability window and browser-level runtime verification remain incomplete.

### Server environment

- SUPABASE_URL
- SUPABASE_ANON_KEY — public key used only with RLS-scoped views and the bounded read-only Solana history RPC.
- SOLANA_RPC_URL — optional override.
- GOPLUS_ACCESS_TOKEN — optional server-side token-security provider credential.

The Vercel application does not require a Supabase service-role key. Do not add a service-role key to browser or Vercel client-side environments.

## ChainPilot

AI-assisted Web3 engineering and security workspace.

Current portable implementation:
- Existing project-architecture UI with a server-side OpenAI-compatible endpoint. It requires OPENAI_API_KEY; no model request is made until configured and invoked.
- Read-only RPC monitor for Ethereum, Arbitrum One, Optimism, BNB Chain, Base and Solana.
- Local Solidity pattern scanner for selected risky constructs. This is a heuristic aid, not Slither, formal verification or a professional audit.
- Local-browser sandbox credit ledger. Credits are simulated, non-transferable and not redeemable; no payment is processed.

Server environment:
- OPENAI_API_KEY
- OPENAI_MODEL (defaults to gpt-4.1-mini)
- OPENAI_BASE_URL (optional OpenAI-compatible endpoint override)
- SOLANA_RPC_URL (optional override)

## Development

Each application is independently buildable from its own directory. Use the committed lockfiles:

```bash
cd apps/independentchain
npm ci
npm test
npm run build
npm run typecheck
```

```bash
cd apps/chainpilot
npm ci
npm run build
npm run typecheck
```

GitHub Actions validates pull requests and pushes to main. IndependentChain CI runs dependency audit, pinned ESLint, Node tests, production build and TypeScript validation. ChainPilot CI runs dependency audit, production build and TypeScript validation.

## Deployment and security

- IndependentChain is connected to the Vercel project; the configured production domain is https://independentchain-beta.vercel.app/.
- A READY preview exists for an earlier commit, but recent preview builds have been rate-limited. Do not treat that older preview as verification of the current branch.
- Do not merge or promote production until the release blockers in the audit document are closed.
- Do not commit secrets, API keys, private keys or service-role credentials.
- Do not weaken preview protection or perform destructive/funds-moving tests against production contracts.
- Do not describe an untested feature as operational or an automated scan as a professional audit.
