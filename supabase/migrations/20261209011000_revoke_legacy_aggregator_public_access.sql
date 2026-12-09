-- Historical aggregator datasets are retained for internal provenance only.
-- They must not be readable through the public Supabase API or anonymous roles.
-- The native Raydium pool index remains publicly readable through its own
-- security-invoker view and narrowly scoped RLS policies.

begin;

revoke all privileges on table
  public.coin_market_observations,
  public.defi_tvl_observations,
  public.market_overview_observations,
  public.protocol_observations
from public, anon, authenticated;

revoke all privileges on table
  ic.coin_market_observations,
  ic.defi_tvl_observations,
  ic.market_overview_observations,
  ic.protocol_observations
from public, anon, authenticated;

drop policy if exists coin_market_public_read
  on ic.coin_market_observations;
drop policy if exists defi_tvl_public_read
  on ic.defi_tvl_observations;
drop policy if exists market_overview_public_read
  on ic.market_overview_observations;
drop policy if exists protocol_observations_public_read
  on ic.protocol_observations;

comment on view public.coin_market_observations is
  'Legacy aggregator observations retained for internal provenance only; public read access is disabled.';
comment on view public.defi_tvl_observations is
  'Legacy aggregator observations retained for internal provenance only; public read access is disabled.';
comment on view public.market_overview_observations is
  'Legacy aggregator observations retained for internal provenance only; public read access is disabled.';
comment on view public.protocol_observations is
  'Legacy aggregator observations retained for internal provenance only; public read access is disabled.';

do $$
begin
  if has_table_privilege('anon', 'public.coin_market_observations', 'SELECT')
     or has_table_privilege('authenticated', 'public.coin_market_observations', 'SELECT')
     or has_table_privilege('anon', 'ic.coin_market_observations', 'SELECT')
     or has_table_privilege('authenticated', 'ic.coin_market_observations', 'SELECT') then
    raise exception 'Legacy CoinGecko market observations remain publicly readable';
  end if;

  if has_table_privilege('anon', 'public.defi_tvl_observations', 'SELECT')
     or has_table_privilege('authenticated', 'public.defi_tvl_observations', 'SELECT')
     or has_table_privilege('anon', 'ic.defi_tvl_observations', 'SELECT')
     or has_table_privilege('authenticated', 'ic.defi_tvl_observations', 'SELECT') then
    raise exception 'Legacy DeFiLlama TVL observations remain publicly readable';
  end if;

  if has_table_privilege('anon', 'public.market_overview_observations', 'SELECT')
     or has_table_privilege('authenticated', 'public.market_overview_observations', 'SELECT')
     or has_table_privilege('anon', 'ic.market_overview_observations', 'SELECT')
     or has_table_privilege('authenticated', 'ic.market_overview_observations', 'SELECT') then
    raise exception 'Legacy aggregator market overview remains publicly readable';
  end if;

  if has_table_privilege('anon', 'public.protocol_observations', 'SELECT')
     or has_table_privilege('authenticated', 'public.protocol_observations', 'SELECT')
     or has_table_privilege('anon', 'ic.protocol_observations', 'SELECT')
     or has_table_privilege('authenticated', 'ic.protocol_observations', 'SELECT') then
    raise exception 'Legacy DeFiLlama protocol observations remain publicly readable';
  end if;
end;
$$;

commit;
