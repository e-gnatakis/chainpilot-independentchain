# ChainPilot + IndependentChain

Private development workspace for two separate Web3 products. AppDeploy remains the primary production home; this repository is the portable development mirror.

## IndependentChain

Evidence-first crypto and on-chain intelligence.

Current portable beta implementation:
- Live Solana network health, confirmed slot, epoch and bounded recent-performance sample.
- Stored Solana history and DeFi TVL observations through the existing Supabase `ic` schema (requires server-side Supabase configuration).
- Solana dApp program observations for a small curated registry.
- DeFiLlama public protocol directory with provider-reported TVL, chain coverage and 1d/7d changes.
- Token mint, wallet, address and transaction inspection through public Solana RPC.
- A dedicated scam-intelligence workspace that currently reports that a curated incident feed is not connected. It must not imply an empty feed means no scams exist.

Important metric caveats:
- Recent-performance sample TPS is not continuous real-time TPS.
- Vote accounts are not independent validator operators.
- Program-address signature counts are bounded samples, not protocol users or full transaction volume.
- DeFiLlama TVL is provider-reported, not proof of protocol safety or revenue.
- Scam allegations require attributable evidence, source links, timestamps and confidence labels.

Server environment:
- `SUPABASE_URL` (defaults to the existing project URL)
- `SUPABASE_SERVICE_ROLE_KEY` (server-side only; never expose to browser code)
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
