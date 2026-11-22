# IndependentChain Read-only Infrastructure Audit — 2026-11-22

## Supabase project status
- Project: `independentchain`
- Region: `eu-central-1`
- Status returned by Supabase: `ACTIVE_HEALTHY`
- PostgreSQL major version: 17
- This audit used read-only project metadata and a read-only query against `pg_stat_user_tables`. No schema/data changes were made.

## Main data table estimates
These are PostgreSQL statistics estimates (`n_live_tup`), not exact counts; table sizes include indexes/toast where reported by `pg_total_relation_size`.

| Schema | Table | Estimated rows | Total size |
|---|---|---:|---:|
| ic | protocol_observations | 21,800 | 23 MB |
| ic | coin_market_observations | 17,320 | 9,472 kB |
| ic | ingestion_runs | 8,612 | 2,704 kB |
| ic | defi_tvl_observations | 6,076 | 2,632 kB |
| ic | chain_observations | 5,193 | 2,464 kB |
| ic | rpc_observations | 2,280 | 2,192 kB |
| ic | network_snapshots | 1,023 | 864 kB |
| cron | job_run_details | 0 estimated live rows | 680 kB |
| ic | market_overview_observations | 433 | 192 kB |
| ic | data_sources | 12 | 48 kB |
| cron | job | 5 | 48 kB |

The primary telemetry tables currently occupy tens of megabytes, not hundreds. This is encouraging for a free-tier migration, but the exact Supabase database usage/quota still needs to be checked in the dashboard; table sizes alone do not equal billing/quota usage.

## Migration implications
- **Do not migrate or recreate the database now.** Retain this Supabase project.
- Back up before any schema or collector changes; verify that backup can be restored.
- Free-tier capacity is not yet a proven blocker from this read-only table-size check. Monitor growth and design retention/aggregation before hitting limits.
- Keep the Supabase service-role credential server-side only. Never put it in GitHub or frontend environment variables.
- The GitHub repository already contains a portable mirror with a broader feature surface than the inspected AppDeploy source snapshot. Reconcile source differences before treating either as a complete canonical snapshot.

## Next technical milestone
Run a reproducible baseline build/typecheck of `apps/independentchain`, then prototype a minimal Cloudflare Worker API adapter for one read-only endpoint. The adapter must not call Supabase persistence from a GET endpoint. Keep deployment preview-only until it passes.
