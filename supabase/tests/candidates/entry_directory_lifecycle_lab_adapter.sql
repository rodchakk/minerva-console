-- Disposable full-stack laboratory adapter. NEVER a production migration.
-- Private transfer core remains unexposed unless this explicit lab adapter is installed.
create or replace function public.entry_directory_transfer_eligible_lab_v3(p_community_id uuid,p_user_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  perform entry_lifecycle_private.require_actor();
  return p_user_id is distinct from auth.uid()
    and exists(select 1 from public.profiles where user_id=p_user_id and community_id=p_community_id and role::text='RESIDENT' and is_active=true)
    and exists(select 1 from public.community_members where user_id=p_user_id and community_id=p_community_id and role::text='RESIDENT' and is_active=true)
    and (select count(*) from public.community_members where user_id=p_user_id and is_active=true)=1
    and not exists(select 1 from public.superadmin_users where user_id=p_user_id)
    and not exists(select 1 from public.console_members where user_id=p_user_id)
    and not exists(select 1 from public.community_members where user_id=p_user_id and role::text not in ('RESIDENT','UNASSIGNED'))
    and not entry_lifecycle_private.has_unresolved_frequent_movements(p_community_id,p_user_id);
end $$;
revoke all on function public.entry_directory_transfer_eligible_lab_v3(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.entry_directory_transfer_eligible_lab_v3(uuid,uuid) to authenticated;
create or replace function public.entry_directory_transfer_resident_lab_v3(p_origin uuid,p_destination uuid,p_house_id uuid,p_user_id uuid,p_confirmation text)
returns boolean language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  perform entry_lifecycle_private.require_actor();
  return entry_lifecycle_private.transfer_resident(p_origin,p_destination,p_house_id,p_user_id,p_confirmation);
end $$;
revoke all on function public.entry_directory_transfer_resident_lab_v3(uuid,uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.entry_directory_transfer_resident_lab_v3(uuid,uuid,uuid,uuid,text) to authenticated;
drop trigger if exists lifecycle_protect_membership on public.community_members;
create trigger lifecycle_protect_membership before insert or update or delete on public.community_members for each row execute function entry_lifecycle_private.protect_archived_origin();
drop trigger if exists lifecycle_protect_assignment on public.house_residents;
create trigger lifecycle_protect_assignment before insert or update or delete on public.house_residents for each row execute function entry_lifecycle_private.protect_archived_origin();
drop trigger if exists lifecycle_protect_profile on public.profiles;
create trigger lifecycle_protect_profile before insert or update or delete on public.profiles for each row execute function entry_lifecycle_private.protect_archived_origin();
notify pgrst,'reload schema';
