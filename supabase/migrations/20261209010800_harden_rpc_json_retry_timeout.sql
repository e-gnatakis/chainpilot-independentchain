-- Bound HTTP RPC execution and retry transient upstream failures.
-- Keep the helper privileged: collector callers run as postgres only.

create or replace function ic.rpc_json(p_url text, p_method text, p_params jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'extensions', 'pg_catalog', 'pg_temp'
as $function$
declare
  v_response extensions.http_response;
  v_body jsonb;
  v_result jsonb;
  v_attempt integer := 0;
  v_max_attempts constant integer := 3;
  v_retry_after text;
  v_delay numeric;
  v_retry boolean;
begin
  begin
    if not extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '12000') then
      raise exception 'Unable to configure RPC request timeout';
    end if;
    if not extensions.http_set_curlopt('CURLOPT_CONNECTTIMEOUT_MS', '3000') then
      raise exception 'Unable to configure RPC connection timeout';
    end if;

    loop
      v_attempt := v_attempt + 1;
      v_retry := false;
      v_retry_after := null;

      begin
        v_response := extensions.http_post(
          p_url,
          jsonb_build_object('jsonrpc','2.0','id',1,'method',p_method,'params',p_params)::text,
          'application/json'
        );
      exception when others then
        if v_attempt >= v_max_attempts then
          raise;
        end if;
        v_retry := true;
      end;

      if v_retry then
        v_delay := least(power(2, v_attempt - 1), 4);
        perform pg_sleep((v_delay + random() * 0.25)::double precision);
        continue;
      end if;

      if v_response.status = 200 then
        v_body := v_response.content::jsonb;

        if v_body ? 'error' then
          if v_attempt < v_max_attempts
             and ((v_body->'error'->>'code') in ('-32005','429')
               or lower(coalesce(v_body->'error'->>'message','')) ~ '(rate|too many|429)') then
            v_delay := least(power(2, v_attempt - 1), 4);
            perform pg_sleep((v_delay + random() * 0.25)::double precision);
            continue;
          end if;
          raise exception 'RPC error for %: %', p_method, v_body->'error';
        end if;

        if not (v_body ? 'result') or v_body->'result' = 'null'::jsonb then
          raise exception 'RPC returned no result for %', p_method;
        end if;

        v_result := v_body->'result';
        exit;
      end if;

      if v_response.status in (408, 425, 429, 500, 502, 503, 504)
         and v_attempt < v_max_attempts then
        select h.value
          into v_retry_after
          from unnest(v_response.headers) as h
         where lower(h.field) = 'retry-after'
         limit 1;

        if coalesce(v_retry_after, '') ~ '^[0-9]+$' then
          v_delay := least(v_retry_after::numeric, 5);
        else
          v_delay := least(power(2, v_attempt - 1), 4);
        end if;

        perform pg_sleep((v_delay + random() * 0.25)::double precision);
        continue;
      end if;

      raise exception 'RPC HTTP status % for %', v_response.status, p_method;
    end loop;
  exception when others then
    perform extensions.http_reset_curlopt();
    raise;
  end;

  perform extensions.http_reset_curlopt();
  return v_result;
end;
$function$;

revoke all on function ic.rpc_json(text,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function ic.rpc_json(text,text,jsonb) to postgres;

do $$
begin
  if has_function_privilege('anon','ic.rpc_json(text,text,jsonb)','execute')
     or has_function_privilege('authenticated','ic.rpc_json(text,text,jsonb)','execute')
     or has_function_privilege('service_role','ic.rpc_json(text,text,jsonb)','execute') then
    raise exception 'RPC helper privilege regression: non-postgres role can execute';
  end if;
end;
$$;
