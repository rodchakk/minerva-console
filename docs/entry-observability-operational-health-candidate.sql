-- Applied through Supabase managed migration API after read-only production dry-run.
-- Preserve all existing flow, incident, access and authorization behavior.
-- Guard exact deployed function definitions; abort atomically on drift.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '20s';
create function public._entry_observability_system_status_v2(flows jsonb, incidents jsonb)
returns text language sql immutable security invoker set search_path = '' as $policy$
select case
  when exists (select 1 from jsonb_array_elements(coalesce(flows,'[]'::jsonb)) f
    where f->>'status'='down' and coalesce(f->>'key','') not in ('authentication','communications','vision_recognition','onboarding','administration')) then 'down'
  when exists (select 1 from jsonb_array_elements(coalesce(incidents,'[]'::jsonb)) i
    where upper(i->>'severity') in ('CRITICAL','ERROR')) then 'degraded'
  when exists (select 1 from jsonb_array_elements(coalesce(flows,'[]'::jsonb)) f
    where f->>'status' in ('degraded','down')) then 'degraded'
  when exists (select 1 from jsonb_array_elements(coalesce(flows,'[]'::jsonb)) f
    where coalesce(f->>'key','') not in ('authentication','communications','vision_recognition','onboarding','administration','resident_access','gate_access')
      and coalesce(f->>'status','unknown') not in ('healthy','idle')) then 'unknown'
  when (select count(distinct f->>'key') from jsonb_array_elements(coalesce(flows,'[]'::jsonb)) f
    where f->>'key' in ('resident_access','gate_access') and f->>'status'='healthy'
      and coalesce((f->>'success_count')::integer,0)>0 and nullif(f->>'last_success_at','') is not null) = 2 then 'healthy'
  else 'unknown'
end;
$policy$;
revoke all on function public._entry_observability_system_status_v2(jsonb,jsonb) from public, anon, authenticated;
grant execute on function public._entry_observability_system_status_v2(jsonb,jsonb) to postgres, service_role;
do $patch$
declare
  source text;
  old_block text;
  new_block text;
begin
  source := pg_get_functiondef('public.sa_get_entry_observability_v2(timestamptz,timestamptz,uuid)'::regprocedure);
  if md5(source) <> '7146d8c42f03d108794a5e68ab7cb086' then raise exception 'Unexpected sa_get_entry_observability_v2 definition; reconcile before rollout'; end if;
  old_block := $old$  select case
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
  into v_system_status;$old$;
  new_block := $new$  v_system_status := public._entry_observability_system_status_v2(v_flows, v_incidents);$new$;
  if (length(source)-length(replace(source,old_block,'')))/length(old_block) <> 1 then
    raise exception 'Aggregation block mismatch: sa_get_entry_observability_v2';
  end if;
  execute replace(source,old_block,new_block);

  source := pg_get_functiondef('public.sa_get_entry_observability_v3(timestamptz,timestamptz,uuid)'::regprocedure);
  if md5(source) <> 'f6394c56a544d4bf40e26ee925362859' then raise exception 'Unexpected sa_get_entry_observability_v3 definition; reconcile before rollout'; end if;
  old_block := $old$  select case
    when exists(select 1 from jsonb_array_elements(v_flows) f where f->>'status'='down') then 'down'
    when exists(select 1 from jsonb_array_elements(coalesce(v_incidents,'[]'::jsonb)) i where i->>'severity' in ('CRITICAL','ERROR')) then 'degraded'
    when exists(select 1 from jsonb_array_elements(v_flows) f where f->>'status'='degraded') then 'degraded'
    when exists(select 1 from jsonb_array_elements(v_flows) f where f->>'status'='unknown') then 'unknown'
    else 'healthy'
  end into v_status;$old$;
  new_block := $new$  v_status := public._entry_observability_system_status_v2(v_flows, v_incidents);$new$;
  if (length(source)-length(replace(source,old_block,'')))/length(old_block) <> 1 then
    raise exception 'Aggregation block mismatch: sa_get_entry_observability_v3';
  end if;
  execute replace(source,old_block,new_block);

  source := pg_get_functiondef('public.sa_get_entry_observability_v4(timestamptz,timestamptz,uuid)'::regprocedure);
  if md5(source) <> 'a86d950dee945ee8453722ea6a0a5738' then raise exception 'Unexpected sa_get_entry_observability_v4 definition; reconcile before rollout'; end if;
  old_block := $old$  select case
    when exists(select 1 from jsonb_array_elements(v_flows) f where f->>'status'='down') then 'down'
    when exists(select 1 from jsonb_array_elements(coalesce(v_result->'incidents','[]'::jsonb)) i where i->>'severity' in ('CRITICAL','ERROR')) then 'degraded'
    when exists(select 1 from jsonb_array_elements(v_flows) f where f->>'status'='degraded') then 'degraded'
    when exists(select 1 from jsonb_array_elements(v_flows) f where f->>'status'='unknown') then 'unknown'
    else 'healthy'
  end into v_status;$old$;
  new_block := $new$  v_status := public._entry_observability_system_status_v2(v_flows, coalesce(v_result->'incidents','[]'::jsonb));$new$;
  if (length(source)-length(replace(source,old_block,'')))/length(old_block) <> 1 then
    raise exception 'Aggregation block mismatch: sa_get_entry_observability_v4';
  end if;
  execute replace(source,old_block,new_block);

