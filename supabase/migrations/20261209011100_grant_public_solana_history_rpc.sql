-- Expose only the bounded, read-only Solana history RPC to public roles.
-- The function is SECURITY INVOKER and reads native network snapshots subject
-- to the existing RLS policy. No service-role key is required by the Vercel API.

grant execute on function public.get_solana_network_history(integer, integer)
to anon, authenticated;

comment on function public.get_solana_network_history(integer, integer) is
  'Bounded read-only Solana network history; p_hours is clamped to 1..168 and p_limit to 1..500. SECURITY INVOKER; public roles are subject to network_snapshots RLS.';

do $$
declare
  history_function oid := 'public.get_solana_network_history(integer,integer)'::regprocedure;
  function_is_definer boolean;
begin
  select prosecdef into function_is_definer
  from pg_proc
  where oid = history_function;

  if function_is_definer then
    raise exception 'Solana history RPC must remain SECURITY INVOKER';
  end if;

  if not has_table_privilege('anon', 'ic.network_snapshots', 'SELECT') then
    raise exception 'Anonymous role cannot read the RLS-scoped native network snapshots';
  end if;

  if not has_function_privilege('anon', history_function, 'EXECUTE')
     or not has_function_privilege('authenticated', history_function, 'EXECUTE') then
    raise exception 'Solana history RPC grants are incomplete';
  end if;
end;
$$;
