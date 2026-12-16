-- Reverse only the operational-health aggregation, after review.
-- No data changes. Abort if patched definitions have drifted.
begin;
set local lock_timeout='2s';
do $rollback$
declare source text; restored text;
begin
  source := pg_get_functiondef('public.sa_get_entry_observability_v2(timestamptz,timestamptz,uuid)'::regprocedure);
  restored := replace(source,$new$  v_system_status := public._entry_observability_system_status_v2(v_flows, v_incidents);$new$,$old$  select case
    when exists (
      select 1
      from jsonb_array_elements(v_flows) f
      where f->>'status' = 'down'
    ) then 'down'
    when exists (
      select 1
      from jsonb_array_elements(v_incidents) i
      where i->>'severity' in ('CRITICAL', 'ERROR')
    ) then 'degraded'
    when exists (
      select 1
      from jsonb_array_elements(v_flows) f
      where f->>'status' = 'degraded'
    ) then 'degraded'
    when jsonb_array_length(v_flows) = 0 then 'unknown'
    when exists (
      select 1
      from jsonb_array_elements(v_flows) f
      where f->>'status' = 'unknown'
    ) then 'unknown'
    else 'healthy'
  end
  into v_system_status;$old$);
  if md5(restored) <> '7146d8c42f03d108794a5e68ab7cb086' then raise exception 'Unexpected sa_get_entry_observability_v2 definition; stop rollback and reconcile'; end if;
  execute restored;

  source := pg_get_functiondef('public.sa_get_entry_observability_v3(timestamptz,timestamptz,uuid)'::regprocedure);
  restored := replace(source,$new$  v_status := public._entry_observability_system_status_v2(v_flows, v_incidents);$new$,$old$  select case
    when exists(select 1 from jsonb_array_elements(v_flows) f where f->>'status'='down') then 'down'
    when exists(select 1 from jsonb_array_elements(coalesce(v_incidents,'[]'::jsonb)) i where i->>'severity' in ('CRITICAL','ERROR')) then 'degraded'
    when exists(select 1 from jsonb_array_elements(v_flows) f where f->>'status'='degraded') then 'degraded'
    when exists(select 1 from jsonb_array_elements(v_flows) f where f->>'status'='unknown') then 'unknown'
    else 'healthy'
  end into v_status;$old$);
  if md5(restored) <> 'f6394c56a544d4bf40e26ee925362859' then raise exception 'Unexpected sa_get_entry_observability_v3 definition; stop rollback and reconcile'; end if;
  execute restored;

  source := pg_get_functiondef('public.sa_get_entry_observability_v4(timestamptz,timestamptz,uuid)'::regprocedure);
  restored := replace(source,$new$  v_status := public._entry_observability_system_status_v2(v_flows, coalesce(v_result->'incidents','[]'::jsonb));$new$,$old$  select case
    when exists(select 1 from jsonb_array_elements(v_flows) f where f->>'status'='down') then 'down'
    when exists(select 1 from jsonb_array_elements(coalesce(v_result->'incidents','[]'::jsonb)) i where i->>'severity' in ('CRITICAL','ERROR')) then 'degraded'
    when exists(select 1 from jsonb_array_elements(v_flows) f where f->>'status'='degraded') then 'degraded'
    when exists(select 1 from jsonb_array_elements(v_flows) f where f->>'status'='unknown') then 'unknown'
    else 'healthy'
  end into v_status;$old$);
  if md5(restored) <> 'a86d950dee945ee8453722ea6a0a5738' then raise exception 'Unexpected sa_get_entry_observability_v4 definition; stop rollback and reconcile'; end if;
  execute restored;
end;
$rollback$;
drop function public._entry_observability_system_status_v2(jsonb,jsonb);
commit;
