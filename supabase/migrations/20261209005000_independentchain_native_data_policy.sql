-- IndependentChain native-data policy.
-- Disable third-party market/TVL aggregator collection while preserving historical rows.
do $$
declare
  v_job record;
begin
  for v_job in
    select jobid
    from cron.job
    where jobname in (
      'chainpilot-coingecko-global',
      'chainpilot-coinpaprika-top-markets',
      'chainpilot-protocol-catalogue'
    )
  loop
    perform cron.alter_job(v_job.jobid, active := false);
  end loop;
end
$$;

-- Keep the existing EVM telemetry collector, but remove its DeFiLlama TVL request.
create or replace function ic.collect_multichain_observations()
returns jsonb
language plpgsql
security definer
set search_path to 'ic', 'extensions', 'pg_catalog', 'pg_temp'
as $function$
declare
  v_source record;
  v_run_id uuid;
  v_started timestamptz;
  v_observed timestamptz;
  v_url text;
  v_chain numeric;
  v_block numeric;
  v_gas numeric;
  v_block_time numeric;
  v_chain_hex text;
  v_block_hex text;
  v_gas_hex text;
  v_block_json jsonb;
  v_written integer := 0;
  v_failed integer := 0;
  v_results jsonb := '[]'::jsonb;
begin
  for v_source in
    select id, network, endpoint_host
    from ic.data_sources
    where source_key in (
      'ethereum_publicnode_rpc', 'base_publicnode_rpc', 'arbitrum_publicnode_rpc',
      'optimism_publicnode_rpc', 'polygon_publicnode_rpc', 'bnb_publicnode_rpc'
    )
    order by network
  loop
    v_started := clock_timestamp();
    insert into ic.ingestion_runs(source_id, network, status, started_at, records_seen, records_written, metadata)
    values (v_source.id, v_source.network, 'running', v_started, 0, 0,
      jsonb_build_object('collector', 'chainpilot_multichain_native_rpc_v2'))
    returning id into v_run_id;
    begin
      v_url := 'https://' || v_source.endpoint_host;
      v_chain_hex := ic.rpc_json(v_url, 'eth_chainId', '[]'::jsonb)#>>'{}';
      v_block_hex := ic.rpc_json(v_url, 'eth_blockNumber', '[]'::jsonb)#>>'{}';
      v_gas_hex := ic.rpc_json(v_url, 'eth_gasPrice', '[]'::jsonb)#>>'{}';
      v_chain := ic.hex_to_numeric(v_chain_hex);
      v_block := ic.hex_to_numeric(v_block_hex);
      v_gas := ic.hex_to_numeric(v_gas_hex);
      v_block_json := ic.rpc_json(v_url, 'eth_getBlockByNumber', jsonb_build_array(v_block_hex, false));
      v_block_time := ic.hex_to_numeric(v_block_json->>'timestamp');
      v_observed := clock_timestamp();

      insert into ic.chain_observations(
        source_id, network, chain_id, observed_at, block_number, block_timestamp,
        gas_price_wei, gas_price_gwei, rpc_latency_ms, health_status, raw_response
      ) values (
        v_source.id, v_source.network, v_chain::bigint, v_observed, v_block::bigint,
        to_timestamp(v_block_time), v_gas, v_gas/1000000000,
        greatest(0, least(2147483647, round(extract(epoch from (v_observed-v_started))*1000)::integer)),
        'healthy',
        jsonb_build_object('provider', 'PublicNode', 'methods',
          jsonb_build_array('eth_chainId','eth_blockNumber','eth_gasPrice','eth_getBlockByNumber'),
          'http_status', 200)
      );
      update ic.ingestion_runs
      set status='succeeded', finished_at=clock_timestamp(), records_seen=1, records_written=1,
          metadata=jsonb_build_object('chain_id',v_chain,'block_number',v_block)
      where id=v_run_id;
      v_written := v_written + 1;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'network',v_source.network,'status','succeeded','block_number',v_block));
    exception when others then
      update ic.ingestion_runs
      set status='failed', finished_at=clock_timestamp(), error_code='RPC_INGESTION_ERROR',
          error_message=left(sqlerrm,500)
      where id=v_run_id;
      v_failed := v_failed + 1;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'network',v_source.network,'status','failed','error',left(sqlerrm,250)));
    end;
  end loop;

  return jsonb_build_object(
    'collector','chainpilot_multichain_native_rpc_v2',
    'observed_at',clock_timestamp(),
    'evm_networks_written',v_written,
    'failed_sources',v_failed,
    'results',v_results
  );
end;
$function$;

update ic.data_sources
set is_primary = false,
    notes = concat_ws(' ', nullif(notes,''), 'Disabled as a production dependency under the IndependentChain native-data policy; retained for historical provenance only.')
where source_key in (
  'coingecko_coin_markets',
  'coingecko_global',
  'coinpaprika_tickers',
  'defillama_chain_tvl',
  'defillama_protocols'
);
