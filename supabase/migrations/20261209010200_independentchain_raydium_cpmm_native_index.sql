-- IndependentChain native Raydium CPMM WSOL/USDC index.
-- Raydium CPMM source repository is Apache-2.0. All observations are collected
-- directly from public Solana RPC; no market-data aggregator or paid provider is used.

create table if not exists ic.dex_pools (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references ic.data_sources(id),
  network text not null,
  dex text not null,
  program_id text not null,
  pool_address text not null,
  token_a_mint text not null,
  token_b_mint text not null,
  token_a_symbol text not null,
  token_b_symbol text not null,
  token_a_decimals smallint not null,
  token_b_decimals smallint not null,
  pool_data_size integer not null,
  tick_spacing integer,
  fee_rate_raw integer,
  token_a_vault text,
  token_b_vault text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  is_active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  unique (network, dex, pool_address)
);

create table if not exists ic.dex_pool_observations (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references ic.dex_pools(id),
  source_id uuid not null references ic.data_sources(id),
  network text not null,
  observed_at timestamptz not null default now(),
  slot bigint not null check (slot >= 0),
  sqrt_price_x64 numeric,
  active_liquidity numeric,
  current_tick integer,
  price_token_b_per_a numeric not null check (price_token_b_per_a > 0),
  raw_account_data_base64 text not null,
  reserve_token_a_raw numeric,
  reserve_token_b_raw numeric,
  swap_enabled boolean,
  pool_open_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  unique (pool_id, slot)
);

alter table ic.dex_pools add column if not exists token_a_vault text;
alter table ic.dex_pools add column if not exists token_b_vault text;
alter table ic.dex_pool_observations alter column sqrt_price_x64 drop not null;
alter table ic.dex_pool_observations alter column active_liquidity drop not null;
alter table ic.dex_pool_observations alter column current_tick drop not null;
alter table ic.dex_pool_observations add column if not exists reserve_token_a_raw numeric;
alter table ic.dex_pool_observations add column if not exists reserve_token_b_raw numeric;
alter table ic.dex_pool_observations add column if not exists swap_enabled boolean;
alter table ic.dex_pool_observations add column if not exists pool_open_at timestamptz;

create index if not exists dex_pools_pair_idx on ic.dex_pools(network, token_a_mint, token_b_mint);
create index if not exists dex_pool_observations_recent_idx on ic.dex_pool_observations(network, observed_at desc);
create index if not exists dex_pool_observations_pool_recent_idx on ic.dex_pool_observations(pool_id, observed_at desc);
alter table ic.dex_pools enable row level security;
alter table ic.dex_pool_observations enable row level security;

create or replace function ic.read_le_unsigned(p_data bytea, p_offset integer, p_length integer)
returns numeric
language plpgsql immutable strict
set search_path to 'pg_catalog', 'pg_temp'
as $$
declare v numeric := 0; i integer;
begin
  if p_offset < 0 or p_length < 1 or p_length > 16 or octet_length(p_data) < p_offset + p_length then
    raise exception 'Invalid little-endian byte range';
  end if;
  for i in 0..p_length-1 loop v := v + get_byte(p_data,p_offset+i) * power(256::numeric,i); end loop;
  return v;
end;
$$;

create or replace function ic.base58_encode(p_data bytea)
returns text
language plpgsql immutable strict
set search_path to 'pg_catalog', 'pg_temp'
as $$
declare
  alphabet constant text := '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  work bytea := p_data; zeroes integer := 0; i integer; carry integer; value integer;
  digit integer; nonzero boolean; result text := '';
begin
  if octet_length(work)=0 then return ''; end if;
  while zeroes < octet_length(work) and get_byte(work,zeroes)=0 loop zeroes:=zeroes+1; end loop;
  loop
    carry:=0; nonzero:=false;
    for i in 0..octet_length(work)-1 loop
      value:=carry*256+get_byte(work,i); digit:=value/58; carry:=value%58;
      work:=set_byte(work,i,digit); if digit<>0 then nonzero:=true; end if;
    end loop;
    result:=substr(alphabet,carry+1,1)||result;
    exit when not nonzero;
  end loop;
  if result<>'' and right(result,1)='1' and zeroes>0 then result:=rtrim(result,'1'); end if;
  return repeat('1',zeroes)||result;
