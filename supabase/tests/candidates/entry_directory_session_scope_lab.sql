-- LAB ONLY: do not apply to hosted projects. Existing PostgREST hook is
-- deliberately not overwritten. A release migration must compose it after review.
create or replace function public.entry_directory_origin_visible_v3(p_community_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  select not exists(select 1 from entry_lifecycle_private.transfer_origins t where t.user_id=auth.uid() and t.community_id=p_community_id)
$$;
revoke all on function public.entry_directory_origin_visible_v3(uuid) from public,anon,authenticated,service_role;
grant execute on function public.entry_directory_origin_visible_v3(uuid) to authenticated;
create or replace function public.entry_directory_pre_request_lab_v3()
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  if auth.uid() is not null and not public.entry_directory_session_valid_v3() then raise exception 'Session revoked; sign in again' using errcode='42501'; end if;
end $$;
revoke all on function public.entry_directory_pre_request_lab_v3() from public,anon,authenticated,service_role;
grant execute on function public.entry_directory_pre_request_lab_v3() to anon,authenticated,service_role;
do $$ begin
 if exists(select 1 from pg_db_role_setting s join pg_roles r on r.oid=s.setrole cross join lateral unnest(s.setconfig) cfg where r.rolname='authenticator' and cfg like 'pgrst.db_pre_request=%' and cfg<>'pgrst.db_pre_request=public.entry_directory_pre_request_lab_v3') then raise exception 'Existing pre-request hook must be composed, never overwritten'; end if;
end $$;
alter role authenticator set pgrst.db_pre_request='public.entry_directory_pre_request_lab_v3';
notify pgrst,'reload config';
notify pgrst,'reload schema';

-- Restrictive predicates augment existing tenant policies; no new grant and
-- no permissive policy. Historic records remain available to authorized staff
-- of the original community, but not to the transferred subject.
do $$ declare t text; begin
 foreach t in array array['community_members','house_residents','visit_passes','visit_groups','authorized_frequent_visitors','resident_favorites','facility_reservations','resident_financial_statuses','resident_financial_status_history','resident_payment_submissions','user_push_tokens','entry_logs','emergency_alerts','community_messages','community_notifications','support_tickets'] loop
   if to_regclass('public.'||t) is null then continue; end if;
   if not exists(select 1 from pg_class c where c.oid=to_regclass('public.'||t) and c.relrowsecurity) then raise exception 'RLS must be enabled on %',t; end if;
   execute format('create policy entry_directory_scope_v3 on public.%I as restrictive for all to authenticated using (public.entry_directory_session_valid_v3() and public.entry_directory_origin_visible_v3(community_id)) with check (public.entry_directory_session_valid_v3() and public.entry_directory_origin_visible_v3(community_id))',t);
 end loop;
end $$;
create policy entry_directory_group_member_scope_v3 on public.visit_group_members as restrictive for all to authenticated
using (public.entry_directory_session_valid_v3() and exists(select 1 from public.visit_groups g where g.id=visit_group_id and public.entry_directory_origin_visible_v3(g.community_id)))
with check (public.entry_directory_session_valid_v3() and exists(select 1 from public.visit_groups g where g.id=visit_group_id and public.entry_directory_origin_visible_v3(g.community_id)));
create policy entry_directory_storage_session_v3 on storage.objects as restrictive for all to authenticated
using (public.entry_directory_session_valid_v3()) with check (public.entry_directory_session_valid_v3());
