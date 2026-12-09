-- Batch complete Raydium pool/vault triplets under the Solana RPC 100-account limit.
-- Each pool and its two vaults share one finalized context slot; separate batches
-- may have different slots, which are recorded on each observation.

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
  spl_token_program constant text := 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
  vault_authority constant text := 'GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL';
  source_id uuid; run_id uuid; started timestamptz := clock_timestamp();
  discovery jsonb; snapshot jsonb; accounts jsonb; values_json jsonb; batch_addresses jsonb;
  account_json jsonb; record_json jsonb; records jsonb := '[]'::jsonb; addresses jsonb := '[]'::jsonb;
  pool_data bytea; vault0_data bytea; vault1_data bytea;
  pool_address text; vault0 text; vault1 text; pool_id uuid;
  discovery_slot bigint; snapshot_slot bigint; batch_snapshot_slot bigint; space_bytes integer;
  decimals0 integer; decimals1 integer; status_byte integer; open_time numeric; authority_bump integer;
  amount0 numeric; amount1 numeric; fee0 numeric; fee1 numeric; net0 numeric; net1 numeric; price numeric;
  token_program0 text; token_program1 text;
  seen integer := 0; written integer := 0; batch_start integer; batch_size integer; batch_total integer; batch_number integer := 0; local_idx integer; global_idx integer; error_text text;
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
      batch_total := ceil(seen::numeric / 33)::integer;
      snapshot_slot := discovery_slot;

      -- Each batch contains complete pool/vault triplets (3 accounts per pool),
      -- capped at 99 accounts to remain below Solana's 100-account RPC limit.
      -- Every pool and its two vaults are read in the same finalized RPC context.
      for batch_start in 0..seen-1 by 33 loop
        batch_size := least(33, seen - batch_start);
        batch_number := batch_number + 1;

        select jsonb_agg(addresses -> g.i order by g.i)
          into batch_addresses
          from generate_series(batch_start * 3, (batch_start + batch_size) * 3 - 1) as g(i);

        snapshot := ic.rpc_json(
          'https://api.mainnet-beta.solana.com',
          'getMultipleAccounts',
          jsonb_build_array(
            batch_addresses,
            jsonb_build_object('encoding','base64','commitment','finalized','minContextSlot',discovery_slot)
          )
        );
        batch_snapshot_slot := (snapshot->'context'->>'slot')::bigint;
        snapshot_slot := greatest(snapshot_slot, batch_snapshot_slot);
        values_json := snapshot->'value';

        if jsonb_typeof(values_json)<>'array' or jsonb_array_length(values_json)<>batch_size*3 then
          raise exception 'Unexpected Raydium pool/vault snapshot account count in batch %', batch_number;
        end if;

        for local_idx in 0..batch_size-1 loop
          global_idx := batch_start + local_idx;
          record_json := records->global_idx;

          if values_json->(local_idx*3) is null or values_json->(local_idx*3)='null'::jsonb
            or values_json->(local_idx*3+1) is null or values_json->(local_idx*3+1)='null'::jsonb
            or values_json->(local_idx*3+2) is null or values_json->(local_idx*3+2)='null'::jsonb then
            raise exception 'Pool or vault account disappeared during snapshot batch %', batch_number;
          end if;

          pool_data:=decode(values_json->(local_idx*3)->'data'->>0,'base64');
          vault0_data:=decode(values_json->(local_idx*3+1)->'data'->>0,'base64');
          vault1_data:=decode(values_json->(local_idx*3+2)->'data'->>0,'base64');
          if values_json->(local_idx*3)->>'owner'<>program_id or octet_length(pool_data)<>637
            or encode(substring(pool_data from 1 for 8),'hex')<>'f7ede3f5d7c3de46' then
            raise exception 'Pool snapshot owner, size or discriminator validation failed';
          end if;
          if octet_length(vault0_data)<165 or octet_length(vault1_data)<165 then raise exception 'Vault account too short'; end if;
          token_program0:=ic.base58_encode(substring(pool_data from 233 for 32));
          token_program1:=ic.base58_encode(substring(pool_data from 265 for 32));
          if token_program0<>spl_token_program or token_program1<>spl_token_program
            or values_json->(local_idx*3+1)->>'owner'<>token_program0
            or values_json->(local_idx*3+2)->>'owner'<>token_program1 then
            raise exception 'Vault token-program owner mismatch';
          end if;
          if ic.base58_encode(substring(pool_data from 169 for 32))<>wsol
            or ic.base58_encode(substring(pool_data from 201 for 32))<>usdc
            or ic.base58_encode(substring(vault0_data from 1 for 32))<>wsol
            or ic.base58_encode(substring(vault1_data from 1 for 32))<>usdc then
            raise exception 'Pool/vault mint validation failed';
          end if;

          -- Raydium CP-Swap derives one global vault authority from
          -- AUTH_SEED='vault_and_lp_mint_auth_seed' and the mainnet program ID.
          authority_bump:=get_byte(pool_data,328);
          if authority_bump<>253
            or ic.base58_encode(substring(vault0_data from 33 for 32))<>vault_authority
            or ic.base58_encode(substring(vault1_data from 33 for 32))<>vault_authority then
            raise exception 'Raydium vault authority PDA or bump mismatch';
          end if;
          if get_byte(vault0_data,108)<>1 or get_byte(vault1_data,108)<>1 then
            raise exception 'Raydium vault token account is not initialized and unfrozen';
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
            'pool_status_raw',status_byte,'token_program_a',token_program0,'token_program_b',token_program1,
            'vault_authority',vault_authority,'vault_authority_bump',authority_bump,
            'vault0_account_state',get_byte(vault0_data,108),'vault1_account_state',get_byte(vault1_data,108))
          where id=(record_json->>'pool_id')::uuid;

          insert into ic.dex_pool_observations(pool_id,source_id,network,observed_at,slot,
            sqrt_price_x64,active_liquidity,current_tick,price_token_b_per_a,raw_account_data_base64,
            reserve_token_a_raw,reserve_token_b_raw,swap_enabled,pool_open_at,metadata)
          values((record_json->>'pool_id')::uuid,source_id,'solana-mainnet-beta',clock_timestamp(),batch_snapshot_slot,
            null,null,null,price,values_json->(local_idx*3)->'data'->>0,net0,net1,(status_byte&4)=0,
            case when open_time>0 then to_timestamp(open_time) else null end,
            jsonb_build_object('commitment','finalized','rpc_method','getMultipleAccounts',
              'discovery_slot',discovery_slot,'snapshot_slot',batch_snapshot_slot,
              'snapshot_batch_index',batch_number,'snapshot_batch_pool_count',batch_size,
              'price_method','net_vault_reserve_ratio_excluding_accrued_fees',
              'price_quote','USDC per SOL','reserve_unit','raw token base units','not_market_wide_price',true,
              'vault_authority',vault_authority,'vault_authority_bump',authority_bump,
              'vault0_account_state',get_byte(vault0_data,108),'vault1_account_state',get_byte(vault1_data,108)))
          on conflict(pool_id,slot) do nothing;
          if found then written:=written+1; end if;
        end loop;
      end loop;
    else
      snapshot_slot:=discovery_slot;
      batch_total := 0;
    end if;

    update ic.ingestion_runs set status='succeeded',finished_at=clock_timestamp(),
      records_seen=seen,records_written=written,
      metadata=jsonb_build_object('collector','raydium_cpmm_sol_usdc_v1','commitment','finalized',
        'discovery_slot',discovery_slot,'maximum_batch_snapshot_slot',snapshot_slot,
        'snapshot_batch_count',batch_total,'snapshot_batch_pool_limit',33,'pool_count',seen,
        'new_observations',written,'pair','WSOL/USDC')
    where id=run_id;
    return jsonb_build_object('status','succeeded','collector','raydium_cpmm_sol_usdc_v1',
      'network','solana-mainnet-beta','discovery_slot',discovery_slot,'maximum_batch_snapshot_slot',snapshot_slot,
      'snapshot_batches',batch_total,'snapshot_batch_pool_limit',33,
      'snapshot_consistency','pool and both vaults share a finalized per-batch context slot',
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

revoke all on function ic.collect_raydium_cpmm_sol_usdc_pools() from public, anon, authenticated;
grant execute on function ic.collect_raydium_cpmm_sol_usdc_pools() to postgres;
