# ChainPilot + IndependentChain

Private migration workspace. AppDeploy remains the primary production home while this repository provides a temporary, portable development mirror.

Source baseline migrated from AppDeploy snapshots (2026-11-13). This is a faithful source snapshot, not yet a portable deployment: AppDeploy-specific SDK imports and API client calls still require adapter work and build validation.

No secrets, credentials, or service-role keys are stored here. IndependentChain must continue using the existing Supabase project and `ic` schema through server-side environment configuration only. No deployments are configured or triggered by this commit.
