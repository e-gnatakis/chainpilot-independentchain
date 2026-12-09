-- Cover foreign keys used by ingestion and provenance joins.
create index if not exists dex_pools_source_id_idx
  on ic.dex_pools(source_id);
create index if not exists dex_pool_observations_source_id_idx
  on ic.dex_pool_observations(source_id);
create index if not exists market_overview_observations_source_id_idx
  on ic.market_overview_observations(source_id);