end;
$$;

create or replace function ic.collect_raydium_cpmm_sol_usdc_pools()
returns jsonb
language plpgsql security invoker
set search_path to 'ic', 'extensions', 'pg_catalog', 'pg_temp'
as $$
declare
  program_id constant text := 'CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C';
  discriminator constant text := 'iUE1qg7KXeV';
  wsol constant text := 'So11111111111111111111111111111111111111112';
  usdc constant text := 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  source_id uuid; run_id uuid; started timestamptz := clock_timestamp();
  discovery jsonb; snapshot jsonb; accounts jsonb; values_json jsonb;
  account_json jsonb; record_json jsonb; records jsonb := '[]'::jsonb; addresses jsonb := '[]'::jsonb;
  pool_data bytea; vault0_data bytea; vault1_data bytea;
  pool_address text; vault0 text; vault1 text; pool_id uuid;
  discovery_slot bigint; snapshot_slot bigint; space_bytes integer;
  decimals0 integer; decimals1 integer; status_byte integer; open_time numeric;
  amount0 numeric; amount1 numeric; fee0 numeric; fee1 numeric; net0 numeric; net1 numeric; price numeric;
  token_program0 text; token_program1 text;
  seen integer := 0; written integer := 0; idx integer := 0; error_text text;
begin
  if not pg_try_advisory_xact_lock(hashtext('independentchain-raydium-cpmm-sol-usdc')::bigint) then
    return jsonb_build_object('status','already_running','collector','raydium_cpmm_sol_usdc_v1');
  end if;

  insert into ic.data_sources(source_key,source_name,source_type,network,endpoint_host,documentation_url,is_primary,notes)
  values ('raydium_cpmm_sol_usdc_rpc','Raydium CPMM SOL/USDC on-chain pool state','solana_rpc',
    'solana-mainnet-beta','api.mainnet-beta.solana.com','https://github.com/raydium-io/raydium-cp-swap',true,
    'Direct public Solana RPC pool and vault observations; Apache-2.0 source reference; no market-data aggregator.')
  on conflict(source_key) do update set is_primary=true, endpoint_host=excluded.endpoint_host,
    documentation_url=excluded.documentation_url
  returning id into source_id;

  insert into ic.ingestion_runs(source_id,network,status,started_at,records_seen,records_written,metadata)
  values(source_id,'solana-mainnet-beta','running',started,0,0,
    jsonb_build_object('collector','raydium_cpmm_sol_usdc_v1','commitment','finalized'))
  returning id into run_id;

  begin
    discovery := ic.rpc_json('https://api.mainnet-beta.solana.com','getProgramAccounts',
      jsonb_build_array(program_id,jsonb_build_object(
        'commitment','finalized','encoding','base64','withContext',true,
        'filters',jsonb_build_array(
          jsonb_build_object('memcmp',jsonb_build_object('offset',0,'bytes',discriminator)),
          jsonb_build_object('memcmp',jsonb_build_object('offset',168,'bytes',wsol)),
          jsonb_build_object('memcmp',jsonb_build_object('offset',200,'bytes',usdc))
        ),
        'dataSlice',jsonb_build_object('offset',0,'length',413)
      )));
    discovery_slot := (discovery->'context'->>'slot')::bigint;
    accounts := discovery->'value';
    if jsonb_typeof(accounts)<>'array' then raise exception 'getProgramAccounts returned a non-array value'; end if;

    for account_json in select value from jsonb_array_elements(accounts) loop
      seen := seen+1;
      if account_json->'account'->>'owner'<>program_id then raise exception 'Raydium pool owner mismatch'; end if;
      space_bytes := (account_json->'account'->>'space')::integer;
      if space_bytes<>637 then raise exception 'Unexpected PoolState size: %',space_bytes; end if;
      pool_data := decode(account_json->'account'->'data'->>0,'base64');
      if octet_length(pool_data)<>413 or encode(substring(pool_data from 1 for 8),'hex')<>'f7ede3f5d7c3de46' then
        raise exception 'Raydium PoolState discriminator or discovery slice mismatch';
      end if;
      if ic.base58_encode(substring(pool_data from 169 for 32))<>wsol
         or ic.base58_encode(substring(pool_data from 201 for 32))<>usdc then
        raise exception 'Raydium pool mint mismatch';
      end if;
      pool_address:=account_json->>'pubkey';
      vault0:=ic.base58_encode(substring(pool_data from 73 for 32));
      vault1:=ic.base58_encode(substring(pool_data from 105 for 32));
      decimals0:=get_byte(pool_data,331); decimals1:=get_byte(pool_data,332);
      if decimals0<>9 or decimals1<>6 then raise exception 'Unexpected SOL/USDC decimals: %/%',decimals0,decimals1; end if;

      insert into ic.dex_pools(source_id,network,dex,program_id,pool_address,token_a_mint,token_b_mint,
        token_a_vault,token_b_vault,token_a_symbol,token_b_symbol,token_a_decimals,token_b_decimals,
        pool_data_size,last_seen_at,metadata)
      values(source_id,'solana-mainnet-beta','raydium_cpmm',program_id,pool_address,wsol,usdc,
        vault0,vault1,'SOL','USDC',9,6,space_bytes,clock_timestamp(),
        jsonb_build_object('pool_account_layout','PoolState/637','source_license','Apache-2.0','discovery_slot',discovery_slot))
      on conflict(network,dex,pool_address) do update set last_seen_at=excluded.last_seen_at,
        token_a_vault=excluded.token_a_vault,token_b_vault=excluded.token_b_vault,
        metadata=ic.dex_pools.metadata||excluded.metadata
      returning id into pool_id;

      records:=records||jsonb_build_array(jsonb_build_object('pool_id',pool_id,'pool_address',pool_address));
      addresses:=addresses||jsonb_build_array(pool_address,vault0,vault1);
    end loop;

    if seen>0 then
      snapshot:=ic.rpc_json('https://api.mainnet-beta.solana.com','getMultipleAccounts',
        jsonb_build_array(addresses,jsonb_build_object('encoding','base64','commitment','finalized','minContextSlot',discovery_slot)));
      snapshot_slot:=(snapshot->'context'->>'slot')::bigint;
      values_json:=snapshot->'value';
      if jsonb_typeof(values_json)<>'array' or jsonb_array_length(values_json)<>seen*3 then
        raise exception 'Unexpected Raydium pool/vault snapshot account count';
      end if;

      for record_json in select value from jsonb_array_elements(records) loop
        if values_json->(idx*3) is null or values_json->(idx*3)='null'::jsonb
          or values_json->(idx*3+1) is null or values_json->(idx*3+1)='null'::jsonb
          or values_json->(idx*3+2) is null or values_json->(idx*3+2)='null'::jsonb then
          raise exception 'Pool or vault account disappeared during snapshot';
        end if;
        pool_data:=decode(values_json->(idx*3)->'data'->>0,'base64');
        vault0_data:=decode(values_json->(idx*3+1)->'data'->>0,'base64');
        vault1_data:=decode(values_json->(idx*3+2)->'data'->>0,'base64');
        if values_json->(idx*3)->>'owner'<>program_id or octet_length(pool_data)<>637
          or encode(substring(pool_data from 1 for 8),'hex')<>'f7ede3f5d7c3de46' then
          raise exception 'Pool snapshot owner, size or discriminator validation failed';
        end if;
        if octet_length(vault0_data)<165 or octet_length(vault1_data)<165 then raise exception 'Vault account too short'; end if;
        token_program0:=ic.base58_encode(substring(pool_data from 233 for 32));
        token_program1:=ic.base58_encode(substring(pool_data from 265 for 32));
        if values_json->(idx*3+1)->>'owner'<>token_program0 or values_json->(idx*3+2)->>'owner'<>token_program1 then
          raise exception 'Vault token-program owner mismatch';
        end if;
        if ic.base58_encode(substring(pool_data from 169 for 32))<>wsol
          or ic.base58_encode(substring(pool_data from 201 for 32))<>usdc
          or ic.base58_encode(substring(vault0_data from 1 for 32))<>wsol
          or ic.base58_encode(substring(vault1_data from 1 for 32))<>usdc then
          raise exception 'Pool/vault mint validation failed';
        end if;

        amount0:=ic.read_le_unsigned(vault0_data,64,8);
        amount1:=ic.read_le_unsigned(vault1_data,64,8);
        fee0:=ic.read_le_unsigned(pool_data,341,8)+ic.read_le_unsigned(pool_data,357,8)+ic.read_le_unsigned(pool_data,397,8);
        fee1:=ic.read_le_unsigned(pool_data,349,8)+ic.read_le_unsigned(pool_data,365,8)+ic.read_le_unsigned(pool_data,405,8);
        if amount0<fee0 or amount1<fee1 then raise exception 'Accrued fees exceed vault balances'; end if;
        net0:=amount0-fee0; net1:=amount1-fee1;
        if net0<=0 or net1<=0 then raise exception 'Zero net pool reserves'; end if;
        price:=(net1*1000)/net0;
        status_byte:=get_byte(pool_data,329);
        open_time:=ic.read_le_unsigned(pool_data,373,8);

        update ic.dex_pools set metadata=metadata||jsonb_build_object(
          'amm_config',ic.base58_encode(substring(pool_data from 9 for 32)),
          'pool_status_raw',status_byte,'token_program_a',token_program0,'token_program_b',token_program1)
        where id=(record_json->>'pool_id')::uuid;

        insert into ic.dex_pool_observations(pool_id,source_id,network,observed_at,slot,
          sqrt_price_x64,active_liquidity,current_tick,price_token_b_per_a,raw_account_data_base64,
          reserve_token_a_raw,reserve_token_b_raw,swap_enabled,pool_open_at,metadata)
        values((record_json->>'pool_id')::uuid,source_id,'solana-mainnet-beta',clock_timestamp(),snapshot_slot,
          null,null,null,price,values_json->(idx*3)->'data'->>0,net0,net1,(status_byte&4)=0,
          case when open_time>0 then to_timestamp(open_time) else null end,
          jsonb_build_object('commitment','finalized','rpc_method','getMultipleAccounts',
            'discovery_slot',discovery_slot,'price_method','net_vault_reserve_ratio_excluding_accrued_fees',
            'price_quote','USDC per SOL','reserve_unit','raw token base units','not_market_wide_price',true))
        on conflict(pool_id,slot) do nothing;
        if found then written:=written+1; end if;
        idx:=idx+1;
      end loop;
    else
      snapshot_slot:=discovery_slot;
    end if;

    update ic.ingestion_runs set status='succeeded',finished_at=clock_timestamp(),
      records_seen=seen,records_written=written,
      metadata=jsonb_build_object('collector','raydium_cpmm_sol_usdc_v1','commitment','finalized',
        'discovery_slot',discovery_slot,'snapshot_slot',snapshot_slot,'pool_count',seen,
        'new_observations',written,'pair','WSOL/USDC')
    where id=run_id;
    return jsonb_build_object('status','succeeded','collector','raydium_cpmm_sol_usdc_v1',
      'network','solana-mainnet-beta','discovery_slot',discovery_slot,'snapshot_slot',snapshot_slot,
      'pools_seen',seen,'new_observations',written);
  exception when others then
    error_text:=left(sqlerrm,500);
    update ic.ingestion_runs set status='failed',finished_at=clock_timestamp(),
      error_code='RAYDIUM_CPMM_INGESTION_ERROR',error_message=error_text,
      metadata=jsonb_build_object('collector','raydium_cpmm_sol_usdc_v1')
    where id=run_id;
    return jsonb_build_object('status','failed','collector','raydium_cpmm_sol_usdc_v1','error',error_text);
  end;
