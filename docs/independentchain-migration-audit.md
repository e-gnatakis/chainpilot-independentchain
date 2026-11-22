# IndependentChain Migration Audit & Plan

## Decision
Migrate IndependentChain away from AppDeploy-managed deployment. Make the existing private GitHub repository the source of truth, keep the current Supabase database initially, and deploy the static frontend and API/collector infrastructure independently. Preferred target: Cloudflare Pages + Workers/Cron + existing Supabase. Do not cut over until a backup, build, API validation, and parallel comparison succeed.

## Audit completed (2026-11-22)

### Live AppDeploy source snapshot inspected
App ID: `independentchain-l87dla`
AppDeploy source snapshot version: `1794529855595`
Files present in AppDeploy source:
- backend/index.ts
- backend/realtime-subscribers.ts
- backend/realtime.ts
- cron.json
- next.config.ts
- package.json
- pages/_app.tsx
- pages/index.tsx
- postcss.config.js
- styles/global.css
- tailwind.config.js
- tests/tests.json
- tsconfig.json

The deployed/source snapshot uses Next.js 15 + React 19 and lucide-react. Its Next config has static export enabled, while backend routes and the hourly cron handler are provided by AppDeploy's SDK/runtime. The backend currently uses AppDeploy router/json/error/secrets abstractions, so it is not ready to run as a Cloudflare Worker without an adapter/refactor.

### Existing GitHub portable mirror
Repository: `e-gnatakis/chainpilot-independentchain` (private)
IndependentChain app path: `apps/independentchain/`
The repository already has a portable project layout and documentation, and includes a fuller feature surface than the AppDeploy source snapshot. Its UI includes an additional Scam Intelligence tab and additional backend endpoints such as ecosystem/TVL/token-security/scam research. The mirror is therefore not a byte-for-byte copy of the inspected AppDeploy snapshot; feature parity and source-of-truth must be reconciled deliberately. Do not overwrite the existing mirror with the AppDeploy snapshot without a diff review.

### Existing data and scheduled work
- Supabase project URL is referenced in source (database must remain intact).
- Supabase service-role key is read server-side by AppDeploy; migrate to a Worker secret/environment binding and never expose it in frontend code.
- Existing hourly sampler is configured for UTC cron `0 * * * *`.
- The sampler persists network observations through RPC `record_solana_network_snapshot`.
- Live `GET /api/solana/network` also calls `persistSnapshot`, creating a write-on-read defect. During migration, remove that write from the GET route; historical snapshots should only be written by the scheduled collector.
- `GET /api/solana/history` queries Supabase RPC `get_solana_network_history`.
- Backend endpoints use public Solana mainnet-beta RPC. Add environment-based RPC URL and timeout/retry/rate-limit handling in the new backend.

## Migration architecture (target)
1. **GitHub (private)** — source, review, issues, release tags, rollback history.
2. **Cloudflare Pages** — static Next.js export/frontend, initially deployed to a Pages preview URL.
3. **Cloudflare Worker** — API routes and scheduled ingestion, with `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SOLANA_RPC_URL` stored as server-side bindings/secrets.
4. **Cloudflare Cron Triggers** — scheduled ingestion, with logs and persistence failures made observable.
5. **Existing Supabase project** — retain historical observations and schema initially. Verify backup/recovery and storage limits before making any database changes.

Route strategy: keep the frontend static where practical and route `/api/*` to a Worker through Pages Functions/Worker routing. Choose the least complex supported routing configuration after a minimal proof-of-concept. Do not add a second database or duplicate historical data during initial migration.

## Non-negotiable migration safeguards
- Read-only database audit and verified backup before changes.
- No secrets in GitHub, browser bundles, logs, or committed `.env` files.
- No destructive schema changes or data deletion.
- No production cutover before frontend build, endpoint tests, data-parity checks, mobile/desktop QA, and a rollback plan.
- Keep AppDeploy live as fallback until the replacement has passed validation.
- Explicit provenance: source/provider, timestamp, collection method, sample window, coverage and limitations.
- Dashboard GET routes must not create observations.
- Collector persistence failure must be visible in logs/monitoring, not reported as a successful observation.
- Vote accounts must not be described as independent validator operators.
- Bounded signature samples must not be described as complete protocol activity/users/volume.

## Phases
### 0 — Inventory and recovery (in progress)
- Inspect AppDeploy snapshot and portable GitHub mirror.
- Identify feature drift, source files, backend dependencies, database objects, secrets, scheduled handlers.
- Export and verify database backup.
- Establish source-of-truth policy and migration manifest.

### 1 — Build and test baseline
- Run install, typecheck and production build on the existing mirror.
- Fix baseline errors before cloud deployment.
- Compare AppDeploy source and mirror and document intentional differences.

### 2 — Worker adapter
- Replace AppDeploy SDK router, JSON/error helpers and secret access with a standard Worker request handler and environment bindings.
- Preserve API contracts and status codes.
- Extract RPC, Supabase and telemetry logic into testable modules.
- Remove write side-effect from network GET route.

### 3 — Static frontend and routing
- Confirm static export compatibility.
- Deploy Pages preview.
- Configure API routing to Worker.
- Verify all tabs and endpoints.

### 4 — Scheduled collectors and data integrity
- Implement hourly collector with Cron Trigger.
- Add timeouts, retries with bounded backoff, logging, and explicit persistence results.
- Prevent duplicate snapshots/idempotency where possible.
- Validate source timestamps, sample duration and freshness.

### 5 — Validation and cutover
- Test all endpoints, invalid inputs, errors and rate limits.
- Compare outputs to the existing AppDeploy instance.
- Validate data reads and new observations in Supabase.
- Test mobile/desktop.
- Only then switch primary URL and retain fallback.

## Immediate next work
1. Review all existing GitHub mirror files and AppDeploy snapshot for feature parity.
2. Run baseline install/typecheck/build in a controlled environment.
3. Complete a read-only Supabase schema, size, retention and backup audit.
4. Implement the Worker adapter in a migration branch and prove one endpoint before porting the full API.
5. Deploy only to preview; do not cut over yet.
