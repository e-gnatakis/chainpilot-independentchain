-- Resolve PL/pgSQL name collisions between the pool_address/pool_id variables
-- and columns named pool_address/pool_id in INSERT conflict targets.
do $$
declare
  definition text;
begin
  select pg_get_functiondef('ic.collect_raydium_cpmm_sol_usdc_pools()'::regprocedure)
  into definition;
  if position('#variable_conflict use_column' in definition) = 0 then
    definition := replace(
      definition,
      'AS $function$' || E'\ndeclare',
      'AS $function$' || E'\n#variable_conflict use_column' || E'\ndeclare'
    );
    execute definition;
  end if;
end
$$;