end;
$patch$;
-- Fail deployment if the actual installed helper differs from the tested policy.
do $assert$
declare failed integer;
begin
  with fixtures(name,flows,incidents,expected) as (values
('quiet_auth_and_comms','[{"key":"resident_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"gate_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"authentication","status":"unknown","success_count":0,"last_success_at":null},{"key":"communications","status":"unknown","success_count":0,"last_success_at":null}]'::jsonb,'[]'::jsonb,'healthy'),
('quiet_all_optional','[{"key":"resident_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"gate_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"authentication","status":"idle","success_count":0,"last_success_at":null},{"key":"communications","status":"idle","success_count":0,"last_success_at":null},{"key":"onboarding","status":"idle","success_count":0,"last_success_at":null},{"key":"administration","status":"idle","success_count":0,"last_success_at":null},{"key":"vision_recognition","status":"idle","success_count":0,"last_success_at":null}]'::jsonb,'[]'::jsonb,'healthy'),
('ocr_down','[{"key":"resident_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"gate_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"vision_recognition","status":"down","success_count":0,"last_success_at":null}]'::jsonb,'[]'::jsonb,'degraded'),
('auth_down','[{"key":"resident_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"gate_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"authentication","status":"down","success_count":0,"last_success_at":null}]'::jsonb,'[]'::jsonb,'degraded'),
('comms_down','[{"key":"resident_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"gate_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"communications","status":"down","success_count":0,"last_success_at":null}]'::jsonb,'[]'::jsonb,'degraded'),
('gate_down','[{"key":"resident_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"gate_access","status":"down","success_count":0,"last_success_at":null}]'::jsonb,'[]'::jsonb,'down'),
('resident_down','[{"key":"resident_access","status":"down","success_count":0,"last_success_at":null},{"key":"gate_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"}]'::jsonb,'[]'::jsonb,'down'),
('integrity_incident','[{"key":"resident_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"gate_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"}]'::jsonb,'[{"severity":"CRITICAL"}]'::jsonb,'degraded'),
('cron_error','[{"key":"resident_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"gate_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"}]'::jsonb,'[{"severity":"ERROR"}]'::jsonb,'degraded'),
('gate_unknown','[{"key":"resident_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"gate_access","status":"unknown","success_count":0,"last_success_at":null}]'::jsonb,'[]'::jsonb,'unknown'),
('empty','[]'::jsonb,'[]'::jsonb,'unknown'),
('core_missing','[{"key":"resident_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"}]'::jsonb,'[]'::jsonb,'unknown'),
('core_without_success','[{"key":"resident_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"gate_access","status":"healthy","success_count":0}]'::jsonb,'[]'::jsonb,'unknown'),
('unknown_future_flow','[{"key":"resident_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"gate_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"new_flow","status":"unknown","success_count":0,"last_success_at":null}]'::jsonb,'[]'::jsonb,'unknown'),
('onboarding_down','[{"key":"resident_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"gate_access","status":"healthy","success_count":1,"last_success_at":"2026-12-15T22:00:00Z"},{"key":"onboarding","status":"down","success_count":0,"last_success_at":null}]'::jsonb,'[]'::jsonb,'degraded')
  )
  select count(*) into failed from fixtures
  where public._entry_observability_system_status_v2(flows,incidents) is distinct from expected;
  if failed<>0 then raise exception 'Operational health regression: % failing fixtures',failed; end if;
end;
$assert$;
-- Transactional smoke test of actual authorized read models; no user/session writes.
do $smoke$
declare
  admin_id uuid;
  old_sub text;
  payload jsonb;
  status text;
begin
  select user_id into admin_id from public.superadmin_users where is_active = true limit 1;
  if admin_id is null then raise exception 'No active superadmin test context'; end if;
  old_sub := current_setting('request.jwt.claim.sub', true);
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  payload := public.sa_get_entry_observability_v3(now()-interval '24 hours',now(),null);
  if jsonb_typeof(payload->'critical_flows') is distinct from 'array' or jsonb_array_length(payload->'critical_flows')<>7 then
    raise exception 'v3 flow contract changed';
  end if;
  status := public._entry_observability_system_status_v2(payload->'critical_flows',payload->'incidents');
  if payload->'summary'->>'system_status' is distinct from status then raise exception 'v3 aggregation mismatch'; end if;
  payload := public.sa_get_entry_observability_v5(now()-interval '24 hours',now(),null);
  if jsonb_typeof(payload->'critical_flows') is distinct from 'array' or jsonb_array_length(payload->'critical_flows')<>7 then
    raise exception 'v5 flow contract changed';
  end if;
  status := public._entry_observability_system_status_v2(payload->'critical_flows',payload->'incidents');
  if payload->'summary'->>'system_status' is distinct from status then raise exception 'v5 aggregation mismatch'; end if;
  perform set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);
  if has_function_privilege('anon','public._entry_observability_system_status_v2(jsonb,jsonb)','EXECUTE')
    or has_function_privilege('authenticated','public._entry_observability_system_status_v2(jsonb,jsonb)','EXECUTE')
    then raise exception 'Unexpected public helper privilege'; end if;
end;
$smoke$;
commit;