exception when others then
  return jsonb_build_object('status','failed','collector','raydium_cpmm_sol_usdc_v1','error',left(sqlerrm,500));
end;
$$;

drop function if exists ic.collect_orca_sol_usdc_pools();
drop function if exists ic.read_le_signed(bytea,integer,integer);
update ic.data_sources set is_primary=false,
  notes=concat_ws(' ',nullif(notes,''),'Orca collector paused and removed pending legal review; prior observations retained internally.')
where source_key='orca_whirlpools_sol_usdc_rpc';

revoke all on function ic.read_le_unsigned(bytea,integer,integer) from public,anon,authenticated;
revoke all on function ic.base58_encode(bytea) from public,anon,authenticated;
revoke all on function ic.collect_raydium_cpmm_sol_usdc_pools() from public,anon,authenticated;
grant execute on function ic.read_le_unsigned(bytea,integer,integer) to postgres;
grant execute on function ic.base58_encode(bytea) to postgres;
grant execute on function ic.collect_raydium_cpmm_sol_usdc_pools() to postgres;

do $$
declare job_id bigint;
begin
  select jobid into job_id from cron.job where jobname='independentchain-orca-sol-usdc-pools';
  if job_id is not null then perform cron.alter_job(job_id,active:=false); end if;
  select jobid into job_id from cron.job where jobname='independentchain-raydium-cpmm-sol-usdc';
  if job_id is null then
    perform cron.schedule('independentchain-raydium-cpmm-sol-usdc','*/15 * * * *','select ic.collect_raydium_cpmm_sol_usdc_pools();');
  else
    perform cron.alter_job(job_id,active:=true);
  end if;
end $$;

drop policy if exists public_read_raydium_sol_usdc_pools on ic.dex_pools;
create policy public_read_raydium_sol_usdc_pools on ic.dex_pools for select to anon,authenticated
using(network='solana-mainnet-beta' and dex='raydium_cpmm'
  and token_a_mint='So11111111111111111111111111111111111111112'
  and token_b_mint='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');

drop policy if exists public_read_raydium_sol_usdc_observations on ic.dex_pool_observations;
create policy public_read_raydium_sol_usdc_observations on ic.dex_pool_observations for select to anon,authenticated
using(network='solana-mainnet-beta' and exists(
  select 1 from ic.dex_pools p where p.id=pool_id and p.network='solana-mainnet-beta'
    and p.dex='raydium_cpmm'
    and p.token_a_mint='So11111111111111111111111111111111111111112'
    and p.token_b_mint='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'));

grant usage on schema ic to anon,authenticated;
grant select on ic.dex_pools,ic.dex_pool_observations to anon,authenticated;

create or replace view public.independentchain_raydium_sol_usdc_pool_index
with(security_invoker=true) as
select p.pool_address,p.network,p.dex,p.token_a_mint,p.token_b_mint,p.token_a_symbol,p.token_b_symbol,
  p.token_a_decimals,p.token_b_decimals,p.token_a_vault,p.token_b_vault,o.slot,o.observed_at,
  o.price_token_b_per_a as spot_price_usdc_per_sol,
  o.reserve_token_a_raw/1000000000::numeric as reserve_sol,
  o.reserve_token_b_raw/1000000::numeric as reserve_usdc,o.swap_enabled,o.pool_open_at,o.metadata
from ic.dex_pools p
join lateral(select x.* from ic.dex_pool_observations x where x.pool_id=p.id order by x.slot desc limit 1)o on true
where p.network='solana-mainnet-beta' and p.dex='raydium_cpmm'
  and p.token_a_mint='So11111111111111111111111111111111111111112'
  and p.token_b_mint='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

grant select on public.independentchain_raydium_sol_usdc_pool_index to anon,authenticated;
comment on view public.independentchain_raydium_sol_usdc_pool_index is
  'Read-only latest Raydium CPMM WSOL/USDC pool observations from IndependentChain direct Solana RPC. Not a market-wide price, volume or TVL index.';
notify pgrst,'reload schema';
